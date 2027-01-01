import { beforeEach, describe, expect, it } from "vitest";
import { makePuzzle } from "@/pirates/server/puzzles";
import { Room } from "@/pirates/server/room";
import { freshSave, type Grade, GRADES, type Save, type ToClient, type ToServer } from "@/pirates/shared/protocol";
import { QUEST, QUESTS } from "@/pirates/shared/quests";
import { lettersFor, plain, TONGUE_IDS, WORDS } from "@/pirates/shared/vocabulary";
import { CHESTS, DOCKS, FLOTSAM, flat, floor, groundHeight, NPCS, SEA_LANES, THINGS } from "@/pirates/shared/world";

let clock = 1_000_000;
let seed = 1;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const saved = new Map<string, Save>();
const makeRoom = (over = {}) => new Room({ code: "TEST1", name: "Test", open: true, pvp: false, solo: false, ...over }, { save: (id, s) => void saved.set(id, structuredClone(s)) }, random, () => "2027-01-01");

/** A player driven by the test. It walks and sails no faster than the rules allow. */
class Bot {
  log: ToClient[] = [];
  save!: Save;
  constructor(readonly room: Room, readonly id: string, save: Save = freshSave()) {
    room.join(id, id, save, (m) => {
      this.log.push(m);
      if (m.t === "save" || m.t === "welcome") this.save = m.save;
    }, clock);
  }
  get me() {
    return this.room.members.get(this.id)!;
  }
  do(m: ToServer) {
    this.room.receive(this.id, m, clock);
  }
  last<T extends ToClient["t"]>(t: T) {
    return this.log.filter((m) => m.t === t).at(-1) as Extract<ToClient, { t: T }> | undefined;
  }
  step(x: number, z: number, stance: "run" | "walk" = "run") {
    const s = this.me.state;
    this.do({ t: "move", x, y: s.mode === "foot" ? floor(x, z) : 0, z, yaw: 0, stance, speed: 5 });
  }
  go(to: { x: number; z: number }, near = 1, stance: "run" | "walk" = "run") {
    let side = 1;
    for (let i = 0; i < 4000; i++) {
      const s = this.me.state;
      if (this.me.deadUntil) this.rise();
      const d = flat(s, to);
      if (d <= near) {
        if (s.mode === "foot") this.do({ t: "move", x: s.x, y: s.y, z: s.z, yaw: 0, stance: "idle", speed: 0 });
        return;
      }
      // Sea battles have their own test; here the ship is kept afloat.
      if (s.mode === "ship") s.hull = 200;
      const pace = s.mode === "ship" ? 1.1 : stance === "walk" ? 0.25 : 0.65;
      const k = Math.min(1, pace / d);
      if (s.mode === "ship") {
        // Steers round land as a helmsman would, keeping to one side until it is clear.
        const straight = Math.atan2(to.x - s.x, to.z - s.z);
        for (let turn = 0; turn < 20; turn++) {
          const yaw = straight + side * turn * 0.16;
          const clear = [6, 14, 24].every((n) => groundHeight(s.x + Math.sin(yaw) * Math.min(n, d), s.z + Math.cos(yaw) * Math.min(n, d)) < -3.4);
          if (!clear) continue;
          this.step(s.x + Math.sin(yaw) * Math.min(pace, d), s.z + Math.cos(yaw) * Math.min(pace, d));
          break;
        }
        if (i === 2000) side = -side;
      } else this.step(s.x + (to.x - s.x) * k, s.z + (to.z - s.z) * k, stance);
      wait(this.room, 0.1);
    }
    throw new Error(`${this.id} never reached ${to.x},${to.z}, stuck at ${this.me.state.x},${this.me.state.z}`);
  }
  rise() {
    wait(this.room, 4);
    this.do({ t: "rise" });
  }
  /** Knows the answer because the test can see inside the room. */
  solve() {
    const r = this.me.puzzle;
    if (!r) throw new Error(`no puzzle: ${JSON.stringify(this.last("note"))}`);
    const value = r.puzzle.options?.find((o) => r.answers.includes(plain(o))) ?? r.answers[0];
    this.do({ t: "answer", id: r.puzzle.id, value });
  }
  fight(kinds: string[], count: number) {
    let won = 0;
    for (let i = 0; i < 60_000 && won < count; i++) {
      if (this.me.deadUntil) this.rise();
      const f = this.room.foes.filter((f) => f.hp > 0 && kinds.includes(f.kind) && f.island === island(this)).sort((a, b) => flat(a, this.me.state) - flat(b, this.me.state))[0];
      if (!f) {
        wait(this.room, 1);
        continue;
      }
      const s = this.me.state;
      const d = flat(s, f);
      if (d > 2.2) {
        const k = Math.min(1, 0.65 / d);
        this.step(s.x + (f.x - s.x) * k, s.z + (f.z - s.z) * k);
      } else {
        const act = f.act === "wind" ? "block" : "idle";
        this.do({ t: "move", x: s.x, y: s.y, z: s.z, yaw: Math.atan2(f.x - s.x, f.z - s.z), stance: act, speed: 0 });
        if (act === "idle") this.do({ t: "slash", yaw: Math.atan2(f.x - s.x, f.z - s.z) });
      }
      if (s.hp < 45) this.do({ t: "drink", item: "rum" });
      wait(this.room, 0.1);
      if (f.hp <= 0) won++;
    }
    expect(won).toBe(count);
  }
}
const island = (b: Bot) => DOCKS.map((d) => flat(d.root, b.me.state)).reduce((best, d, i, all) => (d < all[best] ? i : best), 0);
const wait = (room: Room, seconds: number) => {
  for (let i = 0; i < seconds * 10; i++) room.tick((clock += 100));
};
const at = (id: string) => [...NPCS, ...CHESTS, ...THINGS].find((x) => x.id === id)!.at;

