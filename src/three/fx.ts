/**
 * The realism passes, each behind a flag so it can be compared or cut. For a before/after pair run
 * localStorage.setItem("lq-fx", "none") or a list such as "surfaces,light", then reload.
 */
const PASSES = ["noise", "normals", "roughness", "contact", "sky", "shadows", "wax", "particles", "beams", "grade"] as const;
type Pass = (typeof PASSES)[number];
const GROUPS: Record<string, Pass[]> = {
  surfaces: ["noise", "normals", "roughness", "contact"],
  light: ["sky", "shadows"],
  air: ["wax", "particles", "beams"],
  camera: ["grade"],
};

export function readFx(): Record<Pass, boolean> {
  let chosen: string | null = null;
  try {
    chosen = localStorage.getItem("lq-fx");
  } catch {
    /* storage is blocked: use every pass */
  }
  const on = new Set<string>(chosen === null ? PASSES : chosen.split(",").flatMap((name) => GROUPS[name] ?? [name]));
  return Object.fromEntries(PASSES.map((p) => [p, on.has(p)])) as Record<Pass, boolean>;
}
