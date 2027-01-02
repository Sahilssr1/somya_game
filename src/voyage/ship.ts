/** A three-masted ship lofted from hull stations, with everything merged by material so that it draws in about a dozen calls. */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Group, Mesh, type Object3D, PlaneGeometry, PointLight, Quaternion, SphereGeometry, TorusGeometry, Vector3, type Material, MathUtils,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Materials } from "./materials";
import type { Ocean } from "./ocean";
import type { Quality } from "./quality";

/** Another coat of paint. */
export interface Livery {
  hull?: Material;
  sail?: Material;
  flag?: Material;
  deck?: Material;
}
export const LENGTH = 27;
export const DECK = 2.35;
/** Where the helmsman stands, just ahead of the mizzen mast. */
export const HELM = -7.95;
const HALF = LENGTH / 2;

/** Hull lines. `t` runs from stern (0) to bow (1). */
const beam = (t: number) => 3.35 * Math.min(1, 0.7 + t * 1.25) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.55) / 0.45) ** 2.3));
const keel = (t: number) => -1.7 + 2.1 * Math.max(0, (t - 0.8) / 0.2) ** 2.2 + 0.9 * Math.max(0, (0.1 - t) / 0.1) ** 1.6;
const sheer = (t: number) => 3.35 + 1.75 * Math.max(0, (0.34 - t) / 0.34) ** 0.7 + 1.15 * Math.max(0, (t - 0.72) / 0.28) ** 1.5;
const along = (t: number) => (t - 0.5) * LENGTH;

/** A point on the port or starboard side. `g` runs up from keel to rail. */
function side(t: number, g: number, s: number, grow = 0): Vector3 {
  const w = beam(t);
  const curve = Math.sin(Math.min(1, g * 1.35) * (Math.PI / 2)) ** 0.8;
  const tumble = 1 - 0.13 * Math.max(0, g - 0.6) * 2;
  const rake = t > 0.8 ? ((t - 0.8) / 0.2) * g * 1.5 : 0;
  return new Vector3(s * (w * curve * tumble + grow), keel(t) + (sheer(t) - keel(t)) * g, along(t) + rake);
}

function loft(): BufferGeometry {
  const T = 52;
  const G = 18;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const s of [-1, 1]) {
    const start = position.length / 3;
    for (let i = 0; i <= T; i++)
      for (let j = 0; j <= G; j++) {
        const p = side(i / T, j / G, s);
        position.push(p.x, p.y, p.z);
        uv.push((i / T) * 4, (j / G) * 1.6);
      }
    for (let i = 0; i < T; i++)
      for (let j = 0; j < G; j++) {
        const a = start + i * (G + 1) + j;
        const b = a + G + 1;
        if (s > 0) index.push(a, a + 1, b, b, a + 1, b + 1);
        else index.push(a, b, a + 1, b, b + 1, a + 1);
      }
  }
  // Close the stern with a flat transom.
  const start = position.length / 3;
  for (let j = 0; j <= G; j++)
    for (const s of [-1, 1]) {
      const p = side(0, j / G, s);
      position.push(p.x, p.y, p.z);
      uv.push(s * 0.5, (j / G) * 1.6);
    }
  for (let j = 0; j < G; j++) {
    const a = start + j * 2;
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export class Parts {
  private lists = new Map<Material, BufferGeometry[]>();
  add(material: Material, g: BufferGeometry, x = 0, y = 0, z = 0) {
    const plain = g.index ? g.toNonIndexed() : g;
    plain.translate(x, y, z);
    for (const name of Object.keys(plain.attributes)) if (!["position", "normal", "uv"].includes(name)) plain.deleteAttribute(name);
    const list = this.lists.get(material);
    if (list) list.push(plain);
    else this.lists.set(material, [plain]);
  }
  /** A straight spar, rope or rail between two points. */
  rod(material: Material, a: Vector3, b: Vector3, r1: number, r2 = r1, sides = 6) {
    const d = b.clone().sub(a);
    const g = new CylinderGeometry(r2, r1, d.length(), sides, 1);
    g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize()));
    this.add(material, g, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  }
  build(parent: Object3D) {
    for (const [material, list] of this.lists) {
      const mesh = new Mesh(mergeGeometries(list), material);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
    }
  }
}

