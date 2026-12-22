import { randomInt, randomUUID } from "node:crypto";
import { pool, transaction } from "../core/db";
import { AppError } from "../core/http";
import { listProviders } from "../repositories/dashboard";
import { listPendingLeads } from "../repositories/leads";
import { listUnsent } from "../repositories/notifications";
import { recentEvents } from "../repositories/payments";
import * as system from "../repositories/system";
import { retryPending } from "./allocation";
import { createLead } from "./leads";
import { deliverNotifications } from "./notifications";

/** Fires all submissions concurrently, each on its own database transaction. */
export async function generateLeads(count: number, serviceId?: number) {
  const results = await Promise.allSettled(Array.from({ length: count }, (_, i) => createLead({
    name: `Test Customer ${i + 1}`,
    mobile: `9${randomInt(0, 1_000_000_000).toString().padStart(9, "0")}`,
    city: ["Pune", "Delhi", "Mumbai", "Jaipur"][i % 4],
    serviceId: serviceId ?? randomInt(1, 4),
    description: "Generated from the test tools page",
  })));
  const summary = { requested: count, allocated: 0, pending: 0, failed: 0, leads: [] as unknown[] };
  for (const r of results) {
    if (r.status === "rejected") {
      summary.failed++;
      summary.leads.push({ status: "failed", reason: r.reason instanceof AppError ? r.reason.message : "Unexpected error" });
    } else {
      summary[r.value.status]++;
      summary.leads.push(r.value);
    }
  }
  return summary;
}

export async function retryAll() {
  const allocations = await retryPending();
  const notifications = await deliverNotifications();
  return { allocations, notifications };
}

export async function overview() {
  const [providers, pending, unsent, events, emailFailure] = await Promise.all([
    listProviders(pool()),
    listPendingLeads(pool(), 50),
    listUnsent(pool(), 50),
    recentEvents(pool(), 20),
    system.getSetting(pool(), "email_failure"),
  ]);
  return {
    providers,
    pendingLeads: { total: pending[0]?.total ?? 0, items: pending },
    unsentNotifications: { total: unsent[0]?.total ?? 0, items: unsent },
    paymentEvents: events,
    emailFailure: emailFailure === "on",
  };
}

export async function updateSettings(change: { providerId?: number; isActive?: boolean; emailFailure?: boolean }) {
  return transaction(async (client) => {
    if (change.providerId !== undefined && change.isActive !== undefined) {
      if (!(await system.setProviderActive(client, change.providerId, change.isActive))) {
        throw new AppError(404, "NOT_FOUND", "Provider not found");
      }
    }
    if (change.emailFailure !== undefined) {
      await system.setSetting(client, "email_failure", change.emailFailure ? "on" : "off");
    }
    await system.audit(client, "settings.changed", change);
    return change;
  });
}

export async function reset() {
  return transaction(async (client) => {
    await system.resetDemoData(client);
    await system.audit(client, "demo.reset", { resetId: randomUUID() });
    return { reset: true };
  });
}
