/**
 * Every blow in the game. The moment of impact is where the blade moves fastest in its clip, and both the server, which
 * decides, and the player's own screen, which answers at once, test hits with the same function.
 */
import type { ClipName } from "../client/clips";
import type { EnemyKind } from "./world";

export interface Blow {
  clip: ClipName;
  /** When the blade arrives, in the clip's own seconds, and how long the whole clip is. */
  impact: number;
  length: number;
  /** Metres from the middle of one body to the middle of the other. */
  reach: number;
  /** What the blade sweeps, in radians from straight ahead; positive is to the left. */
  arc: [from: number, to: number];
  /** Share of the weapon's damage, and metres the other is pushed. */
  power: number;
  push: number;
  /** Breaks a guard, and makes the other stagger. */
  heavy?: boolean;
}
const A = (from: number, to: number): [number, number] => [(from * Math.PI) / 180, (to * Math.PI) / 180];

export type Strike = "right" | "left" | "thrust" | "chop" | "heavy" | "sweep";
export interface Attack extends Blow {
  /** Seconds from the button to the impact, and until the next attack may begin. */
  wind: number;
  next: number;
  stamina: number;
  /** Metres of step into the blow. */
  step: number;
}
export const ATTACKS: Record<Strike, Attack> = {
  right: { clip: "cutRight", impact: 0.38, length: 1, reach: 2.35, arc: A(-70, 48), power: 1, push: 0.35, wind: 0.2, next: 0.4, stamina: 9, step: 0.7 },
  left: { clip: "cutLeft", impact: 0.24, length: 1.37, reach: 2.35, arc: A(-52, 66), power: 1, push: 0.35, wind: 0.17, next: 0.4, stamina: 9, step: 0.7 },
  thrust: { clip: "thrust", impact: 0.36, length: 1.6, reach: 2.9, arc: A(-20, 20), power: 1.15, push: 0.5, wind: 0.22, next: 0.5, stamina: 11, step: 1.15 },
  chop: { clip: "chop", impact: 0.56, length: 1.07, reach: 2.45, arc: A(-34, 30), power: 1.55, push: 0.9, wind: 0.28, next: 0.56, stamina: 12, step: 0.8 },
  heavy: { clip: "heavy", impact: 0.79, length: 1.63, reach: 2.6, arc: A(-36, 36), power: 2.4, push: 2, heavy: true, wind: 0.5, next: 0.95, stamina: 24, step: 1 },
  sweep: { clip: "sweep", impact: 0.39, length: 1.1, reach: 2.6, arc: A(-85, 80), power: 1.7, push: 1.6, heavy: true, wind: 0.44, next: 0.9, stamina: 26, step: 0.5 },
};
/** Which cut follows from the way the player leans, and from the blow before. */
export function choose(heavy: boolean, forward: number, side: number, chain: number): Strike {
  if (heavy) return Math.abs(side) > 0.5 && forward < 0.5 ? "sweep" : "heavy";
  if (chain % 3 === 2) return "chop";
  if (side > 0.5) return "right";
  if (side < -0.5) return "left";
  if (forward > 0.5 && chain % 3 === 1) return "thrust";
  return chain % 2 ? "left" : "right";
}

