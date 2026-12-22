import type { Db } from "../core/db";

export interface Candidate {
  id: number;
  ruleType: "mandatory" | "pool";
  isActive: boolean;
  used: number;
  quota: number;
}

/** Current quota month. Usage recorded for an earlier month counts as zero. */
export const PERIOD_SQL = `to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM')`;

/** Lock order is always rotation row, then providers by id, so allocations cannot deadlock. */
export async function lockRotation(db: Db, serviceId: number): Promise<number> {
  const { rows } = await db.query(`SELECT last_provider_id FROM rotation_state WHERE service_id = $1 FOR UPDATE`, [serviceId]);
  return rows[0].last_provider_id;
}

export async function lockCandidates(db: Db, serviceId: number): Promise<Candidate[]> {
  const { rows } = await db.query(
    `SELECT p.id, r.rule_type AS "ruleType", p.is_active AS "isActive", p.monthly_quota AS quota,
            CASE WHEN p.quota_period = ${PERIOD_SQL} THEN p.quota_used ELSE 0 END AS used
       FROM allocation_rules r JOIN providers p ON p.id = r.provider_id
      WHERE r.service_id = $1
      ORDER BY p.id
        FOR NO KEY UPDATE OF p`,
    [serviceId],
  );
  return rows;
}

export async function saveRotation(db: Db, serviceId: number, lastProviderId: number) {
  await db.query(`UPDATE rotation_state SET last_provider_id = $2 WHERE service_id = $1`, [serviceId, lastProviderId]);
}

/** Creates assignments, consumes quota and queues notifications for all chosen providers. */
export async function assign(db: Db, leadId: string, providerIds: number[]) {
  await db.query(
    `UPDATE providers
        SET quota_used = CASE WHEN quota_period = ${PERIOD_SQL} THEN quota_used + 1 ELSE 1 END,
            quota_period = ${PERIOD_SQL}
      WHERE id = ANY($1::int[])`,
    [providerIds],
  );
  await db.query(
    `WITH created AS (
       INSERT INTO lead_assignments (lead_id, provider_id)
       SELECT $1, unnest($2::int[]) RETURNING id
     )
     INSERT INTO notifications (assignment_id) SELECT id FROM created`,
    [leadId, providerIds],
  );
}
