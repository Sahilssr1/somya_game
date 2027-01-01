/**
 * The sea. Six Gerstner waves move the surface, and the same sum runs on the CPU so that ships ride the water that is drawn.
 */
import {
  BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Color, DataTexture, HalfFloatType, LinearFilter, Matrix4, Mesh, PerspectiveCamera, Plane, RedFormat, type Scene, ShaderMaterial, type Texture,
  Vector3, Vector4, type WebGLRenderer, WebGLRenderTarget, DataUtils,
} from "three";
import { groundHeight } from "./islands-data";
import type { Quality } from "./quality";
import type { Sky } from "./sky";

/** Direction, height in metres and length in metres. */
const WAVES = [
  [0.86, 0.51, 0.62, 58],
  [0.42, 0.91, 0.42, 37],
  [0.98, -0.2, 0.26, 23],
  [-0.35, 0.94, 0.16, 14.5],
  [0.7, -0.71, 0.09, 8.7],
  [0.15, 0.99, 0.055, 5.3],
] as const;
const STEEP = 0.72;
export const TRAIL = 12;
export const WORLD = { x: -10, z: -560, size: 1700 };

const mirror = () => ({ target: new WebGLRenderTarget(512, 288, { type: HalfFloatType }), camera: new PerspectiveCamera(), matrix: new Matrix4() });
const waves = WAVES.map(([x, z, a, l]) => new Vector4(x, z, a, (Math.PI * 2) / l));

export class Ocean {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private depth: Float32Array;
  private cells: number;
  private mirror: { target: WebGLRenderTarget; camera: PerspectiveCamera; matrix: Matrix4 } | null = null;
  private time = 0;
  private sea = 1;

