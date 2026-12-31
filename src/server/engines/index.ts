import type { Mode } from "@/lib/types";
import { detective } from "./detective";
import { explorer } from "./explorer";
import { lingoword } from "./lingoword";
import { lost } from "./lost";
import type { Engine } from "./shared";

// Content is checked against each mode's schema before it is stored, so the types can be erased here.
export const ENGINES = {
  lingoword,
  "language-explorer": explorer,
  "lost-in-translation": lost,
  "phrase-detective": detective,
} as unknown as Record<Mode, Engine<unknown, unknown>>;

export { GameError } from "./shared";
