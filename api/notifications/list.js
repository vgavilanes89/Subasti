import { getSql } from '../_lib/db.js';
import { getActiveUserId } from '../_lib/session.js';
import { runDueTasksSometimes } from '../_lib/sweeps.js';

const LIMIT = 50;

// Clients poll this endpoint every ~15s, so it also triggers work that has
// fallen due (api/_lib/sweeps.js).

function toPublicNotification(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link,
    read: !!row.read_at,
    createdAt: new Date(row.created_at).getTime(),
  };
}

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
  await runDueTasksSometimes(sql);
  const rows = await sql`
    SELECT * FROM notifications WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT ${LIMIT}
  `;
  return res.status(200).json(rows.map(toPublicNotification));
}
