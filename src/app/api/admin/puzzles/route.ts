import { body, route } from "@/server/http";
import { listPuzzles, puzzleInput, requireAdmin, savePuzzle } from "@/server/services/admin";

export const GET = route(async (request) => {
  await requireAdmin();
  const q = new URL(request.url).searchParams;
  return {
    puzzles: await listPuzzles({
      mode: q.get("mode") ?? undefined,
      status: q.get("status") ?? undefined,
      q: q.get("q") ?? undefined,
      unreviewed: q.get("unreviewed") === "1",
    }),
  };
});

export const POST = route(async (request) => {
  await requireAdmin();
  return savePuzzle(await body(request, puzzleInput, 40_000), null);
});
