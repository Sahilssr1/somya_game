/** Scanned surfaces. Several of each size share one array texture, so that one material can show them all. */
import { file } from "./files";
import { DataArrayTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, type Object3D, RepeatWrapping, RGBAFormat, SRGBColorSpace, Texture, TextureLoader, UnsignedByteType, type WebGLProgramParametersWithUniforms } from "three";
import { shared } from "@/voyage/island";
import { type Materials, translucent } from "@/voyage/materials";

/** A webp of square pictures stacked on top of one another. */
async function stack(name: string, srgb: boolean, anisotropy: number): Promise<DataArrayTexture> {
  const picture = await createImageBitmap(await (await fetch(file(`${name}.webp`))).blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const { width, height } = picture;
  const canvas = typeof OffscreenCanvas === "undefined" ? Object.assign(document.createElement("canvas"), { width, height }) : new OffscreenCanvas(width, height);
  const c = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  c.drawImage(picture, 0, 0);
  picture.close();
  const t = new DataArrayTexture(new Uint8Array(c.getImageData(0, 0, width, height).data.buffer), width, width, height / width);
  t.format = RGBAFormat;
  t.type = UnsignedByteType;
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  // The copy on the graphics card is enough.
  t.onUpdate = () => {
    (t.image as { data: Uint8Array | null }).data = null;
    t.onUpdate = null;
  };
  return t;
}
export interface Surfaces {
  land: { color: DataArrayTexture; relief: DataArrayTexture };
  wood: { color: DataArrayTexture; relief: DataArrayTexture };
  gear: { color: DataArrayTexture; relief: DataArrayTexture };
  ash: Texture;
  oak: Texture;
  dispose(): void;
}
export async function loadSurfaces(fine: boolean, anisotropy: number): Promise<Surfaces> {
  const tag = fine ? "" : "-s";
  const leaf = async (name: string) => {
    const t = await new TextureLoader().loadAsync(file(`leaf-${name}.webp`));
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = Math.min(4, anisotropy);
    return t;
  };
  const [lc, ln, wc, wn, gc, gn, ash, oak] = await Promise.all([
    stack(`land${tag}-c`, true, anisotropy), stack(`land${tag}-n`, false, anisotropy), stack("wood-c", true, anisotropy), stack("wood-n", false, anisotropy), stack("gear-c", false, 4), stack("gear-n", false, 4), leaf("ash"), leaf("oak"),
  ]);
  return {
    land: { color: lc, relief: ln }, wood: { color: wc, relief: wn }, gear: { color: gc, relief: gn }, ash, oak,
    dispose: () => [lc, ln, wc, wn, gc, gn, ash, oak].forEach((t) => t.dispose()),
  };
}

type Shader = WebGLProgramParametersWithUniforms;
const VARYINGS = "\nvarying vec3 vWorld; varying vec3 vUp;";

/** Sand, grass, forest floor, cliff and moss, chosen by height, steepness and wear, each from a scan. */
export function groundMaterial(s: Surfaces, m: Materials, rich: boolean): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 1 });
  material.onBeforeCompile = (shader: Shader) => {
    Object.assign(shader.uniforms, { landC: { value: s.land.color }, landN: { value: s.land.relief }, noiseMap: { value: m.noise }, foamMap: { value: m.foam }, time: shared.time, wet: shared.wet, sea: shared.wind });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute float wear; varying float vWear;${VARYINGS}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position, 1.)).xyz; vUp = normal; vWear = wear;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nprecision highp sampler2DArray; varying float vWear;${VARYINGS} uniform sampler2DArray landC, landN; uniform sampler2D noiseMap, foamMap; uniform float time, wet, sea; float landRough; vec3 landTilt;`)
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        vec3 big = texture2D(noiseMap, vWorld.xz * .0085).rgb;
        vec3 mid = texture2D(noiseMap, vWorld.xz * .055).rgb;
        float steep = 1. - vUp.y;
        float h = vWorld.y + (mid.r - .5) * 2.6;
        float rock = smoothstep(.16, .30, steep + (mid.g - .5) * .16);
        float green = smoothstep(1.7, 3.2, h) * (1. - rock);
        float floorW = clamp(max(smoothstep(.52, .68, big.g) * .85, vWear) + (mid.b - .5) * .5 * vWear, 0., 1.) * green;
        vec4 w = vec4(1. - green - rock, green - floorW, floorW, rock);
        w = max(w, 0.);
        float away = length(vViewPosition);
        float coarse = smoothstep(14., 60., away);
        vec2 uv = vWorld.xz * .36; vec2 uw = vWorld.zx * .083;
        vec2 dx = dFdx(vWorld.xz), dy = dFdy(vWorld.xz);
        vec3 col = vec3(0.); vec3 tilt = vec3(0.); float shine = 0.; float total = 0.;
        // Grains, blades and stones stand above one another where two grounds meet.
        #define LAY(i, amount) if (amount > .015) { vec3 c = textureGrad(landC, vec3(uv, i), dx * .36, dy * .36).rgb; vec3 f = textureGrad(landC, vec3(uw, i), dx.yx * .083, dy.yx * .083).rgb; vec3 n = textureGrad(landN, vec3(uv, i), dx * .36, dy * .36).rgb; float k = pow(amount, 1.4) * (.35 + dot(c, vec3(.9))); col += mix(c, f, coarse * .75 + .18) * k; tilt += vec3(n.x - .5, 0., .5 - n.y) * k * (1. - coarse * .7); shine += n.z * k; total += k; }
        LAY(0., w.x) LAY(1., w.y) LAY(2., w.z)
        if (w.w > .015) {
          vec3 a = abs(vUp); vec2 side = (a.x > a.z ? vWorld.zy : vWorld.xy) * .16; vec2 sx = dFdx(side), sy = dFdy(side);
          // The plane jumps at the corner of a cliff, so the derivatives are kept within reason.
          float big2 = max(max(length(sx), length(sy)) , .0001); float cap = min(1., max(length(dFdx(vWorld)), length(dFdy(vWorld))) * .2 / big2); sx *= cap; sy *= cap;
          float moss = smoothstep(.45, .62, mid.b + big.r * .25) * smoothstep(.62, .25, steep); float layer = moss > .5 ? 4. : 3.;
          vec3 c = textureGrad(landC, vec3(side, layer), sx, sy).rgb; vec3 c2 = textureGrad(landC, vec3(side * .27, 3.), sx * .27, sy * .27).rgb; vec3 n = textureGrad(landN, vec3(side, layer), sx, sy).rgb;
          float k = w.w * (.5 + dot(c, vec3(.9))); col += mix(c, c2, .35 + coarse * .4) * k; tilt += (a.x > a.z ? vec3(0., n.y - .5, n.x - .5) : vec3(n.x - .5, n.y - .5, 0.)) * 1.5 * k; shine += n.z * k; total += k;
        }
        col /= max(total, .001); tilt /= max(total, .001); shine /= max(total, .001);
        col *= .78 + big.r * .34 + (mid.g - .5) * .18;
        // Waves run up the sand and leave it dark and shining as they drain away.
        float run = .28 + sea * .34;
        float swash = sin(time * .75 - 1.1 + texture2D(noiseMap, vWorld.xz * .02).r * 7.) * .5 + .5;
        float reach = swash * run;
        float tide = smoothstep(run + .75, .05, vWorld.y + (mid.r - .5) * .5);
        float film = smoothstep(reach + .12, reach - .1, vWorld.y) * step(0., vWorld.y);
        col *= mix(1., .47, max(tide, wet * .55));
        landRough = mix(clamp(shine * 1.02, .35, 1.), .2, max(tide * .85 * (1. - rock * .4), wet * .6));
        float lace = texture2D(foamMap, vWorld.xz * .16 + vec2(0., time * .01)).r;
        float edge = smoothstep(.2, .0, abs(vWorld.y - reach)) * step(-.3, vWorld.y) * (1. - rock);
        col = mix(col, vec3(.86, .88, .86), clamp(edge * smoothstep(.25, .7, lace + edge * .4) + film * .22 * smoothstep(.45, .8, lace), 0., 1.) * .8);
        landRough = mix(landRough, .08, film * .8);
        tilt *= 1. - film * .85;
        if (vWorld.y < .1) {
          float a = texture2D(noiseMap, vWorld.xz * .07 + time * .013).r, b = texture2D(noiseMap, vWorld.xz * .08 - time * .011).g;
          col *= .75 + pow(clamp(1.3 - abs(a - b) * 5., 0., 1.4), 4.) * .6;
        }
        landTilt = tilt;
        diffuseColor.rgb = col;`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = landRough;")
      .replace("#include <normal_fragment_maps>", `normal = normalize((viewMatrix * vec4(normalize(vUp + landTilt * ${rich ? "1.9" : "1.5"}), 0.)).xyz);`);
  };
  return material;
}

