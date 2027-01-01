/** One sky lights everything: its dome is drawn, reflected in the sea and turned into ambient light. */
import {
  BackSide, BoxGeometry, Color, CubeCamera, type DataTexture, DirectionalLight, FogExp2, HalfFloatType, HemisphereLight, LinearMipmapLinearFilter, Mesh, PMREMGenerator, Scene, ShaderMaterial,
  type Texture, Vector3, WebGLCubeRenderTarget, type WebGLRenderer, type WebGLRenderTarget,
} from "three";
import type { Quality } from "./quality";

export type WeatherName = "golden" | "mist" | "clear" | "moonlit" | "storm" | "dawn";

interface Weather {
  /** Height and compass bearing of the sun or moon, in degrees. */
  height: number;
  bearing: number;
  sun: string;
  power: number;
  zenith: string;
  horizon: string;
  glow: string;
  clouds: number;
  cloud: string;
  shade: string;
  fog: number;
  stars: number;
  sea: number;
  deep: string;
  shallow: string;
  rain: number;
  ambient: number;
  exposure: number;
}

export const WEATHER: Record<WeatherName, Weather> = {
  golden: { height: 11, bearing: 205, sun: "#ffc596", power: 3.7, zenith: "#345d88", horizon: "#dcb49a", glow: "#f79a63", clouds: 0.5, cloud: "#f5d8c0", shade: "#74727f", fog: 0.0011, stars: 0, sea: 0.75, deep: "#06293a", shallow: "#2b9a93", rain: 0, ambient: 1.15, exposure: 1.06 },
  mist: { height: 24, bearing: 130, sun: "#fff0d6", power: 2.6, zenith: "#7d9db4", horizon: "#cfd9d8", glow: "#f3ead4", clouds: 0.72, cloud: "#eef1ee", shade: "#93a3aa", fog: 0.0036, stars: 0, sea: 0.45, deep: "#123c46", shallow: "#4fa79c", rain: 0, ambient: 1.05, exposure: 0.95 },
  clear: { height: 41, bearing: 235, sun: "#fff3df", power: 5, zenith: "#1b5a9e", horizon: "#a9d0e2", glow: "#fff1cf", clouds: 0.42, cloud: "#ffffff", shade: "#8fa6bd", fog: 0.0009, stars: 0, sea: 0.8, deep: "#053a55", shallow: "#2bb5ac", rain: 0, ambient: 0.85, exposure: 0.85 },
  moonlit: { height: 31, bearing: 160, sun: "#b4caff", power: 1.9, zenith: "#060d1f", horizon: "#22365a", glow: "#8fb0f0", clouds: 0.46, cloud: "#5a7098", shade: "#0d1626", fog: 0.0014, stars: 1, sea: 0.6, deep: "#030f1d", shallow: "#164a5c", rain: 0, ambient: 0.75, exposure: 1.25 },
  storm: { height: 15, bearing: 250, sun: "#b9c6c9", power: 1.15, zenith: "#26323b", horizon: "#6d7a7c", glow: "#a7a78f", clouds: 0.96, cloud: "#76838a", shade: "#1c252c", fog: 0.0027, stars: 0, sea: 1.75, deep: "#0a2529", shallow: "#3a7a73", rain: 1, ambient: 1.1, exposure: 1.3 },
  dawn: { height: 6, bearing: 95, sun: "#ffc59a", power: 3.4, zenith: "#476a9c", horizon: "#ffc4a0", glow: "#ffa27a", clouds: 0.4, cloud: "#ffdcc4", shade: "#8d7b98", fog: 0.0012, stars: 0.15, sea: 0.5, deep: "#0a3143", shallow: "#48aaa0", rain: 0, ambient: 0.95, exposure: 0.95 },
};
const COLORS = ["sun", "zenith", "horizon", "glow", "cloud", "shade", "deep", "shallow"] as const;
const NUMBERS = ["height", "bearing", "power", "clouds", "fog", "stars", "sea", "rain", "ambient", "exposure"] as const;
type Mixed = Record<(typeof COLORS)[number], Color> & Record<(typeof NUMBERS)[number], number>;

function resolve(name: WeatherName): Mixed {
  const w = WEATHER[name];
  return { ...Object.fromEntries(COLORS.map((k) => [k, new Color(w[k])])), ...Object.fromEntries(NUMBERS.map((k) => [k, w[k]])) } as Mixed;
}

