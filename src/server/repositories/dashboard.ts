import type { Db } from "../core/db";
import { PERIOD_SQL } from "./allocation";

export async function listProviders(db: Db) {
  const { rows } = await db.query(
    `SELECT p.id, p.name, p.monthly_quota AS quota, p.is_active AS "isActive",
            p.subscription_status AS "subscriptionStatus",
            CASE WHEN p.quota_period = ${PERIOD_SQL} THEN p.quota_used ELSE 0 END AS used,
            (SELECT count(*)::int FROM lead_assignments a WHERE a.provider_id = p.id) AS "totalLeads",
            (SELECT array_agg(s.name ORDER BY s.id) FROM provider_services ps
               JOIN services s ON s.id = ps.service_id WHERE ps.provider_id = p.id) AS services
       FROM providers p ORDER BY p.id`,
  );
  return rows;
}

/** One query returns the requested page of matching leads for every provider (no N+1). */
export async function listLeadPages(
  db: Db,
  filter: { search: string; serviceId: number | null; pages: number[]; pageSize: number },
) {
  const escaped = filter.search.replace(/[\\%_]/g, "\\$&");
  const { rows } = await db.query(
    `WITH matched AS (
       SELECT a.provider_id, l.id, l.customer_name AS name, l.mobile, l.city, s.name AS service,
              l.description, a.assigned_at AS "receivedAt",
              row_number() OVER (PARTITION BY a.provider_id ORDER BY a.assigned_at DESC, a.id DESC) AS n,
              count(*) OVER (PARTITION BY a.provider_id) AS matches
         FROM lead_assignments a
         JOIN leads l ON l.id = a.lead_id
         JOIN services s ON s.id = l.service_id
        WHERE ($1::int IS NULL OR l.service_id = $1)
          AND ($2 = '' OR concat_ws(' ', l.customer_name, l.mobile, l.city, l.description) ILIKE '%' || $2 || '%')
     ), wanted AS (
       SELECT ord::int AS provider_id, page FROM unnest($3::int[]) WITH ORDINALITY AS u(page, ord)
     )
     SELECT m.provider_id AS "providerId", m.id, m.name, m.mobile, m.city, m.service, m.description,
            m."receivedAt", m.matches::int AS matches
       FROM matched m JOIN wanted w USING (provider_id)
      WHERE m.n > (w.page - 1) * $4::int AND m.n <= w.page * $4::int
      ORDER BY m.provider_id, m.n`,
    [filter.serviceId, escaped, filter.pages, filter.pageSize],
  );
  return rows;
}

export async function matchCounts(db: Db, search: string, serviceId: number | null) {
  const escaped = search.replace(/[\\%_]/g, "\\$&");
  const { rows } = await db.query(
    `SELECT a.provider_id AS "providerId", count(*)::int AS matches
       FROM lead_assignments a JOIN leads l ON l.id = a.lead_id
      WHERE ($1::int IS NULL OR l.service_id = $1)
        AND ($2 = '' OR concat_ws(' ', l.customer_name, l.mobile, l.city, l.description) ILIKE '%' || $2 || '%')
      GROUP BY a.provider_id`,
    [serviceId, escaped],
  );
  return rows as { providerId: number; matches: number }[];
}
