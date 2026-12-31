/** Shared request handling: errors, origin checks, rate limits. */
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, NotConfiguredError } from "./db";
import { GameError } from "./engines/shared";

export class HttpError extends GameError {
  constructor(status: number, message: string, code = "error") {
    super(message, code, status);
  }
}

type Handler<C> = (request: Request, context: C) => Promise<unknown>;

export function route<C>(handler: Handler<C>) {
  return async (request: Request, context: C): Promise<Response> => {
    try {
      if (request.method !== "GET") assertSameOrigin(request);
      const result = await handler(request, context);
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true }, { headers: { "cache-control": "private, no-store" } });
    } catch (error) {
      return failure(error);
    }
  };
}

function failure(error: unknown): Response {
  if (error instanceof GameError) return NextResponse.json({ error: { code: error.code, message: error.message } }, { status: error.status });
  if (error instanceof z.ZodError) {
    const issues = error.issues.map((i) => `${i.path.join(".") || "Request"}: ${i.message}`);
    return NextResponse.json({ error: { code: "invalid", message: issues[0], issues } }, { status: 400 });
  }
  console.error(error);
  const message =
    error instanceof NotConfiguredError
      ? "The game's database is not connected yet."
      : "Something went wrong on our side. Please try again in a moment.";
  return NextResponse.json({ error: { code: "server", message } }, { status: error instanceof NotConfiguredError ? 503 : 500 });
}

/** Cookies are SameSite=Lax; this also refuses cross-site form posts from older browsers. */
function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin && new URL(origin).host !== host) throw new HttpError(403, "This request came from another site.", "origin");
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new HttpError(415, "Send JSON.", "content_type");
}

export async function body<T extends z.ZodType>(request: Request, schema: T, maxBytes = 4_000): Promise<z.infer<T>> {
  const raw = await request.text();
  if (raw.length > maxBytes) throw new HttpError(413, "That request is too large.", "too_large");
  let json: unknown;
  try {
    json = JSON.parse(raw || "{}");
  } catch {
    throw new HttpError(400, "That request is not valid JSON.", "invalid");
  }
  return schema.parse(json);
}

/** The visitor's address as a hash, so no raw IP is ever stored. */
export function clientKey(request: Request): string {
  const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  return createHash("sha256").update(`${process.env.SESSION_SECRET ?? "lingoquest"}:${ip}`).digest("hex").slice(0, 24);
}

export async function rateLimit(key: string, max: number, windowSeconds: number) {
  const conn = await db();
  const [row] = await conn.query<{ count: number }>(
    `insert into rate_limits (key, count, resets_at) values ($1, 1, now() + make_interval(secs => $2))
     on conflict (key) do update set
       count = case when rate_limits.resets_at < now() then 1 else rate_limits.count + 1 end,
       resets_at = case when rate_limits.resets_at < now() then excluded.resets_at else rate_limits.resets_at end
     returning count`,
    [key, windowSeconds],
  );
  if (row.count === 1 && Math.random() < 0.02) await conn.query("delete from rate_limits where resets_at < now() - interval '1 day'");
  if (row.count > max) throw new HttpError(429, "Too many attempts. Please wait a little and try again.", "rate_limited");
}
