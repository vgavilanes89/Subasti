import { getSql } from '../_lib/db.js';
import { getRequestingAdmin } from '../_lib/admin.js';
import { can } from '../../src/data/staffRoles.js';
import { getWhatsappNumber, setWhatsappNumber } from '../_lib/settings.js';
import {
  findConflict, toAdminRequest, createAccountFromRequest, finishNewAccount, emailApproved, emailRejected,
} from '../_lib/signupRequests.js';

// Admin: sign-up requests from people without a Costa Rican cédula. The identity
// document arrives by WhatsApp; the admin checks it against the request, then
// approves (which creates the account) or rejects.
//
//   GET                                     { whatsappNumber, requests: [...] }
//   POST {action:'setWhatsapp', number}     where people send their document
//   POST {action:'approve', id}             creates the account
//   POST {action:'reject', id, note?}

async function list(sql) {
  const rows = await sql`
    SELECT * FROM signup_requests
    ORDER BY (status = 'pending') DESC, COALESCE(decided_at, created_at) DESC
    LIMIT 100`;
  return rows.map(toAdminRequest);
}

const state = async (sql) => ({ whatsappNumber: await getWhatsappNumber(sql), requests: await list(sql) });

export default async function handler(req, res) {
  const admin = await getRequestingAdmin(req);
  if (!admin) return res.status(403).json({ error: 'Forbidden' });
  // The WhatsApp number is a site setting; the requests need 'signups'.
  const isSetWhatsapp = req.method === 'POST' && req.body && req.body.action === 'setWhatsapp';
  if (!can(admin, isSetWhatsapp ? 'settings' : 'signups')) return res.status(403).json({ error: 'Forbidden' });
  const sql = getSql();

  if (req.method === 'GET') return res.status(200).json(await state(sql));
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};

  if (body.action === 'setWhatsapp') {
    const digits = String(body.number ?? '').replace(/[\s+()-]/g, '');
    if (!/^\d{8,15}$/.test(digits)) return res.status(400).json({ error: 'INVALID_WHATSAPP_NUMBER' });
    await setWhatsappNumber(sql, digits);
    return res.status(200).json(await state(sql));
  }

  const id = String(body.id || '');
  if (body.action === 'approve' || body.action === 'reject') {
    const adminId = String(admin.id);
    if (body.action === 'reject') {
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
      const rows = await sql`
        UPDATE signup_requests SET status = 'rejected', decision_note = ${note || null}, decided_by = ${adminId}, decided_at = now()
        WHERE id = ${id} AND status = 'pending' RETURNING *`;
      if (!rows[0]) return res.status(404).json({ error: 'REQUEST_NOT_PENDING' });
      await emailRejected(rows[0], note).catch((err) => console.error('Could not email the rejection:', err.message));
      return res.status(200).json(await state(sql));
    }

    // Claim it first, so two admins can't both approve the same request.
    const claimed = (await sql`
      UPDATE signup_requests SET status = 'approved', decided_by = ${adminId}, decided_at = now()
      WHERE id = ${id} AND status = 'pending' RETURNING *`)[0];
    if (!claimed) return res.status(404).json({ error: 'REQUEST_NOT_PENDING' });
    try {
      const conflict = await findConflict(sql, {
        email: claimed.email, profileName: claimed.profile_name, cedula: `EXT-${claimed.document_country}-${claimed.document_number}`,
        documentCountry: claimed.document_country, documentNumber: claimed.document_number,
      }, { exceptId: claimed.id });
      // Another waiting request isn't in the way of this one; only real accounts are.
      if (conflict && conflict !== 'REQUEST_PENDING') {
        await sql`UPDATE signup_requests SET status = 'pending', decided_by = NULL, decided_at = NULL WHERE id = ${id}`;
        return res.status(409).json({ error: conflict });
      }
      const user = await createAccountFromRequest(sql, claimed);
      await sql`UPDATE signup_requests SET user_id = ${String(user.id)} WHERE id = ${id}`;
      await finishNewAccount(sql, user, claimed);
      await emailApproved(claimed).catch((err) => console.error('Could not email the approval:', err.message));
    } catch (err) {
      console.error('Could not approve sign-up request:', err.message);
      await sql`UPDATE signup_requests SET status = 'pending', decided_by = NULL, decided_at = NULL WHERE id = ${id}`.catch(() => {});
      return res.status(500).json({ error: 'Could not create the account' });
    }
    return res.status(200).json(await state(sql));
  }

  return res.status(400).json({ error: 'INVALID_REQUEST' });
}
