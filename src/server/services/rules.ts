import type { Candidate } from "../repositories/allocation";

export const PROVIDERS_PER_LEAD = 3;

export type Selection =
  | { ok: true; providerIds: number[]; lastPoolId: number }
  | { ok: false; reason: string };

function unavailability(c: Candidate): string | null {
  if (!c.isActive) return `Provider ${c.id} is inactive`;
  if (c.used >= c.quota) return `Provider ${c.id} has exhausted the monthly quota`;
  return null;
}

/**
 * Pure selection: every mandatory provider, then round-robin over the pool starting after
 * the last one picked. All-or-nothing: never returns fewer than three providers.
 */
export function selectProviders(candidates: Candidate[], lastPoolId: number): Selection {
  const mandatory = candidates.filter((c) => c.ruleType === "mandatory");
  const blocked = mandatory.map(unavailability).filter((r): r is string => r !== null);
  if (blocked.length) return { ok: false, reason: `Mandatory provider unavailable: ${blocked.join("; ")}` };

  const pool = candidates.filter((c) => c.ruleType === "pool").sort((a, b) => a.id - b.id);
  const rotated = [...pool.filter((c) => c.id > lastPoolId), ...pool.filter((c) => c.id <= lastPoolId)];
  const needed = PROVIDERS_PER_LEAD - mandatory.length;
  const picked = rotated.filter((c) => unavailability(c) === null).slice(0, needed);
  if (picked.length < needed) {
    const why = pool.map(unavailability).filter((r): r is string => r !== null).join("; ");
    return { ok: false, reason: `Only ${picked.length} of ${needed} rotation providers available: ${why}` };
  }
  return {
    ok: true,
    providerIds: [...mandatory, ...picked].map((c) => c.id),
    lastPoolId: picked.at(-1)?.id ?? lastPoolId,
  };
}
