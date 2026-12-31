import { describe, expect, it } from "vitest";
import { dailiesFor, QUESTS } from "@/pirates/shared/quests";
import { ISLAND_WORDS, lettersFor, plain, RIDDLES, TONGUE_IDS, word, WORDS } from "@/pirates/shared/vocabulary";
import { BUILDINGS, CAMPS, CHESTS, DOCKS, flat, floor, groundHeight, ISLANDS, NPCS, SEA_LANES, spawnPoint, THINGS } from "@/pirates/shared/world";

describe("the world of the Lost Words", () => {
  it("puts everything on dry, walkable land of the right island", () => {
    const all = [...NPCS, ...CHESTS, ...THINGS, ...CAMPS, ...BUILDINGS].map((p) => ({ ...p, label: "id" in p ? p.id : p.kind }));
    for (const p of all) {
      expect(p.at.y, p.label).toBeGreaterThan(1.2);
      expect(p.at.y, p.label).toBeLessThan(32);
      const i = ISLANDS[p.island];
      expect(Math.hypot(p.at.x - i.x, p.at.z - i.z), p.label).toBeLessThan(i.radius * 1.3);
    }
  });
  it("keeps things apart, and clear of buildings", () => {
    const spots = [...NPCS, ...CHESTS, ...THINGS];
    for (const a of spots) {
      for (const b of spots) if (a !== b && a.island === b.island) expect(flat(a.at, b.at), `${a.id} and ${b.id}`).toBeGreaterThan(1.6);
      for (const b of BUILDINGS) if (a.island === b.island) expect(flat(a.at, b.at), `${a.id} and a ${b.kind}`).toBeGreaterThan(b.radius + 0.6);
    }
  });
  it("gives every island a jetty over water and a berth deep enough for a galleon", () => {
    for (const d of DOCKS) {
      expect(floor(d.end.x, d.end.z)).toBeGreaterThan(1.4);
      expect(groundHeight(d.berth.x, d.berth.z), `berth ${d.island}`).toBeLessThan(-3.4);
      expect(spawnPoint(d.island).y).toBeGreaterThan(1.2);
    }
    for (const s of SEA_LANES) expect(groundHeight(s.x, s.z), s.id).toBeLessThan(-10);
  });
  it("has enough letter spots for every word in every language", () => {
    ISLANDS.forEach((_, i) => TONGUE_IDS.forEach((t) => expect(lettersFor(i, t).length, `${i} ${t}`).toBeLessThanOrEqual(THINGS.filter((x) => x.island === i && x.kind === "glyph").length)));
  });
});
describe("the words", () => {
  it("are complete, unique and typeable", () => {
    expect(new Set(WORDS.map((w) => w.id)).size).toBe(WORDS.length);
    for (const w of WORDS) for (const t of TONGUE_IDS) expect(plain(w.forms[t].latin), `${w.id} ${t}`).toMatch(/^[a-z]{2,14}$/);
    expect(plain("Schlüssel")).toBe(plain("schlussel"));
    for (const r of RIDDLES) expect(word(r.answer), r.answer).toBeDefined();
    for (const id of ISLAND_WORDS) expect(word(id)).toBeDefined();
  });
});
describe("quests", () => {
  it("only point at things that exist", () => {
    for (const q of QUESTS) for (const { goal: g } of q.steps) {
      if (g.type === "talk") expect(NPCS.some((n) => n.id === g.npc)).toBe(true);
      if (g.type === "open") expect(CHESTS.some((c) => c.id === g.chest)).toBe(true);
      if (g.type === "find") expect(THINGS.some((c) => c.id === g.thing)).toBe(true);
      if (g.type === "defeat" && g.kinds) expect(CAMPS.some((c) => c.island === g.island && c.enemies.some((e) => g.kinds!.includes(e)))).toBe(true);
    }
  });
  it("sets three different daily tasks", () => {
    for (const day of ["2027-01-01", "2027-01-02", "2027-03-19"]) expect(new Set(dailiesFor(day).map((d) => d.event)).size).toBe(3);
    expect(dailiesFor("2027-01-01")).toEqual(dailiesFor("2027-01-01"));
  });
});
