import { language, LANGUAGES, type Language, languageNote, type LostData } from "../content";
import { type Context, type Engine, GameError, shuffle } from "./shared";

export const MAX_LIVES = 4;

interface State {
  step: "meaning" | "language";
  wrongMeanings: string[];
  wrongLanguages: string[];
  /** Clues asked for, per step. Mistakes reveal clues as well. */
  bought: { meaning: number; language: number };
  solved: boolean;
}

/** Five plausible wrong languages: relatives and neighbours of the answer. */
export function languageOptions(answerId: string, seed: string): Language[] {
  const answer = language(answerId);
  const likeness = (l: Language) =>
    (l.family === answer.family ? 2 : 0) + (l.branch === answer.branch ? 1 : 0) + (l.region === answer.region ? 2 : 0) + (l.script === answer.script ? 1 : 0);
  const pool = shuffle(
    LANGUAGES.filter((l) => l.guessable && l.id !== answerId),
    `${seed}:pool`,
  )
    .sort((a, b) => likeness(b) - likeness(a))
    .slice(0, 9);
  return shuffle([answer, ...shuffle(pool, `${seed}:pick`).slice(0, 5)], `${seed}:languages`);
}

const meaningOptions = (data: LostData, seed: string) => shuffle([data.meaning, ...data.distractors], `${seed}:meanings`);
const mistakes = (s: State) => s.wrongMeanings.length + s.wrongLanguages.length;

function languageClues(data: LostData, easy: boolean) {
  const l = language(data.language);
  const clues = [
    { label: "In the original", text: data.original, original: true },
    { label: "Family", text: l.family === "Language isolate" ? "It has no known relatives." : `It belongs to the ${l.family} family.` },
    { label: "Region", text: `Its heartland is in ${l.region}.` },
  ];
  return { clues, free: easy ? 1 : 0 };
}

function shownClues(data: LostData, s: State, ctx: Context) {
  const meaning = Math.min(3, s.wrongMeanings.length + s.bought.meaning);
  const { clues, free } = languageClues(data, ctx.difficulty === "easy");
  const lang = s.step === "language" ? Math.min(3, free + s.wrongLanguages.length + s.bought.language) : 0;
  return { meaning, lang, clues };
}

export const lost: Engine<LostData, State> = {
  mode: "lost-in-translation",
  init: () => ({ step: "meaning", wrongMeanings: [], wrongLanguages: [], bought: { meaning: 0, language: 0 }, solved: false }),
  move(data, state, move, ctx) {
    if (move.type === "hint") {
      const { meaning, lang } = shownClues(data, state, ctx);
      if ((state.step === "meaning" ? meaning : lang) >= 3) throw new GameError("There are no more clues for this step.");
      return { state: { ...state, bought: { ...state.bought, [state.step]: state.bought[state.step] + 1 } }, over: false, won: false };
    }
    if (move.type !== "guess") throw new GameError("That move does not belong to this game.");
    const value = move.value ?? "";
    if (state.step === "meaning") {
      if (!meaningOptions(data, ctx.seed).includes(value)) throw new GameError("Choose one of the meanings.");
      if (state.wrongMeanings.includes(value)) throw new GameError("You already tried that one.", "repeat");
      if (value === data.meaning) return { state: { ...state, step: "language" }, over: false, won: false };
      const next = { ...state, wrongMeanings: [...state.wrongMeanings, value] };
      return { state: next, over: mistakes(next) >= MAX_LIVES, won: false };
    }
    if (!languageOptions(data.language, ctx.seed).some((l) => l.id === value)) throw new GameError("Choose one of the languages.");
    if (state.wrongLanguages.includes(value)) throw new GameError("You already tried that one.", "repeat");
    if (value === data.language) return { state: { ...state, solved: true }, over: true, won: true };
    const next = { ...state, wrongLanguages: [...state.wrongLanguages, value] };
    return { state: next, over: mistakes(next) >= MAX_LIVES, won: false };
  },
  view(data, state, over, ctx) {
    const { meaning, lang, clues } = shownClues(data, state, ctx);
    const meaningKnown = over || state.step === "language";
    return {
      mode: "lost-in-translation",
      literal: data.literal,
      step: state.step,
      lives: MAX_LIVES - mistakes(state),
      maxLives: MAX_LIVES,
      meaningOptions: meaningOptions(data, ctx.seed).map((text) => ({
        text,
        state: state.wrongMeanings.includes(text) ? "wrong" : meaningKnown && text === data.meaning ? "right" : "open",
      })),
      languageOptions:
        state.step === "language"
          ? languageOptions(data.language, ctx.seed).map((l) => ({
              id: l.id,
              name: l.name,
              state: state.wrongLanguages.includes(l.id) ? "wrong" : over && l.id === data.language ? "right" : "open",
            }))
          : [],
      clues: [
        ...data.clues.slice(0, meaning).map((text, i) => ({ label: `Clue ${i + 1}`, text })),
        ...clues.slice(0, lang),
      ],
      canBuyClue: !over && (state.step === "meaning" ? meaning : lang) < 3,
    };
  },
  score(_, state, won) {
    if (won) return Math.max(150, 1000 - mistakes(state) * 200 - (state.bought.meaning + state.bought.language) * 75);
    return state.step === "language" ? 200 : 0;
  },
  solution(data) {
    const l = language(data.language);
    return {
      answer: data.meaning,
      original: data.original,
      romanization: data.romanization || undefined,
      translation: `“${data.literal}”, word for word`,
      pronunciation: data.pronunciation,
      language: l.name,
      languageNative: l.native,
      languageId: l.id,
      origin: languageNote(l),
      culture: data.culture,
    };
  },
  share: (_, s, won) =>
    [
      `Meaning ${"⬜".repeat(s.wrongMeanings.length)}${s.step === "language" ? "🟦" : ""}`,
      s.step === "language" ? `Language ${"⬜".repeat(s.wrongLanguages.length)}${won ? "🟦" : ""}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  tries: (state) => Math.min(MAX_LIVES, mistakes(state) + 1),
  teaser: (data) => `“${data.literal}”`,
};
