import { DIFFICULTY_INFO } from "@/lib/modes";
import { type CaseData, language } from "../content";
import { type Context, type Engine, GameError, type Outcome, shuffle } from "./shared";

export const PASS_MARK = 3;
const BASE = 160;
const SPEED = 40;
const FIFTY_COST = 60;
/** Allowance for the network, so an answer sent at the last moment still counts. */
const GRACE_MS = 2_000;

interface State {
  phase: "ready" | "question" | "feedback";
  timed: boolean;
  index: number;
  askedAt: number;
  answers: { choice: string | null; correct: boolean; points: number }[];
  fifty: { index: number; removed: string[] } | null;
}

const limit = (ctx: Context) => DIFFICULTY_INFO[ctx.difficulty].seconds * 1000;
const options = (data: CaseData, i: number, seed: string) =>
  shuffle([data.questions[i].answer, ...data.questions[i].distractors], `${seed}:q${i}`);

function record(data: CaseData, s: State, choice: string | null, elapsed: number, ctx: Context): Outcome<State> {
  const correct = choice === data.questions[s.index].answer;
  const speed = s.timed ? Math.round(SPEED * Math.max(0, 1 - elapsed / limit(ctx))) : 0;
  const answers = [...s.answers, { choice, correct, points: correct ? BASE + speed : 0 }];
  const over = answers.length === data.questions.length;
  return { state: { ...s, phase: "feedback", answers }, over, won: over && answers.filter((a) => a.correct).length >= PASS_MARK };
}

export const detective: Engine<CaseData, State> = {
  mode: "phrase-detective",
  init: () => ({ phase: "ready", timed: false, index: 0, askedAt: 0, answers: [], fifty: null }),
  move(data, state, move, ctx) {
    const elapsed = ctx.now - state.askedAt;
    const same = (next: State): Outcome<State> => ({ state: next, over: false, won: false });
    switch (move.type) {
      case "start":
        if (state.phase !== "ready") throw new GameError("This case is already open.");
        return same({ ...state, phase: "question", timed: move.timed === true, askedAt: ctx.now });
      case "next":
        if (state.phase !== "feedback") throw new GameError("Answer this question first.");
        return same({ ...state, phase: "question", index: state.index + 1, askedAt: ctx.now });
      case "hint": {
        if (state.phase !== "question") throw new GameError("Open a question first.");
        if (state.fifty) throw new GameError("You have already removed options in this case.");
        const removed = shuffle(data.questions[state.index].distractors, `${ctx.seed}:fifty`).slice(0, 2);
        return same({ ...state, fifty: { index: state.index, removed } });
      }
      case "timeout":
        if (state.phase !== "question" || !state.timed) throw new GameError("There is no timer running.");
        if (elapsed < limit(ctx) - 500) throw new GameError("There is still time left.", "too_early");
        return record(data, state, null, elapsed, ctx);
      case "guess": {
        if (state.phase !== "question") throw new GameError("There is no open question.");
        if (state.timed && elapsed > limit(ctx) + GRACE_MS) return record(data, state, null, elapsed, ctx);
        const value = move.value ?? "";
        const removed = state.fifty?.index === state.index ? state.fifty.removed : [];
        if (!options(data, state.index, ctx.seed).includes(value) || removed.includes(value)) throw new GameError("Choose one of the options.");
        return record(data, state, value, elapsed, ctx);
      }
    }
  },
  view(data, s, over, ctx) {
    const asking = s.phase === "question";
    return {
      mode: "phrase-detective",
      title: data.title,
      total: data.questions.length,
      index: s.index,
      phase: over ? "done" : s.phase,
      timed: s.timed,
      limitMs: limit(ctx),
      remainingMs: asking && s.timed ? Math.max(0, limit(ctx) - (ctx.now - s.askedAt)) : null,
      question: asking
        ? {
            prompt: data.questions[s.index].prompt,
            options: options(data, s.index, ctx.seed).map((text) => ({
              text,
              eliminated: s.fifty?.index === s.index && s.fifty.removed.includes(text),
            })),
          }
        : null,
      answers: s.answers.map((a, i) => {
        const q = data.questions[i];
        return {
          prompt: q.prompt,
          ...a,
          answer: q.answer,
          phrase: q.phrase,
          translation: q.translation,
          pronunciation: q.pronunciation,
          language: language(q.language).name,
          explanation: q.explanation,
        };
      }),
      fiftyAvailable: asking && !s.fifty,
    };
  },
  score: (_, s) => Math.max(0, s.answers.reduce((sum, a) => sum + a.points, 0) - (s.fifty ? FIFTY_COST : 0)),
  // Each question carries its own explanation, so there is no single solution card.
  solution: () => null,
  share: (_, s) => s.answers.map((a) => (a.correct ? "🟦" : "⬜")).join("") + (s.timed ? " ⏱️" : ""),
  tries: (s) => s.answers.filter((a) => a.correct).length || null,
  teaser: (data) => data.title,
};
