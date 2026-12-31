import type { EnemyKind } from "./world";
import type { Tongue } from "./vocabulary";

export type Grade = "easy" | "medium" | "hard" | "expert";
export const GRADES: Record<Grade, { label: string; text: string; factor: number }> = {
  easy: { label: "Easy", text: "Choose from three", factor: 1 },
  medium: { label: "Medium", text: "Choose from four, reading the other language", factor: 1.3 },
  hard: { label: "Hard", text: "Write the word yourself", factor: 1.7 },
  expert: { label: "Expert", text: "Write it against the clock", factor: 2.2 },
};
export type Stance = "idle" | "walk" | "run" | "jump" | "swim" | "roll" | "block" | "dead" | "sail";

export interface Save {
  look: number;
  tongue: Tongue;
  grade: Grade;
  xp: number;
  coins: number;
  /** Quest id to the current step and its count. Finished quests hold step -1. */
  quests: Record<string, { step: number; n: number }>;
  unlocked: number;
  words: string[];
  letters: Record<number, number[]>;
  opened: string[];
  found: string[];
  items: Record<string, number>;
  weapon: string;
  coat: string;
  ship: string;
  trophies: string[];
  daily: { day: string; n: Record<string, number>; done: string[] };
  stats: { defeated: number; sunk: number; solved: number; deaths: number; duels: number };
  at: { x: number; z: number; mode: "foot" | "ship" };
  hp: number;
  won: boolean;
}
export const freshSave = (): Save => ({
  look: 0, tongue: "es", grade: "easy", xp: 0, coins: 20, quests: { m0: { step: 0, n: 0 } }, unlocked: 0, words: [], letters: {}, opened: [], found: [], items: { rum: 2, "rusty-cutlass": 1, "linen-shirt": 1 },
  weapon: "rusty-cutlass", coat: "linen-shirt", ship: "sloop", trophies: [], daily: { day: "", n: {}, done: [] }, stats: { defeated: 0, sunk: 0, solved: 0, deaths: 0, duels: 0 }, at: { x: NaN, z: NaN, mode: "foot" }, hp: 100, won: false,
});

/** Islands a player has sailed to, and can return to from the chart. */
export const visited = (save: Save, island: number) => island === 0 || (island <= save.unlocked && (save.quests[`m${island}`]?.step ?? 0) !== 0);

/** What everyone in a room can see of a player. */
export interface PlayerState {
  id: string;
  name: string;
  look: number;
  level: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  stance: Stance;
  mode: "foot" | "ship";
  hp: number;
  max: number;
  ship: string;
  hull: number;
  speed: number;
  /** The server lost touch with this player a moment ago. */
  away?: boolean;
}
export interface EnemyState {
  id: string;
  kind: EnemyKind;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  max: number;
  act: "idle" | "walk" | "wind" | "slash" | "hurt" | "dead" | "slam" | "summon";
}
export interface RaiderState {
  id: string;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  hp: number;
  max: number;
}
export interface Puzzle {
  id: string;
  source: string;
  kind: "lock" | "cipher" | "riddle" | "shrine" | "lantern";
  title: string;
  /** The question, and a line in larger type when there is a word to look at. */
  text: string;
  show?: string;
  hint?: string;
  options?: string[];
  letters?: string[];
  length?: number;
  /** Milliseconds, for expert puzzles. */
  limit?: number;
  tongue: string;
}

export type ToServer =
  | { t: "move"; x: number; y: number; z: number; yaw: number; stance: Stance; speed: number }
  | { t: "slash"; yaw: number }
  | { t: "use"; id: string }
  | { t: "answer"; id: string; value: string }
  | { t: "leave-puzzle" }
  | { t: "say-next"; npc: string }
  | { t: "helm"; on: boolean }
  | { t: "passage"; island: number }
  | { t: "fire"; side: "port" | "starboard" }
  | { t: "buy"; item: string }
  | { t: "equip"; item: string }
  | { t: "drink"; item: string }
  | { t: "repair" }
  | { t: "prefs"; tongue?: Tongue; grade?: Grade; look?: number }
  | { t: "chat"; text: string }
  | { t: "rise" }
  | { t: "ping"; at: number };

export interface Reward {
  xp?: number;
  coins?: number;
  items?: string[];
  word?: string;
}
export type ToClient =
  | { t: "welcome"; you: string; room: RoomInfo; save: Save; now: number; at: { x: number; y: number; z: number } }
  | { t: "world"; now: number; players: PlayerState[]; enemies: EnemyState[]; raiders: RaiderState[]; gone: string[]; plates: number }
  | { t: "save"; save: Save }
  | { t: "fix"; x: number; y: number; z: number }
  | { t: "hurt"; hp: number; by: string; amount: number; blocked?: boolean }
  | { t: "hit"; enemy: string; amount: number; by: string; parried?: boolean }
  | { t: "swing"; id: string }
  | { t: "fell"; id: string; drop: number }
  | { t: "shot"; from: string; x: number; z: number; tx: number; tz: number; hit: boolean }
  | { t: "volley"; from: string; side: "port" | "starboard"; to?: string; hits: number; flight: number }
  | { t: "sunk"; id: string }
  | { t: "slam"; x: number; z: number; r: number }
  | { t: "boss"; id: string; title: string; line: string }
  | { t: "puzzle"; puzzle: Puzzle }
  | { t: "judged"; right: boolean; answer?: string; done: boolean; lesson?: { english: string; text: string; latin: string; tongue: string } }
  | { t: "reward"; reward: Reward; why: string; from?: { x: number; z: number } }
  | { t: "opened"; chest: string }
  | { t: "quest"; id: string; state: "new" | "step" | "done"; text: string; reward?: Reward; unlock?: number }
  | { t: "trophy"; id: string }
  | { t: "speech"; npc: string; lines: string[]; quest: boolean }
  | { t: "letter"; text: string }
  | { t: "dead"; by: string }
  | { t: "alive"; x: number; y: number; z: number; hp: number }
  | { t: "victory" }
  | { t: "chat"; from: string; text: string; system?: boolean }
  | { t: "note"; text: string }
  | { t: "pong"; at: number }
  | { t: "bye"; why: string };

export interface RoomInfo {
  code: string;
  name: string;
  open: boolean;
  pvp: boolean;
  solo: boolean;
}
export const MAX_CREW = 6;
