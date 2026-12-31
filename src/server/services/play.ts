import { EPOCH, isDay, puzzleDay, puzzleNumber } from "@/lib/calendar";
import { DIFFICULTY_INFO, MODE_INFO } from "@/lib/modes";
import { ACHIEVEMENTS, FULL_SET_BONUS, streakBonus, streaks, xpFor } from "@/lib/progress";
import { type Difficulty, type Kind, type Mode, MODES, type Move, type SessionView, type Status } from "@/lib/types";
import type { PuzzleRow } from "../content";
import { type Db, db } from "../db";
import { ENGINES } from "../engines";
import type { Context } from "../engines/shared";
import { HttpError } from "../http";
import { dailyWins, type Player } from "./players";
import { ensureSchedule, puzzleFor } from "./schedule";

interface SessionRow {
  id: string;
  player_id: string;
  puzzle_id: string;
  mode: Mode;
  kind: Kind;
  day: string | null;
  difficulty: Difficulty;
  data: unknown;
  state: unknown;
  status: Status;
  turn: number;
  score: number | null;
  xp: number | null;
  duration_ms: number | null;
  counted: boolean;
  unlocked: string[];
  started_at: string | Date;
}

const COLUMNS =
  "id, player_id, puzzle_id, mode, kind, day::text as day, difficulty, data, state, status, turn, score, xp, duration_ms, counted, unlocked, started_at";

const context = (s: Pick<SessionRow, "id" | "difficulty">): Context => ({ seed: s.id, difficulty: s.difficulty, now: Date.now() });

export function siteUrl(): string {
  const host = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!host) return "http://localhost:3000";
  return (host.startsWith("http") ? host : `https://${host}`).replace(/\/$/, "");
}

function shareText(s: SessionRow): string {
  const engine = ENGINES[s.mode];
  const won = s.status === "won";
  const tries = engine.tries(s.state);
  const result =
    s.mode === "phrase-detective" ? `${tries ?? 0}/5` : s.mode === "lost-in-translation" ? (won ? "solved" : "unsolved") : `${won ? tries : "X"}/6`;
  const label = s.day ? `#${puzzleNumber(s.day)}` : `practice, ${DIFFICULTY_INFO[s.difficulty].label.toLowerCase()}`;
  return `LingoQuest ${MODE_INFO[s.mode].name} ${label}: ${result}\n${s.score} points\n\n${engine.share(s.data, s.state, won)}\n\n${siteUrl()}/play/${s.mode}`;
}

async function view(s: SessionRow, conn: Db): Promise<SessionView> {
  const engine = ENGINES[s.mode];
  const over = s.status !== "active";
  return {
    id: s.id,
    mode: s.mode,
    kind: s.kind,
    day: s.day,
    number: s.day ? puzzleNumber(s.day) : null,
    difficulty: s.difficulty,
    status: s.status,
    turn: s.turn,
    game: engine.view(s.data, s.state, over, context(s)),
    result: over
      ? {
          score: s.score ?? 0,
          xp: s.xp ?? 0,
          durationMs: s.duration_ms ?? 0,
          solution: engine.solution(s.data),
          share: shareText(s),
          counted: s.counted,
          unlocked: ACHIEVEMENTS.filter((a) => s.unlocked.includes(a.key)),
          streak: streaks(await dailyWins(conn, s.player_id), puzzleDay()).current,
        }
      : undefined,
  };
}

export interface StartRequest {
  mode: Mode;
  kind: "daily" | "archive" | "practice";
  day?: string;
  difficulty?: Difficulty;
  /** Practice only: leave an unfinished game behind and deal a new one. */
  fresh?: boolean;
}

export async function start(player: Player, request: StartRequest): Promise<SessionView> {
  const conn = await db();
  const today = puzzleDay();
  if (request.kind === "practice") return startPractice(conn, player, request);

  const day = request.kind === "daily" ? today : request.day;
  if (!isDay(day) || day < EPOCH) throw new HttpError(404, "There is no puzzle for that date.", "no_puzzle");
  if (day > today) throw new HttpError(403, "That puzzle has not been published yet.", "future");
  const puzzle = await puzzleFor(day, request.mode);
  if (!puzzle) throw new HttpError(404, "There is no puzzle for that date.", "no_puzzle");
  // The unique index makes this safe when two tabs start the same puzzle at once.
  await insertSession(conn, player, puzzle, day === today ? "daily" : "archive", day);
  const [row] = await conn.query<SessionRow>(`select ${COLUMNS} from sessions where player_id = $1 and mode = $2 and day = $3`, [player.id, request.mode, day]);
  return view(row, conn);
}

