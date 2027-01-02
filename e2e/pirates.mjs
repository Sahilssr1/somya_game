/**
 * Two real browsers, one crew. Run against a server started with `npm run start` (or the live site for the parts that need no database).
 *   DATABASE_URL=... BASE_URL=http://localhost:3000 node e2e/pirates.mjs [scenario]
 * SECOND_URL can name another server on the same database; the second player then joins through it, which
 * exercises the relay between instances.
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { AxeBuilder } = require("@axe-core/playwright");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SECOND = process.env.SECOND_URL ?? BASE;
const OUT = new URL("./output/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const failures = [];
const check = (ok, what) => {
  console.log(ok ? "  ok  " : "  FAIL", what);
  if (!ok) failures.push(what);
};
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });

async function sailor(name, viewport = { width: 760, height: 480 }, extra = {}) {
  const c = await browser.newContext({ viewport, permissions: ["clipboard-read", "clipboard-write"], ...extra });
  c.setDefaultTimeout(40_000);
  // Software rendering is slow, so these tests use the light picture.
  await c.addInitScript(() => {
    if (!location.protocol.startsWith("http")) return;
    localStorage.setItem("lq-pirates", JSON.stringify({ still: true, preset: "low" }));
  });
  const page = await c.newPage();
  page.noise = [];
  page.on("pageerror", (e) => check(false, `${name}: page error: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/WebSocket|ERR_INTERNET|Failed to load resource/.test(m.text()) && check(false, `${name}: console error: ${m.text()}`));
  return page;
}
/** Waits for the world, then stops it from drawing every frame: this machine draws in software, a few frames a second. Everything else runs as usual. */
const playing = async (page, story = false) => {
  await page.waitForFunction(() => window.pirates?.view.value.stage === "playing" && window.pirates?.adventure?.others.length, null, { timeout: 60_000, polling: 250 });
  await page.evaluate((story) => {
    const a = window.pirates.adventure;
    a.paint = a.draw.bind(a);
    // Only the story's own test sits through the films.
    if (!story) setInterval(() => a.told_ && a.skip(true), 200);
    let n = 0;
    a.draw = (d) => n++ % 60 === 0 && a.paint(d);
  }, story);
  if (!story) await page.waitForFunction(() => !window.pirates.adventure.hud.cinematic && !window.pirates.adventure.queue_.length, null, { polling: 100 });
};
const picture = async (page, name) => {
  await page.evaluate(() => {
    const a = window.pirates?.adventure;
    if (a?.paint) a.draw = (d) => (a.paint(d), (a.painted = (a.painted ?? 0) + 1));
  });
  await page.waitForFunction(() => window.pirates?.adventure?.painted > 2, null, { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}pirates-${name}.png` });
  await page.evaluate(() => {
    const a = window.pirates?.adventure;
    let n = 0;
    if (a?.paint) [a.painted, a.draw] = [0, (d) => n++ % 60 === 0 && a.paint(d)];
  });
};
const at = (page) => page.evaluate(() => ({ x: window.pirates.adventure.at.x, z: window.pirates.adventure.at.z }));
/** A way round huts, trees and rocks, found on a grid with the game's own collision rules. */
const route = (page, to) =>
  page.evaluate((to) => {
    const a = window.pirates.adventure;
    const solids = a.views.get(a.hud.island).solids;
    const open = (x, z) => !a.inside(x, z, -99, false) && !solids.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 0.55);
    const [x0, z0] = [a.at.x, a.at.z];
    const from = new Map([["0,0", null]]);
    const queue = [[0, 0]];
    let end = [0, 0];
    let best = Infinity;
    for (let q = 0; q < queue.length && q < 40000; q++) {
      const [i, j] = queue[q];
      const d = Math.hypot(x0 + i - to.x, z0 + j - to.z);
      if (d < best) [best, end] = [d, [i, j]];
      if (d < 1) break;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${i + di},${j + dj}`;
        if (from.has(k) || !open(x0 + i + di, z0 + j + dj)) continue;
        from.set(k, [i, j]);
        queue.push([i + di, j + dj]);
      }
    }
    const path = [];
    for (let p = end; p; p = from.get(p.join(","))) path.unshift({ x: x0 + p[0], z: z0 + p[1] });
    return path;
  }, to);
/** Holds W and steers with the camera, as a player would. */
async function walk(page, to, near = 1.8, seconds = 40, straight = false) {
  const path = straight ? [to] : await route(page, to);
  await page.keyboard.down("KeyW");
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const left = await page.evaluate(([to, path]) => {
      const a = window.pirates.adventure;
      let n = 0;
      path.forEach((p, i) => Math.hypot(p.x - a.at.x, p.z - a.at.z) < Math.hypot(path[n].x - a.at.x, path[n].z - a.at.z) && (n = i));
      const next = path[Math.min(path.length - 1, n + 2)];
      a.orbit.yaw = Math.atan2(next.x - a.at.x, next.z - a.at.z) + Math.PI;
      return Math.hypot(to.x - a.at.x, to.z - a.at.z);
    }, [to, path]);
    if (left < near) break;
    await page.waitForTimeout(100);
  }
  await page.keyboard.up("KeyW");
  const p = await at(page);
  return Math.hypot(to.x - p.x, to.z - p.z);
}
const spot = (page, id) => page.evaluate(async (id) => window.pirates.where(id), id);
async function newPirate(page, base, path, name, hero) {
  await page.goto(`${base}${path}`);
  // An invitation link opens the choice of pirate by itself.
  if (!path.includes("crew=")) await page.getByRole("button", { name: /Begin the adventure/ }).click();
  await page.getByRole("radio", { name: hero }).check({ force: true });
  await page.getByLabel(/Your name on the crew list/).fill(name);
}
/** Ends the visit and deletes the pirate, so that a run leaves nothing behind. */
const finish = async (page) => {
  if (new URL(page.url()).protocol.startsWith("http")) await page.evaluate(() => fetch("/api/me", { method: "DELETE", headers: { "content-type": "application/json" } })).catch(() => {});
  await page.context().close();
};
const tag = Math.random().toString(36).slice(2, 6);

