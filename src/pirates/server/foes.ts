/**
 * Enemies: what they notice, how they move, when they strike and how they take a blow. Time and chance are passed in.
 * Only one or two press an attack at a time; the rest circle with their guard up and wait for an opening.
 */
import { type Attack, connects, FOE_ATTACKS, type FoeBlow, STYLES } from "../shared/combat";
import type { EnemyState, ToClient } from "../shared/protocol";
import { collide, ENEMIES, type EnemyKind, flat, groundHeight } from "../shared/world";
import type { Random } from "./puzzles";
import type { Member } from "./room";

export interface Foe extends EnemyState {
  camp: string;
  island: number;
  home: { x: number; z: number };
  roam: number;
  /** When the present act ends. */
  until: number;
  target: string | null;
  goal: { x: number; z: number } | null;
  back: number;
  phase: number;
  hurtBy: Set<string>;
  announced: boolean;
  minion?: boolean;
  /** Not before this moment will it attack again. */
  next: number;
  /** Which way round it circles, and until when. */
  side: number;
  turnAt: number;
  poise: number;
  /** Blows taken lately: the more, the more careful it gets. */
  sore: number;
  soreAt: number;
  /** A push still being carried out. */
  px: number;
  pz: number;
  /** When this act began, and where the body has been, for judging blows by what a player saw. */
  since: number;
  past: { at: number; x: number; z: number }[];
  landed: boolean;
  false: boolean;
  fleeing: number;
  /** The blow it means to strike next. */
  plan: FoeBlow | null;
}
export interface Hooks {
  random: Random;
  near(p: { x: number; z: number }, r: number): Member[];
  member(id: string): Member | undefined;
  /** Whether the story allows this player to meet this enemy. */
  open(f: Foe, m: Member): boolean;
  harm(m: Member, amount: number, by: string, source: { x: number; z: number }, now: number, blow: { heavy?: boolean; breaks?: boolean; push: number }): boolean;
  fell(f: Foe, now: number): void;
  later(at: number, run: () => void): void;
  /** Height of whatever is underfoot. */
  ground(p: { x: number; z: number }): number;
  /** For those who fight on a deck: keeps them on it. Null for everybody else. */
  stand(f: Foe, p: { x: number; z: number }): boolean | null;
}
const turnBy = (from: number, to: number, most: number) => {
  const off = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-most, Math.min(most, off));
};
const bearing = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.atan2(b.x - a.x, b.z - a.z);

export class Foes {
  readonly list: Foe[] = [];
  private n = 0;
  constructor(private h: Hooks) {}

  spawn(kind: EnemyKind, camp: string, island: number, at: { x: number; z: number }, roam: number): Foe {
    const type = ENEMIES[kind];
    const a = this.h.random() * 6.28;
    const r = this.h.random() * roam * 0.6;
    return {
      id: `e${this.n++}`, kind, camp, island, home: { x: at.x, z: at.z }, roam, x: at.x + Math.sin(a) * r, z: at.z + Math.cos(a) * r, yaw: a, hp: type.health, max: type.health, act: "idle", seq: 0, until: 0, target: null, goal: null, back: 0, phase: 0,
      hurtBy: new Set(), announced: false, next: 0, side: 1, turnAt: 0, poise: STYLES[kind].poise, sore: 0, soreAt: 0, px: 0, pz: 0, since: 0, past: [], landed: false, false: false, fleeing: 0, plan: null,
    };
  }
  private tell(f: Foe, m: ToClient, reach = 120) {
    for (const o of this.h.near(f, reach)) o.send(m);
  }
  private be(f: Foe, act: Foe["act"], now: number, ms: number, how?: string) {
    f.act = act;
    f.how = how;
    f.seq = (f.seq ?? 0) + 1;
    f.since = now;
    f.until = now + ms;
  }

  // ---------------------------------------------------------------- Taking a blow

