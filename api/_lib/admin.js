import { getSql } from './db.js';
import { getUserIdFromRequest } from './session.js';
import { can } from '../../src/data/staffRoles.js';

// Resolves the requesting user's own row, but only if they work for Subasti and,
// when `permission` is given, hold that permission (src/data/staffRoles.js).
// Returns null for unauthenticated requests, non-staff and staff without the
// permission alike, so callers can respond with a single 403 either way.
export async function getRequestingAdmin(req, permission) {
  const userId = getUserIdFromRequest(req);
  if (!userId) return null;

  const sql = getSql();
  const rows = await sql`SELECT * FROM users WHERE id = ${userId}`;
  const row = rows[0];
  if (!row || !row.is_admin || row.is_suspended) return null;
  if (permission && !can(row, permission)) return null;
  return row;
}

// May `admin` change `target`'s account (edit, suspend, avatar, business)?
// Changing another staff member also needs the staff permission, and only an
// owner may touch an owner.
export function mayManageAccount(admin, target) {
  if (!target || !target.is_admin) return true;
  if (!can(admin, 'staff')) return false;
  const targetIsOwner = !target.staff_role || target.staff_role === 'owner';
  const adminIsOwner = !admin.staff_role || admin.staff_role === 'owner';
  return !targetIsOwner || adminIsOwner;
}
