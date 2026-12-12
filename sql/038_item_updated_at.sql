-- When a listing's details were last edited, by its seller or by staff. Bids, sales
-- and stock changes don't count. Empty = not edited since this was added.
ALTER TABLE items ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;
