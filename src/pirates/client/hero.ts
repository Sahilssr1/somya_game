/** You: how you move, jump, swim, climb, dodge and fight. Everything answers on the frame the key goes down; the server checks it afterwards. */
import { Vector3 } from "three";
import { clamp } from "@/voyage/noise";
import { type Attack, ATTACKS, choose, connects, type Strike } from "../shared/combat";
import type { Stance } from "../shared/protocol";
import { collide, ENEMIES, flat, groundHeight, NPCS, perch, SWIM_DEPTH, TOWER, towers } from "../shared/world";
import { type Deck, deckUnder, footing, keepAboard } from "../shared/ship";
import { height } from "./field";
import type { Figure } from "./figure";
import type { Person } from "./people";

const WALK = 4.4;
const SPRINT = 7.1;
const SWIM = 2.7;
const GRAVITY = 15.5;
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
/** The ships that can be walked on just now. One game runs in a page, so one list will do. */
let decks: Deck[] = [];
export const setDecks = (list: Deck[]) => void (decks = list);
export const deckAt = (p: { x: number; z: number }) => deckUnder(decks, p);
export const floor = (x: number, z: number) => footing(x, z, decks, height(x, z));

export interface Input {
  forward: number;
  side: number;
  sprint: boolean;
  block: boolean;
}
export interface World {
  solids: { x: number; z: number; r: number }[];
  foes: Person[];
  sea(x: number, z: number): number;
  /** Where the camera looks, along the ground. */
  view: number;
  lock: Person | null;
  on(event: "swing" | "step" | "land" | "jump" | "dodge" | "splash" | "stroke" | "climb", strong?: number): void;
  strike(strike: Strike, yaw: number): void;
  /** The blade has met these people. */
  met(people: Person[], blow: Attack): void;
}

export class Hero {
  readonly at = new Vector3();
  yaw = 0;
  stamina = 100;
  dead = false;
  grounded = true;
  speed = 0;
  /** Nothing may be done for a moment: a heavy blow has landed. */
  reeling = 0;
  private vx = 0;
  private vz = 0;
  private px = 0;
  private pz = 0;
  private fall = 0;
  private coyote = 0;
  private wantJump = 0;
  private wantStrike: { heavy: boolean; for: number } | null = null;
  private swing: { blow: Attack; strike: Strike; t: number; met: boolean; yaw: number; goal: Person | null } | null = null;
  private chain = 0;
  private sinceSwing = 9;
  private dash = 0;
  private dashYaw = 0;
  private dashRest = 0;
  private winded = 0;
  private paces = 0;
  private ladder: { x: number; z: number; yaw: number; base: number; top: number } | null = null;
  /** Seconds for which time stands still after an impact. */
  stall = 0;
  held = false;

  constructor(public figure: Figure) {}

  get blocking() {
    return this.figure.guarding;
  }
  get fighting() {
    return this.swing !== null;
  }
  /** While the blade is cutting, for the light it leaves behind. */
  get cutting() {
    const s = this.swing;
    return Boolean(s && s.t > s.blow.wind * 0.55 && s.t < s.blow.wind + 0.11);
  }
  swimming() {
    return floor(this.at.x, this.at.z) < -1.05 && this.at.y < 0.3;
  }
  climbing() {
    return this.ladder !== null;
  }
  place(x: number, y: number, z: number) {
    this.at.set(x, y, z);
    this.vx = this.vz = this.fall = this.px = this.pz = 0;
    this.grounded = true;
    this.ladder = null;
    this.swing = null;
  }

  // ------------------------------------------------------------ Wishes

