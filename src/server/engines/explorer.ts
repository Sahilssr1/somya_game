import type { Difficulty, ExplorerGuess, ExplorerHint } from "@/lib/types";
import { type ExplorerData, language, type Language, languageNote } from "../content";
import { type Engine, GameError } from "./shared";

export const MAX_GUESSES = 6;
const HINT_COST = 80;
const HINTS: ExplorerHint[] = ["sound", "region", "note", "meaning"];
const FREE: Record<Difficulty, ExplorerHint[]> = { easy: ["note"], medium: [], hard: [] };
/** Half the Earth's circumference: as far apart as two places can be. */
const FARTHEST_KM = 20_015;

interface State {
  guesses: string[];
  hints: ExplorerHint[];
}

const rad = (deg: number) => (deg * Math.PI) / 180;

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h))));
}

export function bearing(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);
}

export function compare(guess: Language, answer: Language): ExplorerGuess {
  const correct = guess.id === answer.id;
  const km = distanceKm(guess, answer);
  const field = (key: "family" | "branch" | "script" | "order") => ({ value: guess[key], match: guess[key] === answer[key] });
  // Two isolates share a label, but they are not relatives.
  const isolates = guess.family === "Language isolate" && !correct;
  return {
    id: guess.id,
    name: guess.name,
    correct,
    distanceKm: km,
    bearing: bearing(guess, answer),
    // Square root, so the scale spreads out where the guesses get close.
    proximity: correct ? 100 : Math.min(99, Math.round(100 * (1 - Math.sqrt(km / FARTHEST_KM)))),
    family: isolates ? { value: guess.family, match: false } : field("family"),
    branch: field("branch"),
    script: field("script"),
    order: field("order"),
  };
}

export const explorer: Engine<ExplorerData, State> = {
  mode: "language-explorer",
  init: () => ({ guesses: [], hints: [] }),
  move(data, state, move, ctx) {
    if (move.type === "hint") {
      const hint = move.value as ExplorerHint;
      if (!HINTS.includes(hint)) throw new GameError("That hint does not exist.");
      if (state.hints.includes(hint) || FREE[ctx.difficulty].includes(hint)) throw new GameError("You already have that hint.");
      return { state: { ...state, hints: [...state.hints, hint] }, over: false, won: false };
    }
    if (move.type !== "guess") throw new GameError("That move does not belong to this game.");
    let guess: Language | null = null;
    try {
      guess = language(move.value ?? "");
    } catch {
      /* handled below */
    }
    if (!guess?.guessable) throw new GameError("Choose a language from the list.", "unknown_language");
    if (state.guesses.includes(guess.id)) throw new GameError(`You already tried ${guess.name}.`, "repeat");
    const guesses = [...state.guesses, guess.id];
    const won = guess.id === data.language;
    return { state: { ...state, guesses }, won, over: won || guesses.length >= MAX_GUESSES };
  },
  view(data, state, over, ctx) {
    const answer = language(data.language);
    const texts: Record<ExplorerHint, string> = {
      sound: data.romanization ? `${data.romanization} (${data.pronunciation})` : data.pronunciation,
      region: answer.region,
      note: data.hint,
      meaning: data.translation,
    };
    const shown = over ? HINTS : HINTS.filter((h) => state.hints.includes(h) || FREE[ctx.difficulty].includes(h));
    return {
      mode: "language-explorer",
      phrase: data.phrase,
      maxGuesses: MAX_GUESSES,
      guesses: state.guesses.map((id) => compare(language(id), answer)),
      hints: Object.fromEntries(shown.map((h) => [h, texts[h]])),
      hintsUsed: state.hints,
      freeHints: FREE[ctx.difficulty],
      answerId: over ? answer.id : undefined,
    };
  },
  score(data, state, won) {
    if (won) return Math.max(150, 1000 - (state.guesses.length - 1) * 130 - state.hints.length * HINT_COST);
    const answer = language(data.language);
    const best = Math.max(0, ...state.guesses.map((id) => compare(language(id), answer).proximity));
    return best * 2;
  },
  solution(data) {
    const l = language(data.language);
    return {
      answer: l.name,
      original: data.phrase,
      romanization: data.romanization || undefined,
      translation: data.translation,
      pronunciation: data.pronunciation,
      language: l.name,
      languageNative: l.native,
      languageId: l.id,
      origin: languageNote(l),
      culture: data.culture,
    };
  },
  share(data, state) {
    const answer = language(data.language);
    return state.guesses
      .map((id) => {
        const g = compare(language(id), answer);
        const full = g.correct ? 5 : Math.min(4, Math.floor(g.proximity / 20));
        const arrow = ["⬆️", "↗️", "➡️", "↘️", "⬇️", "↙️", "⬅️", "↖️"][Math.round(g.bearing / 45) % 8];
        return "🟦".repeat(full) + "⬜".repeat(5 - full) + (g.correct ? " 📍" : ` ${arrow}`);
      })
      .join("\n");
  },
  tries: (state) => state.guesses.length,
  teaser: (data) => data.phrase,
};
