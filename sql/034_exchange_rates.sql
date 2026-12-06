-- Run this once against the same database as 001-033.
-- Everything is charged in colones. Prices listed in dollars are converted at
-- the average of the last 3 days' reference rate, kept here one row per day
-- (fetched from Hacienda, which republishes the BCCR's rate).
CREATE TABLE IF NOT EXISTS exchange_rates (
  day DATE PRIMARY KEY,
  buy NUMERIC NOT NULL,
  sell NUMERIC NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- An order converted from dollars keeps what the seller listed and the rate
-- used, next to the colones it was charged in. Null for orders never converted.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS listed_amount NUMERIC;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS listed_shipping NUMERIC;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS listed_currency TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS exchange_rate NUMERIC;
