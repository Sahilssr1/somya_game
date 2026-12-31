import { db } from "@/server/db";
import { route } from "@/server/http";
import { currentPlayer } from "@/server/services/players";

/** Pirates with a public name, by experience. Everything in a save was earned on the server. */
export const GET = route(async () => {
  const player = await currentPlayer();
  const rows = await (await db()).query<{ id: string; name: string; xp: number; words: number; rank: number }>(
    `select * from (select p.id, p.name, s.xp, s.words, (rank() over (order by s.xp desc, s.updated_at asc))::int as rank
       from pirate_saves s join players p on p.id = s.player_id where p.name is not null and s.xp > 0) x
     where rank <= 50 or id = $1 order by rank`,
    [player?.id ?? null],
  );
  return { rows: rows.map(({ id, ...r }) => ({ ...r, you: id === player?.id })) };
});
