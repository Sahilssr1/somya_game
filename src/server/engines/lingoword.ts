import type { Difficulty, Mark, WordHint } from "@/lib/types";
import dictionary from "../dictionary.json";
import { language, type WordData } from "../content";
import { capitalise, type Engine, GameError } from "./shared";

export const MAX_GUESSES = 6;
const HINT_COST: Record<WordHint, number> = { origin: 100, clue: 100, letter: 150 };
/** Easier puzzles open with some hints already showing, at no cost. */
const FREE: Record<Difficulty, WordHint[]> = { easy: ["origin", "clue"], medium: ["origin"], hard: [] };

interface State {
  guesses: { word: string; marks: Mark[] }[];
  hints: WordHint[];
  letter: { index: number; char: string } | null;
}

const sets = new Map<number, Set<string>>();
export function isKnownWord(word: string): boolean {
  let set = sets.get(word.length);
  if (!set) {
    const packed = (dictionary as Record<string, string>)[word.length] ?? "";
    set = new Set();
    for (let i = 0; i < packed.length; i += word.length) set.add(packed.slice(i, i + word.length));
    sets.set(word.length, set);
  }
  return set.has(word);
}

/** Two passes, so a repeated letter is only marked as often as it occurs in the answer. */
export function markGuess(guess: string, answer: string): Mark[] {
  const marks: Mark[] = Array.from(guess, () => "absent");
  const left = new Map<string, number>();
  for (let i = 0; i < answer.length; i++) {
    if (guess[i] === answer[i]) marks[i] = "correct";
    else left.set(answer[i], (left.get(answer[i]) ?? 0) + 1);
  }
  for (let i = 0; i < guess.length; i++) {
    const n = left.get(guess[i]) ?? 0;
    if (marks[i] === "absent" && n > 0) {
      marks[i] = "present";
      left.set(guess[i], n - 1);
    }
  }
  return marks;
}

export const lingoword: Engine<WordData, State> = {
  mode: "lingoword",
  init: () => ({ guesses: [], hints: [], letter: null }),
  move(data, state, move, ctx) {
    if (move.type === "hint") {
      const hint = move.value as WordHint;
      if (!(hint in HINT_COST)) throw new GameError("That hint does not exist.");
      if (state.hints.includes(hint) || FREE[ctx.difficulty].includes(hint)) throw new GameError("You already have that hint.");
      let letter = state.letter;
      if (hint === "letter") {
        const index = [...data.word].findIndex((_, i) => !state.guesses.some((g) => g.marks[i] === "correct"));
        letter = { index: Math.max(index, 0), char: data.word[Math.max(index, 0)] };
      }
      return { state: { ...state, hints: [...state.hints, hint], letter }, over: false, won: false };
    }
    if (move.type !== "guess") throw new GameError("That move does not belong to this game.");
    const word = (move.value ?? "").trim().toLowerCase();
    if (word.length !== data.word.length || !/^[a-z]+$/.test(word)) throw new GameError(`Enter a word with ${data.word.length} letters.`, "length");
    if (state.guesses.some((g) => g.word === word)) throw new GameError("You already tried that word.", "repeat");
    if (word !== data.word && !isKnownWord(word)) throw new GameError("That word is not in our list.", "unknown_word");
    const guesses = [...state.guesses, { word, marks: markGuess(word, data.word) }];
    const won = word === data.word;
    return { state: { ...state, guesses }, won, over: won || guesses.length >= MAX_GUESSES };
  },
  view(data, state, over, ctx) {
    const free = FREE[ctx.difficulty];
    const has = (h: WordHint) => over || free.includes(h) || state.hints.includes(h);
    return {
      mode: "lingoword",
      length: data.word.length,
      maxGuesses: MAX_GUESSES,
      guesses: state.guesses,
      hints: {
        origin: has("origin") ? language(data.language).name : undefined,
        clue: has("clue") ? data.clue : undefined,
        letter: state.letter ?? undefined,
      },
      hintsUsed: state.hints,
      freeHints: free,
    };
  },
  score(_, state, won) {
    if (!won) return 0;
    const hints = state.hints.reduce((sum, h) => sum + HINT_COST[h], 0);
    return Math.max(150, 1000 - (state.guesses.length - 1) * 120 - hints);
  },
  solution(data) {
    const l = language(data.language);
    return {
      answer: capitalise(data.word),
      original: data.native,
      translation: data.meaning,
      pronunciation: data.pronunciation,
      language: l.name,
      languageNative: l.native,
      languageId: l.id,
      origin: data.origin,
      culture: data.culture,
    };
  },
  share: (_, state) =>
    state.guesses.map((g) => g.marks.map((m) => (m === "correct" ? "🟦" : m === "present" ? "🟨" : "⬜")).join("")).join("\n"),
  tries: (state) => state.guesses.length,
  teaser: (data) => `${data.word.length} letters, borrowed from abroad`,
};
