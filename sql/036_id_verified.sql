-- When someone's identity was confirmed. Set automatically at sign-up (the
-- cédula was checked against the registry) and when a foreign account is
-- approved after its passport was reviewed, or by an admin who has checked the
-- person. Accounts made before the sign-up check existed start unverified.
-- id_verified_by is the admin's user id, null when it happened automatically.
ALTER TABLE users ADD COLUMN IF NOT EXISTS id_verified_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS id_verified_by TEXT;
