import { z } from "zod";
import { route } from "@/server/http";
import { leaderboard } from "@/server/services/boards";
import { currentPlayer } from "@/server/services/players";

const query = z.object({ period: z.enum(["daily", "weekly"]).default("daily"), previous: z.enum(["0", "1"]).default("0") });

export const GET = route(async (request) => {
  const { period, previous } = query.parse(Object.fromEntries(new URL(request.url).searchParams));
  return leaderboard(await currentPlayer(), period, Number(previous));
});
