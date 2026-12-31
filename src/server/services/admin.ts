import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { addDays, puzzleDay } from "@/lib/calendar";
import { type Difficulty, type Mode, MODES } from "@/lib/types";
import { DATA_SCHEMAS, puzzleMetaSchema, type PuzzleRow } from "../content";
import { type Db, db } from "../db";
import { clientKey, HttpError, rateLimit } from "../http";
import { ensureSchedule, forgetSchedule } from "./schedule";

const COOKIE = "lq_admin";
const HOURS = 12;

function password(): string {
  const value = process.env.ADMIN_PASSWORD;
  if (!value || value.length < 12) throw new HttpError(503, "The admin is switched off. Set ADMIN_PASSWORD (12 characters or more) to use it.", "admin_off");
  return value;
}

/** Changing ADMIN_PASSWORD signs everybody out, because the signature depends on it. */
const sign = (expires: string) => createHmac("sha256", `${process.env.SESSION_SECRET ?? ""}:${password()}`).update(`admin:${expires}`).digest("hex");
const equal = (a: string, b: string) => {
  const digest = (v: string) => createHmac("sha256", "compare").update(v).digest();
  return timingSafeEqual(digest(a), digest(b));
};

export async function adminLogin(request: Request, attempt: string) {
  const expected = password();
  await rateLimit(`admin:${clientKey(request)}`, 10, 900);
  if (!equal(attempt, expected)) throw new HttpError(401, "That password is not right.", "bad_password");
  const expires = String(Date.now() + HOURS * 3_600_000);
  (await cookies()).set(COOKIE, `${expires}.${sign(expires)}`, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    path: "/",
    maxAge: HOURS * 3600,
  });
}

export async function adminLogout() {
  (await cookies()).delete(COOKIE);
}

export async function requireAdmin() {
  password();
  const [expires, signature] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
  if (!expires || !signature || Number(expires) < Date.now() || !equal(signature, sign(expires))) throw new HttpError(401, "Please sign in.", "sign_in");
}

export const puzzleInput = z.object({
  mode: z.enum(MODES),
  ...puzzleMetaSchema.shape,
  status: z.enum(["published", "draft", "retired"]),
  reviewed: z.boolean(),
  data: z.unknown(),
});
export type PuzzleInput = z.infer<typeof puzzleInput>;

export async function listPuzzles(filter: { mode?: string; status?: string; q?: string; unreviewed?: boolean }) {
  return (await db()).query<PuzzleRow & { last_day: string | null }>(
    `select p.*, (select max(day)::text from daily_schedule d where d.puzzle_id = p.id) as last_day
     from puzzles p
     where ($1::text is null or mode = $1) and ($2::text is null or status = $2)
       and ($3::text is null or slug ilike $3 or data::text ilike $3) and (not $4 or not reviewed)
     order by mode, slug limit 500`,
    [filter.mode || null, filter.status || null, filter.q ? `%${filter.q.replace(/[%_\\]/g, "\\$&")}%` : null, filter.unreviewed ?? false],
  );
}

async function write(conn: Db, input: PuzzleInput, id: string | null) {
  const data = DATA_SCHEMAS[input.mode].parse(input.data);
  const values = [input.slug, input.mode, input.difficulty, input.pool, input.status, input.reviewed, JSON.stringify(data)];
  if (!id) {
    const [row] = await conn.query<{ id: string }>(
      `insert into puzzles (slug, mode, difficulty, pool, status, reviewed, data, source) values ($1,$2,$3,$4,$5,$6,$7::jsonb,'admin')
       on conflict (slug) do nothing returning id`,
      values,
    );
    if (!row) throw new HttpError(409, `The slug “${input.slug}” is already in use.`, "slug_taken");
    return row.id;
  }
  const [row] = await conn.query<{ id: string }>(
    `update puzzles set slug = $1, difficulty = $3, pool = $4, status = $5, reviewed = $6, data = $7::jsonb, updated_at = now(),
       source = case when data = $7::jsonb and difficulty = $3 and pool = $4 and slug = $1 then source else 'admin' end
     where id = $8 and mode = $2 returning id`,
    [...values, id],
  );
  if (!row) throw new HttpError(404, "That puzzle does not exist.");
  return row.id;
}

export async function savePuzzle(input: PuzzleInput, id: string | null) {
  try {
    return { id: await write(await db(), input, id) };
  } catch (error) {
    if ((error as { code?: string }).code === "23505") throw new HttpError(409, `The slug “${input.slug}” is already in use.`, "slug_taken");
    throw error;
  }
}

export async function deletePuzzle(id: string) {
  try {
    await (await db()).query("delete from puzzles where id = $1", [id]);
  } catch (error) {
    if ((error as { code?: string }).code === "23503") throw new HttpError(409, "This puzzle has been scheduled or played, so it cannot be deleted. Retire it instead.", "in_use");
    throw error;
  }
}

/** All or nothing: one bad row stops the whole import and says which row it was. */
export async function importPuzzles(items: unknown[]) {
  return (await db()).tx(async (t) => {
    let count = 0;
    for (const [i, item] of items.entries()) {
      try {
        const input = puzzleInput.parse({ status: "draft", reviewed: false, ...(item as object) });
        await write(t, input, null);
        count++;
      } catch (error) {
        const reason = error instanceof z.ZodError ? `${error.issues[0].path.join(".")}: ${error.issues[0].message}` : (error as Error).message;
        throw new HttpError(422, `Row ${i + 1}: ${reason}`, "import");
      }
    }
    return { imported: count };
  });
}

export async function schedule() {
  await ensureSchedule();
  const now = puzzleDay();
  const conn = await db();
  const rows = await conn.query<{ day: string; mode: Mode; puzzle_id: string; slug: string; difficulty: Difficulty; pinned: boolean }>(
    `select d.day::text as day, d.mode, d.puzzle_id, d.pinned, p.slug, p.difficulty
     from daily_schedule d join puzzles p on p.id = d.puzzle_id where d.day >= $1 order by d.day`,
    [now],
  );
  const fresh = await conn.query<{ mode: Mode; n: number }>(
    `select mode, count(*)::int as n from puzzles p where status = 'published' and pool = 'daily'
       and not exists (select 1 from daily_schedule d where d.puzzle_id = p.id) group by mode`,
  );
  return {
    today: now,
    days: Array.from({ length: 21 }, (_, i) => {
      const day = addDays(now, i);
      return { day, entries: rows.filter((r) => r.day === day) };
    }),
    /** Days before each game starts repeating puzzles. */
    freshDays: Object.fromEntries(MODES.map((m) => [m, fresh.find((f) => f.mode === m)?.n ?? 0])),
  };
}

export async function pin(day: string, mode: Mode, puzzleId: string | null) {
  if (day <= puzzleDay()) throw new HttpError(422, "Only future days can be changed. Today's puzzle is already being played.");
  const conn = await db();
  if (!puzzleId) {
    await conn.query("delete from daily_schedule where day = $1 and mode = $2 and pinned", [day, mode]);
    return;
  }
  const [puzzle] = await conn.query("select 1 from puzzles where id = $1 and mode = $2 and status = 'published'", [puzzleId, mode]);
  if (!puzzle) throw new HttpError(422, "Choose a published puzzle from the same game.");
  await conn.query(
    `insert into daily_schedule (day, mode, puzzle_id, pinned) values ($1,$2,$3,true)
     on conflict (day, mode) do update set puzzle_id = excluded.puzzle_id, pinned = true`,
    [day, mode, puzzleId],
  );
  forgetSchedule();
}
