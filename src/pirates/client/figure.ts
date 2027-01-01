/**
 * Moves a body. Three things are laid over one another: legs that step at exactly the speed of travel, a motion clip for
 * whatever the person is doing, and springs for everything that should lag, sink or flinch.
 */
import { type Bone, Euler, type Object3D, Quaternion, type SkinnedMesh, Vector3 } from "three";
import type { Materials } from "@/voyage/materials";
import { clamp, smooth } from "@/voyage/noise";
import { ANKLE, BONE, type Look, makeBody, REST, SHIN, THIGH } from "./body";
import { clip, type Clip, type ClipName, J, JOINTS, mixPose, newPose, type Pose, sample, UPPER } from "./clips";
import type { Surfaces } from "./surfaces";

export type Mode = "ground" | "air" | "swim" | "climb";
interface Play {
  clip: Clip;
  time: number;
  rate: number;
  loop: boolean;
  /** Stays on the last frame instead of going back to standing. */
  hold: boolean;
  /** Where in the clip it stops, in seconds. */
  end: number;
  legs: boolean;
  out: number;
}
export interface PlayOptions {
  /** Seconds the whole clip should take; its own length if missing. */
  seconds?: number;
  fade?: number;
  loop?: boolean;
  hold?: boolean;
  from?: number;
  to?: number;
  /** Whether the clip may move the legs. Left alone, it does so only while standing. */
  legs?: boolean;
  /** Seconds to settle back at the end. */
  out?: number;
}

const e = new Euler();
const q = new Quaternion();
const qa = new Quaternion();
const qb = new Quaternion();
const qc = new Quaternion();
const qh = new Quaternion();
const v = new Vector3();
const hip = new Vector3();
const knee = new Vector3();
const way = new Vector3();
const pole = new Vector3();
const X = new Vector3();
const Y = new Vector3();
const Z = new Vector3();
const scratch = newPose();
const layer = newPose();
const ALL = JOINTS.map(() => 1);

function put(p: Pose, joint: number, x: number, y: number, z: number) {
  q.setFromEuler(e.set(x, y, z));
  p[joint * 4] = q.x;
  p[joint * 4 + 1] = q.y;
  p[joint * 4 + 2] = q.z;
  p[joint * 4 + 3] = q.w;
}
function set(p: Pose, joint: number, r: Quaternion) {
  p[joint * 4] = r.x;
  p[joint * 4 + 1] = r.y;
  p[joint * 4 + 2] = r.z;
  p[joint * 4 + 3] = r.w;
}
const get = (p: Pose, joint: number, out: Quaternion) => out.set(p[joint * 4], p[joint * 4 + 1], p[joint * 4 + 2], p[joint * 4 + 3]);
const HIPS = JOINTS.length * 4;
/** A turn whose -Y runs along `dir`, with Z as near to `front` as it can be. */
function limb(dir: Vector3, front: Vector3, out: Quaternion) {
  Y.copy(dir).negate();
  Z.copy(front).addScaledVector(Y, -front.dot(Y)).normalize();
  X.crossVectors(Y, Z);
  const [m00, m01, m02, m10, m11, m12, m20, m21, m22] = [X.x, Y.x, Z.x, X.y, Y.y, Z.y, X.z, Y.z, Z.z];
  const t = m00 + m11 + m22;
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1);
    return out.set((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s);
  }
  if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    return out.set(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s);
  }
  if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    return out.set((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s);
  }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
  return out.set((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s);
}

class Spring {
  x = 0;
  v = 0;
  constructor(
    private k: number,
    private damping: number,
  ) {}
  step(goal: number, delta: number) {
    // Small steps keep a stiff spring steady at any frame rate.
    for (let left = delta; left > 0; left -= 0.012) {
      const d = Math.min(0.012, left);
      this.v += ((goal - this.x) * this.k - this.v * this.damping) * d;
      this.x += this.v * d;
    }
    return this.x;
  }
}

export class Figure {
  readonly root: Object3D;
  readonly mesh: SkinnedMesh;
  private bones: Bone[];
  private pose = newPose();
  private old = newPose();
  private fading = 1;
  private fade = 0.15;
  private act: Play | null = null;
  private stride = Math.random();
  private seed = Math.random() * 40;
  private legShare = 1;

