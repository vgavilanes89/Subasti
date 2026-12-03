import { getSql } from '../_lib/db.js';
import { getUserIdFromRequest, clearSessionCookie, createSessionToken, setSessionCookie } from '../_lib/session.js';
import { toPublicUser } from '../_lib/users.js';
import { toPublicBusiness, loadBusiness } from '../_lib/business.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const userId = getUserIdFromRequest(req);
  if (!userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  try {
    const sql = getSql();
    const rows = await sql`SELECT * FROM users WHERE id = ${userId}`;
    if (!rows[0]) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    if (rows[0].is_suspended) {
      clearSessionCookie(res);
      return res.status(401).json({ error: 'Not authenticated' });
    }
    // Called when the app loads, which is the user opening the site — renew.
    setSessionCookie(res, createSessionToken(String(rows[0].id)));
    const business = await loadBusiness(sql, rows[0].id);
    return res.status(200).json({ ...toPublicUser(rows[0]), business: business ? toPublicBusiness(business) : null });
  } catch {
    return res.status(500).json({ error: 'Could not load session' });
  }
}
