/**
 * Chooses the daily puzzles. A day's choice is written down once and never changes,
 * so everyone gets the same puzzle and later content edits cannot rewrite the archive.
 */
import { createHash } from "node:crypto";
import { addDays, EPOCH, puzzleDay, weekday } from "@/lib/calendar";
import { type Difficulty, type Mode, MODES } from "@/lib/types";
import type { PuzzleRow } from "../content";
import { type Db, db } from "../db";

/** Gentle Mondays, tricky weekends. Index 0 is Monday. */
export const WEEK: Difficulty[] = ["easy", "easy", "medium", "medium", "medium", "hard", "hard"];

const order = (day: string, slug: string) => createHash("sha256").update(`${day}:${slug}`).digest("hex");

export interface Candidate {
  id: string;
  slug: string;
  difficulty: Difficulty;
  lastUsed: string | null;
}

/** Fresh puzzles first, then the ones rested longest, matching the weekday's difficulty where possible. */
export function choose(candidates: Candidate[], day: string): Candidate | null {
  const wanted = WEEK[weekday(day)];
  const rank = (c: Candidate) => {
    if (!c.lastUsed) return c.difficulty === wanted ? "0" : "1";
    return `2${c.lastUsed}`;
  };
  return (
    [...candidates].sort((a, b) => rank(a).localeCompare(rank(b)) || order(day, a.slug).localeCompare(order(day, b.slug)))[0] ?? null
  );
}

let readyThrough = "";
export function forgetSchedule() {
  readyThrough = "";
}

export async function ensureSchedule(through: string = puzzleDay()): Promise<void> {
  if (readyThrough >= through) return;
  const conn = await db();
  await conn.tx(async (t) => {
    await t.query("select pg_advisory_xact_lock(727002)");
    const taken = await t.query<{ day: string; mode: Mode; puzzle_id: string }>(
      "select day::text as day, mode, puzzle_id from daily_schedule order by day",
    );
    const used = new Map<string, string>();
    for (const row of taken) used.set(row.puzzle_id, row.day);
    const have = new Set(taken.map((r) => `${r.day}|${r.mode}`));
    const pool = await t.query<Candidate & { mode: Mode }>(
      `select id, slug, mode, difficulty, null as "lastUsed" from puzzles where status = 'published' and pool = 'daily'`,
    );
    for (let day = EPOCH; day <= through; day = addDays(day, 1)) {
      for (const mode of MODES) {
        if (have.has(`${day}|${mode}`)) continue;
        const pick = choose(
          pool.filter((p) => p.mode === mode).map((p) => ({ ...p, lastUsed: used.get(p.id) ?? null })),
          day,
        );
        if (!pick) continue;
        used.set(pick.id, day);
        await t.query("insert into daily_schedule (day, mode, puzzle_id) values ($1, $2, $3)", [day, mode, pick.id]);
      }
    }
  });
  if (through === puzzleDay()) readyThrough = through;
}

export async function puzzleFor(day: string, mode: Mode, conn?: Db): Promise<PuzzleRow | null> {
  await ensureSchedule();
  const rows = await (conn ?? (await db())).query<PuzzleRow>(
    "select p.* from daily_schedule s join puzzles p on p.id = s.puzzle_id where s.day = $1 and s.mode = $2",
    [day, mode],
  );
  return rows[0] ?? null;
}
