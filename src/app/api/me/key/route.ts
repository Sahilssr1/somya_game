import { route } from "@/server/http";
import { createSyncKey, mustHavePlayer } from "@/server/services/players";

export const POST = route(async () => ({ key: await createSyncKey(await mustHavePlayer()) }));
