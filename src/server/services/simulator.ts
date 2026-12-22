import { randomUUID } from "node:crypto";
import { sign, subscribe } from "./payments";

export type Scenario = "success" | "failure" | "duplicate" | "invalid_signature";
type Handler = (request: Request) => Promise<Response>;

export async function simulate(providerId: number, scenario: Scenario, webhook: Handler) {
  const payment = await subscribe(providerId);
  const body = JSON.stringify({
    eventId: `evt_${randomUUID()}`,
    type: scenario === "failure" ? "payment.failed" : "payment.succeeded",
    paymentId: payment.paymentId,
  });
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = scenario === "invalid_signature" ? "0".repeat(64) : sign(body, timestamp);
  const deliver = async () => {
    const response = await webhook(new Request("http://internal/api/webhook/payment-success", {
      method: "POST",
      headers: { "x-webhook-timestamp": timestamp, "x-webhook-signature": signature },
      body,
    }));
    return { httpStatus: response.status, response: await response.json() };
  };
  const deliveries = await Promise.all(Array.from({ length: scenario === "duplicate" ? 3 : 1 }, deliver));
  return { paymentId: payment.paymentId, providerId, scenario, deliveries };
}
