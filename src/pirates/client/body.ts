/**
 * People. A figure is one skinned mesh and one draw: cloth, leather, skin, hair and steel are told apart by a number on
 * every vertex, which picks a scanned surface. Sleeves, breeches and coats are single tubes that bend over the joints.
 */
import { Bone, BufferAttribute, BufferGeometry, Color, DoubleSide, type InterleavedBufferAttribute, type Material, Matrix4, type Mesh, MeshStandardMaterial, type Object3D, Skeleton, SkinnedMesh, Sphere, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Materials } from "@/voyage/materials";
import { fbm } from "@/voyage/noise";
import { type Look as FaceLook, Pirate } from "@/voyage/pirate";
import type { Surfaces } from "./surfaces";

export interface Look extends FaceLook {
  /** What is worn over the shirt. */
  dress?: "coat" | "vest" | "shirt" | "robe";
  sash?: number;
  breeches?: number;
  /** 1 is ordinary; a brute is 1.25. */
  bulk?: number;
  /** Narrower shoulders and waist. */
  slight?: boolean;
  epaulettes?: boolean;
}
/** Which scan a vertex wears. */
const WOOL = 0;
const LINEN = 1;
const LEATHER = 2;
const STEEL = 3;
const BRASS = 4;
const SKIN = 5;
const HAIR = 6;
const EYE = 7;

/** Bones, in the order of the motion clips, then the ones only we move. */
const BONES: [name: string, parent: number, x: number, y: number, z: number][] = [
  ["hips", -1, 0, 0.94, 0], ["spine", 0, 0, 1.05, 0], ["chest", 1, 0, 1.2, -0.005], ["head", 2, 0, 1.56, 0.005],
  ["armL", 2, 0.208, 1.452, -0.008], ["foreL", 4, 0.208, 1.166, -0.008], ["handL", 5, 0.208, 0.898, -0.008],
  ["armR", 2, -0.208, 1.452, -0.008], ["foreR", 7, -0.208, 1.166, -0.008], ["handR", 8, -0.208, 0.898, -0.008],
  ["legL", 0, 0.092, 0.9, 0], ["shinL", 10, 0.092, 0.485, 0], ["footL", 11, 0.092, 0.085, -0.012],
  ["legR", 0, -0.092, 0.9, 0], ["shinR", 13, -0.092, 0.485, 0], ["footR", 14, -0.092, 0.085, -0.012],
  ["blade", 9, -0.208, 0.83, 0], ["tail", 0, 0, 0.98, -0.1], ["jaw", 3, 0, 1.715, 0.005],
  ["lidL", 3, 0.0325, 1.7305, 0.0885], ["lidR", 3, -0.0325, 1.7305, 0.0885], ["browL", 3, 0.0335, 1.758, 0.108], ["browR", 3, -0.0335, 1.758, 0.108],
];
export const BONE = Object.fromEntries(BONES.map(([n], i) => [n, i])) as Record<string, number>;
export const REST = BONES.map(([, , x, y, z]) => new Vector3(x, y, z));
// Lids, brows and jaw turn about points that moved with the head.
for (const [i, [name]] of BONES.entries()) if (/^(jaw|lid|brow)/.test(name)) REST[i].set(REST[i].x * 1.1, (REST[i].y - 1.6) * 1.06 + 1.566, REST[i].z * 1.08 + 0.004);
export const THIGH = 0.415;
export const SHIN = 0.4;
export const ANKLE = 0.085;

