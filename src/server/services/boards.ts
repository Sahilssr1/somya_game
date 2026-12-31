/** Read-only views: today, the archive and the leaderboards. */
import { addDays, EPOCH, formatDay, isDay, msUntilReset, puzzleDay, puzzleNumber, weekStart } from "@/lib/calendar";
import { MODE_INFO } from "@/lib/modes";
import { type ArchiveView, type Difficulty, type LeaderboardView, type Mode, MODES, type Status, type TodayView } from "@/lib/types";
import { db } from "../db";
import { ENGINES } from "../engines";
import { shuffle } from "../engines/shared";
import type { Player } from "./players";
import { ensureSchedule } from "./schedule";

interface DayRow {
  day: string;
  mode: Mode;
  difficulty: Difficulty;
  data: unknown;
  status: Status | null;
  score: number | null;
}

async function days(from: string, to: string, player: Player | null): Promise<DayRow[]> {
  await ensureSchedule();
  return (await db()).query<DayRow>(
    `select d.day::text as day, d.mode, p.difficulty, p.data, s.status, s.score
     from daily_schedule d join puzzles p on p.id = d.puzzle_id
     left join sessions s on s.player_id = $3 and s.day = d.day and s.mode = d.mode
     where d.day between $1 and $2`,
    [from, to, player?.id ?? null],
  );
}

const byMode = (rows: DayRow[]) =>
  MODES.flatMap((mode) => {
    const row = rows.find((r) => r.mode === mode);
    return row ? [{ mode, difficulty: row.difficulty, status: row.status ?? ("new" as const), score: row.score }] : [];
  });

export async function today(player: Player | null): Promise<TodayView> {
  const day = puzzleDay();
  const rows = await days(addDays(day, -10), day, player);
  const [{ n }] = await (await db()).query<{ n: number }>("select count(distinct player_id)::int as n from sessions where day = $1 and counted", [day]);
  // One unplayed puzzle from recent days for each of the games that read well as a teaser.
  const featured = (["language-explorer", "lost-in-translation", "phrase-detective"] as const).flatMap((mode) => {
    const past = rows.filter((r) => r.mode === mode && r.day < day);
    const pick = shuffle(past.filter((r) => !r.status).length ? past.filter((r) => !r.status) : past, `${day}${mode}`)[0];
    return pick
      ? [{ mode, day: pick.day, number: puzzleNumber(pick.day), difficulty: pick.difficulty, label: MODE_INFO[mode].name, teaser: ENGINES[mode].teaser(pick.data) }]
      : [];
  });
  return { day, number: puzzleNumber(day), resetsInMs: msUntilReset(), modes: byMode(rows.filter((r) => r.day === day)), featured, playersToday: n };
}

/** One calendar month of past puzzles, newest first. */
export async function archive(player: Player | null, month: string | null): Promise<ArchiveView> {
  const now = puzzleDay();
  const start = month && isDay(`${month}-01`) ? `${month}-01` : `${now.slice(0, 7)}-01`;
  const end = addDays(`${addDays(start, 31).slice(0, 7)}-01`, -1);
  const rows = await days(start > EPOCH ? start : EPOCH, end < now ? end : now, player);
  const list = [...new Set(rows.map((r) => r.day))].sort().reverse();
  return { today: now, epoch: EPOCH, days: list.map((day) => ({ day, number: puzzleNumber(day), modes: byMode(rows.filter((r) => r.day === day)) })) };
}

/**
 * Totals come from finished daily games only, added up on the server. Players appear once
 * they have chosen a public name; everyone can see their own rank.
 */
export async function leaderboard(player: Player | null, period: "daily" | "weekly", offset = 0): Promise<LeaderboardView> {
  const now = addDays(puzzleDay(), period === "daily" ? -offset : -7 * offset);
  const from = period === "daily" ? now : weekStart(now);
  const to = period === "daily" ? now : addDays(from, 6);
  const rows = await (await db()).query<{ id: string; name: string | null; avatar: string; score: number; puzzles: number; rank: number }>(
    `with totals as (
       select player_id, sum(score)::int as score, count(*)::int as puzzles, sum(duration_ms)::bigint as spent
       from sessions where counted and day between $1 and $2 group by player_id
     ), ranked as (
       select p.id, p.name, p.avatar, t.score, t.puzzles,
         (rank() over (partition by (p.name is not null) order by t.score desc, t.spent asc))::int as rank
       from totals t join players p on p.id = t.player_id
     )
     select * from ranked where (name is not null and rank <= 50) or id = $3 order by rank`,
    [from, to, player?.id ?? null],
  );
  const mine = rows.find((r) => r.id === player?.id);
  return {
    period,
    label: period === "daily" ? formatDay(from) : `${formatDay(from, "short")} to ${formatDay(to, "short")}`,
    rows: rows
      .filter((r) => r.name !== null && r.rank <= 50)
      .map((r) => ({ rank: r.rank, name: r.name!, avatar: r.avatar, score: r.score, puzzles: r.puzzles, you: r.id === player?.id })),
    you: mine ? { rank: mine.name ? mine.rank : null, score: mine.score, puzzles: mine.puzzles, needsName: !mine.name } : null,
  };
}