  /** A player has begun to swing. Those in front may see it coming. */
  sense(m: Member, blow: Attack, yaw: number, now: number, impact: number) {
    for (const f of this.list) {
      if (f.hp <= 0 || flat(f, m.state) > blow.reach + 1.3 || !["guard", "walk", "idle"].includes(f.act)) continue;
      if (Math.cos(bearing(m.state, f) - yaw) < 0.3 || Math.cos(bearing(f, m.state) - f.yaw) < 0.2) continue;
      const style = STYLES[f.kind];
      const wary = 1 + Math.min(1.4, f.sore * 0.35);
      const roll = this.h.random();
      if (roll < style.dodge * wary) this.dodge(f, m, now);
      else if (roll < (style.dodge + style.block) * wary) this.be(f, "block", now, impact - now + 320);
    }
  }
  private dodge(f: Foe, m: Member, now: number) {
    const to = bearing(f, m.state);
    const how = this.h.random() < 0.5 ? "back" : this.h.random() < 0.5 ? "left" : "right";
    const way = to + (how === "back" ? Math.PI : how === "left" ? 1.9 : -1.9);
    this.be(f, "dodge", now, 430, how);
    f.px += Math.sin(way) * 2.3;
    f.pz += Math.cos(way) * 2.3;
  }
  /** Where a body stood when the player saw it. */
  private was(f: Foe, seen: number): { x: number; z: number } {
    for (let i = f.past.length - 1; i > 0; i--) {
      const a = f.past[i - 1];
      const b = f.past[i];
      if (a.at > seen) continue;
      const t = Math.min(1, (seen - a.at) / Math.max(1, b.at - a.at));
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    }
    return f.past[0] ?? f;
  }
  /** The blade arrives. Returns how many it met. */
  struck(m: Member, blow: Attack, yaw: number, damage: number, now: number, seen: number): number {
    let met = 0;
    const at = Math.max(now - 450, Math.min(now, seen));
    for (const f of [...this.list]) {
      if (f.hp <= 0 || !this.h.open(f, m)) continue;
      const girth = 0.36 * ENEMIES[f.kind].scale;
      if (!connects(m.state, yaw, blow, this.was(f, at), girth, 0.2) && !connects(m.state, yaw, blow, f, girth, 0.05)) continue;
      if (f.act === "dodge" && now < f.since + 330) continue;
      met++;
      this.wound(f, m, blow, damage, now);
    }
    return met;
  }
  wound(f: Foe, m: Member, blow: Pick<Attack, "heavy" | "push">, damage: number, now: number) {
    const type = ENEMIES[f.kind];
    const style = STYLES[f.kind];
    const from = { x: m.state.x, z: m.state.z };
    const facing = Math.cos(bearing(f, m.state) - f.yaw) > 0.25;
    f.target = m.id;
    f.hurtBy.add(m.id);
    if (now - f.soreAt > 3000) f.sore = 0;
    f.sore++;
    f.soreAt = now;
    const shove = (k: number) => {
      const a = bearing(m.state, f);
      const weight = type.boss ? 0.3 : f.kind === "brute" ? 0.35 : 1;
      f.px += Math.sin(a) * blow.push * k * weight;
      f.pz += Math.cos(a) * blow.push * k * weight;
    };
    if (f.act === "block" && facing) {
      if (!blow.heavy) {
        const amount = Math.round(damage * 0.1);
        f.hp = Math.max(1, f.hp - amount);
        shove(0.6);
        this.tell(f, { t: "hit", enemy: f.id, amount, by: m.id, blocked: true, from });
        // Some answer a stopped blow at once.
        if (this.h.random() < 0.45) f.next = now + 160;
        f.until = now + 220;
        return;
      }
      damage *= 0.75;
      f.poise = 0;
    }
    // An open back, or a foe already reeling, takes more.
    const open = !facing || f.act === "stagger";
    const amount = Math.max(1, Math.round(damage * (open ? 1.35 : 1)));
    f.hp = Math.max(0, f.hp - amount);
    shove(1);
    this.tell(f, { t: "hit", enemy: f.id, amount, by: m.id, heavy: blow.heavy, from });
    if (f.hp <= 0) return this.die(f, now);
    f.poise -= blow.heavy ? 2.6 : 1;
    if (f.poise <= 0) {
      f.poise = style.poise;
      if (blow.heavy || style.poise > 1) this.be(f, "stagger", now, type.boss ? 1250 : 1050, this.side(f, m));
      else if (f.act !== "stagger") this.be(f, "hurt", now, 400, this.side(f, m));
      f.next = Math.max(f.next, f.until + 200);
    }
    if (type.boss) this.turn(f, now);
  }
  private side(f: Foe, m: Member): string {
    const a = bearing(f, m.state) - f.yaw;
    return Math.cos(a) < -0.3 ? "back" : Math.sin(a) > 0.5 ? "left" : Math.sin(a) < -0.5 ? "right" : "front";
  }
  private die(f: Foe, now: number) {
    this.be(f, "dead", now, 0, ENEMIES[f.kind].boss || f.kind === "brute" ? "big" : this.h.random() < 0.5 ? "knees" : "big");
    f.until = now;
    this.h.fell(f, now);
  }
  /** Bosses change their ways as they weaken. */
  private turn(f: Foe, now: number) {
    const share = f.hp / f.max;
    const wanted = f.kind === "unwriter" || f.kind === "vane" ? (share < 0.35 ? 2 : share < 0.7 ? 1 : 0) : share < 0.5 ? 1 : 0;
    if (f.phase >= wanted) return;
    f.phase = wanted;
    if (f.kind === "chief") {
      f.next = now + 300;
      return;
    }
    this.be(f, "summon", now, 1700);
    const kind: EnemyKind = f.kind === "unwriter" ? "scribe" : f.kind === "vane" ? "drowned" : "raider";
    this.h.later(now + 1100, () => {
      for (let i = 0; i < 2; i++) {
        const a = f.yaw + (i ? 1.6 : -1.6);
        const helper = this.spawn(kind, f.camp, f.island, { x: f.x + Math.sin(a) * 4, z: f.z + Math.cos(a) * 4 }, 0.1);
        helper.minion = true;
        // On a narrow deck they come from as far off as the rail allows.
        for (let k = 0; k < 5 && this.h.stand(helper, helper) === false; k++) Object.assign(helper, { x: (helper.x + f.x) / 2, z: (helper.z + f.z) / 2 });
        helper.target = f.target;
        this.list.push(helper);
      }
    });
  }

