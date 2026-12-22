import { requireAdmin, route } from "@/server/core/http";
import { reset } from "@/server/services/testTools";

export const POST = route(async (request) => {
  requireAdmin(request);
  return Response.json(await reset());
});
