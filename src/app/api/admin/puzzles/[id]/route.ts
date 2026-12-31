import { z } from "zod";
import { body, route } from "@/server/http";
import { deletePuzzle, puzzleInput, requireAdmin, savePuzzle } from "@/server/services/admin";

type Context = { params: Promise<{ id: string }> };
const id = async (context: Context) => z.uuid().parse((await context.params).id);

export const PUT = route<Context>(async (request, context) => {
  await requireAdmin();
  return savePuzzle(await body(request, puzzleInput, 40_000), await id(context));
});

export const DELETE = route<Context>(async (_, context) => {
  await requireAdmin();
  await deletePuzzle(await id(context));
});
