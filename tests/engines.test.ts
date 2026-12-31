import { describe, expect, it } from "vitest";
import cases from "@content/phrase-detective.json";
import explorerBank from "@content/language-explorer.json";
import lostBank from "@content/lost-in-translation.json";
import words from "@content/lingoword.json";
import { detective } from "@/server/engines/detective";
import { bearing, compare, distanceKm, explorer } from "@/server/engines/explorer";
import { isKnownWord, lingoword, markGuess } from "@/server/engines/lingoword";
import { languageOptions, lost } from "@/server/engines/lost";
import type { Context } from "@/server/engines/shared";
import { language, LANGUAGES } from "@/server/content";

const ctx = (over: Partial<Context> = {}): Context => ({ seed: "s1", difficulty: "medium", now: 1_000_000, ...over });
const word = (w: string) => words.find((x) => x.data.word === w)!.data;

describe("LingoWord", () => {
  it("marks letters, counting repeats correctly", () => {
    expect(markGuess("karma", "karma")).toEqual(Array(5).fill("correct"));
    // One L is placed. The second L in the guess has nothing left to match.
    expect(markGuess("llama", "lemon")).toEqual(["correct", "absent", "absent", "present", "absent"]);
    expect(markGuess("aback", "llama")).toEqual(["present", "absent", "correct", "absent", "absent"]);
    expect(markGuess("eerie", "tiger")).toEqual(["present", "absent", "present", "present", "absent"]);
  });
  it("rejects wrong lengths, unknown words and repeats without using a turn", () => {
    const d = word("karma");
    let s = lingoword.init(d, ctx());
    expect(() => lingoword.move(d, s, { type: "guess", value: "kar" }, ctx())).toThrow("5 letters");
    expect(() => lingoword.move(d, s, { type: "guess", value: "zzzzz" }, ctx())).toThrow("not in our list");
    s = lingoword.move(d, s, { type: "guess", value: "CRANE" }, ctx()).state;
    expect(() => lingoword.move(d, s, { type: "guess", value: "crane" }, ctx())).toThrow("already tried");
    expect(s.guesses).toHaveLength(1);
  });
  it("wins, loses after six and scores", () => {
    const d = word("karma");
    const first = lingoword.move(d, lingoword.init(d, ctx()), { type: "guess", value: "karma" }, ctx());
    expect(first).toMatchObject({ over: true, won: true });
    expect(lingoword.score(d, first.state, true, ctx())).toBe(1000);
    let out = { state: lingoword.init(d, ctx()), over: false, won: false };
    for (const value of ["crane", "house", "light", "tiger", "plumb", "vexed"]) out = lingoword.move(d, out.state, { type: "guess", value }, ctx());
    expect(out).toMatchObject({ over: true, won: false });
    expect(lingoword.score(d, out.state, false, ctx())).toBe(0);
  });
  it("charges for hints and gives easy puzzles two for free", () => {
    const d = word("karma");
    let s = lingoword.move(d, lingoword.init(d, ctx()), { type: "hint", value: "clue" }, ctx()).state;
    s = lingoword.move(d, s, { type: "hint", value: "letter" }, ctx()).state;
    expect(s.letter).toEqual({ index: 0, char: "k" });
    s = lingoword.move(d, s, { type: "guess", value: "karma" }, ctx()).state;
    expect(lingoword.score(d, s, true, ctx())).toBe(750);
    expect(() => lingoword.move(d, s, { type: "hint", value: "clue" }, ctx({ difficulty: "easy" }))).toThrow("already have");
  });
  it("never leaks the answer while a game is running", () => {
    for (const { data } of words) {
      const view = JSON.stringify(lingoword.view(data, lingoword.init(data, ctx({ difficulty: "easy" })), false, ctx({ difficulty: "easy" }))).toLowerCase();
      expect(view.includes(data.word), data.word).toBe(false);
    }
  });
  it("knows ordinary words", () => {
    expect(isKnownWord("house")).toBe(true);
    expect(isKnownWord("qqqqq")).toBe(false);
  });
});

describe("Language Explorer", () => {
  const d = explorerBank.find((x) => x.data.language === "finnish")!.data;
  it("measures distance and direction", () => {
    const km = distanceKm({ lat: 51.5, lng: -0.1 }, { lat: 48.86, lng: 2.35 });
    expect(km).toBeGreaterThan(335);
    expect(km).toBeLessThan(350);
    expect(bearing({ lat: 0, lng: 0 }, { lat: 10, lng: 0 })).toBe(0);
    expect(bearing({ lat: 0, lng: 0 }, { lat: 0, lng: 10 })).toBe(90);
  });
  it("compares families, branches and scripts", () => {
    const g = compare(language("hungarian"), language("finnish"));
    expect(g).toMatchObject({ correct: false, family: { match: true }, branch: { match: false }, script: { match: true } });
    expect(compare(language("hindi"), language("urdu")).proximity).toBeLessThan(100);
  });
  it("accepts only listed languages, and hides the answer until the end", () => {
    let s = explorer.init(d, ctx());
    expect(() => explorer.move(d, s, { type: "guess", value: "klingon" }, ctx())).toThrow("from the list");
    expect(() => explorer.move(d, s, { type: "guess", value: "taino" }, ctx())).toThrow("from the list");
    s = explorer.move(d, s, { type: "guess", value: "estonian" }, ctx()).state;
    expect(explorer.view(d, s, false, ctx())).not.toHaveProperty("answerId", "finnish");
    const out = explorer.move(d, s, { type: "guess", value: "finnish" }, ctx());
    expect(out).toMatchObject({ over: true, won: true });
    expect(explorer.score(d, out.state, true, ctx())).toBe(870);
    expect(explorer.view(d, out.state, true, ctx())).toHaveProperty("answerId", "finnish");
  });
  it("does not name the language in its own hint", () => {
    for (const { data, slug } of explorerBank) {
      const name = language(data.language).name.split(" ")[0].toLowerCase();
      expect(data.hint.toLowerCase().includes(name), slug).toBe(false);
    }
  });
});

