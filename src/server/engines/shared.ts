import type { Difficulty, GameView, Mode, Move, Solution } from "@/lib/types";

/** A move the rules do not allow. The message is shown to the player as it is. */
export class GameError extends Error {
  constructor(
    message: string,
    public code = "invalid_move",
    public status = 422,
  ) {
    super(message);
  }
}

export interface Context {
  /** Stable for a session, so shuffled options keep their order. */
  seed: string;
  difficulty: Difficulty;
  now: number;
}

export interface Outcome<S> {
  state: S;
  over: boolean;
  won: boolean;
}

/**
 * Every game mode is a set of pure functions over its content and a JSON state.
 * `view` is the only thing sent to the browser, and must never reveal the answer early.
 */
export interface Engine<D, S> {
  mode: Mode;
  init(data: D, ctx: Context): S;
  move(data: D, state: S, move: Move, ctx: Context): Outcome<S>;
  view(data: D, state: S, over: boolean, ctx: Context): GameView;
  score(data: D, state: S, won: boolean, ctx: Context): number;
  solution(data: D): Solution | null;
  /** Emoji rows for sharing. No spoilers. */
  share(data: D, state: S, won: boolean): string;
  /** Number of tries used, for the statistics chart (1-based). Null when it does not apply. */
  tries(state: S): number | null;
  /** A line that can be shown publicly before anyone plays. */
  teaser(data: D): string;
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Deterministic Fisher-Yates shuffle (mulberry32 seeded from a string). */
export function shuffle<T>(items: T[], seed: string): T[] {
  let a = hash(seed);
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