interface Sail {
  mesh: Mesh;
  rest: Float32Array;
  yard: Group;
  w: number;
  h: number;
}

export class Ship {
  readonly root = new Group();
  /** Everything that heaves, rolls and pitches. Crew stand on this. */
  readonly body = new Group();
  heading = 0;
  speed = 0;
  throttle = 0;
  rudder = 0;
  hull = 100;
  /** Seconds until each side can fire again. */
  reload = { port: 0, starboard: 0 };
  sinking = 0;
  readonly trail: { x: number; z: number; age: number; speed: number }[] = [];
  private sails: Sail[] = [];
  private yards: Group[] = [];
  private flag: Mesh;
  private flagRest: Float32Array;
  private wheel = new Group();
  private lamp: PointLight | null = null;
  private roll = 0;
  private pitch = 0;
  private kick = 0;
  private sinceTrail = 0;
  readonly guns: { port: Vector3[]; starboard: Vector3[] } = { port: [], starboard: [] };

  /** Lies still, for people to walk on. */
  moored = false;
  /** Where the wind blows to, against her own course, and how well the sails draw. Without it they are set as they always were. */
  breeze: { to: number; draw: number } | null = null;
  moor(x: number, z: number, heading: number) {
    this.moored = true;
    this.sinking = 0;
    this.position.set(x, -0.15, z);
    this.heading = heading;
    this.speed = this.throttle = this.rudder = 0;
    this.trail.length = 0;
    this.root.rotation.y = heading;
    this.body.rotation.set(0, 0, 0);
    this.root.updateMatrixWorld(true);
  }

  constructor(m: Materials, q: Quality, enemy: boolean, lit = true, livery?: Livery) {
    this.root.add(this.body);
    const parts = new Parts();
    const wood = livery?.hull ?? (enemy ? m.hullBlack : m.hull);
    parts.add(wood, loft());

    // Wales: thick bands of timber that follow the hull.
    for (const g of [0.55, 0.7, 0.99])
      for (const s of [-1, 1])
        for (let i = 0; i < 34; i++) parts.rod(g === 0.99 ? m.trim : m.hullDark, side(i / 34, g, s, 0.05), side((i + 1) / 34, g, s, 0.05), g === 0.99 ? 0.09 : 0.11, undefined, 5);

    // Decks: main, quarterdeck and forecastle.
    const deck = (t0: number, t1: number, y: number) => {
      const n = 18;
      const position: number[] = [];
      const uv: number[] = [];
      for (let i = 0; i < n; i++) {
        const a = t0 + ((t1 - t0) * i) / n;
        const b = t0 + ((t1 - t0) * (i + 1)) / n;
        const wa = beam(a) * 0.94;
        const wb = beam(b) * 0.94;
        const za = along(a);
        const zb = along(b);
        const quad = [-wa, za, -wb, zb, wa, za, wa, za, -wb, zb, wb, zb];
        for (let k = 0; k < 12; k += 2) {
          position.push(quad[k], y + 0.06 * (1 - (quad[k] / 3.4) ** 2), quad[k + 1]);
          uv.push(quad[k + 1] * 0.16, quad[k] * 0.22);
        }
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
      g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
      g.computeVertexNormals();
      parts.add(livery?.deck ?? m.deck, g);
    };
    deck(0.24, 0.8, DECK);
    deck(0.002, 0.25, DECK + 1.55);
    deck(0.79, 0.97, DECK + 0.95);
    parts.add(wood, new BoxGeometry(6, 1.55, 0.14, 4, 1, 1), 0, DECK + 0.78, along(0.25));
    parts.add(wood, new BoxGeometry(5, 0.95, 0.14), 0, DECK + 0.48, along(0.79));
    parts.add(m.hullDark, new BoxGeometry(1, 1.35, 0.08), 0, DECK + 0.68, along(0.25) + 0.1);
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) parts.add(m.deck, new BoxGeometry(0.95, 0.08, 0.3), s * 2.2, DECK + 0.26 * i + 0.2, along(0.25) + 1.75 - i * 0.28);
    // Hatches, barrels and coils that make the deck look worked on.
    parts.add(m.hullDark, new BoxGeometry(1.9, 0.3, 2.2), 0, DECK + 0.16, 1.6);
    for (let i = -3; i <= 3; i++) parts.add(m.iron, new BoxGeometry(1.8, 0.05, 0.06), 0, DECK + 0.33, 1.6 + i * 0.28);
    for (const [x, z] of [[-1.9, -4.2], [-2.35, -3.5], [1.95, 6.1]]) {
      const barrel = new CylinderGeometry(0.34, 0.34, 0.95, 14, 6);
      const p = barrel.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = 1 + 0.2 * Math.cos((p.getY(i) / 0.475) * 1.35);
        p.setX(i, p.getX(i) * k);
        p.setZ(i, p.getZ(i) * k);
      }
      barrel.computeVertexNormals();
      parts.add(m.hull, barrel, x, DECK + 0.5, z);
      for (const y of [-0.25, 0.25]) parts.add(m.iron, new TorusGeometry(0.395, 0.022, 5, 18).rotateX(Math.PI / 2), x, DECK + 0.5 + y, z);
    }
    for (let i = 0; i < 4; i++) parts.add(m.rope, new TorusGeometry(0.33 - i * 0.02, 0.055, 6, 18).rotateX(Math.PI / 2), 2.1, DECK + 0.1 + i * 0.09, -3.1);