describe("Lost in Translation", () => {
  const d = lostBank[0].data;
  it("moves from meaning to language and wins", () => {
    let out = lost.move(d, lost.init(d, ctx()), { type: "guess", value: d.meaning }, ctx());
    expect(out).toMatchObject({ over: false, state: { step: "language" } });
    out = lost.move(d, out.state, { type: "guess", value: d.language }, ctx());
    expect(out).toMatchObject({ over: true, won: true });
    expect(lost.score(d, out.state, true, ctx())).toBe(1000);
  });
  it("shares four lives over both steps and reveals clues after mistakes", () => {
    let out = lost.move(d, lost.init(d, ctx()), { type: "guess", value: d.distractors[0] }, ctx());
    expect((lost.view(d, out.state, false, ctx()) as { clues: unknown[] }).clues).toHaveLength(1);
    out = lost.move(d, out.state, { type: "guess", value: d.meaning }, ctx());
    for (const l of languageOptions(d.language, "s1").filter((l) => l.id !== d.language).slice(0, 3)) out = lost.move(d, out.state, { type: "guess", value: l.id }, ctx());
    expect(out).toMatchObject({ over: true, won: false });
    expect(lost.score(d, out.state, false, ctx())).toBe(200);
  });
  it("offers six stable language options that include the answer", () => {
    for (const { data } of lostBank) {
      const ids = languageOptions(data.language, "x").map((l) => l.id);
      expect(new Set(ids).size).toBe(6);
      expect(ids).toContain(data.language);
      expect(ids).toEqual(languageOptions(data.language, "x").map((l) => l.id));
    }
  });
  it("does not name the language in the meaning clues", () => {
    for (const { data, slug } of lostBank) for (const c of data.clues) expect(c.includes(language(data.language).name), slug).toBe(false);
  });
  it("does not reveal the meaning or language early", () => {
    const view = JSON.stringify(lost.view(d, lost.init(d, ctx()), false, ctx()));
    expect(view).not.toContain("right");
    expect(view).not.toContain(d.original);
  });
});

describe("Phrase Detective", () => {
  const d = cases[0].data;
  const answerAll = (timed: boolean, right: number, ms = 5000) => {
    let now = 1_000_000;
    let out = detective.move(d, detective.init(d, ctx()), { type: "start", timed }, ctx({ now }));
    for (let i = 0; i < 5; i++) {
      now += ms;
      const q = d.questions[i];
      out = detective.move(d, out.state, { type: "guess", value: i < right ? q.answer : q.distractors[0] }, ctx({ now }));
      if (!out.over) out = detective.move(d, out.state, { type: "next" }, ctx({ now }));
    }
    return out;
  };
  it("needs three correct answers", () => {
    expect(answerAll(false, 3).won).toBe(true);
    expect(answerAll(false, 2).won).toBe(false);
  });
  it("adds a speed bonus only when timed", () => {
    expect(detective.score(d, answerAll(false, 5).state, true, ctx())).toBe(800);
    expect(detective.score(d, answerAll(true, 5).state, true, ctx())).toBe(960);
    expect(detective.score(d, answerAll(true, 5, 0).state, true, ctx())).toBe(1000);
  });
  it("treats a late answer as a timeout, and refuses early timeouts", () => {
    const { state } = detective.move(d, detective.init(d, ctx()), { type: "start", timed: true }, ctx());
    expect(() => detective.move(d, state, { type: "timeout" }, ctx({ now: 1_010_000 }))).toThrow("still time");
    const late = detective.move(d, state, { type: "guess", value: d.questions[0].answer }, ctx({ now: 1_060_000 }));
    expect(late.state.answers[0]).toMatchObject({ correct: false, choice: null });
  });
  it("removes two wrong options once", () => {
    const { state } = detective.move(d, detective.init(d, ctx()), { type: "start" }, ctx());
    const after = detective.move(d, state, { type: "hint" }, ctx()).state;
    expect(after.fifty!.removed).toHaveLength(2);
    expect(after.fifty!.removed).not.toContain(d.questions[0].answer);
    expect(() => detective.move(d, after, { type: "hint" }, ctx())).toThrow("already removed");
    expect(() => detective.move(d, after, { type: "guess", value: after.fifty!.removed[0] }, ctx())).toThrow("one of the options");
  });
  it("keeps the first question hidden until the case is opened", () => {
    expect(JSON.stringify(detective.view(d, detective.init(d, ctx()), false, ctx()))).not.toContain(d.questions[0].prompt);
  });
});

it("every language used in the content exists", () => {
  expect(LANGUAGES.length).toBeGreaterThan(90);
  expect(new Set(LANGUAGES.map((l) => l.id)).size).toBe(LANGUAGES.length);
});