  // ---------------------------------------------------------------- Giving one

  private begin(f: Foe, blow: FoeBlow, now: number, quick = 1) {
    const b = FOE_ATTACKS[blow];
    const style = STYLES[f.kind];
    f.landed = false;
    f.false = quick === 1 && this.h.random() < (style.feint ?? 0);
    this.be(f, "wind", now, b.wind * 1000 * quick * (f.phase ? 0.86 : 1), blow);
    if (blow === "slam") this.tell(f, { t: "slam", x: f.x, z: f.z, r: b.round!, ms: f.until - now }, 60);
  }
  private land(f: Foe, prey: Member | undefined, now: number) {
    const how = f.how as FoeBlow;
    const b = FOE_ATTACKS[how];
    const type = ENEMIES[f.kind];
    f.landed = true;
    this.be(f, "slash", now, b.rest * 1000 * (f.phase ? 0.8 : 1), how);
    const style = STYLES[f.kind];
    f.next = now + b.rest * 1000 + (style.patience[0] + this.h.random() * (style.patience[1] - style.patience[0])) * 1000 * (f.phase ? 0.7 : 1);
    const amount = () => type.damage * b.power * (0.9 + this.h.random() * 0.2);
    if (how === "curse") {
      if (!prey) return;
      // Ink gathers under the one it points at, and bursts a moment later.
      const spot = { x: prey.state.x, z: prey.state.z };
      this.tell(f, { t: "slam", ...spot, r: 2.4, ms: 950 }, 70);
      this.h.later(now + 950, () => this.h.near(spot, 2.4).forEach((m) => m.state.y < this.h.ground(m.state) + 0.7 && this.h.harm(m, amount(), type.name, spot, now + 950, { heavy: true, push: b.push })));
      return;
    }
    // A little grace, so that a guard raised in time on a slow line still counts.
    this.h.later(now + 90, () => {
      if (f.hp <= 0 || f.act !== "slash") return;
      let shot: Member | null = null;
      for (const m of this.h.near(f, Math.max(b.reach, b.round ?? 0) + 1)) {
        const s = m.state;
        if (s.mode !== "foot" || m.deadUntil) continue;
        const hit = b.round ? flat(f, s) < b.round && s.y < this.h.ground(s) + 0.75 : connects(f, f.yaw, b, s, 0.36, (type.scale - 1) * 1.5);
        if (!hit) continue;
        if (how === "shot") {
          if (!shot || flat(shot.state, f) > flat(s, f)) shot = m;
          continue;
        }
        if (this.h.harm(m, amount(), type.name, f, now + 90, b)) {
          // A clean parry leaves it wide open.
          this.be(f, "stagger", now + 90, type.boss ? 1500 : 2000, "front");
          f.next = f.until + 300;
          this.tell(f, { t: "hit", enemy: f.id, amount: 0, by: m.id, parried: true, from: { x: s.x, z: s.z } }, 60);
          return;
        }
      }
      if (how === "shot") {
        const far = shot ? flat(f, (shot as Member).state) : 24;
        this.tell(f, { t: "shot", from: f.id, x: f.x, z: f.z, tx: f.x + Math.sin(f.yaw) * far, tz: f.z + Math.cos(f.yaw) * far, hit: Boolean(shot) }, 90);
        if (shot) this.h.harm(shot, amount(), type.name, f, now + 90, b);
      }
    });
  }

  // ---------------------------------------------------------------- Thinking

