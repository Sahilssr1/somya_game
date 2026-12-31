import type { Mode } from "@/lib/types";

export interface Field {
  key: string;
  label: string;
  help?: string;
  long?: boolean;
  /** Edited as one entry per line. */
  lines?: number;
  language?: boolean;
}

const common = {
  language: { key: "language", label: "Language", language: true },
  romanization: { key: "romanization", label: "Romanisation", help: "Leave empty for languages in the Latin alphabet." },
  pronunciation: { key: "pronunciation", label: "Pronunciation", help: "Plain syllables, with the stress in capitals: KAR-muh" },
  culture: { key: "culture", label: "Cultural note", long: true },
} satisfies Record<string, Field>;

export const FIELDS: Record<Exclude<Mode, "phrase-detective">, Field[]> = {
  lingoword: [
    { key: "word", label: "Answer", help: "4 to 7 lowercase letters" },
    common.language,
    { key: "native", label: "Word in its original script" },
    common.pronunciation,
    { key: "clue", label: "Clue", help: "Must not contain the answer" },
    { key: "meaning", label: "Meaning" },
    { key: "origin", label: "Origin", long: true },
    common.culture,
  ],
  "language-explorer": [
    { key: "phrase", label: "Phrase in its own script" },
    common.language,
    common.romanization,
    { key: "translation", label: "Translation" },
    common.pronunciation,
    { key: "hint", label: "Hint about the language", long: true, help: "Must not name the language" },
    common.culture,
  ],
  "lost-in-translation": [
    { key: "literal", label: "Word-for-word translation" },
    { key: "original", label: "Original idiom" },
    common.language,
    common.romanization,
    { key: "meaning", label: "Real meaning" },
    { key: "distractors", label: "Four wrong meanings", lines: 4, help: "One per line" },
    { key: "clues", label: "Three clues", lines: 3, help: "One per line, vague to clear. Do not name the language." },
    common.pronunciation,
    common.culture,
  ],
};

export const QUESTION_FIELDS: Field[] = [
  { key: "prompt", label: "Question", long: true },
  { key: "answer", label: "Correct answer" },
  { key: "distractors", label: "Three wrong answers", lines: 3, help: "One per line" },
  common.language,
  { key: "phrase", label: "Phrase in its own script" },
  { key: "translation", label: "Translation" },
  common.pronunciation,
  { key: "explanation", label: "Explanation", long: true },
];

export type Data = Record<string, unknown>;
const blank = (fields: Field[]): Data => Object.fromEntries(fields.map((f) => [f.key, f.lines ? [] : ""]));
export const emptyData = (mode: Mode): Data =>
  mode === "phrase-detective" ? { title: "", questions: Array.from({ length: 5 }, () => blank(QUESTION_FIELDS)) } : blank(FIELDS[mode]);
