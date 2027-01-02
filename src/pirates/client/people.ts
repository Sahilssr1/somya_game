/** Everybody but you: crewmates and enemies, shown a moment behind the server so that they always move between two known points. */
import type { Scene, Vector3 } from "three";
import type { Materials } from "@/voyage/materials";
import { ATTACKS, FOE_ATTACKS, type FoeBlow, type Strike } from "../shared/combat";
import type { EnemyState, PlayerState } from "../shared/protocol";
import { ENEMIES, flat, perch } from "../shared/world";
import { floor as floorOf } from "./hero";
import { Figure } from "./figure";
import { FOES, hero } from "./looks";
import { Tag } from "./structures";
import type { Surfaces } from "./surfaces";

/** How far behind the newest news people are shown, in milliseconds. */
export const BEHIND = 150;
const around = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

interface Mark {
  at: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}
export interface Person {
  id: string;
  figure: Figure;
  tag: Tag;
  /** `hero` and a number, or the kind of enemy. */
  kind: string;
  foe: EnemyState | null;
  player: PlayerState | null;
  marks: Mark[];
  seen: number;
  seq: number;
  act: string;
  dead: boolean;
  /** Seconds for which the body is held still by an impact. */
  stall: number;
  vx: number;
  vz: number;
}

export class People {
  readonly all = new Map<string, Person>();
  constructor(
    private scene: Scene,
    private m: Materials,
    private s: Surfaces,
  ) {}
  shadows = true;
  /** Trunks and rocks that enemies should be seen to walk round. */
  solids: { x: number; z: number; r: number }[] = [];

  private enter(id: string, kind: string, figure: Figure, at: Mark, color: string, foe: boolean): Person {
    figure.root.position.set(at.x, at.y, at.z);
    figure.root.rotation.y = at.yaw;
    figure.shadow(this.shadows);
    figure.ground = floorOf;
    const tag = new Tag(color);
    tag.sprite.position.y = foe ? 2.14 : 2.1;
    figure.root.add(tag.sprite);
    this.scene.add(figure.root);
    const p: Person = { id, figure, tag, kind, foe: null, player: null, marks: [], seen: 0, seq: -1, act: "", dead: false, stall: 0, vx: 0, vz: 0 };
    this.all.set(id, p);
    return p;
  }
  dismiss(id: string) {
    const p = this.all.get(id);
    if (!p) return;
    p.tag.dispose();
    p.figure.dispose();
    this.all.delete(id);
  }
  private note(p: Person, m: Mark) {
    const last = p.marks[p.marks.length - 1];
    // A jump across the map is a jump, not a very fast walk.
    if (last && flat(last, m) > 9) p.marks.length = 0;
    p.marks.push(m);
    if (p.marks.length > 8) p.marks.shift();
  }

  /** News of a crewmate on foot. */
  mate(o: PlayerState, now: number, time: number) {
    const kind = `hero${o.look}`;
    let p = this.all.get(o.id);
    if (p && p.kind !== kind) {
      this.dismiss(o.id);
      p = undefined;
    }
    const mark = { at: now, x: o.x, y: o.y, z: o.z, yaw: o.yaw };
    p ??= this.enter(o.id, kind, new Figure(this.m, this.s, hero(o.look)), mark, "#bfe3ff", false);
    this.note(p, mark);
    p.player = o;
    p.seen = time;
    p.tag.set(o.away ? `${o.name} (reconnecting)` : o.name, o.hp / o.max);
    const f = p.figure;
    f.mode = o.stance === "swim" ? "swim" : o.stance === "jump" ? "air" : "ground";
    f.guarding = o.stance === "block";
    f.sheathe(o.stance === "swim");
    if (o.stance === "dead" && !p.dead) f.play("dieKnees", { seconds: 1.7, hold: true, legs: true });
    if (o.stance !== "dead" && p.dead) f.stop(0.5);
    p.dead = o.stance === "dead";
    if (o.stance === "roll" && p.act !== "roll") f.play("dodgeForward", { seconds: 0.42, legs: true });
    p.act = o.stance;
  }
  swing(id: string, strike: Strike) {
    const p = this.all.get(id);
    const a = ATTACKS[strike];
    p?.figure.play(a.clip, { seconds: (a.length * a.wind) / a.impact, fade: 0.06 });
  }