  jump() {
    this.wantJump = 0.13;
  }
  strike(heavy: boolean) {
    // A press a little too early waits its turn instead of being lost.
    this.wantStrike = { heavy, for: 0.34 };
  }
  dodge(input: Input, w: World) {
    if (this.dead || this.held || this.ladder || !this.grounded || this.dash > 0 || this.dashRest > 0 || this.stamina < 20 || this.swimming() || this.reeling > 0) return;
    const [x, z] = this.wish(input, w.view);
    const still = Math.hypot(x, z) < 0.1;
    this.dashYaw = still ? this.yaw + Math.PI : Math.atan2(x, z);
    this.dash = 0.42;
    this.dashRest = 0.62;
    this.stamina -= 20;
    // A dodge breaks off a blow that has not landed yet.
    this.swing = null;
    this.wantStrike = null;
    const a = turn(this.yaw, this.dashYaw);
    if (!w.lock && !still && w.foes.every((f) => flat(f.figure.root.position, this.at) > 6)) this.yaw = this.dashYaw;
    const b = turn(this.yaw, this.dashYaw);
    this.figure.play(Math.abs(b) < 0.8 ? "dodgeForward" : Math.abs(b) > 2.3 ? "dodgeBack" : b > 0 ? "dodgeLeft" : "dodgeRight", { seconds: 0.42, fade: 0.05, legs: true, out: 0.12 });
    w.on("dodge", a);
  }
  /** Struck or pushed from a point. */
  knock(from: { x: number; z: number } | undefined, push: number, amount: number, kind: "hit" | "blocked" | "parried" | "broken" | "heavy") {
    const a = from ? Math.atan2(this.at.x - from.x, this.at.z - from.z) : this.yaw + Math.PI;
    this.px += Math.sin(a) * push;
    this.pz += Math.cos(a) * push;
    const side = turn(this.yaw, a + Math.PI);
    if (kind === "parried") {
      this.figure.play("bash", { seconds: 0.5, from: 0.3, fade: 0.05 });
      this.stall = 0.07;
      return;
    }
    if (kind === "blocked") {
      this.figure.play("blocked", { seconds: 0.45, to: 0.6, fade: 0.04 });
      this.figure.flinch(side, 0.5);
      return;
    }
    this.figure.flinch(side, 0.5 + Math.min(1, amount / 30));
    if (kind === "heavy" || kind === "broken") {
      this.swing = null;
      this.wantStrike = null;
      this.reeling = kind === "broken" ? 0.7 : 0.5;
      this.figure.play("hitSide", { seconds: 0.75, fade: 0.05, legs: true });
    } else if (this.swing && this.swing.t < this.swing.blow.wind && amount > 0) {
      // An ordinary cut throws you out of a wind-up, but not out of a blow already falling.
      if (!this.swing.blow.heavy) this.swing = null;
      if (!this.swing) this.figure.play("hitFront", { seconds: 0.35, fade: 0.04 });
    } else if (!this.swing) this.figure.play("hitFront", { seconds: 0.4, fade: 0.04 });
  }

  /** Wanted direction in the world, from the stick and the camera. */
  wish(input: Input, view: number): [number, number] {
    const { forward: f, side: s } = input;
    const l = Math.hypot(f, s);
    if (l < 0.08) return [0, 0];
    const k = Math.min(1, l) / l;
    return [(Math.sin(view) * f - Math.cos(view) * s) * k, (Math.cos(view) * f + Math.sin(view) * s) * k];
  }