/** Planks, bark or stone laid over an object by its position in the world, so that no model needs its own picture. */
export function clad(array: Surfaces["wood"], layer: number, metres: number, options: { color?: number; upright?: boolean; relief?: number; rough?: number } = {}): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: options.color ?? 0xffffff, roughness: options.rough ?? 1 });
  const k = (1 / metres).toFixed(4);
  material.customProgramCacheKey = () => `clad${layer}|${k}|${options.upright}|${options.relief}`;
  material.onBeforeCompile = (shader: Shader) => {
    Object.assign(shader.uniforms, { cladC: { value: array.color }, cladN: { value: array.relief }, wet: shared.wet });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLocal; varying vec3 vFace;").replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
       vLocal = position; vFace = normal;
       #ifdef USE_INSTANCING
         // Every copy starts somewhere else on the surface.
         vLocal = position * length(instanceMatrix[0].xyz) + fract(instanceMatrix[3].xyz * .37) * 7.;
       #endif`,
    );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nprecision highp sampler2DArray; varying vec3 vLocal; varying vec3 vFace; uniform sampler2DArray cladC, cladN; uniform float wet; vec3 cladTilt; float cladRough;")
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        vec3 cw = pow(abs(normalize(vFace)), vec3(6.)); cw /= cw.x + cw.y + cw.z;
        vec2 ux = ${options.upright ? "vLocal.zy" : "vLocal.zy"} * ${k}, uy = vLocal.xz * ${k}, uz = vLocal.xy * ${k};
        vec3 cc = vec3(0.), cn = vec3(0.); float cr = 0.;
        vec3 t;
        t = texture(cladN, vec3(ux, ${layer}.)).rgb; cc += texture(cladC, vec3(ux, ${layer}.)).rgb * cw.x; cn += vec3(0., t.y - .5, t.x - .5) * cw.x; cr += t.z * cw.x;
        t = texture(cladN, vec3(uy, ${layer}.)).rgb; cc += texture(cladC, vec3(uy, ${layer}.)).rgb * cw.y; cn += vec3(t.x - .5, 0., t.y - .5) * cw.y; cr += t.z * cw.y;
        t = texture(cladN, vec3(uz, ${layer}.)).rgb; cc += texture(cladC, vec3(uz, ${layer}.)).rgb * cw.z; cn += vec3(t.x - .5, t.y - .5, 0.) * cw.z; cr += t.z * cw.z;
        diffuseColor.rgb *= cc * (1. - wet * .4); cladTilt = cn; cladRough = cr * (1. - wet * .45);`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness * cladRough;")
      .replace("#include <normal_fragment_maps>", `normal = normalize(normal + (viewMatrix * vec4(cladTilt, 0.)).xyz * ${(options.relief ?? 1.6).toFixed(2)});`);
  };
  return material;
}

/** Puts scans in place of the painted wood, bark and rock that the landmarks and huts were made with. */
export function reclad(m: Materials, s: Surfaces) {
  const swap = (old: MeshStandardMaterial, next: MeshStandardMaterial) => {
    old.map = old.normalMap = old.roughnessMap = null;
    old.color.copy(next.color);
    old.roughness = next.roughness;
    old.onBeforeCompile = next.onBeforeCompile;
    old.customProgramCacheKey = next.customProgramCacheKey;
    old.needsUpdate = true;
  };
  swap(m.bark, clad(s.wood, 0, 1.5, { relief: 2.2 }));
  swap(m.rock, clad(s.land, 3, 4.2, { relief: 2.4, color: 0xe9e4da }));
  return {
    wall: clad(s.wood, 1, 1.9, { color: 0xd8c4a8 }),
    beam: clad(s.wood, 2, 1.4, { color: 0xc7b299 }),
    board: clad(s.wood, 3, 1.3, { color: 0xffffff }),
    moss: clad(s.land, 4, 3.4, { relief: 2.2 }),
  };
}
/** Branches and leaves between the camera and the player give way, so that a wood never hides the one walking in it. */
function melt(shader: Shader) {
  shader.uniforms.peek = shared.peek;
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec4 peek;").replace(
    "#include <alphatest_fragment>",
    `#include <alphatest_fragment>
     float away = length(vViewPosition);
     float open = max(smoothstep(1.15, .75, length((gl_FragCoord.xy - peek.xy) * vec2(1.35, 1.)) / peek.z) * smoothstep(peek.w, peek.w - .9, away), smoothstep(1.5, .9, away));
     if (open > fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard;`,
  );
}
/** The bark of living trees. */
export function barkMaterial(s: Surfaces): MeshStandardMaterial {
  const m = clad(s.wood, 0, 1.5, { relief: 2.2 });
  const before = m.onBeforeCompile;
  m.customProgramCacheKey = () => "living-bark";
  m.onBeforeCompile = (shader, r) => {
    before(shader, r);
    melt(shader);
  };
  return m;
}
export function leafMaterial(map: Texture, color: number): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map, color, alphaTest: 0.38, side: DoubleSide, roughness: 0.85 });
  m.onBeforeCompile = (shader) => {
    melt(shader);
  };
  return translucent(m, 0.42);
}
export const freeze = (o: Object3D) => {
  o.updateMatrixWorld(true);
  o.traverse((c) => {
    c.matrixAutoUpdate = false;
    c.matrixWorldAutoUpdate = false;
  });
};
