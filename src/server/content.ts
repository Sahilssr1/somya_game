/** The shape of every puzzle. Used by the seed files, the tests and the admin editor alike. */
import { z } from "zod";
import languages from "@content/languages.json";
import { DIFFICULTIES, type Difficulty, type Mode } from "@/lib/types";

export interface Language {
  id: string;
  name: string;
  native: string;
  family: string;
  branch: string;
  script: string;
  order: string;
  lat: number;
  lng: number;
  region: string;
  guessable: boolean;
}

export const LANGUAGES = languages as Language[];
const byId = new Map(LANGUAGES.map((l) => [l.id, l]));
export function language(id: string): Language {
  const found = byId.get(id);
  if (!found) throw new Error(`Unknown language: ${id}`);
  return found;
}

const text = (max: number) => z.string().trim().min(1).max(max);
const languageId = z.string().refine((id) => byId.has(id), "Unknown language id. See content/languages.json.");
const guessableId = languageId.refine((id) => byId.get(id)?.guessable, "Players cannot pick this language, so it cannot be an answer.");
const distinct = (values: string[]) => new Set(values.map((v) => v.toLowerCase())).size === values.length;

export const wordSchema = z.object({
  word: z.string().regex(/^[a-z]{4,7}$/, "Use 4 to 7 lowercase letters, a to z."),
  language: languageId,
  native: text(60),
  pronunciation: text(120),
  clue: text(160),
  meaning: text(200),
  origin: text(320),
  culture: text(400),
});

export const explorerSchema = z.object({
  phrase: text(160),
  language: guessableId,
  romanization: z.string().max(200),
  translation: text(200),
  pronunciation: text(200),
  hint: text(240),
  culture: text(400),
});

export const lostSchema = z
  .object({
    literal: text(160),
    original: text(160),
    romanization: z.string().max(200),
    language: guessableId,
    meaning: text(160),
    distractors: z.array(text(160)).length(4),
    clues: z.array(text(200)).length(3),
    pronunciation: text(200),
    culture: text(400),
  })
  .refine((d) => distinct([d.meaning, ...d.distractors]), "The meaning and the wrong options must all differ.");

export const questionSchema = z
  .object({
    prompt: text(240),
    language: languageId,
    phrase: text(120),
    translation: text(160),
    pronunciation: text(160),
    answer: text(120),
    distractors: z.array(text(120)).length(3),
    explanation: text(400),
  })
  .refine((q) => distinct([q.answer, ...q.distractors]), "The answer and the wrong options must all differ.");

export const caseSchema = z.object({ title: text(60), questions: z.array(questionSchema).length(5) });

export type WordData = z.infer<typeof wordSchema>;
export type ExplorerData = z.infer<typeof explorerSchema>;
export type LostData = z.infer<typeof lostSchema>;
export type CaseData = z.infer<typeof caseSchema>;

export const DATA_SCHEMAS = {
  lingoword: wordSchema,
  "language-explorer": explorerSchema,
  "lost-in-translation": lostSchema,
  "phrase-detective": caseSchema,
} satisfies Record<Mode, z.ZodType>;

export const puzzleMetaSchema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{2,79}$/, "Use lowercase letters, numbers and hyphens."),
  difficulty: z.enum(DIFFICULTIES),
  /** "daily" puzzles stay secret until their day. "practice" puzzles are open at once. */
  pool: z.enum(["daily", "practice"]),
});

export interface PuzzleRow {
  id: string;
  slug: string;
  mode: Mode;
  difficulty: Difficulty;
  pool: "daily" | "practice";
  status: "published" | "draft" | "retired";
  reviewed: boolean;
  data: unknown;
}

/** "Finnish belongs to the Finnic branch of the Uralic family..." */
export function languageNote(l: Language): string {
  const family =
    l.family === "Language isolate"
      ? `${l.name} is a language isolate, with no proven relatives.`
      : l.family === l.branch || l.branch === l.name
        ? `${l.name} belongs to the ${l.family} family.`
        : `${l.name} belongs to the ${l.branch} branch of the ${l.family} family.`;
  const script = l.script === "No native script" ? "It had no script of its own before colonisation." : `Script: ${l.script}.`;
  return `${family} Heartland: ${l.region}. ${script}`;
}
