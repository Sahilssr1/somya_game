import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, EPOCH, isDay, msUntilReset, puzzleDay, puzzleNumber, weekStart } from "@/lib/calendar";
import { levelFor, streaks } from "@/lib/progress";
import { MODES, type Mode, type SessionView } from "@/lib/types";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k)! } : undefined),
    set: (k: string, v: string) => jar.set(k, v),
    delete: (k: string) => jar.delete(k),
  }),
}));

import { type Db, embedded, useDb } from "@/server/db";
import { setup } from "@/server/setup";
import { choose, forgetSchedule } from "@/server/services/schedule";
import * as players from "@/server/services/players";
import * as play from "@/server/services/play";
import * as boards from "@/server/services/boards";
import * as voyage from "@/server/services/voyage";
import * as admin from "@/server/services/admin";
import { POST as startRoute } from "@/app/api/play/route";

let conn: Db;
const request = (ip = "1.1.1.1") => new Request("http://localhost/api", { headers: { "x-real-ip": ip } });
const at = (iso: string) => {
  vi.setSystemTime(new Date(iso));
  forgetSchedule();
};
const newPlayer = async (name?: string) => {
  jar.clear();
  const p = await players.requirePlayer(request(String(Math.random())));
  if (name) await players.updateProfile(p, { name });
  return (await players.currentPlayer())!;
};

beforeAll(async () => {
  conn = await embedded();
  await setup(conn);
  useDb(conn);
});
afterAll(async () => {
  vi.useRealTimers();
  await conn.close();
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2027-01-05T06:00:00Z"); // Tuesday, 11:30 in India
});

/** Plays a session to a win (or a loss) using the answer stored in the database. */
async function finish(player: players.Player, s: SessionView, win = true): Promise<SessionView> {
  const [{ data }] = await conn.query<{ data: any }>("select data from sessions where id = $1", [s.id]);
  const go = async (move: Parameters<typeof play.makeMove>[3]) => (s = await play.makeMove(player, s.id, s.turn, move));
  if (s.mode === "lingoword") {
    if (win) await go({ type: "guess", value: data.word });
    else {
      const { default: dict } = await import("@/server/dictionary.json");
      const n = data.word.length;
      const all = (dict as Record<string, string>)[n];
      for (let i = 0; s.status === "active"; i++) {
        const w = all.slice(i * n * 50, i * n * 50 + n);
        if (w !== data.word) await go({ type: "guess", value: w });
      }
    }
  } else if (s.mode === "language-explorer") {
    if (win) await go({ type: "guess", value: data.language });
    else for (const l of ["hindi", "french", "zulu", "thai", "korean", "irish", "maori"].filter((x) => x !== data.language)) if (s.status === "active") await go({ type: "guess", value: l });
  } else if (s.mode === "lost-in-translation") {
    if (win) {
      await go({ type: "guess", value: data.meaning });
      await go({ type: "guess", value: data.language });
    } else for (const d of data.distractors) await go({ type: "guess", value: d });
  } else {
    await go({ type: "start" });
    for (const [i, q] of data.questions.entries()) {
      if (i) await go({ type: "next" });
      await go({ type: "guess", value: win ? q.answer : q.distractors[0] });
    }
  }
  return s;
}
const daily = async (p: players.Player, mode: Mode, win = true) => finish(p, await play.start(p, { mode, kind: "daily" }), win);

describe("calendar", () => {
  it("changes day at midnight in India, for everyone", () => {
    expect(puzzleDay(new Date("2027-01-04T18:29:59Z"))).toBe("2027-01-04");
    expect(puzzleDay(new Date("2027-01-04T18:30:00Z"))).toBe("2027-01-05");
    expect(msUntilReset(new Date("2027-01-04T18:29:00Z"))).toBe(60_000);
  });
  it("numbers days and validates dates", () => {
    expect(puzzleNumber(EPOCH)).toBe(1);
    expect(isDay("2027-02-30")).toBe(false);
    expect(weekStart("2027-01-03")).toBe("2026-12-28");
  });
});

describe("progress", () => {
  it("counts streaks", () => {
    expect(streaks(["2027-01-01", "2027-01-02", "2027-01-04", "2027-01-05"], "2027-01-05")).toEqual({ current: 2, best: 2 });
    expect(streaks(["2027-01-02", "2027-01-03", "2027-01-04"], "2027-01-05")).toEqual({ current: 3, best: 3 });
    expect(streaks(["2027-01-01", "2027-01-02", "2027-01-03"], "2027-01-05")).toEqual({ current: 0, best: 3 });
  });
  it("sets levels", () => {
    expect(levelFor(0)).toMatchObject({ number: 1, from: 0, to: 100 });
    expect(levelFor(300)).toMatchObject({ number: 3, from: 300, to: 600 });
  });
});

