import type { Achievement, Difficulty, Kind } from "./types";
import { DIFFICULTY_INFO } from "./modes";
import { addDays } from "./calendar";

const TITLES = [
  "Phrasebook Reader", "Curious Listener", "Word Collector", "Border Crosser", "Idiom Hunter",
  "Script Reader", "Interpreter", "Polyglot", "Etymologist", "Master Translator",
];

/** XP needed to reach a level: 0, 100, 300, 600, 1000... */
const threshold = (level: number) => 50 * level * (level - 1);

export function levelFor(xp: number) {
  let number = 1;
  while (threshold(number + 1) <= xp) number++;
  return { number, title: TITLES[Math.min(number, TITLES.length) - 1], from: threshold(number), to: threshold(number + 1) };
}

const KIND_FACTOR: Record<Kind, number> = { daily: 1, archive: 0.5, practice: 0.25 };
export const FULL_SET_BONUS = 50;

export function xpFor(score: number, difficulty: Difficulty, kind: Kind): number {
  return Math.max(5, Math.round((score / 10) * DIFFICULTY_INFO[difficulty].xp * KIND_FACTOR[kind]));
}
export const streakBonus = (streak: number) => 5 * Math.min(streak, 10);

/** `wins` are the days with a daily win. A streak survives until a whole day is missed. */
export function streaks(wins: string[], today: string): { current: number; best: number } {
  const days = [...new Set(wins)].sort();
  let best = 0;
  let run = 0;
  let previous = "";
  for (const day of days) {
    run = previous && addDays(previous, 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }
  const alive = previous === today || previous === addDays(today, -1);
  return { current: alive ? run : 0, best };
}

export const ACHIEVEMENTS: Achievement[] = [
  { key: "first-win", name: "First Words", description: "Solve your first puzzle.", glyph: "あ" },
  { key: "all-modes", name: "Four Corners", description: "Solve at least one puzzle in every game.", glyph: "✦" },
  { key: "full-set", name: "Full Set", description: "Finish all four daily puzzles on the same day.", glyph: "四" },
  { key: "streak-3", name: "Warming Up", description: "Win on three days in a row.", glyph: "३" },
  { key: "streak-7", name: "A Week Abroad", description: "Win on seven days in a row.", glyph: "७" },
  { key: "streak-30", name: "Fluent Habit", description: "Win on thirty days in a row.", glyph: "∞" },
  { key: "perfect", name: "Native Speaker", description: "Score a perfect 1,000.", glyph: "★" },
  { key: "bullseye", name: "Perfect Pitch", description: "Name the language on your first guess.", glyph: "◎" },
  { key: "last-gasp", name: "Last Word", description: "Solve LingoWord on the sixth guess.", glyph: "Ω" },
  { key: "clean-case", name: "Case Closed", description: "Answer all five Phrase Detective questions correctly.", glyph: "§" },
  { key: "against-the-clock", name: "Simultaneous", description: "Close a case with the timer on.", glyph: "◔" },
  { key: "no-hints-hard", name: "No Dictionary", description: "Solve a hard puzzle without any hints.", glyph: "Ж" },
  { key: "ten-languages", name: "Ten Tongues", description: "Solve puzzles in ten different languages.", glyph: "ß" },
  { key: "fifty", name: "Well Travelled", description: "Solve fifty puzzles.", glyph: "ñ" },
  { key: "landfall", name: "Landfall", description: "Open the first treasure chest in The Lost Lexicon.", glyph: "⚓" },
  { key: "lexicon", name: "Lexicon Restored", description: "Win all five islands of The Lost Lexicon.", glyph: "书" },
  { key: "archivist", name: "Archivist", description: "Solve ten puzzles from the archive.", glyph: "ع" },
];

export const AVATARS = ["अ", "あ", "Ω", "Ж", "ß", "ñ", "ع", "א", "த", "ქ", "ก", "한", "文", "አ", "Æ", "ঝ"];
