import { getSql } from '../_lib/db.js';
import { getRequestingAdmin } from '../_lib/admin.js';
import { toPublicThread, generateThreadId, SUPPORT_ITEM } from '../_lib/messages.js';

// Support threads reuse the seller/buyer plumbing (unread tracking, ChatPanel's
// rendering): the team is the seller side and the user the buyer side, with a
// fixed itemId so there is one ongoing thread per user, shared by all staff.

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const admin = await getRequestingAdmin(req, 'messages');
  if (!admin) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId : '';
  if (!targetUserId) {
    return res.status(400).json({ error: 'targetUserId is required' });
  }

  const sql = getSql();
  const existing = await sql`SELECT * FROM message_threads WHERE item_id = ${SUPPORT_ITEM} AND buyer_id = ${targetUserId}`;
  let row = existing[0];
  if (!row) {
    const id = generateThreadId();
    const inserted = await sql`
      INSERT INTO message_threads (id, item_id, item_title, seller_id, buyer_id)
      VALUES (${id}, ${SUPPORT_ITEM}, 'Subasti Support', ${String(admin.id)}, ${targetUserId})
      ON CONFLICT (item_id, buyer_id) DO NOTHING
      RETURNING *
    `;
    row = inserted[0] || (await sql`SELECT * FROM message_threads WHERE item_id = ${SUPPORT_ITEM} AND buyer_id = ${targetUserId}`)[0];
  }

  // With its history: a colleague may already have been talking to this person.
  const messages = await sql`SELECT * FROM thread_messages WHERE thread_id = ${row.id} ORDER BY created_at ASC`;
  return res.status(200).json(toPublicThread(row, messages, String(admin.id)));
}