  /** Metres a second over the ground, and the way of travel compared with the way faced. */
  speed = 0;
  heading = 0;
  mode: Mode = "ground";
  /** 0 to 1: sword up, knees bent, eyes on the enemy. */
  ready = 0;
  /** Guard held high. */
  guarding = false;
  /** Height of the ground at a spot, when feet should find it. */
  ground: ((x: number, z: number) => number) | null = null;
  /** Something to look at. */
  eyes: Vector3 | null = null;
  anger = 0;
  talking = false;

  private going = 0;
  private alert = 0;
  private guard = 0;
  private turnSpeed = 0;
  private lastYaw = 0;
  private sink = new Spring(160, 17);
  private lean = new Spring(70, 14);
  private bank = new Spring(70, 14);
  private tailX = new Spring(60, 8);
  private tailZ = new Spring(60, 8);
  private flinchX = new Spring(190, 17);
  private flinchZ = new Spring(190, 17);
  private flinchY = new Spring(150, 16);
  private lookY = 0;
  private lookX = 0;
  private footL = 0;
  private footR = 0;
  private lastSpeed = 0;
  private swim = 0;
  private air = 0;
  private climb = 0;
  private armed = true;
  private sheathed = 0;

  constructor(
    m: Materials,
    s: Surfaces | null,
    readonly look: Look,
    readonly scale = 1,
  ) {
    const { mesh, bones } = makeBody(m, s, look);
    this.mesh = mesh;
    this.bones = bones;
    this.root = mesh;
    this.root.scale.setScalar(scale);
    this.armed = look.arm !== "none";
  }

  // ------------------------------------------------------------ Doing things

  play(name: ClipName, o: PlayOptions = {}) {
    const c = clip(name);
    const from = o.from ?? 0;
    const end = Math.min(o.to ?? c.seconds, c.seconds);
    this.cut(o.fade ?? 0.12);
    this.act = { clip: c, time: from, rate: o.seconds ? (end - from) / o.seconds : 1, loop: o.loop ?? false, hold: o.hold ?? false, end, legs: o.legs ?? this.going < 0.35, out: o.out ?? 0.22 };
  }
  /** Goes back to standing, or to whatever the legs are doing. */
  stop(fade = 0.2) {
    if (!this.act) return;
    this.cut(fade);
    this.act = null;
  }
  get playing(): ClipName | null {
    return this.act?.clip.name ?? null;
  }
  private cut(fade: number) {
    this.old.set(this.pose);
    this.fading = 0;
    this.fade = Math.max(0.001, fade);
  }
  /** Knocked by something coming from `from`, an angle compared with the way faced. */
  flinch(from: number, power: number) {
    this.flinchX.v -= Math.cos(from) * power * 5.2;
    this.flinchZ.v += Math.sin(from) * power * 5.2;
    this.flinchY.v += (Math.sin(from) * 0.6 + (Math.random() - 0.5)) * power * 3.4;
    this.sink.v -= power * 0.55;
  }
  /** Knees give when the ground arrives. */
  land(fall: number) {
    this.sink.v -= Math.min(3.6, fall * 0.42);
  }
  sheathe(away: boolean) {
    this.sheathed = away || !this.armed ? 1 : 0;
  }
  shadow(on: boolean) {
    this.mesh.castShadow = on;
  }

  // ------------------------------------------------------------ Every frame

  /** `near` false leaves out what nobody can see from far away. */
  update(delta: number, time: number, near = true) {
    const p = this.pose;
    const yaw = this.root.rotation.y;
    const turned = Math.atan2(Math.sin(yaw - this.lastYaw), Math.cos(yaw - this.lastYaw));
    this.lastYaw = yaw;
    this.turnSpeed += (turned / Math.max(delta, 0.001) - this.turnSpeed) * (1 - Math.exp(-delta * 10));
    const ease = (rate: number) => 1 - Math.exp(-delta * rate);
    this.alert += (this.ready - this.alert) * ease(7);
    this.guard += ((this.guarding ? 1 : 0) - this.guard) * ease(18);
    this.swim += ((this.mode === "swim" ? 1 : 0) - this.swim) * ease(7);
    this.air += ((this.mode === "air" ? 1 : 0) - this.air) * ease(this.mode === "air" ? 16 : 11);
    this.climb += ((this.mode === "climb" ? 1 : 0) - this.climb) * ease(10);
    // Turning on the spot shuffles the feet instead of skating on them.
    const pace = Math.max(this.speed / this.scale, Math.min(1.1, Math.abs(this.turnSpeed) * 0.22));
    this.going += (smooth(0.08, 0.75, pace) - this.going) * ease(12);

    this.step(p, delta, time, pace, near);

    const a = this.act;
    if (a) {
      a.time += delta * a.rate;
      const left = a.end - a.time;
      if (!a.loop && left <= 0 && !a.hold) this.stop(a.out);
      else {
        sample(a.clip, a.loop ? a.time : Math.min(a.time, a.end), a.loop, layer);
        this.legShare += ((a.legs && this.going < 0.5 && !this.swim ? 1 : 0) - this.legShare) * ease(10);
        if (this.legShare > 0.99) mixPose(p, layer, 1, ALL);
        else {
          mixPose(p, layer, 1, UPPER);
          if (this.legShare > 0.01) mixPose(p, layer, this.legShare, LOWER);
        }
      }
    }
    if (this.fading < 1) {
      this.fading = Math.min(1, this.fading + delta / this.fade);
      const t = this.fading * this.fading * (3 - 2 * this.fading);
      scratch.set(this.old);
      mixPose(scratch, p, t);
      p.set(scratch);
    }
    this.dress(p, delta, time, near);
  }

