import type { Db } from "../core/db";

export interface ClaimedNotification {
  id: string;
  providerId: number;
  leadId: string;
}

/**
 * Atomically claims unsent notifications so two workers never send the same one.
 * A claim older than a minute is treated as abandoned (process died mid-send).
 */
export async function claimNotifications(db: Db, filter: { leadId?: string; limit: number }): Promise<ClaimedNotification[]> {
  const { rows } = await db.query(
    `WITH picked AS (
       SELECT n.id, a.provider_id, a.lead_id
         FROM notifications n JOIN lead_assignments a ON a.id = n.assignment_id
        WHERE (n.status IN ('pending','failed')
               OR (n.status = 'sending' AND n.updated_at < now() - interval '1 minute'))
          AND ($1::bigint IS NULL OR a.lead_id = $1)
        ORDER BY n.id LIMIT $2
          FOR UPDATE OF n SKIP LOCKED
     )
     UPDATE notifications n SET status = 'sending', attempts = attempts + 1, updated_at = now()
       FROM picked WHERE n.id = picked.id
     RETURNING n.id, picked.provider_id AS "providerId", picked.lead_id AS "leadId"`,
    [filter.leadId ?? null, filter.limit],
  );
  return rows;
}

export async function finishNotification(db: Db, id: string, error: string | null) {
  await db.query(
    `UPDATE notifications SET status = $2, last_error = $3, updated_at = now() WHERE id = $1`,
    [id, error ? "failed" : "sent", error],
  );
}

export async function listUnsent(db: Db, limit: number) {
  const { rows } = await db.query(
    `SELECT n.id, n.status, n.attempts, n.last_error AS "lastError", a.lead_id AS "leadId",
            a.provider_id AS "providerId", count(*) OVER ()::int AS total
       FROM notifications n JOIN lead_assignments a ON a.id = n.assignment_id
      WHERE n.status <> 'sent' ORDER BY n.id LIMIT $1`,
    [limit],
  );
  return rows;
}
