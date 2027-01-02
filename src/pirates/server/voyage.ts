/**
 * The ships of the story and the decks people walk on at sea: who hunts whom, when a ship is crippled, what happens when she is boarded.
 * The room owns players, rewards and quests; this owns everything that floats.
 */
import type { Goal } from "../shared/quests";
import type { RaiderState, ToClient } from "../shared/protocol";
import { aboard, ashore, type Deck, MOORINGS, wind } from "../shared/ship";
import { allied, BARKS, COMMA, STILLWATER } from "../shared/story";
import { type EnemyKind, flat, groundHeight, SEA_LANES } from "../shared/world";
import type { Foe, Foes } from "./foes";
import type { Random } from "./puzzles";
import type { Member } from "./room";

export interface Raider extends RaiderState {
  lane: number;
  tier: number;
  reload: number;
  back: number;
  hurtBy: Set<string>;
  /** Until when she drifts, after being crippled. */
  lameUntil: number;
  /** Held with grapples. */
  held?: boolean;
  /** Moods of the captains who have one. */
  mood: "near" | "rake" | "away";
  moodUntil: number;
  told: string[];
  /** Hunts, but is not to be fought yet. */
  hunting?: boolean;
  mists: number;
}
export interface Prize extends Deck {
  raider: Raider;
  looted: Set<string>;
  settled?: boolean;
}
export interface Hooks {
  random: Random;
  crew(): Member[];
  near(p: { x: number; z: number }, r: number): Member[];
  goal(m: Member, test: (g: Goal) => boolean): boolean;
  later(at: number, run: () => void): void;
  shipHit(m: Member, amount: number, by: string, now: number): void;
  /** Nobody is left standing on a deck that was boarded. */
  taken(deck: Prize, now: number): void;
  /** A ship goes down, or strikes her colours for good. */
  lost(r: Raider, now: number): void;
}
const NAMES: Record<Raider["flag"], string> = { errata: "an Errata raider", comma: "the Red Comma", silence: "The Silence", ally: "the Red Comma" };
const TAKERS: Record<Raider["flag"], (tier: number) => EnemyKind[]> = {
  errata: (tier) => [["deckhand", "deckhand", "raider"], ["deckhand", "raider", "raider"], ["raider", "raider", "musketeer"], ["raider", "raider", "brute"]][tier] as EnemyKind[],
  comma: () => ["raider", "raider", "thorne"],
  silence: () => ["drowned", "drowned", "vane"],
  ally: () => [],
};
const turnBy = (from: number, to: number, most: number) => from + Math.max(-most, Math.min(most, Math.atan2(Math.sin(to - from), Math.cos(to - from))));

export class Voyage {
  readonly ships: Raider[] = [];
  readonly decks: (Deck | Prize)[] = [];
  private looked = 0;
  constructor(
    private h: Hooks,
    private foes: Foes,
  ) {
    SEA_LANES.forEach((lane, i) => this.ships.push(this.launch(lane.id, "errata", lane, 70 + lane.tier * 25, lane.tier, i)));
  }
  private launch(id: string, flag: Raider["flag"], at: { x: number; z: number }, hp: number, tier: number, lane = -1): Raider {
    return { id, flag, lane, tier, x: at.x, z: at.z, yaw: this.h.random() * 6, speed: 0, hp, max: hp, reload: 0, back: 0, hurtBy: new Set(), lame: false, lameUntil: 0, mood: "near", moodUntil: 0, told: [], mists: 0 };
  }
  get all(): Deck[] {
    return [...MOORINGS, ...this.decks];
  }
  deckOf(p: { x: number; z: number }): Deck | Prize | null {
    return this.decks.find((d) => flat(d, p) < 23) ?? null;
  }
  prizeOf(p: { x: number; z: number }): Prize | null {
    const d = this.deckOf(p);
    return d && "raider" in d ? d : null;
  }
  private bark(r: Raider, kind: keyof (typeof BARKS)["vane"], once = true) {
    const who = r.flag === "comma" ? "thorne" : r.flag === "silence" ? "vane" : null;
    if (!who || (once && r.told.includes(kind))) return;
    r.told.push(kind);
    const lines = BARKS[who][kind];
    if (!lines.length) return;
    const text = lines[Math.floor(this.h.random() * lines.length)];
    this.h.near(r, 260).forEach((m) => m.send({ t: "bark", who, text }));
  }
  barkOn(d: Prize, kind: "deck" | "half") {
    this.bark(d.raider, kind);
  }

