import { describe, expect, it } from "vitest";
import { lasts, scene, SCENES, type Stage } from "@/pirates/client/scenes";
import { Room } from "@/pirates/server/room";
import { ATTACKS } from "@/pirates/shared/combat";
import { freshSave, type Save, type ToClient, type ToServer } from "@/pirates/shared/protocol";
import { QUEST } from "@/pirates/shared/quests";
import { aboard, ashore, type Deck, deckHeight, drive, footing, keepAboard, MOORINGS, shipOf, stationAt, STATIONS, wind } from "@/pirates/shared/ship";
import { allied, BARKS, CHAPTERS, CHOICES, CREW, LOG } from "@/pirates/shared/story";
import { TONGUE_IDS, WORDS } from "@/pirates/shared/vocabulary";
import { DOCKS, FLOTSAM, flat, groundHeight, ISLANDS, nearestIsland, NPCS, THINGS, towers, TOWER } from "@/pirates/shared/world";

let clock = 5_000_000;
let seed = 52;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const wait = (room: Room, seconds: number) => {
  for (let i = 0; i < seconds * 10; i++) {
    clock += 100;
    room.tick(clock);
  }
};
/** Plays by sending what the browser sends, and never changes the room itself except to keep its own health up. */
class Captain {
  log: ToClient[] = [];
  save!: Save;
  room = new Room({ code: "T", name: "T", open: false, pvp: false, solo: true }, { save: () => {} }, random, () => "2027-01-01");
  constructor(save: Partial<Save> = {}) {
    this.room.join("cap", "Cap", { ...freshSave(), ...save }, (m) => {
      this.log.push(m);
      if (m.t === "save" || m.t === "welcome") this.save = structuredClone(m.save);
    }, clock);
    this.save = structuredClone(this.me.save);
  }
  get me() {
    return this.room.members.get("cap")!;
  }
  do(m: ToServer) {
    this.room.receive("cap", m, clock);
  }
  seen<T extends ToClient["t"]>(t: T) {
    return this.log.filter((m) => m.t === t) as Extract<ToClient, { t: T }>[];
  }
  move(x: number, z: number, y?: number) {
    const s = this.me.state;
    s.hp = s.max;
    if (s.mode === "ship") s.hull = Math.max(s.hull, 90);
    this.do({ t: "move", x, y: s.mode === "foot" ? (y ?? this.room.floor(x, z)) : 0, z, yaw: Math.atan2(x - s.x, z - s.z), stance: s.mode === "ship" ? "sail" : "run", speed: s.mode === "ship" ? 5 : 6 });
  }
  walk(to: { x: number; z: number }, near = 1) {
    for (let i = 0; i < 1500; i++) {
      const s = this.me.state;
      const d = flat(s, to);
      if (d <= near) return;
      const k = Math.min(1, 0.6 / d);
      this.move(s.x + (to.x - s.x) * k, s.z + (to.z - s.z) * k);
      wait(this.room, 0.1);
    }
    throw new Error(`stuck on foot at ${this.me.state.x.toFixed(0)},${this.me.state.z.toFixed(0)} on the way to ${to.x.toFixed(0)},${to.z.toFixed(0)}`);
  }
  sail(to: { x: number; z: number }, near = 18, seconds = 400, until?: () => boolean) {
    let side = 1;
    for (let i = 0; i < seconds * 10; i++) {
      const s = this.me.state;
      const d = flat(s, to);
      if (d <= near || until?.()) return;
      const straight = Math.atan2(to.x - s.x, to.z - s.z);
      for (let turn = 0; turn < 20; turn++) {
        const yaw = straight + side * turn * 0.16;
        if (![6, 14, 24].every((n) => groundHeight(s.x + Math.sin(yaw) * Math.min(n, d), s.z + Math.cos(yaw) * Math.min(n, d)) < -3.4)) continue;
        this.move(s.x + Math.sin(yaw) * 1.1, s.z + Math.cos(yaw) * 1.1);
        break;
      }
      if (i === seconds * 5) side = -1;
      wait(this.room, 0.1);
    }
  }
  /** To an island's jetty, by sea. */
  travel(island: number) {
    const s = this.me.state;
    if (s.mode === "foot" && nearestIsland(s) === island && groundHeight(s.x, s.z) > -3) return;
    this.toSea();
    this.sail(DOCKS[island].berth, 20);
    const at = this.me.state;
    this.do({ t: "move", x: at.x, y: 0, z: at.z, yaw: 0, stance: "sail", speed: 1 });
    this.do({ t: "helm", on: false });
    expect(this.me.state.mode, `landing on ${ISLANDS[island].name}`).toBe("foot");
  }
  toSea() {
    if (this.me.state.mode === "ship") return;
    // From a deck at sea it is one step back to the wheel.
    if (!this.room.voyage.deckOf(this.me.state)) this.walk(DOCKS[nearestIsland(this.me.state)].end, 2);
    this.do({ t: "helm", on: true });
    expect(this.me.state.mode).toBe("ship");
  }
  station(id: string) {
    const moor = MOORINGS[nearestIsland(this.me.state)];
    this.walk(DOCKS[nearestIsland(this.me.state)].end, 1);
    this.walk(ashore(moor, 1.6, -0.81), 0.8);
    this.walk(stationAt(moor, id as never), 2);
    this.do({ t: "use", id });
  }
  solve() {
    const p = this.me.puzzle;
    if (p) this.do({ t: "answer", id: p.puzzle.id, value: p.answers[0] });
    return Boolean(p);
  }
  /** Fires until she drifts, goes alongside, clears the deck and opens her strongbox. */
  take(flag: string) {
    this.toSea();
    const ship = () => this.room.raiders.filter((r) => r.flag === flag && r.hp > 0 && !r.hunting).sort((a, b) => flat(a, this.me.state) - flat(b, this.me.state))[0];
    wait(this.room, 1);
    for (let i = 0; i < 260 && !ship()?.lame; i++) {
      const r = ship();
      if (!r) {
        wait(this.room, 5);
        continue;
      }
      if (flat(r, this.me.state) > 90) this.sail(r, 70, 60, () => Boolean(ship()?.lame));
      const s = this.me.state;
      s.yaw = Math.atan2(r.x - s.x, r.z - s.z) - Math.PI / 2;
      this.do({ t: "fire", side: "port" });
      wait(this.room, 3.2);
      s.hull = Math.max(s.hull, 120);
    }
    const r = ship();
    expect(r.lame, "she is crippled").toBe(true);
    this.sail(r, 25, 60);
    const s = this.me.state;
    this.do({ t: "move", x: s.x, y: 0, z: s.z, yaw: 0, stance: "sail", speed: 1 });
    this.do({ t: "board", id: r.id });
    expect(this.me.state.mode, "aboard the enemy").toBe("foot");
    // A last word from the wheel, still on its way, does not pull anyone off the deck.
    const { x, z } = this.me.state;
    this.do({ t: "move", x: x + 3, y: 0, z: z + 3, yaw: 0, stance: "sail", speed: 9 });
    expect(this.me.state).toMatchObject({ x, z, speed: 0 });
    const deck = this.room.voyage.deckOf(this.me.state)!;
    expect(this.room.floor(this.me.state.x, this.me.state.z)).toBeGreaterThan(1.8);
    for (let i = 0; i < 3000 && !this.room.voyage.prizeOf(this.me.state)?.clear; i++) {
      const foe = this.room.foes.filter((f) => f.camp === deck.id && f.hp > 0).sort((a, b) => flat(a, this.me.state) - flat(b, this.me.state))[0];
      if (foe) {
        const me = this.me.state;
        expect(deckHeight(deck, foe), `${foe.kind} keeps to the deck`).not.toBeNull();
        if (flat(foe, me) > 1.9) {
          const k = Math.min(1, 0.5 / flat(foe, me));
          const p = { x: me.x + (foe.x - me.x) * k, z: me.z + (foe.z - me.z) * k };
          keepAboard(deck, p);
          this.move(p.x, p.z);
        } else this.do({ t: "slash", yaw: Math.atan2(foe.x - me.x, foe.z - me.z), strike: i % 3 ? "right" : "heavy", seen: clock });
        me.hp = me.max;
        this.me.stamina = 100;
      }
      wait(this.room, 0.2);
    }
    expect(this.room.voyage.prizeOf(this.me.state)?.clear, "the deck is taken").toBe(true);
    this.walk(ashore(deck, 0, -4.6), 2.5);
    this.do({ t: "use", id: "strongbox" });
    this.solve();
  }
}
void ATTACKS;

