# Prowider: lead generation and automatic distribution

Next.js 16 (App Router, TypeScript) + PostgreSQL. Customers submit enquiries, each is distributed to exactly three providers, and the dashboard updates by itself.

| Page | Purpose |
|---|---|
| `/request-service` | Public enquiry form |
| `/dashboard` | All eight providers, with search, service filter and per-provider pagination |
| `/test-tools` | Admin-token protected testing panel |

## Run locally

Needs Node 22+ and PostgreSQL 14+.

```bash
cp .env.example .env   # fill in ADMIN_TOKEN and WEBHOOK_SECRET
npm install
set -a; . ./.env; set +a
npm run db:init        # creates tables and seed data; safe to repeat
npm run dev            # http://localhost:3000
```

With Docker Compose:

```bash
POSTGRES_PASSWORD=change-me ADMIN_TOKEN=change-me WEBHOOK_SECRET=change-me-too docker compose up --build
```

## Tests

The tests run against a real PostgreSQL database and **erase it**, so use a disposable one.

```bash
TEST_DATABASE_URL=postgresql://user:password@localhost:5432/prowider_test npm test
```

## Deploy

**Render:** New > Blueprint > select this repository. `render.yaml` creates the database and web service and generates both secrets. Copy `ADMIN_TOKEN` from the service's Environment tab to use `/test-tools`.

**Vercel:** create a PostgreSQL database (for example on Neon), set `DATABASE_URL`, `ADMIN_TOKEN` and `WEBHOOK_SECRET` in the project, then deploy. The `vercel-build` script initialises the database. Use a pooled connection string and a small `DB_POOL_MAX` such as `3`.

## API

Errors have the shape `{ "error": { "code", "message", "details?", "requestId" } }`. "Admin" means `Authorization: Bearer $ADMIN_TOKEN`.

| Endpoint | Auth | Description |
|---|---|---|
| `POST /api/leads` | public | `{name, mobile, city, serviceId, description}`. `201 {leadId, status}`; `409` duplicate; `422` invalid or unknown fields; `429` over 30 per minute |
| `GET /api/dashboard?search=&serviceId=&pages=1,2,...` | public | Providers, quotas and one page of leads each |
| `POST /api/subscribe` | admin | `{providerId}`. `201 {paymentId, status:"pending"}` |
| `POST /api/webhook/payment-success` | signature | Gateway callback for both success and failure |
| `GET /api/admin/overview` | admin | Quotas, pending leads, unsent notifications, payment events |
| `POST /api/admin/generate` | admin | `{count: 1\|10\|20, serviceId?}`, submitted concurrently |
| `POST /api/admin/simulate` | admin | `{providerId, scenario: success\|failure\|duplicate\|invalid_signature}` |
| `POST /api/admin/retry` | admin | Retries pending allocations and unsent notifications |
| `POST /api/admin/providers` | admin | `{providerId, isActive}` or `{emailFailure}` |
| `POST /api/admin/reset` | admin | Clears demo data (the audit log is kept) |
| `GET /api/health`, `GET /api/ready` | public | Process up; database reachable |

## Database design

Schema: [`db/schema.sql`](db/schema.sql). Seed: [`db/seed.sql`](db/seed.sql).

| Table | Role and key constraints |
|---|---|
| `services`, `providers`, `provider_services` | Reference data. `CHECK (quota_used <= monthly_quota)` |
| `allocation_rules` | Mandatory and rotation-pool providers per service, stored as data |
| `rotation_state` | Round-robin cursor per service |
| `leads` | `UNIQUE (mobile, service_id)`; status `allocated` or `pending` with a reason |
| `lead_assignments` | `UNIQUE (lead_id, provider_id)` |
| `notifications` | One per assignment (outbox) |
| `payments`, `payment_events` | `UNIQUE (event_id)`; full event history |
| `audit_log`, `settings`, `rate_limits` | Mutation history, test switches, rate counters |

## Lead distribution and concurrency

Each submission is one transaction:

1. Insert the lead. The unique constraint rejects a duplicate mobile and service, including simultaneous ones.
2. Lock the service's rotation row, then its providers in id order (`FOR UPDATE`). A fixed lock order prevents deadlocks.
3. Take every mandatory provider, then continue round-robin through the pool, skipping inactive or full providers.
4. Write three assignments, consume quota, queue notifications and advance the cursor.

It is all or nothing. If a mandatory provider is unavailable, or too few pool providers are, the lead is saved as `pending` with the reason and nothing is assigned. "Retry" processes pending leads oldest first.

Quota is counted per calendar month in UTC and starts again at zero in a new month. A successful payment also resets the current month's usage, so "total leads" can exceed 10 while the usage since the last reset never does.

## Webhook security and duplicate events

- Headers `x-webhook-timestamp` (Unix seconds) and `x-webhook-signature` = hex `HMAC-SHA256(WEBHOOK_SECRET, "<timestamp>.<raw body>")`. Compared in constant time; timestamps older than 5 minutes are rejected with `401`.
- Body: `{ "eventId", "type": "payment.succeeded" | "payment.failed", "paymentId" }`.
- The payment row is locked, then the event is inserted with `ON CONFLICT (event_id) DO NOTHING`. A repeat returns `200` with `outcome: "duplicate"` and changes nothing.
- A new event id for an already settled payment is `ignored` if it agrees and `409` if it contradicts. Neither resets quota.
- Only this endpoint activates a subscription.

## Notification failure and retry

Email is **simulated**: no real message is sent. Notifications are written in the allocation transaction and delivered after commit, so a failure never loses the lead. Turn on "Make emails fail" in `/test-tools`, submit a lead, turn it off and retry. Retrying only updates notification rows.

## Limitations

- `/dashboard` is public, as the assignment asks for a shared testing dashboard. It shows customer names and mobile numbers, so use test data only.
- Dashboard updates use 2-second polling, which works on any host.
- There are no provider logins yet.
- Rate limiting trusts `x-forwarded-for`, which is only reliable behind a proxy that sets it.
