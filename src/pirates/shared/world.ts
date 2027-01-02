/** Where everything is. Positions come from the shape of the land, so the server and every client agree without sending them. */
import { groundHeight, type Island, ISLANDS, shoreline } from "@/voyage/islands-data";

export { groundHeight, ISLANDS };
export interface Spot {
  x: number;
  y: number;
  z: number;
}
export const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const slope = (x: number, z: number) => Math.hypot(groundHeight(x + 1.2, z) - groundHeight(x - 1.2, z), groundHeight(x, z + 1.2) - groundHeight(x, z - 1.2)) / 2.4;

const shores = ISLANDS.map(shoreline);
/** Metres inland from the bay's waterline, and metres sideways along it. */
export function from(island: number, inland: number, side: number): Spot {
  const s = shores[island];
  const x = s.x - s.out.x * inland + s.out.z * side;
  const z = s.z - s.out.z * inland - s.out.x * side;
  return { x, z, y: groundHeight(x, z) };
}
/** The nearest fairly level, dry place to a wished-for spot. */
/** The big landmarks drawn by the island builder. They are solid, and nothing else is placed on them. */
export const FEATURES: { x: number; z: number; r: number }[] = [];
const taken: { x: number; z: number; r: number }[] = [];
export function settle(island: number, inland: number, side: number, steep = 0.42, room = 0.6): Spot {
  for (let ring = 0; ring < 34; ring++)
    for (let k = 0; k < (ring ? 10 : 1); k++) {
      const a = (k / 10) * Math.PI * 2 + ring;
      const p = from(island, inland + Math.cos(a) * ring * 1.7, side + Math.sin(a) * ring * 1.7);
      if (p.y > 1.35 && p.y < 30 && slope(p.x, p.z) < steep && taken.every((t) => Math.hypot(t.x - p.x, t.z - p.z) > t.r + room)) return p;
    }
  return from(island, 10, 0);
}
for (const [island, inland, side, r] of [[0, 5, 24, 3], [1, 53, -16, 13], [2, 34, 0, 11], [3, 39, 4, 13], [4, 30, 20, 11], [4, 53, -16, 13], [4, 5, 24, 3]]) {
  const p = from(island, inland, side);
  FEATURES.push({ x: p.x, z: p.z, r });
  taken.push({ x: p.x, z: p.z, r: r + 1.2 });
}
/** Settles a spot and reserves it, so that later things keep their distance. */
function claim(island: number, inland: number, side: number, r: number, steep?: number): Spot {
  const p = settle(island, inland, side, steep, r);
  taken.push({ x: p.x, z: p.z, r });
  return p;
}
export const facing = (island: number) => Math.atan2(shores[island].out.x, shores[island].out.z);

