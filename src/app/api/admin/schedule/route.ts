import { z } from "zod";
import { isDay } from "@/lib/calendar";
import { MODES } from "@/lib/types";
import { body, route } from "@/server/http";
import { pin, requireAdmin, schedule } from "@/server/services/admin";

export const GET = route(async () => {
  await requireAdmin();
  return schedule();
});

export const PUT = route(async (request) => {
  await requireAdmin();
  const input = await body(request, z.object({ day: z.string().refine(isDay, "Use YYYY-MM-DD."), mode: z.enum(MODES), puzzleId: z.uuid().nullable() }));
  await pin(input.day, input.mode, input.puzzleId);
  return schedule();
});