beforeEach(() => {
  seed = 42;
});

describe("puzzles", () => {
  it("can be answered at every grade, in every language, and never show the answer", () => {
    for (const tongue of TONGUE_IDS)
      for (const grade of Object.keys(GRADES) as Grade[])
        for (const kind of ["lock", "cipher", "riddle", "shrine", "lantern"] as const)
          for (let island = 0; island < 5; island++) {
            const r = makePuzzle("p", "s", kind, island, tongue, grade, [], random, 0);
            const p = r.puzzle;
            if (p.options) {
              expect(p.options.filter((o) => r.answers.includes(plain(o))), `${kind} ${grade} ${tongue}`).toHaveLength(1);
              expect(new Set(p.options.map(plain)).size).toBe(p.options.length);
            } else expect(JSON.stringify([p.text, p.show]).toLowerCase().split(/[^a-z\u0900-\u097f]+/)).not.toContain(r.answers[0]);
            if (kind === "shrine") expect([...p.letters!].sort().join("")).toBe([...lettersFor(island, tongue)].sort().join(""));
          }
  });
});

describe("movement", () => {
  it("allows running, and refuses leaps, flying and nonsense", () => {
    const room = makeRoom();
    const a = new Bot(room, "ann");
    const { x, z } = a.me.state;
    wait(room, 1);
    a.step(x + 0.6, z);
    expect(a.me.state.x).toBeCloseTo(x + 0.6);
    a.step(x + 60, z);
    expect(a.me.state.x).toBeCloseTo(x + 0.6);
    expect(a.last("fix")).toBeDefined();
    a.do({ t: "move", x, y: 40, z, yaw: 0, stance: "jump", speed: 0 });
    a.do({ t: "move", x: NaN, y: 0, z, yaw: 0, stance: "run", speed: 0 });
    expect(a.me.state.x).toBeCloseTo(x + 0.6);
  });
  it("lets people step off a jetty into deep water and swim ashore", () => {
    for (const dock of DOCKS) {
      const room = makeRoom();
      const a = new Bot(room, "ann", { ...freshSave(), unlocked: 4, at: { x: dock.end.x, z: dock.end.z, mode: "foot" } });
      const out = { x: dock.end.x + Math.cos(dock.yaw) * 5, z: dock.end.z - Math.sin(dock.yaw) * 5 };
      const { x, z } = a.me.state;
      for (let i = 1; i <= 20; i++) {
        a.do({ t: "move", x: x + ((out.x - x) * i) / 20, y: i < 6 ? 1.6 : -1.06, z: z + ((out.z - z) * i) / 20, yaw: 0, stance: i < 6 ? "jump" : "swim", speed: 2 });
        wait(room, 0.1);
      }
      expect(a.last("fix"), `jetty ${dock.island}`).toBeUndefined();
      expect(flat(a.me.state, out)).toBeLessThan(0.1);
    }
  });
  it("lets nobody swim out to sea", () => {
    const room = makeRoom();
    const a = new Bot(room, "ann");
    a.go(DOCKS[0].end, 2);
    expect(() => a.go(DOCKS[1].end, 5)).toThrow("never reached");
    expect(island(a)).toBe(0);
  });
  it("needs a jetty to board, water to sail and a chart to land", () => {
    const room = makeRoom();
    const a = new Bot(room, "ann");
    a.do({ t: "helm", on: true });
    expect(a.me.state.mode).toBe("foot");
    a.go(DOCKS[0].end, 2);
    a.do({ t: "helm", on: true });
    expect(a.me.state.mode).toBe("ship");
    a.go(DOCKS[1].berth, 20);
    a.do({ t: "helm", on: false });
    expect(a.me.state.mode).toBe("ship");
    expect(a.last("note")!.text).toContain("another page");
  });
});

