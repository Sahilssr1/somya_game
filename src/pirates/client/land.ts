/** The ground: squares of land whose detail follows the eye, and one plain shape for each island far away. */
import { BufferAttribute, BufferGeometry, Group, type Material, Mesh, type Vector3 } from "three";
import { BUILDINGS, CHESTS, DOCKS, ISLANDS, NPCS, THINGS } from "../shared/world";
import { height, loadField, REACH } from "./field";

const SIDE = 32;
/** Metres between points, and how far from the eye that is fine enough. */
const STEPS = [[1, 46], [2, 104], [4, 230], [8, 1e9]] as const;

/** Trodden paths join the jetty, the traders, the huts and the shrine. */
const PATHS = ISLANDS.map((_, i) => {
  const hub = THINGS.find((t) => t.id === `shrine-${i}`)!.at;
  const ends = [DOCKS[i].root, CHESTS.find((c) => c.id === `grand-${i}`)!.at, ...NPCS.filter((n) => n.island === i).map((n) => n.at), ...BUILDINGS.filter((b) => b.island === i && b.kind !== "ruin" && b.kind !== "watch").map((b) => b.at)];
  return ends.map((e) => [hub, e] as const);
});
export function worn(island: number, x: number, z: number): number {
  let best = 9;
  for (const [a, b] of PATHS[island]) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    // Nobody walks in a straight line.
    const bend = Math.sin(t * Math.PI) * Math.sin(a.x + b.z) * 3.2;
    const l = Math.hypot(dx, dz) || 1;
    const d = Math.hypot(a.x + dx * t + (-dz / l) * bend - x, a.z + dz * t + (dx / l) * bend - z);
    if (d < best) best = d;
  }
  return Math.max(0, Math.min(1, 1.5 - best * 0.62));
}

const indexes = new Map<number, BufferAttribute>();
/** Triangles for a square of n by n cells, with a hem that hangs down to hide gaps between levels of detail. */
function indexOf(n: number): BufferAttribute {
  let index = indexes.get(n);
  if (index) return index;
  const w = n + 3;
  const out = new Uint16Array((n + 2) * (n + 2) * 6);
  let o = 0;
  for (let j = 0; j < n + 2; j++)
    for (let k = 0; k < n + 2; k++) {
      const a = j * w + k;
      if ((j + k) % 2) out.set([a, a + w, a + 1, a + 1, a + w, a + w + 1], o);
      else out.set([a, a + w, a + w + 1, a, a + w + 1, a + 1], o);
      o += 6;
    }
  index = new BufferAttribute(out, 1);
  indexes.set(n, index);
  return index;
}
function square(island: number, x0: number, z0: number, side: number, step: number): BufferGeometry {
  const n = side / step;
  const w = n + 3;
  const position = new Float32Array(w * w * 3);
  const normal = new Float32Array(w * w * 3);
  const wear = new Float32Array(w * w);
  const e = Math.max(1, step * 0.6);
  let low = Infinity;
  let high = -Infinity;
  for (let j = 0, i = 0; j < w; j++)
    for (let k = 0; k < w; k++, i++) {
      const hem = !j || !k || j === w - 1 || k === w - 1;
      const x = x0 + Math.min(n, Math.max(0, k - 1)) * step;
      const z = z0 + Math.min(n, Math.max(0, j - 1)) * step;
      const h = height(x, z);
      position[i * 3] = x - x0;
      position[i * 3 + 1] = hem ? h - step * 0.8 - 0.3 : h;
      position[i * 3 + 2] = z - z0;
      const nx = height(x - e, z) - height(x + e, z);
      const nz = height(x, z - e) - height(x, z + e);
      const l = Math.hypot(nx, 2 * e, nz);
      normal[i * 3] = nx / l;
      normal[i * 3 + 1] = (2 * e) / l;
      normal[i * 3 + 2] = nz / l;
      wear[i] = h > 0.5 && h < 14 ? worn(island, x, z) : 0;
      low = Math.min(low, h);
      high = Math.max(high, h);
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(position, 3));
  g.setAttribute("normal", new BufferAttribute(normal, 3));
  g.setAttribute("wear", new BufferAttribute(wear, 1));
  g.setIndex(indexOf(n));
  g.computeBoundingSphere();
  return g;
}

