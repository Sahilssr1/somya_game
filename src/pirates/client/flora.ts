/** Trees, palms, bushes, grass and stones. Each kind is one instanced mesh per level of detail. */
import { file } from "./files";
import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, type Material, Matrix4, type Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, Vector3,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { boulder, palm, shared, sway } from "@/voyage/island";
import type { Materials } from "@/voyage/materials";
import { fbm, noise, random } from "@/voyage/noise";
import { BUILDINGS, ISLANDS, keepClear, NPCS } from "../shared/world";
import { height, unpack } from "./field";
import { worn } from "./land";
import { barkMaterial, leafMaterial, type Surfaces } from "./surfaces";

type Part = { geometry: BufferGeometry; material: Material; shadow: boolean };
/** Near and far versions of one plant. Without a far version it simply ends at its distance. */
interface Kind {
  near: Part[];
  far: Part[];
  /** Simple shapes that only throw the shadow. */
  shade?: Part[];
  /** Metres at which near gives way to far, and far to nothing. */
  swap: number;
  end: number;
}
interface Plant {
  kind: string;
  x: number;
  y: number;
  z: number;
  s: number;
  turn: number;
  tilt: number;
  tint: number;
  /** Worked out once. */
  matrix?: Float32Array;
  color?: [number, number, number];
}
export interface Solid {
  x: number;
  z: number;
  r: number;
}

/** Plants whose crowns bend need their cards to move the same way in every level of detail. */
const upright = new Vector3(0, 1, 0);
const q1 = new Quaternion();
const q2 = new Quaternion();
const v1 = new Vector3();
const v2 = new Vector3();
const m1 = new Matrix4();

function blades(seed: number, count: number, tall: number, spread: number): BufferGeometry {
  const r = random(seed);
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = r() * 6.28;
    const d = Math.sqrt(r()) * spread;
    const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
    const face = r() * 6.28;
    const h = tall * (0.55 + r() * 0.65);
    const wide = 0.0055 + r() * 0.006;
    const lean = 0.12 + r() * 0.34;
    const way = face + 1.57 + (r() - 0.5);
    const base = position.length / 3;
    const warm = r();
    for (const [t, w] of [[0, 1], [0.55, 0.72], [1, 0]] as const)
      for (const s of w ? [-1, 1] : [0]) {
        position.push(x + Math.cos(face) * s * w * wide + Math.cos(way) * lean * h * t * t, h * t * (1 - lean * t * 0.25), z + Math.sin(face) * s * w * wide + Math.sin(way) * lean * h * t * t);
        normal.push(Math.cos(way) * 0.25, 0.95, Math.sin(way) * 0.25);
        const k = 0.34 + t * 0.66;
        color.push((0.17 + warm * 0.16) * k, (0.27 + warm * 0.06) * k, (0.06 + warm * 0.03) * k);
      }
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(color), 3));
  g.setIndex(index);
  return g;
}
/** A low fan of feathered leaves. */
function fern(seed: number): BufferGeometry {
  const r = random(seed);
  const out: BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const length = 0.85 + r() * 0.45;
    const g = new PlaneGeometry(0.44, length, 2, 4);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const t = p.getY(k) / length + 0.5;
      const x = p.getX(k);
      p.setXYZ(k, x, t * length * 0.72 - t * t * 0.55 - Math.abs(x) * 0.25, t * length * 0.8);
    }
    g.rotateY((i / 9) * 6.28 + r() * 0.4);
    g.computeVertexNormals();
    const n = g.attributes.normal;
    for (let k = 0; k < n.count; k++) n.setXYZ(k, n.getX(k) * 0.4, 0.9, n.getZ(k) * 0.4);
    out.push(g);
  }
  return mergeGeometries(out);
}
function flowers(seed: number): BufferGeometry {
  const r = random(seed);
  const out: BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const [x, z, h] = [(r() - 0.5) * 0.5, (r() - 0.5) * 0.5, 0.22 + r() * 0.24];
    const stem = new CylinderGeometry(0.004, 0.006, h, 3, 1, true).translate(x, h / 2, z);
    paint(stem, 0.14, 0.24, 0.07);
    out.push(stem);
    for (let k = 0; k < 5; k++) {
      const petal = new PlaneGeometry(0.045, 0.06).translate(0, 0.034, 0).rotateX(-1.1).rotateY((k / 5) * 6.28).translate(x, h, z);
      paint(petal, 1, 1, 1);
      out.push(petal);
    }
    const heart = new SphereGeometry(0.014, 5, 4).translate(x, h + 0.006, z);
    paint(heart, 0.95, 0.62, 0.1);
    out.push(heart);
  }
  return mergeGeometries(out.map((g) => (g.index ? g.toNonIndexed() : g)));
}
function paint(g: BufferGeometry, r: number, green: number, b: number) {
  const c = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < c.length; i += 3) c.set([r, green, b], i);
  g.setAttribute("color", new BufferAttribute(c, 3));
}

