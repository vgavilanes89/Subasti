import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { getSql } from '../_lib/db.js';
import { createRateLimiter, getClientIp } from '../_lib/rateLimit.js';
import { createSessionToken, setSessionCookie } from '../_lib/session.js';
import { parseSignupInput, validateSignupInput, toPublicUser, generateAccountNumber } from '../_lib/users.js';
import { verifiedNameFor } from '../_lib/cedulaToken.js';
import { matchesBusinessName } from '../_lib/business.js';
import { TERMS_VERSION } from '../../src/data/legal.js';
import { confirmationOn, sendConfirmationEmail } from '../_lib/emailConfirm.js';

const RATE_LIMIT = 10; // requests
const RATE_WINDOW_MS = 60 * 1000;
const isRateLimited = createRateLimiter(RATE_LIMIT, RATE_WINDOW_MS);

const UNIQUE_VIOLATION = '23505';
const MAX_ACCOUNT_NUMBER_ATTEMPTS = 5;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (isRateLimited(getClientIp(req))) {
    res.setHeader('Retry-After', String(RATE_WINDOW_MS / 1000));
    return res.status(429).json({ error: 'Too many requests, please try again shortly' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const fields = parseSignupInput(body);
  // No account without a cédula that returned a name. The name comes from that
  // lookup (inside the signed proof), not from what the browser sends.
  const verifiedName = verifiedNameFor(body.verificationToken, fields.cedula);
  if (!verifiedName) {
    return res.status(400).json({ error: 'CEDULA_NOT_VERIFIED' });
  }
  fields.realName = verifiedName;
  const validationError = validateSignupInput(fields);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }
  // No account without agreeing to the Terms and Privacy Policy.
  if (body.acceptedTerms !== true) {
    return res.status(400).json({ error: 'TERMS_NOT_ACCEPTED' });
  }

  try {
    const sql = getSql();
    if (await matchesBusinessName(sql, fields.profileName)) {
      return res.status(409).json({ error: 'Profile name is already taken' });
    }
    const passwordHash = await bcrypt.hash(fields.password, 10);

    let attempt = 0;
    while (attempt < MAX_ACCOUNT_NUMBER_ATTEMPTS) {
      attempt += 1;
      const accountNumber = generateAccountNumber();
      try {
        const rows = await sql`
          INSERT INTO users (account_number, cedula, real_name, profile_name, email, password_hash, country_code, phone, province, city)
          VALUES (${accountNumber}, ${fields.cedula}, ${fields.realName}, ${fields.profileName}, ${fields.email}, ${passwordHash}, ${fields.countryCode}, ${fields.phone}, ${fields.province}, ${fields.city})
          RETURNING *
        `;
        const user = toPublicUser(rows[0]);
        // Evidence of consent. Never lose a new account over it (e.g. before the
        // columns exist, see sql/024_terms_acceptance.sql).
        await sql`UPDATE users SET terms_accepted_at = now(), terms_version = ${TERMS_VERSION} WHERE id = ${rows[0].id}`
          .catch((err) => console.error('Could not record terms acceptance:', err.message));
        // The cédula was checked against the registry above, so the identity is
        // confirmed. Same care: never lose an account over it.
        await sql`UPDATE users SET id_verified_at = now() WHERE id = ${rows[0].id}`
          .then(() => { user.idVerified = true; })
          .catch((err) => console.error('Could not record identity check:', err.message));
        if (confirmationOn()) {
          // The account is made either way; the banner offers to send the link again.
          try {
            await sql`UPDATE users SET email_confirm_required = TRUE WHERE id = ${rows[0].id}`;
            user.emailUnconfirmed = true;
            await sendConfirmationEmail(rows[0]);
          } catch (err) {
            console.error('Could not start email confirmation:', err.message);
          }
        }
        setSessionCookie(res, createSessionToken(user.id));
        await sql`INSERT INTO login_events (id, user_id) VALUES (${`login_${randomUUID()}`}, ${user.id})`;
        return res.status(201).json(user);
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
  } catch {
    return res.status(500).json({ error: 'Could not create account' });
  }
}