export type EnemyKind = "deckhand" | "raider" | "musketeer" | "brute" | "scribe" | "chief" | "vellum" | "unwriter" | "drowned" | "thorne" | "vane";
export interface EnemyType {
  name: string;
  health: number;
  damage: number;
  speed: number;
  /** Seconds the blow is shown before it lands. */
  windup: number;
  rest: number;
  reach: number;
  xp: number;
  coins: number;
  sight: number;
  scale: number;
  boss?: { title: string; line: string };
}
export const ENEMIES: Record<EnemyKind, EnemyType> = {
  deckhand: { name: "Errata deckhand", health: 34, damage: 8, speed: 3.1, windup: 0.75, rest: 1.5, reach: 2.1, xp: 12, coins: 5, sight: 13, scale: 0.97 },
  raider: { name: "Errata raider", health: 62, damage: 13, speed: 3.9, windup: 0.6, rest: 1.15, reach: 2.2, xp: 22, coins: 9, sight: 16, scale: 1.02 },
  musketeer: { name: "Errata musketeer", health: 46, damage: 15, speed: 2.9, windup: 1.15, rest: 2.2, reach: 19, xp: 26, coins: 12, sight: 22, scale: 1 },
  brute: { name: "Errata brute", health: 135, damage: 26, speed: 2.7, windup: 1.05, rest: 1.8, reach: 2.7, xp: 45, coins: 20, sight: 14, scale: 1.2 },
  scribe: { name: "Hollow scribe", health: 88, damage: 19, speed: 4.3, windup: 0.52, rest: 1, reach: 2.4, xp: 48, coins: 18, sight: 19, scale: 1.05 },
  chief: { name: "Bosun Smudge", health: 260, damage: 22, speed: 3.3, windup: 0.85, rest: 1.3, reach: 2.8, xp: 150, coins: 80, sight: 18, scale: 1.24, boss: { title: "Bosun Smudge", line: "He blots out every name he cannot spell." } },
  vellum: { name: "Captain Vellum", health: 520, damage: 24, speed: 4.2, windup: 0.62, rest: 0.95, reach: 2.7, xp: 360, coins: 220, sight: 24, scale: 1.14, boss: { title: "Captain Vellum", line: "He burned a library to dry his boots." } },
  unwriter: { name: "The Unwriter", health: 900, damage: 30, speed: 3.9, windup: 0.8, rest: 1.05, reach: 3.4, xp: 900, coins: 600, sight: 30, scale: 1.5, boss: { title: "The Unwriter", line: "Before the first word there was silence. It wants the silence back." } },
  drowned: { name: "Drowned hand", health: 92, damage: 20, speed: 3.7, windup: 0.7, rest: 1.1, reach: 2.3, xp: 40, coins: 14, sight: 22, scale: 1.03 },
  thorne: { name: "Captain Thorne", health: 340, damage: 21, speed: 4.5, windup: 0.55, rest: 0.9, reach: 2.6, xp: 260, coins: 120, sight: 30, scale: 1.02, boss: { title: "Captain Cassia Thorne", line: "She knows where everything is on a ship she has never boarded." } },
  vane: { name: "Captain Vane", health: 1050, damage: 29, speed: 4.3, windup: 0.66, rest: 0.95, reach: 3, xp: 1100, coins: 700, sight: 34, scale: 1.2, boss: { title: "The Nameless Captain", line: "He saved his crew from the storm. It cost them only their names." } },
};

export interface Npc {
  id: string;
  name: string;
  role: string;
  island: number;
  at: Spot;
  yaw: number;
  look: number;
  shop?: boolean;
  riddles?: boolean;
  /** Waits ashore until they sign on. */
  recruit?: boolean;
  /** What they say when there is nothing else to say. */
  idle: string;
}
export interface Chest {
  id: string;
  island: number;
  at: Spot;
  yaw: number;
  kind: "lock" | "grand" | "dig" | "vault" | "cache";
}
export interface Thing {
  id: string;
  island: number;
  at: Spot;
  kind: "glyph" | "stone" | "lantern" | "bottle" | "shrine" | "cat" | "plate" | "map";
  /** For letters: their place in the word. */
  n: number;
}
export interface Camp {
  id: string;
  island: number;
  at: Spot;
  roam: number;
  enemies: EnemyKind[];
}
export interface Building {
  island: number;
  at: Spot;
  yaw: number;
  kind: "hut" | "ruin" | "market" | "watch";
  radius: number;
}

export const BUILDINGS: Building[] = ISLANDS.flatMap((_, i): Building[] => {
  const place = (inland: number, side: number, kind: Building["kind"], radius: number, turn = 0): Building => ({ island: i, at: claim(i, inland, side, radius + 0.7, 0.36), yaw: facing(i) + turn, kind, radius });
  const home = i === 4 ? "ruin" : "hut";
  return [place(17, -33, "market", 1.9, 0.15), place(26, -22, home, 3.1, 0.35), place(28, -33, home, 3.1, -0.2), place(20, -42, home, 3.1, 0.7), place(48, 38, "watch", 2.1, 0.4)];
});

