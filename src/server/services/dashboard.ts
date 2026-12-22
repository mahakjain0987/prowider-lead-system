import { z } from "zod";
import { pool } from "../core/db";
import * as repo from "../repositories/dashboard";

export const PAGE_SIZE = 5;

export const dashboardQuery = z.object({
  search: z.string().trim().max(80).default(""),
  serviceId: z.coerce.number().int().min(1).max(3).optional(),
  // Comma-separated page number per provider, in provider id order.
  pages: z.string().regex(/^\d{1,5}(,\d{1,5}){0,7}$/).default("1"),
});

export async function getDashboard(query: z.infer<typeof dashboardQuery>) {
  const requested = query.pages.split(",").map(Number);
  const pages = Array.from({ length: 8 }, (_, i) => Math.max(1, requested[i] ?? 1));
  const serviceId = query.serviceId ?? null;
  const [providers, leads, counts] = await Promise.all([
    repo.listProviders(pool()),
    repo.listLeadPages(pool(), { search: query.search, serviceId, pages, pageSize: PAGE_SIZE }),
    repo.matchCounts(pool(), query.search, serviceId),
  ]);
  const matches = new Map(counts.map((c) => [c.providerId, c.matches]));
  return {
    providers: providers.map((p, i) => ({
      ...p,
      remaining: p.quota - p.used,
      page: pages[i],
      pageCount: Math.max(1, Math.ceil((matches.get(p.id) ?? 0) / PAGE_SIZE)),
      leads: leads.filter((l) => l.providerId === p.id),
    })),
  };
}
