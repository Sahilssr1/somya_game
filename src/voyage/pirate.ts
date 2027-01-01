/** A jointed figure in period clothes. Limbs overlap at the joints so that they bend without gaps. */
import { BufferAttribute, type BufferGeometry, BoxGeometry, CapsuleGeometry, CylinderGeometry, Euler, Group, IcosahedronGeometry, LatheGeometry, Mesh, type Object3D, Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3, type Material } from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Materials } from "./materials";
import { clamp, fbm, random, smooth } from "./noise";

export type Coat = "coat" | "coatRed" | "coatGreen" | "coatPlum" | "coatAsh" | "coatInk" | "coatSand";
export interface Look {
  coat: Coat;
  grey?: boolean;
  skin?: "skin" | "skinPale" | "skinDark";
  pale?: boolean;
  hat: "tricorn" | "scarf" | "hood" | "none";
  beard: number;
  seed: number;
  /** 1 for close-ups, lower for crowds. */
  detail?: number;
  arm?: "blade" | "musket" | "none";
  longHair?: boolean;
}
export type Gait = "stand" | "walk" | "run" | "swim" | "jump" | "roll" | "dead";

type Joint = "hips" | "chest" | "neck" | "armL" | "armR" | "foreL" | "foreR" | "handR" | "legL" | "legR" | "shinL" | "shinR";
type Pose = Partial<Record<Joint, [number, number, number]>> & { lift?: number; lean?: number; step?: number };