describe("cheating", () => {
  it("gives nothing from afar, twice, or for wrong answers", () => {
    const room = makeRoom();
    const a = new Bot(room, "ann");
    a.do({ t: "use", id: "lock-0-a" });
    expect(a.me.puzzle).toBeNull();
    a.do({ t: "use", id: "grand-0" });
    a.do({ t: "buy", item: "galleon" });
    a.do({ t: "equip", item: "vellums-sabre" });
    expect(a.save).toMatchObject({ coins: 20, xp: 0, weapon: "rusty-cutlass", opened: [] });
    a.go(at("lock-0-a"), 2);
    a.do({ t: "use", id: "lock-0-a" });
    const p = a.last("puzzle")!.puzzle;
    a.do({ t: "answer", id: p.id, value: "nonsense" });
    expect(a.last("judged")).toMatchObject({ right: false, done: true });
    a.do({ t: "answer", id: p.id, value: "nonsense" });
    expect(a.save.xp).toBe(0);
    a.do({ t: "use", id: "lock-0-a" });
    a.solve();
    const xp = a.save.xp;
    expect(xp).toBeGreaterThan(20);
    a.do({ t: "use", id: "lock-0-a" });
    expect(a.me.puzzle).toBeNull();
    expect(a.save.xp).toBe(xp);
  });
  it("keeps the grand chest and the bosses for their moment in the story", () => {
    const room = makeRoom();
    const a = new Bot(room, "ann");
    a.go(at("grand-0"), 2);
    a.do({ t: "use", id: "grand-0" });
    expect(a.save.opened).not.toContain("grand-0");
    expect(a.save.unlocked).toBe(0);
  });
  it("ends expert puzzles on the server's clock", () => {
    const room = makeRoom();
    const a = new Bot(room, "ann");
    a.do({ t: "prefs", grade: "expert" });
    a.go(at("lock-0-a"), 2);
    a.do({ t: "use", id: "lock-0-a" });
    wait(room, 30);
    a.solve();
    expect(a.last("judged")).toMatchObject({ right: false, done: true });
  });
});

describe("combat", () => {
  it("lets enemies patrol, notice, warn and strike, and lets blocks and parries matter", () => {
    const room = makeRoom();
    const a = new Bot(room, "ann");
    const camp = room.foes.find((f) => f.camp === "c0a")!;
    a.go(camp.home, 8);
    wait(room, 8);
    expect(a.me.state.hp).toBeLessThan(100);
    const s = a.me.state;
    // Parry: raise the guard just before the blow lands.
    s.hp = 100;
    let parried = false;
    for (let i = 0; i < 900 && !parried; i++) {
      const f = room.foes.filter((f) => f.hp > 0).sort((x, y) => flat(x, s) - flat(y, s))[0];
      const about = f.act === "wind" && f.until - clock < 260;
      a.do({ t: "move", x: s.x, y: s.y, z: s.z, yaw: Math.atan2(f.x - s.x, f.z - s.z), stance: about ? "block" : "idle", speed: 0 });
      s.hp = 100;
      wait(room, 0.1);
      parried = a.log.some((m) => m.t === "hit" && m.parried);
    }
    expect(parried).toBe(true);
  });
  it("kills, takes a few coins, and puts you back at the camp", () => {
    const room = makeRoom();
    const a = new Bot(room, "ann");
    a.me.save.coins = 200;
    a.go(room.foes.find((f) => f.camp === "c0b")!.home, 3);
    for (let i = 0; i < 100 && !a.me.deadUntil; i++) wait(room, 1);
    expect(a.last("dead")).toBeDefined();
    a.do({ t: "rise" });
    expect(a.me.deadUntil).toBeGreaterThan(0);
    a.rise();
    expect(a.me.state).toMatchObject({ hp: 100, mode: "foot" });
    expect(a.save.coins).toBe(190);
  });
  it("allows duels between players only where the crew chose them", () => {
    for (const pvp of [false, true]) {
      const room = makeRoom({ pvp });
      const a = new Bot(room, "ann");
      const b = new Bot(room, "ben");
      a.go(at("mara"), 2);
      b.go(a.me.state, 1.5);
      for (let i = 0; i < 40; i++) {
        a.do({ t: "slash", yaw: Math.atan2(b.me.state.x - a.me.state.x, b.me.state.z - a.me.state.z) });
        wait(room, 0.5);
      }
      expect(b.log.some((m) => m.t === "dead")).toBe(pvp);
    }
  });
});