  private begin(heavy: boolean, input: Input, w: World) {
    // The blow goes to whoever you are leaning towards, or to the nearest in front.
    const [x, z] = this.wish(input, w.view);
    const lean = Math.hypot(x, z) > 0.2 ? Math.atan2(x, z) : w.view;
    let goal: Person | null = w.lock && flat(w.lock.figure.root.position, this.at) < 6 ? w.lock : null;
    if (!goal) {
      let best = 9;
      for (const f of w.foes) {
        const p = f.figure.root.position;
        const d = flat(p, this.at);
        if (d > 5.2) continue;
        const off = Math.abs(turn(lean, Math.atan2(p.x - this.at.x, p.z - this.at.z)));
        const score = d + off * 1.5;
        if (score < best && (off < 1.6 || d < 2)) [best, goal] = [score, f];
      }
    }
    const to = goal ? Math.atan2(goal.figure.root.position.x - this.at.x, goal.figure.root.position.z - this.at.z) : lean;
    if (this.sinceSwing > 0.62) this.chain = 0;
    // Which cut depends on how you lean compared with the one you face.
    const a = turn(to, lean);
    const l = Math.hypot(x, z) > 0.2 ? 1 : 0;
    const strike = choose(heavy, Math.cos(a) * l, -Math.sin(a) * l, this.chain);
    const blow = ATTACKS[strike];
    if (this.stamina < blow.stamina) return;
    this.chain++;
    this.stamina -= blow.stamina;
    this.yaw = to;
    this.swing = { blow, strike, t: 0, met: false, yaw: to, goal };
    this.figure.play(blow.clip, { seconds: (blow.length * blow.wind) / blow.impact, fade: 0.07, out: 0.2 });
    w.on("swing", heavy ? 1 : 0);
    w.strike(strike, to);
  }

  // ------------------------------------------------------------ Every frame

