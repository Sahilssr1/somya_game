export const MODES = ["lingoword", "language-explorer", "lost-in-translation", "phrase-detective"] as const;
export type Mode = (typeof MODES)[number];
export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export type Kind = "daily" | "archive" | "practice";
export type Status = "active" | "won" | "lost";

/* ---------- What the browser is allowed to see, per mode ---------- */

export type Mark = "correct" | "present" | "absent";
export type WordHint = "origin" | "clue" | "letter";
export interface WordView {
  mode: "lingoword";
  length: number;
  maxGuesses: number;
  guesses: { word: string; marks: Mark[] }[];
  hints: { origin?: string; clue?: string; letter?: { index: number; char: string } };
  hintsUsed: WordHint[];
  freeHints: WordHint[];
}

export type ExplorerHint = "sound" | "region" | "meaning" | "note";
export interface ExplorerGuess {
  id: string;
  name: string;
  correct: boolean;
  distanceKm: number;
  /** Compass bearing in degrees from the guess to the answer. */
  bearing: number;
  proximity: number;
  family: { value: string; match: boolean };
  branch: { value: string; match: boolean };
  script: { value: string; match: boolean };
  order: { value: string; match: boolean };
}
export interface ExplorerView {
  mode: "language-explorer";
  phrase: string;
  maxGuesses: number;
  guesses: ExplorerGuess[];
  hints: Partial<Record<ExplorerHint, string>>;
  hintsUsed: ExplorerHint[];
  freeHints: ExplorerHint[];
  /** Only set once the puzzle is over. */
  answerId?: string;
}

export interface LostView {
  mode: "lost-in-translation";
  literal: string;
  step: "meaning" | "language";
  lives: number;
  maxLives: number;
  meaningOptions: { text: string; state: "open" | "wrong" | "right" }[];
  languageOptions: { id: string; name: string; state: "open" | "wrong" | "right" }[];
  clues: { label: string; text: string; original?: boolean }[];
  canBuyClue: boolean;
}

export interface DetectiveAnswer {
  prompt: string;
  choice: string | null;
  correct: boolean;
  points: number;
  answer: string;
  phrase: string;
  translation: string;
  pronunciation: string;
  language: string;
  explanation: string;
}
export interface DetectiveView {
  mode: "phrase-detective";
  title: string;
  total: number;
  index: number;
  phase: "ready" | "question" | "feedback" | "done";
  timed: boolean;
  limitMs: number;
  /** Milliseconds left on the server's clock, for timed questions. */
  remainingMs: number | null;
  question: { prompt: string; options: { text: string; eliminated: boolean }[] } | null;
  answers: DetectiveAnswer[];
  fiftyAvailable: boolean;
}

export type GameView = WordView | ExplorerView | LostView | DetectiveView;

/* ---------- The card shown after a finished puzzle ---------- */

export interface Solution {
  answer: string;
  /** The phrase or word in its own script. */
  original: string;
  romanization?: string;
  translation: string;
  pronunciation: string;
  language: string;
  languageNative: string;
  languageId: string;
  origin: string;
  culture: string;
}

export interface Achievement {
  key: string;
  name: string;
  description: string;
  glyph: string;
}

export interface SessionView {
  id: string;
  mode: Mode;
  kind: Kind;
  day: string | null;
  number: number | null;
  difficulty: Difficulty;
  status: Status;
  turn: number;
  game: GameView;
  /** Present only when status is not "active". */
  result?: {
    score: number;
    xp: number;
    durationMs: number;
    solution: Solution | null;
    share: string;
    counted: boolean;
    unlocked: Achievement[];
    streak: number;
  };
}

export interface Move {
  type: "guess" | "hint" | "start" | "next" | "timeout";
  value?: string;
  timed?: boolean;
}

export interface TodayView {
  day: string;
  number: number;
  resetsInMs: number;
  modes: { mode: Mode; difficulty: Difficulty; status: Status | "new"; score: number | null }[];
  featured: { mode: Mode; day: string; number: number; difficulty: Difficulty; teaser: string; label: string }[];
  playersToday: number;
}

export interface PlayerView {
  name: string | null;
  avatar: string;
  xp: number;
  level: { number: number; title: string; from: number; to: number };
  streak: number;
  bestStreak: number;
  joined: string;
  hasSyncKey: boolean;
  totals: { played: number; won: number };
  modes: { mode: Mode; played: number; won: number; best: number; distribution: number[] }[];
  achievements: (Achievement & { earnedAt: string | null })[];
  recentDays: { day: string; won: boolean; played: boolean }[];
}

export interface LeaderboardView {
  period: "daily" | "weekly";
  label: string;
  rows: { rank: number; name: string; avatar: string; score: number; puzzles: number; you: boolean }[];
  you: { rank: number | null; score: number; puzzles: number; needsName: boolean } | null;
}

export interface ArchiveView {
  today: string;
  epoch: string;
  days: {
    day: string;
    number: number;
    modes: { mode: Mode; difficulty: Difficulty; status: Status | "new"; score: number | null }[];
  }[];
}
