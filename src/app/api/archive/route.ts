import { route } from "@/server/http";
import { archive } from "@/server/services/boards";
import { currentPlayer } from "@/server/services/players";

export const GET = route(async (request) => archive(await currentPlayer(), new URL(request.url).searchParams.get("month")));
