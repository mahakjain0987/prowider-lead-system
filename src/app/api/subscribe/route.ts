import { parse, readBody, requireAdmin, route } from "@/server/core/http";
import { subscribe, subscribeSchema } from "@/server/services/payments";
import { rateLimit } from "@/server/services/rateLimit";

export const POST = route(async (request) => {
  await rateLimit(request, "subscribe", 60);
  requireAdmin(request);
  const { providerId } = parse(subscribeSchema, await readBody(request));
  return Response.json(await subscribe(providerId), { status: 201 });
});
