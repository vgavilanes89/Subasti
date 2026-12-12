import { getSql } from '../_lib/db.js';
import { getActiveUserId } from '../_lib/session.js';
import { toPublicThread, isSupportStaff, SUPPORT_ITEM } from '../_lib/messages.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const userId = await getActiveUserId(req);
  if (!userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  const sql = getSql();
  const staff = await isSupportStaff(sql, userId);
  const threads = await sql`
    SELECT * FROM message_threads
    WHERE buyer_id = ${userId}
       OR (seller_id = ${userId} AND item_id IS DISTINCT FROM ${SUPPORT_ITEM})
       OR (${staff}::boolean AND item_id = ${SUPPORT_ITEM})
  `;
  if (threads.length === 0) {
    return res.status(200).json([]);
  }

  const threadIds = threads.map((t) => t.id);
  const messages = await sql`
    SELECT * FROM thread_messages WHERE thread_id = ANY(${threadIds}) ORDER BY created_at ASC
  `;
  const byThread = new Map();
  for (const m of messages) {
    if (!byThread.has(m.thread_id)) byThread.set(m.thread_id, []);
    byThread.get(m.thread_id).push(m);
  }

  const result = threads
    .map((t) => toPublicThread(t, byThread.get(t.id) || [], userId))
    .sort((a, b) => b.lastMessageAt - a.lastMessageAt);

  return res.status(200).json(result);
}
