/**
 * Plays every game in a real browser against a running site.
 *   DATABASE_URL=... BASE_URL=http://localhost:3000 ADMIN_PASSWORD=... npm run test:e2e
 * Use a throwaway database: the script reads the answers from it, and creates players.
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import pg from "pg";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { AxeBuilder } = require("@axe-core/playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = new URL("./output/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
/** E2E_3D=1 plays with the 3D scenes switched on, drawn in software, and checks that each one opens. */
const THREE_D = process.env.E2E_3D === "1";
const browser = await chromium.launch(THREE_D ? { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] } : {});
/** The voyage needs WebGL, which this browser draws in software. */
const seaBrowser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const failures = [];
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 664 };

function check(ok, what) {
  if (!ok) {
    failures.push(what);
    console.log("  FAIL", what);
  }
}
async function context(viewport, extra = {}, from = browser) {
  const c = await from.newContext({ viewport, hasTouch: viewport.width < 600, permissions: ["clipboard-read", "clipboard-write"], ...extra });
  c.setDefaultTimeout(THREE_D ? 45_000 : 12_000);
  if (THREE_D) await c.addInitScript(() => location.protocol.startsWith("http") && localStorage.setItem("lq-3d", "on"));
  c.expected = [];
  c.on("page", (p) => {
    p.on("pageerror", (e) => check(false, `page error on ${p.url()}: ${e.message}`));
    p.on("console", (m) => m.type() === "error" && !c.expected.some((s) => m.text().includes(s)) && check(false, `console error on ${p.url()}: ${m.text()}`));
  });
  return c;
}
const answers = async (page) => {
  const token = (await page.context().cookies()).find((c) => c.name === "lq_player").value;
  const { createHash } = await import("node:crypto");
  const { rows } = await db.query(
    "select s.data from sessions s join player_tokens t on t.player_id = s.player_id where t.token_hash = $1 order by s.started_at desc limit 1",
    [createHash("sha256").update(token).digest("hex")],
  );
  return rows[0].data;
};
const shot = async (page, name, fullPage = true) => {
  const picture = page.screenshot({ path: `${OUT}${THREE_D ? "3d-" : ""}${name}.png`, fullPage, ...(THREE_D ? { timeout: 8_000 } : {}) });
  // Pictures are for people to look at. Software rendering can be too busy animating to hand one over.
  await (THREE_D ? picture.catch(() => console.log(`  no picture of ${name}`)) : picture);
};
async function audit(page, name) {
  await page.waitForTimeout(THREE_D ? 2500 : 700);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check(over <= 0, `${name}: ${over}px of horizontal overflow`);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  for (const v of violations) check(false, `${name}: axe ${v.id} on ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`);
}
const open = async (c, path) => {
  const page = await c.newPage();
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  return page;
};
const begin = async (page) => {
  await page.getByRole("button", { name: /^Start/ }).click();
  await page.waitForSelector(".intro", { state: "detached" });
  if (THREE_D) await page.waitForSelector(".scene--live");
};

