import { z } from "zod";
import { body, route } from "@/server/http";
import { restore } from "@/server/services/players";

export const POST = route(async (request) => {
  const { key } = await body(request, z.object({ key: z.string().max(60) }));
  await restore(request, key);
});
