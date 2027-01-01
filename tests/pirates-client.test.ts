import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ATTACKS, choose, connects, FOE_ATTACKS, STYLES } from "@/pirates/shared/combat";
import { Governor, LADDER, pixelRatio, PRESETS } from "@/pirates/client/graphics";
import { height, loadField } from "@/pirates/client/field";
import { ENEMIES, FINDS, flat, groundHeight, ISLANDS, TOWER, towers } from "@/pirates/shared/world";

describe("the picture governor", () => {
  const run = (g: Governor, ms: number, seconds: number) => {
    const seen: string[] = [];
    for (let t = 0; t < seconds * 1000; t += ms) {
      const c = g.frame(ms);
      if (c) seen.push(c);
    }
    return seen;
  };
  it("gives up sharpness first, then whole presets, on a slow machine", () => {
    const g = new Governor("high", true, 60);
    expect(run(g, 40, 6)[0]).toBe("scale");
    run(g, 40, 120);
    expect(g.preset).toBe("low");
    expect(g.scale).toBeGreaterThanOrEqual(0.5);
  });
  it("climbs when there is room, and never past what a person chose", () => {
    const free = new Governor("low", true, 60);
    run(free, 8, 240);
    expect(LADDER.indexOf(free.preset)).toBeGreaterThan(0);
    const fixed = new Governor("medium", false, 60);
    run(fixed, 60, 120);
    expect(fixed.preset).toBe("medium");
  });
  it("leaves a steady sixty alone", () => {
    const g = new Governor("medium", true, 60);
    run(g, 16.7, 20);
    expect(g.scale).toBe(1);
  });
  it("draws no more than twice the points of the page", () => {
    for (const p of LADDER) expect(pixelRatio(PRESETS[p], 3)).toBeLessThanOrEqual(2);
  });
});

describe("swordplay, as both sides work it out", () => {
  it("has clips that exist, and lands inside them", () => {
    const names = readFileSync("src/pirates/client/clips.ts", "utf8");
    for (const a of [...Object.values(ATTACKS), ...Object.values(FOE_ATTACKS)]) {
      expect(names).toContain(`"${a.clip}"`);
      expect(a.impact).toBeLessThan(a.length);
    }
    for (const kind of Object.keys(ENEMIES)) expect(STYLES[kind as keyof typeof STYLES]).toBeTruthy();
  });
  it("follows the stick", () => {
    expect(choose(false, 0, 1, 0)).not.toBe(choose(false, 0, -1, 0));
    expect(choose(true, 0, 0, 0)).not.toBe(choose(false, 0, 0, 0));
  });
  it("meets only what the blade can reach", () => {
    const blow = ATTACKS.right;
    const me = { x: 0, z: 0 };
    expect(connects(me, 0, blow, { x: 0, z: 1.6 }, 0.36, 0)).toBe(true);
    expect(connects(me, 0, blow, { x: 0, z: -1.6 }, 0.36, 0)).toBe(false);
    expect(connects(me, 0, blow, { x: 0, z: 5 }, 0.36, 0)).toBe(false);
  });
});

describe("the land that was worked out beforehand", () => {
  it("has the same height as the land the server walks on", async () => {
    for (const [i, island] of ISLANDS.entries()) {
      const raw = readFileSync(`public/pirates/land-${i}.bin`);
      const real = globalThis.fetch;
      globalThis.fetch = (async () => new Response(new Uint8Array(raw))) as typeof fetch;
      await loadField(i);
      globalThis.fetch = real;
      const off: number[] = [];
      for (let k = 0; k < 900; k++) {
        const a = k * 2.399;
        const d = Math.sqrt(k / 900) * island.radius;
        const [x, z] = [island.x + Math.cos(a) * d, island.z + Math.sin(a) * d];
        off.push(Math.abs(height(x, z) - groundHeight(x, z)));
      }
      off.sort((p, q) => p - q);
      // Only the lips of cliffs differ by more than a step.
      expect(off[Math.floor(off.length * 0.98)], island.id).toBeLessThan(0.2);
      expect(off.at(-1), island.id).toBeLessThan(1);
    }
  });
});

describe("hidden words", () => {
  it("lie on dry land, apart from each other, and every island has a tower for its rare one", () => {
    for (const f of FINDS) {
      expect(groundHeight(f.at.x, f.at.z), f.id).toBeGreaterThan(0.4);
      for (const g of FINDS) if (g !== f && g.kind !== "rare" && f.kind !== "rare") expect(flat(f.at, g.at), `${f.id} ${g.id}`).toBeGreaterThan(4);
      if (f.kind === "rare") expect(f.at.y).toBeCloseTo(towers.find((t) => t.island === f.island)!.at.y + TOWER);
    }
    expect(FINDS).toHaveLength(ISLANDS.length * 6);
  });
});