  /** Standing, walking, running, falling, swimming and climbing. */
  private step(p: Pose, delta: number, time: number, pace: number, near: boolean) {
    const t = time + this.seed;
    const go = this.going;
    const run = smooth(2.5, 4.1, pace);
    const fast = smooth(4.6, 7, pace);
    const period = 1.06 - run * 0.34 - fast * 0.1;
    this.stride = (this.stride + (delta / period) * (pace > 0.05 ? 1 : 0)) % 1;
    const duty = 0.62 - run * 0.27 - fast * 0.05;
    const reach = Math.min(1.25, pace * period * duty);
    const phase = this.stride * Math.PI * 2;
    const back = Math.cos(this.heading) < -0.2;

    // ---- The trunk ----
    const breath = Math.sin(t * 1.65);
    const shift = Math.sin(t * 0.37) * (1 - go);
    const gain = (this.speed - this.lastSpeed) / Math.max(delta, 0.001);
    this.lastSpeed += (this.speed - this.lastSpeed) * (1 - Math.exp(-delta * 8));
    const lean = this.lean.step((back ? -0.05 : 0.035 * go + run * 0.12 + fast * 0.1) + clamp(gain * 0.012, -0.16, 0.16), delta);
    const bank = this.bank.step(clamp(-this.turnSpeed * 0.035 * go, -0.2, 0.2), delta);
    const sink = this.sink.step(0, delta);
    const bob = go * (Math.cos(phase * 2 + (run > 0.5 ? 0.5 : Math.PI)) * (0.016 + run * 0.022) - 0.018 - run * 0.045);
    const crouch = this.alert * 0.055 + this.guard * 0.05;
    const sway = Math.sin(phase) * go;
    put(p, J.hips, lean * 0.45 + this.alert * 0.03, sway * (0.1 + run * 0.06) + this.alert * -0.28 * (1 - go), -sway * (0.03 - run * 0.01) + bank + shift * 0.035);
    p[HIPS] = (-sway * 0.02 * (1 - run) + shift * 0.022) / (THIGH + SHIN);
    p[HIPS + 1] = (bob + sink * 0.16 - crouch - 0.012) / (THIGH + SHIN);
    p[HIPS + 2] = 0;
    put(p, J.spine, lean * 0.35 + breath * 0.008, -sway * (0.1 + run * 0.07), sway * 0.025 - bank * 0.4 - shift * 0.03);
    put(p, J.chest, lean * 0.2 + breath * 0.016 + this.alert * 0.05, -sway * (0.1 + run * 0.1) + this.alert * 0.12 * (1 - go), sway * 0.012 - shift * 0.02);
    put(p, J.head, -lean * 0.75 + Math.sin(t * 0.6) * 0.02 * (1 - go), sway * (0.1 + run * 0.1) + this.alert * 0.16 * (1 - go) + Math.sin(t * 0.43) * 0.09 * (1 - go) * (1 - this.alert), -bank * 0.5 + Math.sin(t * 0.51) * 0.02);

    // ---- Arms ----
    const swing = Math.sin(phase) * go * (back ? -0.6 : 1);
    const big = 0.34 + run * 0.5 + fast * 0.22;
    const free = 1 - this.alert * 0.7;
    put(p, J.armL, swing * big + 0.04 - run * 0.1 * go + breath * 0.008, 0, 0.13 + run * 0.06 * go);
    put(p, J.foreL, -0.24 - run * 1.15 * go - Math.max(0, -swing) * 0.3, 0, run * -0.12 * go);
    put(p, J.handL, -0.08, 0, 0);
    // The sword arm swings less, and keeps the point away from the legs.
    put(p, J.armR, -swing * big * 0.55 * free + 0.1 * go - this.alert * 0.42, this.alert * -0.1, -0.16 - run * 0.1 * go - this.alert * 0.16);
    put(p, J.foreR, -0.32 - run * 0.55 * go * free - this.alert * 0.95, 0, 0);
    put(p, J.handR, -0.05, 0, 0);
    put(p, J.blade, 1.72 - run * 0.15 * go - this.alert * 0.62, 0, 0.1 + this.alert * 0.16);
    if (this.guard > 0.01) {
      scratch.set(p);
      put(scratch, J.armR, -1.15, 0.45, -0.1);
      put(scratch, J.foreR, -1.3, 0, 0.25);
      put(scratch, J.handR, 0.1, 0, 0);
      put(scratch, J.blade, 0.5, 0, 1.25);
      put(scratch, J.armL, -0.75, -0.3, 0.3);
      put(scratch, J.foreL, -1.5, 0, 0);
      put(scratch, J.chest, 0.06, 0.18, 0);
      mixPose(p, scratch, this.guard, UPPER);
    }

    // ---- Legs ----
    const cos = Math.cos(this.heading);
    const sin = Math.sin(this.heading);
    for (const side of [1, -1] as const) {
      const f = (this.stride + (side > 0 ? 0 : 0.5)) % 1;
      const wide = 0.1 + this.alert * 0.055 * (1 - go) - run * 0.045 * go;
      // Standing: one foot a little ahead, more so with a sword up.
      const sz = side * (0.03 + this.alert * 0.17);
      let along: number;
      let up = 0;
      let pitch = 0;
      if (f < duty) {
        const s = f / duty;
        along = (0.5 - s) * reach;
        pitch = (1 - smooth(0, 0.16, s)) * 0.3 * (1 - run * 0.7) - smooth(0.62, 1, s) * (0.5 + run * 0.35);
        up = smooth(0.62, 1, s) * (0.055 + run * 0.045);
      } else {
        const s = (f - duty) / (1 - duty);
        const glide = s * s * (3 - 2 * s);
        along = (glide - 0.5) * reach - Math.sin(s * Math.PI) * run * 0.12 * (1 - s);
        up = Math.sin(Math.PI * s ** (0.82 - run * 0.12)) * (0.1 + run * 0.24 + fast * 0.12) + (1 - s) * (0.055 + run * 0.045);
        pitch = -(0.5 + run * 0.75) * (1 - smooth(0, 0.72, s)) + 0.3 * smooth(0.6, 1, s);
      }
      const tx = side * wide + sin * along * go;
      const tz = sz * (1 - go) + cos * along * go - run * 0.03 * go;
      let floor = 0;
      if (this.ground && near && this.mode === "ground") {
        const c = Math.cos(this.root.rotation.y);
        const s = Math.sin(this.root.rotation.y);
        const k = this.scale;
        floor = clamp((this.ground(this.root.position.x + (tx * c + tz * s) * k, this.root.position.z + (tz * c - tx * s) * k) - this.root.position.y) / k, -0.42, 0.42);
      }
      const before = side > 0 ? this.footL : this.footR;
      const settled = before + (floor - before) * (1 - Math.exp(-delta * 22));
      if (side > 0) this.footL = settled;
      else this.footR = settled;
      this.leg(p, side, tx, ANKLE + up * go + settled, tz, pitch * go * (back ? -0.5 : 1), side * (0.1 + this.alert * 0.16));
    }

    if (this.air > 0.01) {
      sample(clip("jumpIdle"), t, true, scratch);
      mixPose(p, scratch, this.air * 0.72);
    }
    if (this.swim > 0.01) {
      const a = t * (2.4 + Math.min(2.6, pace) * 0.9);
      const s = Math.sin(a);
      const stroke = smooth(0.2, 1.2, pace);
      scratch.set(p);
      // Treading water while still, a crawl while moving.
      put(scratch, J.hips, 0.15 + stroke * 1.12, 0, s * 0.14 * stroke);
      put(scratch, J.spine, 0.02, s * 0.14 * stroke, 0);
      put(scratch, J.chest, -0.05 * stroke, s * 0.16 * stroke, 0);
      put(scratch, J.head, -0.1 - 0.75 * stroke, -s * 0.22 * stroke, 0);
      for (const side of [1, -1] as const) {
        const k = side > 0 ? s : -s;
        const c = side > 0 ? Math.cos(a) : -Math.cos(a);
        put(scratch, side > 0 ? J.armL : J.armR, (-0.7 + Math.cos(a * 0.8 + side) * 0.25) * (1 - stroke) + (-1.9 - k * 1.25) * stroke, 0, side * (0.75 * (1 - stroke) + (0.22 + Math.max(0, c) * 0.35) * stroke));
        put(scratch, side > 0 ? J.foreL : J.foreR, -0.5 - Math.max(0, c) * 0.7 * stroke, 0, 0);
        const kick = Math.sin(a * 2 + (side > 0 ? 0 : Math.PI));
        put(scratch, side > 0 ? J.legL : J.legR, -0.25 * (1 - stroke) + kick * (0.28 + stroke * 0.06), 0, side * 0.07);
        put(scratch, side > 0 ? J.shinL : J.shinR, 0.5 * (1 - stroke) + 0.22 + Math.max(0, kick) * 0.25, 0, 0);
        put(scratch, side > 0 ? J.footL : J.footR, 0.75, 0, 0);
      }
      scratch[HIPS + 1] = (-0.05 + Math.sin(a) * 0.012) / 0.8;
      mixPose(p, scratch, this.swim);
    }
    if (this.climb > 0.01) {
      const a = this.stride * Math.PI * 2;
      scratch.set(p);
      put(scratch, J.hips, 0.12, Math.sin(a) * 0.1, Math.sin(a) * 0.06);
      put(scratch, J.chest, 0.05, 0, 0);
      put(scratch, J.head, -0.4, 0, 0);
      for (const side of [1, -1] as const) {
        const k = Math.sin(a + (side > 0 ? 0 : Math.PI));
        put(scratch, side > 0 ? J.armL : J.armR, -2.25 - k * 0.45, 0, side * 0.12);
        put(scratch, side > 0 ? J.foreL : J.foreR, -0.85 + k * 0.5, 0, 0);
        put(scratch, side > 0 ? J.legL : J.legR, -0.95 + k * 0.5, 0, side * 0.1);
        put(scratch, side > 0 ? J.shinL : J.shinR, 1.35 - k * 0.5, 0, 0);
      }
      mixPose(p, scratch, this.climb);
    }
  }