  /** News of an enemy. */
  enemy(e: EnemyState, now: number, time: number, near: Vector3) {
    const type = ENEMIES[e.kind];
    let p = this.all.get(e.id);
    if (!p) {
      if (e.act === "dead") return;
      const mark = { at: now, x: e.x, y: floorOf(e.x, e.z), z: e.z, yaw: e.yaw };
      p = this.enter(e.id, e.kind, new Figure(this.m, this.s, FOES[e.kind], type.scale), mark, type.boss ? "#ffb39a" : "#f0c9b6", true);
      p.seq = e.seq ?? 0;
    }
    this.note(p, { at: now, x: e.x, y: 0, z: e.z, yaw: e.yaw });
    const back = p.foe?.act === "dead" && e.act !== "dead";
    p.foe = e;
    p.seen = time;
    const f = p.figure;
    f.ready = e.act === "idle" ? 0 : e.act === "walk" ? 0.35 : 1;
    f.guarding = e.act === "block";
    f.anger = e.act === "idle" ? 0.4 : 1;
    p.tag.set(type.name, e.hp / e.max);
    p.dead = e.act === "dead";
    p.act = e.act;
    if (back) f.stop(0);
    if (e.seq === p.seq) return;
    p.seq = e.seq ?? 0;
    const big = type.scale > 1.15 || Boolean(type.boss);
    switch (e.act) {
      case "wind": {
        const b = FOE_ATTACKS[e.how as FoeBlow];
        // The clip is stretched so that the blade arrives exactly when the blow lands.
        const wind = Math.max(0.2, ((e.ms ?? b.wind * 1000) - 60) / 1000);
        f.play(b.clip, { seconds: (b.length * wind) / b.impact, fade: 0.16, legs: true });
        break;
      }
      case "slash":
        break;
      case "hurt":
        f.play(e.how === "front" ? "hitFront" : "hitSide", { seconds: 0.5, fade: 0.05, legs: true });
        break;
      case "stagger":
        f.play(big ? "bigHit" : "hitSide", { seconds: 1, fade: 0.06, legs: true });
        break;
      case "dodge":
        f.play(e.how === "left" ? "dodgeLeft" : e.how === "right" ? "dodgeRight" : "dodgeBack", { seconds: 0.43, fade: 0.05, legs: true });
        break;
      case "summon":
        f.play("raise", { seconds: 1.7, legs: true });
        break;
      case "dead":
        f.play(e.how === "knees" ? "dieKnees" : "bigDie", { seconds: e.how === "knees" ? 2 : 1.5, fade: 0.08, hold: true, legs: true });
        break;
      default:
        if (f.playing && !["cutRight", "cutLeft", "thrust", "chop", "heavy", "bigSwing", "spin", "leap", "kick", "bash", "combo", "slam", "shoot", "cast"].includes(f.playing)) f.stop(0.25);
    }
    void near;
  }

  /** Puts everybody where they were `BEHIND` milliseconds ago, and lets them move. `now` is the server's time. */
  update(delta: number, time: number, now: number, eye: Vector3, you: Vector3, film: string, quiet: boolean) {
    const when = now - BEHIND;
    for (const [id, p] of this.all) {
      if (time - p.seen > 1.5) {
        this.dismiss(id);
        continue;
      }
      const { marks, figure: f } = p;
      const r = f.root;
      while (marks.length > 2 && marks[1].at <= when) marks.shift();
      const a = marks[0];
      const b = marks[1] ?? a;
      // Late news is bridged by carrying on for a little while, and no longer.
      const t = b === a ? 0 : Math.min(1.9, Math.max(0, (when - a.at) / Math.max(1, b.at - a.at)));
      let x = a.x + (b.x - a.x) * t;
      let z = a.z + (b.z - a.z) * t;
      if (p.foe)
        for (const s of this.solids) {
          const dx = x - s.x;
          const dz = z - s.z;
          const min = s.r + 0.42;
          const d2 = dx * dx + dz * dz;
          if (d2 < min * min && d2 > 1e-4) {
            const d = Math.sqrt(d2);
            x = s.x + (dx / d) * min;
            z = s.z + (dz / d) * min;
          }
        }
      const still = p.stall > 0;
      p.stall -= delta;
      const d = delta || 0.016;
      const ease = 1 - Math.exp(-delta * 14);
      const [vx, vz] = [(x - r.position.x) / d, (z - r.position.z) / d];
      p.vx += (vx - p.vx) * ease;
      p.vz += (vz - p.vz) * ease;
      const y = p.foe ? floorOf(x, z) : a.y + (b.y - a.y) * Math.min(1, t);
      r.position.x = x;
      r.position.z = z;
      // Feet follow the land, not the last report of it.
      const floor = p.player && f.mode === "ground" ? (perch(x, z, y) ?? (Math.abs(y - floorOf(x, z)) < 0.9 ? floorOf(x, z) : y)) : y;
      r.position.y += (floor - r.position.y) * (1 - Math.exp(-delta * (f.mode === "air" ? 30 : 18)));
      r.rotation.y += around(r.rotation.y, a.yaw + around(a.yaw, b.yaw) * Math.min(1, t)) * (1 - Math.exp(-delta * 16));
      f.speed = Math.min(8, Math.hypot(p.vx, p.vz));
      if (f.speed < 0.15) f.speed = 0;
      f.heading = f.speed ? Math.atan2(p.vx, p.vz) - r.rotation.y : 0;
      const away = r.position.distanceTo(eye);
      r.visible = away < 125 && away > (quiet && !film ? 2.5 : 0.8) && (!film || id === film || flat(r.position, this.all.get(film)?.figure.root.position ?? r.position) > 7);
      if (!r.visible) continue;
      f.eyes = p.foe && p.act !== "idle" && flat(r.position, you) < 16 ? you : null;
      if (!still) f.update(delta, time, away < 42);
      const show = away / 7.5;
      const k = Math.min(1.5, Math.max(0.24, show));
      p.tag.sprite.scale.set(1.9 * k, 0.475 * k, 1);
      p.tag.sprite.material.opacity = Math.min(1, Math.max(0, (p.foe ? 24 - away : 42 - away) / 6));
      p.tag.sprite.visible = !quiet && !p.dead;
    }
  }
  foes(): Person[] {
    return [...this.all.values()].filter((p) => p.foe && !p.dead);
  }
  dispose() {
    for (const id of [...this.all.keys()]) this.dismiss(id);
  }
}