const POSES: Record<string, Pose> = {
  stand: { armL: [0.08, 0, 0.14], armR: [0.08, 0, -0.14], foreL: [-0.25, 0, 0], foreR: [-0.25, 0, 0], legL: [0.03, 0, 0.07], legR: [-0.03, 0, -0.07] },
  helm: { chest: [0.08, 0, 0], armL: [-0.95, 0, 0.34], armR: [-0.95, 0, -0.34], foreL: [-0.55, 0, -0.2], foreR: [-0.55, 0, 0.2], legL: [0, 0, 0.13], legR: [0, 0, -0.13] },
  kneel: { hips: [0.1, 0, 0], chest: [0.42, 0, 0], neck: [-0.12, 0, 0], armL: [-0.95, 0, 0.2], armR: [-1, 0, -0.2], foreL: [-0.5, 0, 0], foreR: [-0.5, 0, 0], legL: [-1.35, 0, 0.12], shinL: [1.5, 0, 0], legR: [0.15, 0, -0.1], shinR: [1.7, 0, 0], lift: -0.46 },
  guard: { hips: [0, 0.5, 0], chest: [0.05, 0.18, 0], neck: [0, -0.55, 0], armR: [-0.95, 0.1, -0.25], foreR: [-0.95, 0, 0], handR: [0.55, 0, 0.1], armL: [0.5, 0, 0.75], foreL: [-1.2, 0, 0], legL: [-0.42, 0, 0.12], shinL: [0.45, 0, 0], legR: [0.38, 0, -0.14], shinR: [0.32, 0, 0], lift: -0.09 },
  wind: { hips: [0, 0.85, 0], chest: [-0.12, 0.4, 0], neck: [0, -0.95, 0], armR: [-2.75, 0.2, -0.4], foreR: [-1.15, 0, 0], handR: [-0.3, 0, 0], armL: [-0.4, 0, 0.7], foreL: [-0.9, 0, 0], legL: [-0.3, 0, 0.12], shinL: [0.35, 0, 0], legR: [0.5, 0, -0.16], shinR: [0.5, 0, 0], lift: -0.1, step: -0.12 },
  slash: { hips: [0.1, -0.25, 0], chest: [0.4, -0.42, 0], neck: [-0.2, 0.45, 0], armR: [-1.15, -0.3, 0.35], foreR: [-0.25, 0, 0], handR: [1.25, 0, 0.4], armL: [0.8, 0, 0.6], foreL: [-0.7, 0, 0], legL: [-0.85, 0, 0.1], shinL: [0.75, 0, 0], legR: [0.72, 0, -0.1], shinR: [0.2, 0, 0], lift: -0.19, step: 0.55 },
  parry: { hips: [0, 0.35, 0], chest: [-0.1, 0.3, 0], neck: [0, -0.5, 0], armR: [-1.6, 0.15, 0.2], foreR: [-1.15, 0, 0], handR: [0.2, 0, 1.15], armL: [0.2, 0, 0.8], foreL: [-1.1, 0, 0], legL: [-0.35, 0, 0.14], shinL: [0.5, 0, 0], legR: [0.5, 0, -0.18], shinR: [0.45, 0, 0], lift: -0.14, step: -0.05 },
  hurt: { hips: [-0.15, 0.4, 0], chest: [-0.38, 0.2, 0.15], neck: [0.3, -0.2, 0], armR: [0.2, 0, -0.8], foreR: [-0.7, 0, 0], armL: [-0.7, 0, 0.6], foreL: [-1.6, 0, 0], legL: [-0.2, 0, 0.12], legR: [0.6, 0, -0.14], shinR: [0.8, 0, 0], lift: -0.12, step: -0.42 },
  yield: { hips: [0.05, 0, 0], chest: [0.5, 0, 0], neck: [0.35, 0, 0], armR: [0.2, 0, -0.3], foreR: [-0.3, 0, 0], armL: [-0.3, 0, 0.3], foreL: [-0.9, 0, 0], legL: [-1.5, 0, 0.12], shinL: [1.55, 0, 0], legR: [0, 0, -0.1], shinR: [1.6, 0, 0], lift: -0.5 },
  back: { hips: [0.08, 0.55, 0], chest: [0.3, 0.55, 0], neck: [-0.15, -0.7, 0], armR: [-1.35, 0.9, -0.5], foreR: [-0.3, 0, 0], handR: [1.1, 0, -0.9], armL: [0.5, 0, 0.6], foreL: [-0.9, 0, 0], legL: [0.55, 0, 0.1], shinL: [0.3, 0, 0], legR: [-0.75, 0, -0.1], shinR: [0.7, 0, 0], lift: -0.16, step: 0.4 },
  thrust: { hips: [0.16, 0.1, 0], chest: [0.34, 0.15, 0], neck: [-0.35, -0.2, 0], armR: [-1.62, 0, 0.05], foreR: [-0.05, 0, 0], handR: [1.55, 0, 0], armL: [0.9, 0, 0.5], foreL: [-0.4, 0, 0], legL: [-1.0, 0, 0.1], shinL: [0.85, 0, 0], legR: [0.85, 0, -0.1], shinR: [0.1, 0, 0], lift: -0.24, step: 0.7 },
  aim: { hips: [0, 0.6, 0], chest: [0, 0.35, 0], neck: [0.1, -0.85, 0], armR: [-1.3, 0.3, -0.2], foreR: [-0.75, 0, 0], handR: [0.5, 0, 0], armL: [-1.45, -0.5, 0.1], foreL: [-0.3, 0, 0], legL: [-0.3, 0, 0.14], legR: [0.3, 0, -0.14], shinR: [0.15, 0, 0] },
  slam: { chest: [-0.25, 0, 0], neck: [-0.1, 0, 0], armR: [-2.9, 0, -0.35], armL: [-2.9, 0, 0.35], foreR: [-0.4, 0, 0], foreL: [-0.4, 0, 0], legL: [0, 0, 0.2], legR: [0, 0, -0.2], lift: 0.04 },
  cheer: { chest: [-0.12, 0, 0], neck: [-0.2, 0, 0], armR: [-2.9, 0, -0.25], foreR: [-0.2, 0, 0], armL: [0.25, 0, 0.5], foreL: [-1.4, 0, 0], legL: [0, 0, 0.16], legR: [0, 0, -0.16] },
};
export type PoseName = "stand" | "helm" | "kneel" | "guard" | "wind" | "slash" | "parry" | "hurt" | "yield" | "cheer" | "back" | "thrust" | "aim" | "slam";

/** Swings the profile round, then flattens front to back, as bodies are. */
function turned(points: [number, number][], flat: number, segments = 22): BufferGeometry {
  // A profile must run upwards, or the surface faces inwards and disappears.
  const up = points[0][1] > points[points.length - 1][1] ? [...points].reverse() : points;
  return new LatheGeometry(up.map(([r, y]) => new Vector2(r, y)), segments).scale(1, 1, flat);
}
function wrinkle(g: BufferGeometry, amount: number, seed: number): BufferGeometry {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const n = fbm(Math.atan2(z, x) * 2.2 + seed, y * 9 + seed, 3) - 0.5;
    const l = Math.hypot(x, z) || 1;
    p.setXYZ(i, x + (x / l) * n * amount, y, z + (z / l) * n * amount);
  }
  g.computeVertexNormals();
  return g;
}