const npc = (id: string, name: string, role: string, island: number, inland: number, side: number, look: number, idle: string, more: Partial<Npc> = {}): Npc => {
  const at = claim(island, inland, side, 1.1);
  return { id, name, role, island, at, yaw: facing(island) + 0.3, look, idle, ...more };
};
export const NPCS: Npc[] = [
  npc("mara", "Mara Quill", "Harbour mistress", 0, 13, -17, 0, "The tide keeps better time than any clock in the cove."),
  npc("odo", "Odo", "Trader", 0, 15, -28, 1, "Everything has a price. Most things have two.", { shop: true }),
  npc("sefa", "Grandmother Sefa", "Keeper of riddles", 0, 24, -10, 2, "Sit. I have a question older than you are.", { riddles: true }),
  npc("tomas", "Old Tomas", "Ferryman", 1, 12, -15, 3, "The falls speak every language. I only ever learned to listen."),
  npc("pia", "Pia", "Trader", 1, 14, -26, 4, "Fresh from the last wreck. Almost dry, too.", { shop: true }),
  npc("ilyas", "Ilyas", "Temple scholar", 2, 14, -15, 5, "Forty scripts on one wall, and none of them agree on the weather.", { riddles: true }),
  npc("dara", "Dara", "Trader", 2, 13, -27, 1, "Temple prices. The gods take a cut.", { shop: true }),
  npc("wick", "Wick", "Lamplighter", 3, 13, -14, 3, "If a lamp goes out, count your fingers, then count your friends.", { riddles: true }),
  npc("nell", "Nell", "Trader", 3, 14, -26, 4, "I only sell at night. It is always night.", { shop: true }),
  npc("archivist", "The Archivist", "Last reader", 4, 12, -14, 2, "Say something. Anything. It has been so quiet.", { shop: true, riddles: true }),
];

const chest = (id: string, island: number, inland: number, side: number, kind: Chest["kind"]): Chest => ({ id, island, at: claim(island, inland, side, 1.3), yaw: facing(island) + side * 0.07, kind });
export const CHESTS: Chest[] = ISLANDS.flatMap((_, i) => [
  chest(`grand-${i}`, i, 9, 0, "grand"),
  chest(`lock-${i}-a`, i, 27, 30, "lock"),
  chest(`lock-${i}-b`, i, 52, -34, "lock"),
  chest(`lock-${i}-c`, i, 66, 14, "lock"),
  chest(`dig-${i}`, i, 38, 47, "dig"),
]).concat([chest("vault-2", 2, 62, -8, "vault")]);

const LETTER_SPOTS: [number, number][] = [[18, 14], [31, -24], [24, 40], [44, 24], [40, -46], [58, 34], [60, -20], [74, 4], [72, -38], [50, 4], [84, 22]];
export const THINGS: Thing[] = ISLANDS.flatMap((_, i): Thing[] => [
  ...LETTER_SPOTS.map(([inland, side], n) => ({ id: `glyph-${i}-${n}`, island: i, at: claim(i, inland, side, 1), kind: "glyph" as const, n })),
  { id: `shrine-${i}`, island: i, at: claim(i, 17, 7, 1), kind: "shrine", n: 0 },
  { id: `bottle-${i}`, island: i, at: claim(i, 5, 42, 1, 0.7), kind: "bottle", n: 0 },
]).concat(
  ([[36, 16], [36, -17], [55, 2]] as const).map(([inland, side], n) => ({ id: `stone-2-${n}`, island: 2, at: claim(2, inland, side, 1), kind: "stone" as const, n })),
  ([[26, -8], [30, 22], [48, -24], [58, 18]] as const).map(([inland, side], n) => ({ id: `lantern-3-${n}`, island: 3, at: claim(3, inland, side, 1), kind: "lantern" as const, n })),
  ([[60, -16], [66, 1]] as const).map(([inland, side], n) => ({ id: `plate-2-${n}`, island: 2, at: claim(2, inland, side, 1), kind: "plate" as const, n })),
  [{ id: "cat-1", island: 1, at: claim(1, 78, -30, 1), kind: "cat" as const, n: 0 }],
);

