import { getSql } from '../_lib/db.js';
import { getRequestingAdmin, mayManageAccount } from '../_lib/admin.js';
import { toOwnBusiness } from '../_lib/business.js';

// Moderation: takes a business label away from an account (someone claiming a
// company that isn't theirs, or a name that misleads), or gives it back.
// The account keeps working as an ordinary one; the cédula jurídica stays
// reserved, so it can't just be claimed again.
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const admin = await getRequestingAdmin(req, 'users_manage');
  if (!admin) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const targetId = String(body.userId || '');
  if (!targetId) {
    return res.status(400).json({ error: 'userId is required' });
  }
  // Staff accounts are changed only by someone who manages staff.
  const guardTarget = (await getSql()`SELECT * FROM users WHERE id::text = ${targetId}`)[0];
  if (guardTarget && !mayManageAccount(admin, guardTarget)) {
    return res.status(403).json({ error: 'STAFF_ACCOUNT' });
  }
  const status = body.restore === true ? 'active' : 'removed';

  const sql = getSql();
  const rows = await sql`UPDATE businesses SET status = ${status}, updated_at = now() WHERE user_id = ${targetId} RETURNING *`;
  if (!rows[0]) {
    return res.status(404).json({ error: 'Business not found' });
  }
  return res.status(200).json({ business: toOwnBusiness(rows[0]) });
}