export type FoeBlow = "cut" | "backhand" | "stab" | "hack" | "crush" | "wide" | "whirl" | "leap" | "kick" | "pommel" | "flurry" | "slam" | "shot" | "curse";
export interface FoeAttack extends Blow {
  /** Seconds it is shown coming, and seconds the attacker is open afterwards. */
  wind: number;
  rest: number;
  /** Metres covered before it lands. */
  dash?: number;
  /** Hits all round. */
  round?: number;
  /** Blocking does not help. */
  breaks?: boolean;
  /** Metres at which it is worth trying. */
  from: number;
  to: number;
}
export const FOE_ATTACKS: Record<FoeBlow, FoeAttack> = {
  cut: { clip: "cutRight", impact: 0.38, length: 1, reach: 2.2, arc: A(-60, 50), power: 1, push: 0.4, wind: 0.62, rest: 0.75, from: 0, to: 2.3 },
  backhand: { clip: "cutLeft", impact: 0.24, length: 1.37, reach: 2.2, arc: A(-50, 60), power: 0.9, push: 0.4, wind: 0.42, rest: 0.7, from: 0, to: 2.3 },
  stab: { clip: "thrust", impact: 0.36, length: 1.6, reach: 2.5, arc: A(-20, 20), power: 1.15, push: 0.6, wind: 0.55, rest: 0.95, dash: 2.2, from: 2, to: 4.4 },
  hack: { clip: "chop", impact: 0.56, length: 1.07, reach: 2.3, arc: A(-32, 30), power: 1.25, push: 0.7, wind: 0.8, rest: 1, from: 0, to: 2.4 },
  crush: { clip: "heavy", impact: 0.79, length: 1.63, reach: 2.7, arc: A(-34, 34), power: 1.5, push: 2.4, heavy: true, wind: 1.05, rest: 1.35, dash: 0.8, from: 0, to: 3.2 },
  wide: { clip: "bigSwing", impact: 0.45, length: 1.33, reach: 2.9, arc: A(-85, 80), power: 1.1, push: 1.8, heavy: true, wind: 0.9, rest: 1.2, from: 0, to: 2.9 },
  whirl: { clip: "spin", impact: 0.7, length: 2.4, reach: 2.8, arc: A(-180, 180), power: 1.2, push: 1.6, heavy: true, wind: 0.85, rest: 1.5, round: 2.8, from: 0, to: 3 },
  leap: { clip: "leap", impact: 0.71, length: 1.33, reach: 2.4, arc: A(-45, 45), power: 1.5, push: 2, heavy: true, wind: 0.85, rest: 1.3, dash: 5, from: 4, to: 8.5 },
  kick: { clip: "kick", impact: 0.37, length: 0.93, reach: 1.9, arc: A(-35, 35), power: 0.45, push: 2.6, breaks: true, wind: 0.42, rest: 0.8, from: 0, to: 1.9 },
  pommel: { clip: "bash", impact: 0.4, length: 1.07, reach: 1.8, arc: A(-45, 45), power: 0.5, push: 1.6, breaks: true, wind: 0.4, rest: 0.7, from: 0, to: 1.8 },
  flurry: { clip: "combo", impact: 0.52, length: 1.6, reach: 2.4, arc: A(-55, 60), power: 1.1, push: 0.6, wind: 0.6, rest: 1, dash: 0.8, from: 0, to: 2.9 },
  slam: { clip: "slam", impact: 0.92, length: 2.83, reach: 0, arc: A(-180, 180), power: 1.3, push: 3, heavy: true, wind: 1.35, rest: 1.7, round: 6.5, from: 0, to: 6 },
  shot: { clip: "shoot", impact: 0.22, length: 1.07, reach: 21, arc: A(-8, 8), power: 1, push: 0.5, wind: 1.15, rest: 2.3, from: 5, to: 19 },
  curse: { clip: "cast", impact: 1.47, length: 2.53, reach: 17, arc: A(-10, 10), power: 0.8, push: 1, wind: 1.1, rest: 1.2, from: 5, to: 16 },
};

