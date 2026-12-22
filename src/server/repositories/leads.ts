import type { Db } from "../core/db";

export interface NewLead {
  name: string;
  mobile: string;
  city: string;
  serviceId: number;
  description: string;
}

export async function insertLead(db: Db, lead: NewLead): Promise<string> {
  const { rows } = await db.query(
    `INSERT INTO leads (customer_name, mobile, city, service_id, description)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [lead.name, lead.mobile, lead.city, lead.serviceId, lead.description],
  );
  return rows[0].id;
}

export async function lockPendingLead(db: Db, leadId: string): Promise<{ serviceId: number } | null> {
  const { rows } = await db.query(
    `SELECT service_id AS "serviceId" FROM leads WHERE id = $1 AND status = 'pending' FOR UPDATE SKIP LOCKED`,
    [leadId],
  );
  return rows[0] ?? null;
}

export async function setLeadStatus(db: Db, leadId: string, status: "allocated" | "pending", reason: string | null) {
  await db.query(`UPDATE leads SET status = $2, pending_reason = $3 WHERE id = $1`, [leadId, status, reason]);
}

export async function listPendingLeads(db: Db, limit: number) {
  const { rows } = await db.query(
    `SELECT id, service_id AS "serviceId", pending_reason AS reason, created_at AS "createdAt",
            count(*) OVER ()::int AS total
       FROM leads WHERE status = 'pending' ORDER BY id LIMIT $1`,
    [limit],
  );
  return rows as { id: string; serviceId: number; reason: string; createdAt: Date; total: number }[];
}
