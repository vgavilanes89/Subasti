import { getSql } from '../_lib/db.js';
import { getUserIdFromRequest, clearSessionCookie, createSessionToken, setSessionCookie } from '../_lib/session.js';
import { toPublicUser } from '../_lib/users.js';
import { toPublicBusiness, loadBusiness } from '../_lib/business.js';

// Asked on every page load, signed in or not. Someone who is not signed in is
// a normal answer (null), not an error, so visitors don't see a failed request
// in their browser console.
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const userId = getUserIdFromRequest(req);
  if (!userId) {
    return res.status(200).json(null);
  }

  try {
    const sql = getSql();
    const rows = await sql`SELECT * FROM users WHERE id = ${userId}`;
    if (!rows[0]) {
      return res.status(200).json(null);
    }
    if (rows[0].is_suspended) {
      clearSessionCookie(res);
      return res.status(200).json(null);
    }
    // Called when the app loads, which is the user opening the site — renew.
    setSessionCookie(res, createSessionToken(String(rows[0].id)));
    const business = await loadBusiness(sql, rows[0].id);
    return res.status(200).json({ ...toPublicUser(rows[0]), business: business ? toPublicBusiness(business) : null });
  } catch {
    return res.status(500).json({ error: 'Could not load session' });
  }
}
