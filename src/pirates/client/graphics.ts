/** Picture settings, and the governor that fits them to the machine by watching how long frames take. */
import type { Quality } from "@/voyage/quality";

export type Preset = "low" | "medium" | "high" | "ultra";
export interface Graphics {
  /** Side of the shadow picture; 0 is off. */
  shadows: 0 | 1024 | 2048 | 4096;
  textures: "small" | "large";
  /** Share of the screen's own pixels. */
  resolution: number;
  /** Samples a pixel. */
  smoothing: 0 | 2 | 4;
  /** 0 plain, 1 sunbeams and focus, 2 adds contact shade and bloom, 3 adds mirrored water. */
  effects: 0 | 1 | 2 | 3;
  /** Share of the full viewing distance, and of the plants. */
  view: number;
}
export const PRESETS: Record<Preset, Graphics> = {
  low: { shadows: 0, textures: "small", resolution: 0.75, smoothing: 0, effects: 0, view: 0.5 },
  medium: { shadows: 1024, textures: "small", resolution: 0.9, smoothing: 2, effects: 1, view: 0.75 },
  high: { shadows: 2048, textures: "large", resolution: 1, smoothing: 4, effects: 2, view: 1 },
  ultra: { shadows: 4096, textures: "large", resolution: 1, smoothing: 4, effects: 3, view: 1.3 },
};
export const PRESET_TEXT: Record<Preset, string> = { low: "Older phones and laptops", medium: "Most phones and laptops", high: "Strong laptops and desktops", ultra: "Powerful graphics cards" };
export const LADDER: Preset[] = ["low", "medium", "high", "ultra"];

const SETTLED = "lq-pirates-settled";
export function remember(p: Preset) {
  try {
    localStorage.setItem(SETTLED, p);
  } catch {
    /* it is measured again next time */
  }
}
/** What the browser tells us is only a hint, so this is merely where the governor starts. */
export function firstGuess(): Preset {
  if (typeof matchMedia === "undefined") return "medium";
  // Where the governor settled last time is worth more than any hint.
  try {
    const last = localStorage.getItem(SETTLED) as Preset | null;
    if (last && LADDER.includes(last)) return last;
  } catch {
    /* storage is blocked */
  }
  const { deviceMemory: memory, hardwareConcurrency: cores } = navigator as Navigator & { deviceMemory?: number };
  return (memory !== undefined && memory <= 4) || (cores ?? 8) <= 4 ? "low" : "medium";
}
/** Screens with very fine pixels are drawn a little coarser: nobody can see the difference, and it costs half. */
export const pixelRatio = (g: Graphics, device: number, scale = 1) => Math.max(0.5, Math.min(device, g.effects >= 2 ? 2 : 1.5) * g.resolution * scale);

/** The parts of the world shared with The Lost Lexicon speak in its terms. */
export function asQuality(g: Graphics): Quality {
  const rich = g.view >= 0.9;
  return {
    level: g.view < 0.6 ? "low" : rich ? "high" : "medium", pixelRatio: 1, shadow: g.shadows, reflections: g.effects >= 3, post: g.effects >= 1, occlusion: g.effects >= 2, bloom: g.effects >= 2,
    oceanRings: g.view < 0.6 ? 90 : rich ? 180 : 130, oceanSpokes: g.view < 0.6 ? 100 : rich ? 210 : 150, terrain: 64, plants: g.view, particles: g.view < 0.6 ? 300 : rich ? 900 : 560, texture: 256,
  };
}

/**
 * Watches frame times and says when to give way or to reach higher. Resolution moves first, because nobody notices a
 * tenth of it; whole presets move only when that is not enough, and a step that failed is not tried again.
 */
export class Governor {
  scale = 1;
  preset: Preset;
  private ceiling = LADDER.length - 1;
  private slow = 0;
  private fast = 0;
  private settle = 2.5;
  private average = 16;
  constructor(
    start: Preset,
    /** With a fixed choice only the resolution may move. */
    private free: boolean,
    private target = 60,
  ) {
    this.preset = start;
  }
  aim(target: number) {
    this.target = target || 60;
  }
  /** Feed every frame. Returns what changed, if anything did. */
  frame(ms: number): "scale" | "preset" | null {
    // A tab that was away, or a stall while loading, says nothing about drawing.
    if (ms > 250) return null;
    const s = ms / 1000;
    if (this.settle > 0) {
      this.settle -= s;
      return null;
    }
    this.average += (ms - this.average) * 0.06;
    const budget = 1000 / this.target;
    this.slow = this.average > budget * 1.22 ? this.slow + s : Math.max(0, this.slow - s);
    this.fast = this.average < budget * 1.07 ? this.fast + s : 0;
    if (this.slow > 1.1) {
      this.slow = this.fast = 0;
      this.settle = 1.2;
      if (this.scale > 0.72) {
        // A heavy frame gives way in one bigger step, a slightly late one in a small step.
        this.scale = Math.max(0.7, this.scale - (this.average > budget * 1.8 ? 0.2 : 0.1));
        return "scale";
      }
      const i = LADDER.indexOf(this.preset);
      if (this.free && i > 0) {
        this.ceiling = i - 1;
        this.preset = LADDER[i - 1];
        this.scale = 1;
        this.settle = 3;
        return "preset";
      }
      if (this.scale > 0.5) {
        this.scale = Math.max(0.5, this.scale - 0.1);
        return "scale";
      }
    }
    if (this.fast > (this.scale < 1 ? 5 : 8)) {
      this.fast = 0;
      if (this.scale < 1) {
        this.scale = Math.min(1, this.scale + 0.1);
        this.settle = 0.8;
        return "scale";
      }
      const i = LADDER.indexOf(this.preset);
      if (this.free && i < Math.min(this.ceiling, 2)) {
        this.preset = LADDER[i + 1];
        this.settle = 3;
        return "preset";
      }
    }
    return null;
  }
}