type Weights = [bone: number, weight: number][];
interface Ring {
  at: [number, number, number];
  rx: number;
  rz: number;
  w: Weights;
  /** Depth of the folds here. */
  fold?: number;
  /** For open garments: half the gap at the front, in radians. */
  gap?: number;
  squareness?: number;
}
class Sewing {
  private parts: BufferGeometry[] = [];
  constructor(
    private seed: number,
    /** Share of the full number of points. */
    private detail = 1,
  ) {}
  add(g: BufferGeometry, color: Color, gear: number, weights: (x: number, y: number, z: number) => Weights, both = false) {
    const own = g.index ? g.toNonIndexed() : g;
    const p = own.attributes.position;
    const n = p.count;
    const c = new Float32Array(n * 3);
    const k = new Float32Array(n);
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      c.set([color.r, color.g, color.b], i * 3);
      k[i] = gear;
      const w = weights(p.getX(i), p.getY(i), p.getZ(i));
      const total = w.reduce((s, [, v]) => s + v, 0) || 1;
      w.slice(0, 4).forEach(([bone, v], j) => {
        si[i * 4 + j] = bone;
        sw[i * 4 + j] = v / total;
      });
    }
    const out = new BufferGeometry();
    for (const a of ["position", "normal", "uv"]) {
      const from = own.attributes[a] as BufferAttribute | InterleavedBufferAttribute | undefined;
      const size = a === "uv" ? 2 : 3;
      const data = new Float32Array(n * size);
      if (from) for (let i = 0; i < n; i++) for (let j = 0; j < size; j++) data[i * size + j] = from.getComponent(i, j);
      out.setAttribute(a, new BufferAttribute(data, size));
    }
    out.setAttribute("color", new BufferAttribute(c, 3));
    out.setAttribute("gear", new BufferAttribute(k, 1));
    out.setAttribute("skinIndex", new BufferAttribute(si, 4));
    out.setAttribute("skinWeight", new BufferAttribute(sw, 4));
    this.parts.push(out);
    if (both) {
      const back = out.clone();
      for (const a of Object.values(back.attributes) as BufferAttribute[]) {
        const d = a.array;
        const s = a.itemSize;
        for (let i = 0; i < n; i += 3) for (let j = 0; j < s; j++) [d[i * s + j], d[(i + 1) * s + j]] = [d[(i + 1) * s + j], d[i * s + j]];
      }
      const normal = back.attributes.normal;
      const position = back.attributes.position;
      for (let i = 0; i < n; i++) {
        // The lining lies a hair inside the cloth.
        position.setXYZ(i, position.getX(i) - normal.getX(i) * 0.004, position.getY(i), position.getZ(i) - normal.getZ(i) * 0.004);
        normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
      }
      this.parts.push(back);
    }
  }
  /** A garment drawn through rings, smooth between them, with folds where cloth would gather. */
  tube(rings: Ring[], color: Color, gear: number, options: { around?: number; between?: number; both?: boolean; cap?: boolean } = {}) {
    const around = Math.max(6, Math.round((options.around ?? 20) * this.detail));
    const between = Math.max(1, Math.round((options.between ?? 3) * this.detail));
    const rows: { ring: Ring; v: number }[] = [];
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;
    let length = 0;
    for (let i = 0; i < rings.length; i++) {
      const a = rings[i];
      const b = rings[i + 1];
      if (!b) {
        rows.push({ ring: a, v: length });
        break;
      }
      const p = rings[i - 1] ?? a;
      const q = rings[i + 2] ?? b;
      const step = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1], b.at[2] - a.at[2]);
      for (let k = 0; k < between; k++) {
        const t = k / between;
        // Catmull-Rom for the outline; weights and folds run straight.
        const curve = (f: (r: Ring) => number) => {
          const [A, B, C, D] = [f(p), f(a), f(b), f(q)];
          return 0.5 * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t * t + (3 * B - A - 3 * C + D) * t ** 3);
        };
        const w = new Map<number, number>();
        for (const [bone, v] of a.w) w.set(bone, v * (1 - t));
        for (const [bone, v] of b.w) w.set(bone, (w.get(bone) ?? 0) + v * t);
        rows.push({
          v: length + step * t,
          ring: { at: [curve((r) => r.at[0]), curve((r) => r.at[1]), curve((r) => r.at[2])], rx: curve((r) => r.rx), rz: curve((r) => r.rz), w: [...w], fold: mix(a.fold ?? 0, b.fold ?? 0, t), gap: a.gap === undefined ? undefined : mix(a.gap, b.gap ?? a.gap, t), squareness: mix(a.squareness ?? 0, b.squareness ?? 0, t) },
        });
      }
      length += step;
    }
    const open = rings[0].gap !== undefined;
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    const weights: Weights[] = [];
    const s = this.seed;
    for (const { ring: r, v } of rows)
      for (let i = 0; i <= around; i++) {
        const t = i / around;
        // Zero is the front, so that open garments part there.
        const a = open ? (r.gap ?? 0) + t * (Math.PI * 2 - 2 * (r.gap ?? 0)) : t * Math.PI * 2;
        const wave = (fbm(Math.cos(a) * 2.2 + s, v * 7 + Math.sin(a) * 2.2 + s, 3) - 0.5) * 2 + Math.sin(a * 7 + s + v * 3) * 0.28;
        const k = 1 + (wave * (r.fold ?? 0)) / Math.max(r.rx, 0.02);
        const sq = 1 + (r.squareness ?? 0) * Math.abs(Math.sin(a * 2)) * 0.14;
        position.push(r.at[0] + Math.sin(a) * r.rx * k * sq, r.at[1], r.at[2] + Math.cos(a) * r.rz * k * sq);
        uv.push(t * Math.PI * (r.rx + r.rz), v);
        weights.push(r.w);
      }
    const row = around + 1;
    for (let j = 0; j < rows.length - 1; j++)
      for (let i = 0; i < around; i++) {
        const a = j * row + i;
        // Garments are drawn from the top down.
        index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
      }
    if (options.cap) {
      const last = rows.length - 1;
      const centre = position.length / 3;
      const r = rows[last].ring;
      position.push(...r.at);
      uv.push(0, 0);
      weights.push(r.w);
      for (let i = 0; i < around; i++) index.push(last * row + i, centre, last * row + i + 1);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(index);
    g.computeVertexNormals();
    if (!open) {
      // Close the seam, where the two edges were lit separately.
      const n = g.attributes.normal;
      for (let j = 0; j < rows.length; j++) {
        const [a, b] = [j * row, j * row + around];
        const m = new Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
        n.setXYZ(a, m.x, m.y, m.z);
        n.setXYZ(b, m.x, m.y, m.z);
      }
    }
    const order = g.index!;
    const flat = g.toNonIndexed();
    let at = 0;
    this.add(flat, color, gear, () => weights[order.getX(at++)], options.both);
  }
  done() {
    return mergeGeometries(this.parts);
  }
}

