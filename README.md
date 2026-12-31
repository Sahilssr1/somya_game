# LingoQuest by Somya Translators

Four daily language puzzles, playable in real-time 3D or flat.

| Game | What you do |
| --- | --- |
| LingoWord | Find a borrowed word in six guesses |
| Language Explorer | Name the language of a phrase, guided by distance, direction and family |
| Lost in Translation | Work out what a literally translated idiom means, then where it is from |
| Phrase Detective | Answer five translation questions, with an optional timer |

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

Any other Node 22 host works too: `npm run db:setup && npm run build && npm start`.

Before launch, decide on `EPOCH` in `src/lib/calendar.ts`. It is the date of puzzle no. 1, and changing it later renumbers everything.

## Content

Puzzles live in `content/*.json` and are checked by `npm run content:check`. After launch, use `/admin`: create, edit, import
and export puzzles, mark them as checked by a linguist, fix a puzzle to a date, and see how many fresh days each game has left.

## The Lost Lexicon

Controls: `W` `S` sail, `A` `D` steer, drag to look, `Q` `E` fire port and starboard, `Q` parry and `Space` strike in the duel,
`F` full screen, `Space` skip a scene. Phones get on-screen controls.

Graphics are Automatic, Light, Standard or Cinematic. Automatic picks a level for the device, then lowers the resolution if frames
run slow. Everything in the world is generated in code, so there are no models or textures to license or download.

## Test

```bash
npm test
```

runs the game rules, scheduling, streaks, leaderboards, security rules and admin against an embedded Postgres. The browser suite
plays every mode on desktop and phone sizes, with accessibility checks. Point it at a throwaway database:

```bash
DATABASE_URL=postgres://localhost/lingoquest_test BASE_URL=http://localhost:3000 ADMIN_PASSWORD=your-local-password npm run test:e2e
```

Add `E2E_3D=1` to play with the 3D scenes on. The script needs Playwright to be installed.
