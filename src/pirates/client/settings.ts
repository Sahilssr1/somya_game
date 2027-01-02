import { firstGuess, type Graphics, type Preset, PRESETS } from "./graphics";

export interface Settings {
  master: number;
  music: number;
  effects: number;
  mute: boolean;
  sensitivity: number;
  invert: boolean;
  /** A click takes hold of the mouse. Off, the cursor stays free for the buttons on screen. */
  capture: boolean;
  /** No camera shake or opening film. */
  still: boolean;
  /** "auto" measures and adjusts; "custom" uses `graphics` as it stands. */
  preset: Preset | "auto" | "custom";
  graphics: Graphics;
  /** Frames a second to aim for; 0 is as many as the screen can show. */
  fps: 0 | 30 | 60;
  /** Left-handed controls on touch screens, and their size. */
  lefty: boolean;
  controls: number;
}
const KEY = "lq-pirates";
const base: Settings = { master: 0.75, music: 0.5, effects: 1, mute: false, sensitivity: 1, invert: false, capture: false, still: false, preset: "auto", graphics: PRESETS.medium, fps: 0, lefty: false, controls: 1 };
export function loadSettings(): Settings {
  const calm = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let saved: Partial<Settings> = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    /* storage is blocked or damaged */
  }
  const s = { ...base, still: calm, ...saved };
  s.graphics = s.preset === "custom" ? { ...PRESETS.medium, ...saved.graphics } : PRESETS[s.preset === "auto" ? firstGuess() : s.preset];
  return s;
}
export function storeSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* they last for this visit */
  }
}
