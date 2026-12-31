import type { Difficulty } from "@/lib/types";
import { fbm, ridged, smooth } from "./noise";
import type { WeatherName } from "./sky";

export interface Island {
  id: string;
  name: string;
  /** Shown as the island comes into view. */
  line: string;
  x: number;
  z: number;
  radius: number;
  peak: number;
  seed: number;
  feature: "cove" | "falls" | "temple" | "cavern" | "lexicon";
  weather: WeatherName;
  difficulty: Difficulty;
  /** What waits between the last island and this one. */
  threat: "none" | "battle" | "duel";
  treasure: string;
}

export const ISLANDS: Island[] = [
  { id: "saffron-cove", name: "Saffron Cove", line: "Traders once paid in spice here, and in words.", x: 40, z: -330, radius: 105, peak: 30, seed: 3, feature: "cove", weather: "golden", difficulty: "easy", threat: "none", treasure: "The First Page" },
  { id: "whispering-falls", name: "Whispering Falls", line: "The water repeats every language it has heard.", x: 420, z: -610, radius: 125, peak: 58, seed: 11, feature: "falls", weather: "mist", difficulty: "easy", threat: "none", treasure: "The Silver Quill" },
  { id: "temple-of-tongues", name: "Temple of Tongues", line: "Forty scripts are cut into its stones.", x: 60, z: -1010, radius: 130, peak: 42, seed: 23, feature: "temple", weather: "clear", difficulty: "medium", threat: "battle", treasure: "The Stone Alphabet" },
  { id: "lantern-cavern", name: "Lantern Cavern", line: "Someone keeps the lamps burning. Nobody says who.", x: -430, z: -720, radius: 120, peak: 52, seed: 37, feature: "cavern", weather: "moonlit", difficulty: "medium", threat: "duel", treasure: "The Night Cipher" },
  { id: "isle-of-the-lexicon", name: "Isle of the Lexicon", line: "Every lost word is said to end up here.", x: -400, z: -210, radius: 135, peak: 66, seed: 53, feature: "lexicon", weather: "storm", difficulty: "hard", threat: "battle", treasure: "The Lost Lexicon" },
];

/** Where the voyage begins. */
export const START = { x: 0, z: 60 };

/** Direction from an island's centre to the bay where ships anchor and the chest is buried. It faces the way you come from. */
export function bay(island: Island): { x: number; z: number } {
  const from = ISLANDS[ISLANDS.indexOf(island) - 1] ?? START;
  const angle = Math.atan2(from.x - island.x, from.z - island.z) + (island.seed % 2 ? 0.4 : -0.4);
  return { x: Math.sin(angle), z: Math.cos(angle) };
}

const SEABED = -17;

function islandHeight(i: Island, x: number, z: number): number {
  const lx = x - i.x;
  const lz = z - i.z;
  const d = Math.hypot(lx, lz) / i.radius;
  if (d > 1.7) return SEABED;
  const warp = (fbm(lx * 0.013 + i.seed, lz * 0.013 - i.seed, 4) - 0.5) * 0.85;
  const b = bay(i);
  // A shallow bite out of the coast, facing the anchorage.
  const toward = (lx * b.x + lz * b.z) / i.radius;
  const side = Math.abs(lx * b.z - lz * b.x) / i.radius;
  const bite = smooth(0.45, 0.95, toward) * smooth(0.55, 0.05, side) * 0.2;
  const e = 1 - d + warp * smooth(0.15, 0.7, d) - bite;
  if (e < 0) return Math.max(SEABED, e * 42);
  const beach = Math.min(e, 0.13) * 21;
  const inland = Math.max(0, e - 0.13);
  const crags = ridged(lx * 0.016 + i.seed * 3.1, lz * 0.016 + i.seed, 3);
  const hills = fbm(lx * 0.03 - i.seed, lz * 0.03, 4);
  // Land behind the bay stays low, so that the beach opens on to it.
  const low = 1 - smooth(-0.05, 0.75, toward) * smooth(0.7, 0.1, side) * 0.8;
  return beach + (inland * 9 + inland ** 1.35 * i.peak * 1.55 * (0.22 + crags * 1.05)) * low + (hills - 0.5) * 5 * smooth(0, 0.2, inland);
}

export function groundHeight(x: number, z: number): number {
  let h = SEABED;
  for (const i of ISLANDS) h = Math.max(h, islandHeight(i, x, z));
  return h;
}

/** Open water beside an island, on the side that faces the next one, so that every leg starts with a clear run. */
export function departure(island: Island, next: Island): { x: number; z: number; heading: number } {
  const heading = Math.atan2(next.x - island.x, next.z - island.z);
  let away = island.radius;
  while (away < island.radius * 2.4 && groundHeight(island.x + Math.sin(heading) * away, island.z + Math.cos(heading) * away) > -14) away += 4;
  away += 22;
  return { x: island.x + Math.sin(heading) * away, z: island.z + Math.cos(heading) * away, heading };
}

/** The waterline in the bay, found by walking in from the sea. */
export function shoreline(island: Island): { x: number; z: number; out: { x: number; z: number } } {
  const out = bay(island);
  for (let r = island.radius * 1.5; r > 10; r -= 0.5) {
    const x = island.x + out.x * r;
    const z = island.z + out.z * r;
    if (islandHeight(island, x, z) > 0) return { x, z, out };
  }
  return { x: island.x, z: island.z, out };
}
