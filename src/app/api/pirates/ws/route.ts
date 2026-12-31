import { upgradeWebSocket } from "@vercel/functions";
import { cleanCode, hub, sailorFrom, type Wire } from "@/pirates/server/hub";

export const dynamic = "force-dynamic";
/** Sockets close when the function reaches its limit. The game reconnects and keeps its place. */
export const maxDuration = 300;

/** On Vercel. Elsewhere scripts/server.ts accepts the same address before Next.js sees it. */
export async function GET(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin && new URL(origin).host !== host) return new Response("Forbidden", { status: 403 });
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
  const player = await sailorFrom(request.headers.get("cookie"));
  if (!player) return new Response("Sign on first", { status: 401 });
  const code = cleanCode(new URL(request.url).searchParams.get("room"));
  return upgradeWebSocket((ws) => {
    void hub().connect(ws as unknown as Wire, player, code);
  });
}