const scenarios = {
  async "LingoWord: validation, win, share, name, leaderboard"() {
    const c = await context(DESKTOP);
    c.expected.push("422");
    const page = await open(c, "/play/lingoword");
    await begin(page);
    const { word } = await answers(page);
    await page.keyboard.type("z".repeat(word.length));
    await page.keyboard.press("Enter");
    await page.getByText("That word is not in our list.").waitFor();
    for (let i = 0; i < word.length; i++) await page.keyboard.press("Backspace");
    const wrong = { 4: "tale", 5: "stare", 6: "stream", 7: "stained" }[word.length];
    await page.keyboard.type(wrong);
    await page.keyboard.press("Enter");
    await page.waitForSelector(".tile--flip");
    await page.waitForTimeout(1500);
    await audit(page, "lingoword playing");
    await shot(page, "word-playing-desktop", false);
    await page.reload({ waitUntil: "networkidle" });
    check((await page.locator(".tile--correct, .tile--present, .tile--absent").count()) === word.length, "a reload keeps the guess");
    await page.keyboard.type(word);
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "Solved" }).waitFor();
    await page.waitForTimeout(1300);
    await audit(page, "lingoword result");
    await shot(page, "word-result-desktop");
    await page.getByRole("button", { name: "Share result" }).click();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    check(/LingoQuest LingoWord #\d+: 2\/6/.test(text) && text.includes("🟦") && !text.toLowerCase().includes(word), `share text: ${text}`);
    const name = `Tester ${Date.now() % 100000}`;
    await page.getByLabel("Choose a public name").fill(name);
    await page.getByRole("button", { name: "Join the leaderboard" }).click();
    await page.waitForSelector(".result .join", { state: "detached" });
    await page.goto(`${BASE}/leaderboard`, { waitUntil: "networkidle" });
    await page.getByRole("rowheader", { name }).waitFor();
    await audit(page, "leaderboard");
    await page.goto(BASE, { waitUntil: "networkidle" });
    check(await page.getByText("Solved", { exact: true }).first().isVisible(), "home shows the solved game");
    await shot(page, "home-returning");
    await page.goto(`${BASE}/profile`, { waitUntil: "networkidle" });
    await audit(page, "profile");
    await shot(page, "profile-desktop");
    await page.getByRole("button", { name: "Create sync key" }).click();
    const key = await page.locator(".sync-key output").innerText();
    const other = await context(PHONE);
    other.expected.push("404");
    const phone = await open(other, "/profile");
    await phone.getByLabel("Have a sync key?").fill("LQ-0000-0000-0000-0000");
    await phone.getByRole("button", { name: "Open profile" }).click();
    await phone.getByText("We could not find a profile").waitFor();
    await phone.getByLabel("Have a sync key?").fill(key);
    await phone.getByRole("button", { name: "Open profile" }).click();
    await phone.getByRole("heading", { name }).waitFor();
    await audit(phone, "profile phone");
    await shot(phone, "profile-phone");
    phone.on("dialog", (d) => d.accept());
    await phone.getByRole("button", { name: "Delete profile" }).click();
    await phone.getByText("Nothing here yet").waitFor();
  },

  async "LingoWord: a loss on a phone with the on-screen keyboard"() {
    const c = await context(PHONE);
    const page = await open(c, "/play/lingoword");
    await begin(page);
    const { word } = await answers(page);
    const pool = { 4: ["tale", "drum", "pick", "wolf", "gave", "shoe", "bird"], 5: ["stare", "cloud", "piggy", "world", "bench", "jumpy", "field"], 6: ["stream", "cloudy", "wished", "burden", "parked", "little", "govern"], 7: ["stained", "cloudly", "working", "bishops", "brother", "jumpers", "flights", "morning"] }[word.length].filter((w) => w !== word && w !== "cloudly");
    const box = await page.locator(".keyboard").boundingBox();
    check(box.y + box.height <= 664 + (await page.evaluate(() => scrollY)) + 60, `keyboard bottom at ${Math.round(box.y + box.height)} of 664`);
    for (const [i, guess] of pool.slice(0, 6).entries()) {
      if (THREE_D) await page.keyboard.type(guess); // software rendering makes 36 taps take minutes
      else for (const l of guess) await page.locator(".key", { hasText: new RegExp(`^${l}$`, "i") }).tap();
      const done = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/api/play/"));
      await page.getByRole("button", { name: "Enter" }).tap();
      check((await done).ok(), `${guess} was accepted`);
      if (i === 2) {
        await page.waitForTimeout(1300);
        await shot(page, "word-playing-phone", false);
        await audit(page, "lingoword phone");
      }
    }
    await page.getByRole("heading", { name: "Not this time" }).waitFor();
    await page.waitForTimeout(1200);
    await audit(page, "lingoword loss phone");
    await shot(page, "word-loss-phone");
  },

  async "Language Explorer: hint, miss, win, on desktop"() {
    const c = await context(DESKTOP);
    const page = await open(c, "/play/language-explorer");
    await begin(page);
    const data = await answers(page);
    await page.getByRole("button", { name: /^Region/ }).click();
    const input = page.getByRole("combobox");
    for (const guess of ["Maori", "French", "Thai"].filter((g) => g.toLowerCase() !== data.language)) {
      await input.fill(guess);
      await page.keyboard.press("Enter");
      await page.locator(".guess", { hasText: guess === "Maori" ? "Māori" : guess }).waitFor();
    }
    await page.waitForTimeout(900);
    await audit(page, "explorer playing");
    await shot(page, "explorer-playing-desktop");
    await input.click();
    await shot(page, "explorer-list", false);
    const { rows } = { rows: [data.language] };
    const name = await page.evaluate(async (id) => id, rows[0]);
    await input.fill(name === "mandarin" ? "mandarin" : name === "gaelic" ? "scottish" : name === "maori" ? "maori" : name);
    await page.getByRole("option").first().click();
    await page.getByRole("heading", { name: "Solved" }).waitFor();
    await page.waitForTimeout(1500);
    await audit(page, "explorer result");
    await shot(page, "explorer-result-desktop");
  },

  async "Language Explorer: a loss on a phone"() {
    const c = await context(PHONE);
    const page = await open(c, "/play/language-explorer");
    await begin(page);
    const data = await answers(page);
    for (const guess of ["Swedish", "Zulu", "Korean", "Tamil", "Quechua", "Irish", "Khmer"].filter((g) => g.toLowerCase() !== data.language).slice(0, 6)) {
      await page.getByRole("combobox").fill(guess);
      await page.getByRole("option").first().tap();
      await page.locator(".guess", { hasText: guess }).waitFor();
    }
    await page.getByRole("heading", { name: "Not this time" }).waitFor();
    await page.waitForTimeout(1300);
    await audit(page, "explorer phone");
    await shot(page, "explorer-loss-phone");
  },

  async "Lost in Translation: miss, clue, win"() {
    for (const [name, size] of [["desktop", DESKTOP], ["phone", PHONE]]) {
      const page = await open(await context(size), "/play/lost-in-translation");
      await begin(page);
      const data = await answers(page);
      await page.getByRole("button", { name: data.distractors[0] }).click();
      await page.locator(".option--wrong").waitFor();
      await page.getByRole("button", { name: /Show a clue/ }).click();
      await page.locator(".clue").nth(1).waitFor();
      await audit(page, `lost meaning ${name}`);
      await page.getByRole("button", { name: data.meaning }).click();
      await page.locator(".options--grid .option").first().waitFor();
      await page.waitForTimeout(500);
      await audit(page, `lost language ${name}`);
      await shot(page, `lost-playing-${name}`);
      const { default: languages } = await import("../content/languages.json", { with: { type: "json" } });
      await page.getByRole("button", { name: languages.find((l) => l.id === data.language).name, exact: true }).click();
      await page.getByRole("heading", { name: "Solved" }).waitFor();
      await page.waitForTimeout(1200);
      await audit(page, `lost result ${name}`);
      await shot(page, `lost-result-${name}`);
    }
  },

  async "Phrase Detective: timer, timeout, fifty-fifty, win"() {
    const c = await context(DESKTOP);
    const page = await open(c, "/play/phrase-detective");
    await begin(page);
    const { questions } = await answers(page);
    await audit(page, "detective ready");
    await page.getByRole("button", { name: "Play with the timer" }).click();
    for (const [i, q] of questions.entries()) {
      await page.getByRole("heading", { name: q.prompt }).waitFor();
      if (i === 0) {
        await audit(page, "detective question");
        await shot(page, "detective-question", false);
        // Let the clock run out for real.
        await page.getByText("Time ran out.").waitFor({ timeout: 35_000 });
      } else {
        if (i === 1) {
          await page.getByRole("button", { name: /Remove two options/ }).click();
          await page.waitForFunction(() => document.querySelectorAll(".option--gone").length === 2);
        }
        await page.locator(".option", { hasText: q.answer }).first().click();
      }
      if (i < 4) {
        await page.getByRole("button", { name: "Next question" }).waitFor();
        if (i === 1) {
          await audit(page, "detective feedback");
          await shot(page, "detective-feedback", false);
        }
        await page.waitForFunction(() => document.activeElement?.tagName === "BUTTON" && document.activeElement.textContent.includes("Next question"));
        await page.keyboard.press("Enter"); // the button takes focus
      }
    }
    await page.getByRole("heading", { name: "Case closed, 4 of 5" }).waitFor();
    await page.waitForTimeout(1200);
    await audit(page, "detective result");
    await shot(page, "detective-result");
  },

  async "Phrase Detective: untimed on a phone"() {
    const page = await open(await context(PHONE), "/play/phrase-detective");
    await begin(page);
    const { questions } = await answers(page);
    await page.getByRole("button", { name: "Play without it" }).tap();
    for (const [i, q] of questions.entries()) {
      await page.getByRole("heading", { name: q.prompt }).waitFor();
      if (!i) await shot(page, "detective-phone", false);
      await page.locator(".option", { hasText: q.distractors[0] }).first().tap();
      if (i < 4) await page.getByRole("button", { name: "Next question" }).tap();
    }
    await page.getByRole("heading", { name: "Case still open, 0 of 5" }).waitFor();
    await audit(page, "detective loss phone");
  },

  async "Archive, practice, errors and two tabs"() {
    const c = await context(DESKTOP);
    c.expected.push("404", "409", "Failed to load resource");
    const page = await open(c, "/archive");
    await audit(page, "archive");
    // The archive opens on the current month, which holds only today on the first of it.
    if ((await page.locator(".days > li").count()) < 2) {
      await page.getByRole("button", { name: /earlier|previous/i }).click();
      await page.locator(".days > li").nth(1).waitFor();
    }
    await page.locator(".days > li").nth(1).getByRole("link", { name: /Lost in Translation/ }).click();
    await begin(page);
    const old = await answers(page);
    await page.getByRole("button", { name: old.meaning }).click();
    await page.locator(".options--grid .option").first().waitFor();

    await page.goto(`${BASE}/practice`, { waitUntil: "networkidle" });
    await page.locator(".practice > li").first().getByRole("link", { name: "Hard" }).click();
    await page.waitForURL(/level=hard/);
    check(await page.getByLabel("Hard").isChecked(), "practice opens at the chosen level");
    await begin(page);
    const first = (await answers(page)).word;
    await page.getByRole("button", { name: "Skip this puzzle" }).click();
    await page.waitForTimeout(800);
    const second = (await answers(page)).word;
    check(first !== second, "skipping deals a new puzzle");
    await page.keyboard.type(second);
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Next practice puzzle" }).click();
    await page.waitForSelector(".keyboard");

    const tab = await open(c, "/play/lingoword/practice");
    await tab.waitForSelector(".keyboard");
    await tab.getByRole("button", { name: /^A letter/ }).click();
    await tab.locator(".hints__shown", { hasText: "Letter" }).waitFor();
    await page.getByRole("button", { name: /^A letter/ }).click();
    await page.locator(".hints__shown", { hasText: "Letter" }).waitFor(); // takes over the newer state

    await c.setOffline(true);
    await page.keyboard.type((await answers(page)).word);
    await page.keyboard.press("Enter");
    await page.getByText("We could not reach the game").waitFor();
    await c.setOffline(false);
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "Solved" }).waitFor();

    for (const path of ["/play/chess", "/play/lingoword/2099-01-01", "/play/lingoword/yesterday", "/nowhere"]) {
      const response = await page.goto(BASE + path);
      check(response.status() === 404, `${path} answers 404, got ${response.status()}`);
      await page.getByRole("heading", { name: "This page got lost in translation" }).waitFor();
    }
    await audit(page, "404");
  },

  async "Menu: sound, full screen, rules and the way out of a puzzle"() {
    for (const size of [DESKTOP, PHONE]) {
      const c = await context(size);
      const page = await open(c, "/play/lingoword/practice");
      await page.getByRole("button", { name: "Menu and settings" }).click();
      await audit(page, `game menu at ${size.width}`);
      await shot(page, `game-menu-${size.width}`, false);
      await page.getByRole("switch", { name: "Sound" }).uncheck();
      check((await page.evaluate(() => localStorage.getItem("lq-sound"))) === "off", "sound goes off from the menu");
      await page.getByRole("dialog").getByRole("button", { name: "Rules" }).click();
      await page.getByRole("button", { name: "Back to the puzzle" }).click();
      await page.getByRole("button", { name: "Menu and settings" }).click();
      await page.getByRole("link", { name: "Save and exit" }).click();
      await page.getByRole("heading", { name: "The games" }).waitFor();
      await page.close();
    }
  },

  async "Full screen: real, and pinned where the browser has none"() {
    const page = await open(await context(DESKTOP), "/play/phrase-detective");
    await page.getByRole("button", { name: "Full screen" }).click();
    await page.getByRole("button", { name: "Leave full screen" }).waitFor();
    check(await page.evaluate(() => document.fullscreenElement?.classList.contains("game")), "the game fills the screen");
    await page.getByRole("button", { name: "Leave full screen" }).click();
    await page.getByRole("button", { name: "Full screen" }).waitFor();
    const phone = await open(await context(PHONE), "/play/lingoword");
    await phone.evaluate(() => Object.defineProperty(document, "fullscreenEnabled", { value: false }));
    await phone.getByRole("button", { name: "Full screen" }).tap();
    const box = await phone.locator(".game").boundingBox();
    check(box.y === 0 && box.height === PHONE.height, "the pinned game covers the window");
    await audit(phone, "pinned game");
    await phone.getByRole("button", { name: "Leave full screen" }).tap();
    check(!(await phone.evaluate(() => document.documentElement.classList.contains("has-pinned"))), "leaving unlocks the page");
  },

  async "The Lost Lexicon: sail, fight, solve, open the chest, resume"() {
    const c = await context({ width: 960, height: 600 }, {}, seaBrowser);
    c.setDefaultTimeout(60_000);
    await c.addInitScript(() => location.protocol.startsWith("http") && localStorage.setItem("lq-voyage-quality", "low"));
    const page = await open(c, "/voyage?test");
    await page.getByRole("button", { name: "Set sail" }).waitFor();
    await audit(page, "voyage title");
    await page.getByRole("button", { name: "Set sail" }).click();
    await page.getByText("Every language keeps a word").waitFor();
    // Runs the world by hand: software rendering is far too slow to sail in real time.
    const run = (seconds, until) =>
      page.evaluate(([s, u]) => { const v = window.voyage; for (let i = 0; i < s * 30; i++) { v.step(1 / 30); if (u && v.hud.phase === u && !v.hud.cinematic) break; } return v.hud.phase; }, [seconds, until]);
    await page.getByRole("button", { name: "Skip" }).click();
    await run(0.2);
    await page.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Got it" }).click();
    const before = await page.evaluate(() => window.voyage.debug());
    await page.keyboard.down("w");
    await run(4);
    await page.keyboard.up("w");
    const after = await page.evaluate(() => window.voyage.debug());
    check(Math.hypot(after.x - before.x, after.z - before.z) > 12, "the ship sails");
    await audit(page, "voyage sailing");

    await page.evaluate(() => { const v = window.voyage; v.foeDone = -1; v.ambush(); v.skip(); v.enemy.place(v.ship.position.x + Math.cos(v.ship.heading) * 45, v.ship.position.z - Math.sin(v.ship.heading) * 45, v.ship.heading); });
    await page.getByRole("button", { name: /Fire port/ }).waitFor();
    await audit(page, "voyage battle");
    await page.keyboard.press("q");
    await run(2.5);
    check((await page.evaluate(() => window.voyage.enemy.hull)) < 70, "a broadside at close range does damage");
    await page.evaluate(() => { const v = window.voyage; v.enemy.hull = 0; v.checkHulls(); });
    await run(8, "sail");

    // The duel: miss the first swing, then parry and strike until he yields.
    await page.evaluate(() => { const v = window.voyage; v.board(); v.skip(); });
    await page.getByRole("button", { name: /Parry/ }).waitFor();
    await audit(page, "voyage duel");
    const duel = await page.evaluate(() => {
      const v = window.voyage; let lostLife = false;
      for (let i = 0; i < 3600 && v.hud.phase === "duel" && !(v.duel.foe <= 0); i++) {
        v.step(1 / 60);
        if (!lostLife) { lostLife = v.duel.you < 4; continue; }
        if (v.duel.state === "wind" && v.duel.left < 0.3) v.act("parry");
        if (v.duel.state === "open") v.act("strike");
      }
      return { lostLife, foe: v.duel.foe, you: v.duel.you };
    });
    check(duel.lostLife && duel.foe === 0 && duel.you === 3, `duel ends as it should: ${JSON.stringify(duel)}`);
    await run(6, "sail");

    await page.evaluate(() => window.voyage.hasten());
    check((await run(12, "puzzle")) === "puzzle", "arriving opens the word");
    await page.locator(".v-word .keyboard").waitFor();
    await audit(page, "voyage word");
    for (const size of [{ width: 390, height: 868 }, { width: 390, height: 664 }]) {
      await page.setViewportSize(size);
      await page.waitForTimeout(400);
      const fit = await page.locator(".v-word").evaluate((e) => ({ extra: e.scrollHeight - e.clientHeight, top: e.getBoundingClientRect().top }));
      check(fit.extra <= 0, `the word fits a ${size.width}x${size.height} phone without scrolling: ${JSON.stringify(fit)}`);
      if (size.height > 800) check(fit.top > 140, `the island stays in view above the word: ${JSON.stringify(fit)}`);
    }
    await page.setViewportSize({ width: 960, height: 600 });
    await page.keyboard.type((await answers(page)).word);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.voyage.hud.phase === "reward");
    await run(12);
    await page.getByRole("heading", { name: "The First Page" }).waitFor();
    await page.getByText("Landfall").first().waitFor();
    await audit(page, "voyage treasure");
    await shot(page, "voyage-treasure", false);
    await page.getByRole("button", { name: "Sail on to Whispering Falls" }).click();
    await run(8, "sail");
    check((await page.evaluate(() => window.voyage.debug().island)) === 1, "the next island is the goal");
    await page.goto(`${BASE}/voyage?test`);
    await page.getByRole("button", { name: "Sail on to Whispering Falls" }).waitFor();
  },

  async "Admin: sign in, edit, validate, schedule"() {
    if (!process.env.ADMIN_PASSWORD) return console.log("  skipped: set ADMIN_PASSWORD");
    const c = await context(DESKTOP);
    c.expected.push("401", "400");
    const page = await open(c, "/admin");
    await page.getByLabel("Admin password").fill("wrong password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByText("That password is not right.").waitFor();
    await page.getByLabel("Admin password").fill(process.env.ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.locator(".admin-table tbody tr").first().waitFor();
    await audit(page, "admin list");
    await shot(page, "admin", false);
    await page.getByRole("button", { name: "New puzzle" }).click();
    const slug = `word-e2e-${Date.now()}`;
    await page.getByLabel("Internal name").fill(slug);
    await page.getByLabel("Answer").fill("ab1");
    await page.getByLabel("Language", { exact: true }).selectOption("spanish");
    for (const l of ["Word in its original script", "Pronunciation", "Clue", "Meaning", "Origin", "Cultural note"]) await page.getByLabel(l, { exact: true }).fill("Test entry");
    await page.getByRole("button", { name: "Save puzzle" }).click();
    await page.getByText("4 to 7 lowercase letters, a to z").waitFor();
    await audit(page, "admin editor");
    await shot(page, "admin-editor", false);
    await page.getByLabel("Answer").fill("fiesta");
    await page.getByLabel("Status", { exact: true }).last().selectOption("published");
    await page.getByRole("button", { name: "Save puzzle" }).click();
    await page.getByRole("status").filter({ hasText: "Saved." }).waitFor();
    await page.waitForSelector("dialog.sheet", { state: "detached" });
    await page.getByLabel("Schedule", { exact: true }).check({ force: true });
    const cell = page.locator(".admin-table tbody tr").nth(20).locator("select").first();
    await cell.waitFor();
    await page.waitForFunction(() => document.querySelectorAll(".admin-table select")[0]?.options.length > 5);
    await cell.selectOption({ label: `${slug} (medium)` });
    await page.getByText(/^Set for/).waitFor();
    await cell.selectOption("");
    await page.getByText("is back to automatic").waitFor();
    await audit(page, "admin schedule");
    await page.getByLabel("Puzzles", { exact: true }).check({ force: true });
    await page.getByLabel("Search").fill(slug);
    await page.getByRole("button", { name: "fiesta" }).click();
    page.on("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Delete" }).click();
    await page.getByText("0 puzzles").or(page.getByText("Saved.")).first().waitFor();
  },

  async "Every page: no errors, no overflow, no accessibility violations"() {
    for (const size of [DESKTOP, PHONE, { width: 320, height: 568 }]) {
      const c = await context(size, { reducedMotion: "reduce" });
      for (const path of ["/", "/practice", "/archive", "/leaderboard", "/profile", "/how-to-play", "/play/lingoword", "/play/phrase-detective/practice"]) {
        const page = await open(c, path);
        await audit(page, `${path} at ${size.width}`);
        if (size === PHONE && path === "/") {
          await page.getByRole("button", { name: "Open menu" }).tap();
          await audit(page, "menu");
          await shot(page, "menu-phone", false);
          await page.getByRole("dialog").getByRole("link", { name: "Archive" }).tap();
          await page.waitForURL(/archive/);
        }
        await page.close();
      }
    }
  },
};

const only = process.argv[2];
const queue = Object.entries(scenarios).filter(([name]) => !only || name.toLowerCase().includes(only.toLowerCase()));
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, run] = next;
      const before = failures.length;
      try {
        await run();
      } catch (e) {
        check(false, `${name}: ${e.message.split("\n").slice(0, 4).join(" ")}`);
      }
      console.log(failures.length === before ? "PASS" : "----", name);
    }
  }),
);
await browser.close();
await seaBrowser.close();
await db.end();
console.log(failures.length ? `\n${failures.length} failures` : "\nAll browser checks passed");
process.exit(failures.length ? 1 : 0);