export async function peek(player: Player, request: StartRequest): Promise<SessionView | null> {
  const conn = await db();
  const [row] =
    request.kind === "practice"
      ? await conn.query<SessionRow>(
          `select ${COLUMNS} from sessions where player_id = $1 and mode = $2 and kind = 'practice' and status = 'active' order by started_at desc limit 1`,
          [player.id, request.mode],
        )
      : await conn.query<SessionRow>(`select ${COLUMNS} from sessions where player_id = $1 and mode = $2 and day = $3`, [
          player.id,
          request.mode,
          request.kind === "daily" ? puzzleDay() : isDay(request.day) ? request.day : null,
        ]);
  return row ? view(row, conn) : null;
}

async function insertSession(conn: Db, player: Player, puzzle: PuzzleRow, kind: Kind, day: string | null): Promise<string | null> {
  const id = crypto.randomUUID();
  const state = ENGINES[puzzle.mode].init(puzzle.data, { seed: id, difficulty: puzzle.difficulty, now: Date.now() });
  const rows = await conn.query<{ id: string }>(
    `insert into sessions (id, player_id, puzzle_id, mode, kind, day, difficulty, data, state, started_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10) on conflict do nothing returning id`,
    [id, player.id, puzzle.id, puzzle.mode, kind, day, puzzle.difficulty, JSON.stringify(puzzle.data), JSON.stringify(state), new Date()],
  );
  return rows[0]?.id ?? null;
}

/**
 * Practice draws from practice-only puzzles and from dailies whose day has passed.
 * Upcoming dailies are never offered, so practising cannot spoil the leaderboard.
 */
