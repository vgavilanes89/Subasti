import { randomUUID } from 'crypto';
import { getSql } from '../_lib/db.js';
import { getActiveUserId } from '../_lib/session.js';
import { countHit, fingerprint } from '../_lib/dbRateLimit.js';
import { getClientIp } from '../_lib/rateLimit.js';

// Analytics only, and open to anyone: keep it from being used to fill the database.
const VIEWS_PER_HOUR = 600;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const itemId = typeof body.itemId === 'string' ? body.itemId : '';
  if (!itemId || itemId.length > 100) {
    return res.status(400).json({ error: 'itemId is required' });
  }

  const sql = getSql();
  // Over the limit, or not a real listing: nothing to record, and nobody to tell.
  if ((await countHit(sql, `view:${fingerprint(getClientIp(req))}`, 3600)) > VIEWS_PER_HOUR) return res.status(204).end();
  if (!(await sql`SELECT 1 FROM items WHERE id = ${itemId}`).length) return res.status(204).end();
  const userId = await getActiveUserId(req);
  await sql`
    INSERT INTO item_view_events (id, item_id, user_id)
    VALUES (${`view_${randomUUID()}`}, ${itemId}, ${userId})
  `;
  return res.status(204).end();
}
