import bcrypt from 'bcryptjs';
import { getSql } from '../_lib/db.js';
import { getRequestingAdmin } from '../_lib/admin.js';
import { resolveGrant, logStaffEvent, parseStaffDetails } from '../_lib/staff.js';
import { can } from '../../src/data/staffRoles.js';
import { parseSignupInput, validateSignupInput, toPublicUser, generateAccountNumber } from '../_lib/users.js';

const UNIQUE_VIOLATION = '23505';
const MAX_ACCOUNT_NUMBER_ATTEMPTS = 5;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const admin = await getRequestingAdmin(req);
  const body = typeof req.body === 'object' && req.body ? req.body : {};
  // Regular accounts need 'users_manage'; staff accounts need 'staff' (checked below).
  if (!admin || (!body.staffRole && !can(admin, 'users_manage'))) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const fields = parseSignupInput(body);
  const validationError = validateSignupInput(fields);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }
  // A staff account (a hire) carries a role; anyone else is a regular account.
  let grant = null;
  if (body.staffRole) {
    grant = resolveGrant(admin, body.staffRole, body.permissions);
    if (grant.error) return res.status(grant.error === 'INVALID_ROLE' || grant.error === 'NO_PERMISSIONS' ? 400 : 403).json({ error: grant.error });
  }
  const isAdmin = Boolean(grant);
  const details = grant ? parseStaffDetails(body) : null;
  if (details && details.error) return res.status(400).json({ error: details.error });

  const sql = getSql();
  const passwordHash = await bcrypt.hash(fields.password, 10);

  let attempt = 0;
  while (attempt < MAX_ACCOUNT_NUMBER_ATTEMPTS) {
    attempt += 1;
    const accountNumber = generateAccountNumber();
    try {
      const rows = await sql`
        INSERT INTO users (account_number, cedula, real_name, profile_name, email, password_hash, country_code, phone, province, city, is_admin, staff_role, staff_permissions)
        VALUES (${accountNumber}, ${fields.cedula}, ${fields.realName}, ${fields.profileName}, ${fields.email}, ${passwordHash}, ${fields.countryCode}, ${fields.phone}, ${fields.province}, ${fields.city}, ${isAdmin},
                ${grant ? grant.role : null}, ${grant ? grant.permissions : []})
        RETURNING *
      `;
      if (details) {
        await sql`
          UPDATE users SET job_title = ${details.jobTitle}, department = ${details.department},
            staff_start_date = ${details.startDate}, staff_notes = ${details.notes}
          WHERE id = ${rows[0].id}`;
      }
      if (grant) await logStaffEvent(sql, { userId: rows[0].id, changedBy: admin.id, action: 'added', role: grant.role, permissions: grant.permissions });
      return res.status(201).json(toPublicUser(rows[0]));
    } catch (err) {
      if (err.code === UNIQUE_VIOLATION) {
        const constraint = err.constraint || '';
        if (constraint.includes('account_number')) {
          continue; // collision on the random account number — retry with a new one
        }
        if (constraint.includes('email')) {
          return res.status(409).json({ error: 'Email is already registered' });
        }
        if (constraint.includes('cedula')) {
          return res.status(409).json({ error: 'Cédula is already registered' });
        }
        if (constraint.includes('profile_name')) {
          return res.status(409).json({ error: 'Profile name is already taken' });
        }
        return res.status(409).json({ error: 'Account already exists' });
      }
      throw err;
    }
  }
  return res.status(500).json({ error: 'Could not generate a unique account number' });
}