async function startPractice(conn: Db, player: Player, request: StartRequest): Promise<SessionView> {
  await ensureSchedule();
  const difficulty = request.difficulty ?? null;
  const [open] = await conn.query<SessionRow>(
    `select ${COLUMNS} from sessions where player_id = $1 and mode = $2 and kind = 'practice' and status = 'active'
       and ($3::text is null or difficulty = $3) order by started_at desc limit 1`,
    [player.id, request.mode, difficulty],
  );
  if (open && !request.fresh) return view(open, conn);
  const skipped = await conn.query<{ puzzle_id: string }>(
    "delete from sessions where player_id = $1 and mode = $2 and kind = 'practice' and status = 'active' returning puzzle_id",
    [player.id, request.mode],
  );

  const [puzzle] = await conn.query<PuzzleRow>(
    `select p.* from puzzles p
     left join (select puzzle_id, max(started_at) as at from sessions where player_id = $1 group by puzzle_id) seen on seen.puzzle_id = p.id
     where p.mode = $2 and p.status = 'published' and ($3::text is null or p.difficulty = $3)
       and not exists (select 1 from daily_schedule d where d.puzzle_id = p.id and d.day >= $4)
       and (p.pool = 'practice' or exists (select 1 from daily_schedule d where d.puzzle_id = p.id and d.day < $4))
     order by p.id = any($5::uuid[]), seen.at asc nulls first, random() limit 1`,
    [player.id, request.mode, difficulty, puzzleDay(), skipped.map((s) => s.puzzle_id)],
  );
  if (!puzzle) throw new HttpError(404, "There are no practice puzzles at this level yet. Try another level.", "no_puzzle");
  const id = await insertSession(conn, player, puzzle, "practice", null);
  const [row] = await conn.query<SessionRow>(`select ${COLUMNS} from sessions where id = $1`, [id]);
  return view(row, conn);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function load(conn: Db, player: Player, id: string, lock: boolean): Promise<SessionRow> {
  const rows = UUID.test(id)
    ? await conn.query<SessionRow>(`select ${COLUMNS} from sessions where id = $1 and player_id = $2 ${lock ? "for update" : ""}`, [id, player.id])
    : [];
  if (!rows[0]) throw new HttpError(404, "We could not find that game.", "no_session");
  return rows[0];
}

export async function getSession(player: Player, id: string): Promise<SessionView> {
  const conn = await db();
  return view(await load(conn, player, id, false), conn);
}

export async function makeMove(player: Player, id: string, turn: number, move: Move): Promise<SessionView> {
  const conn = await db();
  return conn.tx(async (t) => {
    const s = await load(t, player, id, true);
    if (s.status !== "active") throw new HttpError(409, "This puzzle is already finished.", "stale");
    // A second tab or a double click sends an old turn number.
    if (s.turn !== turn) throw new HttpError(409, "This game moved on in another window.", "stale");
    const engine = ENGINES[s.mode];
    const ctx = context(s);
    const outcome = engine.move(s.data, s.state, move, ctx);
    s.state = outcome.state;
    s.turn += 1;
    if (outcome.over) await finish(t, s, outcome.won, ctx);
    else await t.query("update sessions set state = $2::jsonb, turn = $3 where id = $1", [s.id, JSON.stringify(s.state), s.turn]);
    return view(s, t);
  });
}

async function finish(t: Db, s: SessionRow, won: boolean, ctx: Context) {
  // One game at a time per player, so two puzzles finishing together cannot both miss a bonus.
  await t.query("select 1 from players where id = $1 for update", [s.player_id]);
  const engine = ENGINES[s.mode];
  const today = puzzleDay();
  const now = new Date();
  s.status = won ? "won" : "lost";
  s.score = engine.score(s.data, s.state, won, ctx);
  s.duration_ms = Math.min(2_000_000_000, now.getTime() - new Date(s.started_at).getTime());
  s.counted = s.kind === "daily" && s.day === today;
  // Started before midnight, finished after: it still counts as a game, but not for that day's board.
  if (s.kind === "daily" && !s.counted) s.kind = "archive";
  s.xp = xpFor(s.score, s.difficulty, s.kind);

  if (s.counted) {
    const before = await dailyWins(t, s.player_id);
    if (won && !before.includes(today)) s.xp += streakBonus(streaks([...before, today], today).current);
    const [{ n }] = await t.query<{ n: number }>("select count(*)::int as n from sessions where player_id = $1 and day = $2 and counted", [s.player_id, today]);
    if (n === MODES.length - 1) s.xp += FULL_SET_BONUS;
  }
  await t.query(
    `update sessions set state = $2::jsonb, turn = $3, status = $4, score = $5, xp = $6, duration_ms = $7, counted = $8, kind = $9,
       tries = $10, finished_at = $11 where id = $1`,
    [s.id, JSON.stringify(s.state), s.turn, s.status, s.score, s.xp, s.duration_ms, s.counted, s.kind, engine.tries(s.state), now],
  );
  await t.query("update players set xp = xp + $2, last_seen = $3 where id = $1", [s.player_id, s.xp, now]);
  s.unlocked = await award(t, s);
  if (s.unlocked.length) await t.query("update sessions set unlocked = $2::jsonb where id = $1", [s.id, JSON.stringify(s.unlocked)]);
}

async function award(t: Db, s: SessionRow): Promise<string[]> {
  const [totals] = await t.query<{ won: number; modes: number; archive: number; languages: number; today: number }>(
    `select (count(*) filter (where status = 'won'))::int as won,
       (count(distinct mode) filter (where status = 'won'))::int as modes,
       (count(*) filter (where status = 'won' and kind = 'archive'))::int as archive,
       (count(distinct data->>'language') filter (where status = 'won'))::int as languages,
       (count(*) filter (where counted and day = $2))::int as today
     from sessions where player_id = $1 and status <> 'active'`,
    [s.player_id, puzzleDay()],
  );
  const streak = streaks(await dailyWins(t, s.player_id), puzzleDay()).current;
  const won = s.status === "won";
  const state = s.state as { hints?: string[]; bought?: { meaning: number; language: number }; fifty?: unknown; timed?: boolean };
  const tries = ENGINES[s.mode].tries(s.state);
  const usedHints = Boolean(state.hints?.length || (state.bought && state.bought.meaning + state.bought.language) || state.fifty);
  const rules: Record<string, boolean> = {
    "first-win": totals.won >= 1,
    "all-modes": totals.modes === MODES.length,
    "full-set": totals.today === MODES.length,
    "streak-3": streak >= 3,
    "streak-7": streak >= 7,
    "streak-30": streak >= 30,
    perfect: s.score === 1000,
    bullseye: won && s.mode === "language-explorer" && tries === 1,
    "last-gasp": won && s.mode === "lingoword" && tries === 6,
    "clean-case": s.mode === "phrase-detective" && tries === 5,
    "against-the-clock": won && s.mode === "phrase-detective" && state.timed === true,
    "no-hints-hard": won && s.difficulty === "hard" && !usedHints,
    "ten-languages": totals.languages >= 10,
    fifty: totals.won >= 50,
    archivist: totals.archive >= 10,
  };
  const keys = Object.keys(rules).filter((k) => rules[k]);
  if (!keys.length) return [];
  const rows = await t.query<{ key: string }>(
    "insert into achievements (player_id, key) select $1, unnest($2::text[]) on conflict do nothing returning key",
    [s.player_id, keys],
  );
  return rows.map((r) => r.key);
}
