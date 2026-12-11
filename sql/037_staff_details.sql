-- Details admins keep about the people who work for Subasti. Visible only in
-- Admin -> Staff (to those who manage staff); never in the public profile, in
-- the person's own account data, or in the general user list.
ALTER TABLE users ADD COLUMN IF NOT EXISTS job_title TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS department TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS staff_start_date DATE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS staff_notes TEXT;