  // ------------------------------------------------------------ Damage

  holed(r: Raider, m: Member | null, amount: number, now: number) {
    if (r.hp <= 0 || r.held || r.hunting || r.flag === "ally") return;
    const story = r.flag !== "errata";
    r.hp = Math.max(story ? 1 : 0, r.hp - amount);
    if (m) r.hurtBy.add(m.id);
    if (r.hp <= 0) return this.h.lost(r, now);
    // The Silence goes into the mist and comes out of it somewhere else.
    if (r.flag === "silence" && r.hp < r.max * (r.mists ? 0.45 : 0.72) && r.mists < 2) {
      r.mists++;
      this.bark(r, "mist", false);
      const prey = m?.state ?? r;
      const a = prey.yaw + Math.PI + (this.h.random() - 0.5) * 1.2;
      const to = { x: prey.x + Math.sin(a) * 85, z: prey.z + Math.cos(a) * 85 };
      if (groundHeight(to.x, to.z) < -8) Object.assign(r, to, { yaw: prey.yaw, reload: now + 2600 });
      return;
    }
    if (!r.lame && r.hp <= r.max * 0.3) {
      r.lame = true;
      r.lameUntil = now + (story ? 120_000 : 32_000);
      this.bark(r, "lame");
      this.h.near(r, 240).forEach((o) => o.send({ t: "note", text: "She is crippled! Take in sail, go alongside and board her." }));
    }
  }

  // ------------------------------------------------------------ Boarding and anchoring

  board(m: Member, id: string, now: number): string | null {
    const r = this.ships.find((x) => x.id === id);
    const s = m.state;
    if (!r || s.mode !== "ship" || flat(r, s) > 60) return null;
    if (!r.lame && !r.held) return "She is still fighting. Cripple her first.";
    if (Math.abs(s.speed) > 7) return "Too fast to throw a grapple. Take in some sail.";
    let deck = this.decks.find((d): d is Prize => d.prize === r.id);
    if (!deck) {
      r.held = true;
      r.speed = 0;
      deck = { id: `prize-${r.id}-${Math.round(now / 1000)}`, x: r.x, z: r.z, yaw: r.yaw, scale: r.flag === "errata" ? 1.05 : 1.25, kind: "prize", prize: r.id, raider: r, looted: new Set() };
      this.decks.push(deck);
      const places = [[0.9, -4.9], [-1, 0.9], [0, 4.6], [1, 5.6], [-0.9, -4.6]];
      TAKERS[r.flag](r.tier).forEach((kind, i) => {
        const at = ashore(deck!, places[i][0], places[i][1]);
        const f = this.foes.spawn(kind, deck!.id, -1, at, 0.1);
        f.minion = true;
        f.next = now + 2600 + i * 500;
        this.foes.list.push(f);
      });
      this.h.later(now + 1500, () => this.bark(r, "deck"));
    }
    const at = ashore(deck, -1.1, 3.6);
    Object.assign(s, { mode: "foot", stance: "idle", x: at.x, z: at.z, yaw: deck.yaw + Math.PI, speed: 0 });
    return "";
  }
  anchor(m: Member): Deck {
    const s = m.state;
    const id = `anchor-${m.id}`;
    const old = this.decks.findIndex((d) => d.id === id);
    if (old >= 0) this.decks.splice(old, 1);
    const deck: Deck = { id, x: s.x, z: s.z, yaw: s.yaw, scale: 1.25, kind: "anchor" };
    this.decks.push(deck);
    const at = ashore(deck, 0.9, -9.3);
    Object.assign(s, { mode: "foot", stance: "idle", x: at.x, z: at.z, speed: 0 });
    return deck;
  }
  /** Back to the wheel of one's own ship. Returns where she lies. */
  cast(m: Member): { x: number; z: number; yaw: number } | null {
    const d = this.deckOf(m.state);
    if (!d) return null;
    if (d.kind === "anchor") return { x: d.x, z: d.z, yaw: d.yaw };
    const side = { x: Math.cos(d.yaw) * -15, z: -Math.sin(d.yaw) * -15 };
    return { x: d.x + side.x, z: d.z + side.z, yaw: d.yaw };
  }

