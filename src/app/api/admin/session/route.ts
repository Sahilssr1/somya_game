import { z } from "zod";
import { body, route } from "@/server/http";
import { adminLogin, adminLogout, requireAdmin } from "@/server/services/admin";

export const GET = route(async () => requireAdmin());
export const POST = route(async (request) => adminLogin(request, (await body(request, z.object({ password: z.string().max(200) }))).password));
export const DELETE = route(async () => adminLogout());
