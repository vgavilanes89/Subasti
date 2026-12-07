-- Run this once against the same database as 001-034.
-- Staff accounts with roles. is_admin still marks "works for Subasti"; the role
-- and the list of permissions say what each person may do in the admin panel.
ALTER TABLE users ADD COLUMN IF NOT EXISTS staff_role TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS staff_permissions TEXT[] NOT NULL DEFAULT '{}';

-- Everyone who is an admin today keeps full access.
UPDATE users SET staff_role = 'owner' WHERE is_admin = TRUE AND staff_role IS NULL;

-- Who gave or took away staff access, and when.
CREATE TABLE IF NOT EXISTS staff_events (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  action TEXT NOT NULL,
  staff_role TEXT,
  staff_permissions TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS staff_events_user_idx ON staff_events (user_id, created_at DESC)