interface Tile {
  x: number;
  z: number;
  level: number;
  mesh: Mesh | null;
}
interface Isle {
  n: number;
  far: Mesh | null;
  tiles: Tile[];
  ready: boolean;
}
export class Land {
  readonly group = new Group();
  private isles: Isle[] = ISLANDS.map((_, n) => ({ n, far: null, tiles: [], ready: false }));
  /** Stretches or shrinks every distance. */
  view = 1;
  constructor(private material: Material) {}

  /** Fetches an island's heights and sets out its squares. */
  async open(n: number) {
    await loadField(n);
    const isle = this.isles[n];
    if (isle.ready) return;
    isle.ready = true;
    const { x, z, radius } = ISLANDS[n];
    const reach = Math.ceil((radius * REACH) / SIDE) * SIDE;
    isle.far = this.mesh(square(n, x - reach, z - reach, reach * 2, 8), x - reach, z - reach);
    isle.far.castShadow = false;
    for (let j = -reach; j < reach; j += SIDE)
      for (let k = -reach; k < reach; k += SIDE) {
        // Squares that lie wholly in deep water are never seen.
        let top = -99;
        for (let a = 0; a <= SIDE; a += 8) for (let b = 0; b <= SIDE; b += 8) top = Math.max(top, height(x + k + a, z + j + b));
        if (top > -8) isle.tiles.push({ x: x + k, z: z + j, level: -1, mesh: null });
      }
  }
  private mesh(g: BufferGeometry, x: number, z: number) {
    const m = new Mesh(g, this.material);
    m.position.set(x, 0, z);
    m.receiveShadow = m.castShadow = true;
    m.updateMatrixWorld();
    m.matrixAutoUpdate = false;
    this.group.add(m);
    return m;
  }

  /** Brings a few squares up to date. `budget` is how many may be rebuilt now. */
  update(eye: Vector3, budget = 1) {
    for (const isle of this.isles) {
      if (!isle.ready || !isle.far) continue;
      const { x, z, radius } = ISLANDS[isle.n];
      const away = Math.hypot(eye.x - x, eye.z - z) - radius;
      const near = away < 190 * this.view;
      if (!near) {
        // Keep nothing but the plain shape of an island that is far off.
        if (isle.tiles[0]?.mesh && away > 260 * this.view)
          for (const t of isle.tiles) {
            t.mesh?.removeFromParent();
            t.mesh?.geometry.dispose();
            t.mesh = null;
            t.level = -1;
          }
        isle.far.visible = !isle.tiles.some((t) => t.mesh);
        if (!isle.far.visible) for (const t of isle.tiles) if (t.mesh) t.mesh.visible = true;
        continue;
      }
      const wanted = isle.tiles.map((t) => {
        const d = Math.hypot(Math.max(0, Math.abs(eye.x - t.x - SIDE / 2) - SIDE / 2), Math.max(0, Math.abs(eye.z - t.z - SIDE / 2) - SIDE / 2));
        return { t, d, level: STEPS.findIndex(([, far]) => d < far * this.view) };
      });
      const late = wanted.filter((w) => w.level !== w.t.level && !(w.t.level >= 0 && w.level > w.t.level && w.d < STEPS[w.t.level][1] * this.view * 1.2)).sort((a, b) => a.d - b.d);
      for (const { t, level } of late.slice(0, budget)) {
        t.mesh?.removeFromParent();
        t.mesh?.geometry.dispose();
        t.mesh = this.mesh(square(isle.n, t.x, t.z, SIDE, STEPS[level][0]), t.x, t.z);
        t.level = level;
        budget--;
      }
      const whole = isle.tiles.every((t) => t.mesh);
      isle.far.visible = !whole;
      // Until every square is there, the plain shape stands in for all of them.
      for (const t of isle.tiles) if (t.mesh) t.mesh.visible = whole;
    }
  }
  /** Settles everything near a point at once, behind the loading screen. */
  settle(eye: Vector3) {
    for (let i = 0; i < 4; i++) this.update(eye, 400);
  }
  dispose() {
    for (const isle of this.isles) {
      isle.far?.geometry.dispose();
      isle.tiles.forEach((t) => t.mesh?.geometry.dispose());
    }
    this.group.removeFromParent();
  }
}