const FRAGMENT = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 sunDir, sun, zenith, horizon, glow, cloud, shade;
  uniform float clouds, stars, time, flash, disc;
  uniform sampler2D noiseMap;
  float cover(vec2 uv) {
    float a = texture2D(noiseMap, uv * .11 + time * .00035).r;
    float b = texture2D(noiseMap, uv * .31 - time * .0005).g;
    float c = texture2D(noiseMap, uv * .93 + time * .0008).r;
    return a * .6 + b * .28 + c * .12;
  }
  void main() {
    vec3 d = normalize(vDir);
    float up = max(d.y, 0.);
    float toSun = max(dot(d, sunDir), 0.);
    vec3 col = mix(horizon, zenith, pow(up, .42));
    // Air scatters forward, so the horizon burns towards the sun and cools away from it.
    col = mix(col, glow, pow(toSun, 5.) * (1. - pow(up, .55)) * .75);
    col += glow * (pow(toSun, 90.) * .35 + pow(toSun, 14.) * .1) * (1. - clouds * .6);
    if (stars > .01 && d.y > 0.) {
      vec3 g = floor(d * 190.);
      float h = fract(sin(dot(g, vec3(12.99, 78.23, 37.72))) * 43758.55);
      vec3 f = fract(d * 190.) - .5;
      float twinkle = .7 + .3 * sin(time * 2. + h * 300.);
      col += step(.9975, h) * smoothstep(.45, .05, length(f)) * stars * twinkle * smoothstep(.02, .3, d.y) * vec3(.9, .95, 1.1);
    }
    float shape = 0.;
    if (d.y > .015) {
      vec2 uv = d.xz / (d.y + .16);
      float density = cover(uv);
      float edge = mix(.74, .3, clouds);
      shape = smoothstep(edge, edge + .26, density);
      // Sample again towards the sun: thicker there means this side is in shade.
      float ahead = smoothstep(edge, edge + .3, cover(uv + sunDir.xz * .22));
      vec3 lit = mix(cloud, shade, clamp(ahead * .85 + shape * .35 - .1, 0., 1.));
      lit += sun * pow(toSun, 10.) * (1. - shape) * .9;
      lit += flash * vec3(.75, .82, 1.) * shape * .9;
      col = mix(col, lit, shape * smoothstep(.015, .16, d.y) * .95);
    }
    float orb = smoothstep(.9994, .99985, dot(d, sunDir)) * disc * (1. - shape * .9) * (1. - smoothstep(.45, .8, clouds) * .93);
    col += sun * orb * (stars > .5 ? 2.2 : 9.);
    col = mix(col, horizon * .72, smoothstep(0., -.25, d.y));
    col += flash * .12;
    gl_FragColor = vec4(col, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export class Sky {
  readonly now: Mixed = resolve("golden");
  readonly sunDirection = new Vector3();
  readonly light = new DirectionalLight(0xffffff, 1);
  readonly bounce = new HemisphereLight(0xffffff, 0x445544, 0.3);
  readonly fog = new FogExp2(0xffffff, 0.001);
  readonly cube: WebGLCubeRenderTarget;
  /** 0 to 1, briefly, when lightning strikes. */
  flash = 0;
  private from: Mixed | null = null;
  private to: Mixed | null = null;
  private progress = 1;
  private length = 1;
  private material: ShaderMaterial;
  private dome: Mesh;
  private studio = new Scene();
  private cubeCamera: CubeCamera;
  private pmrem: PMREMGenerator;
  private ambient: WebGLRenderTarget | null = null;
  private sinceBake = 99;

  constructor(
    private renderer: WebGLRenderer,
    private scene: Scene,
    noiseMap: DataTexture,
    quality: Quality,
  ) {
    const n = this.now;
    this.material = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: {
        sunDir: { value: this.sunDirection }, sun: { value: n.sun }, zenith: { value: n.zenith }, horizon: { value: n.horizon }, glow: { value: n.glow }, cloud: { value: n.cloud }, shade: { value: n.shade },
        clouds: { value: 0 }, stars: { value: 0 }, time: { value: 0 }, flash: { value: 0 }, disc: { value: 1 }, noiseMap: { value: noiseMap },
      },
      vertexShader: "varying vec3 vDir; void main(){ vDir = (modelMatrix * vec4(position, 0.)).xyz; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }",
      fragmentShader: FRAGMENT,
    });
    this.dome = new Mesh(new BoxGeometry(10, 10, 10), this.material);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    scene.add(this.dome);
    this.studio.add(new Mesh(this.dome.geometry, this.material));
    this.studio.children[0].frustumCulled = false;
    this.cube = new WebGLCubeRenderTarget(quality.level === "low" ? 64 : 128, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    this.cubeCamera = new CubeCamera(0.1, 50, this.cube);
    this.pmrem = new PMREMGenerator(renderer);
    scene.fog = this.fog;
    scene.add(this.light, this.light.target, this.bounce);
    this.light.castShadow = quality.shadow > 0;
    if (quality.shadow) {
      const s = this.light.shadow;
      s.mapSize.setScalar(quality.shadow);
      Object.assign(s.camera, { left: -58, right: 58, top: 58, bottom: -58, near: 1, far: 420 });
      s.bias = -0.0005;
      s.normalBias = 0.12;
      s.radius = 3;
    }
    this.apply();
  }

  set(name: WeatherName, seconds: number) {
    this.from = { ...this.now, ...Object.fromEntries(COLORS.map((k) => [k, this.now[k].clone()])) } as Mixed;
    this.to = resolve(name);
    // Turn the short way round the compass.
    this.to.bearing = this.from.bearing + (((this.to.bearing - this.from.bearing + 540) % 360) - 180);
    this.progress = 0;
    this.length = Math.max(0.001, seconds);
  }

  update(delta: number, time: number, focus: Vector3) {
    if (this.from && this.to && this.progress < 1) {
      this.progress = Math.min(1, this.progress + delta / this.length);
      const t = this.progress * this.progress * (3 - 2 * this.progress);
      for (const k of COLORS) this.now[k].lerpColors(this.from[k], this.to[k], t);
      for (const k of NUMBERS) this.now[k] = this.from[k] + (this.to[k] - this.from[k]) * t;
      this.apply();
    }
    const u = this.material.uniforms;
    u.time.value = time;
    u.flash.value = this.flash;
    this.sinceBake += delta;
    if (this.sinceBake > (this.progress < 1 ? 0.6 : 12)) this.bake();
    this.light.target.position.copy(focus);
    this.light.position.copy(focus).addScaledVector(this.sunDirection, 200);
    this.light.intensity = this.now.power + this.flash * 5;
  }

  private apply() {
    const n = this.now;
    const h = (n.height * Math.PI) / 180;
    const b = (n.bearing * Math.PI) / 180;
    this.sunDirection.set(Math.sin(b) * Math.cos(h), Math.sin(h), Math.cos(b) * Math.cos(h));
    const u = this.material.uniforms;
    u.clouds.value = n.clouds;
    u.stars.value = n.stars;
    this.light.color.copy(n.sun);
    this.fog.color.copy(n.horizon).lerp(n.glow, 0.12);
    this.fog.density = n.fog;
    this.bounce.color.copy(n.zenith).lerp(n.horizon, 0.5);
    this.bounce.groundColor.copy(n.deep).lerp(n.shallow, 0.4);
    this.bounce.intensity = n.ambient * 0.55;
    this.scene.environmentIntensity = n.ambient * 0.8;
    this.renderer.toneMappingExposure = n.exposure;
  }

  /** Redraws the reflected sky and the ambient light from the current weather. */
  bake() {
    this.sinceBake = 0;
    // The disc is left out here: its light comes from the directional light, and it would only sparkle.
    this.material.uniforms.disc.value = 0;
    const flash = this.material.uniforms.flash.value;
    this.material.uniforms.flash.value = 0;
    this.cubeCamera.update(this.renderer, this.studio);
    const next = this.pmrem.fromCubemap(this.cube.texture, this.ambient as never);
    this.ambient = next;
    this.scene.environment = next.texture as Texture;
    this.material.uniforms.disc.value = 1;
    this.material.uniforms.flash.value = flash;
  }

  dispose() {
    this.cube.dispose();
    this.ambient?.dispose();
    this.pmrem.dispose();
  }
}