const camp = (id: string, island: number, inland: number, side: number, enemies: EnemyKind[], roam = 9): Camp => ({ id, island, at: settle(island, inland, side), roam, enemies });
export const CAMPS: Camp[] = [
  camp("c0a", 0, 40, 22, ["deckhand", "deckhand"]),
  camp("c0b", 0, 56, -26, ["deckhand", "deckhand", "raider"]),
  camp("c1a", 1, 34, 30, ["deckhand", "raider"]),
  camp("c1b", 1, 58, -30, ["raider", "raider", "deckhand"]),
  camp("c1x", 1, 72, 16, ["chief"], 6),
  camp("c2a", 2, 46, 28, ["raider", "musketeer"]),
  camp("c2b", 2, 54, -36, ["raider", "raider", "brute"]),
  camp("c2c", 2, 76, 6, ["musketeer", "raider"]),
  camp("c3a", 3, 44, 30, ["musketeer", "raider"]),
  camp("c3b", 3, 52, -34, ["brute", "raider"]),
  camp("c3x", 3, 70, 4, ["vellum"], 6),
  camp("c4a", 4, 40, 34, ["scribe", "scribe"]),
  camp("c4b", 4, 54, -38, ["scribe", "brute"]),
  camp("c4c", 4, 62, 26, ["scribe", "musketeer", "scribe"]),
  camp("c4x", 4, 78, 0, ["unwriter"], 7),
];

/** Words hidden in the land. What you have to do for them differs; what they give is theirs for good. */
export type FindKind = "inscription" | "scroll" | "echo" | "chorus" | "rare";
export interface Find {
  id: string;
  island: number;
  n: number;
  kind: FindKind;
  at: Spot;
}
/** Height of a watchtower's floor above the ground it stands on. */
export const TOWER = 5.47;
export const towers = BUILDINGS.filter((b) => b.kind === "watch");
const FIND_SPOTS: [FindKind, number, number][] = [["inscription", 33, 36], ["inscription", 66, -10], ["scroll", 13, 33], ["echo", 52, -29], ["chorus", 42, -5]];
export const FINDS: Find[] = ISLANDS.flatMap((_, i) => [
  ...FIND_SPOTS.map(([kind, inland, side], n) => ({ id: `find-${i}-${n}`, island: i, n, kind, at: claim(i, inland, side, 1.2) })),
  ...towers.filter((t) => t.island === i).slice(0, 1).map((t) => ({ id: `find-${i}-5`, island: i, n: 5, kind: "rare" as const, at: { ...t.at, y: t.at.y + TOWER } })),
]);
/** A chest that nobody sees until the island's rare word is theirs. */
CHESTS.push(...ISLANDS.map((_, i) => chest(`cache-${i}`, i, 78, -14, "cache")));

/** Those who can sign on with The Black Horizon, where they are first met. */
NPCS.push(
  npc("juno", "Juno Marsh", "Bosun without a ship", 0, 21, 3, 6, "Rope remembers. People don’t. I trust rope.", { recruit: true }),
  npc("teo", "Teo Finch", "Ship’s carpenter", 0, 9, -24, 7, "She creaks in B flat. That is a good sign.", { recruit: true }),
  npc("bastian", "Bastian Kole", "Gunner", 1, 20, -6, 8, "Loud is a kind of honest.", { recruit: true }),
  npc("salim", "Salim Noor", "Navigator", 2, 22, -6, 9, "The stars do not move. We do. People find that upsetting.", { recruit: true }),
  npc("amara", "Doctor Amara Osei", "Surgeon", 3, 38, 22, 10, "You are bleeding. You are always bleeding.", { recruit: true }),
);
/** A scrap of the oldest chart on every island but the first; that one was in the sea chest. */
THINGS.push(...[1, 2, 3, 4].map((i) => ({ id: `map-${i}`, island: i, at: claim(i, [0, 48, 70, 64, 68][i], [0, 12, -22, -20, -14][i], 1.2), kind: "map" as const, n: i })));

