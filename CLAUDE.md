# CLAUDE.md

LingoQuest: Next.js App Router, TypeScript, Postgres, Motion, three.js, plain CSS. See README.md for commands.

## Rules that matter

- **Answers never reach the browser early.** Each engine's `view()` in `src/server/engines/` is the only thing sent. If you add a
  field, make sure it does not reveal the answer; `tests/engines.test.ts` checks this. The explorer phrase must not carry a `lang`
  attribute while a game is running, because that names the language.
- The server decides everything: moves, scores, timers, streaks. The client only draws. Moves carry a `turn` number, and a stale
  one gets a 409, after which the client reloads the session.
- A puzzle day is a `YYYY-MM-DD` string in `PUZZLE_TIMEZONE` (`src/lib/calendar.ts`). Never use the visitor's own date.
- A day's puzzles are written to `daily_schedule` once and never change. Practice only offers practice-pool puzzles and past dailies.
- Only daily games finished on their own day are `counted`: they alone reach leaderboards and streaks.
- No invented statistics, testimonials or players. Empty states say that they are empty.
- Example artwork and copy use practice puzzles, never upcoming dailies.

## Layout

- `src/server/engines/`: one pure engine per game. `src/server/services/`: schedule, play, players, boards, admin.
- `src/server/db.ts`: one query interface over `pg` (when `DATABASE_URL` is set) and PGlite (local, tests). SQL migrations: `db/migrations/`.
- `src/server/content.ts`: zod schemas shared by seeds, tests and admin. `content/languages.json` is the atlas: run `npm run assets` after editing.
- `src/components/game/`: `GameShell` owns the session; one component per game; `Result` is shared.
- `src/three/`: 3D scenes. `Scene.tsx` mounts them over the flat version, which stays in the page for screen readers and as the
  fallback (no WebGL, software rendering, data saver, or the 3D button). Every scene must work with the flat version alone.

## 3D

`Stage` draws only while something moves, lowers quality when frames run slow, and honours reduced motion (`calm`). The realism
passes are flags in `src/three/fx.ts`; `localStorage["lq-fx"] = "none"` shows the scene without them.

## Style

Newsreader for display, Geist for text (Somya's brand faces). Ivory, navy, royal blue and gold; Somya's red appears only in its logo,
errors, lives and wax. Use the tokens in `src/styles/global.css`.
