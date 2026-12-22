import { z } from "zod";
import { parse, readBody, requireAdmin, route } from "@/server/core/http";
import { simulate } from "@/server/services/simulator";
import { POST as webhook } from "../../webhook/payment-success/route";

const schema = z.strictObject({
  providerId: z.number().int().min(1).max(8),
  scenario: z.enum(["success", "failure", "duplicate", "invalid_signature"]),
});

export const POST = route(async (request) => {
  requireAdmin(request);
  const { providerId, scenario } = parse(schema, await readBody(request));
  return Response.json(await simulate(providerId, scenario, webhook));
});
