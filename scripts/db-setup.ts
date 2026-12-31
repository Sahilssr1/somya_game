import { db } from "../src/server/db";
import { setup } from "../src/server/setup";

if (process.env.VERCEL && !process.env.DATABASE_URL && !process.env.POSTGRES_URL) {
  console.error(
    "\nLingoQuest needs a Postgres database.\nIn Vercel, open Storage, add Neon (or any Postgres), connect it to this project, then redeploy.\n",
  );
  process.exit(1);
}
const connection = await db();
const { migrations, puzzles } = await setup(connection);
console.log(`Migrations applied: ${migrations.join(", ") || "none pending"}. Puzzles in the seed files: ${puzzles}.`);
await connection.close();