/** Shapes a sphere into a face: sockets, brow, nose, cheeks, mouth and jaw. */
function face(seed: number, gaunt: number, detail: number): BufferGeometry {
  let g: BufferGeometry = new IcosahedronGeometry(1, Math.round(8 + 16 * detail));
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position as BufferAttribute;
  const bump = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => Math.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2);
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const front = smooth(-0.05, 0.55, z);
    const ax = Math.abs(x);
    let push = 0;
    push += bump(x, y, 0, 0.3, 0.55, 0.1) * 0.05; // brow
    push -= bump(ax, y, 0.34, 0.12, 0.17, 0.12) * 0.15; // sockets
    push += bump(x, y, 0, 0.1, 0.085, 0.2) * 0.13; // bridge
    push += bump(x, y, 0, -0.1, 0.125, 0.105) * 0.27; // tip
    push += bump(ax, y, 0.13, -0.15, 0.06, 0.055) * 0.08; // nostrils
    push += bump(ax, y, 0.5, -0.06, 0.18, 0.13) * (0.06 + gaunt * 0.03); // cheekbones
    push -= bump(ax, y, 0.46, -0.36, 0.17, 0.17) * (0.05 + gaunt * 0.08); // hollows
    push += bump(x, y, 0, -0.35, 0.22, 0.045) * 0.055; // upper lip
    push -= bump(x, y, 0, -0.405, 0.24, 0.018) * 0.05; // mouth line
    push += bump(x, y, 0, -0.465, 0.18, 0.045) * 0.055; // lower lip
    push -= bump(x, y, 0, -0.56, 0.2, 0.05) * 0.035;
    push += bump(x, y, 0, -0.74, 0.22, 0.12) * 0.12; // chin
    push -= bump(ax, y, 0.2, -0.27, 0.035, 0.12) * 0.022; // fold beside the nose
    push += (fbm(x * 9 + seed, y * 9 + z * 4, 3) - 0.5) * 0.018;
    const jaw = 1 - smooth(-0.05, -1, y) * 0.36;
    const back = z < 0 ? 1.08 : 1;
    p.setXYZ(i, x * 0.76 * jaw * (1 + push * front * 0.2), y * 1.02, z * 0.9 * back + push * front);
    uv[i * 2] = x * 0.5;
    uv[i * 2 + 1] = y * 0.5;
  }
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g.scale(0.122, 0.13, 0.122);
}

/** Tufts of hair: tapered strands laid along the jaw or down the back. */
function strands(count: number, seed: number, place: (r: () => number) => { at: Vector3; way: Vector3; length: number }): BufferGeometry {
  const r = random(seed);
  const parts: BufferGeometry[] = [];
  const up = new Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const { at, way, length } = place(r);
    const g = new CylinderGeometry(0.0015, 0.009, length, 4, 3).translate(0, length / 2, 0);
    const p = g.attributes.position;
    const curl = (r() - 0.5) * 0.5;
    for (let k = 0; k < p.count; k++) p.setX(k, p.getX(k) + curl * p.getY(k) ** 2 * 6);
    g.applyQuaternion(new Quaternion().setFromUnitVectors(up, way.normalize()));
    g.translate(at.x, at.y, at.z);
    parts.push(g);
  }
  return mergeGeometries(parts);
}

export class Pirate {
  readonly root = new Group();
  private joints = {} as Record<Joint, Group>;
  private rest = new Map<Joint, Vector3>();
  private from: Pose = POSES.stand;
  private to: Pose = POSES.stand;
  private blend = 1;
  private pace = 0.4;
  private lids: Mesh[] = [];
  private brows: Mesh[] = [];
  private jaw = new Group();
  private seed = Math.random() * 10;
  /** 0 is calm, 1 is furious. Drives the brow and jaw. */
  anger = 0;
  readonly blade = new Group();

  /** Turns the whole figure for rolls and dives. */
  gait: Gait = "stand";
  pace01 = 0;
  private stride = 0;
  private moving = 0;
  private turnOver = 0;

