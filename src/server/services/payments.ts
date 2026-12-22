import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { requireEnv } from "../core/config";
import { transaction } from "../core/db";
import { AppError } from "../core/http";
import * as repo from "../repositories/payments";
import { audit } from "../repositories/system";

const TOLERANCE_SECONDS = 300;

export const subscribeSchema = z.strictObject({ providerId: z.number().int().min(1).max(8) });

export const webhookSchema = z.strictObject({
  eventId: z.string().min(8).max(100),
  type: z.enum(["payment.succeeded", "payment.failed"]),
  paymentId: z.uuid(),
});

export function sign(rawBody: string, timestamp: string): string {
  return createHmac("sha256", requireEnv("WEBHOOK_SECRET")).update(`${timestamp}.${rawBody}`).digest("hex");
}

export function verifySignature(rawBody: string, timestamp: string | null, signature: string | null): void {
  const reject = () => new AppError(401, "INVALID_SIGNATURE", "Webhook signature is missing, invalid or expired");
  if (!timestamp || !signature || !/^\d+$/.test(timestamp)) throw reject();
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) throw reject();
  const expected = Buffer.from(sign(rawBody, timestamp));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw reject();
}

export async function subscribe(providerId: number) {
  return transaction(async (client) => {
    const paymentId = await repo.createPendingPayment(client, providerId);
    if (!paymentId) throw new AppError(404, "NOT_FOUND", "Provider not found");
    await audit(client, "payment.created", { paymentId, providerId });
    return { paymentId, providerId, status: "pending" as const };
  });
}

/** The only path that activates a subscription. Call only after verifySignature. */
export async function processWebhook(event: z.infer<typeof webhookSchema>) {
  const target = event.type === "payment.succeeded" ? "succeeded" : "failed";
  const outcome = await transaction(async (client) => {
    // Locking the payment first means concurrent deliveries for it are handled one at a time.
    const payment = await repo.lockPayment(client, event.paymentId);
    if (!payment) throw new AppError(404, "NOT_FOUND", "Payment not found");
    const result = payment.status === "pending" ? "processed" : payment.status === target ? "ignored" : "rejected";
    if (!(await repo.recordEvent(client, { ...event, outcome: result }))) return "duplicate";
    if (result !== "processed") return result;

    await repo.setPaymentStatus(client, event.paymentId, target);
    if (target === "succeeded") await repo.activateSubscription(client, payment.providerId);
    else await repo.markSubscriptionFailed(client, payment.providerId);
    await audit(client, `payment.${target}`, { paymentId: event.paymentId, providerId: payment.providerId });
    return result;
  });
  // Thrown after commit so the rejected event stays in the history.
  if (outcome === "rejected") throw new AppError(409, "ILLEGAL_TRANSITION", "Payment is already in a different final state");
  return { received: true, outcome };
}
