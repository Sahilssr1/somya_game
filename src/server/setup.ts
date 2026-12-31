/** Applies pending migrations and loads content/*.json. Safe to run on every deploy. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import words from "@content/lingoword.json";
import explorer from "@content/language-explorer.json";
import lost from "@content/lost-in-translation.json";
import cases from "@content/phrase-detective.json";
import type { Mode } from "@/lib/types";
import { DATA_SCHEMAS, puzzleMetaSchema } from "./content";
import type { Db } from "./db";

export const SEED: Record<Mode, { slug: string; difficulty: string; pool: string; data: unknown }[]> = {
  lingoword: words,
  "language-explorer": explorer,
  "lost-in-translation": lost,
  "phrase-detective": cases,
};

export async function setup(db: Db): Promise<{ migrations: string[]; puzzles: number }> {
  return db.tx(async (t) => {
    // Two deploys at once must not both migrate.
    await t.query("select pg_advisory_xact_lock(727001)");
    await t.script("create table if not exists migrations (name text primary key, applied_at timestamptz not null default now())");
    const done = new Set((await t.query<{ name: string }>("select name from migrations")).map((r) => r.name));
    const dir = join(process.cwd(), "db/migrations");
    const applied: string[] = [];
    for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(name)) continue;
      await t.script(readFileSync(join(dir, name), "utf8"));
      await t.query("insert into migrations (name) values ($1)", [name]);
      applied.push(name);
    }

    const rows = Object.entries(SEED).flatMap(([mode, items]) =>
      items.map((item) => ({ ...puzzleMetaSchema.parse(item), mode, data: DATA_SCHEMAS[mode as Mode].parse(item.data) })),
    );
    // Content edited in the admin is never overwritten by a deploy.
    await t.query(
      `insert into puzzles (slug, mode, difficulty, pool, data)
       select slug, mode, difficulty, pool, data
       from jsonb_to_recordset($1::jsonb) as x(slug text, mode text, difficulty text, pool text, data jsonb)
       on conflict (slug) do update
         set difficulty = excluded.difficulty, pool = excluded.pool, data = excluded.data, updated_at = now()
         where puzzles.source = 'seed'
           and (puzzles.data, puzzles.difficulty, puzzles.pool) is distinct from (excluded.data, excluded.difficulty, excluded.pool)`,
      [JSON.stringify(rows)],
    );
    return { migrations: applied, puzzles: rows.length };
  });
}
