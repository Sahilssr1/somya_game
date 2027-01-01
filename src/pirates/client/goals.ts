/** Where a quest is pointing, for the marker on the map and the line under it. */
import type { Save } from "../shared/protocol";
import { QUEST, type Quest } from "../shared/quests";
import { lettersFor } from "../shared/vocabulary";
import { CAMPS, CHESTS, DOCKS, FINDS, FLOTSAM, flat, nearestIsland, NPCS, THINGS } from "../shared/world";

type Point = { x: number; z: number };
export interface Goal {
  quest: Quest;
  text: string;
  n: number;
  of: number;
  spot: Point | null;
}
export function goalOf(id: string, save: Save, me: Point | null, raiders: Point[] = [], gone: string[] = []): Goal | null {
  const quest = QUEST.get(id);
  const at = save.quests[id];
  if (!quest || !at || at.step < 0) return null;
  const step = quest.steps[at.step];
  const g = step.goal;
  const near = (list: Point[]): Point | null => (me ? ([...list].sort((a, b) => flat(a, me) - flat(b, me))[0] ?? null) : (list[0] ?? null));
  let of = "count" in g ? g.count : 1;
  let spot: Point | null = null;
  let island = quest.island;
  if (g.type === "talk") spot = NPCS.find((n) => n.id === g.npc)!.at;
  else if (g.type === "visit") spot = DOCKS[g.island].berth;
  else if (g.type === "defeat") spot = near(CAMPS.filter((c) => c.island === g.island && (!g.kinds || c.enemies.some((e) => g.kinds!.includes(e)))).map((c) => c.at));
  else if (g.type === "letters") {
    of = lettersFor(g.island, save.tongue).length;
    const have = save.letters[g.island] ?? [];
    spot = near(THINGS.filter((t) => t.kind === "glyph" && t.island === g.island && t.n < of && !have.includes(t.n)).map((t) => t.at));
  } else if (g.type === "shrine") spot = THINGS.find((t) => t.id === `shrine-${g.island}`)!.at;
  else if (g.type === "open") spot = CHESTS.find((c) => c.id === g.chest)!.at;
  else if (g.type === "dig") spot = CHESTS.find((c) => c.id === `dig-${g.island}`)!.at;
  else if (g.type === "locks") spot = near(CHESTS.filter((c) => c.kind === "lock" && c.island === g.island && !save.opened.includes(c.id)).map((c) => c.at));
  else if (g.type === "stones" || g.type === "lanterns") spot = near(THINGS.filter((t) => t.kind === (g.type === "stones" ? "stone" : "lantern") && !save.opened.includes(t.id)).map((t) => t.at));
  else if (g.type === "sink") spot = near(raiders);
  else if (g.type === "salvage") spot = near(FLOTSAM.filter((f) => !gone.includes(f.id)));
  else if (g.type === "riddles") spot = near(NPCS.filter((n) => n.riddles && !n.shop && n.island <= save.unlocked).map((n) => n.at));
  else if (g.type === "finds") spot = near(FINDS.filter((f) => !save.opened.includes(f.id) && f.island <= save.unlocked && (g.island === undefined || f.island === g.island) && (g.rare ? f.kind === "rare" : f.kind !== "chorus")).map((f) => f.at));
  if ("island" in g && g.island !== undefined) island = g.island;
  else if (spot) island = nearestIsland(spot);
  // From another island, point to the jetty first and the harbour after that.
  if (spot && me && g.type !== "sink" && g.type !== "salvage" && nearestIsland(me) !== island && flat(me, spot) > 180) spot = DOCKS[island].berth;
  return { quest, text: step.text, n: Math.min(at.n, of), of, spot };
}

/** Caches whose rare word is known and which are still closed. */
export const cachesShown = (save: Save) => CHESTS.filter((c) => c.kind === "cache" && save.opened.includes(`find-${c.island}-5`) && !save.opened.includes(c.id));
