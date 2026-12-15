-- When a listing's current run began, if it has been relisted after an auction
-- ended without a sale. Orders from before that belong to the earlier run.
ALTER TABLE items ADD COLUMN IF NOT EXISTS relisted_at TIMESTAMPTZ;
