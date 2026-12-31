import { z } from "zod";
import { body, route } from "@/server/http";
import { currentPlayer, mustHavePlayer } from "@/server/services/players";
import { claimIsland, ISLAND_COUNT, restartVoyage, voyageProgress } from "@/server/services/voyage";

export const GET = route(async () => voyageProgress(await currentPlayer()));

export const POST = route(async (request) => {
  const { island, sessionId } = await body(request, z.object({ island: z.number().int().min(0).max(ISLAND_COUNT - 1), sessionId: z.uuid() }));
  return claimIsland(await mustHavePlayer(), island, sessionId);
});

export const DELETE = route(async () => restartVoyage(await mustHavePlayer()));
