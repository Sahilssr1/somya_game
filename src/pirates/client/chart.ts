/** Coastlines for the chart and the minimap, traced from the same land the game is built on. */
import { DOCKS, groundHeight, ISLANDS } from "../shared/world";

export interface Coast {
  shore: string;
  hills: string;
}
let coasts: Coast[] | null = null;
function ring(i: number, height: number, points: number): string {
  const island = ISLANDS[i];
  const out: string[] = [];
  for (let k = 0; k < points; k++) {
    const a = (k / points) * Math.PI * 2;
    let r = island.radius * 1.55;
    while (r > 4 && groundHeight(island.x + Math.sin(a) * r, island.z + Math.cos(a) * r) < height) r -= 3;
    out.push(`${(island.x + Math.sin(a) * r).toFixed(0)} ${(island.z + Math.cos(a) * r).toFixed(0)}`);
  }
  return `M${out.join("L")}Z`;
}
export const coastlines = (): Coast[] => (coasts ??= ISLANDS.map((_, i) => ({ shore: ring(i, 0.2, 84), hills: ring(i, 11, 60) })));
export const jetties = DOCKS.map((d) => `M${d.root.x.toFixed(0)} ${d.root.z.toFixed(0)}L${d.end.x.toFixed(0)} ${d.end.z.toFixed(0)}`);
