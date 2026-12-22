import { z } from "zod";
import { parse, readBody, requireAdmin, route } from "@/server/core/http";
import { generateLeads } from "@/server/services/testTools";

const schema = z.strictObject({
  count: z.union([z.literal(1), z.literal(10), z.literal(20)]),
  serviceId: z.number().int().min(1).max(3).optional(),
});

export const POST = route(async (request) => {
  requireAdmin(request);
  const { count, serviceId } = parse(schema, await readBody(request));
  return Response.json(await generateLeads(count, serviceId));
});
