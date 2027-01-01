import { createHash, randomBytes, randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { addDays, puzzleDay } from "@/lib/calendar";
import { ACHIEVEMENTS, AVATARS, levelFor, streaks } from "@/lib/progress";
import { type Mode, MODES, type PlayerView } from "@/lib/types";
import { type Db, db } from "../db";
import { clientKey, HttpError, rateLimit } from "../http";

const COOKIE = "lq_player";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export interface Player {
  id: string;
  name: string | null;
  avatar: string;
  xp: number;
  sync_hash: string | null;
  created_at: string | Date;
}

export async function currentPlayer(): Promise<Player | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const rows = await (await db()).query<Player>(
    "select p.* from player_tokens t join players p on p.id = t.player_id where t.token_hash = $1",
    [hash(token)],
  );
  return rows[0] ?? null;
}

async function signIn(playerId: string) {
  const token = randomBytes(32).toString("base64url");
  await (await db()).query("insert into player_tokens (token_hash, player_id) values ($1, $2)", [hash(token), playerId]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
  });
}

/** A guest profile is created the first time somebody starts a puzzle, not before. */
export async function requirePlayer(request: Request): Promise<Player> {
  const existing = await currentPlayer();
  if (existing) return existing;
  await rateLimit(`join:${clientKey(request)}`, 300, 3600);
  const [player] = await (await db()).query<Player>("insert into players (avatar) values ($1) returning *", [AVATARS[randomInt(AVATARS.length)]]);
  await signIn(player.id);
  return player;
}

export async function mustHavePlayer(): Promise<Player> {
  const player = await currentPlayer();
  if (!player) throw new HttpError(401, "Play a puzzle first to create your profile.", "no_player");
  return player;
}

const BLOCKED = ["admin", "moderator", "somya", "lingoquest", "official", "fuck", "shit", "cunt", "bitch", "nigg", "fagg", "rape", "hitler", "nazi", "chutiya", "madarchod", "bhenchod", "randi"];

export function cleanName(raw: string): string {
  const name = raw.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (!/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._'-]*$/u.test(name) || [...name].length < 2 || [...name].length > 20)
    throw new HttpError(422, "Use 2 to 20 letters, numbers or spaces.", "name");
  const flat = name.toLowerCase().replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/[^\p{L}\p{M}]/gu, "");
  if (BLOCKED.some((word) => flat.includes(word))) throw new HttpError(422, "Please choose a different name.", "name");
  return name;
}

export async function updateProfile(player: Player, patch: { name?: string; avatar?: string }) {
  const name = patch.name === undefined ? player.name : cleanName(patch.name);
  const avatar = patch.avatar ?? player.avatar;
  if (!AVATARS.includes(avatar)) throw new HttpError(422, "Choose an avatar from the list.");
  try {
    await (await db()).query("update players set name = $2, avatar = $3 where id = $1", [player.id, name, avatar]);
  } catch (error) {
    if ((error as { code?: string }).code === "23505") throw new HttpError(409, "Someone already plays under that name.", "name_taken");
    throw error;
  }
}

/** Crockford's alphabet: no I, L, O or U, so a key survives being read aloud. */
const KEY_CHARS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const normaliseKey = (key: string) => key.toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/^LQ/, "").replace(/O/g, "0").replace(/[IL]/g, "1");

/** Creates (or replaces) the key that opens this profile on another device. Shown once. */
export async function createSyncKey(player: Player): Promise<string> {
  const chars = Array.from(randomBytes(16), (b) => KEY_CHARS[b % 32]).join("");
  await (await db()).query("update players set sync_hash = $2 where id = $1", [player.id, hash(chars)]);
  return `LQ-${chars.match(/.{4}/g)!.join("-")}`;
}

export async function restore(request: Request, key: string) {
  await rateLimit(`restore:${clientKey(request)}`, 10, 900);
  const chars = normaliseKey(key);
  const rows = chars.length === 16 ? await (await db()).query<{ id: string }>("select id from players where sync_hash = $1", [hash(chars)]) : [];
  if (!rows[0]) throw new HttpError(404, "We could not find a profile for that key. Check it and try again.", "bad_key");
  await signIn(rows[0].id);
}

export async function deletePlayer(player: Player) {
  await (await db()).query("delete from players where id = $1", [player.id]);
  (await cookies()).delete(COOKIE);
}

export async function dailyWins(conn: Db, playerId: string): Promise<string[]> {
  const rows = await conn.query<{ day: string }>(
    "select distinct day::text as day from sessions where player_id = $1 and counted and status = 'won'",
    [playerId],
  );
  return rows.map((r) => r.day);
}

export async function playerView(player: Player): Promise<PlayerView> {
  const conn = await db();
  const today = puzzleDay();
  const since = addDays(today, -27);
  const [stats, wins, earned, recent] = await Promise.all([
    conn.query<{ mode: Mode; tries: number | null; won: number; played: number; best: number }>(
      `select mode, tries, count(*)::int as played, (count(*) filter (where status = 'won'))::int as won, max(score)::int as best
       from sessions where player_id = $1 and status <> 'active' group by mode, tries`,
      [player.id],
    ),
    dailyWins(conn, player.id),
    conn.query<{ key: string; earned_at: string | Date }>("select key, earned_at from achievements where player_id = $1", [player.id]),
    conn.query<{ day: string; won: boolean }>(
      `select day::text as day, bool_or(status = 'won') as won from sessions
       where player_id = $1 and counted and day >= $2 group by day`,
      [player.id, since],
    ),
  ]);
  const streak = streaks(wins, today);
  const earnedAt = new Map(earned.map((e) => [e.key, new Date(e.earned_at).toISOString()]));
  const byDay = new Map(recent.map((r) => [r.day, r.won]));
  const modes = MODES.map((mode) => {
    const rows = stats.filter((s) => s.mode === mode);
    const distribution = Array<number>(6).fill(0);
    // Phrase Detective counts correct answers; the other games count tries on solved puzzles.
    for (const r of rows) if (r.tries) distribution[r.tries - 1] += mode === "phrase-detective" ? r.played : r.won;
    return {
      mode,
      played: rows.reduce((n, r) => n + r.played, 0),
      won: rows.reduce((n, r) => n + r.won, 0),
      best: Math.max(0, ...rows.map((r) => r.best)),
      distribution,
    };
  });
  return {
    name: player.name,
    avatar: player.avatar,
    xp: player.xp,
    level: levelFor(player.xp),
    streak: streak.current,
    bestStreak: streak.best,
    joined: new Date(player.created_at).toISOString(),
    hasSyncKey: player.sync_hash !== null,
    totals: { played: modes.reduce((n, m) => n + m.played, 0), won: modes.reduce((n, m) => n + m.won, 0) },
    modes,
    achievements: ACHIEVEMENTS.map((a) => ({ ...a, earnedAt: earnedAt.get(a.key) ?? null })),
    recentDays: Array.from({ length: 28 }, (_, i) => {
      const day = addDays(since, i);
      return { day, played: byDay.has(day), won: byDay.get(day) ?? false };
    }),
  };
}