describe("daily schedule", () => {
  it("gives everyone the same puzzle and never changes a chosen day", async () => {
    const a = await play.start(await newPlayer(), { mode: "language-explorer", kind: "daily" });
    const b = await play.start(await newPlayer(), { mode: "language-explorer", kind: "daily" });
    expect((a.game as any).phrase).toBe((b.game as any).phrase);
    const before = await conn.query("select * from daily_schedule where day <= '2027-01-05' order by day, mode");
    at("2027-01-09T06:00:00Z");
    await boards.today(null);
    expect(await conn.query("select * from daily_schedule where day <= '2027-01-05' order by day, mode")).toEqual(before);
  });
  it("does not repeat a puzzle while fresh ones remain, then reuses the longest rested", async () => {
    const rows = await conn.query("select puzzle_id from daily_schedule group by puzzle_id having count(*) > 1");
    expect(rows).toHaveLength(0);
    const c = (slug: string, lastUsed: string | null) => ({ id: slug, slug, difficulty: "easy" as const, lastUsed });
    expect(choose([c("a", "2027-01-02"), c("b", "2027-01-01"), c("c", "2027-01-03")], "2027-01-05")!.slug).toBe("b");
    expect(choose([c("a", "2027-01-01"), c("b", null)], "2027-01-05")!.slug).toBe("b");
  });
  it("refuses future days and days before the first puzzle", async () => {
    const p = await newPlayer();
    await expect(play.start(p, { mode: "lingoword", kind: "archive", day: "2027-01-06" })).rejects.toThrow("not been published");
    await expect(play.start(p, { mode: "lingoword", kind: "archive", day: "2026-12-20" })).rejects.toThrow("no puzzle");
    await expect(play.start(p, { mode: "lingoword", kind: "archive", day: "nonsense" })).rejects.toThrow("no puzzle");
  });
});