describe("crews", () => {
  it("shows players to each other, keeps a dropped place, and holds six", () => {
    const room = makeRoom();
    const bots = ["a", "b", "c", "d", "e", "f"].map((n) => new Bot(room, n));
    expect(room.join("g", "g", freshSave(), () => {}, clock)).toBeNull();
    bots[0].go(at("mara"), 3);
    room.broadcast(clock);
    const seen = bots[1].last("world")!.players;
    expect(seen).toHaveLength(6);
    expect(flat(seen.find((p) => p.id === "a")!, at("mara"))).toBeLessThan(4);
    room.drop("a", clock);
    wait(room, 20);
    expect(room.members.has("a")).toBe(true);
    const place = { ...bots[0].me.state };
    const back = new Bot(room, "a", saved.get("a")!);
    expect(back.me.state.x).toBeCloseTo(place.x);
    room.drop("a", clock);
    wait(room, 70);
    expect(room.members.has("a")).toBe(false);
  });
  it("shares a lock with the crewmate beside it, and opens the vault only for two", () => {
    const room = makeRoom();
    const veteran = { ...freshSave(), unlocked: 4, quests: { m0: { step: -1, n: 0 }, m1: { step: -1, n: 0 } } };
    const a = new Bot(room, "ann", structuredClone({ ...veteran, at: { ...at("vault-2"), mode: "foot" as const } }));
    const b = new Bot(room, "ben", structuredClone({ ...veteran, at: { ...at("vault-2"), mode: "foot" as const } }));
    for (const f of room.foes) f.hp = 0, (f.act = "dead"), (f.back = clock + 1e9);
    a.go(at("plate-2-0"), 0.6);
    a.do({ t: "use", id: "vault-2" });
    expect(a.save.opened).not.toContain("vault-2");
    b.go(at("plate-2-1"), 0.6);
    wait(room, 2);
    expect(a.save.opened).toContain("vault-2");
    expect(b.save.opened).toContain("vault-2");
    expect(b.save.quests.k0.step).toBe(-1);
    a.go(at("lock-2-a"), 2);
    b.go(at("lock-2-a"), 6);
    a.do({ t: "use", id: "lock-2-a" });
    const before = b.save.xp;
    a.solve();
    expect(b.save.opened).toContain("lock-2-a");
    expect(b.save.xp).toBeGreaterThan(before);
  });
});

describe("the sea", () => {
  it("gives up its crates once, and its raiders to a good broadside", () => {
    const room = makeRoom();
    const lane = SEA_LANES[0];
    const a = new Bot(room, "ann", { ...freshSave(), ship: "brig", at: { x: FLOTSAM[0].x + 12, z: FLOTSAM[0].z, mode: "ship" } });
    a.do({ t: "use", id: FLOTSAM[0].id });
    a.do({ t: "use", id: FLOTSAM[0].id });
    expect(a.log.filter((m) => m.t === "reward")).toHaveLength(1);
    a.go({ x: lane.x + 60, z: lane.z + 30 }, 5);
    for (let i = 0; i < 4000 && !a.save.stats.sunk; i++) {
      const r = room.raiders[0];
      const s = a.me.state;
      a.me.state.hull = 170;
      const to = Math.atan2(r.x - s.x, r.z - s.z);
      a.do({ t: "move", x: s.x + Math.sin(to) * (flat(r, s) > 60 ? 0.9 : 0), y: 0, z: s.z + Math.cos(to) * (flat(r, s) > 60 ? 0.9 : 0), yaw: to - Math.PI / 2, stance: "sail", speed: 5 });
      a.do({ t: "fire", side: "port" });
      wait(room, 0.1);
    }
    expect(a.save.stats.sunk).toBe(1);
    expect(a.save.trophies).toContain("sinker");
  });
});