  /** Bends hip and knee so that the ankle stands at a given spot. */
  private leg(p: Pose, side: 1 | -1, x: number, y: number, z: number, pitch: number, out: number) {
    const [jl, js, jf, bone] = side > 0 ? [J.legL, J.shinL, J.footL, BONE.legL] : [J.legR, J.shinR, J.footR, BONE.legR];
    get(p, J.hips, qh);
    hip.copy(REST[bone]).sub(REST[0]).applyQuaternion(qh);
    hip.x += p[HIPS] * 0.815;
    hip.y += REST[0].y + p[HIPS + 1] * 0.815;
    hip.z += p[HIPS + 2] * 0.815;
    way.set(x, y, z).sub(hip);
    const far = THIGH + SHIN - 0.003;
    let d = way.length();
    if (d > far) {
      way.multiplyScalar(far / d);
      d = far;
    }
    pole.set(Math.sin(out), 0.12, Math.cos(out));
    // The thigh turns off the straight line by this much to make room for the knee.
    const bend = Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
    v.copy(way).divideScalar(d);
    Z.copy(pole).addScaledVector(v, -pole.dot(v)).normalize();
    knee.copy(v).multiplyScalar(Math.cos(bend)).addScaledVector(Z, Math.sin(bend));
    limb(knee, pole, qa);
    v.copy(way).addScaledVector(knee, -THIGH).normalize();
    limb(v, pole, qb);
    set(p, jl, q.copy(qh).invert().multiply(qa));
    set(p, js, q.copy(qa).invert().multiply(qb));
    qc.setFromEuler(e.set(-pitch, out, 0, "YXZ"));
    e.order = "XYZ";
    set(p, jf, q.copy(qb).invert().multiply(qc));
  }