  constructor(m: Materials, look: Look) {
    const detail = look.detail ?? 1;
    const coat = m[look.coat];
    const skin = m[look.skin ?? (look.pale ? "skinPale" : "skin")];
    const hair = look.grey ? m.hairGrey : m.hair;
    const joint = (name: Joint, parent: Group, x: number, y: number, z: number) => {
      const g = new Group();
      g.position.set(x, y, z);
      parent.add(g);
      this.joints[name] = g;
      this.rest.set(name, g.position.clone());
      return g;
    };
    const put = (parent: Group, g: BufferGeometry, material: Material, x = 0, y = 0, z = 0) => {
      const mesh = new Mesh(g, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const hips = joint("hips", this.root, 0, 0.94, 0);
    const chest = joint("chest", hips, 0, 0.12, 0);
    const neck = joint("neck", chest, 0, 0.5, 0.005);

    // Body: shirt, waistcoat, open coat, sash and belt.
    put(hips, turned([[0.001, -0.12], [0.13, -0.11], [0.165, -0.02], [0.15, 0.1], [0.145, 0.16]], 0.78), m.leather);
    put(chest, turned([[0.14, -0.06], [0.148, 0.08], [0.178, 0.24], [0.19, 0.36], [0.15, 0.45], [0.07, 0.5], [0.055, 0.56]], 0.7), m.linen);
    put(chest, wrinkle(turned([[0.152, -0.08], [0.162, 0.08], [0.194, 0.24], [0.21, 0.36], [0.172, 0.455], [0.1, 0.49]], 0.74, 30), 0.014, look.seed), coat, 0, 0, -0.008);
    // The shirt front shows where the coat is open.
    put(chest, new SphereGeometry(0.1, 22, 16).scale(0.98, 2.15, 0.3), look.coat === "coat" ? m.waistcoat : m.leather, 0, 0.2, 0.118);
    for (let i = 0; i < 4; i++) put(chest, new SphereGeometry(0.0075, 8, 6), m.gold, 0.004, 0.3 - i * 0.062, 0.15);
    // A cravat, tied loosely.
    for (const [x, y, w, h] of [[0, 0.462, 0.034, 0.026], [-0.012, 0.42, 0.024, 0.04], [0.013, 0.405, 0.022, 0.05]]) put(chest, wrinkle(new SphereGeometry(1, 14, 10).scale(w, h, 0.02), 0.006, x * 90 + look.seed), m.linen, x, y, 0.118);
    for (const s of [-1, 1]) {
      const lapel = new BoxGeometry(0.052, 0.42, 0.014, 2, 6, 1);
      lapel.rotateZ(s * 0.13);
      put(chest, lapel, coat, s * 0.094, 0.24, 0.146).rotation.x = -0.07;
      for (let i = 0; i < 5; i++) put(chest, new SphereGeometry(0.0085, 8, 6), m.gold, s * (0.122 - i * 0.004), 0.38 - i * 0.075, 0.142);
    }
    put(chest, new TorusGeometry(0.078, 0.026, 8, 22).rotateX(Math.PI / 2).scale(1, 1.5, 0.95), coat, 0, 0.485, -0.012);
    put(hips, new TorusGeometry(0.157, 0.026, 8, 30).rotateX(Math.PI / 2).scale(1, 1.5, 0.8), look.coat === "coat" ? m.coatRed : m.linen, 0, 0.125, 0);
    put(hips, new TorusGeometry(0.166, 0.014, 6, 30).rotateX(Math.PI / 2).scale(1, 2, 0.82), m.leather, 0, 0.075, 0);
    put(hips, new BoxGeometry(0.056, 0.044, 0.016), m.gold, 0, 0.075, 0.142);
    // Coat skirts hang from the waist and leave the front open.
    const skirt = new LatheGeometry([[0.275, -0.5], [0.235, -0.28], [0.19, -0.06], [0.162, 0.1]].map(([r, y]) => new Vector2(r, y)), 34, 0.55, Math.PI * 2 - 1.1);
    const sp = skirt.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const [x, y, z] = [sp.getX(i), sp.getY(i), sp.getZ(i)];
      const a = Math.atan2(z, x);
      const fold = 1 + 0.07 * Math.sin(a * 9) * clamp((0.1 - y) / 0.6);
      sp.setXYZ(i, x * fold, y, z * fold * 0.85);
    }
    skirt.computeVertexNormals();
    const cloth = coat.clone();
    cloth.side = 2;
    put(hips, skirt, cloth);
    // Baldric across the chest.
    const strap = put(chest, new TorusGeometry(0.215, 0.012, 6, 40).scale(1, 1.28, 0.78), m.leather, 0, 0.18, 0.004);
    strap.rotation.set(0, 0, 0.72);

    for (const s of [-1, 1] as const) {
      const L = s > 0;
      const arm = joint(L ? "armL" : "armR", chest, s * 0.198, 0.395, -0.005);
      put(arm, new SphereGeometry(0.066, 18, 14).scale(1, 0.85, 0.95), coat);
      put(arm, wrinkle(turned([[0.066, 0.02], [0.066, -0.1], [0.055, -0.28], [0.052, -0.31]], 0.95, 16), 0.013, look.seed + s), coat);
      const fore = joint(L ? "foreL" : "foreR", arm, 0, -0.29, 0);
      put(fore, new SphereGeometry(0.053, 14, 10), coat);
      put(fore, wrinkle(turned([[0.054, 0.01], [0.052, -0.1], [0.058, -0.18]], 0.95, 16), 0.011, look.seed + s * 2), coat);
      put(fore, turned([[0.05, -0.13], [0.076, -0.14], [0.08, -0.215], [0.054, -0.22]], 0.95, 18), coat);
      put(fore, turned([[0.05, -0.2], [0.062, -0.235], [0.036, -0.25]], 0.9, 16), m.linen);
      const hand = L ? new Group() : joint("handR", fore, 0, -0.27, 0);
      if (L) {
        hand.position.set(0, -0.27, 0);
        fore.add(hand);
      }
      const palm = [new SphereGeometry(0.036, 12, 10).scale(0.62, 1.15, 1).translate(0, -0.015, 0) as BufferGeometry];
      for (let i = 0; i < 4; i++) {
        palm.push(new CapsuleGeometry(0.0085, 0.03, 3, 8).rotateX(0.25).translate(s * -0.004, -0.058, 0.026 - i * 0.017));
        palm.push(new CapsuleGeometry(0.0078, 0.024, 3, 8).rotateZ(s * -1.1).translate(s * -0.02, -0.08, 0.026 - i * 0.017));
      }
      palm.push(new CapsuleGeometry(0.0095, 0.032, 3, 8).rotateX(-0.8).rotateZ(s * -0.5).translate(s * -0.012, -0.022, 0.04));
      put(hand, mergeGeometries(palm.map((g) => (g.index ? g.toNonIndexed() : g))), skin);

      const leg = joint(L ? "legL" : "legR", hips, s * 0.088, -0.06, 0);
      put(leg, wrinkle(turned([[0.07, 0.05], [0.098, -0.04], [0.082, -0.26], [0.064, -0.42]], 1, 18), 0.014, look.seed + s * 3), m.breeches);
      const shin = joint(L ? "shinL" : "shinR", leg, 0, -0.41, 0);
      put(shin, new SphereGeometry(0.061, 14, 10), m.breeches);
      put(shin, wrinkle(turned([[0.076, 0.05], [0.082, 0.03], [0.07, -0.08], [0.066, -0.2], [0.05, -0.36], [0.054, -0.42]], 1.02, 18), 0.008, look.seed + s * 4), m.leather);
      put(shin, turned([[0.074, 0.05], [0.092, 0.045], [0.09, -0.02], [0.072, -0.03]], 1.02, 18), m.leather);
      put(shin, new SphereGeometry(0.062, 14, 10).scale(0.82, 0.68, 1.95), m.leather, 0, -0.425, 0.05);
      put(shin, new BoxGeometry(0.075, 0.05, 0.07), m.leather, 0, -0.45, -0.035);
    }

    // Head.
    const head = new Group();
    head.position.y = 0.155;
    neck.add(head);
    put(neck, new CylinderGeometry(0.05, 0.058, 0.13, 16), skin, 0, 0.035, 0);
    put(neck, new TorusGeometry(0.058, 0.018, 8, 18).rotateX(Math.PI / 2 - 0.15), m.linen, 0, 0.0, 0.004);
    put(head, face(look.seed, look.pale ? 1 : 0.3, detail), skin);
    for (const s of [-1, 1]) {
      put(head, new SphereGeometry(0.0155, 16, 12), m.eye, s * 0.0325, 0.0155, 0.0835);
      put(head, new SphereGeometry(0.009, 14, 12), m.iris, s * 0.032, 0.0142, 0.0928);
      const lid = put(head, new SphereGeometry(0.0172, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), skin, s * 0.0325, 0.0155, 0.0835);
      lid.rotation.x = 0.55;
      this.lids.push(lid);
      const brow = put(head, new CapsuleGeometry(0.0052, 0.03, 3, 8).rotateZ(Math.PI / 2), hair, s * 0.0335, 0.043, 0.103);
      this.brows.push(brow);
      put(head, new TorusGeometry(0.018, 0.0065, 6, 14).scale(0.55, 1.15, 1), skin, s * 0.093, -0.002, -0.004).rotation.y = s * 1.25;
    }
    head.add(this.jaw);
    if (look.beard) {
      put(
        this.jaw,
        strands(Math.round(330 * look.beard * (0.25 + 0.75 * detail)), look.seed, (r) => {
          const a = (r() - 0.5) * 2.5;
          const y = -0.028 - r() * 0.078;
          const radius = 0.076 - Math.max(0, -y - 0.07) * 0.5;
          const mouth = Math.abs(a) < 0.3 && y > -0.066 && y < -0.036;
          return { at: new Vector3(Math.sin(a) * radius, mouth ? -0.075 : y, Math.cos(a) * radius * 1.12 + 0.012), way: new Vector3(Math.sin(a) * 0.45, -1.1, Math.cos(a) * 0.55), length: (0.028 + r() * 0.05) * (0.6 + look.beard * 0.7) };
        }),
        hair,
      );
      for (const s of [-1, 1]) put(this.jaw, strands(36, look.seed + s, (r) => ({ at: new Vector3(s * r() * 0.012, -0.031 - r() * 0.005, 0.117), way: new Vector3(s * (1 + r()), -0.35 - r() * 0.3, 0.12), length: 0.03 + r() * 0.018 })), hair);
    }
    put(head, strands(Math.round((look.longHair ? 420 : 260) * (0.25 + 0.75 * detail)), look.seed + 8, (r) => {
      const a = Math.PI + (r() - 0.5) * 3.3;
      return { at: new Vector3(Math.sin(a) * 0.088, 0.045 - r() * 0.08, Math.cos(a) * 0.106), way: new Vector3(Math.sin(a) * 0.22, -1, Math.cos(a) * 0.3), length: (look.longHair ? 0.24 : 0.1) + r() * 0.09 };
    }), hair);
    if (look.hat === "tricorn") {
      const hat = new Group();
      hat.position.set(0, 0.072, -0.006);
      hat.rotation.x = -0.09;
      put(hat, turned([[0.106, -0.012], [0.105, 0.04], [0.088, 0.078], [0.04, 0.096], [0.001, 0.099]], 1.13, 26), m.leather);
      const brim = new LatheGeometry([[0.1, 0], [0.15, 0.004], [0.2, 0.012]].map(([r, y]) => new Vector2(r, y)), 60);
      const bp = brim.attributes.position;
      for (let i = 0; i < bp.count; i++) {
        const [x, y, z] = [bp.getX(i), bp.getY(i), bp.getZ(i)];
        const a = Math.atan2(x, z);
        const r = Math.hypot(x, z);
        // Three sides turned up, three corners pulled out.
        const corner = Math.cos(a * 1.5) ** 2;
        const out = clamp((r - 0.1) / 0.1);
        const k = 1 + out * (corner * 0.2 - 0.12);
        bp.setXYZ(i, x * k, y + out * out * (1 - corner) * 0.1, z * k * 1.08);
      }
      brim.computeVertexNormals();
      const felt = m.leather.clone();
      felt.side = 2;
      put(hat, brim, felt);
      put(hat, new TorusGeometry(0.107, 0.0055, 6, 30).rotateX(Math.PI / 2).scale(1, 1, 1.13), m.gold, 0, 0.012, 0);
      head.add(hat);
    } else if (look.hat === "hood") {
      // A deep hood that leaves the face in shadow.
      const hood = new SphereGeometry(0.15, 26, 18, Math.PI * 0.68, Math.PI * 1.64, 0, Math.PI * 0.72);
      const hp = hood.attributes.position;
      for (let i = 0; i < hp.count; i++) {
        const y = hp.getY(i);
        hp.setXYZ(i, hp.getX(i) * (1 + Math.max(0, -y) * 1.6), y * 1.18 + Math.max(0, -hp.getZ(i)) * 0.18, hp.getZ(i) * 1.12 + (y > 0 ? 0.02 : 0));
      }
      hood.computeVertexNormals();
      const felt = coat.clone();
      felt.side = 2;
      put(head, hood, felt, 0, 0.012, -0.004);
    } else if (look.hat === "scarf") {
      put(head, new SphereGeometry(0.105, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.95, 0.92, 1.14), m.coatRed, 0, 0.042, -0.004).rotation.x = -0.14;
      put(head, new TorusGeometry(0.1, 0.0125, 8, 28).rotateX(Math.PI / 2).scale(0.96, 1.3, 1.14), m.coatRed, 0, 0.05, -0.004).rotation.x = -0.14;
      for (const s of [-1, 1]) put(head, new BoxGeometry(0.03, 0.13, 0.007, 1, 4, 1), m.coatRed, s * 0.018, -0.03, -0.128).rotation.set(0.2, 0, s * 0.14);
    }

    if (look.arm === "musket") {
      const wood = m.hullDark;
      put(this.blade, new CylinderGeometry(0.011, 0.014, 1.05, 10).translate(0, 0.48, 0.012), m.iron);
      put(this.blade, new BoxGeometry(0.034, 0.62, 0.042).translate(0, 0.2, -0.012), wood);
      put(this.blade, new BoxGeometry(0.036, 0.3, 0.085).rotateX(0.32).translate(0, -0.2, -0.045), wood);
    } else if (look.arm !== "none") {
    // Cutlass.
    const steel = new BoxGeometry(0.007, 0.72, 0.034, 1, 16, 2).translate(0, 0.42, 0);
    const b = steel.attributes.position;
    for (let i = 0; i < b.count; i++) {
      const t = clamp((b.getY(i) - 0.06) / 0.72);
      const edge = b.getZ(i) > 0.01 ? 0.18 : 1;
      b.setXYZ(i, b.getX(i) * edge, b.getY(i), b.getZ(i) * (t > 0.86 ? 1 - (t - 0.86) / 0.15 : 1 + t * 0.35) - t * t * 0.09);
    }
    steel.computeVertexNormals();
    put(this.blade, steel, m.steel);
    put(this.blade, new CylinderGeometry(0.0135, 0.0135, 0.11, 10), m.leather);
    put(this.blade, new SphereGeometry(0.019, 10, 8), m.gold, 0, -0.062, 0);
    put(this.blade, new TorusGeometry(0.052, 0.0075, 8, 20, Math.PI).rotateZ(Math.PI / 2).rotateY(-Math.PI / 2), m.gold, 0, 0, 0.004);
    put(this.blade, new CylinderGeometry(0.044, 0.05, 0.009, 20), m.gold, 0, 0.056, 0.006);
    }
    this.blade.position.set(0.012, -0.068, 0.004);
    this.blade.rotation.set(Math.PI / 2 + 0.25, 0, 0);
    this.joints.handR.add(this.blade);
    this.blade.visible = false;
    this.pose("stand", 0.01);
    this.update(1, 0);
  }

  pose(name: PoseName, seconds: number) {
    if (this.to === POSES[name]) return;
    this.from = this.current();
    this.to = POSES[name];
    this.blend = 0;
    this.pace = seconds;
  }

  private mix(a: Pose, b: Pose, t: number): Pose {
    const out: Pose = { lift: (a.lift ?? 0) + ((b.lift ?? 0) - (a.lift ?? 0)) * t, step: (a.step ?? 0) + ((b.step ?? 0) - (a.step ?? 0)) * t };
    for (const j of Object.keys(this.joints) as Joint[]) {
      const p = a[j] ?? [0, 0, 0];
      const q = b[j] ?? [0, 0, 0];
      out[j] = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    }
    return out;
  }
  private current(): Pose {
    const t = this.blend;
    return this.mix(this.from, this.to, t * t * (3 - 2 * t));
  }

  /** Lays walking, running, swimming and tumbling over whatever the arms are doing. */
  private gaited(base: Pose, delta: number): Pose {
    const { gait } = this;
    const quick = { stand: 0, walk: 1, run: 1, swim: 1, jump: 1, roll: 1, dead: 1 }[gait];
    this.moving += (quick - this.moving) * (1 - Math.exp(-delta * 11));
    this.stride += delta * (gait === "run" ? 11.5 : gait === "walk" ? 6.4 : gait === "swim" ? 4.2 : 0);
    if (gait === "roll") this.turnOver = Math.min(1, this.turnOver + delta / 0.52);
    else this.turnOver = 0;
    if (this.moving < 0.01) return base;
    const a = this.stride;
    const s = Math.sin(a);
    const c = Math.cos(a);
    let over: Pose;
    if (gait === "swim")
      over = { hips: [1.25, 0, s * 0.12], chest: [0.05, s * 0.25, 0], neck: [-0.85, 0, 0], armL: [-2.2 - s * 1.3, 0, 0.25], armR: [-2.2 + s * 1.3, 0, -0.25], foreL: [-0.35, 0, 0], foreR: [-0.35, 0, 0], legL: [0.12 + Math.sin(a * 2) * 0.32, 0, 0.05], legR: [0.12 - Math.sin(a * 2) * 0.32, 0, -0.05], shinL: [0.25, 0, 0], shinR: [0.25, 0, 0], lift: 0.1 };
    else if (gait === "jump") over = { hips: [0.08, 0, 0], chest: [0.1, 0, 0], armL: [-0.5, 0, 0.7], armR: [-0.4, 0, -0.75], foreL: [-0.7, 0, 0], foreR: [-0.7, 0, 0], legL: [-0.85, 0, 0.08], shinL: [1.05, 0, 0], legR: [0.25, 0, -0.08], shinR: [0.85, 0, 0] };
    else if (gait === "roll") over = { hips: [this.turnOver * Math.PI * 2, 0, 0], chest: [0.75, 0, 0], neck: [0.6, 0, 0], armL: [-1.2, 0, 0.2], armR: [-1.2, 0, -0.2], foreL: [-1.7, 0, 0], foreR: [-1.7, 0, 0], legL: [-1.9, 0, 0.1], legR: [-1.9, 0, -0.1], shinL: [2.1, 0, 0], shinR: [2.1, 0, 0], lift: -0.5 };
    else if (gait === "dead") over = { hips: [-1.5, 0.15, 0.1], chest: [-0.05, 0.1, 0.1], neck: [-0.25, 0.4, 0], armL: [-0.3, 0, 1.15], armR: [-0.2, 0, -1.3], foreL: [-0.4, 0, 0], foreR: [-0.3, 0, 0], legL: [0.05, 0, 0.22], legR: [-0.25, 0, -0.16], shinR: [0.5, 0, 0], lift: -0.8 };
    else {
      const run = gait === "run";
      const A = run ? 0.88 : 0.46;
      const knee = run ? 1.35 : 0.62;
      const swing = run ? 0.85 : 0.4;
      const busy = this.blend < 1 || this.to !== POSES.stand;
      over = {
        ...(busy ? base : { armL: [swing * s, 0, 0.16], armR: [-swing * 0.75 * s, 0, -0.18], foreL: [run ? -1.25 : -0.35, 0, 0], foreR: [run ? -1 : -0.4, 0, 0], neck: [run ? -0.12 : 0, -s * 0.06, 0] }),
        hips: [run ? 0.2 : 0.05, s * 0.1, 0],
        chest: busy ? base.chest : [run ? 0.14 : 0.03, -s * 0.2, 0],
        legL: [-A * s - (run ? 0.12 : 0), 0, 0.04], legR: [A * s - (run ? 0.12 : 0), 0, -0.04],
        shinL: [knee * Math.max(0, c) + 0.08, 0, 0], shinR: [knee * Math.max(0, -c) + 0.08, 0, 0],
        lift: Math.abs(c) * (run ? 0.055 : 0.022) - (run ? 0.045 : 0.015),
      };
    }
    // Tumbles and dives take over at once; steps blend in.
    return this.mix(base, over, gait === "roll" ? 1 : this.moving);
  }

  /** Puts the weapon away, for swimming. */
  sheathe(away: boolean) {
    this.blade.scale.setScalar(away ? 0.001 : 1);
  }

  /** Everything that can move, for turning the figure into a single skinned mesh. */
  movers(): Object3D[] {
    return [...Object.values(this.joints), this.jaw, this.blade, ...this.lids, ...this.brows];
  }
  /** The same, by name. */
  named(): Record<string, Object3D> {
    return { ...this.joints, jaw: this.jaw, blade: this.blade, lidR: this.lids[0], lidL: this.lids[1], browR: this.brows[0], browL: this.brows[1] };
  }
  /** The pose in which nothing is bent. */
  straighten() {
    for (const j of Object.values(this.joints)) j.rotation.set(0, 0, 0);
    for (const [name, j] of Object.entries(this.joints) as [Joint, Group][]) j.position.copy(this.rest.get(name)!);
    this.joints.chest.scale.setScalar(1);
  }

  update(delta: number, time: number, sway = 0) {
    this.blend = Math.min(1, this.blend + delta / this.pace);
    const pose = this.gaited(this.current(), delta);
    const t = time + this.seed;
    const breath = Math.sin(t * 1.7);
    const e = new Euler();
    for (const [name, joint] of Object.entries(this.joints) as [Joint, Group][]) {
      const [x, y, z] = pose[name] ?? [0, 0, 0];
      // Small drifting motions, never in step, keep a still figure alive.
      const idle = 0.018 * Math.sin(t * 0.9 + name.length * 1.7) + 0.01 * Math.sin(t * 1.37 + name.charCodeAt(0));
      joint.quaternion.setFromEuler(e.set(x + idle + (name === "chest" ? breath * 0.014 : 0), y + idle * 0.7, z + (name === "hips" ? -sway * 0.5 : 0)));
    }
    this.joints.hips.position.y = this.rest.get("hips")!.y + (pose.lift ?? 0) + breath * 0.002;
    this.joints.hips.position.z = pose.step ?? 0;
    this.joints.chest.scale.setScalar(1 + breath * 0.006);
    const blink = Math.sin(t * 1.9) + Math.sin(t * 0.73) > 1.86 ? 1 : 0;
    for (const lid of this.lids) lid.rotation.x = 0.4 + blink * 1.05 + this.anger * 0.22;
    this.brows.forEach((b, i) => {
      b.rotation.z = (i ? 1 : -1) * (0.08 + this.anger * 0.38);
      b.position.y = 0.043 - this.anger * 0.007;
    });
    this.jaw.position.y = -this.anger * 0.004 - Math.max(0, Math.sin(t * 5)) * this.anger * 0.003;
  }

  dispose() {
    this.root.traverse((o) => (o as Mesh).geometry?.dispose());
  }
}
