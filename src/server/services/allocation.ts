import type pg from "pg";
import { pool, transaction } from "../core/db";
import * as allocationRepo from "../repositories/allocation";
import * as leadRepo from "../repositories/leads";
import { audit } from "../repositories/system";
import { selectProviders } from "./rules";

export type AllocationResult =
  | { status: "allocated"; providerIds: number[] }
  | { status: "pending"; reason: string };

/** Must run inside a transaction. Row locks serialise competing allocations until commit. */
export async function allocate(client: pg.PoolClient, leadId: string, serviceId: number): Promise<AllocationResult> {
  const cursor = await allocationRepo.lockRotation(client, serviceId);
  const candidates = await allocationRepo.lockCandidates(client, serviceId);
  const selection = selectProviders(candidates, cursor);

  if (!selection.ok) {
    await leadRepo.setLeadStatus(client, leadId, "pending", selection.reason);
    await audit(client, "lead.pending", { leadId, reason: selection.reason });
    return { status: "pending", reason: selection.reason };
  }
  await allocationRepo.assign(client, leadId, selection.providerIds);
  await allocationRepo.saveRotation(client, serviceId, selection.lastPoolId);
  await leadRepo.setLeadStatus(client, leadId, "allocated", null);
  await audit(client, "lead.allocated", { leadId, providerIds: selection.providerIds });
  return { status: "allocated", providerIds: selection.providerIds };
}

/** Re-attempts pending leads, oldest first, each in its own transaction. */
export async function retryPending(limit = 50) {
  const pending = await leadRepo.listPendingLeads(pool(), limit);
  let allocated = 0;
  for (const { id } of pending) {
    const result = await transaction(async (client) => {
      const locked = await leadRepo.lockPendingLead(client, id);
      return locked ? allocate(client, id, locked.serviceId) : null;
    });
    if (result?.status === "allocated") allocated++;
  }
  return { attempted: pending.length, allocated };
}
