-- Run this once against the same database as 001-032.
-- Paying sellers by bank transfer through ONVO (Customer Payouts).
--
-- A payout row now has a life: 'pending' while ONVO's transfer is in progress,
-- 'paid' once the bank confirms it, 'failed' if it was rejected (the money then
-- counts as owed to the seller again). Rows recorded by hand are 'paid'.
ALTER TABLE payouts ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'paid';
-- What Subasti kept from this settlement. A seller's balance is reduced by
-- amount + commission, so the rate in force at the time is what counts.
ALTER TABLE payouts ADD COLUMN IF NOT EXISTS commission NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE payouts ADD COLUMN IF NOT EXISTS onvo_batch_id TEXT;
ALTER TABLE payouts ADD COLUMN IF NOT EXISTS onvo_transaction_id TEXT;
-- The fee ONVO charged Subasti for the transfer (the seller is not charged it).
ALTER TABLE payouts ADD COLUMN IF NOT EXISTS onvo_fee NUMERIC;
ALTER TABLE payouts ADD COLUMN IF NOT EXISTS failure_reason TEXT;

-- At most one transfer in flight per seller and currency, so a double click
-- (or two admins) can never pay the same balance twice.
CREATE UNIQUE INDEX IF NOT EXISTS payouts_one_pending
  ON payouts (seller_id, currency) WHERE status = 'pending';

-- ONVO needs the identification of whoever owns the destination account.
-- holder_id_type: '0' cédula, '1' DIMEX, '3' cédula jurídica, '6' foreign document.
ALTER TABLE seller_payout_accounts ADD COLUMN IF NOT EXISTS holder_id_type TEXT;
ALTER TABLE seller_payout_accounts ADD COLUMN IF NOT EXISTS holder_id_number TEXT;
