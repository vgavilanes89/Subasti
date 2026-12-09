import { randomBytes } from 'crypto';
import { sendEmail, escapeHtml } from './notify.js';
import { matchesBusinessName } from './business.js';
import { generateAccountNumber } from './users.js';
import { confirmationOn, sendConfirmationEmail } from './emailConfirm.js';

// Someone without a Costa Rican cédula asks for an account; an admin checks the
// identity document they send, then approves. Only approval creates the account.

const REFERENCE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
export function generateReference() {
  const bytes = randomBytes(6);
  return `SUB-ID-${[...bytes].map((b) => REFERENCE_ALPHABET[b % REFERENCE_ALPHABET.length]).join('')}`;
}

// What is already taken, in the accounts and in other waiting requests.
// Returns a code, or null if nothing is in the way. `exceptId` skips one request.
export async function findConflict(sql, f, { exceptId = '' } = {}) {
  const email = f.email.toLowerCase();
  if ((await sql`SELECT 1 FROM users WHERE lower(email) = ${email} LIMIT 1`)[0]) return 'EMAIL_TAKEN';
  if ((await sql`SELECT 1 FROM users WHERE lower(profile_name) = ${f.profileName.toLowerCase()} LIMIT 1`)[0]) return 'PROFILE_NAME_TAKEN';
  if (await matchesBusinessName(sql, f.profileName)) return 'PROFILE_NAME_TAKEN';
  if ((await sql`SELECT 1 FROM users WHERE cedula = ${f.cedula} LIMIT 1`)[0]) return 'DOCUMENT_REGISTERED';
  const waiting = await sql`
    SELECT lower(email) AS email, lower(profile_name) AS profile_name, document_country, document_number FROM signup_requests
    WHERE status = 'pending' AND id <> ${exceptId}`;
  for (const r of waiting) {
    if (r.email === email) return 'REQUEST_PENDING';
    if (r.profile_name === f.profileName.toLowerCase()) return 'PROFILE_NAME_TAKEN';
    if (r.document_country === f.documentCountry && r.document_number === f.documentNumber) return 'REQUEST_PENDING';
  }
  return null;
}

export const toAdminRequest = (row) => ({
  id: row.id,
  reference: row.reference,
  status: row.status,
  documentType: row.document_type,
  documentCountry: row.document_country,
  documentNumber: row.document_number,
  realName: row.real_name,
  profileName: row.profile_name,
  email: row.email,
  countryCode: row.country_code,
  phone: row.phone,
  residenceCountry: row.residence_country,
  city: row.city,
  userId: row.user_id || null,
  decisionNote: row.decision_note || null,
  createdAt: new Date(row.created_at).getTime(),
  decidedAt: row.decided_at ? new Date(row.decided_at).getTime() : null,
});

const UNIQUE_VIOLATION = '23505';
const appUrl = () => process.env.APP_URL || 'https://subasti.com';

// Makes the account from an approved request. Returns the new user row.
export async function createAccountFromRequest(sql, row) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const rows = await sql`
        INSERT INTO users (account_number, cedula, real_name, profile_name, email, password_hash, country_code, phone, province, city)
        VALUES (${generateAccountNumber()}, ${`EXT-${row.document_country}-${row.document_number}`}, ${row.real_name}, ${row.profile_name}, ${row.email},
                ${row.password_hash}, ${row.country_code}, ${row.phone}, ${row.residence_country}, ${row.city})
        RETURNING *`;
      // Approval means an admin reviewed the passport or document.
      await sql`UPDATE users SET id_verified_at = now() WHERE id = ${rows[0].id}`
        .catch((err) => console.error('Could not record identity check:', err.message));
      return rows[0];
    } catch (err) {
      if (err.code === UNIQUE_VIOLATION && String(err.constraint || '').includes('account_number')) continue;
      throw err;
    }
  }
  throw new Error('Could not generate a unique account number');
}

// Evidence of consent and the email link, like a normal sign-up. Never throws.
export async function finishNewAccount(sql, user, request) {
  await sql`UPDATE users SET terms_accepted_at = ${request.created_at}, terms_version = ${request.terms_version} WHERE id = ${user.id}`
    .catch((err) => console.error('Could not record terms acceptance:', err.message));
  if (confirmationOn()) {
    try {
      await sql`UPDATE users SET email_confirm_required = TRUE WHERE id = ${user.id}`;
      await sendConfirmationEmail(user);
    } catch (err) {
      console.error('Could not start email confirmation:', err.message);
    }
  }
}

export async function emailApproved(row) {
  const name = escapeHtml(row.real_name);
  await sendEmail({
    to: row.email,
    subject: 'Tu cuenta de Subasti está lista / Your Subasti account is ready',
    html: `
      <p>Hola ${name},</p>
      <p>Verificamos tu documento y tu cuenta de Subasti ya está activa. Inicia sesión con tu correo y la contraseña que elegiste:</p>
      <p><a href="${appUrl()}/login">Iniciar sesión</a></p>
      <hr />
      <p>Hi ${name},</p>
      <p>We checked your document and your Subasti account is now active. Log in with your email and the password you chose:</p>
      <p><a href="${appUrl()}/login">Log in</a></p>
      <p>— Subasti</p>
    `,
  });
}

export async function emailRejected(row, note) {
  const name = escapeHtml(row.real_name);
  const why = note ? `<p>${escapeHtml(note)}</p>` : '';
  await sendEmail({
    to: row.email,
    subject: 'Tu solicitud de cuenta en Subasti / Your Subasti account request',
    html: `
      <p>Hola ${name},</p>
      <p>No pudimos verificar tu identidad con la información enviada, así que no creamos tu cuenta.</p>
      ${why}
      <p>Puedes enviar una nueva solicitud en ${appUrl()}/signup con datos que coincidan con tu documento.</p>
      <hr />
      <p>Hi ${name},</p>
      <p>We couldn't verify your identity with the information sent, so we haven't created your account.</p>
      ${why}
      <p>You can send a new request at ${appUrl()}/signup with details that match your document.</p>
      <p>— Subasti</p>
    `,
  });
}
