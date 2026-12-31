import { z } from "zod";
import { QUEST } from "@/pirates/shared/quests";
import { type Tongue, TONGUE_IDS } from "@/pirates/shared/vocabulary";
import { body, HttpError, route } from "@/server/http";
import { currentPlayer, requirePlayer } from "@/server/services/players";
import { loadSave, sailorName } from "@/pirates/server/hub";
import { db } from "@/server/db";

const aboard = async (id: string) => (await (await db()).query("select 1 from pirate_presence where player_id = $1 and seen_at > now() - interval '8 seconds'", [id])).length > 0;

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

const prefs = z.object({ tongue: z.enum(TONGUE_IDS as [Tongue, ...Tongue[]]).optional(), grade: z.enum(["easy", "medium", "hard", "expert"]).optional(), look: z.number().int().min(0).max(7).optional() });
/** Changes the pirate while ashore. At sea the room does it, so that two writers never meet. */
export const PATCH = route(async (request) => {
  const patch = await body(request, prefs);
  const player = await requirePlayer(request);
  const conn = await db();
  if (await aboard(player.id)) throw new HttpError(409, "Your pirate is still at sea. Wait a few seconds and try again.", "aboard");
  const save = await loadSave(conn, player.id);
  if (patch.tongue && patch.tongue !== save.tongue)
    for (const i of Object.keys(save.letters)) if (!save.opened.includes(`shrine-${i}`)) delete save.letters[Number(i)];
  for (const [id, at] of Object.entries(save.quests)) {
    const goal = QUEST.get(id)?.steps[at.step]?.goal;
    if (goal?.type === "letters") at.n = save.letters[goal.island]?.length ?? 0;
  }
  Object.assign(save, patch);
  await conn.query("insert into pirate_saves (player_id, save, xp, words) values ($1, $2::jsonb, $3, $4) on conflict (player_id) do update set save = excluded.save, room = null, updated_at = now()", [player.id, JSON.stringify(save), save.xp, save.words.length]);
  return { save, name: player.name ?? sailorName(player.id), named: player.name !== null };
});

/** Starts the adventure again from the first island. */
export const DELETE = route(async (request) => {
  const player = await requirePlayer(request);
  const conn = await db();
  if (await aboard(player.id)) throw new HttpError(409, "Leave your crew first, then wait a few seconds.", "aboard");
  await conn.query("delete from pirate_saves where player_id = $1", [player.id]);
});
