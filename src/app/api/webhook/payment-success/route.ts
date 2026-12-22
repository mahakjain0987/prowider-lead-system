import { parse, readBody, route } from "@/server/core/http";
import { processWebhook, verifySignature, webhookSchema } from "@/server/services/payments";

export const POST = route(async (request) => {
  const raw = await readBody(request);
  // Verify over the exact bytes received, before parsing or touching the database.
  verifySignature(raw, request.headers.get("x-webhook-timestamp"), request.headers.get("x-webhook-signature"));
  return Response.json(await processWebhook(parse(webhookSchema, raw)));
});
