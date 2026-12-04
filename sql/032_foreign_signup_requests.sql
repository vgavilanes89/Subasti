-- People without a Costa Rican cédula ask for an account here. An admin checks the
-- identity document they send (by WhatsApp), then approves, and only then is the
-- account created from this row. Run once: node scripts/run-migration.js sql/032_foreign_signup_requests.sql

CREATE TABLE IF NOT EXISTS signup_requests (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending',
  document_type TEXT NOT NULL,
  document_country TEXT NOT NULL,
  document_number TEXT NOT NULL,
  real_name TEXT NOT NULL,
  profile_name TEXT NOT NULL,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  country_code TEXT NOT NULL,
  phone TEXT NOT NULL,
  residence_country TEXT NOT NULL,
  city TEXT NOT NULL,
  terms_version TEXT,
  user_id TEXT,
  decision_note TEXT,
  decided_by TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS signup_requests_status_idx ON signup_requests (status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS signup_requests_pending_email ON signup_requests (lower(email)) WHERE status = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS signup_requests_pending_profile ON signup_requests (lower(profile_name)) WHERE status = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS signup_requests_pending_document ON signup_requests (document_country, document_number) WHERE status = 'pending';
