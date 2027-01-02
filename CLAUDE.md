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

The home page is `app/page.tsx` with `styles/home.css`. Its pictures (`public/home/`) are frames from the games, its numbers come from
the games' own data, and the words in `TryOne` must come from the practice pool.

## 3D

`Stage` draws only while something moves, lowers quality when frames run slow, and honours reduced motion (`calm`). The realism
passes are flags in `src/three/fx.ts`; `localStorage["lq-fx"] = "none"` shows the scene without them.

## The Lost Lexicon (`src/voyage/`)

- Plain three.js, no React inside. `game.ts` runs the story, camera shots, battles and duel, and reports a `Hud` object to
  `components/voyage/VoyageGame.tsx`, which draws all text and controls in HTML.
- `islands-data.ts` is the single source for land shape: the terrain mesh, the sea's depth map, collisions and the tests all call
  `groundHeight`. Changing an island can block a route, so run `tests/voyage.test.ts` after.
- The sea is a sum of waves computed identically in GLSL and in `Ocean.height`, which ships ride. Change both together.
- `quality.ts` holds the graphics levels. Without `post`, the renderer tone-maps; with it, `post.ts` does. Never both.
- An island is won only through `claimIsland`, which checks a solved practice game. The client cannot skip ahead.
- Open `/voyage?test` to get `window.voyage`, whose `step()`, `skip()` and `hasten()` drive the world from a script.
- Lathe profiles must run upwards, or their surface faces inwards and vanishes.

## Pirates of the Lost Words (`src/pirates/`)

- `shared/` is pure data and rules used by both sides. Positions come from `groundHeight`, so nothing about places is sent.
  `world.ts` reserves space as it places things; keep the order (landmarks, buildings, people, chests, things).
- `server/room.ts` is the whole simulation, with time and chance passed in, so tests can play it. The client asks, the room
  decides. Never let a message carry a result ("I hit", "I opened"). `server/hub.ts` joins sockets to rooms: one instance hosts a
  room under a lease, others relay through Postgres. Only the room named in `pirate_saves.room` may write a save.
- `client/adventure.ts` is the 3D side, `client/session.ts` the bridge to React, `ui/` the screens, `styles/pirates.css` the look.
  The loop is split: `hero.ts` is how you move and fight, `people.ts` shows everyone else 150 ms behind the server, `finds.ts` is hidden
  words in the land, `capture.ts` and `ui/Capture.tsx` the scene in which a word is won (3D pieces with real buttons laid over them).
- Characters: `body.ts` builds one skinned mesh a person, `figure.ts` moves it, `clips.ts` holds the motions. A blow's clip is stretched so that
  its `impact` meets the moment in `shared/combat.ts`, which both sides use to decide what a blade touches. Keep them together.
- The Black Horizon: `shared/story.ts` holds the chapters, crew, choices and log; `shared/ship.ts` her deck as a place to walk, her improvements and the
  wind; `server/voyage.ts` every ship at sea, boarding and anchoring; `client/horizon.ts` her deck and crew; `client/scenes.ts` the films. Whatever can be
  stood on goes through `footing()`, on both sides. `tests/pirates-story.test.ts` plays all seven chapters on both routes. Lamps are a fixed set: never add a light in play.
- Scenery: `surfaces.ts` (scans in array textures), `land.ts` (chunks with levels of detail), `flora.ts` (instanced plants). Settings and the
  governor are in `graphics.ts`. `public/pirates/` is made by `scripts/pirate-assets.ts` and `scripts/pirate-land.ts`; run the second again
  whenever `groundHeight` changes (a test compares them). Sources and licences: `public/pirates/CREDITS.md`. No WebAssembly: the CSP forbids it.
- The socket has two front doors, `app/api/pirates/ws/route.ts` on Vercel and `scripts/server.ts` everywhere else. Change both.
- `/pirates?test` gives `window.pirates`. Checks: `tests/pirates-*.test.ts` (one plays the whole story), `e2e/pirates.mjs` (two real
  browsers) and `e2e/relay.mjs` (two servers, one of which dies).

## Full screen

`components/Fullscreen.tsx` uses the browser's full screen, and pins the element over the window where there is none (iPhone).

## Style

Newsreader for display, Geist for text (Somya's brand faces). Ivory, navy, royal blue and gold; Somya's red appears only in its logo,
errors, lives and wax. Use the tokens in `src/styles/global.css`.
