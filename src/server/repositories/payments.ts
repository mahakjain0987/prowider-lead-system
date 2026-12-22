import type { Db } from "../core/db";
import { PERIOD_SQL } from "./allocation";

export type PaymentStatus = "pending" | "succeeded" | "failed";

export async function createPendingPayment(db: Db, providerId: number): Promise<string | null> {
  const found = await db.query(
    `UPDATE providers
        SET subscription_status = CASE WHEN subscription_status = 'active' THEN 'active' ELSE 'pending' END
      WHERE id = $1 RETURNING id`,
    [providerId],
  );
  if (!found.rowCount) return null;
  const { rows } = await db.query(`INSERT INTO payments (provider_id) VALUES ($1) RETURNING id`, [providerId]);
  return rows[0].id;
}

export async function lockPayment(db: Db, paymentId: string) {
  const { rows } = await db.query(
    `SELECT provider_id AS "providerId", status FROM payments WHERE id = $1 FOR UPDATE`,
    [paymentId],
  );
  return (rows[0] ?? null) as { providerId: number; status: PaymentStatus } | null;
}

/** False when this event id was already recorded: the unique constraint is the idempotency guard. */
export async function recordEvent(db: Db, event: { eventId: string; paymentId: string; type: string; outcome: string }) {
  const result = await db.query(
    `INSERT INTO payment_events (event_id, payment_id, type, outcome) VALUES ($1, $2, $3, $4)
     ON CONFLICT (event_id) DO NOTHING`,
    [event.eventId, event.paymentId, event.type, event.outcome],
  );
  return result.rowCount === 1;
}

export async function setPaymentStatus(db: Db, paymentId: string, status: PaymentStatus) {
  await db.query(`UPDATE payments SET status = $2, updated_at = now() WHERE id = $1`, [paymentId, status]);
}

export async function activateSubscription(db: Db, providerId: number) {
  await db.query(
    `UPDATE providers SET subscription_status = 'active', quota_used = 0, quota_period = ${PERIOD_SQL} WHERE id = $1`,
    [providerId],
  );
}

export async function markSubscriptionFailed(db: Db, providerId: number) {
  await db.query(
    `UPDATE providers SET subscription_status = 'payment_failed' WHERE id = $1 AND subscription_status <> 'active'`,
    [providerId],
  );
}

export async function recentEvents(db: Db, limit: number) {
  const { rows } = await db.query(
    `SELECT e.event_id AS "eventId", e.payment_id AS "paymentId", e.type, e.outcome,
            e.received_at AS "receivedAt", p.provider_id AS "providerId"
       FROM payment_events e JOIN payments p ON p.id = e.payment_id
      ORDER BY e.id DESC LIMIT $1`,
    [limit],
  );
  return rows;
}
