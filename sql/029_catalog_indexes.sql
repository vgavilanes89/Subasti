-- Indexes for browsing listings a page at a time (api/_lib/catalog.js).
-- Safe to run before or after the matching code is deployed.
CREATE INDEX IF NOT EXISTS idx_items_browse ON items (created_at DESC) WHERE removed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_items_category ON items (category, sub_category) WHERE removed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_items_auction_end ON items (end_at) WHERE sale_type = 'auc' AND removed_at IS NULL;