describe("the decks", () => {
  it("can be reached from every jetty, and every station from the gangway", () => {
    for (const [i, d] of MOORINGS.entries()) {
      const end = DOCKS[i].end;
      const p = { x: end.x - Math.sin(DOCKS[i].yaw) * 3, z: end.z - Math.cos(DOCKS[i].yaw) * 3 };
      let y = footing(p.x, p.z, MOORINGS);
      const to = (goal: { x: number; z: number }, near: number) => {
        for (let k = 0; k < 900 && flat(p, goal) > near; k++) {
          const l = flat(p, goal);
          const n = { x: p.x + ((goal.x - p.x) / l) * 0.1, z: p.z + ((goal.z - p.z) / l) * 0.1 };
          if (deckHeight(d, n) !== null || deckHeight(d, p) !== null) keepAboard(d, n);
          const h = footing(n.x, n.z, MOORINGS);
          expect(h - y, `a step up at ${aboard(d, n).u.toFixed(2)},${aboard(d, n).v.toFixed(2)}`).toBeLessThan(0.46);
          [p.x, p.z, y] = [n.x, n.z, h];
        }
        return flat(p, goal);
      };
      expect(to(end, 0.3)).toBeLessThan(0.4);
      expect(to(ashore(d, 1, -0.81), 0.3)).toBeLessThan(0.5);
      expect(y).toBeCloseTo(2.35 * 1.25 - 0.15, 1);
      const paths: Record<string, [number, number][]> = { "hz-wheel": [[2.2, -4.2], [2.2, -7.4], [0.9, -8.2]], "hz-log": [[2.2, -4.2], [2.2, -7.4]], "hz-lamp": [[2.2, -4.2], [2.2, -7.4], [0, -9.8]], "hz-chart": [[0.9, -4.3]], "hz-chest": [[0, -2.2]], "hz-bench": [[1.9, 1.6], [0, 3.6]], "hz-rack": [[1.9, 1.6]], "hz-bell": [[1.9, 1.6], [0, 4]] };
      for (const s of STATIONS) {
        const back = { ...p };
        const y0 = y;
        for (const [u, v] of paths[s.id]) to(ashore(d, u, v), 0.5);
        expect(to(stationAt(d, s.id), 1.9), `${s.id} on island ${i}`).toBeLessThan(2.6);
        [p.x, p.z, y] = [back.x, back.z, y0];
      }
    }
  });
  it("never lets anybody walk off a ship at sea", () => {
    const d: Deck = { id: "x", x: 0, z: -640, yaw: 1, scale: 1.25, kind: "anchor" };
    const p = ashore(d, 0, 3);
    for (let i = 0; i < 4000; i++) {
      const a = random() * 6.28;
      p.x += Math.sin(a) * 0.3;
      p.z += Math.cos(a) * 0.3;
      keepAboard(d, p);
      expect(deckHeight(d, p), JSON.stringify(aboard(d, p))).not.toBeNull();
    }
  });
  it("lie in deep enough water, clear of the land", () => {
    for (const d of MOORINGS) for (let v = -13; v <= 13; v += 2) expect(groundHeight(ashore(d, 0, v).x, ashore(d, 0, v).z), d.id).toBeLessThan(-3);
  });
});