  constructor(sky: Sky, ripples: Texture, foam: Texture, quality: Quality, baked?: { depth: Float32Array; size: number }) {
    const MAP = baked?.size ?? 512;
    this.cells = MAP;
    this.depth = baked?.depth ?? new Float32Array(MAP * MAP);
    const half = new Uint16Array(MAP * MAP);
    for (let j = 0, i = 0; j < MAP; j++)
      for (let k = 0; k < MAP; k++, i++) {
        if (!baked) this.depth[i] = -groundHeight(WORLD.x + ((k + 0.5) / MAP - 0.5) * WORLD.size, WORLD.z + ((j + 0.5) / MAP - 0.5) * WORLD.size);
        half[i] = DataUtils.toHalfFloat(this.depth[i]);
      }
    const depthMap = new DataTexture(half, MAP, MAP, RedFormat, HalfFloatType);
    depthMap.minFilter = depthMap.magFilter = LinearFilter;
    depthMap.wrapS = depthMap.wrapT = ClampToEdgeWrapping;
    depthMap.needsUpdate = true;

    if (quality.reflections) this.mirror = mirror();

    const material = new ShaderMaterial({
      defines: { WAVES: WAVES.length, TRAIL, ...(this.mirror ? { MIRROR: 1 } : {}) },
      uniforms: {
        waves: { value: waves }, time: { value: 0 }, sea: { value: 1 }, sky: { value: sky.cube.texture }, ripples: { value: ripples }, foamMap: { value: foam }, depthMap: { value: depthMap },
        world: { value: new Vector3(WORLD.x, WORLD.z, WORLD.size) }, sunDir: { value: sky.sunDirection }, sun: { value: new Color() }, sunPower: { value: 1 }, deep: { value: sky.now.deep }, shallow: { value: sky.now.shallow },
        ambient: { value: 1 }, fogDensity: { value: 0.001 }, rain: { value: 0 }, flash: { value: 0 },
        trailA: { value: Array.from({ length: TRAIL }, () => new Vector4(0, 0, -1, 0)) }, trailB: { value: Array.from({ length: TRAIL }, () => new Vector4(0, 0, -1, 0)) },
        mirrorMap: { value: this.mirror?.target.texture ?? null }, mirrorMatrix: { value: this.mirror?.matrix ?? new Matrix4() }, exposure: { value: 1 },
      },
      vertexShader: /* glsl */ `
        uniform vec4 waves[WAVES]; uniform float time, sea; uniform vec3 world; uniform sampler2D depthMap;
        varying vec3 vRest, vPos; varying float vDepth;
        #ifdef MIRROR
          uniform mat4 mirrorMatrix; varying vec4 vMirror;
        #endif
        void main() {
          vec3 p = (modelMatrix * vec4(position, 1.)).xyz;
          vRest = p;
          vDepth = texture2D(depthMap, (p.xz - world.xy) / world.z + .5).r;
          float calm = smoothstep(-1., 11., vDepth) * .88 + .12;
          float away = distance(p.xz, cameraPosition.xz);
          for (int i = 0; i < WAVES; i++) {
            vec4 w = waves[i];
            // Short waves are dropped once the mesh is too coarse to hold them.
            float a = w.z * sea * calm * smoothstep(70. / w.w, 22. / w.w, away * .1);
            float f = w.w * dot(w.xy, vRest.xz) - sqrt(9.81 * w.w) * time;
            p.xz += ${STEEP.toFixed(2)} * a * w.xy * cos(f);
            p.y += a * sin(f);
          }
          vPos = p;
          #ifdef MIRROR
            vMirror = mirrorMatrix * vec4(vRest.x, 0., vRest.z, 1.);
          #endif
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec4 waves[WAVES]; uniform vec4 trailA[TRAIL]; uniform vec4 trailB[TRAIL];
        uniform float time, sea, sunPower, ambient, fogDensity, rain, flash; uniform vec3 sunDir, sun, deep, shallow, world;
        uniform samplerCube sky; uniform sampler2D ripples, foamMap, depthMap;
        varying vec3 vRest, vPos; varying float vDepth;
        #ifdef MIRROR
          uniform sampler2D mirrorMap; varying vec4 vMirror;
        #endif
        // Distance to a ship's recent path gives churned water that follows every turn.
        float wake(vec4 trail[TRAIL], vec2 p) {
          float foam = 0.;
          for (int i = 0; i < TRAIL - 1; i++) {
            vec4 a = trail[i]; vec4 b = trail[i + 1];
            if (a.z < 0. || b.z < 0.) continue;
            vec2 ab = b.xy - a.xy; float len = max(dot(ab, ab), .001);
            float t = clamp(dot(p - a.xy, ab) / len, 0., 1.);
            float age = mix(a.z, b.z, t); float speed = mix(a.w, b.w, t);
            float d = distance(p, a.xy + ab * t);
            float width = 1.9 + age * .55;
            float centre = smoothstep(width, width * .25, d) * exp(-age * .22);
            float arms = smoothstep(1.1 + age * .16, 0., abs(d - (2.5 + age * 1.15))) * exp(-age * .33) * .75;
            foam = max(foam, (centre + arms) * speed);
          }
          return foam;
        }
        void main() {
          vec3 toEye = cameraPosition - vPos; float away = length(toEye); vec3 v = toEye / away;
          float calm = smoothstep(-1., 11., vDepth) * .88 + .12;
          vec2 slope = vec2(0.); float pinch = 0.;
          for (int i = 0; i < WAVES; i++) {
            vec4 w = waves[i]; float a = w.z * sea * calm;
            float f = w.w * dot(w.xy, vRest.xz) - sqrt(9.81 * w.w) * time;
            slope += w.xy * w.w * a * cos(f);
            pinch += ${STEEP.toFixed(2)} * w.w * a * sin(f);
          }
          float near = exp(-away * .006);
          vec2 q = vRest.xz;
          vec2 r1 = texture2D(ripples, q * .043 + time * vec2(.012, .021)).xy - .5;
          vec2 r2 = texture2D(ripples, q * .117 - time * vec2(.027, .013)).xy - .5;
          vec2 r3 = texture2D(ripples, q * .41 + time * vec2(-.05, .06)).xy - .5;
          slope += (r1 * .5 + r2 * .42 * (.3 + .7 * near) + r3 * .3 * near) * (.35 + sea * .55 + rain * .3);
          vec3 n = normalize(vec3(-slope.x, 1., -slope.y));
          // Facets turned away from the eye would reflect the sea itself, so lean them back.
          float nv = max(dot(n, v), .02);
          vec3 r = reflect(-v, n); r.y = abs(r.y) + .015;
          float fresnel = .02 + .98 * pow(1. - nv, 5.);
          fresnel *= mix(1., .72, smoothstep(40., 500., away) * min(sea, 1.));
          vec3 reflected = textureLod(sky, r, 1.2 + min(away * .004, 2.)).rgb;
          #ifdef MIRROR
            vec2 muv = vMirror.xy / vMirror.w + n.xz * vec2(.05, .11);
            vec4 seen = texture2D(mirrorMap, clamp(muv, .002, .998));
            reflected = mix(reflected, seen.rgb, clamp(seen.a, 0., 1.) * .9);
          #endif

          float day = clamp(sunPower * .22 + ambient * .25, .12, 1.25);
          float depth = max(vDepth, 0.);
          vec3 absorb = exp(-depth * vec3(.42, .16, .125));
          vec3 sand = vec3(.72, .62, .45);
          vec3 body = mix(deep, shallow, exp(-depth * .13) * .85);
          // Moving nets of light on the sea floor.
          float c1 = texture2D(foamMap, q * .052 + slope * .12 + time * .013).r;
          float c2 = texture2D(foamMap, q * .063 - slope * .1 - time * .011).r;
          float caustic = pow(min(c1, c2) * 1.25, 2.6) * sunPower * .3;
          body = mix(body, sand * (.8 + caustic), absorb * step(vDepth, 9.) * smoothstep(9., 2., vDepth));
          body *= day;
          // Sunlight passing through the thin top of a wave.
          float crest = clamp(pinch * .8 + .18, 0., 1.);
          float through = pow(max(dot(v, -normalize(vec3(sunDir.x, -.12, sunDir.z))), 0.), 3.);
          body += shallow * sun * through * crest * sunPower * .3 * sea;

          vec3 h = normalize(sunDir + v);
          float rough = mix(420., 70., clamp(away * .0025 + sea * .12, 0., 1.));
          float glint = pow(max(dot(n, h), 0.), rough) * rough * .011;
          vec3 col = mix(body, reflected, fresnel) + sun * glint * sunPower * (.35 + fresnel);

          float lace = texture2D(foamMap, q * .07 + slope * .2 + time * .006).r * .62 + texture2D(foamMap, q * .21 - time * .009).r * .38;
          float caps = smoothstep(.34, .72, pinch) * smoothstep(.55, 1.6, sea + .3);
          float swell = sin(time * .75 - vDepth * 2.4 + texture2D(foamMap, q * .01).r * 7.) * .5 + .5;
          float shore = smoothstep(2.4, .05, vDepth) * (.45 + .55 * swell) + smoothstep(.55, .0, vDepth) * .5;
          float churn = max(wake(trailA, vPos.xz), wake(trailB, vPos.xz));
          float amount = clamp(caps * .85 + shore * .8 + churn, 0., 1.);
          float solid = smoothstep(.55, 1., amount) * .55;
          float foam = smoothstep(1.02 - amount, 1.42 - amount * .6, lace + amount * .28) * smoothstep(0., .22, amount) + solid * texture2D(foamMap, q * .5).g;
          vec3 white = vec3(.86, .9, .9) * (day * .72 + sun * max(dot(n, sunDir), 0.) * sunPower * .13);
          col = mix(col, white, clamp(foam, 0., 1.) * .92);
          col += flash * vec3(.3, .35, .45) * (fresnel + .1);

          vec3 air = textureLod(sky, normalize(vec3(-v.x, .03, -v.z)), 3.).rgb;
          float fog = 1. - exp(-pow(away * fogDensity, 2.) - away * fogDensity * .22);
          col = mix(col, air, clamp(fog, 0., 1.));
          gl_FragColor = vec4(col, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(this.grid(quality.oceanRings, quality.oceanSpokes), material);
    this.mesh.frustumCulled = false;
  }

  /** Turns the mirrored picture on or off while sailing. */
  mirrored(on: boolean) {
    if (on === Boolean(this.mirror)) return;
    this.mirror?.target.dispose();
    this.mirror = on ? mirror() : null;
    const { material } = this.mesh;
    const { MIRROR: _, ...rest } = material.defines;
    material.defines = on ? { ...rest, MIRROR: 1 } : rest;
    material.uniforms.mirrorMap.value = this.mirror?.target.texture ?? null;
    if (this.mirror) material.uniforms.mirrorMatrix.value = this.mirror.matrix;
    material.needsUpdate = true;
  }

  /** Rings that widen with distance: detail near the camera, reach to the horizon. */
  private grid(rings: number, spokes: number) {
    const position = new Float32Array((rings * spokes + 1) * 3);
    const index: number[] = [];
    for (let r = 0; r < rings; r++) {
      const radius = 1.2 * 2700 ** ((r / (rings - 1)) ** 0.82);
      for (let s = 0; s < spokes; s++) {
        const a = ((s + (r % 2) * 0.5) / spokes) * Math.PI * 2;
        const i = 1 + r * spokes + s;
        position[i * 3] = Math.cos(a) * radius;
        position[i * 3 + 2] = Math.sin(a) * radius;
        const next = 1 + r * spokes + ((s + 1) % spokes);
        if (!r) index.push(0, next, i);
        if (r < rings - 1) {
          const up = i + spokes;
          const upNext = next + spokes;
          if (r % 2) index.push(i, next, upNext, i, upNext, up);
          else index.push(i, next, up, next, upNext, up);
        }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(position, 3));
    g.setIndex(index);
    return g;
  }

  private depthAt(x: number, z: number): number {
    const MAP = this.cells;
    const k = Math.round(((x - WORLD.x) / WORLD.size + 0.5) * MAP - 0.5);
    const j = Math.round(((z - WORLD.z) / WORLD.size + 0.5) * MAP - 0.5);
    return k < 0 || j < 0 || k >= MAP || j >= MAP ? 17 : this.depth[j * MAP + k];
  }

  /** Height of the sea at a point. */
  height(x: number, z: number): number {
    const t = Math.min(1, Math.max(0, (this.depthAt(x, z) + 1) / 12));
    const calm = t * t * (3 - 2 * t) * 0.88 + 0.12;
    let px = x;
    let pz = z;
    let y = 0;
    // The waves also push water sideways, so look for the point that ends up here.
    for (let pass = 0; pass < 2; pass++) {
      let dx = 0;
      let dz = 0;
      y = 0;
      for (const w of waves) {
        const a = w.z * this.sea * calm;
        const f = w.w * (w.x * px + w.y * pz) - Math.sqrt(9.81 * w.w) * this.time;
        const c = STEEP * a * Math.cos(f);
        dx += w.x * c;
        dz += w.y * c;
        y += a * Math.sin(f);
      }
      px = x - dx;
      pz = z - dz;
    }
    return y;
  }

  setTrail(which: "trailA" | "trailB", points: { x: number; z: number; age: number; speed: number }[]) {
    const slots = this.mesh.material.uniforms[which].value as Vector4[];
    slots.forEach((s, i) => (points[i] ? s.set(points[i].x, points[i].z, points[i].age, points[i].speed) : s.set(0, 0, -1, 0)));
  }

  update(time: number, sky: Sky, eye: Vector3) {
    this.time = time;
    this.sea = sky.now.sea;
    // Snapping to whole metres stops the mesh from swimming through the waves.
    this.mesh.position.set(Math.round(eye.x / 2) * 2, 0, Math.round(eye.z / 2) * 2);
    const u = this.mesh.material.uniforms;
    u.time.value = time;
    u.sea.value = this.sea;
    u.sun.value.copy(sky.now.sun);
    u.sunPower.value = sky.now.power;
    u.ambient.value = sky.now.ambient;
    u.fogDensity.value = sky.now.fog;
    u.rain.value = sky.now.rain;
    u.flash.value = sky.flash;
  }

  /** Draws the world as seen from under the surface, for the sea to reflect. */
  reflect(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, hide: { visible: boolean }[]) {
    if (!this.mirror) return;
    const { target, camera: below, matrix } = this.mirror;
    below.copy(camera, false);
    const position = new Vector3().setFromMatrixPosition(camera.matrixWorld);
    const forward = new Vector3(0, 0, -1).transformDirection(camera.matrixWorld);
    const up = new Vector3(0, 1, 0).transformDirection(camera.matrixWorld);
    below.position.set(position.x, -position.y, position.z);
    below.up.set(up.x, -up.y, up.z);
    below.lookAt(position.x + forward.x, -position.y - forward.y, position.z + forward.z);
    below.updateMatrixWorld();
    below.projectionMatrix.copy(camera.projectionMatrix);
    // lookAt gives a view that is flipped left to right compared with a true mirror.
    matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    matrix.multiply(below.projectionMatrix).multiply(below.matrixWorldInverse);
    // Bend the near plane on to the water so that nothing below the surface is drawn.
    const plane = new Plane(new Vector3(0, 1, 0), 0.15).applyMatrix4(below.matrixWorldInverse);
    const clip = new Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = below.projectionMatrix.elements;
    const corner = new Vector4((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(corner));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1;
    e[14] = clip.w;

    const shown = hide.map((h) => h.visible);
    hide.forEach((h) => (h.visible = false));
    this.mesh.visible = false;
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    const background = renderer.getClearAlpha();
    renderer.setClearAlpha(0);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, below);
    renderer.setRenderTarget(null);
    renderer.setClearAlpha(background);
    renderer.shadowMap.autoUpdate = shadows;
    this.mesh.visible = true;
    hide.forEach((h, i) => (h.visible = shown[i]));
  }

  dispose() {
    this.mirror?.target.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
