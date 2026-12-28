import { getSql } from '../_lib/db.js';
import { getRequestingAdmin } from '../_lib/admin.js';
import { deleteUnusedImages } from '../_lib/listing.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Only the admin panel calls this today — no seller-facing "delete my
  // listing" UI exists yet, so gate on admin rather than ownership.
  const admin = await getRequestingAdmin(req, 'items_manage');
  if (!admin) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) {
    return res.status(400).json({ error: 'id is required' });
  }

  const sql = getSql();
  const found = await sql`SELECT id, images, video_url FROM items WHERE id = ${id}`;
  if (!found[0]) {
    return res.status(404).json({ error: 'Item not found' });
  }

  // A listing with any history (a sale, bids, chats, offers) is only hidden:
  // orders and disputes still point at it, and its photos are the evidence.
  const referenced = (await sql`
    SELECT 1 FROM orders WHERE item_id = ${id}
    UNION ALL SELECT 1 FROM items WHERE id = ${id} AND bids > 0
    UNION ALL SELECT 1 FROM bid_history WHERE item_id = ${id}
    UNION ALL SELECT 1 FROM message_threads WHERE item_id = ${id}
    UNION ALL SELECT 1 FROM second_chance_offers WHERE item_id = ${id}
    LIMIT 1
  `).length > 0;

  if (referenced) {
    await sql`UPDATE items SET removed_at = now() WHERE id = ${id} AND removed_at IS NULL`;
    await sql`UPDATE second_chance_offers SET status = 'withdrawn', responded_at = now() WHERE item_id = ${id} AND status = 'pending'`;
  } else {
    await sql`DELETE FROM items WHERE id = ${id}`;
    await sql`DELETE FROM favorites WHERE item_id = ${id}`;
    await deleteUnusedImages(sql, [...(Array.isArray(found[0].images) ? found[0].images : []), found[0].video_url]);
  }

  return res.status(200).json({ id, hidden: referenced });
}
