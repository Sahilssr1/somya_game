/** Every surface is generated here: colour, relief and roughness come from the same noise, so they agree. */
import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace, type Texture } from "three";

/** Value noise on a wrapping grid, so that textures tile without a seam. */
function lattice(size: number, seed: number) {
  const grid = new Float32Array(size * size);
  let a = seed >>> 0;
  for (let i = 0; i < grid.length; i++) {
    a = (Math.imul(a ^ (a >>> 15), 2246822519) + 0x9e3779b9) >>> 0;
    grid[i] = ((a ^ (a >>> 13)) >>> 0) / 4294967295;
  }
  /** `px` and `py` are the periods after which the pattern repeats, as powers of two. */
  return (x: number, y: number, px: number, py: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const mx = Math.min(size, px) - 1;
    const my = Math.min(size, py) - 1;
    const a00 = grid[(y0 & my) * size + (x0 & mx)];
    const a10 = grid[(y0 & my) * size + ((x0 + 1) & mx)];
    const a01 = grid[((y0 + 1) & my) * size + (x0 & mx)];
    const a11 = grid[((y0 + 1) & my) * size + ((x0 + 1) & mx)];
    return a00 + (a10 - a00) * u + (a01 - a00) * v + (a00 - a10 - a01 + a11) * u * v;
  };
}

/** Fractal noise from 0 to 1. `fx` and `fy` are cells across the texture and must be powers of two. */
export function fbm(width: number, height: number, fx: number, fy: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(width * height);
  const noise = lattice(256, seed);
  let total = 0;
  for (let o = 0, amp = 0.5; o < octaves; o++, amp *= 0.5) {
    total += amp;
    const sx = (fx * 2 ** o) / width;
    const sy = (fy * 2 ** o) / height;
    for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) out[i] += amp * noise(x * sx, y * sy, fx * 2 ** o, fy * 2 ** o);
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function texture(data: Uint8Array, width: number, height: number, color: boolean): DataTexture {
  const t = new DataTexture(data, width, height, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (color) t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function paint(width: number, height: number, color: boolean, pixel: (i: number) => [number, number, number]): DataTexture {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const [r, g, b] = pixel(i);
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = 255;
  }
  return texture(data, width, height, color);
}

/** Tangent-space normals from a height field. */
export function normals(height: Float32Array, width: number, rows: number, strength: number): DataTexture {
  const at = (x: number, y: number) => height[((y + rows) % rows) * width + ((x + width) % width)];
  return paint(width, rows, false, (i) => {
    const x = i % width;
    const y = Math.floor(i / width);
    const nx = (at(x - 1, y) - at(x + 1, y)) * strength;
    const ny = (at(x, y - 1) - at(x, y + 1)) * strength;
    const l = Math.hypot(nx, ny, 1);
    return [(nx / l) * 127 + 128, (ny / l) * 127 + 128, (1 / l) * 127 + 128];
  });
}

/** Roughness lives in the green channel. */
export const roughness = (source: Float32Array, width: number, rows: number, low: number, high: number) =>
  paint(width, rows, false, (i) => {
    const v = Math.min(255, Math.max(0, (low + (high - low) * source[i]) * 255));
    return [255, v, 0];
  });

const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t) as [number, number, number];

/** Dark walnut: long wavy grain, fine pores, and a finish worn unevenly. */
export function walnut(size: number) {
  const warp = fbm(size, size, 2, 8, 4, 11);
  const pores = fbm(size, size, 8, 128, 2, 29);
  const cloud = fbm(size, size, 4, 4, 4, 47);
  const height = new Float32Array(size * size);
  const grain = new Float32Array(size * size);
  for (let y = 0, i = 0; y < size; y++)
    for (let x = 0; x < size; x++, i++) {
      const ring = Math.sin((y / size) * Math.PI * 2 * 9 + warp[i] * 16);
      grain[i] = 0.5 + 0.5 * ring * 0.62 + (pores[i] - 0.5) * 0.75;
      height[i] = grain[i] * 0.5 + pores[i] * 0.7;
    }
  return {
    map: paint(size, size, true, (i) => {
      const base = mix([42, 25, 18], [104, 66, 42], Math.min(1, Math.max(0, grain[i])));
      return mix(base, [24, 20, 26], Math.max(0, 0.62 - cloud[i]) * 1.3);
    }),
    normalMap: normals(height, size, size, 2.2),
    roughnessMap: roughness(cloud, size, size, 0.28, 0.78),
  };
}

/** Glazed ceramic: nearly flat, with the slow ripple and small pits of a hand-dipped glaze. */
export function glaze(size: number) {
  const ripple = fbm(size, size, 4, 4, 3, 5);
  const pits = fbm(size, size, 32, 32, 2, 71);
  return { ripple, pits, roughnessMap: roughness(fbm(size, size, 4, 4, 4, 83), size, size, 0.3, 0.72) };
}

/** Heavy cotton paper. */
export function paperGrain(size: number) {
  const fibre = fbm(size, size, 32, 32, 4, 17);
  return { normalMap: normals(fibre, size, size, 3), roughnessMap: roughness(fibre, size, size, 0.75, 1) };
}

/** Soft round shadow for the point where an object meets the desk: contact occlusion baked into a sprite. */
export function contactShadow(square = true): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.filter = "blur(9px)";
  g.fillStyle = "#000";
  if (square) g.fillRect(24, 24, 80, 80);
  else {
    g.arc(64, 64, 42, 0, 7);
    g.fill();
  }
  return new CanvasTexture(c);
}

export function softDot(): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.35, "rgba(255,255,255,0.45)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

export const serif = () => getComputedStyle(document.querySelector("h1") ?? document.body).fontFamily;
export const sans = () => getComputedStyle(document.body).fontFamily;

/** Web fonts load on demand, so ask for the exact letters before drawing them. */
export const loadGlyphs = (text: string, family: string, weight = 500, style = "normal") =>
  Promise.race([document.fonts.load(`${style} ${weight} 48px ${family}`, text), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
