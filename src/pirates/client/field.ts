/** Ready-made land heights, one number for every square metre of an island. */
import { file } from "./files";
import { groundHeight, ISLANDS } from "@/voyage/islands-data";

/** How far from its centre an island is mapped, as a share of its radius. */
export const REACH = 1.62;
export const SEA_CELLS = 1024;
export const cellsOf = (radius: number) => Math.ceil(radius * REACH) * 2 + 1;

/** Opens a gzipped file with the browser's own tools. */
export async function unpack(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return new Response(r.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
interface Field {
  x: number;
  z: number;
  cells: number;
  h: Float32Array;
}
const fields: (Field | undefined)[] = [];
const loading = new Map<number, Promise<void>>();
export function unpackField(n: number, packed: Int16Array) {
  const cells = cellsOf(ISLANDS[n].radius);
  const h = new Float32Array(cells * cells);
  let last = 0;
  for (let i = 0; i < h.length; i++) h[i] = (last += packed[i]) / 100;
  fields[n] = { x: ISLANDS[n].x - (cells - 1) / 2, z: ISLANDS[n].z - (cells - 1) / 2, cells, h };
}
export function loadField(n: number): Promise<void> {
  let p = loading.get(n);
  if (!p) {
    p = unpack(file(`land-${n}.bin`))
      .then((b) => unpackField(n, new Int16Array(b)))
      .catch(() => void loading.delete(n));
    loading.set(n, p);
  }
  return p;
}
export async function loadSea(): Promise<{ depth: Float32Array; size: number } | undefined> {
  try {
    const packed = new Int8Array(await unpack(file("sea.bin")));
    const depth = new Float32Array(packed.length);
    let last = 0;
    for (let i = 0; i < depth.length; i++) {
      last = (last + packed[i]) & 255;
      depth[i] = last / 12 - 4;
    }
    return { depth, size: SEA_CELLS };
  } catch {
    return undefined;
  }
}

/** Height of the land. Reads the map where there is one, and falls back on working it out. */
export function height(x: number, z: number): number {
  for (const f of fields) {
    if (!f) continue;
    const u = x - f.x;
    const v = z - f.z;
    if (u < 0 || v < 0 || u >= f.cells - 1 || v >= f.cells - 1) continue;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = u - i;
    const b = v - j;
    const k = j * f.cells + i;
    const top = f.h[k] + (f.h[k + 1] - f.h[k]) * a;
    return top + (f.h[k + f.cells] + (f.h[k + f.cells + 1] - f.h[k + f.cells]) * a - top) * b;
  }
  return groundHeight(x, z);
}
