/**
 * Runs the whole site, with the pirates' WebSocket, in one Node process. Used for development and for any host
 * that is not Vercel. On Vercel, src/app/api/pirates/ws/route.ts accepts the sockets instead.
 */
import { EventEmitter } from "node:events";
import { createServer, type Server } from "node:http";
import next from "next";
import { WebSocketServer } from "ws";
import { cleanCode, hub, sailorFrom, type Wire } from "../src/pirates/server/hub";

const dev = process.argv.includes("--dev");
const flag = process.argv.indexOf("-p");
const port = Number(flag > 0 ? process.argv[flag + 1] : (process.env.PORT ?? 3000));
(process.env as Record<string, string>).NODE_ENV = dev ? "development" : "production";

// Next.js would add its own upgrade listener and hang up on the game's socket, so it is given a server that never upgrades.
const app = next({ dev, port, httpServer: new EventEmitter() as Server });
await app.prepare();
const handle = app.getRequestHandler();
const upgrade = app.getUpgradeHandler();
const server = createServer((request, response) => void handle(request, response));
const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096 });

server.on("upgrade", async (request, socket, head) => {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (url.pathname !== "/api/pirates/ws") return void upgrade(request, socket, head);
  const refuse = (status: string) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
  const { origin, host, cookie } = request.headers;
  if (origin && new URL(origin).host !== host) return refuse("403 Forbidden");
  const player = await sailorFrom(cookie).catch(() => null);
  if (!player) return refuse("401 Unauthorized");
  sockets.handleUpgrade(request, socket, head, (ws) => void hub().connect(ws as unknown as Wire, player, cleanCode(url.searchParams.get("room"))));
});
server.listen(port, () => console.log(`LingoQuest is on http://localhost:${port}`));
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    // Write every save down, but never hang.
    setTimeout(() => process.exit(0), 3000);
    void hub().close().then(() => process.exit(0));
  });