    // Bulwark posts and rail inside the hull edge.
    for (const s of [-1, 1]) {
      for (let i = 0; i <= 26; i++) {
        const t = 0.02 + (i / 26) * 0.9;
        const top = side(t, 1, s, -0.06);
        parts.rod(m.hullDark, top, top.clone().setY(top.y + 0.55), 0.055, 0.045, 5);
      }
      for (let i = 0; i < 26; i++) {
        const a = side(0.02 + (i / 26) * 0.9, 1, s, -0.06);
        const b = side(0.02 + ((i + 1) / 26) * 0.9, 1, s, -0.06);
        parts.rod(wood, a.setY(a.y + 0.57), b.setY(b.y + 0.57), 0.075, 0.075, 5);
      }
    }

    // Stern gallery with lit windows, carved rails and two lanterns.
    const stern = along(0) - 0.05;
    for (const [y, count] of [[2.35, 5], [3.75, 5]] as const) {
      for (let i = 0; i < count; i++) {
        const x = (i - (count - 1) / 2) * 0.86;
        parts.add(m.glass, new BoxGeometry(0.52, 0.74, 0.05), x, y, stern - 0.04);
        for (const k of [-0.13, 0.13]) parts.add(m.hullDark, new BoxGeometry(0.035, 0.76, 0.05), x + k, y, stern - 0.08);
        parts.add(m.hullDark, new BoxGeometry(0.54, 0.035, 0.05), x, y, stern - 0.08);
      }
      for (const k of [-0.52, 0.52]) parts.add(m.trim, new BoxGeometry(4.5, 0.11, 0.24), 0, y + k, stern - 0.08);
    }
    for (const s of [-1, 1]) {
      parts.rod(m.iron, new Vector3(s * 1.75, 5.05, stern), new Vector3(s * 1.75, 5.7, stern - 0.35), 0.035);
      parts.add(m.glass, new CylinderGeometry(0.15, 0.11, 0.38, 8), s * 1.75, 5.95, stern - 0.38);
      parts.add(m.trim, new CylinderGeometry(0.03, 0.21, 0.18, 8), s * 1.75, 6.22, stern - 0.38);
    }
    parts.add(m.hullDark, new BoxGeometry(0.16, 3, 1.05), 0, -0.2, stern - 0.4);