  update(delta: number, time: number, input: Input, w: World) {
    const f = this.figure;
    if (this.stall > 0) {
      // Both bodies stop for a few hundredths of a second when steel meets something.
      this.stall -= delta;
      return;
    }
    const swim = this.swimming();
    const free = !this.held && !this.dead && this.reeling <= 0;
    this.reeling -= delta;
    this.coyote = this.grounded ? 0.1 : this.coyote - delta;
    this.wantJump -= delta;
    this.dashRest -= delta;
    this.sinceSwing += delta;
    if (this.wantStrike) {
      this.wantStrike.for -= delta;
      if (this.wantStrike.for < 0) this.wantStrike = null;
    }
    let [x, z] = free ? this.wish(input, w.view) : [0, 0];
    if (this.ladder) return this.climb(delta, time, input, free, w);
    if (free && !swim && this.reachLadder(x, z)) return;

    // ---- Fighting ----
    const s = this.swing;
    if (s) {
      s.t += delta;
      const { blow, goal } = s;
      if (!s.met && s.t >= blow.wind) {
        s.met = true;
        const hit = w.foes.filter((p) => connects(this.at, s.yaw, blow, p.figure.root.position, 0.36 * ENEMIES[p.foe!.kind].scale, 0.12));
        if (hit.length) w.met(hit, blow);
      }
      if (s.t < blow.wind) {
        // Step into it, and turn with the other, but never run them over.
        if (goal) {
          const p = goal.figure.root.position;
          s.yaw += clamp(turn(s.yaw, Math.atan2(p.x - this.at.x, p.z - this.at.z)), -delta * 5, delta * 5);
          this.yaw = s.yaw;
        }
        const room = goal ? flat(goal.figure.root.position, this.at) - 1.25 : 9;
        const pace = (blow.step / blow.wind) * (room > 0.05 ? 1 : 0);
        x = Math.sin(s.yaw);
        z = Math.cos(s.yaw);
        this.vx = x * pace;
        this.vz = z * pace;
      }
      if (s.t >= blow.next) {
        this.swing = null;
        this.sinceSwing = 0;
      }
    }
    if (free && !this.swing && this.wantStrike && this.dash <= 0 && !swim && this.grounded) {
      const { heavy } = this.wantStrike;
      this.wantStrike = null;
      this.begin(heavy, input, w);
    }
    f.guarding = free && input.block && !this.swing && this.dash <= 0 && !swim;

    // ---- Moving ----
    const wind = this.swing && this.swing.t < this.swing.blow.wind;
    const sprint = input.sprint && this.stamina > 0 && this.winded <= 0 && !f.guarding && input.forward > 0.2;
    const most = swim ? SWIM : f.guarding ? 1.9 : this.swing ? 1.3 : sprint ? SPRINT : WALK;
    if (this.dash > 0) {
      this.dash -= delta;
      // Quick away and soft to a stop.
      const pace = 10.5 * Math.max(0, this.dash / 0.42) ** 0.7;
      this.vx = Math.sin(this.dashYaw) * pace;
      this.vz = Math.cos(this.dashYaw) * pace;
    } else if (!wind) {
      const gx = x * most;
      const gz = z * most;
      const dx = gx - this.vx;
      const dz = gz - this.vz;
      const l = Math.hypot(dx, dz);
      // Up to speed in a tenth of a second, and to a stop a little sooner.
      const grip = (this.grounded ? (Math.hypot(gx, gz) > 0.1 ? 42 : 52) : swim ? 9 : 11) * delta;
      const k = l > grip ? grip / l : 1;
      this.vx += dx * k;
      this.vz += dz * k;
    }
    const shove = Math.min(1, delta * 10);
    const step = { x: this.at.x + this.vx * delta + this.px * shove, z: this.at.z + this.vz * delta + this.pz * shove };
    this.px *= 1 - shove;
    this.pz *= 1 - shove;
    this.walls(step, w);
    const up = perch(this.at.x, this.at.z, this.at.y);
    const here = up ?? floor(this.at.x, this.at.z);
    const there = perch(step.x, step.z, this.at.y) ?? floor(step.x, step.z);
    const run = Math.hypot(step.x - this.at.x, step.z - this.at.z);
    // Legs manage a steep path but not a cliff.
    const wall = there - Math.max(here, this.at.y) > Math.max(0.45, run * 1.5) && there > this.at.y + 0.45;
    // Out to sea is closed, but the way back from there never is.
    const bed = groundHeight(this.at.x, this.at.z);
    const shut = (x: number, z: number) => { const g = groundHeight(x, z); return g < SWIM_DEPTH + 0.4 && g < bed - 0.001; };
    const deep = shut(step.x, step.z) && there < 1;
    if (!wall && !deep) {
      this.at.x = step.x;
      this.at.z = step.z;
    } else {
      // Slide along what is in the way instead of stopping dead.
      const alongX = floor(step.x, this.at.z);
      const alongZ = floor(this.at.x, step.z);
      if (alongX - here < 0.45 && !shut(step.x, this.at.z)) this.at.x = step.x;
      else if (alongZ - here < 0.45 && !shut(this.at.x, step.z)) this.at.z = step.z;
    }
    this.speed = Math.hypot(this.vx, this.vz);

    // ---- Facing ----
    const wary = w.lock !== null || f.guarding;
    if (!this.swing && this.dash <= 0 && free) {
      if (wary) {
        const to = w.lock ? Math.atan2(w.lock.figure.root.position.x - this.at.x, w.lock.figure.root.position.z - this.at.z) : w.view;
        if (!sprint) this.yaw += turn(this.yaw, to) * (1 - Math.exp(-delta * 14));
        else if (this.speed > 0.5) this.yaw += turn(this.yaw, Math.atan2(this.vx, this.vz)) * (1 - Math.exp(-delta * 14));
      } else if (Math.hypot(x, z) > 0.1) this.yaw += turn(this.yaw, Math.atan2(x, z)) * (1 - Math.exp(-delta * 15));
    }

    // ---- Up and down ----
    const ground = perch(this.at.x, this.at.z, this.at.y) ?? floor(this.at.x, this.at.z);
    if (free && this.wantJump > 0 && this.coyote > 0 && !swim && this.dash <= 0 && !this.swing && this.stamina >= 8) {
      this.wantJump = 0;
      this.coyote = 0;
      this.fall = 5.7;
      this.at.y += 0.04;
      this.grounded = false;
      this.stamina -= 8;
      w.on("jump");
    }
    if (ground < -1.05 && this.at.y < 0.6) {
      const sea = w.sea(this.at.x, this.at.z) - 1.02;
      if (this.at.y > sea + 0.5) {
        this.fall -= GRAVITY * delta;
        this.at.y += this.fall * delta;
        if (this.at.y <= sea + 0.5) w.on("splash");
      } else {
        this.fall = 0;
        this.at.y += (sea - this.at.y) * (1 - Math.exp(-delta * 6));
      }
      this.grounded = true;
    } else if (!this.grounded || this.at.y > ground + 0.38) {
      this.grounded = false;
      // Falling is a little quicker than rising, which feels like weight.
      this.fall -= GRAVITY * (this.fall < 0 ? 1.28 : 1) * delta;
      this.at.y += this.fall * delta;
      if (this.at.y <= ground) {
        const hard = -this.fall;
        this.at.y = ground;
        this.fall = 0;
        this.grounded = true;
        f.land(hard);
        w.on("land", hard);
      }
    } else {
      this.at.y += (ground - this.at.y) * (1 - Math.exp(-delta * 24));
      this.fall = 0;
    }

    // ---- Breath ----
    const sprinting = sprint && this.speed > WALK + 0.5 && this.grounded;
    this.stamina = clamp(this.stamina + (sprinting ? -8 : f.guarding ? 4 : this.dash > 0 || this.swing ? 0 : swim && this.speed > 0.5 ? -4 : 21) * delta, 0, 100);
    if (this.stamina <= 0) this.winded = 1.4;
    this.winded -= delta;

    // ---- The body ----
    f.mode = this.dead ? "ground" : swim ? "swim" : this.grounded ? "ground" : "air";
    f.speed = this.dash > 0 ? 0 : this.speed;
    f.heading = this.speed > 0.2 ? Math.atan2(this.vx, this.vz) - this.yaw : 0;
    f.sheathe(swim);
    this.show(delta);
    if (this.speed > 0.6 && this.grounded && this.dash <= 0) {
      this.paces -= delta * this.speed;
      if (this.paces < 0) {
        this.paces = swim ? 2.4 : this.speed > 5.5 ? 2.15 : this.speed > 2.6 ? 1.5 : 0.8;
        w.on(swim ? "stroke" : "step", this.speed);
      }
    }
    f.update(delta, time);
  }
  private show(delta: number) {
    const r = this.figure.root;
    r.position.copy(this.at);
    r.rotation.y += turn(r.rotation.y, this.yaw) * (1 - Math.exp(-delta * 24));
  }

