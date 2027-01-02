/** The Black Horizon: her deck as a place to walk, her improvements, and the wind. The server and every browser agree on all of it. */
import { type ShipClass, shipClass, SHIPS } from "./items";
import type { Save } from "./protocol";
import { DOCKS, flat, floor as shore } from "./world";

type Point = { x: number; z: number };

// ------------------------------------------------------------------ Decks

/** A ship lying still, so that people can walk on her. Her shape is that of the hull in `voyage/ship.ts`. */
export interface Deck {
  id: string;
  x: number;
  z: number;
  yaw: number;
  scale: number;
  /** "moored" lies at a jetty, "anchor" rides at sea, "prize" is an enemy ship held with grapples. */
  kind: "moored" | "anchor" | "prize";
  /** The enemy ship that was boarded. */
  prize?: string;
  /** Nobody is left to fight on her. */
  clear?: boolean;
}
export const SCALE = 1.25;
const LENGTH = 27;
const DRAUGHT = 0.15;
const DECK = 2.35;
const QUARTER = DECK + 1.55;
const FORE = DECK + 0.95;
const beam = (v: number) => {
  const t = v / LENGTH + 0.5;
  return 3.35 * Math.min(1, 0.7 + t * 1.25) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.55) / 0.45) ** 2.3));
};
/** Where the plank comes aboard, between two guns. */
export const GANGWAY = -0.81;
const RAIL = 3.98;
/** From the world to a place on the ship: `u` to port, `v` towards the bow, in metres of a ship of ordinary size. */
export function aboard(d: Deck, p: Point): { u: number; v: number } {
  const dx = (p.x - d.x) / d.scale;
  const dz = (p.z - d.z) / d.scale;
  const [s, c] = [Math.sin(d.yaw), Math.cos(d.yaw)];
  return { u: dx * c - dz * s, v: dx * s + dz * c };
}
export function ashore(d: Deck, u: number, v: number): Point {
  const [s, c] = [Math.sin(d.yaw), Math.cos(d.yaw)];
  return { x: d.x + (u * c + v * s) * d.scale, z: d.z + (v * c - u * s) * d.scale };
}
const inside = (u: number, v: number) => v > -13.1 && v < 12 && Math.abs(u) < beam(v) * 0.94;
const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));
/** How high the planks are under a place on the ship, or null where there are none. */
export function deckHeight(d: Deck, p: Point): number | null {
  const { u, v } = aboard(d, p);
  let h: number | null = null;
  if (d.kind === "moored") {
    // The gangway climbs from the jetty to the rail, and steps lead down inside.
    const across = Math.abs(v - GANGWAY) * d.scale;
    const hull = beam(GANGWAY);
    const out = (u - hull) * d.scale;
    if (across < 0.95 && out >= -0.3 && out < 8.4) return lerp(RAIL * d.scale - DRAUGHT, 1.55, (out - 0.5) / 6.4);
    if (across < 0.95 && u > hull - 1.75 && u <= hull) h = lerp(DECK, RAIL, (u - (hull - 1.75)) / 1.35);
  }
  if (h === null) {
    if (!inside(u, v)) return null;
    if (v < -6.75) h = QUARTER;
    else if (v < -4.9 && Math.abs(u) > 1.6 && Math.abs(u) < 2.85) h = lerp(QUARTER, DECK, (v + 6.75) / 1.75);
    else if (v > 7.83) h = FORE;
    else if (v > 6.7 && Math.abs(u) > 0.7 && Math.abs(u) < 1.9) h = lerp(DECK, FORE, (v - 6.7) / 1.1);
    else h = DECK;
  }
  return h * d.scale - DRAUGHT;
}

/** Things fixed to the deck that nobody walks through: u, v, radius. */
export const FITTINGS: [number, number, number][] = [
  [0, -0.81, 0.34], [0, 7.02, 0.34], [0, -8.9, 0.3], [0, 1.6, 1.15], [0, -7.35, 0.4],
];
export type StationId = "hz-wheel" | "hz-log" | "hz-chart" | "hz-bench" | "hz-rack" | "hz-bell" | "hz-lamp" | "hz-chest";
/** What there is to do on The Black Horizon. */
export const STATIONS: { id: StationId; u: number; v: number; r: number; verb: string; name: string }[] = [
  { id: "hz-wheel", u: 0, v: -7.95, r: 0, verb: "Take", name: "the wheel" },
  { id: "hz-log", u: 1.75, v: -10.4, r: 0.35, verb: "Read", name: "the captain’s log" },
  { id: "hz-lamp", u: -1.75, v: -10.5, r: 0.25, verb: "Lift", name: "the black lantern" },
  { id: "hz-chart", u: 0, v: -5.55, r: 0.75, verb: "Study", name: "the chart table" },
  { id: "hz-chest", u: -1.35, v: -3.3, r: 0.5, verb: "Open", name: "the sea chest" },
  { id: "hz-bench", u: -1.15, v: 4.6, r: 0.6, verb: "Work at", name: "the carpenter’s bench" },
  { id: "hz-rack", u: 1.2, v: 4.7, r: 0.45, verb: "Look over", name: "the arms rack" },
  { id: "hz-bell", u: 0.75, v: 6.15, r: 0.2, verb: "Ring", name: "the ship’s bell" },
];
export const stationAt = (d: Deck, id: StationId) => {
  const s = STATIONS.find((x) => x.id === id)!;
  return ashore(d, s.u, s.v);
};
/** Keeps a walker on the planks, and out of masts and tables. Returns false when the deck does not reach that far. */
export function keepAboard(d: Deck, p: Point, radius = 0.34): boolean {
  const { u, v } = aboard(d, p);
  const hull = beam(GANGWAY);
  const plank = d.kind === "moored" && Math.abs(v - GANGWAY) * d.scale < 0.95 && u > hull - 1.9;
  if (plank) {
    if ((u - hull) * d.scale > 8.4) return false;
    // A rope on either side of the gangway.
    const c = Math.max(GANGWAY - 0.5, Math.min(GANGWAY + 0.5, v));
    Object.assign(p, ashore(d, u, c));
    return true;
  }
  if (v < -13.6 || v > 12.6 || Math.abs(u) > beam(v) + 0.4) return false;
  let [a, b] = [u, v];
  const along = (list: [number, number, number][]) => {
    for (const [x, y, r] of list) {
      const min = r + radius / d.scale;
      const l = Math.hypot(a - x, b - y);
      if (l < min && l > 1e-4) [a, b] = [x + ((a - x) / l) * min, y + ((b - y) / l) * min];
    }
  };
  along(FITTINGS);
  if (d.kind !== "prize") along(STATIONS.filter((s) => s.r).map((s): [number, number, number] => [s.u, s.v, s.r]));
  b = Math.max(-12.6, Math.min(11, b));
  // Guns stand along both sides of the main deck.
  const guns = b > -5.6 && b < 6.7 ? 1.25 : 0.35;
  const most = Math.max(0.3, beam(b) * 0.94 - guns);
  const gate = d.kind === "moored" && Math.abs(b - GANGWAY) * d.scale < 0.75 && a > 0;
  if (!gate) a = Math.max(-most, Math.min(most, a));
  // The wall under the quarterdeck has a stair at each end.
  if (Math.abs(a) < 1.55 && b > -7.1 && b < -6.2) b = v < -6.75 ? -7.1 : -6.2;
  Object.assign(p, ashore(d, a, b));
  return true;
}
export const deckUnder = (decks: Deck[], p: Point): Deck | null => decks.find((d) => flat(d, p) < 24 && deckHeight(d, p) !== null) ?? null;