/** The end of each island's jetty, the shore it starts from, and where ships lie. */
export const DOCKS = ISLANDS.map((_, i) => {
  const s = shores[i];
  const yaw = Math.atan2(s.out.x, s.out.z);
  const root = from(i, 5, -13);
  const end = from(i, -15, -13);
  const berth = from(i, -40, -13);
  return { island: i, root, end, berth, yaw, length: flat(root, end) };
});
export const JETTY_HEIGHT = 1.55;
/** Floor height where people walk: the land, or a jetty over the water. */
export function floor(x: number, z: number, land = groundHeight(x, z)): number {
  let h = land;
  for (const d of DOCKS) {
    const dx = x - d.root.x;
    const dz = z - d.root.z;
    const along = dx * Math.sin(d.yaw) + dz * Math.cos(d.yaw);
    const across = dx * Math.cos(d.yaw) - dz * Math.sin(d.yaw);
    if (along > -1 && along < d.length + 1 && Math.abs(across) < 1.35) h = Math.max(h, JETTY_HEIGHT);
  }
  return h;
}
/** Beyond this depth the current is too strong to swim. */
export const SWIM_DEPTH = -9.5;
export const spawnPoint = (island: number): Spot => settle(island, 10, -10);
export function nearestIsland(p: { x: number; z: number }): number {
  let best = 0;
  ISLANDS.forEach((i, n) => {
    if (Math.hypot(i.x - p.x, i.z - p.z) - i.radius < Math.hypot(ISLANDS[best].x - p.x, ISLANDS[best].z - p.z) - ISLANDS[best].radius) best = n;
  });
  return best;
}
export const onIsland = (p: { x: number; z: number }, n: number) => Math.hypot(ISLANDS[n].x - p.x, ISLANDS[n].z - p.z) < ISLANDS[n].radius * 1.5;
export const landmass = (i: Island) => i.radius;

const SOLID: { x: number; z: number; r: number; low?: boolean }[] = [...FEATURES, ...CAMPS.map((c) => ({ x: c.at.x, z: c.at.z, r: 0.62, low: true })), ...CAMPS.map((c) => ({ x: c.at.x + 1.9, z: c.at.z - 1.3, r: 0.5, low: true })), ...FINDS.filter((f) => f.kind === "inscription" || f.kind === "scroll").map((f) => ({ x: f.at.x, z: f.at.z, r: 0.55, low: true })), ...BUILDINGS.map((b) => ({ x: b.at.x, z: b.at.z, r: b.radius }))];
/** The floor of a watchtower, for somebody who is already up there. */
export function perch(x: number, z: number, y: number): number | null {
  for (const t of towers) if (Math.abs(x - t.at.x) < 1.9 && Math.abs(z - t.at.z) < 1.9 && Math.hypot(x - t.at.x, z - t.at.z) < 1.75 && y > t.at.y + TOWER - 0.7) return t.at.y + TOWER;
  return null;
}
/** Push a walker out of buildings and rocks of known size; with `tall`, only out of what stands higher than a head. */
export function collide(p: { x: number; z: number }, radius: number, tall = false) {
  for (const b of SOLID) {
    if (tall && b.low) continue;
    const dx = p.x - b.x;
    const dz = p.z - b.z;
    const min = b.r + radius;
    const d2 = dx * dx + dz * dz;
    if (d2 >= min * min || d2 < 1e-6) continue;
    const d = Math.sqrt(d2);
    p.x = b.x + (dx / d) * min;
    p.z = b.z + (dz / d) * min;
  }
}

/** Places the island builder must keep clear of trees and rocks. */
export const keepClear = (x: number, z: number) => taken.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < (t.r + 1.5) ** 2) || DOCKS.some((d) => flat(d.root, { x, z }) < 7 || flat(d.end, { x, z }) < 9);

/** Raiders that hunt between the islands, and wreckage worth picking up. Each has a home stretch of water. */
export const SEA_LANES = [
  { id: "s1", x: 250, z: -480, tier: 0 },
  { id: "s2", x: 250, z: -830, tier: 1 },
  { id: "s3", x: -190, z: -900, tier: 2 },
  { id: "s4", x: -470, z: -460, tier: 3 },
];
export const FLOTSAM = Array.from({ length: 18 }, (_, n) => {
  const a = n * 2.399;
  const r = 90 + ((n * 137) % 420);
  return { id: `f${n}`, x: 20 + Math.cos(a) * r, z: -560 + Math.sin(a) * r * 1.15 };
}).filter((f) => groundHeight(f.x, f.z) < -8);

/** A day passes in sixteen minutes. 0 is dawn. */
export const DAY_SECONDS = 960;
export const timeOfDay = (now: number) => ((now / 1000) % DAY_SECONDS) / DAY_SECONDS;