describe("the whole story", () => {
  it("can be finished from the first page to the last word, by playing", () => {
    const room = makeRoom();
    const a = new Bot(room, "ann");
    a.do({ t: "prefs", tongue: "fr", grade: "medium" });
    const travel = (to: number) => {
      if (island(a) === to && a.me.state.mode === "foot") return;
      a.go(DOCKS[island(a)].end, 2);
      a.do({ t: "helm", on: true });
      a.go(DOCKS[to].berth, 20);
      a.do({ t: "helm", on: false });
      expect(a.me.state.mode, `landing on ${to}`).toBe("foot");
    };
    const outfit = () => {
      const trader = NPCS.find((n) => n.shop && n.island === island(a))!;
      a.go(trader.at, 3);
      for (const id of ["scribes-rapier", "falchion", "harbour-cutlass", "bosuns-leather", "quilted-coat", "elixir"]) a.do({ t: "buy", item: id });
      for (let i = 0; i < 4; i++) a.do({ t: "buy", item: "rum" });
    };
    for (const id of ["m0", "m1", "m2", "m3", "m4"]) {
      for (let guard = 0; guard < 12 && a.save.quests[id].step >= 0; guard++) {
        const q = QUEST.get(id)!;
        const step = a.save.quests[id].step;
        const g = q.steps[step].goal;
        if (process.env.TRACE) console.log(id, step, g.type, "on", island(a), a.me.state.mode, "hp", Math.round(a.me.state.hp), "coins", a.save.coins, "deaths", a.save.stats.deaths, "notes", a.log.filter((m) => m.t === "note").slice(-2).map((m) => (m as any).text));
        if (g.type === "visit") {
          travel(g.island);
          outfit();
        } else if (g.type === "talk") {
          a.go(at(g.npc), 3);
          a.do({ t: "use", id: g.npc });
          expect(a.last("speech")).toMatchObject({ npc: g.npc, quest: true });
          a.do({ t: "say-next", npc: g.npc });
        } else if (g.type === "defeat") a.fight(g.kinds ?? ["deckhand", "raider"], g.count);
        else if (g.type === "letters")
          for (const t of THINGS.filter((t) => t.kind === "glyph" && t.island === g.island).slice(0, lettersFor(g.island, "fr").length)) {
            a.go(t.at, 2);
            a.do({ t: "use", id: t.id });
          }
        else if (g.type === "shrine") {
          a.go(at(`shrine-${g.island}`), 2);
          a.do({ t: "use", id: `shrine-${g.island}` });
          a.solve();
        } else if (g.type === "open") {
          a.go(at(g.chest), 2);
          a.do({ t: "use", id: g.chest });
        } else if (g.type === "dig") {
          a.go(at(`dig-${g.island}`), 2);
          a.do({ t: "use", id: `dig-${g.island}` });
        } else if (g.type === "locks")
          for (const c of CHESTS.filter((c) => c.kind === "lock" && c.island === g.island)) {
            a.go(c.at, 2);
            a.do({ t: "use", id: c.id });
            a.solve();
          }
        else if (g.type === "stones" || g.type === "lanterns")
          for (const t of THINGS.filter((t) => t.kind === (g.type === "stones" ? "stone" : "lantern"))) {
            a.go(t.at, 2);
            a.do({ t: "use", id: t.id });
            a.solve();
          }
        else if (g.type === "sink") {
          travelToSea(a);
          for (let i = 0; i < 9000 && a.save.quests[id].step === step; i++) {
            const r = room.raiders.filter((r) => r.hp > 0 && r.tier <= a.save.unlocked).sort((x, y) => flat(x, a.me.state) - flat(y, a.me.state))[0];
            const s = a.me.state;
            s.hull = 100;
            const to = Math.atan2(r.x - s.x, r.z - s.z);
            const k = flat(r, s) > 60 ? 1 : 0;
            a.do({ t: "move", x: s.x + Math.sin(to) * k, y: 0, z: s.z + Math.cos(to) * k, yaw: to - Math.PI / 2, stance: "sail", speed: 5 });
            a.do({ t: "fire", side: "port" });
            wait(room, 0.1);
          }
          a.go(DOCKS[2].berth, 20);
          a.do({ t: "helm", on: false });
        }
        expect(a.save.quests[id].step === -1 || a.save.quests[id].step > step, `${id} step ${step}: ${q.steps[step].text}; last note: ${a.last("note")?.text}`).toBe(true);
      }
      expect(a.save.quests[id].step, id).toBe(-1);
    }
    expect(a.log.some((m) => m.t === "victory")).toBe(true);
    expect(a.save).toMatchObject({ won: true, unlocked: 4 });
    expect(a.save.items["page-4"]).toBe(1);
    expect(a.save.trophies).toEqual(expect.arrayContaining(["smudge", "vellum", "unwriter", "sinker"]));
    // Every side quest stays reachable afterwards.
    for (const q of QUESTS.filter((q) => q.kind === "side")) expect(q.steps.length).toBe(1);
    room.flush();
    expect(saved.get("ann")!.won).toBe(true);
    expect(WORDS.length).toBeGreaterThan(a.save.words.length);
  }, 60_000);
});
function travelToSea(b: Bot) {
  b.go(DOCKS[2].end, 2);
  b.do({ t: "helm", on: true });
}
