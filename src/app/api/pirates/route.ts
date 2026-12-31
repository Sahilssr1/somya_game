import { route } from "@/server/http";
import { currentPlayer, requirePlayer } from "@/server/services/players";
import { loadSave, sailorName } from "@/pirates/server/hub";
import { db } from "@/server/db";

/** Your pirate, or null before your first voyage. */
export const GET = route(async () => {
  const player = await currentPlayer();
  if (!player) return { save: null, name: null };
  const conn = await db();
  const [row] = await conn.query("select 1 from pirate_saves where player_id = $1", [player.id]);
  return { save: row ? await loadSave(conn, player.id) : null, name: player.name ?? sailorName(player.id), named: player.name !== null };
});

/** Signs on: makes sure there is a profile, and with it the cookie that the socket needs. */
export const POST = route(async (request) => {
  const player = await requirePlayer(request);
  return { save: await loadSave(await db(), player.id), name: player.name ?? sailorName(player.id), named: player.name !== null };
});

/** Starts the adventure again from the first island. */
export const DELETE = route(async (request) => {
  const player = await requirePlayer(request);
  const conn = await db();
  const [busy] = await conn.query("select 1 from pirate_presence where player_id = $1 and seen_at > now() - interval '12 seconds'", [player.id]);
  if (busy) {
    const { HttpError } = await import("@/server/http");
    throw new HttpError(409, "Leave your crew first, then wait a few seconds.", "aboard");
  }
  await conn.query("delete from pirate_saves where player_id = $1", [player.id]);
});
