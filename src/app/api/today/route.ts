import { route } from "@/server/http";
import { today } from "@/server/services/boards";
import { currentPlayer } from "@/server/services/players";

export const GET = route(async () => today(await currentPlayer()));