const w1 = (bone: string): Weights => [[BONE[bone], 1]];
const w2 = (a: string, b: string, t: number): Weights => [[BONE[a], 1 - t], [BONE[b], t]];

function tailor(m: Materials, look: Look): BufferGeometry {
  const s = new Sewing(look.seed, (look.detail ?? 1) < 0.3 ? 0.5 : (look.detail ?? 1) < 0.5 ? 0.66 : 1);
  const coat = (m[look.coat] as MeshStandardMaterial).color;
  const white = new Color(0xb9ab90);
  const boots = new Color(0x3a2618);
  const belt = new Color(0x2c1a10);
  const brass = new Color(0xd9a441);
  const sash = new Color(look.sash ?? 0x7a2420);
  const breeches = new Color(look.breeches ?? 0x5b4d3a);
  const waistcoat = new Color(look.coat === "coat" ? 0x8a6a38 : 0x4c3a2a);
  const dress = look.dress ?? "coat";
  const b = look.bulk ?? 1;
  const slim = look.slight ? 0.9 : 1;
  const W = b * slim;

  // ---- Shirt and waistcoat ----
  const torso = (grow: number, waist = 1): Ring[] => [
    { at: [0, 1.515, -0.004], rx: 0.07 + grow, rz: 0.066 + grow, w: w2("chest", "head", 0.35) },
    { at: [0, 1.478, -0.008], rx: 0.125 * W + grow, rz: 0.086 + grow, w: w1("chest"), squareness: 0.5 },
    { at: [0, 1.42, -0.008], rx: 0.186 * W + grow, rz: 0.112 * b + grow, w: w1("chest"), squareness: 0.7 },
    { at: [0, 1.32, 0], rx: 0.187 * W + grow, rz: 0.128 * b + grow + (look.slight ? 0.012 : 0), w: w1("chest"), squareness: 0.4 },
    { at: [0, 1.2, 0.002], rx: 0.166 * W + grow, rz: 0.117 * b + grow, w: w2("chest", "spine", 0.5), fold: 0.004 },
    { at: [0, 1.09, 0.002], rx: 0.15 * W * waist + grow, rz: 0.11 * b * waist + grow, w: w2("spine", "hips", 0.35), fold: 0.005 },
    { at: [0, 1.0, 0], rx: 0.158 * W + grow, rz: 0.116 * b + grow, w: w1("hips"), fold: 0.004 },
  ];
  s.tube(torso(0), dress === "shirt" || dress === "robe" ? white : waistcoat, dress === "shirt" ? LINEN : WOOL, { around: 22 });
  // The shirt shows at the throat, with a loose neckcloth.
  s.tube([{ at: [0, 1.56, 0.004], rx: 0.058, rz: 0.058, w: w2("head", "chest", 0.4) }, { at: [0, 1.525, 0.004], rx: 0.07, rz: 0.07, w: w2("chest", "head", 0.3), fold: 0.008 }, { at: [0, 1.49, 0.004], rx: 0.084, rz: 0.078, w: w1("chest"), fold: 0.01 }], white, LINEN, { around: 16 });
  if (dress !== "robe") s.tube([{ at: [0, 1.5, 0.088], rx: 0.03, rz: 0.02, w: w1("chest"), fold: 0.004 }, { at: [0, 1.45, 0.108], rx: 0.026, rz: 0.016, w: w1("chest"), fold: 0.005 }, { at: [0.004, 1.38, 0.126], rx: 0.036, rz: 0.012, w: w1("chest"), fold: 0.006 }, { at: [0.006, 1.34, 0.13], rx: 0.03, rz: 0.006, w: w1("chest") }], white, LINEN, { around: 10 });

  // ---- Coat ----
  const gapTop = 0.34;
  if (dress === "coat" || dress === "robe") {
    const robe = dress === "robe";
    const g = (v: number) => (robe ? v * 0.25 : v);
    const top = torso(0.02, 1.08).slice(0, 6).map((r, i): Ring => ({ ...r, gap: g([0.5, 0.52, 0.44, 0.4, 0.44, 0.46][i]), fold: 0.007 }));
    const skirt = (t: number): Weights => [[BONE.hips, 1 - t], [BONE.tail, t]];
    s.tube([
      ...top,
      { at: [0, 0.99, -0.004], rx: 0.187 * W, rz: 0.142 * b, w: w1("hips"), fold: 0.008, gap: g(0.5) },
      { at: [0, 0.86, -0.01], rx: 0.215 * W, rz: 0.178 * b, w: skirt(0.3), fold: 0.014, gap: g(0.6) },
      { at: [0, 0.7, -0.018], rx: 0.246 * W, rz: 0.214 * b, w: skirt(0.65), fold: 0.022, gap: g(0.7) },
      { at: [0, 0.52, -0.026], rx: 0.275 * W, rz: 0.246 * b, w: skirt(0.92), fold: 0.03, gap: g(0.78) },
      ...(robe ? [{ at: [0, 0.3, -0.03] as [number, number, number], rx: 0.3 * W, rz: 0.27 * b, w: skirt(1), fold: 0.038, gap: 0.2 }] : []),
    ], coat, WOOL, { around: 40, both: true });
    // Turned collar, and facings in a lighter shade down both fronts.
    const facing = coat.clone().lerp(new Color(0xc9b088), robe ? 0.04 : 0.2);
    s.tube([{ at: [0, 1.545, -0.012], rx: 0.088, rz: 0.088, w: w1("chest"), gap: 0.62 }, { at: [0, 1.515, -0.014], rx: 0.108, rz: 0.104, w: w1("chest"), gap: 0.58 }, { at: [0, 1.468, -0.014], rx: 0.14, rz: 0.118, w: w1("chest"), gap: 0.66 }], facing, WOOL, { around: 18, both: true });
    if (!robe)
      for (const side of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const y = 1.42 - i * 0.065;
          const a = gapTop + 0.3;
          stud(s, side * Math.sin(a) * 0.205 * W, y, Math.cos(a) * 0.15 * b + 0.006, 0.0095, brass, "chest");
        }
        s.tube([{ at: [side * 0.07, 1.46, 0.098], rx: 0.012, rz: 0.008, w: w1("chest") }, { at: [side * 0.088, 1.38, 0.132], rx: 0.034, rz: 0.008, w: w1("chest") }, { at: [side * 0.08, 1.24, 0.14 * b], rx: 0.027, rz: 0.008, w: w1("chest") }, { at: [side * 0.072, 1.1, 0.128 * b], rx: 0.012, rz: 0.006, w: w2("spine", "chest", 0.4) }], facing, WOOL, { around: 8 });
      }
  }
  if (dress === "vest") s.tube(torso(0.014, 1.05).slice(1).map((r, i): Ring => ({ ...r, gap: [0.5, 0.36, 0.28, 0.24, 0.26, 0.4][i], fold: 0.005 })), coat, LEATHER, { around: 30, both: true });
  if (dress === "shirt") s.tube([{ at: [0, 1.01, 0], rx: 0.17 * W, rz: 0.128 * b, w: w1("hips"), fold: 0.01 }, { at: [0, 0.9, 0], rx: 0.192 * W, rz: 0.15 * b, w: w1("hips"), fold: 0.016 }, { at: [0, 0.82, 0], rx: 0.2 * W, rz: 0.158 * b, w: w1("hips"), fold: 0.02 }], white, LINEN, { around: 24, both: true });

  // ---- Sash, belt and baldric ----
  const over = dress === "coat" ? 0.036 : dress === "robe" ? 0.04 : 0.022;
  s.tube([{ at: [0, 1.1, 0], rx: 0.158 * W + over, rz: 0.116 * b + over, w: w2("hips", "spine", 0.4), fold: 0.003 }, { at: [0, 1.065, 0], rx: 0.17 * W + over, rz: 0.128 * b + over, w: w2("hips", "spine", 0.2), fold: 0.007 }, { at: [0, 1.02, 0], rx: 0.17 * W + over, rz: 0.128 * b + over, w: w1("hips"), fold: 0.007 }, { at: [0, 0.985, 0], rx: 0.16 * W + over, rz: 0.118 * b + over, w: w1("hips") }], sash, LINEN, { around: 26 });
  for (const [dx, len] of [[0.13, 0.28], [0.155, 0.22]]) s.tube([{ at: [dx * W, 1.03, 0.1 * b], rx: 0.022, rz: 0.012, w: w1("hips") }, { at: [(dx + 0.012) * W, 1.03 - len * 0.5, 0.125 * b], rx: 0.034, rz: 0.01, w: w1("hips"), fold: 0.006 }, { at: [(dx + 0.016) * W, 1.03 - len, 0.13 * b], rx: 0.042, rz: 0.006, w: w1("hips"), fold: 0.008 }], sash, LINEN, { around: 10, both: true });
  s.tube([{ at: [0, 1.005, 0], rx: 0.18 * W + over, rz: 0.138 * b + over, w: w1("hips") }, { at: [0, 0.965, 0], rx: 0.184 * W + over, rz: 0.142 * b + over, w: w1("hips") }], belt, LEATHER, { around: 28, between: 1 });
  box(s, 0, 0.985, 0.143 * b + over, 0.056, 0.05, 0.012, brass, BRASS, "hips");
  box(s, 0, 0.985, 0.147 * b + over, 0.034, 0.028, 0.012, belt, LEATHER, "hips");
  if (dress !== "robe") {
    // A strap from the right shoulder to the left hip.
    const strap: [number, number, number][] = [];
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const t = Math.cos(a) * 0.5 + 0.5;
      const back = Math.sin(a) > 0 ? 1 : -1;
      strap.push([(-0.1 + (1 - t) * 0.27) * W, 1.475 - (1 - t) * 0.44, Math.abs(Math.sin(a)) * back * (0.155 * b + (dress === "coat" ? 0.014 : 0.004)) * (0.8 + t * 0.12)]);
    }
    band(s, strap, 0.024, 0.006, belt, LEATHER, (y) => (y > 1.25 ? w1("chest") : y > 1.1 ? w2("spine", "chest", (y - 1.1) / 0.15) : w1("hips")));
    // Scabbard, pouch and a flask.
    s.tube([{ at: [0.235 * W, 1.0, 0.03], rx: 0.016, rz: 0.03, w: w1("hips") }, { at: [0.25 * W, 0.72, -0.07], rx: 0.013, rz: 0.026, w: w1("hips") }, { at: [0.26 * W, 0.42, -0.19], rx: 0.009, rz: 0.018, w: w1("hips") }], belt, LEATHER, { around: 8, cap: true });
    box(s, -0.2 * W, 0.93, 0.07, 0.05, 0.09, 0.08, boots, LEATHER, "hips");
    stud(s, -0.228 * W, 0.94, 0.07, 0.01, brass, "hips");
  }

  for (const side of [1, -1] as const) {
    const L = side > 0;
    const [arm, fore, hand, leg, shin, foot] = (L ? ["armL", "foreL", "handL", "legL", "shinL", "footL"] : ["armR", "foreR", "handR", "legR", "shinR", "footR"]) as string[];
    const ax = side * 0.208;
    const grow = b > 1 ? 1.16 : slim;
    // ---- Sleeve: one tube from the collar bone to the wrist ----
    const sleeve = dress === "coat" || dress === "robe";
    const cloth = sleeve ? coat : white;
    const loose = sleeve ? 0 : 0.008;
    s.tube([
      { at: [side * 0.12 * W, 1.488, -0.008], rx: 0.012, rz: 0.03, w: w1("chest") },
      { at: [side * 0.152 * W, 1.476, -0.008], rx: 0.036 * grow, rz: 0.056 * grow, w: w2("chest", arm, 0.25) },
      { at: [side * 0.182 * W, 1.452, -0.008], rx: 0.056 * grow, rz: 0.069 * grow, w: w2("chest", arm, 0.6) },
      { at: [ax, 1.41, -0.008], rx: 0.064 * grow, rz: 0.073 * grow, w: w2("chest", arm, 0.9), fold: 0.004 },
      { at: [ax, 1.36, -0.008], rx: 0.062 * grow + loose, rz: 0.069 * grow + loose, w: w1(arm), fold: 0.007 },
      { at: [ax, 1.25, -0.008], rx: 0.056 * grow + loose, rz: 0.061 * grow + loose, w: w1(arm), fold: 0.007 },
      { at: [ax, 1.2, -0.009], rx: 0.053 * grow + loose, rz: 0.058 * grow + loose, w: w2(arm, fore, 0.25), fold: 0.01 },
      { at: [ax, 1.166, -0.011], rx: 0.052 * grow + loose, rz: 0.058 * grow + loose, w: w2(arm, fore, 0.5), fold: 0.011 },
      { at: [ax, 1.13, -0.009], rx: 0.052 * grow + loose, rz: 0.056 * grow + loose, w: w2(arm, fore, 0.78), fold: 0.01 },
      { at: [ax, 1.05, -0.008], rx: 0.053 * grow + loose, rz: 0.055 * grow + loose, w: w1(fore), fold: 0.008 },
      { at: [ax, sleeve ? 0.97 : 0.935, -0.008], rx: 0.05 * grow + loose, rz: 0.05 * grow + loose, w: w1(fore), fold: 0.006 },
    ], cloth, sleeve ? WOOL : LINEN, { around: 18 });
    if (sleeve) {
      const facing = coat.clone().lerp(new Color(0xc9b088), 0.2);
      s.tube([{ at: [ax, 1.02, -0.008], rx: 0.062, rz: 0.062, w: w1(fore) }, { at: [ax, 1.01, -0.008], rx: 0.076, rz: 0.074, w: w1(fore) }, { at: [ax, 0.935, -0.008], rx: 0.081, rz: 0.079, w: w1(fore), fold: 0.003 }, { at: [ax, 0.928, -0.008], rx: 0.055, rz: 0.055, w: w1(fore) }], facing, WOOL, { around: 20, between: 2 });
      for (let i = 0; i < 3; i++) stud(s, ax + side * 0.077, 0.955 + i * 0.026, 0.018, 0.0075, brass, fore);
    }
    s.tube([{ at: [ax, 0.94, -0.008], rx: 0.044, rz: 0.044, w: w1(fore) }, { at: [ax, 0.912, -0.008], rx: 0.062, rz: 0.06, w: w2(fore, hand, 0.3), fold: 0.012 }, { at: [ax, 0.888, -0.008], rx: 0.056, rz: 0.054, w: w2(fore, hand, 0.55), fold: 0.014 }], white, LINEN, { around: 20, both: true });
    if (look.epaulettes) {
      s.tube([{ at: [side * 0.12, 1.5, -0.008], rx: 0.02, rz: 0.04, w: w1("chest") }, { at: [side * 0.18, 1.512, -0.008], rx: 0.04, rz: 0.055, w: w2("chest", arm, 0.4) }, { at: [side * 0.24, 1.49, -0.008], rx: 0.045, rz: 0.07, w: w2("chest", arm, 0.6) }, { at: [side * 0.262, 1.45, -0.008], rx: 0.03, rz: 0.072, w: w2("chest", arm, 0.7), fold: 0.006 }], brass, BRASS, { around: 14, cap: true });
    }
    // Wrist, under the frill.
    s.tube([{ at: [ax, 0.95, -0.008], rx: 0.03, rz: 0.028, w: w1(fore) }, { at: [ax, 0.89, -0.008], rx: 0.026, rz: 0.03, w: w2(fore, hand, 0.5) }, { at: [ax, 0.86, -0.008], rx: 0.022, rz: 0.036, w: w1(hand) }], (m[look.skin ?? "skin"] as MeshStandardMaterial).color, SKIN, { around: 12 });

    // ---- Breeches, then tall boots with a turned top ----
    const lx = side * 0.092;
    const thigh = (b > 1 ? 1.1 : 1) * (look.slight ? 0.96 : 1);
    s.tube([
      { at: [side * 0.05, 1.0, 0], rx: 0.105 * W, rz: 0.11 * b, w: w1("hips") },
      { at: [side * 0.078, 0.9, -0.004], rx: 0.1 * thigh, rz: 0.113 * thigh, w: w2("hips", leg, 0.5), fold: 0.006 },
      { at: [lx, 0.8, -0.002], rx: 0.09 * thigh, rz: 0.1 * thigh, w: w2("hips", leg, 0.92), fold: 0.008 },
      { at: [lx, 0.66, 0], rx: 0.077 * thigh, rz: 0.083 * thigh, w: w1(leg), fold: 0.008 },
      { at: [lx, 0.55, 0.002], rx: 0.067 * thigh, rz: 0.071 * thigh, w: w2(leg, shin, 0.14), fold: 0.008 },
      { at: [lx, 0.485, 0.004], rx: 0.063 * thigh, rz: 0.067 * thigh, w: w2(leg, shin, 0.5), fold: 0.008 },
      { at: [lx, 0.41, 0], rx: 0.061, rz: 0.066, w: w1(shin), fold: 0.005 },
    ], breeches, WOOL, { around: 18 });
    s.tube([
      { at: [lx, 0.46, 0.002], rx: 0.074, rz: 0.08, w: w2(shin, leg, 0.3) },
      { at: [lx, 0.452, 0.002], rx: 0.09, rz: 0.096, w: w2(shin, leg, 0.25), fold: 0.003 },
      { at: [lx, 0.395, 0], rx: 0.088, rz: 0.094, w: w1(shin), fold: 0.004 },
      { at: [lx, 0.385, 0], rx: 0.07, rz: 0.076, w: w1(shin) },
      { at: [lx, 0.3, -0.008], rx: 0.065, rz: 0.073, w: w1(shin), fold: 0.004 },
      { at: [lx, 0.18, -0.008], rx: 0.05, rz: 0.056, w: w1(shin), fold: 0.006 },
      { at: [lx, 0.12, -0.006], rx: 0.048, rz: 0.055, w: w2(shin, foot, 0.5), fold: 0.006 },
      { at: [lx, 0.075, 0], rx: 0.045, rz: 0.062, w: w1(foot), fold: 0.003 },
    ], boots, LEATHER, { around: 18, between: 2 });
    shoe(s, lx, foot, boots, belt);
  }
  return s.done();
}
function stud(s: Sewing, x: number, y: number, z: number, r: number, color: Color, bone: string) {
  s.tube([{ at: [x, y + r, z], rx: 0.001, rz: 0.001, w: w1(bone) }, { at: [x, y + r * 0.6, z], rx: r * 0.8, rz: r * 0.7, w: w1(bone) }, { at: [x, y, z], rx: r, rz: r * 0.8, w: w1(bone) }, { at: [x, y - r * 0.6, z], rx: r * 0.8, rz: r * 0.7, w: w1(bone) }, { at: [x, y - r, z], rx: 0.001, rz: 0.001, w: w1(bone) }], color, BRASS, { around: 7, between: 1 });
}
function box(s: Sewing, x: number, y: number, z: number, w: number, h: number, d: number, color: Color, gear: number, bone: string) {
  s.tube([{ at: [x, y + h / 2, z], rx: 0.001, rz: 0.001, w: w1(bone) }, { at: [x, y + h / 2, z], rx: w / 2, rz: d / 2, w: w1(bone), squareness: 3 }, { at: [x, y - h / 2, z], rx: w / 2, rz: d / 2, w: w1(bone), squareness: 3 }, { at: [x, y - h / 2, z], rx: 0.001, rz: 0.001, w: w1(bone) }], color, gear, { around: 8, between: 1 });
}
/** A flat strip along a path, standing off the body. */
function band(s: Sewing, path: [number, number, number][], half: number, thick: number, color: Color, gear: number, weights: (y: number) => Weights) {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  path.forEach(([x, y, z], i) => {
    const out = new Vector3(x * 0.4, 0, z).normalize();
    for (const [side, lift] of [[-1, 0], [-1, thick], [1, thick], [1, 0]]) {
      position.push(x + out.x * lift + side * half * 0.75, y + side * half * 0.7, z + out.z * lift);
      uv.push(i * 0.05, side * half);
    }
    if (!i) return;
    const a = (i - 1) * 4;
    for (let k = 0; k < 3; k++) index.push(a + k, a + k + 1, a + k + 4, a + k + 1, a + k + 5, a + k + 4);
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  s.add(g, color, gear, (_x, y) => weights(y), true);
}
function shoe(s: Sewing, x: number, bone: string, color: Color, sole: Color) {
  // Cross sections from heel to toe.
  const sections: [number, number, number][] = [[-0.085, 0.001, 0.001], [-0.08, 0.032, 0.05], [-0.03, 0.039, 0.085], [0.03, 0.041, 0.078], [0.09, 0.047, 0.05], [0.14, 0.043, 0.036], [0.175, 0.026, 0.026], [0.186, 0.001, 0.001]];
  const around = 12;
  const build = (lift: number, wide: number, flat: boolean) => {
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    sections.forEach(([z, w, h], j) => {
      for (let i = 0; i <= around; i++) {
        const a = (i / around) * Math.PI * 2;
        const y = flat ? (Math.sin(a) > 0 ? 0.016 : 0) : Math.max(0.012, Math.sin(a) * h * 0.5 + h * 0.5 + 0.01);
        position.push(x + Math.cos(a) * (w + wide), y + lift, z * (flat ? 1.03 : 1));
        uv.push(i * 0.02, z);
        if (j && i < around) {
          const p = (j - 1) * (around + 1) + i;
          index.push(p, p + around + 1, p + 1, p + 1, p + around + 1, p + around + 2);
        }
      }
    });
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(index.reverse());
    g.computeVertexNormals();
    return g;
  };
  s.add(build(0.004, 0, false), color, LEATHER, () => w1(bone));
  s.add(build(-0.002, 0.005, true), sole, LEATHER, () => w1(bone), true);
}

const HEAD = new Matrix4().makeTranslation(0, 1.6 - 0.034, 0.004).multiply(new Matrix4().makeScale(1.1, 1.06, 1.08)).multiply(new Matrix4().makeTranslation(0, -1.6, 0));
/** Head, hair, hat, hands and sword come from the figures of The Lost Lexicon. */
function borrow(m: Materials, look: Look): BufferGeometry {
  const old = new Pirate(m, look);
  old.straighten();
  old.blade.visible = true;
  old.root.updateMatrixWorld(true);
  const s = new Sewing(look.seed);
  const named = old.named();
  const bones = new Map<Object3D, string>();
  for (const [k, v] of Object.entries(named)) bones.set(v, k);
  const skins: Material[] = [m.skin, m.skinPale, m.skinDark];
  const shift = new Matrix4();
  old.root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    let owner: Object3D | null = mesh;
    while (owner && !bones.has(owner)) owner = owner.parent;
    const name = owner ? bones.get(owner)! : "";
    const material = mesh.material as MeshStandardMaterial;
    const hand = (name === "foreL" || name === "foreR" || name === "handR") && skins.includes(material);
    const to = ({ neck: "head", jaw: "jaw", lidL: "lidL", lidR: "lidR", browL: "browL", browR: "browR", blade: "blade" } as Record<string, string>)[name] ?? (hand ? (name === "foreL" ? "handL" : "handR") : "");
    if (!to) return;
    if (name === "neck" && material === m.linen) return;
    const gear = skins.includes(material) ? SKIN : material === m.hair || material === m.hairGrey ? HAIR : material === m.eye || material === m.iris ? EYE : material === m.steel ? STEEL : material.metalness > 0.5 ? BRASS : name === "neck" ? (look.hat === "tricorn" ? LEATHER : LINEN) : LEATHER;
    const g = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(mesh.matrixWorld);
    if (hand) g.applyMatrix4(shift.makeTranslation(name === "foreL" ? 0.01 : -0.01, 0.027, 0));
    // A slightly larger head, set lower on the neck.
    if (to === "head" || to === "jaw" || to.startsWith("lid") || to.startsWith("brow")) g.applyMatrix4(HEAD);
    if (to === "blade") {
      // The sword stands upright in its own space; the clips turn it.
      g.applyMatrix4(shift.copy(old.blade.matrixWorld).invert()).applyMatrix4(shift.makeTranslation(REST[BONE.blade].x, REST[BONE.blade].y, REST[BONE.blade].z));
    }
    if (gear === EYE) {
      // Smaller whites and wider irises make for a calmer look.
      g.computeBoundingSphere();
      const c = g.boundingSphere!.center;
      const k = material === m.iris ? 1.3 : 0.9;
      g.applyMatrix4(shift.makeTranslation(c.x, c.y, c.z).multiply(new Matrix4().makeScale(k, k, material === m.iris ? 0.9 : 0.92)).multiply(new Matrix4().makeTranslation(-c.x, -c.y, -c.z)));
    }
    if (gear === HAIR && to === "head") {
      // Long hair falls in towards the back instead of standing out.
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const down = Math.max(0, 1.66 - p.getY(i));
        p.setX(i, p.getX(i) * (1 - Math.min(0.42, down * 1.5)));
        if (p.getZ(i) < 0) p.setZ(i, p.getZ(i) * (1 - Math.min(0.2, down * 0.5)));
      }
    }
    const color = gear === SKIN ? material.color : material.color.clone();
    s.add(g, color, gear, () => w1(to), material.side === DoubleSide);
  });
  old.dispose();
  return s.done();
}