  // ------------------------------------------------------------ The clock

  tick(now: number, delta: number) {
    if (now - this.looked > 700) {
      this.looked = now;
      this.cast_(now);
      this.sweep(now);
    }
    for (const r of this.ships) this.sail(r, now, delta);
  }
  /** Puts the captains of the story on the sea when somebody's chapter has come to them, and takes them off again. */
  private cast_(now: number) {
    const crew = this.h.crew().filter((m) => !m.gone);
    const wants = (who: "thorne" | "vane") => crew.filter((m) => this.h.goal(m, (g) => g.type === "duel" && g.who === who));
    const keep = (id: string, wanted: boolean, make: () => Raider) => {
      const i = this.ships.findIndex((s) => s.id === id);
      if (wanted && i < 0) this.ships.push(make());
      else if (!wanted && i >= 0 && !this.ships[i].held) this.ships.splice(i, 1);
    };
    keep("comma", wants("thorne").length > 0, () => this.launch("comma", "comma", COMMA, 240, 1));
    const last = wants("vane");
    keep("silence", last.length > 0, () => this.launch("silence", "silence", { x: STILLWATER.x + 20, z: STILLWATER.z - 110 }, 400, 3));
    // Friends and enemies made along the way turn up at the end.
    const friend = crew.find((m) => allied(m.save) && this.h.goal(m, (g) => (g.type === "duel" && g.who === "vane") || (g.type === "choose" && g.choice === "name")));
    keep("friend", Boolean(friend), () => this.launch("friend", "ally", { x: STILLWATER.x - 110, z: STILLWATER.z + 40 }, 300, 2));
    keep("grudge", last.length > 0 && !friend, () => this.launch("grudge", "errata", { x: STILLWATER.x + 130, z: STILLWATER.z + 30 }, 130, 2));
    const chased = crew.find((m) => m.state.mode === "ship" && this.h.goal(m, (g) => g.type === "flee"));
    keep("hunter", Boolean(chased), () => {
      const s = chased!.state;
      const r = this.launch("hunter", "silence", { x: s.x - Math.sin(s.yaw) * 120, z: s.z - Math.cos(s.yaw) * 120 }, 400, 2);
      return Object.assign(r, { hunting: true, yaw: s.yaw, reload: now + 7000 });
    });
  }
  /** Decks nobody stands on are let go. */
  private sweep(now: number) {
    for (let i = this.decks.length - 1; i >= 0; i--) {
      const d = this.decks[i];
      const on = this.h.crew().filter((m) => m.state.mode === "foot" && !m.deadUntil && this.deckOf(m.state) === d && Math.abs(aboard(d, m.state).v) < 15);
      if ("raider" in d) {
        if (!d.clear && !this.foes.list.some((f) => f.camp === d.id && f.hp > 0)) {
          d.clear = true;
          this.h.taken(d, now);
        }
        if (on.length) continue;
        this.decks.splice(i, 1);
        for (let k = this.foes.list.length - 1; k >= 0; k--) if (this.foes.list[k].camp === d.id) this.foes.list.splice(k, 1);
        const r = d.raider;
        r.held = r.lame = false;
        if (d.clear) {
          if (r.flag === "errata") {
            r.hp = 0;
            this.h.lost(r, now);
          }
        } else r.hp = Math.round(r.max * 0.6);
      } else if (!on.length) this.decks.splice(i, 1);
    }
  }
  foeFell(f: Foe) {
    const d = this.decks.find((x): x is Prize => x.id === f.camp);
    return d ?? null;
  }

