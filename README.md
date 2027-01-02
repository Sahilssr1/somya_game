# LingoQuest by Somya Translators

Four daily language puzzles, playable in real-time 3D or flat.

| Game | What you do |
| --- | --- |
| LingoWord | Find a borrowed word in six guesses |
| Language Explorer | Name the language of a phrase, guided by distance, direction and family |
| Lost in Translation | Work out what a literally translated idiom means, then where it is from |
| Phrase Detective | Answer five translation questions, with an optional timer |

**Pirates of the Lost Words** (`/pirates`) is a 3D adventure for one to six players: walk, fight and sail through five islands,
and open every lock with a word in Spanish, French, German, Italian, Portuguese or Hindi.

**The Lost Lexicon** (`/voyage`) is a cinematic pirate adventure: sail between five islands, fight broadside battles and a sword
duel, and solve a LingoWord mystery on each island to open its chest. Every game also plays in full screen.

Around them: a daily set at midnight India time, unlimited practice at three levels, an archive, XP and levels, streaks,
15 achievements, daily and weekly leaderboards, spoiler-free sharing, guest profiles with a sync key, and a content admin.

## Run it

```bash
npm install
npm run dev
```

No database is needed locally: without `DATABASE_URL` the app keeps an embedded Postgres in `.data/`.
To use the admin, set `ADMIN_PASSWORD` (12 characters or more) in `.env.local` and open `/admin`.

## Deploy to Vercel

1. Import this repository in Vercel. The framework (Next.js) and build command (`vercel-build`) are detected.
2. Open **Storage**, add **Neon** (or any Postgres), and connect it to the project. This sets `DATABASE_URL`.
3. Add the environment variables `ADMIN_PASSWORD` and `SESSION_SECRET` (`openssl rand -base64 32`).
4. Set `NEXT_PUBLIC_SITE_URL` to the final domain, and `NEXT_PUBLIC_SOMYA_URL` once Somya's site has its own domain.
5. Deploy. Each build applies pending migrations and loads new puzzles. Puzzles edited in the admin are never overwritten.
6. Open `/api/health`. It should answer `{"ok":true,"puzzles":289}`.

Multiplayer needs WebSockets. On Vercel they are part of Fluid compute, which new projects have switched on. If the database
offers a direct connection, set it as `DATABASE_URL_UNPOOLED` (Neon does so by itself): crews whose players land on different
instances talk through it with `LISTEN` and `NOTIFY`, which connection poolers do not pass on.

Any other Node 22 host works too: `npm run db:setup && npm run build && npm start`. `npm start` runs `scripts/server.ts`, which
serves the site and the game's socket from one process. `next start` alone would leave out multiplayer.

Before launch, decide on `EPOCH` in `src/lib/calendar.ts`. It is the date of puzzle no. 1, and changing it later renumbers everything.

## Content

Puzzles live in `content/*.json` and are checked by `npm run content:check`. After launch, use `/admin`: create, edit, import
and export puzzles, mark them as checked by a linguist, fix a puzzle to a date, and see how many fresh days each game has left.

## The Lost Lexicon

Controls: `W` `S` sail, `A` `D` steer, drag to look, `Q` `E` fire port and starboard, `Q` parry and `Space` strike in the duel,
`F` full screen, `Space` skip a scene. Phones get on-screen controls.

Graphics are Automatic, Light, Standard or Cinematic. Automatic picks a level for the device, then lowers the resolution if frames
run slow. Everything in the world is generated in code, so there are no models or textures to license or download.

## Pirates of the Lost Words

| | Keyboard and mouse | Touch |
| --- | --- | --- |
| Move, look, run | `W` `A` `S` `D`, mouse or arrow keys, `Shift` | Left thumb, drag, stick to its edge |
| Quick and heavy strike, block or parry, dodge, jump | click or `F`, `R` or `Shift` and click, right click or `V`, `Q`, `Space` | Buttons |
| Keep an enemy in view | `T` or middle click | Target button |
| Climb a watchtower | Walk into the ladder | Push towards it |
| Speak, open, board, land | `E` | Tap the label |
| Sail and fire | `W` `S` `A` `D`, `Q` and `R` | Left thumb, tap a cannon |
| Tonic, chart, quests, satchel, words, crew chat, menu | `1` `2`, `M`, `J`, `I`, `K`, `Enter`, `Esc` | Buttons |

What to know before changing or promoting it:

- Vercel ends a function after its time limit (five minutes on the Hobby plan), which drops the socket. The game reconnects by
  itself in about a second and keeps the player's place.
- If a server dies, another takes its rooms over within about 12 seconds. Enemies start afresh; players lose at most a few steps.
- Movement is worked out in the browser and checked on the server for speed, depth and height, not for walls. Fights, puzzles,
  loot, trade and quests happen only on the server.
- The story is The Curse of the Forgotten Ship: seven chapters, four decisions and two endings around The Black Horizon, woven through the five islands.
  Other ships are crippled with guns, then boarded. There are 170 words in each language; what hidden places do not hold comes from locks, crates and strongboxes.
- The word list ships with the page, because the book of words shows it. Somebody determined could look answers up.
- Ground, bark, wood, cloth and metal are CC0 photo scans, trees are MIT, motions are CC0; `public/pirates/CREDITS.md` lists them all.
  Figures, ships, sounds and music are generated in code. There are no recordings or voices.
- Each island hides six words: two carved stones, a scroll, an echo that waits until its guards are beaten, a chorus stone for two players
  and a rare word up the watchtower, which uncovers a secret cache. The server decides what is taken, and nothing pays twice.
- "Automatic" picture quality starts from a guess and then follows the measured frame rate.
- Translations were written for this game and should be read by a linguist, as with the daily puzzles.

## Test

```bash
npm test
```

runs the game rules, scheduling, streaks, leaderboards, security rules and admin against an embedded Postgres. The browser suite
plays every mode on desktop and phone sizes, with accessibility checks. Point it at a throwaway database:

```bash
DATABASE_URL=postgres://localhost/lingoquest_test BASE_URL=http://localhost:3000 ADMIN_PASSWORD=your-local-password npm run test:e2e
```

`npm run test:e2e:pirates` does the same for Pirates of the Lost Words with two players at once, and `node e2e/relay.mjs` checks
two servers against each other.

Add `E2E_3D=1` to play with the 3D scenes on. The script needs Playwright to be installed.
