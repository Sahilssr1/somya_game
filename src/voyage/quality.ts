export type Level = "low" | "medium" | "high";
export type Choice = Level | "auto";

export interface Quality {
  level: Level;
  pixelRatio: number;
  shadow: number;
  /** Mirror the islands and ships in the sea. */
  reflections: boolean;
  /** Occlusion, sunbeams, focus and grade run in one final pass. */
  post: boolean;
  occlusion: boolean;
  bloom: boolean;
  oceanRings: number;
  oceanSpokes: number;
  terrain: number;
  plants: number;
  particles: number;
  texture: number;
}

const LEVELS: Record<Level, Quality> = {
  low: { level: "low", pixelRatio: 1, shadow: 0, reflections: false, post: false, occlusion: false, bloom: false, oceanRings: 90, oceanSpokes: 96, terrain: 72, plants: 0.35, particles: 260, texture: 256 },
  medium: { level: "medium", pixelRatio: 1.35, shadow: 1024, reflections: false, post: true, occlusion: false, bloom: false, oceanRings: 130, oceanSpokes: 144, terrain: 112, plants: 0.65, particles: 500, texture: 512 },
  high: { level: "high", pixelRatio: 1.75, shadow: 2048, reflections: true, post: true, occlusion: true, bloom: true, oceanRings: 190, oceanSpokes: 220, terrain: 168, plants: 1, particles: 900, texture: 512 },
};

const KEY = "lq-voyage-quality";
export function savedChoice(): Choice {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "low" || v === "medium" || v === "high") return v;
  } catch {
    /* storage is blocked */
  }
  return "auto";
}
export function saveChoice(choice: Choice) {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    /* the choice lasts for this visit */
  }
}

export function detect(): Level {
  const touch = matchMedia("(pointer: coarse)").matches;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (memory <= 3 || cores <= 3) return "low";
  if (touch) return memory >= 6 ? "medium" : "low";
  return memory >= 8 && cores >= 8 ? "high" : "medium";
}

export function qualityFor(choice: Choice): Quality {
  const q = { ...LEVELS[choice === "auto" ? detect() : choice] };
  q.pixelRatio = Math.min(q.pixelRatio, devicePixelRatio || 1);
  return q;
}
