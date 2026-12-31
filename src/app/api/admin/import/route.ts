import { z } from "zod";
import { body, route } from "@/server/http";
import { importPuzzles, requireAdmin } from "@/server/services/admin";

export const POST = route(async (request) => {
  await requireAdmin();
  const { puzzles } = await body(request, z.object({ puzzles: z.array(z.unknown()).min(1).max(500) }), 2_000_000);
  return importPuzzles(puzzles);
});
