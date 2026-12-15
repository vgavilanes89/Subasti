-- One winner's order per auction and buyer, but only while it counts: a buyer
-- whose order fell through (cancelled, refunded) must be able to win the same
-- listing again after it is relisted. Run this AFTER the code that no longer
-- names the old index in ON CONFLICT has been deployed.
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_auction_won_live
ON orders(item_id, buyer_id)
WHERE order_type = 'auction_won' AND status NOT IN ('cancelled', 'refunded');

DROP INDEX IF EXISTS idx_orders_auction_won_unique;
