-- Who last edited a listing's details: the seller or a staff member. Shown in the admin list.
ALTER TABLE items ADD COLUMN IF NOT EXISTS updated_by TEXT;