const cache = new Map<string, BufferGeometry>();
let cloth: MeshStandardMaterial | null = null;
/** One material for everybody. */
function material(s: Surfaces | null): MeshStandardMaterial {
  if (cloth) return cloth;
  cloth = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  if (!s) return cloth;
  cloth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { gearC: { value: s.gear.color }, gearN: { value: s.gear.relief } });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float gear; varying float vGear; varying vec2 vCloth;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGear = gear; vCloth = uv;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nprecision highp sampler2DArray; varying float vGear; varying vec2 vCloth; uniform sampler2DArray gearC, gearN; vec3 gearTilt; float gearShine; float gearKind;")
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        gearKind = floor(vGear + .5); gearTilt = vec3(0.); gearShine = .8;
        if (gearKind < 4.5) {
          float k = gearKind < .5 ? 7. : gearKind < 1.5 ? 5. : gearKind < 2.5 ? 3.2 : 3.;
          vec3 uvw = vec3(vCloth * k, gearKind);
          vec3 n = texture(gearN, uvw).rgb; float light = dot(texture(gearC, uvw).rgb, vec3(.33));
          gearTilt = vec3(n.xy - .5, 0.) * (gearKind < .5 ? 1.5 : gearKind < 2.5 ? 1.7 : .35);
          gearShine = gearKind > 2.5 ? .16 + n.z * .3 : clamp(n.z * (gearKind > 1.5 ? .82 : 1.08), .3, 1.);
          float mean = gearKind < .5 ? .52 : gearKind < 1.5 ? .62 : gearKind < 2.5 ? .24 : .55;
          diffuseColor.rgb *= gearKind > 2.5 ? 1. : mix(1., clamp(light / mean, .45, 1.7), gearKind < .5 ? .42 : .7);
        } else if (gearKind < 5.5) gearShine = .5;
        else if (gearKind < 6.5) gearShine = .55;
        else gearShine = .08;`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = gearShine;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = (gearKind > 2.5 && gearKind < 4.5) ? 1. : 0.;")
      .replace(
        "#include <normal_fragment_maps>",
        `{ vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vCloth), s1 = dFdy(vCloth); float det = s0.x * s1.y - s1.x * s0.y;
           if (abs(det) > 1e-12 && gearKind < 4.5) { vec3 T = normalize((q0 * s1.y - q1 * s0.y) * sign(det)), B = normalize((q1 * s0.x - q0 * s1.x) * sign(det)); normal = normalize(normal + T * gearTilt.x + B * gearTilt.y); } }`,
      )
      .replace(
        "#include <lights_fragment_end>",
        /* glsl */ `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          float nl = dot(normal, directionalLights[0].direction);
          // Blood under the skin warms the edge of a shadow; wool catches light on its nap.
          if (gearKind > 4.5 && gearKind < 5.5) reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(.34, .1, .05) * smoothstep(-.45, .15, nl) * (1. - smoothstep(.15, .6, nl)) * .55;
          if (gearKind < .5) reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * pow(1. - max(dot(normal, geometryViewDir), 0.), 3.) * max(nl + .3, 0.) * .5;
        #endif`,
      );
  };
  return cloth;
}