  /** Houses, trunks, rocks, villagers and enemies are solid. */
  private walls(p: { x: number; z: number }, w: World) {
    const deck = deckAt(this.at);
    if (deck) {
      const from = { ...p };
      if (!keepAboard(deck, p)) Object.assign(p, this.dash > 0 || deck.kind !== "moored" ? { x: this.at.x, z: this.at.z } : from);
      for (const f of w.foes) {
        const o = f.figure.root.position;
        const min = 0.72 * ENEMIES[f.foe!.kind].scale;
        const d = flat(p, o);
        if (this.dash <= 0 && d < min && d > 1e-3) Object.assign(p, { x: o.x + ((p.x - o.x) / d) * min, z: o.z + ((p.z - o.z) / d) * min });
      }
      return;
    }
    const lookout = perch(this.at.x, this.at.z, this.at.y);
    if (lookout === null) collide(p, 0.34);
    else {
      // A rail runs round the lookout, except where the ladder comes up.
      const t = towers.find((t) => flat(t.at, this.at) < 1.9)!;
      const d = flat(p, t.at);
      const out = Math.cos(Math.atan2(p.x - t.at.x, p.z - t.at.z) - t.yaw);
      if (d > 1.12 && out < 0.72) {
        p.x = t.at.x + ((p.x - t.at.x) / d) * 1.12;
        p.z = t.at.z + ((p.z - t.at.z) / d) * 1.12;
      }
      return;
    }
    const push = (x: number, z: number, min: number) => {
      const dx = p.x - x;
      const dz = p.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min || d2 < 1e-6) return;
      const d = Math.sqrt(d2);
      p.x = x + (dx / d) * min;
      p.z = z + (dz / d) * min;
    };
    for (const s of w.solids) if (Math.abs(s.x - p.x) < 6 && Math.abs(s.z - p.z) < 6) push(s.x, s.z, s.r + 0.34);
    for (const n of NPCS) if (Math.abs(n.at.x - p.x) < 2) push(n.at.x, n.at.z, 0.72);
    if (this.dash <= 0) for (const f of w.foes) push(f.figure.root.position.x, f.figure.root.position.z, 0.78 * ENEMIES[f.foe!.kind].scale);
  }

  // ------------------------------------------------------------ Ladders

  private reachLadder(x: number, z: number): boolean {
    if (Math.hypot(x, z) < 0.3) return false;
    for (const t of towers) {
      const d = flat(t.at, this.at);
      if (d > 3.1) continue;
      const out = { x: Math.sin(t.yaw), z: Math.cos(t.yaw) };
      const foot = { x: t.at.x + out.x * 1.78, z: t.at.z + out.z * 1.78 };
      const top = t.at.y + TOWER;
      const upTop = this.at.y > top - 0.5;
      // Walking into it from below, or off it backwards from above.
      const into = x * -out.x + z * -out.z;
      if (upTop ? into < -0.6 && d > 0.95 && (x * out.x + z * out.z) > 0.6 && Math.cos(Math.atan2(this.at.x - t.at.x, this.at.z - t.at.z) - t.yaw) > 0.7 : into > 0.45 && flat(foot, this.at) < 1.15) {
        this.ladder = { ...foot, yaw: t.yaw + Math.PI, base: height(foot.x, foot.z), top };
        this.swing = null;
        this.vx = this.vz = 0;
        if (upTop) this.at.y = top - 0.6;
        return true;
      }
    }
    return false;
  }
  private climb(delta: number, time: number, input: Input, free: boolean, w: World) {
    const l = this.ladder!;
    const f = this.figure;
    const go = free ? input.forward : 0;
    this.at.y += go * 2.3 * delta;
    const ease = 1 - Math.exp(-delta * 12);
    this.at.x += (l.x - this.at.x) * ease;
    this.at.z += (l.z - this.at.z) * ease;
    this.yaw = l.yaw;
    this.speed = Math.abs(go) * 2.3;
    f.mode = "climb";
    f.guarding = false;
    f.speed = Math.abs(go) * 1.6;
    f.heading = 0;
    this.paces -= Math.abs(go) * 2.3 * delta;
    if (this.paces < 0) {
      this.paces = 0.55;
      w.on("climb");
    }
    if (this.at.y > l.top + 0.02) {
      // Over the edge and on to the boards.
      this.at.set(l.x + Math.sin(l.yaw) * 1.05, l.top, l.z + Math.cos(l.yaw) * 1.05);
      this.ladder = null;
      this.grounded = true;
      f.mode = "ground";
    } else if (this.at.y < l.base + 0.02 && go < 0) {
      this.at.y = l.base;
      this.at.x -= Math.sin(l.yaw) * 0.6;
      this.at.z -= Math.cos(l.yaw) * 0.6;
      this.ladder = null;
    } else if (this.wantJump > 0) {
      this.ladder = null;
      this.grounded = false;
      this.fall = 1.5;
      this.vx = -Math.sin(l.yaw) * 2.5;
      this.vz = -Math.cos(l.yaw) * 2.5;
    } else this.at.y = Math.max(l.base, this.at.y);
    this.show(delta);
    f.update(delta, time);
  }

  stance(): Stance {
    if (this.ladder) return "walk";
    if (this.dash > 0) return "roll";
    if (this.figure.guarding) return "block";
    if (this.swimming()) return "swim";
    if (!this.grounded) return "jump";
    return this.speed > 5.2 ? "run" : this.speed > 0.3 ? "walk" : "idle";
  }
}
