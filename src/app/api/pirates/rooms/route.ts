import { randomInt } from "node:crypto";
import { z } from "zod";
import { MAX_CREW } from "@/pirates/shared/protocol";
import { cleanCode } from "@/pirates/server/hub";
import { db } from "@/server/db";
import { body, clientKey, HttpError, rateLimit, route } from "@/server/http";
import { cleanName, requirePlayer } from "@/server/services/players";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const COUNT = "(select count(*)::int from pirate_presence p where p.room = r.code and p.seen_at > now() - interval '20 seconds')";

/** Public crews that can be joined now, or one room by its code. */
export const GET = route(async (request) => {
  const conn = await db();
  const wanted = cleanCode(new URL(request.url).searchParams.get("code"));
  if (wanted) {
    const [room] = await conn.query<{ code: string; name: string; pvp: boolean; crew: number }>(`select code, name, pvp, ${COUNT} as crew from pirate_rooms r where code = $1 and not solo`, [wanted]);
    if (!room) throw new HttpError(404, "No crew sails under that code. Check it with your friend.", "no_room");
    if (room.crew >= MAX_CREW) throw new HttpError(409, "That crew is full.", "full");
    return { room };
  }
  const rooms = await conn.query(
    `select * from (select code, name, pvp, ${COUNT} as crew from pirate_rooms r where open and active_at > now() - interval '1 minute' order by active_at desc limit 40) x where crew between 1 and ${MAX_CREW - 1}`,
  );
  return { rooms };
});

const schema = z.object({ name: z.string().max(60).optional(), open: z.boolean(), pvp: z.boolean(), solo: z.boolean() });
export const POST = route(async (request) => {
  const input = await body(request, schema);
  // Every voyage opens a room, and a whole school can share one address.
  await rateLimit(`rooms:${clientKey(request)}`, 900, 3600);
  const player = await requirePlayer(request);
  await rateLimit(`rooms:${player.id}`, 90, 3600);
  const name = input.name?.trim() ? cleanName(input.name) : input.solo ? "Solo voyage" : `${player.name ?? "A stranger"}'s crew`;
  const conn = await db();
  // Old rooms are swept up whenever a new one is made.
  await conn.query("delete from pirate_rooms where active_at < now() - interval '1 day'");
  for (let tries = 0; tries < 8; tries++) {
    const code = Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
    const [row] = await conn.query<{ code: string }>("insert into pirate_rooms (code, name, open, pvp, solo, owner_id) values ($1,$2,$3,$4,$5,$6) on conflict do nothing returning code", [
      code, name, input.open && !input.solo, input.pvp && !input.solo, input.solo, player.id,
    ]);
    if (row) return { code: row.code };
  }
  throw new HttpError(503, "The harbour is busy. Try again.", "busy");
});