  tick(now: number, delta: number) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      if (f.act === "dead") {
        if (f.minion) {
          if (now > f.back) this.list.splice(i, 1);
        } else if (now > f.back && !this.h.near(f.home, 30).length) Object.assign(f, this.spawn(f.kind, f.camp, f.island, f.home, f.roam), { id: f.id, seq: (f.seq ?? 0) + 1 });
        continue;
      }
      this.think(f, now, delta);
      // What is left of a push wears off quickly.
      if (Math.abs(f.px) + Math.abs(f.pz) > 0.01) {
        const k = Math.min(1, delta * 9);
        this.shift(f, f.px * k, f.pz * k);
        f.px *= 1 - k;
        f.pz *= 1 - k;
      }
      f.past.push({ at: now, x: f.x, z: f.z });
      if (f.past.length > 12) f.past.shift();
    }
  }
  private shift(f: Foe, dx: number, dz: number): boolean {
    const next = { x: f.x + dx, z: f.z + dz };
    for (const o of this.list) {
      if (o === f || o.hp <= 0) continue;
      const d = flat(next, o);
      if (d < 1.15 && d > 0.01) {
        next.x += ((next.x - o.x) / d) * (1.15 - d) * 0.5;
        next.z += ((next.z - o.z) / d) * (1.15 - d) * 0.5;
      }
    }
    const planks = this.h.stand(f, next);
    if (planks === false) return false;
    if (planks === null) {
      collide(next, 0.45);
      if (groundHeight(next.x, next.z) < 0.5) return false;
    }
    f.x = next.x;
    f.z = next.z;
    return true;
  }
  private go(f: Foe, way: number, speed: number, delta: number, face = way) {
    f.yaw = turnBy(f.yaw, face, delta * 7);
    if (!this.shift(f, Math.sin(way) * speed * delta, Math.cos(way) * speed * delta)) {
      f.goal = null;
      f.side = -f.side;
    }
  }
  private notices(f: Foe, m: Member): boolean {
    const sight = ENEMIES[f.kind].sight;
    const d = flat(f, m.state);
    if (d > sight) return false;
    // Behind its back, and on soft feet, you can come closer.
    const front = Math.cos(bearing(f, m.state) - f.yaw) > 0.1;
    const soft = m.state.stance === "walk" || m.state.stance === "idle" || m.state.stance === "block";
    return d < sight * (front ? 1 : 0.45) * (soft ? 0.72 : 1);
  }

  private think(f: Foe, now: number, delta: number) {
    const { random } = this.h;
    const type = ENEMIES[f.kind];
    const style = STYLES[f.kind];
    if (!this.h.near(f, 90).length) {
      f.target = null;
      if (f.act !== "idle") this.be(f, "idle", now, 0);
      return;
    }
    const fit = (m: Member | undefined): m is Member => Boolean(m && !m.gone && !m.deadUntil && m.state.mode === "foot" && this.h.open(f, m));
    let prey = f.target ? this.h.member(f.target) : undefined;
    if (!fit(prey) || flat(prey.state, f.home) > 42) {
      f.target = null;
      prey = undefined;
    }
    if (!prey) {
      prey = this.h.near(f, type.sight).filter((m) => fit(m) && this.notices(f, m)).sort((a, b) => flat(a.state, f) - flat(b.state, f))[0];
      if (prey) {
        f.target = prey.id;
        f.next = now + 700 + random() * 900;
        // One shout brings the whole camp.
        for (const o of this.list) if (o !== f && o.camp === f.camp && !o.target && o.hp > 0 && flat(o, f) < 14) [o.target, o.next] = [prey.id, now + 1100 + random() * 1600];
        if (type.boss && !f.announced) {
          f.announced = true;
          for (const m of this.h.near(f, 60)) m.send({ t: "boss", id: f.id, title: type.boss.title, line: type.boss.line });
          // Time for the introduction to play before the first blow.
          this.be(f, "idle", now, 5200);
          f.yaw = bearing(f, prey.state);
          f.next = now + 5400;
        }
      }
    }

    if (f.act === "wind") {
      const b = FOE_ATTACKS[f.how as FoeBlow];
      const t = (now - f.since) / (f.until - f.since);
      // It follows you while it draws back, and is committed once the blow is coming.
      if (prey && t < 0.62) f.yaw = turnBy(f.yaw, bearing(f, prey.state), delta * (type.boss ? 5 : 3.6));
      if (f.false && t > 0.5) {
        f.false = false;
        this.be(f, "guard", now, 0);
        f.next = now + 260;
        return;
      }
      if (b.dash && t > 0.45 && (!prey || flat(prey.state, f) > 1.5)) {
        const speed = b.dash / (((f.until - f.since) / 1000) * 0.55);
        this.shift(f, Math.sin(f.yaw) * speed * delta, Math.cos(f.yaw) * speed * delta);
      }
      if (now >= f.until) this.land(f, prey, now);
      return;
    }
    if (now < f.until && ["slash", "hurt", "stagger", "block", "dodge", "summon", "dead"].includes(f.act)) {
      // Halfway through the follow-through some go straight into another blow.
      if (f.act === "slash" && prey && now > f.since + 330 && f.landed) {
        f.landed = false;
        const more = style.chain[f.how as FoeBlow];
        if (more && flat(prey.state, f) < 3 && random() < (f.phase ? 0.75 : 0.5)) {
          f.yaw = turnBy(f.yaw, bearing(f, prey.state), 0.7);
          this.begin(f, more[Math.floor(random() * more.length)], now, 0.72);
        }
      }
      return;
    }
    if (now < f.until && f.act === "idle" && f.announced && type.boss && prey) return;

    if (prey) {
      const d = flat(prey.state, f);
      const to = bearing(f, prey.state);
      if (style.timid && f.hp < f.max * 0.3 && !f.fleeing && random() < 0.02) f.fleeing = now + 2300;
      if (f.fleeing > now) {
        if (f.act !== "walk") this.be(f, "walk", now, 0);
        return this.go(f, to + Math.PI, type.speed * 1.05, delta);
      }
      if (d > style.ring + 2.6) {
        if (f.act !== "walk") this.be(f, "walk", now, 0);
        // They spread out on the way in, and come from more than one side.
        const order = this.list.filter((o) => o.target === f.target && o.hp > 0 && o.id < f.id).length;
        const fan = Math.min(0.9, d * 0.06) * (order % 2 ? 1 : -1) * Math.ceil(order / 2);
        return this.go(f, to + fan, type.speed * (f.phase ? 1.15 : 1), delta, to);
      }
      const busy = this.list.filter((o) => o !== f && o.target === f.target && o.hp > 0 && (o.act === "wind" || (o.act === "slash" && now < o.since + 400))).length;
      const turns = type.boss ? 9 : f.island >= 2 ? 2 : 1;
      const ready = now >= f.next && busy < turns;
      if (ready) {
        // It settles on a blow first, and then finds the distance for it.
        if (!f.plan || d < FOE_ATTACKS[f.plan].from) {
          const blows = [...style.blows, ...(f.phase ? (style.rage ?? []) : [])].filter((b) => d >= FOE_ATTACKS[b].from);
          // Against a raised guard, a kick.
          const kicks = blows.filter((b) => FOE_ATTACKS[b].breaks || FOE_ATTACKS[b].heavy);
          const pool = prey.state.stance === "block" && kicks.length && random() < 0.6 ? kicks : blows;
          f.plan = pool[Math.floor(random() * pool.length)] ?? null;
        }
        if (f.plan && d <= FOE_ATTACKS[f.plan].to) {
          f.yaw = turnBy(f.yaw, to, 0.9);
          const blow = f.plan;
          f.plan = null;
          return this.begin(f, blow, now);
        }
        if (d > 1.5) {
          if (f.act !== "walk") this.be(f, "walk", now, 0);
          return this.go(f, to, type.speed * (d < 3 ? 0.75 : 1), delta, to);
        }
      }
      if (f.act !== "guard") this.be(f, "guard", now, 0);
      if (now > f.turnAt) {
        f.turnAt = now + 900 + random() * 2200;
        f.side = random() < 0.5 ? 1 : -1;
      }
      const off = Math.max(-1, Math.min(1, d - style.ring));
      const way = to + f.side * (Math.PI / 2 - off * 1.1);
      return this.go(f, way, (1.15 + Math.abs(off) * 0.9) * (type.boss ? 1.2 : 1), delta, to);
    }

    // Nobody about: amble between points near the camp, with pauses.
    f.fleeing = 0;
    if (f.act === "idle" && now < f.until) return;
    if (!f.goal || flat(f, f.goal) < 0.8) {
      this.be(f, "idle", now, 1500 + random() * 4500);
      const a = random() * 6.28;
      f.goal = { x: f.home.x + Math.sin(a) * f.roam * random(), z: f.home.z + Math.cos(a) * f.roam * random() };
      if (f.hp < f.max) f.hp = Math.min(f.max, f.hp + f.max * 0.2);
      f.hurtBy.clear();
      return;
    }
    if (f.act !== "walk") this.be(f, "walk", now, 0);
    this.go(f, bearing(f, f.goal), 1.35, delta);
  }
}
