/** The last pass: contact occlusion, focus, sunbeams, tone and grade, all in one shader so that phones can afford it. */
import { DepthTexture, HalfFloatType, LinearFilter, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type WebGLRenderer } from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { Quality } from "./quality";
import type { Sky } from "./sky";

export class Post {
  private target: WebGLRenderTarget;
  private quad: Mesh<PlaneGeometry, ShaderMaterial>;
  private scene = new Scene();
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private bloom: UnrealBloomPass | null = null;
  /** Distance in metres that is sharp, and how strongly the rest falls away. */
  focus = 20;
  blur = 0;
  /** 0 to 1: fades the picture to black for cuts. */
  fade = 0;
  /** 0 to 1: lowers the scene behind something that matters more. */
  dim = 0;

  constructor(
    private renderer: WebGLRenderer,
    q: Quality,
    samples = q.level === "high" ? 4 : 2,
  ) {
    this.target = new WebGLRenderTarget(2, 2, { type: HalfFloatType, samples, minFilter: LinearFilter, magFilter: LinearFilter });
    this.target.depthTexture = new DepthTexture(2, 2);
    if (q.bloom) this.bloom = new UnrealBloomPass(new Vector2(256, 256), 0.22, 0.55, 1.1);
    this.quad = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        depthTest: false, depthWrite: false,
        defines: { ...(q.occlusion ? { OCCLUSION: 1 } : {}) },
        uniforms: {
          image: { value: this.target.texture }, depthMap: { value: this.target.depthTexture }, size: { value: new Vector2() }, near: { value: 0.1 }, far: { value: 3000 }, inverse: { value: new Matrix4() }, projection: { value: new Matrix4() },
          sun: { value: new Vector3() }, sunColor: { value: new Vector3() }, beams: { value: 0 }, focus: { value: 20 }, blur: { value: 0 }, exposure: { value: 1 }, time: { value: 0 }, fade: { value: 0 }, night: { value: 0 }, fog: { value: 0.001 },
        },
        vertexShader: "varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }",
        fragmentShader: /* glsl */ `
          varying vec2 v; uniform sampler2D image, depthMap; uniform vec2 size; uniform float near, far, beams, focus, blur, exposure, time, fade, night, fog;
          uniform mat4 inverse, projection; uniform vec3 sun, sunColor;
          float away(vec2 uv) { float z = texture2D(depthMap, uv).r * 2. - 1.; return 2. * near * far / (far + near - z * (far - near)); }
          vec3 place(vec2 uv) { float z = texture2D(depthMap, uv).r; vec4 p = inverse * vec4(uv * 2. - 1., z * 2. - 1., 1.); return p.xyz / p.w; }
          float dice(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
          vec3 film(vec3 x) {
            // Narkowicz fit of the ACES curve, with a gentler white.
            x *= .82; return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.);
          }
          void main() {
            float d = away(v); float jitter = dice(gl_FragCoord.xy);
            vec3 col = texture2D(image, v).rgb;
            float soft = 0.;
            if (blur > .01) {
              float c = clamp(abs(d - focus) / max(focus, 1.) * blur, 0., 1.);
              soft = c;
              if (c > .02) {
                vec3 sum = col; float n = 1.;
                for (int i = 0; i < 26; i++) {
                  float a = float(i) * 2.39996 + jitter * 6.28; float r = sqrt((float(i) + .5) / 26.) * c * 13.;
                  vec2 uv = v + vec2(cos(a), sin(a)) * r / size; float dd = away(uv);
                  // A sharp thing in front must not bleed into the blur behind it.
                  float w = dd < focus * .92 && d > focus ? .12 : 1.; vec3 s = min(texture2D(image, uv).rgb, vec3(2.2)); w *= 1. + dot(s, vec3(.05)); sum += s * w; n += w;
                }
                col = sum / n;
              }
            }
            #ifdef OCCLUSION
              if (d < 42.) {
                vec3 p = place(v); vec3 nrm = normalize(cross(dFdx(p), dFdy(p))); float radius = clamp(d * .035, .16, 1.5); float shade = 0.;
                for (int i = 0; i < 10; i++) {
                  float a = float(i) * 2.39996 + jitter * 6.28; float r = sqrt((float(i) + .5) / 10.) * radius;
                  vec2 uv = v + vec2(cos(a), sin(a)) * r * vec2(projection[0][0], projection[1][1]) * .5 / d;
                  vec3 q = place(uv) - p; float l = length(q);
                  shade += max(0., dot(nrm, q / max(l, .001)) - .24) * smoothstep(radius * 1.7, radius * .3, l);
                }
                col *= mix(1., clamp(1. - shade / 10. * 2.7, .3, 1.), smoothstep(42., 20., d) * (1. - smoothstep(0., .15, soft)));
              }
            #endif
            if (beams > .01) {
              vec2 way = (sun.xy - v) * .055; vec2 uv = v; float lit = 0.;
              uv += way * jitter;
              for (int i = 0; i < 16; i++) {
                // Beyond the picture nothing is known, so nothing casts a shadow there.
                float open = uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1. ? .45 : step(.99995, texture2D(depthMap, uv).r);
                lit += open * (1. - smoothstep(.0, .75, distance(uv, sun.xy))); uv += way;
              }
              col += sunColor * lit / 16. * beams;
            }
            col = film(col * exposure);
            // Grade: cool shadows, warm lights, a slight print contrast.
            float luma = dot(col, vec3(.2126, .7152, .0722));
            col = mix(col, col * mix(vec3(.90, .98, 1.09), vec3(1.055, 1.0, .925), smoothstep(.08, .7, luma)), .75 - night * .45);
            col = mix(vec3(luma), col, 1.06);
            col = mix(col, col * col * (3. - 2. * col), .22);
            vec2 e = (v - .5) * vec2(1.05, .95); col *= 1. - smoothstep(.36, .86, length(e)) * .38;
            col = pow(col, vec3(1. / 2.2));
            col += (dice(gl_FragCoord.xy + fract(time) * 100.) - .5) * .022;
            gl_FragColor = vec4(col * (1. - fade), 1.);
          }`,
      }),
    );
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  resize(w: number, h: number) {
    this.target.setSize(w, h);
    this.bloom?.setSize(w >> 1, h >> 1);
    this.quad.material.uniforms.size.value.set(w, h);
  }

  /** Gets everything ready to be drawn in here, without drawing it. */
  async prepare(scene: Scene, camera: PerspectiveCamera) {
    const { renderer } = this;
    renderer.setRenderTarget(this.target);
    const ready = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await ready;
  }
  render(scene: Scene, camera: PerspectiveCamera, sky: Sky, time: number, delta: number, night: number) {
    const { renderer } = this;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    if (this.bloom) this.bloom.render(renderer, this.target, this.target, delta, false);
    renderer.setRenderTarget(null);
    const u = this.quad.material.uniforms;
    u.near.value = camera.near;
    u.far.value = camera.far;
    u.inverse.value.copy(camera.projectionMatrixInverse);
    u.projection.value.copy(camera.projectionMatrix);
    const s = new Vector3().copy(camera.position).addScaledVector(sky.sunDirection, 1000).project(camera);
    const facing = camera.getWorldDirection(new Vector3()).dot(sky.sunDirection);
    u.sun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, 0);
    u.beams.value = facing > 0 ? Math.min(1, facing * 1.4) * (1 - sky.now.clouds * 0.75) * 0.34 : 0;
    u.sunColor.value.set(sky.now.sun.r, sky.now.sun.g, sky.now.sun.b).multiplyScalar(Math.min(1.6, sky.now.power * 0.35));
    u.focus.value = this.focus;
    u.blur.value = this.blur;
    u.exposure.value = sky.now.exposure * (1 - this.dim * 0.5);
    u.time.value = time;
    u.fade.value = this.fade;
    u.night.value = night;
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.target.dispose();
    this.bloom?.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
