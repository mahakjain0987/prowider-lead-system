-- Idempotent: safe to run on every start. Never drops or overwrites existing data.
CREATE TABLE IF NOT EXISTS services (
  id   int PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS providers (
  id                  int PRIMARY KEY,
  name                text NOT NULL UNIQUE,
  monthly_quota       int  NOT NULL DEFAULT 10 CHECK (monthly_quota >= 0),
  quota_used          int  NOT NULL DEFAULT 0,
  quota_period        text NOT NULL DEFAULT '',          -- 'YYYY-MM' (UTC) that quota_used belongs to
  is_active           boolean NOT NULL DEFAULT true,
  subscription_status text NOT NULL DEFAULT 'none'
    CHECK (subscription_status IN ('none','pending','active','payment_failed')),
  CONSTRAINT quota_not_exceeded CHECK (quota_used >= 0 AND quota_used <= monthly_quota)
);

CREATE TABLE IF NOT EXISTS provider_services (
  provider_id int NOT NULL REFERENCES providers(id),
  service_id  int NOT NULL REFERENCES services(id),
  PRIMARY KEY (provider_id, service_id)
);

CREATE TABLE IF NOT EXISTS allocation_rules (
  service_id  int NOT NULL,
  provider_id int NOT NULL,
  rule_type   text NOT NULL CHECK (rule_type IN ('mandatory','pool')),
  PRIMARY KEY (service_id, provider_id),
  FOREIGN KEY (provider_id, service_id) REFERENCES provider_services(provider_id, service_id)
);

-- Round-robin cursor: id of the last pool provider picked for a service.
CREATE TABLE IF NOT EXISTS rotation_state (
  service_id       int PRIMARY KEY REFERENCES services(id),
  last_provider_id int NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS leads (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_name  text NOT NULL,
  mobile         text NOT NULL CHECK (mobile ~ '^[0-9]{10}$'),
  city           text NOT NULL,
  service_id     int  NOT NULL REFERENCES services(id),
  description    text NOT NULL,
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('allocated','pending')),
  pending_reason text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leads_mobile_service_unique UNIQUE (mobile, service_id)
);
CREATE INDEX IF NOT EXISTS leads_pending_idx ON leads (id) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS lead_assignments (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lead_id     bigint NOT NULL REFERENCES leads(id),
  provider_id int    NOT NULL REFERENCES providers(id),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assignment_unique UNIQUE (lead_id, provider_id)
);
CREATE INDEX IF NOT EXISTS assignments_provider_idx ON lead_assignments (provider_id, assigned_at DESC);

-- Outbox: written in the same transaction as the assignment, delivered after commit.
CREATE TABLE IF NOT EXISTS notifications (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  assignment_id bigint NOT NULL UNIQUE REFERENCES lead_assignments(id),
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','failed')),
  attempts      int  NOT NULL DEFAULT 0,
  last_error    text,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_unsent_idx ON notifications (id) WHERE status <> 'sent';

CREATE TABLE IF NOT EXISTS payments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id int  NOT NULL REFERENCES providers(id),
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_provider_idx ON payments (provider_id);

CREATE TABLE IF NOT EXISTS payment_events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id    text NOT NULL UNIQUE,
  payment_id  uuid NOT NULL REFERENCES payments(id),
  type        text NOT NULL,
  outcome     text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_events_payment_idx ON payment_events (payment_id);

CREATE TABLE IF NOT EXISTS audit_log (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  action     text  NOT NULL,
  details    jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key   text PRIMARY KEY,
  value text NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key          text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  hits         int NOT NULL
);
