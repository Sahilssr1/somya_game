import { type Choice, savedChoice, saveChoice } from "@/voyage/quality";

export interface Settings {
  master: number;
  music: number;
  effects: number;
  mute: boolean;
  sensitivity: number;
  invert: boolean;
  /** No camera shake or opening film. */
  still: boolean;
  quality: Choice;
}
const KEY = "lq-pirates";
const base: Settings = { master: 0.75, music: 0.5, effects: 1, mute: false, sensitivity: 1, invert: false, still: false, quality: "auto" };
export function loadSettings(): Settings {
  const calm = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  try {
    return { ...base, still: calm, ...JSON.parse(localStorage.getItem(KEY) ?? "{}"), quality: savedChoice() };
  } catch {
    return { ...base, still: calm };
  }
}
export function storeSettings(s: Settings) {
  saveChoice(s.quality);
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* they last for this visit */
  }
}
