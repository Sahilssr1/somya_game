import { describe, expect, it } from "vitest";
import { departure, groundHeight, ISLANDS, shoreline, START } from "@/voyage/islands-data";
import { ISLAND_COUNT } from "@/server/services/voyage";

describe("the pirate world", () => {
  it("has as many islands as the server allows", () => expect(ISLANDS).toHaveLength(ISLAND_COUNT));
  it("gives every island dry land, a beach for the chest and deep water to anchor in", () => {
    for (const i of ISLANDS) {
      const s = shoreline(i);
      const chest = groundHeight(s.x - s.out.x * 9, s.z - s.out.z * 9);
      expect(chest, `${i.name} chest`).toBeGreaterThan(0.4);
      expect(chest, `${i.name} chest`).toBeLessThan(9);
      expect(groundHeight(s.x + s.out.x * 40, s.z + s.out.z * 40), `${i.name} anchorage`).toBeLessThan(-3.4);
    }
  });
  it("gives every leg a clear run from departure to anchorage", () => {
    ISLANDS.forEach((next, n) => {
      const from = n ? departure(ISLANDS[n - 1], next) : START;
      const s = shoreline(next);
      const to = { x: s.x + s.out.x * 40, z: s.z + s.out.z * 40 };
      for (let t = 0; t <= 1; t += 0.01) expect(groundHeight(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t), `leg ${n} at ${Math.round(t * 100)}%`).toBeLessThan(-3.4);
    });
  });
  it("starts the voyage in open water, with islands well apart", () => {
    expect(groundHeight(0, 60)).toBeLessThan(-12);
    for (const a of ISLANDS) for (const b of ISLANDS) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.radius + b.radius + 120);
  });
});