  /** Springs, eyes and face, and then everything goes on to the bones. */
  private dress(p: Pose, delta: number, time: number, near: boolean) {
    const b = this.bones;
    for (let i = 0; i < JOINTS.length; i++) get(p, i, b[i].quaternion);
    b[0].position.set(p[HIPS] * 0.815, REST[0].y + p[HIPS + 1] * 0.815, p[HIPS + 2] * 0.815);
    const fx = this.flinchX.step(0, delta);
    const fz = this.flinchZ.step(0, delta);
    const fy = this.flinchY.step(0, delta);
    if (Math.abs(fx) + Math.abs(fz) + Math.abs(fy) > 0.002) {
      b[1].quaternion.multiply(q.setFromEuler(e.set(fx * 0.7, fy * 0.5, fz * 0.7)));
      b[2].quaternion.multiply(q.setFromEuler(e.set(fx, fy * 0.7, fz)));
      // The head snaps the other way first.
      b[3].quaternion.multiply(q.setFromEuler(e.set(-this.flinchX.v * 0.035 + fx * 0.3, fy * 0.6, -this.flinchZ.v * 0.035)));
      for (const arm of [BONE.armL, BONE.armR]) b[arm].quaternion.multiply(q.setFromEuler(e.set(-fx * 0.8, 0, (arm === BONE.armL ? 1 : -1) * Math.abs(fx) * 0.5)));
    }
    const pace = Math.min(7, this.speed);
    this.tailX.step(clamp(pace * 0.055 * Math.cos(this.heading), -0.25, 0.42) + Math.sin(this.stride * Math.PI * 4) * 0.05 * this.going + this.swim * 0.1, delta);
    this.tailZ.step(clamp(-this.turnSpeed * 0.05 + Math.sin(this.heading) * pace * 0.03, -0.35, 0.35), delta);
    // The coat hangs from the hips, but keeps to the vertical when they tip.
    get(p, J.hips, qh);
    b[BONE.tail].quaternion.copy(qh).invert().slerp(q.identity(), 0.45).multiply(q.setFromEuler(e.set(this.tailX.x, 0, this.tailZ.x)));
    b[BONE.blade].scale.setScalar(this.sheathed ? 0.001 : 1);
    if (!near) return;
    let ly = 0;
    let lx = 0;
    if (this.eyes && !this.act?.hold && this.mode === "ground") {
      v.copy(this.eyes).sub(this.root.position);
      ly = Math.atan2(v.x, v.z) - this.root.rotation.y;
      ly = Math.atan2(Math.sin(ly), Math.cos(ly));
      if (Math.abs(ly) > 1.9) ly = 0;
      else lx = -Math.atan2(v.y - 1.6 * this.scale, Math.hypot(v.x, v.z));
    }
    const k = 1 - Math.exp(-delta * 6);
    this.lookY += (clamp(ly, -1.05, 1.05) - this.lookY) * k;
    this.lookX += (clamp(lx, -0.45, 0.5) - this.lookX) * k;
    b[3].quaternion.multiply(q.setFromEuler(e.set(this.lookX * 0.7, this.lookY * 0.72, 0)));
    b[2].quaternion.multiply(q.setFromEuler(e.set(0, this.lookY * 0.18, 0)));
    const t = time + this.seed;
    const blink = Math.sin(t * 1.9) + Math.sin(t * 0.73) > 1.86 ? 1 : 0;
    for (const lid of [BONE.lidL, BONE.lidR]) b[lid].rotation.x = 0.34 + blink * 0.65 + this.anger * 0.22;
    b[BONE.browL].rotation.z = 0.08 + this.anger * 0.38;
    b[BONE.browR].rotation.z = -0.08 - this.anger * 0.38;
    b[BONE.jaw].position.y = REST[BONE.jaw].y - REST[3].y - (this.talking ? Math.max(0, Math.sin(t * 13) * Math.sin(t * 3.1)) * 0.012 : this.anger * 0.004);
  }

  /** Hilt and point of the sword, in the world. */
  blade(hilt: Vector3, point: Vector3) {
    const bone = this.bones[BONE.blade];
    bone.updateWorldMatrix(true, false);
    hilt.set(0, 0.08, 0).applyMatrix4(bone.matrixWorld);
    point.set(0, 0.8, -0.05).applyMatrix4(bone.matrixWorld);
  }
  /** Where a bone is, in the world. */
  place(name: string, out: Vector3): Vector3 {
    const bone = this.bones[BONE[name]];
    bone.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(bone.matrixWorld);
  }
  dispose() {
    this.root.removeFromParent();
    this.mesh.skeleton.dispose();
  }
}
const LOWER = UPPER.map((u) => 1 - u);
