-- Business accounts: a person (user_id) who also sells as a registered company.
-- The company's name comes from the national registry (looked up by cédula
-- jurídica); the person chooses the name shown and writes the description.
-- status 'removed' is a moderator taking the label away: the row stays, so the
-- same cédula jurídica can't simply be claimed again.
CREATE TABLE IF NOT EXISTS businesses (
  user_id TEXT PRIMARY KEY,
  cedula_juridica TEXT NOT NULL UNIQUE,
  legal_name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  description TEXT,
  website TEXT,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