export interface Body {
  root: Object3D;
  bones: Bone[];
  mesh: SkinnedMesh;
}
export function makeBody(m: Materials, s: Surfaces | null, look: Look): { mesh: SkinnedMesh; bones: Bone[] } {
  const key = JSON.stringify(look);
  let g = cache.get(key);
  if (!g) {
    g = mergeGeometries([tailor(m, look), borrow(m, look)]);
    cache.set(key, g);
  }
  const bones = BONES.map(([name]) => Object.assign(new Bone(), { name }));
  BONES.forEach(([, parent], i) => {
    if (parent >= 0) {
      bones[parent].add(bones[i]);
      bones[i].position.copy(REST[i]).sub(REST[parent]);
    } else bones[i].position.copy(REST[i]);
  });
  const mesh = new SkinnedMesh(g, material(s));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.boundingSphere = new Sphere(new Vector3(0, 1, 0), 2.6);
  mesh.add(bones[0]);
  mesh.bind(new Skeleton(bones, REST.map((r) => new Matrix4().makeTranslation(-r.x, -r.y, -r.z))), new Matrix4());
  return { mesh, bones };
}
export function disposeBodies() {
  for (const g of cache.values()) g.dispose();
  cache.clear();
  cloth?.dispose();
  cloth = null;
}