    // Guns, five a side, with ports and carriages.
    for (const [s, list] of [[1, this.guns.port], [-1, this.guns.starboard]] as const)
      for (let i = 0; i < 5; i++) {
        const t = 0.32 + i * 0.1;
        const z = along(t);
        const w = beam(t);
        const y = DECK + 0.52;
        const barrel = new CylinderGeometry(0.115, 0.18, 1.95, 14).rotateZ(-s * (Math.PI / 2));
        parts.add(m.iron, barrel, s * (w - 0.25), y, z);
        for (const k of [0.62, 0.05, -0.55]) parts.add(m.iron, new TorusGeometry(0.15 - k * 0.028, 0.028, 6, 14).rotateY(Math.PI / 2), s * (w - 0.25 + k), y, z);
        parts.add(m.hullDark, new BoxGeometry(0.95, 0.3, 0.52), s * (w - 0.85), y - 0.26, z);
        for (const kx of [0.5, 1.2]) for (const kz of [-0.27, 0.27]) parts.add(m.hullDark, new CylinderGeometry(0.13, 0.13, 0.07, 10).rotateX(Math.PI / 2), s * (w - kx), DECK + 0.14, z + kz);
        parts.add(m.hullDark, new BoxGeometry(0.1, 0.6, 0.66), s * (w * 0.985), y, z);
        const lid = new BoxGeometry(0.06, 0.52, 0.62).translate(0, 0.26, 0).rotateZ(-s * 1.15);
        parts.add(m.hullDark, lid, s * (w + 0.02), y + 0.32, z);
        list.push(new Vector3(s * (w + 0.75), y, z));
      }

