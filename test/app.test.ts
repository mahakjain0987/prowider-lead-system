import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as generate } from "@/app/api/admin/generate/route";
import { POST as postLead } from "@/app/api/leads/route";
import { POST as webhook } from "@/app/api/webhook/payment-success/route";
import { closePool, pool } from "@/server/core/db";
import { resetDemoData } from "@/server/repositories/system";
import { retryPending } from "@/server/services/allocation";
import { createLead } from "@/server/services/leads";
import { deliverNotifications } from "@/server/services/notifications";
import { sign, subscribe } from "@/server/services/payments";
import { updateSettings } from "@/server/services/testTools";

// Runs against a real PostgreSQL database. Its contents are erased.
const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("Set TEST_DATABASE_URL to a disposable PostgreSQL database");
Object.assign(process.env, { DATABASE_URL: url, ADMIN_TOKEN: "test-token", WEBHOOK_SECRET: "test-secret", LOG_LEVEL: "silent" });

let sequence = 0;
const lead = (serviceId: number, mobile = String(9_000_000_000 + ++sequence)) =>
  ({ name: "Asha", mobile, city: "Pune", serviceId, description: "Need help soon" });
const post = (body: unknown) => postLead(new Request("http://t/api/leads", {
  method: "POST", body: JSON.stringify(body), headers: { "x-forwarded-for": `10.0.0.${++sequence % 250}` },
}));
const one = async (sql: string) => (await pool().query(sql)).rows[0];
const deliver = (body: string, signature?: string) => {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  return webhook(new Request("http://t/api/webhook/payment-success", {
    method: "POST", body,
    headers: { "x-webhook-timestamp": timestamp, "x-webhook-signature": signature ?? sign(body, timestamp) },
  }));
};

async function assertConsistent() {
  const bad = await one(`
    SELECT (SELECT count(*) FROM leads l WHERE (SELECT count(*) FROM lead_assignments a WHERE a.lead_id = l.id)
              <> CASE l.status WHEN 'allocated' THEN 3 ELSE 0 END)::int AS partial,
           (SELECT count(*) FROM providers p WHERE p.quota_used > 10 OR p.quota_used <>
              (SELECT count(*) FROM lead_assignments a WHERE a.provider_id = p.id))::int AS quota`);
  expect(bad).toEqual({ partial: 0, quota: 0 });
}

beforeAll(() => { execFileSync("node", ["scripts/init-db.mjs"], { env: process.env }); });
beforeEach(() => resetDemoData(pool()));
afterAll(closePool);

describe("lead intake", () => {
  it("rejects invalid and unexpected fields with 422", async () => {
    expect((await post({ ...lead(1), mobile: "12345" })).status).toBe(422);
    expect((await post({ ...lead(1), isAdmin: true })).status).toBe(422);
  });

  it("allows one enquiry per mobile and service, even when submitted simultaneously", async () => {
    const body = lead(1, "9999999999");
    const statuses = (await Promise.all(Array.from({ length: 8 }, () => post(body)))).map((r) => r.status);
    expect(statuses.sort()).toEqual([201, 409, 409, 409, 409, 409, 409, 409]);
    expect((await post({ ...body, serviceId: 2 })).status).toBe(201);
  });
});

describe("distribution", () => {
  it("applies mandatory providers and rotates the rest fairly", async () => {
    const picks = [];
    for (let i = 0; i < 6; i++) picks.push(await createLead(lead(3)));
    const ids = picks.map((p) => (p.status === "allocated" ? p.providerIds : []));
    expect(ids.every((p) => p.includes(1) && p.includes(4) && p.length === 3)).toBe(true);
    expect(ids.map((p) => p[2])).toEqual([2, 3, 5, 6, 7, 8]);
  });

  it("never exceeds quota or partially allocates under 40 concurrent submissions", async () => {
    const results = await Promise.all(Array.from({ length: 40 }, (_, i) => createLead(lead((i % 3) + 1))));
    expect(results.some((r) => r.status === "pending")).toBe(true);
    await assertConsistent();
  });

  it("holds leads as pending with a reason, then allocates them on retry", async () => {
    await updateSettings({ providerId: 5, isActive: false });
    const result = await createLead(lead(2));
    expect(result).toMatchObject({ status: "pending", reason: expect.stringContaining("Provider 5 is inactive") });
    await updateSettings({ providerId: 5, isActive: true });
    await Promise.all([retryPending(), retryPending()]);
    await assertConsistent();
    expect((await one(`SELECT count(*)::int AS n FROM lead_assignments`)).n).toBe(3);
  });
});

describe("notifications", () => {
  it("keeps the lead when email fails and retries without duplicating assignments", async () => {
    await updateSettings({ emailFailure: true });
    expect((await createLead(lead(1))).status).toBe("allocated");
    expect((await one(`SELECT count(*)::int AS n FROM notifications WHERE status = 'failed'`)).n).toBe(3);
    await updateSettings({ emailFailure: false });
    expect(await deliverNotifications()).toEqual({ sent: 3, failed: 0 });
    expect((await one(`SELECT count(*)::int AS n FROM lead_assignments`)).n).toBe(3);
  });
});

describe("payments", () => {
  it("rejects bad signatures and unauthenticated test tools", async () => {
    const { paymentId } = await subscribe(1);
    const body = JSON.stringify({ eventId: "evt_bad_signature", type: "payment.succeeded", paymentId });
    expect((await deliver(body, "f".repeat(64))).status).toBe(401);
    expect((await one(`SELECT status FROM payments`)).status).toBe("pending");
    const anonymous = await generate(new Request("http://t/api/admin/generate", { method: "POST", body: '{"count":1}' }));
    expect(anonymous.status).toBe(401);
  });

  it("resets quota exactly once for a repeatedly delivered event", async () => {
    await createLead(lead(1));
    const { paymentId } = await subscribe(1);
    const body = JSON.stringify({ eventId: "evt_success_0001", type: "payment.succeeded", paymentId });
    const first = await Promise.all(Array.from({ length: 5 }, () => deliver(body).then((r) => r.json())));
    expect(first.filter((r) => r.outcome === "processed")).toHaveLength(1);
    await createLead(lead(1));
    expect((await (await deliver(body)).json()).outcome).toBe("duplicate");
    expect(await one(`SELECT quota_used, subscription_status FROM providers WHERE id = 1`))
      .toEqual({ quota_used: 1, subscription_status: "active" });
  });

  it("handles failure and refuses to turn a failed payment into a success", async () => {
    const { paymentId } = await subscribe(2);
    const event = (eventId: string, type: string) => deliver(JSON.stringify({ eventId, type, paymentId }));
    expect((await event("evt_failed_0001", "payment.failed")).status).toBe(200);
    expect((await event("evt_success_0002", "payment.succeeded")).status).toBe(409);
    expect((await one(`SELECT subscription_status FROM providers WHERE id = 2`)).subscription_status).toBe("payment_failed");
    expect((await one(`SELECT count(*)::int AS n FROM payment_events`)).n).toBe(2);
  });
});
