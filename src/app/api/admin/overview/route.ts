import { requireAdmin, route } from "@/server/core/http";
import { overview } from "@/server/services/testTools";

export const dynamic = "force-dynamic";
export const GET = route(async (request) => {
  requireAdmin(request);
  return Response.json(await overview());
});