describe("playing", () => {
  it.each(MODES)("%s can be won and lost, with a full result", async (mode) => {
    const p = await newPlayer();
    const won = await daily(p, mode, true);
    expect(won.status).toBe("won");
    expect(won.result!.score).toBeGreaterThan(700);
    expect(won.result!.share).toContain("LingoQuest");
    if (mode === "phrase-detective") expect((won.game as any).answers).toHaveLength(5);
    else for (const key of ["answer", "original", "translation", "pronunciation", "origin", "culture"] as const) expect(won.result!.solution![key]).toBeTruthy();
    const q = await newPlayer();
    const lostGame = await daily(q, mode, false);
    expect(lostGame.status).toBe("lost");
    expect(lostGame.result).toBeDefined();
  });
  it("resumes the same daily game, and refuses replays, stale turns and other players", async () => {
    const p = await newPlayer();
    const s = await play.start(p, { mode: "language-explorer", kind: "daily" });
    expect((await play.start(p, { mode: "language-explorer", kind: "daily" })).id).toBe(s.id);
    await play.makeMove(p, s.id, 0, { type: "hint", value: "region" });
    await expect(play.makeMove(p, s.id, 0, { type: "hint", value: "sound" })).rejects.toThrow("moved on");
    const other = await newPlayer();
    await expect(play.getSession(other, s.id)).rejects.toThrow("could not find");
    await expect(play.getSession(p, "not-an-id")).rejects.toThrow("could not find");
    const done = await finish(p, await play.getSession(p, s.id));
    await expect(play.makeMove(p, s.id, done.turn, { type: "guess", value: "hindi" })).rejects.toThrow("already finished");
  });
  it("only accepts one of two moves sent at the same moment", async () => {
    const p = await newPlayer();
    const s = await play.start(p, { mode: "language-explorer", kind: "daily" });
    const hints = ["region", "sound"].map((value) => play.makeMove(p, s.id, 0, { type: "hint", value }));
    const results = await Promise.allSettled(hints);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
  it("never offers an upcoming or current daily in practice", async () => {
    const p = await newPlayer();
    for (let i = 0; i < 60; i++) {
      const s = await play.start(p, { mode: "lingoword", kind: "practice", fresh: true });
      const [row] = await conn.query<{ ok: boolean }>(
        `select (p.pool = 'practice' or exists (select 1 from daily_schedule d where d.puzzle_id = p.id and d.day < '2027-01-05'))
           and not exists (select 1 from daily_schedule d where d.puzzle_id = p.id and d.day >= '2027-01-05') as ok
         from sessions s join puzzles p on p.id = s.puzzle_id where s.id = $1`,
        [s.id],
      );
      expect(row.ok).toBe(true);
    }
  });
  it("never deals the puzzle that was just skipped", async () => {
    const p = await newPlayer();
    let last = "";
    for (let i = 0; i < 40; i++) {
      const s = await play.start(p, { mode: "lingoword", kind: "practice", difficulty: "hard", fresh: true });
      const [{ puzzle_id }] = await conn.query<{ puzzle_id: string }>("select puzzle_id from sessions where id = $1", [s.id]);
      expect(puzzle_id).not.toBe(last);
      last = puzzle_id;
    }
  });
  it("offers practice in every game at every level", async () => {
    const p = await newPlayer();
    for (const mode of MODES) for (const difficulty of ["easy", "medium", "hard"] as const) expect((await play.start(p, { mode, kind: "practice", difficulty })).difficulty).toBe(difficulty);
  });
});

describe("daily reset, streaks and XP", () => {
  it("builds a streak over days and resets it after a missed day", async () => {
    const p = await newPlayer();
    at("2027-02-01T06:00:00Z");
    expect((await daily(p, "lingoword")).result).toMatchObject({ streak: 1, counted: true });
    at("2027-02-02T06:00:00Z");
    expect((await daily(p, "lingoword")).result!.streak).toBe(2);
    at("2027-02-03T06:00:00Z");
    const third = await daily(p, "lingoword");
    expect(third.result!.streak).toBe(3);
    expect(third.result!.unlocked.map((a) => a.key)).toContain("streak-3");
    at("2027-02-05T06:00:00Z");
    expect((await players.playerView(p)).streak).toBe(0);
    expect((await daily(p, "lingoword")).result!.streak).toBe(1);
    expect((await players.playerView(p)).bestStreak).toBe(3);
  });
  it("keeps a game that crosses midnight, but not on that day's board", async () => {
    const p = await newPlayer("Night Owl");
    at("2027-03-01T18:29:00Z");
    const s = await play.start(p, { mode: "lingoword", kind: "daily" });
    at("2027-03-01T18:31:00Z");
    const done = await finish(p, s);
    expect(done).toMatchObject({ status: "won", kind: "archive", result: { counted: false, streak: 0 } });
    expect((await boards.leaderboard(p, "daily", 1)).rows).toHaveLength(0);
    const next = await play.start(p, { mode: "lingoword", kind: "daily" });
    expect(next.id).not.toBe(s.id);
    expect(next.status).toBe("active");
  });
  it("adds up XP and the full-set bonus", async () => {
    const p = await newPlayer();
    at("2027-01-04T06:00:00Z"); // The second Monday: easy, fresh puzzles
    let total = 0;
    for (const mode of MODES) total += (await daily(p, mode)).result!.xp;
    const view = await players.playerView((await players.currentPlayer())!);
    expect(view.xp).toBe(total);
    // 1000 + 1000 + 1000 + 800 points at 1x, one streak day and the set bonus.
    expect(total).toBe(100 + 100 + 100 + 80 + 5 + 50);
    const keys = view.achievements.filter((a) => a.earnedAt).map((a) => a.key);
    expect(keys).toEqual(expect.arrayContaining(["first-win", "all-modes", "full-set", "perfect", "bullseye", "clean-case"]));
  });
});

describe("leaderboards", () => {
  it("ranks named players on counted daily games only", async () => {
    at("2027-04-06T06:00:00Z");
    const a = await newPlayer("Asha");
    await daily(a, "lingoword");
    await daily(a, "lost-in-translation");
    const b = await newPlayer("Ben");
    await daily(b, "lingoword");
    await finish(b, await play.start(b, { mode: "lingoword", kind: "practice" }));
    await finish(b, await play.start(b, { mode: "language-explorer", kind: "archive", day: "2027-04-01" }));
    const guest = await newPlayer();
    await daily(guest, "lingoword");
    const board = await boards.leaderboard(guest, "daily");
    expect(board.rows.map((r) => [r.rank, r.name, r.score])).toEqual([[1, "Asha", 2000], [2, "Ben", 1000]]);
    expect(board.you).toMatchObject({ needsName: true, score: 1000, rank: null });
    at("2027-04-07T06:00:00Z");
    expect((await boards.leaderboard(b, "daily")).rows).toHaveLength(0);
    expect((await boards.leaderboard(b, "weekly")).rows).toHaveLength(2);
    at("2027-04-12T06:00:00Z");
    expect((await boards.leaderboard(b, "weekly")).rows).toHaveLength(0);
  });
});

describe("profiles", () => {
  it("cleans and protects names", async () => {
    expect(players.cleanName("  Zoë   Müller ")).toBe("Zoë Müller");
    expect(players.cleanName("अनिता")).toBe("अनिता");
    for (const bad of ["a", "<script>", "S0mya Official", "x".repeat(21), "   "]) expect(() => players.cleanName(bad)).toThrow();
    await newPlayer("Unique One");
    await expect(newPlayer("unique one")).rejects.toThrow("already plays");
  });
  it("moves a profile to another device with a sync key", async () => {
    const p = await newPlayer("Traveller");
    const key = await players.createSyncKey(p);
    jar.clear();
    await expect(players.restore(request("9.9.9.9"), "LQ-0000-0000-0000-0000")).rejects.toThrow("could not find");
    await players.restore(request("9.9.9.9"), key.toLowerCase().replaceAll("-", " "));
    expect((await players.currentPlayer())!.id).toBe(p.id);
    const [stored] = await conn.query<{ sync_hash: string }>("select sync_hash from players where id = $1", [p.id]);
    expect(key).not.toContain(stored.sync_hash);
  });
  it("limits guesses at sync keys", async () => {
    for (let i = 0; i < 10; i++) await players.restore(request("8.8.8.8"), "nope").catch(() => {});
    await expect(players.restore(request("8.8.8.8"), "nope")).rejects.toThrow("Too many attempts");
  });
  it("deletes everything on request", async () => {
    const p = await newPlayer();
    await daily(p, "lingoword");
    await players.deletePlayer(p);
    expect(await conn.query("select 1 from sessions where player_id = $1", [p.id])).toHaveLength(0);
    expect(await players.currentPlayer()).toBeNull();
  });
});

describe("HTTP rules", () => {
  const post = (headers: Record<string, string>, body = "{}") =>
    startRoute(new Request("http://site.test/api/play", { method: "POST", headers: { host: "site.test", ...headers }, body }), undefined as never);
  it("refuses cross-site posts, form posts and bad input", async () => {
    expect((await post({ origin: "https://evil.test", "content-type": "application/json" })).status).toBe(403);
    expect((await post({ "content-type": "text/plain" })).status).toBe(415);
    expect((await post({ "content-type": "application/json" }, "{oops")).status).toBe(400);
    expect((await post({ "content-type": "application/json" }, '{"mode":"chess","kind":"daily"}')).status).toBe(400);
  });
  it("sends no answer to the browser when a game starts", async () => {
    jar.clear();
    for (const mode of MODES) {
      const text = await (await post({ "content-type": "application/json" }, JSON.stringify({ mode, kind: "daily" }))).text();
      const [{ data, slug }] = await conn.query<{ data: any; slug: string }>(
        "select p.data, p.slug from daily_schedule d join puzzles p on p.id = d.puzzle_id where d.day = '2027-01-05' and d.mode = $1",
        [mode],
      );
      expect(text).not.toContain(slug);
      expect(text).not.toContain(data.culture ?? data.questions[0].answer);
    }
  });
});

describe("The Lost Lexicon", () => {
  const word = async (p: players.Player, win = true) => finish(p, await play.start(p, { mode: "lingoword", kind: "practice", difficulty: "easy", fresh: true }), win);
  it("opens islands in order, once for each solved word", async () => {
    const p = await newPlayer();
    expect(await voyage.voyageProgress(null)).toMatchObject({ island: 0 });
    const first = await word(p);
    await expect(voyage.claimIsland(p, 1, first.id)).rejects.toThrow("earlier islands");
    const after = await voyage.claimIsland(p, 0, first.id);
    expect(after).toMatchObject({ island: 1, treasures: [{ island: 0 }] });
    expect(after.unlocked.map((a) => a.key)).toEqual(["landfall"]);
    // Sending the same claim twice changes nothing; using the word again elsewhere is refused.
    expect((await voyage.claimIsland(p, 0, first.id)).island).toBe(1);
    await expect(voyage.claimIsland(p, 1, first.id)).rejects.toThrow("already won");
  });
  it("refuses lost, unfinished, daily and borrowed words", async () => {
    const p = await newPlayer();
    const lostWord = await word(p, false);
    await expect(voyage.claimIsland(p, 0, lostWord.id)).rejects.toThrow("Solve this island");
    const open = await play.start(p, { mode: "lingoword", kind: "practice", fresh: true });
    await expect(voyage.claimIsland(p, 0, open.id)).rejects.toThrow("Solve this island");
    await expect(voyage.claimIsland(p, 0, (await daily(p, "lingoword")).id)).rejects.toThrow("Solve this island");
    const other = await newPlayer();
    const theirs = await word(other);
    await expect(voyage.claimIsland(p, 0, theirs.id)).rejects.toThrow("Solve this island");
  });
  it("finishes with an achievement and can start again", async () => {
    const p = await newPlayer();
    let state = await voyage.voyageProgress(p);
    for (let i = 0; i < 5; i++) state = await voyage.claimIsland(p, i, (await word(p)).id);
    expect(state.island).toBe(5);
    expect(state.unlocked.map((a) => a.key)).toEqual(["lexicon"]);
    expect((await voyage.restartVoyage(p)).island).toBe(0);
  });
});

describe("admin", () => {
  const input = {
    mode: "lingoword" as const, slug: "word-test-tango", difficulty: "easy" as const, pool: "daily" as const, status: "draft" as const, reviewed: false,
    data: { word: "tango", language: "spanish", native: "tango", pronunciation: "TANG-goh", clue: "It takes two.", meaning: "A dance", origin: "From Spanish.", culture: "Buenos Aires." },
  };
  it("is off without a password, and guarded with one", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "");
    await expect(admin.requireAdmin()).rejects.toThrow("switched off");
    vi.stubEnv("ADMIN_PASSWORD", "correct horse battery");
    jar.clear();
    await expect(admin.requireAdmin()).rejects.toThrow("sign in");
    await expect(admin.adminLogin(request(), "wrong")).rejects.toThrow("not right");
    await admin.adminLogin(request(), "correct horse battery");
    await expect(admin.requireAdmin()).resolves.toBeUndefined();
    jar.set("lq_admin", `${Date.now() + 9e9}.${"0".repeat(64)}`);
    await expect(admin.requireAdmin()).rejects.toThrow("sign in");
    vi.unstubAllEnvs();
  });
  it("creates, edits and protects puzzles", async () => {
    const { id } = await admin.savePuzzle(input, null);
    await expect(admin.savePuzzle(input, null)).rejects.toThrow("already in use");
    await expect(admin.savePuzzle({ ...input, data: { ...input.data, word: "to0" } }, id)).rejects.toThrow();
    await expect(admin.pin("2027-01-20", "lingoword", id)).rejects.toThrow("published");
    await admin.savePuzzle({ ...input, status: "published" }, id);
    await admin.pin("2027-01-20", "lingoword", id);
    await expect(admin.pin("2027-01-05", "lingoword", id)).rejects.toThrow("future");
    await expect(admin.deletePuzzle(id)).rejects.toThrow("Retire it");
    at("2027-01-20T06:00:00Z");
    const s = await play.start(await newPlayer(), { mode: "lingoword", kind: "daily" });
    expect(s.game).toMatchObject({ length: 5, hints: { clue: "It takes two." } });
  });
  it("imports all rows or none, and survives a redeploy", async () => {
    await expect(admin.importPuzzles([{ ...input, slug: "word-a-one" }, { ...input, slug: "word-b-two", difficulty: "epic" }])).rejects.toThrow("Row 2");
    expect(await conn.query("select 1 from puzzles where slug = 'word-a-one'")).toHaveLength(0);
    const [seed] = await admin.listPuzzles({ q: "word-karma" });
    await admin.savePuzzle({ ...(seed as any), status: "published", data: { ...(seed.data as object), clue: "Edited by a linguist." } }, seed.id);
    await setup(conn);
    const [after] = await admin.listPuzzles({ q: "word-karma" });
    expect((after.data as any).clue).toBe("Edited by a linguist.");
  });
});

it("addDays crosses years", () => expect(addDays("2026-12-31", 1)).toBe("2027-01-01"));
