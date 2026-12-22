import { parse, readBody, route } from "@/server/core/http";
import { createLead, leadSchema } from "@/server/services/leads";
import { rateLimit } from "@/server/services/rateLimit";

export const POST = route(async (request) => {
  await rateLimit(request, "leads", 30);
  const result = await createLead(parse(leadSchema, await readBody(request)));
  return Response.json({ leadId: result.leadId, status: result.status }, { status: 201 });
});
