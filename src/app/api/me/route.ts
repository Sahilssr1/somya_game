import { z } from "zod";
import { body, route } from "@/server/http";
import { currentPlayer, deletePlayer, mustHavePlayer, playerView, updateProfile } from "@/server/services/players";

/** `player` is null until somebody has started a puzzle. */
export const GET = route(async () => {
  const player = await currentPlayer();
  return { player: player ? await playerView(player) : null };
});

export const PATCH = route(async (request) => {
  const patch = await body(request, z.object({ name: z.string().max(80).optional(), avatar: z.string().max(8).optional() }));
  await updateProfile(await mustHavePlayer(), patch);
  return { player: await playerView(await mustHavePlayer()) };
});

export const DELETE = route(async () => deletePlayer(await mustHavePlayer()));