    // Masts, tops, bowsprit and standing rigging.
    const masts = [
      { z: along(0.17), y: DECK + 1.5, h: 11.5, yards: [[4.6, 3.2, 3.1]] },
      { z: along(0.47), y: DECK, h: 17.5, yards: [[5.4, 4.6, 5.2], [10.2, 3.7, 4], [14.3, 2.5, 2.7]] },
      { z: along(0.76), y: DECK, h: 15, yards: [[5.1, 4.1, 4.6], [9.6, 3.2, 3.6], [12.9, 2.2, 2.2]] },
    ];
    const cloth = livery?.sail ?? (enemy ? m.sailDark : m.sail);
    for (const mast of masts) {
      const foot = new Vector3(0, mast.y - 0.5, mast.z);
      const head = new Vector3(0, mast.y + mast.h, mast.z - mast.h * 0.035);
      parts.rod(m.hull, foot, head, 0.26, 0.1, 12);
      const top = foot.clone().lerp(head, 0.55);
      parts.add(m.hullDark, new CylinderGeometry(0.72, 0.56, 0.16, 14), top.x, top.y, top.z);
      for (let i = 0; i < 5; i++) parts.add(m.iron, new TorusGeometry(0.25 - i * 0.025, 0.022, 5, 14).rotateX(Math.PI / 2), 0, mast.y + 1 + i * 2, mast.z - (1 + i * 2) * 0.035);
      const t0 = mast.z / LENGTH + 0.5;
      for (const s of [-1, 1]) {
        const ends: Vector3[] = [];
        for (let i = 0; i < 5; i++) {
          const rail = side(Math.max(0.01, t0 - 0.02 - i * 0.02), 1, s, 0.12);
          ends.push(rail);
          parts.rod(m.rope, rail, top, 0.024, 0.02, 4);
        }
        // Ratlines, the rope ladder that crew climb.
        const steps = q.level === "low" ? 7 : 15;
        for (let k = 1; k < steps; k++) parts.rod(m.rope, ends[0].clone().lerp(top, k / (steps + 1)), ends[4].clone().lerp(top, k / (steps + 1)), 0.013, 0.013, 3);
      }
      for (const [y, w, h] of mast.yards) {
        const yard = new Group();
        yard.position.set(0, mast.y + y + h * 0.15, mast.z - y * 0.035 + 0.3);
        const spar = new Parts();
        spar.rod(m.hullDark, new Vector3(-w, 0, 0), new Vector3(0, 0, 0), 0.06, 0.13, 8);
        spar.rod(m.hullDark, new Vector3(0, 0, 0), new Vector3(w, 0, 0), 0.13, 0.06, 8);
        // Lifts from the mast to the ends of the yard.
        for (const s of [-1, 1]) spar.rod(m.rope, new Vector3(0, h * 0.42, 0), new Vector3(s * w, 0.05, 0), 0.014, 0.014, 3);
        spar.build(yard);
        const plane = new PlaneGeometry(w * 1.86, h, 14, 10).translate(0, -h / 2, 0);
        const sail = new Mesh(plane, cloth);
        sail.castShadow = sail.receiveShadow = true;
        yard.add(sail);
        this.body.add(yard);
        this.yards.push(yard);
        this.sails.push({ mesh: sail, rest: (plane.attributes.position.array as Float32Array).slice(), yard, w, h });
      }
    }
    const sprit = new Vector3(0, 7.2, HALF + 6.2);
    const nose = new Vector3(0, 4.3, HALF - 1);
    parts.rod(m.hull, nose, sprit, 0.2, 0.08, 10);
    const [, main, fore] = masts;
    const stays: [Vector3, Vector3][] = [
      [new Vector3(0, fore.y + fore.h, fore.z - 0.5), sprit],
      [new Vector3(0, fore.y + fore.h * 0.62, fore.z - 0.3), nose.clone().lerp(sprit, 0.5)],
      [new Vector3(0, main.y + main.h, main.z - 0.6), new Vector3(0, fore.y + fore.h * 0.55, fore.z)],
      [new Vector3(0, masts[0].y + masts[0].h, masts[0].z - 0.4), new Vector3(0, main.y + main.h * 0.55, main.z)],
    ];
    for (const [a, b] of stays) parts.rod(m.rope, a, b, 0.024, 0.024, 4);
    // A triangular jib set on the forestay.
    const jib = new BufferGeometry();
    const [ja, jb] = [stays[0][0].clone().lerp(sprit, 0.16), stays[0][0].clone().lerp(sprit, 0.94)];
    const jc = new Vector3(0.5, 5.9, HALF - 2.6);
    const rows = 8;
    const jp: number[] = [];
    const juv: number[] = [];
    const point = (u: number, v: number) => {
      const p = ja.clone().lerp(jb, u).lerp(jc, v);
      p.x += Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * 1.3;
      return p;
    };
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < rows; j++)
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) {
          const p = point((i + a) / rows, (j + b) / rows);
          jp.push(p.x, p.y, p.z);
          juv.push((i + a) / rows, (j + b) / rows);
        }
    jib.setAttribute("position", new BufferAttribute(new Float32Array(jp), 3));
    jib.setAttribute("uv", new BufferAttribute(new Float32Array(juv), 2));
    jib.computeVertexNormals();
    parts.add(cloth, jib);

    // Figurehead: a gilded bird leaning into the wind.
    parts.add(m.gold, new SphereGeometry(0.3, 14, 10).scale(0.8, 1.3, 1), 0, 4.15, HALF + 1.35);
    parts.add(m.gold, new SphereGeometry(0.19, 12, 10), 0, 4.68, HALF + 1.62);
    parts.add(m.gold, new CylinderGeometry(0.005, 0.07, 0.3, 8).rotateX(Math.PI / 2.3), 0, 4.66, HALF + 1.9);
    for (const s of [-1, 1]) parts.add(m.gold, new SphereGeometry(0.5, 12, 8).scale(0.12, 0.42, 1).rotateX(0.5), s * 0.27, 4.2, HALF + 0.95);
    parts.build(this.body);

    // The wheel, which turns with the helm.
    const helm = new Parts();
    helm.add(m.hull, new TorusGeometry(0.48, 0.045, 8, 28));
    helm.add(m.trim, new CylinderGeometry(0.1, 0.1, 0.16, 12).rotateX(Math.PI / 2));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      helm.rod(m.hull, new Vector3(Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0), new Vector3(Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0), 0.026, 0.034, 6);
    }
    helm.build(this.wheel);
    this.wheel.position.set(0, DECK + 2.6, HELM + 0.62);
    this.body.add(this.wheel);
    const stand = new Parts();
    stand.add(m.hullDark, new BoxGeometry(0.3, 1.05, 0.34), 0, DECK + 2.05, HELM + 0.84);
    stand.build(this.body);

    const flag = new PlaneGeometry(2.7, 1.7, 14, 6).translate(1.35, 0, 0);
    this.flagRest = (flag.attributes.position.array as Float32Array).slice();
    this.flag = new Mesh(flag, livery?.flag ?? m.flag);
    this.flag.position.set(0, main.y + main.h - 0.6, main.z - 0.6);
    this.flag.rotation.y = Math.PI / 2;
    this.flag.castShadow = true;
    this.body.add(this.flag);
    if (lit && q.level !== "low") {
      this.lamp = new PointLight(0xffa050, 0, 22, 1.8);
      this.lamp.position.set(0, 6, stern - 0.8);
      this.body.add(this.lamp);
    }
  }

  get position() {
    return this.root.position;
  }
  forward(out = new Vector3()) {
    return out.set(Math.sin(this.heading), 0, Math.cos(this.heading));
  }
  /** Where a point fixed to the ship is in the world. */
  toWorld(local: Vector3, out = new Vector3()) {
    return out.copy(local).applyMatrix4(this.body.matrixWorld);
  }
  shove(amount: number) {
    this.kick += amount;
  }

  update(delta: number, time: number, ocean: Ocean, night: number) {
    if (this.moored) {
      // Just enough to be alive, and too little for feet to notice.
      this.body.rotation.z = Math.sin(time * 0.7) * 0.0018;
      this.root.updateMatrixWorld(true);
      return this.cloth(delta, time);
    }
    const target = this.throttle * 12.5;
    this.speed += (target - this.speed) * (1 - Math.exp(-delta * (target > this.speed ? 0.42 : 0.6)));
    // A ship needs way on before the rudder bites.
    const turn = this.rudder * (0.14 + Math.min(1, Math.abs(this.speed) / 8) * 0.34);
    this.heading += turn * delta;
    this.position.x += Math.sin(this.heading) * this.speed * delta;
    this.position.z += Math.cos(this.heading) * this.speed * delta;

    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    const { x, z } = this.position;
    const bow = ocean.height(x + s * 10, z + c * 10);
    const aft = ocean.height(x - s * 10, z - c * 10);
    const left = ocean.height(x + c * 3.4, z - s * 3.4);
    const right = ocean.height(x - c * 3.4, z + s * 3.4);
    const middle = ocean.height(x, z);
    const ease = 1 - Math.exp(-delta * 2.6);
    if (this.sinking) this.sinking += delta;
    const drown = this.sinking ? Math.min(1, this.sinking / 9) : 0;
    this.position.y += ((bow + aft + left + right + middle * 2) / 6 - 0.15 - drown * drown * 17 - this.position.y) * (this.sinking ? 1 : ease);
    this.pitch += (Math.atan2(aft - bow, 20) * 0.85 - Math.min(0.05, this.speed * 0.003) + drown * 0.55 - this.pitch) * ease;
    this.kick *= Math.exp(-delta * 1.8);
    this.roll += (Math.atan2(left - right, 6.8) * 0.5 - turn * this.speed * 0.028 + this.kick * Math.cos(time * 5) + drown * 0.5 - this.roll) * ease;
    this.root.rotation.y = this.heading;
    this.body.rotation.set(this.pitch, 0, this.roll, "YXZ");
    this.root.updateMatrixWorld(true);
    this.wheel.rotation.z += (this.rudder * 2.4 - this.wheel.rotation.z) * (1 - Math.exp(-delta * 3));
    this.reload.port = Math.max(0, this.reload.port - delta);
    this.reload.starboard = Math.max(0, this.reload.starboard - delta);
    if (this.lamp) this.lamp.intensity = 6 + night * 46;

    this.cloth(delta, time);
    this.sinceTrail += delta;
    for (const p of this.trail) p.age += delta;
    const wake = { x: x - s * 6, z: z - c * 6, age: 0, speed: MathUtils.clamp(this.speed / 9, 0, 1) * (1 - drown) };
    if (this.sinceTrail > 0.75 || !this.trail.length) {
      this.sinceTrail = 0;
      this.trail.unshift(wake);
      if (this.trail.length > 12) this.trail.pop();
    } else this.trail[0] = wake;
  }
  /** Sails fill with speed and shiver when slack; yards are braced round to meet the wind. */
  private cloth(delta: number, time: number) {
    const w = this.breeze;
    const rel = w ? Math.atan2(Math.sin(w.to), Math.cos(w.to)) : 0;
    const brace = w ? Math.max(-0.62, Math.min(0.62, rel * 0.5)) : this.rudder * -0.28 + 0.16;
    for (const y of this.yards) y.rotation.y += (brace - y.rotation.y) * (1 - Math.exp(-delta * 0.9));
    if (w) this.flag.rotation.y = rel - Math.PI / 2;
    const full = 0.45 + Math.min(1, Math.abs(this.throttle)) * 0.75 * (w ? 0.35 + w.draw * 0.65 : 1);
    for (const [n, { mesh, rest, yard, w, h }] of this.sails.entries()) {
      // Lying still, the lowest sail on every mast is hauled up, clear of the heads on deck.
      const low = yard.position.y < 2.35 + 7.6;
      const set = this.moored && low ? 0.12 : 1;
      mesh.scale.y += (set - mesh.scale.y) * (1 - Math.exp(-delta * (this.moored ? 6 : 0.9)));
      const a = mesh.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const px = rest[i * 3];
        const py = rest[i * 3 + 1];
        const u = px / (w * 0.93);
        const v = -py / h;
        const belly = (1 - u * u) * Math.sin(Math.min(1, v * 0.8 + 0.12) * Math.PI) * (0.95 + 0.05 * Math.sin(time * 1.7 + n));
        const shiver = Math.sin(time * 6 + px * 2.2 + py * 1.4 + n) * 0.028 * (1.3 - full * 0.8) * v;
        a.setXYZ(i, px * (1 + v * 0.05), py + (1 - u * u) * v * v * 0.35, belly * full * h * 0.3 + shiver);
      }
      a.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
    const f = this.flag.geometry.attributes.position;
    for (let i = 0; i < f.count; i++) {
      const px = this.flagRest[i * 3];
      f.setXYZ(i, px, this.flagRest[i * 3 + 1] - px * px * 0.035, Math.sin(px * 2.6 - time * 7) * 0.11 * px + Math.sin(px * 5.1 - time * 11) * 0.03 * px);
    }
    f.needsUpdate = true;
    this.flag.geometry.computeVertexNormals();
  }

  place(x: number, z: number, heading: number) {
    this.moored = false;
    this.position.set(x, this.position.y, z);
    this.heading = heading;
    this.speed = this.throttle = this.rudder = 0;
    this.trail.length = 0;
  }
  dispose() {
    this.root.traverse((o) => (o as Mesh).geometry?.dispose());
  }
}
