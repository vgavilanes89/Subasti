// Giving and taking away staff access. The rules, enforced here for every way
// in (creating a staff account, changing one, removing one):
//   - only people with the 'staff' permission manage staff;
//   - only an owner may make, change or remove an owner;
//   - nobody grants a permission they do not have themselves;
//   - nobody changes their own access, and the last owner cannot be removed.
import { ROLE_KEYS, PERMISSION_KEYS, roleByKey, permissionsOf, can } from '../../src/data/staffRoles.js';

const isOwnerRow = (row) => Boolean(row && row.is_admin) && (!row.staff_role || row.staff_role === 'owner');

// What `admin` asked to give: { role, permissions } or { error }.
export function resolveGrant(admin, role, permissions) {
  if (!can(admin, 'staff')) return { error: 'FORBIDDEN' };
  if (!ROLE_KEYS.includes(role)) return { error: 'INVALID_ROLE' };
  if (role === 'owner' && !isOwnerRow(admin)) return { error: 'OWNER_ONLY' };

  const preset = roleByKey(role).permissions;
  // Owners and operations directors always get their whole set.
  const wanted = role === 'owner' || role === 'operations_director'
    ? preset
    : [...new Set((Array.isArray(permissions) ? permissions : preset).filter((p) => PERMISSION_KEYS.includes(p)))];
  if (role !== 'owner' && wanted.length === 0) return { error: 'NO_PERMISSIONS' };

  const mine = permissionsOf(admin);
  if (wanted.some((p) => !mine.includes(p))) return { error: 'CANNOT_GRANT_MORE_THAN_YOU_HAVE' };
  return { role, permissions: wanted };
}

// What admins keep about a staff member besides their account details. Returns
// { jobTitle, department, startDate, notes } (empty ones as null) or { error }.
export function parseStaffDetails(body) {
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '') || null;
  const rawDate = typeof body.startDate === 'string' ? body.startDate.trim() : '';
  let startDate = null;
  if (rawDate) {
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? new Date(`${rawDate}T00:00:00Z`) : null;
    if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== rawDate) return { error: 'INVALID_START_DATE' };
    startDate = rawDate;
  }
  return { jobTitle: text(body.jobTitle, 100), department: text(body.department, 100), startDate, notes: text(body.notes, 2000) };
}

// The details as the Staff list shows them.
export const staffDetailsOf = (row) => ({
  jobTitle: row.job_title || '',
  department: row.department || '',
  startDate: row.staff_start_date ? new Date(row.staff_start_date).toISOString().slice(0, 10) : '',
  notes: row.staff_notes || '',
});

// May `admin` change or remove `target`'s staff access at all?
export async function checkTarget(sql, admin, target) {
  if (!target) return 'USER_NOT_FOUND';
  if (String(target.id) === String(admin.id)) return 'CANNOT_CHANGE_OWN_ACCESS';
  if (isOwnerRow(target)) {
    if (!isOwnerRow(admin)) return 'OWNER_ONLY';
  }
  return null;
}

// True when `target` is the only active owner left.
export async function isLastOwner(sql, target) {
  if (!isOwnerRow(target)) return false;
  const others = await sql`
    SELECT 1 FROM users
    WHERE is_admin = TRUE AND is_suspended = FALSE AND (staff_role IS NULL OR staff_role = 'owner')
      AND id::text <> ${String(target.id)}
    LIMIT 1
  `;
  return others.length === 0;
}

export async function logStaffEvent(sql, { userId, changedBy, action, role = null, permissions = [] }) {
  await sql`
    INSERT INTO staff_events (user_id, changed_by, action, staff_role, staff_permissions)
    VALUES (${String(userId)}, ${String(changedBy)}, ${action}, ${role}, ${permissions})
  `;
}