const GRASS_CELL = 6;
/** Tufts to a square: thick underfoot, thinner and broader further out. */
const PER_CELL = [84, 40, 18];

export class Flora {
  readonly group = new Group();
  private kinds = new Map<string, Kind & { meshes: { near: InstancedMesh[]; far: InstancedMesh[]; shade: InstancedMesh[] } }>();
  private plants: Plant[][] = ISLANDS.map(() => []);
  readonly solids: Solid[][] = ISLANDS.map(() => []);
  private grass: InstancedMesh;
  private cells = new Map<string, Float32Array>();
  private cellAt = "";
  private sorted = 0;
  private grassEdge = { value: 30 };
  private owned: { dispose(): void }[] = [];

  private constructor(
    private m: Materials,
    private s: Surfaces,
    /** 0.35 to 1.3: how many plants, and how far they show. */
    private dense: number,
    public view: number,
  ) {
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: DoubleSide });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { time: shared.time, wind: shared.wind, edge: this.grassEdge });
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float time, wind, edge;").replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         vec3 root = instanceMatrix[3].xyz; float off = distance(root.xz, cameraPosition.xz);
         transformed *= smoothstep(edge, edge * .72, off);
         float gust = sin(time * .9 + root.x * .11 + root.z * .07) * .5 + sin(time * 2.7 + root.x * .6) * .22 + .3;
         transformed.xz += vec2(.8, .45) * gust * wind * position.y * position.y * .55;`,
      );
      // Grass is lit as a soft field, not as thousands of separate strips.
      shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;");
    };
    this.owned.push(material);
    const reach = Math.ceil(46 / GRASS_CELL);
    this.grass = new InstancedMesh(blades(3, 17, 0.42, 0.24), material, Math.round(21 * PER_CELL[0] + 48 * PER_CELL[1] + (reach * 2 + 1) ** 2 * 0.8 * PER_CELL[2]));
    this.grass.instanceMatrix.setUsage(DynamicDrawUsage);
    this.grass.frustumCulled = false;
    this.grass.receiveShadow = true;
    this.grass.count = 0;
    this.group.add(this.grass);
  }

  static async grow(m: Materials, s: Surfaces, dense: number, view: number): Promise<Flora> {
    const f = new Flora(m, s, dense, view);
    const gltf = await new GLTFLoader().parseAsync(await unpack(file("trees.glb.gz")), "");
    gltf.scene.updateMatrixWorld(true);
    const part = (name: string, material: Material, shadow: boolean): Part => {
      const holder = gltf.scene.getObjectByName(name)!;
      let mesh = holder as Mesh;
      holder.traverse((o) => (o as Mesh).isMesh && (mesh = o as Mesh));
      const g = new BufferGeometry();
      // Packed numbers are opened up once, so that instancing and wind work in metres.
      for (const a of ["position", "normal", "uv"]) {
        const from = mesh.geometry.attributes[a];
        const to = new Float32Array(from.count * from.itemSize);
        for (let i = 0; i < from.count; i++) for (let c = 0; c < from.itemSize; c++) to[i * from.itemSize + c] = from.getComponent(i, c);
        g.setAttribute(a, new BufferAttribute(to, from.itemSize));
      }
      g.setIndex(mesh.geometry.index);
      const transform = (mesh.material as MeshStandardMaterial).map?.matrix;
      if (transform) (g.attributes.uv as BufferAttribute).applyMatrix3(transform);
      g.applyMatrix4(mesh.matrixWorld);
      return { geometry: g, material, shadow };
    };
    const own = <T extends Material>(x: T) => (f.owned.push(x), x);
    const ash = own(sway(leafMaterial(s.ash, 0xc9d6a4), 0.012));
    const almond = own(sway(leafMaterial(s.ash, 0xe4e2a8), 0.014));
    const oak = own(sway(leafMaterial(s.oak, 0xb9c79a), 0.012));
    const bush = own(sway(leafMaterial(s.ash, 0xb2c48c), 0.05));
    const bark = own(sway(barkMaterial(s), 0.012));
    const tree = (name: string, leaves: Material, swap: number) =>
      f.add(name, { near: [part(`${name}-leaves`, leaves, false), part(`${name}-wood`, bark, false)], far: [part(`${name}-far-leaves`, leaves, false), part(`${name}-far-wood`, bark, false)], shade: [part(`${name}-far-leaves`, leaves, true), part(`${name}-far-wood`, bark, true)], swap, end: 420 });
    tree("fig", ash, 34);
    tree("almond", almond, 34);
    tree("oak", oak, 34);
    f.add("bush", { near: [part("bush-leaves", bush, false)], far: [part("bush-far-leaves", bush, false)], shade: [part("bush-far-leaves", bush, true)], swap: 16, end: 130 });
    const frond = own(sway(m.frond, 0.022));
    const trunk = own(sway(barkMaterial(s), 0.022));
    for (const k of [0, 1]) {
      const p = palm(31 + k * 13);
      const nuts = mergeGeometries([0, 1, 2, 3].map((i) => new SphereGeometry(0.15, 8, 6).translate(Math.cos(i * 1.7) * 0.24, 0, Math.sin(i * 1.7) * 0.24)));
      const top = new Vector3();
      p.trunk.computeBoundingBox();
      // The crown sits where the leaning trunk ends.
      const tp = p.trunk.attributes.position;
      let count = 0;
      for (let i = 0; i < tp.count; i++) if (tp.getY(i) > p.trunk.boundingBox!.max.y - 0.05) (top.x += tp.getX(i)), (top.y += tp.getY(i)), (top.z += tp.getZ(i)), count++;
      top.divideScalar(count);
      nuts.translate(top.x, top.y - 0.25, top.z);
      f.add(`palm${k}`, { near: [{ geometry: p.trunk, material: trunk, shadow: true }, { geometry: p.crown, material: frond, shadow: true }, { geometry: nuts, material: trunk, shadow: false }], far: [{ geometry: p.trunk, material: trunk, shadow: true }, { geometry: p.crown, material: frond, shadow: true }], swap: 60, end: 700 });
    }
    f.add("fern", { near: [{ geometry: fern(5), material: own(sway(m.frond, 0.07)), shadow: false }], far: [], swap: 62, end: 62 });
    const petal = own(new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: DoubleSide }));
    f.add("flower", { near: [{ geometry: flowers(9), material: petal, shadow: false }], far: [], swap: 42, end: 42 });
    for (const k of [0, 1, 2]) f.add(`rock${k}`, { near: [{ geometry: boulder(40 + k * 9), material: m.rock, shadow: true }], far: [], swap: 330, end: 330 });
    f.add("pebble", { near: [{ geometry: boulder(77), material: m.rock, shadow: false }], far: [], swap: 34, end: 34 });
    const log = new CylinderGeometry(0.13, 0.19, 3.1, 8, 6).rotateZ(Math.PI / 2);
    const lp = log.attributes.position;
    for (let i = 0; i < lp.count; i++) lp.setY(i, lp.getY(i) + Math.sin(lp.getX(i) * 1.3) * 0.16);
    log.computeVertexNormals();
    f.add("driftwood", { near: [{ geometry: log, material: m.bark, shadow: true }], far: [], swap: 110, end: 110 });
    const shell = new SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, 0, 1.5).scale(1, 0.55, 1.25);
    f.add("shell", { near: [{ geometry: shell, material: own(new MeshStandardMaterial({ color: 0xe9d9c6, roughness: 0.35 })), shadow: false }], far: [], swap: 22, end: 22 });
    return f;
  }
  private add(name: string, kind: Kind) {
    const make = (p: Part, size: number) => {
      const mesh = new InstancedMesh(p.geometry, p.material, size);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.castShadow = p.shadow;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.setColorAt(0, new Color(1, 1, 1));
      this.group.add(mesh);
      return mesh;
    };
    const shade = (p: Part) => {
      const g = new BufferGeometry();
      g.index = p.geometry.index;
      Object.assign(g.attributes, p.geometry.attributes);
      g.boundingSphere = p.geometry.boundingSphere;
      const mesh = make({ ...p, geometry: g }, 200);
      // Drawn in full for the shadow map, and not at all for the picture.
      mesh.onBeforeShadow = () => g.setDrawRange(0, Infinity);
      mesh.onBeforeRender = () => g.setDrawRange(0, 0);
      return mesh;
    };
    const small = ["pebble", "fern", "flower", "shell"].includes(name);
    this.kinds.set(name, { ...kind, meshes: { near: kind.near.map((p) => make(p, small ? 420 : 160)), far: kind.far.map((p) => make(p, 340)), shade: (kind.shade ?? []).map(shade) } });
  }

  /** Sets out what grows on an island. The same island always grows the same way. */
  sow(n: number) {
    if (this.plants[n].length) return;
    const island = ISLANDS[n];
    const r = random(island.seed * 977);
    const list = this.plants[n];
    const solids = this.solids[n];
    const scatter = (kinds: string[], wanted: number, test: (h: number, steep: number, x: number, z: number, wear: number) => boolean, size: () => number, sink: number, tilt: number, solid = 0) => {
      let found = 0;
      for (let tries = 0; found < wanted && tries < wanted * 16; tries++) {
        const a = r() * 6.283;
        const d = Math.sqrt(r()) * island.radius * 1.14;
        const x = island.x + Math.cos(a) * d;
        const z = island.z + Math.sin(a) * d;
        const h = height(x, z);
        const steep = Math.hypot(height(x + 1, z) - h, height(x, z + 1) - h);
        if (!test(h, steep, x, z, h > 0 ? worn(n, x, z) : 0) || keepClear(x, z)) continue;
        const s = size();
        if (solid && solids.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + solid * s + 1.1)) continue;
        list.push({ kind: kinds[Math.floor(r() * kinds.length)], x, y: h - sink * s, z, s, turn: r() * 6.283, tilt: r() * tilt, tint: 0.8 + r() * 0.36 });
        if (solid) solids.push({ x, z, r: solid * s });
        found++;
      }
    };
    const k = this.dense;
    // People need room to be met in.
    const met = (x: number, z: number) => NPCS.some((p) => Math.abs(p.at.x - x) < 7 && Math.abs(p.at.z - z) < 7);
    const wood = (x: number, z: number) => !met(x, z) && noise(x * 0.022 + island.seed, z * 0.022) > 0.44;
    scatter(["palm0", "palm1"], Math.round(66 * Math.min(1, 0.6 + k * 0.4)), (h, s, _x, _z, w) => h > 1.3 && h < 7 && s < 0.5 && w < 0.2, () => 0.78 + r() * 0.5, 0.06, 0.16, 0.34);
    scatter(["fig", "almond", "oak", "fig"], Math.round(150 * Math.min(1, 0.55 + k * 0.45)), (h, s, x, z, w) => h > 3.4 && s < 0.8 && w < 0.12 && wood(x, z), () => 0.72 + r() * 0.62, 0.04, 0.07, 0.42);
    scatter(["rock0", "rock1", "rock2"], 74, (h, s) => h > -2.5 && (h < 1.2 || s > 0.5 || r() < 0.06), () => 0.45 + r() * r() * 3.6, 0.28, 0.5, 0.62);
    scatter(["bush"], Math.round(210 * k), (h, s, x, z, w) => h > 2.2 && s < 0.9 && w < 0.35 && noise(x * 0.07, z * 0.07) > 0.44, () => 0.7 + r() * 0.9, 0.06, 0.2);
    scatter(["fern"], Math.round(520 * k), (h, s, x, z, w) => h > 2.6 && s < 0.9 && w < 0.4 && noise(x * 0.05 + 7, z * 0.05) > 0.46, () => 0.6 + r() * 0.8, 0.03, 0.2);
    scatter(["flower"], Math.round(420 * k), (h, s, x, z, w) => h > 2.2 && s < 0.5 && w < 0.5 && noise(x * 0.09 + 31, z * 0.09) > 0.58, () => 0.8 + r() * 0.7, 0.02, 0.2);
    scatter(["pebble"], Math.round(620 * k), (h, s, x, z) => h > 0.2 && (h < 2.6 || s > 0.3) && noise(x * 0.2, z * 0.2) > 0.48, () => 0.03 + r() * r() * 0.22, 0.25, 1);
    scatter(["driftwood"], 12, (h, s) => h > 0.7 && h < 1.7 && s < 0.35, () => 0.6 + r() * 0.8, -0.12, 0.1, 0.5);
    scatter(["shell"], Math.round(260 * k), (h, s) => h > 0.35 && h < 1.7 && s < 0.4, () => 0.6 + r() * 1.1, 0.2, 0.5);
    // Gardens beside the huts.
    for (const b of BUILDINGS.filter((b) => b.island === n && b.kind === "hut"))
      for (let i = 0; i < 9; i++) {
        const a = b.yaw + 0.9 + (i / 9) * 4.5;
        const [x, z] = [b.at.x + Math.sin(a) * (3.4 + r()), b.at.z + Math.cos(a) * (3.4 + r())];
        list.push({ kind: i % 3 ? "flower" : "fern", x, y: height(x, z) - 0.02, z, s: 0.8 + r() * 0.6, turn: r() * 6.28, tilt: 0.1, tint: 1 });
      }
  }

  private lookX = 0;
  private lookZ = 0;
  /** Sorts plants into near, far and gone, and leaves out what is behind the eye. */
  update(eye: Vector3, delta: number, force = false, look?: { x: number; z: number; wide: number }) {
    this.sorted -= delta;
    // Looking round quickly sorts again at once; the margin covers what comes into view in between.
    const turned = look ? look.x * this.lookX + look.z * this.lookZ < 0.992 : false;
    if (this.sorted <= 0 || turned || force) {
      this.sorted = 0.3;
      if (look) [this.lookX, this.lookZ] = [look.x, look.z];
      const edge = look ? Math.cos(Math.min(3.1, look.wide + 0.3)) : -2;
      const counts = new Map<InstancedMesh, number>();
      const c = new Color();
      const k = this.view;
      for (const [n, list] of this.plants.entries()) {
        if (!list.length || Math.hypot(eye.x - ISLANDS[n].x, eye.z - ISLANDS[n].z) > ISLANDS[n].radius + 720 * k) continue;
        for (const p of list) {
          const kind = this.kinds.get(p.kind)!;
          const dx = p.x - eye.x;
          const dz = p.z - eye.z;
          const d = Math.hypot(dx, dz);
          if (d > kind.end * k) continue;
          // What stands close behind still throws its shadow into the picture.
          const seen = d < 9 || !look || (dx * look.x + dz * look.z) / d > edge;
          const shades = kind.meshes.shade.length > 0 && d < 46;
          if (!seen && !shades && d > 30) continue;
          if (!p.matrix) {
            m1.compose(v1.set(p.x, p.y, p.z), q1.setFromAxisAngle(upright, p.turn).premultiply(q2.setFromAxisAngle(v2.set(Math.cos(p.turn * 3), 0, Math.sin(p.turn * 3)), p.tilt)), v2.setScalar(p.s));
            p.matrix = new Float32Array(m1.elements);
            if (p.kind === "flower") c.setHSL([0.93, 0.13, 0.77, 0.02][Math.floor(p.tint * 97) % 4], 0.65, 0.66);
            else c.setRGB(p.tint * (0.95 + (p.turn % 0.1)), p.tint, p.tint * 0.94);
            p.color = [c.r, c.g, c.b];
          }
          const put = (mesh: InstancedMesh) => {
            const i = counts.get(mesh) ?? 0;
            if (i >= mesh.instanceMatrix.count) return;
            mesh.instanceMatrix.array.set(p.matrix!, i * 16);
            mesh.instanceColor!.array.set(p.color!, i * 3);
            counts.set(mesh, i + 1);
          };
          if (shades) kind.meshes.shade.forEach(put);
          if (seen || !kind.meshes.shade.length) (d < kind.swap * k || !kind.meshes.far.length ? kind.meshes.near : kind.meshes.far).forEach(put);
        }
      }
      for (const kind of this.kinds.values())
        for (const mesh of [...kind.meshes.near, ...kind.meshes.far, ...kind.meshes.shade]) {
          mesh.count = counts.get(mesh) ?? 0;
          mesh.visible = mesh.count > 0;
          // Only what changed is sent to the graphics card.
          mesh.instanceMatrix.clearUpdateRanges();
          mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
          mesh.instanceMatrix.needsUpdate = true;
          mesh.instanceColor!.clearUpdateRanges();
          mesh.instanceColor!.addUpdateRange(0, mesh.count * 3);
          mesh.instanceColor!.needsUpdate = true;
        }
    }
    this.meadow(eye, force);
  }

  /** Grass is set out only round the eye, in squares that come and go as you walk. */
  private meadow(eye: Vector3, force: boolean) {
    const edge = Math.min(46, 15 + this.dense * 24) * Math.min(1.1, this.view);
    this.grassEdge.value = edge;
    const ci = Math.floor(eye.x / GRASS_CELL);
    const cj = Math.floor(eye.z / GRASS_CELL);
    const key = `${ci},${cj}`;
    if (key === this.cellAt && !force) return;
    this.cellAt = key;
    const n = ISLANDS.findIndex((i) => Math.hypot(i.x - eye.x, i.z - eye.z) < i.radius * 1.3);
    let count = 0;
    const reach = n < 0 || this.dense < 0.3 || eye.y > 60 ? -1 : Math.ceil(edge / GRASS_CELL);
    const out = this.grass.instanceMatrix.array as Float32Array;
    for (let j = -reach; j <= reach; j++)
      for (let i = -reach; i <= reach; i++) {
        if (Math.hypot(i, j) > reach + 0.5) continue;
        const far = Math.hypot(i, j);
        const ring = far < 2.3 ? 0 : far < 4.5 ? 1 : 2;
        const k = `${ci + i},${cj + j},${ring}`;
        let cell = this.cells.get(k);
        if (!cell) this.cells.set(k, (cell = this.tuft(n, ci + i, cj + j, ring)));
        if (count * 16 + cell.length > out.length) break;
        out.set(cell, count * 16);
        count += cell.length / 16;
      }
    if (this.cells.size > 900) this.cells.clear();
    this.grass.count = count;
    this.grass.visible = count > 0;
    this.grass.instanceMatrix.clearUpdateRanges();
    this.grass.instanceMatrix.addUpdateRange(0, count * 16);
    this.grass.instanceMatrix.needsUpdate = true;
  }
  private tuft(island: number, i: number, j: number, ring: number): Float32Array {
    const r = random((i * 73856093) ^ (j * 19349663));
    const out: number[] = [];
    const wanted = Math.round(PER_CELL[ring] * Math.min(1, 0.3 + this.dense * 0.7));
    for (let k = 0; k < wanted; k++) {
      const x = (i + r()) * GRASS_CELL;
      const z = (j + r()) * GRASS_CELL;
      const h = height(x, z);
      if (h < 2.5 || h > 34) continue;
      const steep = Math.hypot(height(x + 0.7, z) - h, height(x, z + 0.7) - h) / 0.7;
      const thick = fbm(x * 0.06, z * 0.06, 2);
      if (steep > 0.75 || thick < 0.3 + r() * 0.16 || worn(island, x, z) > 0.25 + r() * 0.3) continue;
      if (BUILDINGS.some((b) => b.island === island && Math.hypot(b.at.x - x, b.at.z - z) < 3)) continue;
      const s = (0.55 + r() * 0.7) * Math.min(1, (h - 2.1) / 1.4);
      m1.compose(v1.set(x, h - 0.02, z), q1.setFromAxisAngle(upright, r() * 6.28), v2.set(s * [1.15, 1.6, 2.5][ring], s * [1, 1.06, 1.15][ring], s * [1.15, 1.6, 2.5][ring]));
      out.push(...m1.elements);
    }
    return new Float32Array(out);
  }
  setView(view: number) {
    this.view = view;
    this.cellAt = "";
    this.sorted = 0;
  }
  dispose() {
    for (const kind of this.kinds.values()) for (const mesh of [...kind.meshes.near, ...kind.meshes.far]) (mesh.geometry.dispose(), mesh.dispose());
    this.grass.geometry.dispose();
    this.grass.dispose();
    this.owned.forEach((o) => o.dispose());
    this.group.removeFromParent();
  }
}