/** She lies across the end of every jetty, port side to. */
export const MOORINGS: Deck[] = DOCKS.map((d) => {
  const yaw = d.yaw + Math.PI / 2;
  const out = beam(GANGWAY) * SCALE + 4.6;
  const along = -GANGWAY * SCALE;
  return { id: `moor-${d.island}`, x: d.end.x + Math.sin(d.yaw) * out + Math.sin(yaw) * along, z: d.end.z + Math.cos(d.yaw) * out + Math.cos(yaw) * along, yaw, scale: SCALE, kind: "moored" };
});
/** The land, a jetty or a deck, whichever is there. */
export function footing(x: number, z: number, decks: Deck[], land?: number): number {
  for (const d of decks) {
    if (Math.abs(d.x - x) > 24 || Math.abs(d.z - z) > 24) continue;
    const h = deckHeight(d, { x, z });
    if (h !== null) return h;
  }
  return shore(x, z, land);
}

// ------------------------------------------------------------------ Her improvements

export type Part = "hull" | "sails" | "guns";
export const PARTS: Record<Part, { name: string; text: string; levels: [name: string, price: number][] }> = {
  hull: { name: "Hull", text: "Takes more before she founders", levels: [["Copper sheathing", 180], ["Double oak ribs", 480], ["Ironbound", 1100]] },
  sails: { name: "Sails", text: "Faster, and closer to the wind", levels: [["New canvas", 160], ["Studding sails", 440], ["Moon-silk", 1000]] },
  guns: { name: "Guns", text: "Heavier shot from every broadside", levels: [["Bored true", 200], ["Long nines", 520], ["The Loud Alphabet", 1200]] },
};
/** The ship as this captain has made her. */
export function shipOf(save: Pick<Save, "ship" | "horizon">): ShipClass {
  const base = shipClass(save.ship);
  if (base.id !== "horizon") return base;
  const h = save.horizon;
  return { ...base, hull: base.hull + h.hull * 60, speed: base.speed + h.sails * 0.8, guns: base.guns + h.guns * 5 };
}
/** A captain who already owns a better ship loses nothing by changing. */
export const fittedLike = (ship: string): Save["horizon"] => {
  const n = Math.max(0, SHIPS.filter((s) => s.id !== "horizon").findIndex((s) => s.id === ship));
  return { hull: n, sails: n, guns: n };
};

// ------------------------------------------------------------------ Wind

/** Which way the wind blows towards, in radians, and how hard, 0.55 to 1.25. It wanders over some minutes. */
export function wind(now: number): { to: number; force: number } {
  const t = now / 1000;
  return { to: 0.9 + Math.sin(t / 173) * 1.5 + Math.sin(t / 61 + 2) * 0.55 + Math.sin(t / 419) * 1.9, force: 0.9 + Math.sin(t / 97 + 1) * 0.23 + Math.sin(t / 37) * 0.12 };
}
/** What the wind makes of a course: best a little off the stern, poor close to the wind, and next to nothing into it. */
export function drive(heading: number, w: { to: number; force: number }, trim = 0): number {
  const off = Math.abs(Math.atan2(Math.sin(heading - w.to), Math.cos(heading - w.to)));
  const points: [number, number][] = [[0, 0.94], [0.7, 1.08], [1.45, 1], [2.1, 0.72], [2.6, 0.45], [Math.PI, 0.3]];
  let k = 0.3;
  for (let i = 1; i < points.length; i++) {
    const [[a, x], [b, y]] = [points[i - 1], points[i]];
    if (off <= b) {
      k = x + ((y - x) * (off - a)) / (b - a);
      break;
    }
  }
  return Math.min(1.1, Math.max(k, 0.3 + trim * 0.06) * (0.86 + (w.force - 0.9) * 0.3 + 0.14));
}
