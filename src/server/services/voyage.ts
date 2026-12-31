import { ACHIEVEMENTS } from "@/lib/progress";
import type { Achievement, Solution } from "@/lib/types";
import { type Db, db } from "../db";
import { ENGINES } from "../engines";
import { HttpError } from "../http";
import type { Player } from "./players";

export const ISLAND_COUNT = 5;
export interface VoyageProgress {
  /** Islands won so far, which is also the number of the next one. */
  island: number;
  treasures: { island: number; solution: Solution }[];
  unlocked: Achievement[];
}

async function read(conn: Db, playerId: string): Promise<VoyageProgress> {
  const rows = await conn.query<{ island: number; data: unknown }>(
    "select v.island, s.data from voyage v join sessions s on s.id = v.session_id where v.player_id = $1 order by v.island",
    [playerId],
  );
  return { island: rows.length, treasures: rows.map((r) => ({ island: r.island, solution: ENGINES.lingoword.solution(r.data)! })), unlocked: [] };
}

export async function voyageProgress(player: Player | null): Promise<VoyageProgress> {
  return player ? read(await db(), player.id) : { island: 0, treasures: [], unlocked: [] };
}

/** Claims the next island with a LingoWord practice game that this player has solved and not used before. */
export async function claimIsland(player: Player, island: number, sessionId: string): Promise<VoyageProgress> {
  const conn = await db();
  return conn.tx(async (t) => {
    await t.query("select 1 from players where id = $1 for update", [player.id]);
    const before = await read(t, player.id);
    if (island < before.island) return before;
    if (island !== before.island) throw new HttpError(409, "Win the earlier islands first.", "order");
    const [solved] = await t.query("select 1 from sessions where id = $1 and player_id = $2 and mode = 'lingoword' and kind = 'practice' and status = 'won'", [sessionId, player.id]);
    if (!solved) throw new HttpError(422, "Solve this island's word first.", "unsolved");
    const [row] = await t.query("insert into voyage (player_id, island, session_id) values ($1, $2, $3) on conflict do nothing returning island", [player.id, island, sessionId]);
    if (!row) throw new HttpError(409, "That word has already won an island.", "used");
    const after = await read(t, player.id);
    const key = after.island === ISLAND_COUNT ? "lexicon" : after.island === 1 ? "landfall" : null;
    if (key) {
      const earned = await t.query<{ key: string }>("insert into achievements (player_id, key) values ($1, $2) on conflict do nothing returning key", [player.id, key]);
      after.unlocked = ACHIEVEMENTS.filter((a) => earned.some((e) => e.key === a.key));
    }
    return after;
  });
}

/** Starts the voyage again from the first island. Achievements stay. */
export async function restartVoyage(player: Player): Promise<VoyageProgress> {
  const conn = await db();
  await conn.query("delete from voyage where player_id = $1", [player.id]);
  return read(conn, player.id);
}
