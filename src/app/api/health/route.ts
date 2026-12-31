import { route } from "@/server/http";
import { db } from "@/server/db";

export const GET = route(async () => {
  const [{ n }] = await (await db()).query<{ n: number }>("select count(*)::int as n from puzzles where status = 'published'");
  return { ok: true, puzzles: n };
});