/** How each kind of enemy likes to fight. */
export interface Style {
  blows: FoeBlow[];
  /** Blows that may follow at once when the first was thrown. */
  chain: Partial<Record<FoeBlow, FoeBlow[]>>;
  /** Chance to stop a cut, and to step out of its way. */
  block: number;
  dodge: number;
  /** Metres it keeps while waiting for its moment. */
  ring: number;
  /** Seconds of waiting between moments. */
  patience: [number, number];
  /** Blows that it shrugs off before one of them staggers it. */
  poise: number;
  /** More blows once it is hurt. */
  rage?: FoeBlow[];
  /** Backs away when nearly beaten. */
  timid?: boolean;
  /** Pretends to attack now and then. */
  feint?: number;
}
export const STYLES: Record<EnemyKind, Style> = {
  deckhand: { blows: ["hack", "cut"], chain: {}, block: 0.1, dodge: 0.05, ring: 4.2, patience: [1.2, 2.8], poise: 1, timid: true },
  raider: { blows: ["cut", "cut", "hack", "kick"], chain: { cut: ["backhand"], backhand: ["hack"] }, block: 0.38, dodge: 0.14, ring: 3.9, patience: [0.7, 2], poise: 1 },
  musketeer: { blows: ["shot", "pommel", "kick"], chain: {}, block: 0.12, dodge: 0.2, ring: 11, patience: [0.5, 1.4], poise: 1 },
  brute: { blows: ["crush", "wide", "kick"], chain: { kick: ["crush"] }, block: 0, dodge: 0, ring: 3.4, patience: [0.8, 1.8], poise: 4 },
  scribe: { blows: ["stab", "cut", "backhand"], chain: { cut: ["backhand"], stab: ["backhand"] }, block: 0.2, dodge: 0.42, ring: 4.6, patience: [0.4, 1.4], poise: 1, feint: 0.22 },
  chief: { blows: ["crush", "cut", "wide", "kick"], chain: { cut: ["backhand", "wide"], kick: ["crush"] }, block: 0.25, dodge: 0.05, ring: 3.8, patience: [0.5, 1.4], poise: 5, rage: ["leap", "flurry"] },
  vellum: { blows: ["cut", "stab", "flurry", "kick"], chain: { cut: ["backhand", "stab"], stab: ["backhand"], flurry: ["kick"] }, block: 0.5, dodge: 0.24, ring: 3.6, patience: [0.35, 1.2], poise: 4, rage: ["whirl", "leap"], feint: 0.18 },
  drowned: { blows: ["cut", "hack", "backhand", "stab"], chain: { cut: ["backhand"], hack: ["cut"] }, block: 0.18, dodge: 0.08, ring: 3.8, patience: [0.5, 1.6], poise: 2 },
  thorne: { blows: ["cut", "stab", "backhand", "kick", "flurry"], chain: { cut: ["backhand", "stab"], backhand: ["cut"], stab: ["kick"] }, block: 0.52, dodge: 0.34, ring: 3.5, patience: [0.3, 1.1], poise: 4, rage: ["whirl", "flurry"], feint: 0.28 },
  vane: { blows: ["cut", "wide", "stab", "crush", "curse"], chain: { cut: ["wide", "backhand"], stab: ["backhand"], wide: ["crush"] }, block: 0.34, dodge: 0.2, ring: 3.9, patience: [0.3, 1], poise: 7, rage: ["slam", "whirl", "leap"], feint: 0.16 },
  unwriter: { blows: ["cut", "wide", "crush", "curse"], chain: { cut: ["wide"], crush: ["whirl"] }, block: 0.15, dodge: 0.1, ring: 4.2, patience: [0.3, 1.1], poise: 7, rage: ["slam", "leap", "whirl"], feint: 0.1 },
};

/** Whether a sweep of the blade meets a body. */
export function connects(from: { x: number; z: number }, yaw: number, blow: Pick<Blow, "reach" | "arc">, to: { x: number; z: number }, girth = 0.36, spare = 0): boolean {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d > blow.reach + girth - 0.36 + spare) return false;
  if (d < 0.5) return true;
  const a = Math.atan2(Math.sin(Math.atan2(dx, dz) - yaw), Math.cos(Math.atan2(dx, dz) - yaw));
  // A body is as wide as it looks from here.
  const wide = Math.asin(Math.min(1, girth / d));
  return a > blow.arc[0] - wide && a < blow.arc[1] + wide;
}
