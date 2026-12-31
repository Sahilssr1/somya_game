/** Validates content/*.json and prints what is in the bank. */
import { DATA_SCHEMAS, puzzleMetaSchema } from "../src/server/content";
import { SEED } from "../src/server/setup";
import type { Mode } from "../src/lib/types";

let problems = 0;
const slugs = new Set<string>();
for (const [mode, items] of Object.entries(SEED)) {
  const count: Record<string, number> = {};
  for (const item of items) {
    const meta = puzzleMetaSchema.safeParse(item);
    const data = DATA_SCHEMAS[mode as Mode].safeParse(item.data);
    for (const issue of [...(meta.error?.issues ?? []), ...(data.error?.issues ?? [])]) {
      problems++;
      console.error(`${item.slug}: ${issue.path.join(".")}: ${issue.message}`);
    }
    if (slugs.has(item.slug)) console.error(`${item.slug}: duplicate slug`, problems++);
    slugs.add(item.slug);
    const key = `${item.pool} ${item.difficulty}`;
    count[key] = (count[key] ?? 0) + 1;
  }
  console.log(mode, items.length, count);
}
if (problems) process.exit(1);
