"use client";
/** Small synthesised sounds, so there are no audio files to download. */
import { useSyncExternalStore } from "react";

const KEY = "lq-sound";
let context: AudioContext | null = null;
const listeners = new Set<() => void>();

function enabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSound(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode: the choice lasts for this page only */
  }
  listeners.forEach((l) => l());
}

export function useSoundSetting() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    enabled,
    () => true,
  );
}

function note(frequency: number, at: number, length: number, volume: number, type: OscillatorType = "sine") {
  if (!context) return;
  const start = context.currentTime + at;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + length);
}

const SOUNDS = {
  key: () => note(520, 0, 0.05, 0.025, "triangle"),
  tile: () => note(340, 0, 0.09, 0.04, "triangle"),
  hint: () => (note(660, 0, 0.18, 0.04), note(880, 0.07, 0.2, 0.03)),
  right: () => (note(587, 0, 0.22, 0.05), note(880, 0.09, 0.3, 0.05)),
  wrong: () => (note(220, 0, 0.16, 0.05, "triangle"), note(185, 0.09, 0.22, 0.05, "triangle")),
  win: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.11, 0.5, 0.05)),
  lose: () => [392, 330, 262].forEach((f, i) => note(f, i * 0.16, 0.45, 0.045)),
  tick: () => note(980, 0, 0.04, 0.03, "square"),
};

export function play(name: keyof typeof SOUNDS) {
  if (typeof window === "undefined" || !enabled()) return;
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume();
    SOUNDS[name]();
  } catch {
    /* no audio device: play on in silence */
  }
}
