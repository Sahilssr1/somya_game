/**
 * Two bare sockets on two servers that share a database, checking what browsers cannot see: the relay, handing a
 * room over when its host loses its last player, and taking over from a server that dies.
 *   A=http://localhost:3100 B=http://localhost:3101 [KILL=<pid of A>] node e2e/relay.mjs
 */
import WebSocket from "ws";

const { A = "http://localhost:3100", B = "http://localhost:3101", KILL } = process.env;
let failed = 0;
const check = (ok, what) => (console.log(ok ? "  ok  " : "  FAIL", what), ok || failed++);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(test, ms, what) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (test()) return check(true, `${what} (${((Date.now() - start) / 1000).toFixed(1)} s)`), true;
    await sleep(50);
  }
  return check(false, what), false;
}
async function sailor(base) {
  const r = await fetch(`${base}/api/pirates`, { method: "POST", headers: { "content-type": "application/json" } });
  const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const s = { cookie, base, world: null, heard: 0, closed: false };
  s.join = (code) => {
    s.ws = new WebSocket(`${base.replace("http", "ws")}/api/pirates/ws?room=${code}`, { headers: { cookie, origin: base } });
    s.ws.on("message", (d) => {
      const m = JSON.parse(d);
      if (m.t === "welcome") [s.me, s.at, s.save] = [m.you, m.at, m.save];
      if (m.t === "world") [s.world, s.heard] = [m, Date.now()];
      if (m.t === "bye") s.bye = m.why;
    });
    s.ws.on("error", () => {});
    s.ws.on("close", () => (s.closed = true));
  };
  s.send = (m) => s.ws.send(JSON.stringify(m));
  return s;
}
const a = await sailor(A);
const b = await sailor(B);
const { code } = await (await fetch(`${A}/api/pirates/rooms`, { method: "POST", headers: { cookie: a.cookie, "content-type": "application/json" }, body: JSON.stringify({ open: false, pvp: false, solo: false }) })).json();
a.join(code);
await until(() => a.world, 5000, "the first player hosts the room");
b.join(code);
await until(() => b.world?.players.length === 2 && a.world.players.length === 2, 5000, "the second joins through the other server");
const step = { t: "move", x: b.at.x + 0.6, y: b.at.y, z: b.at.z, yaw: 1, stance: "walk", speed: 4 };
b.send(step);
await until(() => Math.abs(a.world.players.find((p) => p.id === b.me).x - step.x) < 0.02, 2000, "a relayed step arrives");
b.send({ t: "chat", text: "x".repeat(3000) });
await sleep(200);
check(!b.closed, "an oversized message is ignored, not fatal");

const stranger = new WebSocket(`${A.replace("http", "ws")}/api/pirates/ws?room=${code}`, { headers: { cookie: a.cookie, origin: "https://evil.example" } });
await new Promise((done) => (stranger.on("error", done), stranger.on("open", () => (check(false, "another site must not open a socket"), done()))));
check(stranger.readyState !== WebSocket.OPEN, "sockets from other sites are refused");
const nobody = new WebSocket(`${A.replace("http", "ws")}/api/pirates/ws?room=${code}`, { headers: { origin: A } });
await new Promise((done) => (nobody.on("error", done), nobody.on("open", done)));
check(nobody.readyState !== WebSocket.OPEN, "sockets without a player are refused");

let mark = Date.now();
if (KILL) process.kill(Number(KILL), "SIGKILL");
else a.ws.terminate();
await sleep(300);
await until(() => b.heard > mark + 1500 && b.world.players.some((p) => p.id === b.me), 25_000, KILL ? "the room outlives a server that dies" : "the room moves to the server that still has a player");
check(Math.abs(b.world.players.find((p) => p.id === b.me).x - step.x) < (KILL ? 4 : 0.1), "the remaining player is where they were");
if (!KILL) {
  a.join(code);
  await until(() => a.world?.players.length === 2 && a.heard > mark + 500, 6000, "the first player comes back, now as the guest");
}
b.ws.terminate();
a.ws.terminate();
if (b.bye) console.log("b was told:", b.bye);
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