  private sail(r: Raider, now: number, delta: number) {
    if (r.held) return;
    if (r.hp <= 0) {
      const lane = SEA_LANES[r.lane];
      if (lane && now > r.back && !this.h.near(lane, 200).length) Object.assign(r, { x: lane.x, z: lane.z, hp: r.max, speed: 0, lame: false });
      return;
    }
    if (r.lame) {
      r.speed += (0.3 - r.speed) * delta * 0.8;
      r.x += Math.sin(r.yaw) * r.speed * delta;
      r.z += Math.cos(r.yaw) * r.speed * delta;
      if (now > r.lameUntil) {
        r.lame = false;
        r.hp = Math.round(r.max * 0.5);
      }
      return;
    }
    const lane = SEA_LANES[r.lane] ?? { x: r.flag === "comma" ? COMMA.x : STILLWATER.x, z: r.flag === "comma" ? COMMA.z : STILLWATER.z };
    const story = r.flag !== "errata";
    const ships = this.h.crew().filter((m) => !m.gone && !m.deadUntil && m.state.mode === "ship" && m.save.unlocked >= (r.lane < 0 ? 0 : r.tier));
    const reach = story ? 320 : 190;
    const prey = ships.filter((m) => flat(m.state, r) < reach && (story || r.lane < 0 || flat(m.state, lane) < 330)).sort((a, b) => flat(a.state, r) - flat(b.state, r))[0];
    if (!prey && !this.h.near(r, 700).length) return;
    if (r.flag === "ally") return this.help(r, now, delta);
    let goal: { x: number; z: number } = prey?.state ?? { x: lane.x + Math.sin(now / 21_000 + r.lane) * 70, z: lane.z + Math.cos(now / 21_000 + r.lane) * 70 };
    let pace = prey ? 8.6 : 4.5;
    let want: number;
    const range = prey ? flat(prey.state, r) : 999;
    if (prey && story) {
      if (range < 230) this.bark(r, "meet");
      [goal, pace] = this.cunning(r, prey, range, now);
      want = Math.atan2(goal.x - r.x, goal.z - r.z);
    } else {
      want = Math.atan2(goal.x - r.x, goal.z - r.z);
      if (prey && range < 95) want += (Math.sin(r.yaw - want) >= 0 ? 1 : -1) * (range < 45 ? 2.1 : Math.PI / 2);
    }
    this.steer(r, want, pace, delta, story ? 0.55 : 0.4);
    if (prey) this.shoot(r, prey, range, now);
  }
  /** How a captain who thinks sails: she works round to your stern, rakes it, and opens the range while her guns are loaded. */
  private cunning(r: Raider, prey: Member, range: number, now: number): [{ x: number; z: number }, number] {
    const p = prey.state;
    const [s, c] = [Math.sin(p.yaw), Math.cos(p.yaw)];
    if (r.hunting) return [{ x: p.x - s * 20, z: p.z - c * 20 }, range > 150 ? 13.5 : range < 55 ? 7 : 10.2];
    if (now > r.moodUntil) {
      const hurt = r.hp < r.max * 0.55;
      r.mood = r.reload > now + 2500 ? "away" : r.mood === "rake" ? "near" : "rake";
      r.moodUntil = now + (r.mood === "away" ? 4500 : 8000);
      if (r.mood === "away" && hurt) this.bark(r, "flee");
    }
    if (r.mood === "away") {
      // Downwind, where she is quickest.
      const w = wind(now);
      return [{ x: r.x + Math.sin(w.to) * 60, z: r.z + Math.cos(w.to) * 60 }, r.flag === "comma" ? 12 : 10];
    }
    const side = (r.x - p.x) * c - (r.z - p.z) * s >= 0 ? 1 : -1;
    if (r.mood === "rake") return [{ x: p.x - s * 42 + c * side * 18, z: p.z - c * 42 - s * side * 18 }, r.flag === "comma" ? 11.6 : 10.4];
    return [{ x: p.x + s * 14 + c * side * 62, z: p.z + c * 14 - s * side * 62 }, r.flag === "comma" ? 10.8 : 10];
  }
  private steer(r: Raider, want: number, pace: number, delta: number, turn: number) {
    for (const ahead of [26, 45]) if (groundHeight(r.x + Math.sin(r.yaw) * ahead, r.z + Math.cos(r.yaw) * ahead) > -7) want = r.yaw + 1.4;
    r.yaw = turnBy(r.yaw, want, turn * delta);
    r.speed += (pace - r.speed) * delta * 0.5;
    r.x += Math.sin(r.yaw) * r.speed * delta;
    r.z += Math.cos(r.yaw) * r.speed * delta;
  }
  private shoot(r: Raider, prey: Member, range: number, now: number) {
    if (now < r.reload || range > 125) return;
    const s = prey.state;
    const on = (side: "port" | "starboard") => Math.cos(Math.atan2(s.x - r.x, s.z - r.z) - (r.yaw + (side === "port" ? Math.PI / 2 : -Math.PI / 2)));
    // The hunter has a gun in her bow.
    const side = (["port", "starboard"] as const).find((x) => on(x) > (r.hunting ? -2 : 0.84));
    if (!side) return;
    r.reload = now + (r.flag === "errata" ? 6200 : r.flag === "comma" ? 5200 : 5600);
    // From right behind, a broadside goes through the whole length of a ship.
    const astern = Math.cos(Math.atan2(r.x - s.x, r.z - s.z) - s.yaw) < -0.72;
    const rake = astern && r.flag !== "errata" && !r.hunting;
    let hits = 0;
    for (let i = 0; i < 5; i++) if (this.h.random() < (r.hunting ? 0.3 : r.flag === "errata" ? 0.52 : 0.6) - range / 330) hits++;
    const flight = Math.round((range / 62) * 1000);
    this.h.near(r, 420).forEach((m) => m.send({ t: "volley", from: r.id, side, to: prey.id, hits, flight }));
    if (!hits) return;
    if (rake) this.bark(r, "rake", false);
    this.h.later(now + flight, () => {
      this.h.shipHit(prey, hits * (4.5 + r.tier * 1.3) * (rake ? 1.5 : 1), NAMES[r.flag], now + flight);
      if (r.flag === "comma" && hits >= 2 && this.h.random() < 0.5) prey.send({ t: "torn", ms: 6000 });
    });
  }
  /** A friend keeps to the far side of the enemy and fires on her. */
  private help(r: Raider, now: number, delta: number) {
    const foe = this.ships.find((x) => x.flag === "silence" && !x.hunting);
    if (!foe || foe.held || foe.lame) return this.steer(r, r.yaw + 0.2, 3, delta, 0.3);
    const range = flat(foe, r);
    let want = Math.atan2(foe.x - r.x, foe.z - r.z);
    if (range < 85) want += (Math.sin(r.yaw - want) >= 0 ? 1 : -1) * (range < 50 ? 2.1 : Math.PI / 2);
    this.steer(r, want, 10.5, delta, 0.5);
    if (now < r.reload || range > 120) return;
    r.reload = now + 8000;
    const side = Math.sin(Math.atan2(foe.x - r.x, foe.z - r.z) - r.yaw) > 0 ? "port" : "starboard";
    const flight = Math.round((range / 62) * 1000);
    this.h.near(r, 420).forEach((m) => m.send({ t: "volley", from: r.id, side, to: foe.id, hits: 2, flight } satisfies ToClient));
    this.h.later(now + flight, () => this.holed(foe, null, 13, now + flight));
  }
}
