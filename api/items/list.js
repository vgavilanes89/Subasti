import { getSql } from '../_lib/db.js';
import { toPublicItem } from '../_lib/items.js';
import { catalogPage, itemsByIds } from '../_lib/catalog.js';
import { getActiveUserId } from '../_lib/session.js';

const MAX_OWN = 500;

// Listings, in three shapes (see src/api/items.js):
//   ?q=&cat=&sub=&seller=&sort=&page=   a page of what can be bought now (cached briefly)
//   ?ids=a,b,c                          those listings, whatever their state (a cart, favorites)
//   ?mine=1                             everything the signed-in seller has listed
// The first two are small "card" listings, the same for everyone, and never
// carry a reserve price. Only the seller's own list does.
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const sql = getSql();
  const { mine, ids } = req.query;

  if (mine) {
    res.setHeader('Cache-Control', 'private, no-store');
    const userId = await getActiveUserId(req);
    if (!userId) return res.status(401).json({ error: 'Not authenticated' });
    const rows = await sql`SELECT * FROM items WHERE seller_id = ${userId} AND removed_at IS NULL ORDER BY created_at DESC LIMIT ${MAX_OWN}`;
    return res.status(200).json({ items: rows.map((row) => toPublicItem(row, { includeReserve: true })) });
  }

  if (typeof ids === 'string') {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ items: await itemsByIds(sql, ids) });
  }

  // The same page for every visitor, so the host may keep it for a few seconds.
  // Bids on a listing's own page are always live.
  res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=30');
  return res.status(200).json(await catalogPage(sql, req.query));
}
