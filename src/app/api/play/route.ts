import { z } from "zod";
import { DIFFICULTIES, MODES } from "@/lib/types";
import { body, clientKey, rateLimit, route } from "@/server/http";
import { currentPlayer, requirePlayer } from "@/server/services/players";
import { peek, start } from "@/server/services/play";

const schema = z.object({
  mode: z.enum(MODES),
  kind: z.enum(["daily", "archive", "practice"]),
  day: z.string().optional(),
  difficulty: z.enum(DIFFICULTIES).optional(),
  fresh: z.boolean().optional(),
});

export const POST = route(async (request) => {
  const input = await body(request, schema);
  await rateLimit(`start:${clientKey(request)}`, 600, 3600);
  return start(await requirePlayer(request), input);
});

/** The visitor's existing game for a puzzle, if any. Looking never creates a profile. */
export const GET = route(async (request) => {
  const input = schema.pick({ mode: true, kind: true, day: true }).parse(Object.fromEntries(new URL(request.url).searchParams));
  const player = await currentPlayer();
  return { session: player ? await peek(player, input) : null };
});
