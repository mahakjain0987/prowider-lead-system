import { z } from "zod";
import { parse, readBody, requireAdmin, route } from "@/server/core/http";
import { updateSettings } from "@/server/services/testTools";

const schema = z.strictObject({
  providerId: z.number().int().min(1).max(8).optional(),
  isActive: z.boolean().optional(),
  emailFailure: z.boolean().optional(),
});

export const POST = route(async (request) => {
  requireAdmin(request);
  return Response.json(await updateSettings(parse(schema, await readBody(request))));
});