describe("the wind", () => {
  it("drives a ship best from behind and worst from ahead, and never faster than the server allows", () => {
    for (let t = 0; t < 4_000_000; t += 7000) {
      const w = wind(t);
      expect(w.force).toBeGreaterThan(0.5);
      expect(w.force).toBeLessThan(1.3);
      for (let h = 0; h < 6.3; h += 0.3) expect(drive(h, w, 4)).toBeLessThanOrEqual(1.1);
      expect(drive(w.to + 0.6, w)).toBeGreaterThan(drive(w.to + 2.4, w));
    }
  });
});

describe("the story", () => {
  it("is whole: every scene has its choice, every hand a place, every word a meaning", () => {
    expect(WORDS).toHaveLength(170);
    const chosen = CHAPTERS.flatMap((c) => c.steps).flatMap((s) => (s.goal.type === "choose" ? [s.goal.choice] : []));
    expect(chosen.sort()).toEqual(CHOICES.map((c) => c.id).sort());
    expect(CHAPTERS.flatMap((c) => c.steps).flatMap((s) => s.joins ?? [])).toEqual(CREW.map((c) => c.id));
    for (const h of CREW) expect(NPCS.find((n) => n.id === h.id)?.recruit).toBe(true);
    for (const l of LOG) expect(CHAPTERS.find((c) => c.id === l.chapter)!.steps.length).toBeGreaterThan(l.step);
    for (const k of ["meet", "deck", "lame", "half"] as const) for (const w of ["thorne", "vane"] as const) expect(BARKS[w][k].length).toBeGreaterThan(0);
    for (const i of ISLANDS.keys()) expect(CHAPTERS.some((c) => c.island === i), ISLANDS[i].name).toBe(true);
    void TONGUE_IDS;
  });
  it("has a film for everything the server asks to be shown", () => {
    const aim = { x: 0, y: 0, z: 0 } as never;
    const stage = new Proxy({}, { get: (_, k) => (k === "isle" ? () => [aim, aim] : ["actor", "act", "bell", "weather", "sound"].includes(String(k)) ? () => {} : () => aim) }) as Stage;
    const asked = [
      ...CHAPTERS.flatMap((c) => c.steps).flatMap((s) => s.scene ?? []), ...CHOICES.flatMap((c) => c.options.map((o) => `after-${c.id}-${o.id}`)),
      "found-log", "found-lamp", "found-bell", "signed", "freed", ...[1, 2, 3, 4].flatMap((i) => [`scrap-${i}`, `land-${i}`]),
    ];
    for (const id of asked) {
      const takes = scene(id, stage);
      expect(takes?.length, id).toBeGreaterThan(0);
      for (const t of takes!) {
        expect(Boolean(t.title || t.says), id).toBe(true);
        expect(lasts(t)).toBeGreaterThan(2);
      }
    }
    expect([...asked].sort()).toEqual([...SCENES].sort());
    expect(scene("nothing", stage)).toBeNull();
  });
  const play = (route: Record<string, string>) => {
    const c = new Captain({ unlocked: 4, coins: 3000, weapon: "vellums-sabre", items: { rum: 5, "vellums-sabre": 1 }, quests: { m0: { step: -1, n: 0 }, m1: { step: -1, n: 0 }, m2: { step: -1, n: 0 }, m3: { step: -1, n: 0 }, m4: { step: 0, n: 0 } } });
    for (const chapter of CHAPTERS) {
      for (let guard = 0; guard < 16 && c.me.save.quests[chapter.id]?.step !== -1; guard++) {
        const step = c.me.save.quests[chapter.id].step;
        const g = QUEST.get(chapter.id)!.steps[step].goal;
        if (process.env.TRACE) console.log(chapter.id, step, g.type);
        const s = c.me.state;
        if (g.type === "aboard") {
          c.walk(DOCKS[0].end, 1);
          c.walk(ashore(MOORINGS[0], 1.5, -0.81), 0.8);
          wait(c.room, 0.3);
        } else if (g.type === "search") {
          if (c.me.state.mode === "ship") c.travel(Math.min(4, chapter.island));
          for (const id of g.things) c.station(id);
          c.solve();
        } else if (g.type === "talk") {
          const npc = NPCS.find((n) => n.id === g.npc)!;
          c.travel(npc.island);
          c.walk(npc.at, 3);
          for (let i = 0; i < 4 && c.me.save.quests[chapter.id].step === step; i++) {
            c.do({ t: "use", id: g.npc });
            c.do({ t: "say-next", npc: g.npc });
          }
        } else if (g.type === "choose") {
          expect(c.seen("choice").at(-1)?.id).toBe(g.choice);
          c.do({ t: "choose", id: g.choice, option: "nonsense" });
          expect(c.me.save.choices[g.choice]).toBeUndefined();
          c.do({ t: "choose", id: g.choice, option: route[g.choice] });
        } else if (g.type === "sail" || g.type === "flee") {
          c.toSea();
          c.sail({ x: s.x > 0 ? -20 : 120, z: -640 }, 30, 120, () => c.me.save.quests[chapter.id].step !== step);
          c.sail({ x: 60, z: -560 }, 30, 120, () => c.me.save.quests[chapter.id].step !== step);
          c.sail({ x: -60, z: -680 }, 30, 120, () => c.me.save.quests[chapter.id].step !== step);
        } else if (g.type === "climb") {
          const t = towers.find((x) => x.island === g.island)!;
          c.travel(g.island);
          c.walk({ x: t.at.x + 1.5, z: t.at.z }, 1);
          c.move(t.at.x + 1, t.at.z, t.at.y + TOWER);
          wait(c.room, 0.3);
          c.move(t.at.x + 2.3, t.at.z);
        } else if (g.type === "salvage") {
          c.toSea();
          for (const f of [...FLOTSAM].sort((a, b) => flat(a, c.me.state) - flat(b, c.me.state)).slice(0, 5)) {
            if (c.me.save.quests[chapter.id].step !== step) break;
            c.sail(f, 12, 200);
            c.do({ t: "use", id: f.id });
            c.solve();
          }
        } else if (g.type === "visit") c.travel(g.island);
        else if (g.type === "map") {
          const t = THINGS.find((x) => x.id === `map-${g.island}`)!;
          c.travel(g.island);
          c.walk(t.at, 2);
          c.do({ t: "use", id: t.id });
        } else if (g.type === "solve") {
          c.toSea();
          for (const f of FLOTSAM) {
            if (c.me.save.quests[chapter.id].step !== step) break;
            c.sail(f, 12, 200);
            c.do({ t: "use", id: f.id });
            c.solve();
          }
        } else if (g.type === "board") c.take("errata");
        else if (g.type === "duel") {
          c.toSea();
          wait(c.room, 2);
          if (g.who === "vane") expect(c.room.raiders.some((r) => r.flag === "ally")).toBe(allied(c.me.save));
          c.take(g.who === "thorne" ? "comma" : "silence");
        } else if (g.type === "defeat") {
          c.travel(g.island);
          for (const f of c.room.foes.filter((f) => f.camp === "c3a")) {
            c.walk(f, 2);
            for (let i = 0; i < 200 && f.hp > 0; i++) {
              if (flat(f, c.me.state) > 2) c.walk(f, 1.8);
              c.me.stamina = 100;
              c.do({ t: "slash", yaw: Math.atan2(f.x - c.me.state.x, f.z - c.me.state.z), strike: "right", seen: clock });
              wait(c.room, 0.4);
            }
          }
        } else if (g.type === "fit") {
          c.station("hz-bench");
          c.do({ t: "fit", part: "sails" });
          c.do({ t: "fit", part: "hull" });
        } else if (g.type === "won") {
          // Chapter five of the older story has its own test; here its ending is taken as played.
          c.me.save.won = true;
          c.room.join("cap", "Cap", c.me.save, (m) => void c.log.push(m), clock);
          (c.room as unknown as { recount(m: unknown, id: string): void }).recount(c.me, "b6");
        } else if (g.type === "reach") {
          c.toSea();
          c.sail(g, g.r - 20, 300);
          wait(c.room, 0.5);
        }
      }
      expect(c.me.save.quests[chapter.id]?.step, `${chapter.id} is finished`).toBe(-1);
    }
    return c;
  };
  it("can be played to the end as an honest captain", () => {
    const c = play({ secret: "tell", mercy: "spare", sisters: "tell", name: "free" });
    expect(c.me.save.crew).toEqual(["juno", "teo", "bastian", "salim", "amara"]);
    expect(c.me.save.trophies).toEqual(expect.arrayContaining(["horizon", "hands", "boarder", "thorne", "vane"]));
    expect(c.me.save.items["first-log"]).toBe(1);
    expect(c.seen("scene").at(-1)?.id).toBe("freed");
  }, 60_000);
  it("can be played to the end as a hard one, and the sea remembers it", () => {
    const c = play({ secret: "keep", mercy: "plunder", sisters: "hide", name: "sign" });
    expect(c.me.save.horizon).toEqual({ hull: 3, sails: 3, guns: 3 });
    expect(shipOf(c.me.save).hull).toBe(190 + 180);
    expect(c.seen("scene").at(-1)?.id).toBe("signed");
  }, 60_000);
  it("gives the ship and her improvements to nobody who has not earned or paid for them", () => {
    const c = new Captain({ coins: 5000 });
    c.do({ t: "fit", part: "guns" });
    c.do({ t: "anchor" });
    c.do({ t: "choose", id: "name", option: "free" });
    c.do({ t: "board", id: "s1" });
    c.do({ t: "use", id: "strongbox" });
    c.do({ t: "use", id: "hz-wheel" });
    expect([c.me.save.coins, c.me.save.ship, c.me.save.horizon.guns, c.me.state.mode]).toEqual([5000, "sloop", 0, "foot"]);
  });
  it("lets a captain drop anchor, walk the deck and sail on from the same place", () => {
    const c = new Captain({ ship: "horizon", quests: { b0: { step: -1, n: 0 } }, at: { x: 0, z: -640, mode: "ship" } });
    c.do({ t: "anchor" });
    expect(c.me.state.mode).toBe("foot");
    expect(c.me.state.y).toBeGreaterThan(3);
    const deck = c.room.voyage.deckOf(c.me.state)!;
    c.walk(stationAt(deck, "hz-wheel"), 1.5);
    c.do({ t: "helm", on: true });
    expect(c.me.state).toMatchObject({ mode: "ship", x: 0, z: -640 });
    wait(c.room, 2);
    expect(c.room.voyage.decks).toHaveLength(0);
  });
});
