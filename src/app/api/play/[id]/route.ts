import { z } from "zod";
import { body, route } from "@/server/http";
import { mustHavePlayer } from "@/server/services/players";
import { getSession, makeMove } from "@/server/services/play";

type Context = { params: Promise<{ id: string }> };

const schema = z.object({
  turn: z.number().int().min(0),
  move: z.object({
    type: z.enum(["guess", "hint", "start", "next", "timeout"]),
    value: z.string().max(200).optional(),
    timed: z.boolean().optional(),
  }),
});

export const GET = route<Context>(async (_, { params }) => getSession(await mustHavePlayer(), (await params).id));

export const POST = route<Context>(async (request, { params }) => {
  const { turn, move } = await body(request, schema);
  return makeMove(await mustHavePlayer(), (await params).id, turn, move);
});
