import type { Db } from "../core/db";

export async function audit(db: Db, action: string, details: Record<string, unknown>) {
  await db.query(`INSERT INTO audit_log (action, details) VALUES ($1, $2)`, [action, details]);
}

export async function getSetting(db: Db, key: string): Promise<string | null> {
  const { rows } = await db.query(`SELECT value FROM settings WHERE key = $1`, [key]);
  return rows[0]?.value ?? null;
}

export async function setSetting(db: Db, key: string, value: string) {
  await db.query(
    `INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2`,
    [key, value],
  );
}

/** Fixed one-minute window counter, stored in the database so the app stays stateless. */
export async function hit(db: Db, key: string): Promise<number> {
  const { rows } = await db.query(
    `INSERT INTO rate_limits AS r (key, window_start, hits) VALUES ($1, date_trunc('minute', now()), 1)
     ON CONFLICT (key) DO UPDATE SET
       hits = CASE WHEN r.window_start = EXCLUDED.window_start THEN r.hits + 1 ELSE 1 END,
       window_start = EXCLUDED.window_start
     RETURNING hits`,
    [key],
  );
  return rows[0].hits;
}

export async function setProviderActive(db: Db, providerId: number, isActive: boolean) {
  const result = await db.query(`UPDATE providers SET is_active = $2 WHERE id = $1`, [providerId, isActive]);
  return result.rowCount === 1;
}

/** Test helper: clears activity and restores the initial state. The audit log is kept. */
export async function resetDemoData(db: Db) {
  await db.query(`TRUNCATE notifications, lead_assignments, leads, payment_events, payments, settings, rate_limits`);
  await db.query(`UPDATE providers SET quota_used = 0, quota_period = '', is_active = true, subscription_status = 'none'`);
  await db.query(`UPDATE rotation_state SET last_provider_id = 0`);
}
