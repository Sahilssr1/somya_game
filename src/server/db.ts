/**
 * One small query interface over two drivers: a Postgres server when DATABASE_URL is set,
 * and PGlite (Postgres compiled to WebAssembly, stored in .data/) for local work and tests.
 */
import { mkdirSync } from "node:fs";
import type { Pool, PoolClient } from "pg";

export type Row = Record<string, unknown>;
export interface Db {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Runs several statements without parameters. Used by migrations. */
  script(sql: string): Promise<void>;
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

async function postgres(url: string): Promise<Db> {
  const { Pool } = await import("pg");
  const pool: Pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
  pool.on("error", (error) => console.error("Idle database connection failed", error));
  const wrap = (client: Pool | PoolClient): Pick<Db, "query" | "script"> => ({
    query: async (sql, params) => (await client.query(sql, params as unknown[])).rows,
    script: async (sql) => void (await client.query(sql)),
  });
  return {
    ...wrap(pool),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const inner: Db = { ...wrap(client), tx: (f) => f(inner), close: async () => {} };
        const result = await fn(inner);
        await client.query("commit");
        return result;
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

export async function embedded(dir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) mkdirSync(dir, { recursive: true });
  const lite = await PGlite.create(dir);
  return {
    query: async (sql, params) => (await lite.query(sql, params as unknown[])).rows as never,
    script: async (sql) => void (await lite.exec(sql)),
    tx: (fn) =>
      lite.transaction(async (t) => {
        const inner: Db = {
          query: async (sql, params) => (await t.query(sql, params as unknown[])).rows as never,
          script: async (sql) => void (await t.exec(sql)),
          tx: (f) => f(inner),
          close: async () => {},
        };
        return fn(inner);
      }) as never,
    close: () => lite.close(),
  };
}

export class NotConfiguredError extends Error {}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (url) return postgres(url);
  if (process.env.VERCEL) throw new NotConfiguredError("DATABASE_URL is not set. Connect a Postgres database, then redeploy.");
  const db = await embedded(process.env.PGLITE_DIR ?? ".data/pglite");
  const { setup } = await import("./setup");
  await setup(db);
  return db;
}

const store = globalThis as { __lingoquestDb?: Promise<Db> };
export function db(): Promise<Db> {
  store.__lingoquestDb ??= connect().catch((error) => {
    store.__lingoquestDb = undefined;
    throw error;
  });
  return store.__lingoquestDb;
}

export function useDb(instance: Db | undefined) {
  store.__lingoquestDb = instance && Promise.resolve(instance);
}
