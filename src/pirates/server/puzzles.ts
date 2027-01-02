import type { Grade, Puzzle } from "../shared/protocol";
import type { Find } from "../shared/world";
import { hiddenWord, lettersFor, plain, RIDDLES, type Tongue, TONGUES, type Word, word, WORDS, ISLAND_WORDS } from "../shared/vocabulary";

export interface Riddle {
  puzzle: Puzzle;
  /** Accepted answers, already plain. */
  answers: string[];
  shown: string;
  word: Word | null;
  grade: Grade;
  /** When an expert puzzle runs out, on the server's clock. */
  until: number;
  tries: number;
  song?: Song;
}
/** A chorus in progress, shared by the two who sing it. */
export interface Song {
  pair: [string, string];
  placed: number[];
}
export type Random = () => number;

export function mixUp<T>(items: T[], random: Random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
const LIMIT = 25_000;

/** A word the player does not have yet, near this island's level, or any of its words once all are known. */
function pick(island: number, known: string[], tongue: Tongue, random: Random): Word {
  const near = WORDS.filter((w) => w.hidden === undefined && w.tier <= island);
  const unknown = near.filter((w) => !known.includes(w.id));
  // “Silence” is the same word in French, which makes a poor question, so such words are kept until the others are won.
  const real = unknown.filter((w) => plain(w.forms[tongue].latin) !== plain(w.english));
  const fresh = real.length ? real : unknown;
  const best = fresh.filter((w) => w.tier === island);
  const pool = best.length ? best : fresh.length ? fresh : near;
  return pool[Math.floor(random() * pool.length)];
}
const others = (w: Word, n: number, random: Random, form: (x: Word) => string) => {
  const seen = new Set([plain(form(w))]);
  const out: Word[] = [];
  for (const x of mixUp(WORDS.filter((x) => x.tier <= w.tier + 1), random)) {
    if (out.length === n) break;
    if (seen.has(plain(form(x)))) continue;
    seen.add(plain(form(x)));
    out.push(x);
  }
  return out;
};

const ALPHABET = "AEIOURSTLNMCDP";
/** A word found in the land. It is always the same word in the same place; how it must be won depends on the kind and the grade. */
export function makeFind(id: string, find: Find, tongue: Tongue, grade: Grade, random: Random, now: number): Riddle {
  const w = hiddenWord(find.island, find.n);
  const form = w.forms[tongue];
  const name = TONGUES[tongue].name;
  const base = { id, source: find.id, kind: find.kind, tongue: name };
  const typed = grade === "hard" || grade === "expert";
  const rest = { word: w, grade, tries: 0 };
  if (find.kind === "scroll") {
    const wrong = others(w, grade === "easy" ? 2 : 3, random, (x) => x.english);
    // At the harder grades the answers are explanations, not single words.
    const say = (x: Word) => (typed ? x.meaning : x.english);
    const limit = grade === "expert" ? 22_000 : undefined;
    return { puzzle: { ...base, title: "A torn scroll", text: `One ${name} word can still be read. What does it mean?`, show: form.text, hint: form.latin === form.text ? undefined : form.latin, options: mixUp([w, ...wrong].map(say), random), limit }, answers: [plain(say(w))], shown: w.english, until: limit ? now + limit : 0, ...rest };
  }
  if (find.kind === "echo") {
    const label = (x: Word) => (x.forms[tongue].text === x.forms[tongue].latin ? x.forms[tongue].text : `${x.forms[tongue].text} (${x.forms[tongue].latin})`);
    const limit = grade === "expert" ? 15_000 : undefined;
    return { puzzle: { ...base, title: "An echo", text: `Several voices answer. Which one says it in ${name}?`, show: w.english, clue: w.meaning, options: mixUp([w, ...others(w, grade === "easy" ? 2 : typed ? 4 : 3, random, (x) => x.forms[tongue].latin)].map(label), random), limit }, answers: [plain(label(w))], shown: form.text, until: limit ? now + limit : 0, ...rest };
  }
  const letters = [...plain(form.latin).toUpperCase()];
  const extra = find.kind === "chorus" ? 0 : { easy: Math.max(0, 4 - letters.length), medium: 1, hard: 3, expert: 4 }[grade];
  const spare = mixUp([...ALPHABET].filter((c) => !letters.includes(c)), random).slice(0, extra);
  const limit = grade === "expert" && find.kind !== "chorus" ? 30_000 + letters.length * 1500 : undefined;
  let mixed = mixUp([...letters, ...spare], random);
  for (let i = 0; i < 12 && mixed.join("").startsWith(letters.join("")); i++) mixed = mixUp(mixed, random);
  const title = { inscription: "An old inscription", chorus: "A chorus stone", rare: "A rare word" }[find.kind as "inscription" | "chorus" | "rare"];
  return {
    puzzle: {
      ...base, title, text: `Call the letters back in order. In ${name} it means “${w.english}”.`, clue: w.meaning, show: grade === "easy" && form.text !== form.latin ? form.text : undefined,
      hint: grade === "easy" ? `${letters.length} letters, beginning with ${letters[0]}` : `${letters.length} letters`, letters: mixed, length: letters.length, limit,
    },
    answers: [plain(form.latin)], shown: form.text, until: limit ? now + limit : 0, ...rest,
  };
}

export function makePuzzle(id: string, source: string, kind: Puzzle["kind"], island: number, tongue: Tongue, grade: Grade, known: string[], random: Random, now: number): Riddle {
  const name = TONGUES[tongue].name;
  const base = { id, source, kind, tongue: name };
  if (kind === "shrine") {
    const letters = lettersFor(island, tongue);
    const w = word(ISLAND_WORDS[island])!;
    let mixed = mixUp([...letters], random);
    for (let i = 0; i < 8 && mixed.join("") === letters; i++) mixed = mixUp([...letters], random);
    return {
      puzzle: { ...base, title: "The broken word", text: grade === "easy" || grade === "medium" ? `Put the letters back in order. In English it means “${w.english}”.` : "Put the letters back in order.", hint: `${name}, ${letters.length} letters`, letters: mixed, length: letters.length },
      answers: [plain(letters)], shown: w.forms[tongue].text, word: w, grade, until: 0, tries: 0,
    };
  }
  if (kind === "riddle") {
    const fresh = RIDDLES.filter((r) => !known.includes(`riddle:${r.answer}`));
    const r = (fresh.length ? fresh : RIDDLES)[Math.floor(random() * (fresh.length || RIDDLES.length))];
    const w = word(r.answer)!;
    const typed = grade === "hard" || grade === "expert";
    return {
      puzzle: { ...base, title: "A riddle", text: r.text, hint: typed ? "Answer in English, one word" : undefined, options: typed ? undefined : mixUp([w.english, ...others(w, grade === "easy" ? 2 : 3, random, (x) => x.english).map((x) => x.english)], random), limit: grade === "expert" ? LIMIT * 1.6 : undefined },
      answers: [plain(w.english)], shown: w.english, word: w, grade, until: grade === "expert" ? now + LIMIT * 1.6 : 0, tries: 0,
    };
  }
  const w = pick(island, known, tongue, random);
  const form = w.forms[tongue];
  if (kind === "cipher") {
    // Every letter has moved the same number of places along the alphabet.
    const shift = grade === "easy" ? 1 : 2 + Math.floor(random() * 5);
    const coded = [...plain(form.latin)].map((c) => String.fromCharCode(((c.charCodeAt(0) - 97 + shift) % 26) + 97)).join("").toUpperCase();
    const typed = grade !== "easy";
    return {
      puzzle: { ...base, title: "A cipher stone", text: `Each letter was moved ${shift} ${shift === 1 ? "place" : "places"} forward in the alphabet. Move them back to read a ${name} word.`, show: coded, hint: `It means “${w.english}”.`, options: typed ? undefined : mixUp([form.latin, ...others(w, 2, random, (x) => x.forms[tongue].latin).map((x) => x.forms[tongue].latin)], random), limit: grade === "expert" ? LIMIT * 2 : undefined },
      answers: [plain(form.latin), plain(form.text)], shown: form.text, word: w, grade, until: grade === "expert" ? now + LIMIT * 2 : 0, tries: 0,
    };
  }
  const title = kind === "lantern" ? "A dark lantern" : kind === "strongbox" ? "A sealed word" : source === "hz-chest" ? "The sea chest" : "A word lock";
  if (grade === "easy") {
    const label = (x: Word) => (x.forms[tongue].text === x.forms[tongue].latin ? x.forms[tongue].text : `${x.forms[tongue].text} (${x.forms[tongue].latin})`);
    return { puzzle: { ...base, title, text: `Which of these is ${name} for`, show: w.english, options: mixUp([w, ...others(w, 2, random, (x) => x.forms[tongue].latin)].map(label), random) }, answers: [plain(label(w))], shown: form.text, word: w, grade, until: 0, tries: 0 };
  }
  if (grade === "medium")
    return { puzzle: { ...base, title, text: `What does this ${name} word mean?`, show: form.text, hint: form.latin === form.text ? undefined : form.latin, options: mixUp([w, ...others(w, 3, random, (x) => x.english)].map((x) => x.english), random) }, answers: [plain(w.english)], shown: w.english, word: w, grade, until: 0, tries: 0 };
  return {
    puzzle: { ...base, title, text: `Write the ${name} word for`, show: w.english, hint: `${plain(form.latin).length} letters, beginning with ${plain(form.latin)[0].toUpperCase()}. Accents do not matter.`, limit: grade === "expert" ? LIMIT : undefined },
    answers: [plain(form.latin), plain(form.text)], shown: form.text, word: w, grade, until: grade === "expert" ? now + LIMIT : 0, tries: 0,
  };
}