/** Wins the word on show through its buttons: the right answer, or its letters one by one. */
async function win(page, how = "click") {
  // The pieces float a little, so they are met where they are, as a hand would.
  const press = async (piece) => {
    let b = await piece.boundingBox();
    // It is pressed once it has come to rest. Before it sets out it is still as well, but a speck.
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(120);
      const c = await piece.boundingBox();
      const still = c && b && c.width > 20 && Math.hypot(c.x - b.x, c.y - b.y) < 3 && Math.abs(c.width - b.width) < 2;
      b = c;
      if (still) break;
    }
    await (how === "tap" ? page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2) : page.mouse.click(b.x + b.width / 2, b.y + b.height / 2));
  };
  await page.waitForSelector(".p-capture.is-ready", { timeout: 20_000 });
  const word = await page.evaluate(() => window.pirates.guess());
  if (await page.evaluate(() => Boolean(window.pirates.view.value.puzzle.puzzle.options))) for (let i = 0; i < 4 && !(await page.locator(".p-capture__won").count()); i++) {
      await press(page.locator(".p-piece", { hasText: word }).first());
      await page.waitForSelector(".p-capture__won", { timeout: 4000 }).catch(() => {});
    }
  else if (how === "type") await page.keyboard.type(word, { delay: 90 });
  else
    for (const c of word) {
      const letters = await page.evaluate(() => window.pirates.view.value.puzzle.puzzle.letters);
      const n = await page.evaluate(([c]) => [...document.querySelectorAll(".p-piece")].findIndex((b) => b.textContent.toLowerCase() === c.toLowerCase()), [c, letters]);
      const placed = await page.locator(".p-piece", { hasText: "Take back" }).count();
      await press(page.locator(".p-piece").nth(n));
      // The next letter is looked for only once this one has gone to its place.
      await page.waitForFunction((k) => document.querySelector(".p-capture__won") || [...document.querySelectorAll(".p-piece")].filter((b) => b.textContent.startsWith("Take back")).length > k, placed, { polling: 50, timeout: 5000 });
      await page.waitForTimeout(120);
    }
  await page.waitForSelector(".p-capture__won", { timeout: 15_000 });
}
const keep = async (page) => {
  await page.locator(".p-capture__won .p-btn").click();
  await page.waitForSelector(".p-capture", { state: "detached" });
};
/** Turns the pages of whatever film is running, with the space bar. */
async function turnPages(a) {
  // Space turns the page, as a player would.
  for (let i = 0; i < 40; i++) {
    await a.waitForTimeout(160);
    const s = await a.evaluate(() => ({ film: window.pirates.adventure.hud.cinematic, queue: window.pirates.adventure.queue_.length }));
    if (!s.film && !s.queue) return;
    await a.keyboard.press("Space");
  }
}
const scenarios = {
  async crew() {
    const a = await sailor("Ann");
    await newPirate(a, BASE, "/pirates?test", `Ann ${tag}`, "Isolde Marr");
    await a.getByRole("button", { name: "Set sail" }).click();
    await playing(a);
    check(true, "a new pirate reaches the world");
    // Talk to Mara with real keys.
    check((await walk(a, await spot(a, "mara"), 2.2)) < 2.6, "W and the camera walk to Mara");
    await a.waitForSelector(".p-prompt");
    await a.keyboard.press("KeyE");
    await a.getByRole("heading", { name: "Mara Quill" }).waitFor();
    for (const n of [0, 1]) await a.getByRole("button", { name: "Go on" }).click(), n;
    await a.getByRole("button", { name: /see to it/ }).click();
    await a.waitForFunction(() => window.pirates.view.value.save.quests.m0.step === 1);
    check(true, "talking to Mara moves the main quest on");
    // Leave, then come back as a crew.
    await a.keyboard.press("KeyP");
    await a.getByRole("button", { name: "Save and exit the game" }).click();
    await a.getByRole("button", { name: /^Continue/ }).waitFor();
    await a.getByRole("button", { name: /Sail with a crew/ }).click();
    await a.getByLabel("Crew name").fill(`Crew ${tag}`);
    await a.getByRole("button", { name: "Launch the crew" }).click();
    await playing(a);
    check((await a.evaluate(() => window.pirates.view.value.save.quests.m0.step)) === 1, "progress survives leaving and coming back");
    const code = await a.evaluate(() => window.pirates.view.value.room.code);

    const b = await sailor("Ben");
    await newPirate(b, SECOND, `/pirates?test&crew=${code}`, `Ben ${tag}`, "Kofi Asante");
    await b.getByRole("button", { name: "Find a crew" }).click();
    await b.getByText(`Crew ${tag}`).waitFor();
    check(true, "a public crew is listed for others");
    check((await b.getByLabel("Crew code").inputValue()) === code, "an invitation link fills in the code");
    await b.getByLabel("Crew code").fill("ZZZZZ");
    await b.getByRole("button", { name: "Join", exact: true }).click();
    await b.getByText(/No crew sails under that code/).waitFor();
    check(true, "a wrong code is refused with a reason");
    await b.getByLabel("Crew code").fill(code);
    await b.getByRole("button", { name: "Join", exact: true }).click();
    await playing(b);
    await a.waitForFunction(() => window.pirates?.adventure?.others.length === 2);
    await b.waitForFunction(() => window.pirates?.adventure?.others.length === 2 && window.pirates.adventure.people.all.size > 0);
    check(true, `both players are in one world${SECOND !== BASE ? ", through two servers" : ""}`);

    // Movement seen by the other.
    const seen = () => b.evaluate((n) => { const o = window.pirates.adventure.others.find((p) => p.name.startsWith(n)); return { x: o.x, z: o.z, look: o.look }; }, "Ann");
    const before = await seen();
    check(before.look === 1, "the chosen pirate is what others see");
    const goal = await spot(a, "grand-0");
    await walk(a, goal, 2.5);
    await b.waitForTimeout(700);
    const after = await seen();
    const real = await at(a);
    check(Math.hypot(after.x - before.x, after.z - before.z) > 3, `the other player sees the walk (${Math.hypot(after.x - before.x, after.z - before.z).toFixed(1)} m)`);
    check(Math.hypot(after.x - real.x, after.z - real.z) < 1.5, "both agree on where Ann stands");

    // Chat.
    await a.keyboard.press("Enter");
    await a.getByPlaceholder("Say something").fill("Ahoy, Ben");
    await a.keyboard.press("Enter");
    await b.getByText("Ahoy, Ben").waitFor();
    check(true, "messages reach the crew");

    // A dropped line keeps the place, and the game finds its way back.
    const place = await at(b);
    await b.context().setOffline(true);
    const told = b.getByText("The line has dropped").waitFor();
    const noticed = a.waitForFunction(() => window.pirates.adventure.others.some((p) => p.away), null, { polling: 50 });
    await b.evaluate(() => window.pirates.link.socket.close());
    await told;
    await noticed;
    check(true, "the crew sees who is reconnecting");
    await b.context().setOffline(false);
    await b.waitForFunction(() => window.pirates.view.value.link === "open");
    await a.waitForFunction(() => window.pirates?.adventure?.others.length === 2 && !window.pirates.adventure.others.some((p) => p.away));
    const back = await at(b);
    check(Math.hypot(back.x - place.x, back.z - place.z) < 2, "reconnecting keeps the place in the world");

    // Cheating from the console gets nowhere.
    await b.evaluate(() => { window.pirates.send({ t: "use", id: "grand-0" }); window.pirates.send({ t: "buy", item: "galleon" }); window.pirates.send({ t: "move", x: 420, y: 3, z: -610, yaw: 0, stance: "run", speed: 5 }); });
    await b.waitForTimeout(600);
    const save = await b.evaluate(() => window.pirates.view.value.save);
    check(save.opened.length === 0 && save.ship === "sloop", "the server refuses chests from afar and ships without coins");
    const still = await a.evaluate(() => { const o = window.pirates.adventure.others.find((p) => p.name.startsWith("Ben")); return o.x; });
    check(Math.abs(still - back.x) < 5, "the server refuses teleporting");
    await picture(a, "crew-a");
    await picture(b, "crew-b");
    // Leaving.
    await b.keyboard.press("KeyP");
    await b.getByRole("button", { name: "Save and exit the game" }).click();
    await a.waitForFunction(() => window.pirates?.adventure?.others.length === 1);
    check(true, "leaving takes a player out of the world");
    await finish(a);
    await finish(b);
  },

  async solo() {
    const a = await sailor("Solo", { width: 900, height: 560 });
    await newPirate(a, BASE, "/pirates?test", `Solo ${tag}`, "Mei Tanaka");
    await a.getByRole("button", { name: "Set sail" }).click();
    await playing(a);
    // The mouse stays free: a click strikes, and the menu is one click away.
    await a.mouse.click(620, 300);
    check(await a.waitForFunction(() => window.pirates.adventure.hero.fighting, null, { timeout: 3000, polling: 20 }).then(() => true, () => false), "a click on the world strikes");
    check((await a.evaluate(() => document.pointerLockElement)) === null, "the game does not take the mouse away");
    await a.getByRole("button", { name: "Menu and settings" }).click();
    await a.getByRole("checkbox", { name: "Sound" }).uncheck();
    check(await a.evaluate(() => JSON.parse(localStorage.getItem("lq-pirates")).mute === true), "sound is switched off from the menu");
    check(await a.getByRole("button", { name: "Save and exit the game" }).isVisible(), "the way out is in the menu");
    await a.screenshot({ path: `${OUT}pirates-menu.png` });
    await a.getByRole("button", { name: "Carry on" }).click();
    // A word lock, opened through the interface.
    check((await walk(a, await spot(a, "lock-0-a"), 1.9, 45)) < 2.7, "reaches the word-locked chest");
    await a.waitForFunction(() => window.pirates.adventure.hud.prompt?.id === "lock-0-a");
    for (let tries = 0; tries < 8 && !(await a.evaluate(() => window.pirates.view.value.save.opened.includes("lock-0-a"))); tries++) {
      await a.keyboard.press("KeyE");
      await win(a);
      await keep(a);
    }
    const s = await a.evaluate(() => window.pirates.view.value.save);
    check(s.opened.includes("lock-0-a") && s.words.length === 1 && s.xp > 0 && s.coins > 20, "a solved lock opens the chest and pays out");
    // Fight whoever is at the camp.
    const camp = await a.evaluate(() => { const e = window.pirates.adventure.enemies.filter((e) => e.act !== "dead").sort((p, q) => Math.hypot(p.x - window.pirates.adventure.at.x, p.z - window.pirates.adventure.at.z) - Math.hypot(q.x - window.pirates.adventure.at.x, q.z - window.pirates.adventure.at.z))[0]; return { x: e.x, z: e.z }; });
    await walk(a, camp, 4, 25);
    const end = Date.now() + 45_000;
    while (Date.now() < end && !(await a.evaluate(() => window.pirates.view.value.save.stats.defeated))) {
      const near = await a.evaluate(() => {
        const g = window.pirates.adventure;
        const e = g.enemies.filter((e) => e.act !== "dead").sort((p, q) => Math.hypot(p.x - g.at.x, p.z - g.at.z) - Math.hypot(q.x - g.at.x, q.z - g.at.z))[0];
        return e ? { x: e.x, z: e.z, d: Math.hypot(e.x - g.at.x, e.z - g.at.z), wind: e.act === "wind", hp: g.hp, dead: g.dead } : null;
      });
      if (near?.dead) {
        const up = a.getByRole("button", { name: "Get back up" });
        await up.click();
        await a.waitForTimeout(400);
      } else if (near && near.d > 2.3) await walk(a, near, 2, 3);
      else {
        if (near?.hp < 50) await a.keyboard.press("Digit1");
        await a.keyboard.press("KeyF");
        await a.waitForTimeout(230);
      }
    }
    check((await a.evaluate(() => window.pirates.view.value.save.stats.defeated)) > 0, "the sword defeats an enemy, played with the keyboard");
    // Books, menus and accessibility.
    await a.keyboard.press("KeyM");
    for (const name of ["Quests", "Satchel", "Words", "Trophies", "Rivals", "Pirate", "Chart"]) {
      await a.getByRole("tab", { name }).click();
      await a.waitForTimeout(350);
      const { violations } = await new AxeBuilder({ page: a }).include(".p-sheet").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      check(!violations.length, `${name} page passes axe ${violations.map((v) => `${v.id}: ${v.nodes[0].target}`).join("; ")}`);
    }
    await finish(a);
  },

  /** The Black Horizon: boarded on foot, searched, chosen about, sailed, anchored; then the rival taken at sea. */
  async story() {
    const a = await sailor("Story", { width: 900, height: 560 });
    await newPirate(a, BASE, "/pirates?test", `Story ${tag}`, "Mei Tanaka");
    await a.getByRole("button", { name: "Set sail" }).click();
    await playing(a, true);
    const save = () => a.evaluate(() => window.pirates.view.value.save);
    const films = () => turnPages(a);
    await a.waitForFunction(() => window.pirates.adventure.hud.title?.main === "The Ship That Came Alone");
    await picture(a, "story-arrival");
    check(true, "the story opens with the black ship in the bay");
    await films();
    const at = (u, v) => a.evaluate(([u, v]) => { const h = window.pirates.adventure.horizon; const p = h.spot(u, v, 2.35); return { x: p.x, z: p.z }; }, [u, v]);
    const dock = (await a.evaluate(() => window.pirates.docks()))[0];
    await walk(a, dock.root, 1.5, 20);
    await walk(a, dock.end, 1, 20, true);
    await walk(a, await at(1.1, -0.81), 0.8, 20, true);
    await a.waitForFunction(() => window.pirates.view.value.save.quests.b0.step === 1);
    check(true, "the gangway leads aboard, on foot");
    await films();
    const go = async (path, id) => {
      for (const [u, v] of path) await walk(a, await at(u, v), 0.7, 15, true);
      await a.waitForFunction((id) => window.pirates.adventure.hud.prompt?.id === id, id, { timeout: 8000 });
      await a.waitForTimeout(150);
      await a.keyboard.press("KeyE");
      await a.waitForTimeout(350);
      await films();
    };
    await go([[1.9, 1.6], [0.1, 4.2], [0.05, 5.4]], "hz-bell");
    await go([[0.1, 4], [1.9, 1.6], [1.4, -2], [2.2, -4.3], [2.2, -7.6], [1.3, -9.3]], "hz-log");
    await go([[0.6, -10.2], [-1, -10]], "hz-lamp");
    check((await save()).quests.b0.step === 2, "bell, log and lantern are searched with the E key");
    await walk(a, await at(1.2, -9.2), 0.7, 15, true);
    for (const [u, v] of [[2.2, -7.6], [2.2, -4.3]]) await walk(a, await at(u, v), 0.7, 15, true);
    await walk(a, await at(-0.3, -3), 0.6, 15, true);
    await a.waitForFunction(() => window.pirates.adventure.hud.prompt?.id === "hz-chest");
    await a.keyboard.press("KeyE");
    await win(a);
    await keep(a);
    await films();
    check((await save()).quests.b0.step === 3, "the sea chest opens for a word");
    // Mara, and the first decision.
    await walk(a, await at(1.1, -0.81), 0.7, 15, true);
    await walk(a, dock.end, 1, 15, true);
    await walk(a, dock.root, 1.5, 15, true);
    await walk(a, await spot(a, "mara"), 2.2);
    for (let i = 0; i < 8 && (await save()).quests.b0.step === 3; i++) {
      await a.keyboard.press("KeyE");
      await a.waitForTimeout(300);
      for (let k = 0; k < 4; k++) {
        const next = a.getByRole("button", { name: /^(Go on|I’ll see to it|Farewell)$/ });
        if (!(await next.count())) break;
        await next.click();
        await a.waitForTimeout(150);
      }
      await films();
    }
    await a.getByRole("heading", { name: "Mara is waiting for an answer" }).waitFor();
    await picture(a, "story-choice");
    const { violations } = await new AxeBuilder({ page: a }).include(".p-sheet").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    check(!violations.length, `the decision passes axe ${violations.map((v) => v.id).join()}`);
    await a.keyboard.press("Escape");
    check(await a.getByRole("heading", { name: "Mara is waiting for an answer" }).isVisible(), "a decision cannot be closed, only made");
    await a.getByRole("button", { name: /Show her the log/ }).click();
    await a.waitForFunction(() => window.pirates.view.value.save.choices.secret === "tell");
    await films();
    check((await save()).ship === "horizon", "she is the player's to sail");
    // To the wheel and out to sea.
    await walk(a, dock.root, 1.5, 20);
    await walk(a, dock.end, 1, 15, true);
    await walk(a, await at(1.1, -0.81), 0.8, 15, true);
    for (const [u, v] of [[1.4, -2], [2.2, -4.3], [2.2, -7.6]]) await walk(a, await at(u, v), 0.7, 15, true);
    await walk(a, await at(0.8, -8.4), 0.6, 10, true);
    await a.waitForFunction(() => window.pirates.adventure.hud.prompt?.id === "hz-wheel");
    await a.keyboard.press("KeyE");
    await a.waitForFunction(() => window.pirates.adventure.mode === "ship");
    await a.keyboard.down("KeyW");
    await a.waitForFunction(() => window.pirates.view.value.save.quests.b0.step === -1, null, { timeout: 90_000 });
    await a.keyboard.up("KeyW");
    check(true, "taking the wheel and sailing out ends the first chapter");
    await films();
    await picture(a, "story-sail");
    await a.keyboard.down("KeyS");
    await a.waitForFunction(() => window.pirates.adventure.hud.prompt?.id === "anchor", null, { timeout: 40_000 });
    await a.keyboard.up("KeyS");
    await a.keyboard.press("KeyE");
    await a.waitForFunction(() => window.pirates.adventure.mode === "foot" && window.pirates.adventure.at.y > 2);
    await a.waitForTimeout(400);
    await picture(a, "story-anchor");
    check(true, "she drops anchor at sea, and her deck can be walked");
    await finish(a);
  },

  /** Chapter three, played from the meeting at sea to the decision on her deck. Needs DATABASE_URL. */
  async rival() {
    const { default: pg } = await import("pg");
    const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const a = await sailor("Rival", { width: 900, height: 560 });
    await newPirate(a, BASE, "/pirates?test", `Story ${tag}`, "Mei Tanaka");
    await a.getByRole("button", { name: "Set sail" }).click();
    await playing(a, true);
    const save = () => a.evaluate(() => window.pirates.view.value.save);
    const films = () => turnPages(a);
    // Chapter three: the Red Comma, crippled and boarded.
    const jump = async (more) => {
      await a.goto("about:blank");
      await a.waitForTimeout(600);
      const { rows } = await db.query("select id from players where name = $1", [`Story ${tag}`]);
      await db.query("update pirate_saves set save = save || $2::jsonb, room = null where player_id = $1", [rows[0].id, JSON.stringify(more)]);
      await a.goto(`${BASE}/pirates?test`);
      await a.getByRole("button", { name: /^Continue/ }).click();
      await playing(a, true);
      await films();
    };
    const gone = { m0: { step: -1, n: 0 }, b0: { step: -1, n: 0 }, b1: { step: -1, n: 0 } };
    await jump({ quests: { ...gone, b2: { step: 5, n: 0 } }, unlocked: 1, ship: "horizon", weapon: "vellums-sabre", coat: "bosuns-leather", xp: 1500, items: { rum: 12, "vellums-sabre": 1, "bosuns-leather": 1 }, horizon: { hull: 3, sails: 2, guns: 3 }, crew: ["juno", "teo", "bastian"], at: { x: 60, z: -625, mode: "ship" } });
    await a.waitForFunction(() => window.pirates.adventure.raiders.some((r) => r.flag === "comma"));
    const end = Date.now() + 80_000;
    while (Date.now() < end && !(await a.evaluate(() => window.pirates.adventure.raiders.find((r) => r.flag === "comma")?.lame))) {
      // Turns her side to the enemy and fires whichever broadside bears.
      const bear = await a.evaluate(() => { const g = window.pirates.adventure; const r = g.raiders.find((x) => x.flag === "comma"); const to = Math.atan2(r.x - g.at.x, r.z - g.at.z) - g.ownShip.heading; return { s: Math.sin(to), d: Math.hypot(r.x - g.at.x, r.z - g.at.z) }; });
      if (Math.abs(bear.s) > 0.78 && bear.d < 120) await a.keyboard.press(bear.s > 0 ? "KeyQ" : "KeyR");
      const key = bear.s > 0 ? "KeyD" : "KeyA";
      if (Math.abs(bear.s) < 0.85) await a.keyboard.down(key), await a.waitForTimeout(260), await a.keyboard.up(key);
      else await a.waitForTimeout(260);
      await films();
    }
    check(await a.evaluate(() => Boolean(window.pirates.adventure.raiders.find((r) => r.flag === "comma")?.lame)), "the Red Comma is crippled by gunfire");
    await picture(a, "story-lame");
    for (let i = 0; i < 60 && !(await a.evaluate(() => window.pirates.adventure.hud.prompt?.id.startsWith("take:"))); i++) {
      const to = await a.evaluate(() => { const g = window.pirates.adventure; const r = g.raiders.find((x) => x.flag === "comma"); return { s: Math.sin(Math.atan2(r.x - g.at.x, r.z - g.at.z) - g.ownShip.heading), c: Math.cos(Math.atan2(r.x - g.at.x, r.z - g.at.z) - g.ownShip.heading), d: Math.hypot(r.x - g.at.x, r.z - g.at.z) }; });
      const key = to.s > 0 ? "KeyA" : "KeyD";
      if (Math.abs(to.s) > 0.15 || to.c < 0) await a.keyboard.down(key);
      await a.keyboard[to.d > 50 ? "down" : "up"]("KeyW");
      if (to.d < 50) await a.keyboard.press("KeyS", { delay: 200 });
      await a.waitForTimeout(450);
      await a.keyboard.up(key);
    }
    await a.keyboard.up("KeyW");
    await a.keyboard.down("KeyS");
    await a.waitForTimeout(2500);
    await a.keyboard.up("KeyS");
    await a.waitForFunction(() => window.pirates.adventure.hud.prompt?.id.startsWith("take:"), null, { timeout: 10_000 });
    for (let i = 0; i < 12 && (await a.evaluate(() => window.pirates.adventure.mode)) === "ship"; i++) await a.keyboard.press("KeyE"), await a.waitForTimeout(500);
    check((await a.evaluate(() => window.pirates.adventure.mode)) === "foot", "E boards her, however often it is pressed");
    await a.waitForTimeout(700);
    await films();
    await picture(a, "story-board");
    const until = Date.now() + 70_000;
    while (Date.now() < until && (await save()).quests.b2.step === 5) {
      const n = await a.evaluate(() => { const g = window.pirates.adventure; g.hero.stamina = 100; const f = g.foes.filter((p) => !p.dead).map((p) => p.figure.root.position).sort((p, q) => Math.hypot(p.x - g.at.x, p.z - g.at.z) - Math.hypot(q.x - g.at.x, q.z - g.at.z))[0]; return f ? { x: f.x, z: f.z, d: Math.hypot(f.x - g.at.x, f.z - g.at.z), hp: g.hp, dead: g.dead, wind: g.foes.some((p) => p.act === "wind" && Math.hypot(p.figure.root.position.x - g.at.x, p.figure.root.position.z - g.at.z) < 3.4) } : null; });
      if (n?.dead) break;
      if (!n) await a.waitForTimeout(200);
      else if (n.wind) {
        // A guard goes up when a blow is coming.
        await a.evaluate((n) => { const g = window.pirates.adventure; g.orbit.yaw = Math.atan2(n.x - g.at.x, n.z - g.at.z) + Math.PI; }, n);
        await a.keyboard.down("KeyV");
        await a.waitForTimeout(420);
        await a.keyboard.up("KeyV");
      } else if (n.d > 2.1) await walk(a, n, 1.9, 1.2, true);
      else {
        if (n.hp < 80) await a.keyboard.press("Digit1");
        await a.keyboard.press(Math.random() < 0.35 ? "KeyR" : "KeyF");
        await a.waitForTimeout(260);
      }
      await films();
    }
    check((await save()).quests.b2.step === 6, "Captain Thorne is beaten on her own deck");
    await films();
    await a.getByRole("button", { name: /Give her back her sword/ }).click();
    await a.waitForFunction(() => window.pirates.view.value.save.choices.mercy === "spare");
    await films();
    check((await save()).quests.b2.step === -1, "mercy closes the chapter");
    await db.end();
    await finish(a);
  },

  /** Hidden words: found, solved, kept once, guarded, sung by two, and up a tower. */
  async words() {
    const { default: pg } = await import("pg");
    const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const a = await sailor("Wendy", { width: 900, height: 560 });
    await newPirate(a, BASE, "/pirates?test", `Wendy ${tag}`, "Mei Tanaka");
    await a.getByRole("button", { name: "Set sail" }).click();
    await playing(a);
    const save = (p) => p.evaluate(() => window.pirates.view.value.save);
    const stone = await spot(a, "find-0-0");
    check((await walk(a, stone, 2.4, 60)) < 3.2, "walks to a carved stone");
    await a.waitForFunction(() => window.pirates.adventure.hud.prompt?.id === "find-0-0");
    await picture(a, "word-near");
    await a.keyboard.press("KeyE");
    await a.waitForSelector(".p-capture.is-ready");
    await picture(a, "word-open");
    const { violations } = await new AxeBuilder({ page: a }).include(".p-capture").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    check(!violations.length, `the word scene passes axe ${violations.map((v) => `${v.id}: ${v.nodes[0].target}`).join("; ")}`);
    await win(a, "type");
    await a.waitForTimeout(1200);
    await picture(a, "word-won");
    await keep(a);
    let s = await save(a);
    const word = s.words[0];
    check(s.opened.includes("find-0-0") && s.words.length === 1 && s.lore[word]?.k === "inscription" && s.xp > 0, `typing its letters wins “${word}” for the book`);
    await a.keyboard.press("KeyE");
    await a.waitForTimeout(500);
    check((await a.locator(".p-capture").count()) === 0, "a taken word cannot be taken twice");
    await a.keyboard.press("KeyK");
    await a.locator(".p-wordlist button").first().click();
    check(await a.getByText("by a carved stone").isVisible(), "the word book says where it was found");
    await picture(a, "word-book");
    await a.keyboard.press("Escape");
    // Guarded.
    const code = async (p) => p.evaluate(() => window.pirates.view.value.room.code);
    void code;
    const jump = async (page, name, at, more = {}) => {
      await page.goto("about:blank");
      await page.waitForTimeout(600);
      const { rows } = await db.query("select id from players where name = $1", [name]);
      await db.query("update pirate_saves set save = save || $2::jsonb, room = null where player_id = $1", [rows[0].id, JSON.stringify({ at: { ...at, mode: "foot" }, ...more })]);
      await page.goto(`${BASE}/pirates?test`);
      await page.getByRole("button", { name: /^Continue/ }).click();
      await playing(page);
    };
    const echo = await a.evaluate(() => window.pirates.where("find-0-3"));
    await jump(a, `Wendy ${tag}`, { x: echo.x + 1.5, z: echo.z });
    for (let i = 0; i < 8 && !(await a.getByText(/echo hides/).count()); i++) {
      await walk(a, echo, 2, 6, true);
      await a.keyboard.press("KeyE");
      await a.waitForTimeout(300);
    }
    check((await a.getByText(/echo hides/).count()) > 0, "an echo stays silent while enemies are near");
    // Up the ladder, with the keys.
    const rare = await a.evaluate(() => window.pirates.where("find-0-5"));
    const foot = await a.evaluate(() => { const t = window.pirates.towers()[0]; return { x: t.at.x + Math.sin(t.yaw) * 3.4, z: t.at.z + Math.cos(t.yaw) * 3.4 }; });
    await jump(a, `Wendy ${tag}`, foot);
    const look = () => a.evaluate((r) => { const g = window.pirates.adventure; g.orbit.yaw = Math.atan2(r.x - g.at.x, r.z - g.at.z) + Math.PI; g.orbit.pitch = 0.1; }, rare);
    await look();
    await a.keyboard.down("KeyW");
    await a.waitForFunction(() => window.pirates.adventure.hero.climbing()).catch(() => {});
    await a.waitForTimeout(900);
    await picture(a, "climb");
    const up = await a.waitForFunction((y) => window.pirates.adventure.at.y > y - 0.3 && !window.pirates.adventure.hero.climbing(), rare.y).then(() => true, () => false);
    await a.keyboard.up("KeyW");
    check(up, "the ladder leads to the lookout");
    await a.waitForFunction(() => window.pirates.adventure.hud.prompt?.id === "find-0-5");
    await a.waitForTimeout(300);
    await a.keyboard.press("KeyE");
    await win(a);
    await a.waitForTimeout(1200);
    await picture(a, "word-rare");
    await keep(a);
    s = await save(a);
    check(s.opened.includes("find-0-5"), "the rare word is won at the top");
    const cache = await spot(a, "cache-0");
    await jump(a, `Wendy ${tag}`, { x: cache.x + 1.6, z: cache.z });
    await a.waitForFunction(() => window.pirates.adventure.hud.prompt?.id === "cache-0");
    await a.keyboard.press("KeyE");
    await a.waitForFunction(() => window.pirates.view.value.save.opened.includes("cache-0"));
    check((await save(a)).coins - s.coins >= 140, "it uncovers a hidden cache");
    // Two voices.
    const pair = await spot(a, "find-0-4");
    await a.evaluate(() => window.pirates.leave());
    const b = await sailor("Will");
    await newPirate(b, BASE, "/pirates?test", `Will ${tag}`, "Kofi Asante");
    await b.getByRole("button", { name: "Set sail" }).click();
    await playing(b);
    await b.goto("about:blank");
    await b.waitForTimeout(600);
    for (const [name, dx] of [[`Wendy ${tag}`, 1], [`Will ${tag}`, -1]]) {
      const { rows } = await db.query("select id from players where name = $1", [name]);
      await db.query("update pirate_saves set save = save || $2::jsonb, room = null where player_id = $1", [rows[0].id, JSON.stringify({ at: { x: pair.x + dx * 1.2, z: pair.z + 1.3, mode: "foot" } })]);
    }
    await a.goto(`${BASE}/pirates?test`);
    await a.getByRole("button", { name: /Sail with a crew/ }).click();
    await a.getByLabel("Crew name").fill(`Duet ${tag}`);
    await a.getByRole("button", { name: "Launch the crew" }).click();
    await playing(a);
    await a.waitForFunction(() => window.pirates.adventure.hud.prompt?.id === "find-0-4");
    await a.keyboard.press("KeyE");
    check(await a.getByText(/second voice/).waitFor().then(() => true, () => false), "a chorus stone asks for a second voice");
    const room = await a.evaluate(() => window.pirates.view.value.room.code);
    await b.goto(`${BASE}/pirates?test&crew=${room}`);
    await b.getByLabel("Crew code").fill(room);
    await b.getByRole("button", { name: "Join", exact: true }).click();
    await playing(b);
    await a.waitForFunction(() => window.pirates.adventure.others.length === 2);
    await a.keyboard.press("KeyE");
    for (const p of [a, b]) await p.waitForSelector(".p-capture.is-ready");
    await picture(a, "chorus");
    const sung = await a.evaluate(() => window.pirates.guess());
    for (let tries = 0; tries < 60; tries++) {
      const p = [a, b][tries % 2];
      const placed = await p.evaluate(() => (window.pirates.view.value.puzzle?.state === "open" ? window.pirates.view.value.puzzle.placed.length : 99));
      if (placed >= sung.length) break;
      await p.keyboard.press(`Key${sung[placed].toUpperCase()}`);
      await p.waitForTimeout(220);
    }
    for (const p of [a, b]) await p.waitForFunction(() => window.pirates.view.value.save.opened.includes("find-0-4"));
    check(true, `both sing “${sung}” and both keep it`);
    await db.end();
    await finish(a);
    await finish(b);
  },

  /** Needs DATABASE_URL, to put a pirate where the story would take an hour to reach. */
  async sea() {
    const { default: pg } = await import("pg");
    const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const a = await sailor("Sea", { width: 900, height: 560 });
    const place = async (save) => {
      const { rows } = await db.query("select p.id from players p where p.name = $1", [`Sea ${tag}`]);
      await db.query("update pirate_saves set save = save || $2::jsonb, room = null where player_id = $1", [rows[0].id, JSON.stringify(save)]);
    };
    const enter = async () => {
      await a.goto(`${BASE}/pirates?test`);
      await a.getByRole("button", { name: /^Continue/ }).click();
      await playing(a);
    };
    await newPirate(a, BASE, "/pirates?test", `Sea ${tag}`, "Tende Okoro");
    await a.getByRole("button", { name: "Set sail" }).click();
    await playing(a);
    const docks = await a.evaluate(() => window.pirates.docks());
    await a.goto("about:blank");
    await a.waitForTimeout(400);
    const main = { m0: { step: -1, n: 0 }, m1: { step: 0, n: 0 } };
    await place({ quests: main, unlocked: 1, at: { x: docks[0].end.x, z: docks[0].end.z, mode: "foot" }, coins: 500 });
    await enter();
    await a.waitForFunction(() => window.pirates.adventure.hud.prompt?.id === "board");
    await a.keyboard.press("KeyE");
    await a.waitForFunction(() => window.pirates.adventure.mode === "ship");
    check(true, "E boards the ship from the jetty");
    const from = await at(a);
    await a.keyboard.down("KeyW");
    await a.waitForFunction((p) => Math.hypot(window.pirates.adventure.at.x - p.x, window.pirates.adventure.at.z - p.z) > 15, from).catch(() => {});
    await a.keyboard.up("KeyW");
    await a.keyboard.press("KeyQ");
    await a.waitForFunction(() => window.pirates.adventure.sailing.port > window.pirates.adventure.time);
    const to = await at(a);
    check(Math.hypot(to.x - from.x, to.z - from.z) > 14, `she sails (${Math.hypot(to.x - from.x, to.z - from.z).toFixed(0)} m) and fires`);
    await picture(a, "sea");
    const seen = await a.evaluate(() => { const g = window.pirates.adventure; const o = g.others.find((p) => p.id === g.me); return Math.hypot(o.x - g.at.x, o.z - g.at.z); });
    check(seen < 6, "the server agrees where the ship is");
    await a.goto("about:blank");
    await a.waitForTimeout(400);
    await place({ at: { x: docks[1].berth.x, z: docks[1].berth.z, mode: "ship" } });
    await enter();
    await a.waitForFunction(() => window.pirates.adventure.hud.prompt?.id === "land");
    await a.keyboard.press("KeyE");
    await a.waitForFunction(() => window.pirates.adventure.mode === "foot" && window.pirates.view.value.save.quests.m1.step === 1);
    check(true, "landing on the second island moves the story on");
    // Trade with Pia.
    await walk(a, docks[1].root, 1.2, 20, true);
    check((await walk(a, await spot(a, "pia"), 2.2)) < 2.7, "walks from the jetty to the trader");
    await a.waitForFunction(() => window.pirates.adventure.hud.prompt?.id === "pia");
    await a.keyboard.press("KeyE");
    await a.getByRole("button", { name: "See the wares" }).click();
    await a.getByRole("button", { name: /^Buy Harbour cutlass/ }).click();
    await a.waitForFunction(() => window.pirates.view.value.save.weapon === "harbour-cutlass");
    check((await a.evaluate(() => window.pirates.view.value.save.coins)) === 380, "buying a sword costs its price and puts it in hand");
    await a.keyboard.press("Escape");
    // Back by the chart.
    await a.keyboard.press("KeyM");
    await a.getByRole("button", { name: "Saffron Cove" }).click();
    await a.getByRole("button", { name: "Take passage here" }).click();
    await a.waitForFunction(() => window.pirates.adventure.hud.island === 0);
    check(true, "the chart takes you back to an island you know");
    await db.end();
    await finish(a);
  },

  async phone() {
    const a = await sailor("Phone", { width: 390, height: 664 }, { hasTouch: true, isMobile: true });
    await a.goto(`${BASE}/pirates?test`);
    const over = () => a.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await a.getByRole("button", { name: /Begin the adventure/ }).waitFor();
    await a.waitForTimeout(600);
    check((await over()) <= 0, "title: no sideways scroll");
    await a.screenshot({ path: `${OUT}pirates-phone-title.png` });
    await a.getByRole("button", { name: /Begin the adventure/ }).tap();
    await a.waitForTimeout(2500);
    check((await over()) <= 0, "pirate choice: no sideways scroll");
    await a.screenshot({ path: `${OUT}pirates-phone-hero.png` });
    await a.getByRole("button", { name: "Set sail" }).tap();
    await playing(a);
    const from = await at(a);
    const stick = await a.locator(".p-stick").boundingBox();
    const cdp = await a.context().newCDPSession(a);
    const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const [cx, cy] = [stick.x + stick.width / 2, stick.y + stick.height / 2];
    await touch("touchStart", cx, cy);
    await touch("touchMove", cx, cy - 40);
    await a.waitForTimeout(1800);
    await picture(a, "phone-play");
    await touch("touchEnd");
    const to = await at(a);
    check(Math.hypot(to.x - from.x, to.z - from.z) > 1.5, "the thumb stick walks");
    const boxes = await a.evaluate(() => [...document.querySelectorAll(".p-stick, .p-key, .p-tool, .p-slot, .p-self, .p-guide")].map((e) => ({ c: e.className, r: e.getBoundingClientRect().toJSON() })));
    // Round keys touch when their circles do, not when their boxes do.
    const round = (b) => /p-key|p-stick|p-tool|p-mini/.test(b.c);
    const mid = (b) => [(b.r.left + b.r.right) / 2, (b.r.top + b.r.bottom) / 2];
    const hit = (p, q) => round(p) && round(q) ? Math.hypot(mid(p)[0] - mid(q)[0], mid(p)[1] - mid(q)[1]) < (p.r.width + q.r.width) / 2 : p.r.left < q.r.right - 1 && q.r.left < p.r.right - 1 && p.r.top < q.r.bottom - 1 && q.r.top < p.r.bottom - 1;
    const clash = boxes.flatMap((p, i) => boxes.slice(i + 1).filter((q) => hit(p, q)).map((q) => `${p.c} / ${q.c}`));
    check(!clash.length, `controls do not overlap ${clash.join(", ")}`);
    check(boxes.every((b) => b.r.left >= 0 && b.r.right <= 390 && b.r.bottom <= 664), "controls stay on the screen");
    // The keys do something, and each something different.
    const did = async (name, test) => {
      await a.getByRole("button", { name, exact: true }).tap();
      return a.waitForFunction(test, null, { timeout: 4000, polling: 20 }).then(() => true, () => false);
    };
    await a.evaluate(() => { const h = window.pirates.adventure.hero; h.stamina = 100; const p = h.figure.play.bind(h.figure); window.played = []; h.figure.play = (n, o) => (window.played.push(n), p(n, o)); });
    check(await did("Jump", () => !window.pirates.adventure.hero.grounded), "the jump key jumps");
    await a.waitForTimeout(1500);
    check(await did("Strike", () => window.pirates.adventure.hero.fighting), "the sword key strikes");
    await a.waitForTimeout(1500);
    check(await did("Heavy strike", () => window.played.some((n) => ["heavy", "chop", "spin", "sweep", "bigSwing"].includes(n))), "the heavy key strikes differently");
    await a.waitForTimeout(2200);
    check(await did("Dodge", () => window.played.some((n) => n.startsWith("dodge"))), "the dodge key dodges");
    check((await a.evaluate(() => scrollY)) === 0, "the page does not scroll");
    // Other screens: sideways, small, tablets; both hands.
    for (const [w, h] of [[664, 390], [844, 340], [320, 568], [820, 1100], [1180, 760], [390, 664]])
      for (const lefty of [false, true]) {
        await a.setViewportSize({ width: w, height: h });
        await a.evaluate((l) => document.querySelector(".p-touch").classList.toggle("is-lefty", l), lefty);
        await a.waitForTimeout(250);
        const r = await a.evaluate(() => [...document.querySelectorAll(".p-stick, .p-key, .p-tool, .p-slot, .p-self, .p-mini")].map((e) => ({ c: e.className, r: e.getBoundingClientRect().toJSON() })));
        const bad = r.flatMap((p, i) => r.slice(i + 1).filter((q) => hit(p, q)).map((q) => `${p.c} / ${q.c}`));
        check(!bad.length && r.every((b) => b.r.left >= 0 && b.r.right <= w + 0.5 && b.r.top >= 0 && b.r.bottom <= h + 0.5), `${w}×${h}${lefty ? " left-handed" : ""}: nothing overlaps or leaves the screen ${bad.join(", ")}`);
        if (!lefty) await picture(a, `touch-${w}`);
      }
    await a.evaluate(() => document.querySelector(".p-touch").classList.remove("is-lefty"));
    // At sea there are other keys, and they have to fit as well.
    await a.evaluate(() => { const g = window.pirates.adventure; window.pirates.send({ t: "helm", on: true }); g.sailed_ = true; g.setMode("ship", 0); });
    for (const [w, h] of [[390, 664], [664, 390], [320, 568], [820, 1100]]) {
      await a.setViewportSize({ width: w, height: h });
      await a.waitForTimeout(400);
      const r = await a.evaluate(() => [...document.querySelectorAll(".p-stick, .p-gun, .p-wind, .p-tool, .p-self, .p-mini")].map((e) => ({ c: e.className, r: e.getBoundingClientRect().toJSON() })));
      const bad = r.flatMap((p, i) => r.slice(i + 1).filter((q) => hit(p, q)).map((q) => `${p.c} / ${q.c}`));
      check(!bad.length && r.every((b) => b.r.left >= 0 && b.r.right <= w + 0.5 && b.r.bottom <= h + 0.5), `${w}×${h} at sea: nothing overlaps or leaves the screen ${bad.join(", ")}`);
      await picture(a, `sea-${w}`);
    }
    await a.setViewportSize({ width: 390, height: 664 });
    await a.getByRole("button", { name: "Menu and settings" }).tap();
    await a.getByRole("button", { name: /Captain/ }).tap();
    await a.waitForTimeout(500);
    await picture(a, "phone-book");
    await finish(a);
  },
};
const wanted = process.argv.slice(2);
for (const [name, run] of Object.entries(scenarios)) {
  if (wanted.length && !wanted.includes(name)) continue;
  console.log(name);
  try {
    await run();
  } catch (e) {
    check(false, `${name}: ${e.message.split("\n").slice(0, 3).join(" ")}`);
    for (const c of browser.contexts())
      for (const p of c.pages()) {
        console.log("       ", await p.evaluate(() => { const s = window.pirates, a = s?.adventure; return a && JSON.stringify({ stage: s.view.value.stage, link: s.view.value.link, slain: s.view.value.slain, puzzle: s.view.value.puzzle, hp: a.hp, dead: a.dead, at: a.at, prompt: a.hud.prompt, held: a.held, toasts: s.view.value.toasts }); }).catch((x) => x.message));
        await p.screenshot({ path: `${OUT}pirates-failed-${name}.png` }).catch(() => {});
        await c.close();
      }
  }
}
await browser.close();
console.log(failures.length ? `${failures.length} failed` : "all passed");
process.exit(failures.length ? 1 : 0);
