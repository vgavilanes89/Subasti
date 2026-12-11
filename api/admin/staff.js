// Staff accounts (admin panel → Staff). Needs the 'staff' permission.
//   GET                              -> { staff: [...], events: [...] }
//   POST { action: 'set', userId | email, role, permissions }
//        gives an existing account staff access, or changes it
//   POST { action: 'remove', userId } -> takes staff access away (the account stays)
//   POST { action: 'details', userId, jobTitle, department, startDate, notes }
//        the details kept about a staff member
// New people are created with api/admin/create-user (staffRole, permissions).
import { getSql } from '../_lib/db.js';
import { getRequestingAdmin } from '../_lib/admin.js';
import { toPublicUser } from '../_lib/users.js';
import { resolveGrant, checkTarget, isLastOwner, logStaffEvent, parseStaffDetails, staffDetailsOf } from '../_lib/staff.js';
import { createNotification } from '../_lib/notify.js';
import { roleByKey } from '../../src/data/staffRoles.js';

const listStaff = async (sql) => {
  const staff = await sql`SELECT * FROM users WHERE is_admin = TRUE ORDER BY created_at ASC`;
  const events = await sql`
    SELECT e.*, u.profile_name AS user_name, c.profile_name AS changed_by_name
    FROM staff_events e
    LEFT JOIN users u ON u.id::text = e.user_id
    LEFT JOIN users c ON c.id::text = e.changed_by
    ORDER BY e.created_at DESC LIMIT 50
  `;
  return {
    staff: staff.map((row) => ({ ...toPublicUser(row), ...staffDetailsOf(row) })),
    events: events.map((e) => ({
      id: String(e.id),
      userId: e.user_id,
      userName: e.user_name || null,
      changedBy: e.changed_by,
      changedByName: e.changed_by_name || null,
      action: e.action,
      staffRole: e.staff_role,
      permissions: e.staff_permissions || [],
      createdAt: new Date(e.created_at).getTime(),
    })),
  };
};

export default async function handler(req, res) {
  const admin = await getRequestingAdmin(req, 'staff');
  if (!admin) return res.status(403).json({ error: 'Forbidden' });
  const sql = getSql();

  if (req.method === 'GET') return res.status(200).json(await listStaff(sql));
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  let target = null;
  if (body.userId) {
    target = (await sql`SELECT * FROM users WHERE id::text = ${String(body.userId)}`)[0] || null;
  } else if (typeof body.email === 'string' && body.email.trim()) {
    target = (await sql`SELECT * FROM users WHERE lower(email) = ${body.email.trim().toLowerCase()}`)[0] || null;
  }
  // Details (job title, department, start date, notes) may be edited on
  // yourself too; only the owner rule applies, since they are not access.
  if (body.action === 'details') {
    if (!target) return res.status(404).json({ error: 'USER_NOT_FOUND' });
    if (!target.is_admin) return res.status(409).json({ error: 'NOT_STAFF' });
    const ownerRow = !target.staff_role || target.staff_role === 'owner';
    const adminIsOwner = !admin.staff_role || admin.staff_role === 'owner';
    if (ownerRow && !adminIsOwner) return res.status(403).json({ error: 'OWNER_ONLY' });
    const details = parseStaffDetails(body);
    if (details.error) return res.status(400).json({ error: details.error });
    await sql`
      UPDATE users SET job_title = ${details.jobTitle}, department = ${details.department},
        staff_start_date = ${details.startDate}, staff_notes = ${details.notes}
      WHERE id = ${target.id}`;
    return res.status(200).json(await listStaff(sql));
  }

  const targetProblem = await checkTarget(sql, admin, target);
  if (targetProblem) return res.status(targetProblem === 'USER_NOT_FOUND' ? 404 : 403).json({ error: targetProblem });

  if (body.action === 'set') {
    if (target.is_suspended) return res.status(409).json({ error: 'USER_SUSPENDED' });
    const grant = resolveGrant(admin, body.role, body.permissions);
    if (grant.error) return res.status(grant.error === 'FORBIDDEN' || grant.error === 'OWNER_ONLY' || grant.error === 'CANNOT_GRANT_MORE_THAN_YOU_HAVE' ? 403 : 400).json({ error: grant.error });
    if (grant.role !== 'owner' && await isLastOwner(sql, target)) return res.status(409).json({ error: 'LAST_OWNER' });
    const wasStaff = Boolean(target.is_admin);
    await sql`
      UPDATE users SET is_admin = TRUE, staff_role = ${grant.role}, staff_permissions = ${grant.permissions}
      WHERE id = ${target.id}
    `;
    await logStaffEvent(sql, { userId: target.id, changedBy: admin.id, action: wasStaff ? 'changed' : 'added', role: grant.role, permissions: grant.permissions });
    if (!wasStaff) {
      const role = roleByKey(grant.role);
      await createNotification({
        sql,
        id: `notif_staff_${target.id}_${Date.now()}`,
        userId: String(target.id),
        type: 'account',
        title: 'Ahora eres parte del equipo de Subasti',
        body: `Tu cuenta tiene acceso al panel de administración como ${role.label.es}.`,
        link: '/admin',
        email: target.email,
        name: target.real_name || target.profile_name,
      }).catch(() => {});
    }
    return res.status(200).json(await listStaff(sql));
  }

  if (body.action === 'remove') {
    if (!target.is_admin) return res.status(409).json({ error: 'NOT_STAFF' });
    if (await isLastOwner(sql, target)) return res.status(409).json({ error: 'LAST_OWNER' });
    await sql`UPDATE users SET is_admin = FALSE, staff_role = NULL, staff_permissions = '{}' WHERE id = ${target.id}`;
    await logStaffEvent(sql, { userId: target.id, changedBy: admin.id, action: 'removed' });
    return res.status(200).json(await listStaff(sql));
  }

  return res.status(400).json({ error: 'INVALID_REQUEST' });
}
