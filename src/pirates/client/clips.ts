/** Motion clips, unpacked from public/pirates/clips.bin. See scripts/pirate-assets.ts for how they were made. */
import { file } from "./files";
export const JOINTS = ["hips", "spine", "chest", "head", "armL", "foreL", "handL", "armR", "foreR", "handR", "legL", "shinL", "footL", "legR", "shinR", "footR", "blade"] as const;
export type JointName = (typeof JOINTS)[number];
export const J = Object.fromEntries(JOINTS.map((j, i) => [j, i])) as Record<JointName, number>;
/** A turn for every joint, then how far the hips have moved. */
export type Pose = Float32Array;
export const POSE = JOINTS.length * 4 + 3;
export const newPose = (): Pose => {
  const p = new Float32Array(POSE);
  for (let i = 0; i < JOINTS.length; i++) p[i * 4 + 3] = 1;
  return p;
};

export type ClipName =
  | "cutRight" | "cutLeft" | "thrust" | "chop" | "heavy" | "sweep" | "spin" | "leap" | "block" | "blocked" | "bash" | "kick" | "aim" | "shoot" | "reload" | "summon" | "cast" | "raise" | "hitFront" | "hitSide" | "dieBack" | "dieKnees"
  | "pickUp" | "interact" | "drink" | "idleA" | "idleB" | "dodgeBack" | "dodgeForward" | "dodgeLeft" | "dodgeRight" | "jumpStart" | "jumpIdle" | "jumpLand" | "run" | "walk" | "cheer" | "wave" | "getUp" | "sit" | "dig" | "unlock" | "slam" | "bigSwing" | "combo" | "bigKick" | "bigDie" | "bigHit";
export interface Clip {
  name: ClipName;
  frames: number;
  seconds: number;
  data: Int16Array;
}
let clips: Map<ClipName, Clip> | null = null;
export function unpackClips(b: ArrayBuffer) {
  const size = new DataView(b).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, size))) as { fps: number; joints: string[]; clips: { name: ClipName; frames: number; offset: number }[] };
  if (head.joints.join() !== JOINTS.join()) throw new Error("The clips were made for another skeleton");
  clips = new Map(head.clips.map((c) => [c.name, { name: c.name, frames: c.frames, seconds: (c.frames - 1) / head.fps, data: new Int16Array(b, 4 + size + c.offset, c.frames * POSE) }]));
}
let loading: Promise<void> | null = null;
export const loadClips = () =>
  (loading ??= fetch(file("clips.bin"))
    .then((r) => r.arrayBuffer())
    .then(unpackClips)
    .catch((e) => {
      loading = null;
      throw e;
    }));
export const clip = (name: ClipName): Clip => clips!.get(name)!;

/** Reads a clip at a moment into `out`. */
export function sample(c: Clip, seconds: number, loop: boolean, out: Pose) {
  let f = (seconds / c.seconds) * (c.frames - 1);
  f = loop ? ((f % (c.frames - 1)) + (c.frames - 1)) % (c.frames - 1) : Math.min(c.frames - 1, Math.max(0, f));
  const a = Math.min(c.frames - 2, Math.floor(f));
  const t = f - a;
  const { data } = c;
  let i = a * POSE;
  let k = i + POSE;
  for (let j = 0; j < JOINTS.length * 4; j += 4, i += 4, k += 4) {
    const same = data[i] * data[k] + data[i + 1] * data[k + 1] + data[i + 2] * data[k + 2] + data[i + 3] * data[k + 3] < 0 ? -1 : 1;
    let l = 0;
    for (let n = 0; n < 4; n++) {
      const v = (data[i + n] * (1 - t) + data[k + n] * t * same) / 32767;
      out[j + n] = v;
      l += v * v;
    }
    l = 1 / Math.sqrt(l);
    for (let n = 0; n < 4; n++) out[j + n] *= l;
  }
  for (let n = 0; n < 3; n++) out[JOINTS.length * 4 + n] = (data[i + n] * (1 - t) + data[k + n] * t) / 8191;
}
/** Moves `a` towards `b`, for the joints from `first` on. `t` may differ between upper and lower body. */
export function mixPose(a: Pose, b: Pose, t: number, mask?: readonly number[]) {
  if (t <= 0) return;
  for (let j = 0; j < JOINTS.length; j++) {
    const w = mask ? t * mask[j] : t;
    if (w <= 0) continue;
    const i = j * 4;
    const same = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3] < 0 ? -1 : 1;
    let l = 0;
    for (let n = 0; n < 4; n++) {
      const v = a[i + n] * (1 - w) + b[i + n] * same * w;
      a[i + n] = v;
      l += v * v;
    }
    l = 1 / Math.sqrt(l || 1);
    for (let n = 0; n < 4; n++) a[i + n] *= l;
  }
  const w = mask ? t * mask[0] : t;
  for (let n = JOINTS.length * 4; n < POSE; n++) a[n] += (b[n] - a[n]) * w;
}
/** Lets the arms and back act while the legs carry on walking. */
export const UPPER = JOINTS.map((j) => (/^(hips|leg|shin|foot)/.test(j) ? 0 : 1));
