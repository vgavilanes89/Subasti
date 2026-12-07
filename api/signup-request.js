import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { getSql } from './_lib/db.js';
import { createRateLimiter, getClientIp } from './_lib/rateLimit.js';
import { countHit, fingerprint } from './_lib/dbRateLimit.js';
import { botCheckOn, passedBotCheck } from './_lib/botCheck.js';
import { getWhatsappNumber } from './_lib/settings.js';
import { generateReference, findConflict } from './_lib/signupRequests.js';
import { alertAdmins } from './_lib/adminAlerts.js';
import { cleanForeignSignup } from '../src/data/foreignSignup.js';
import { checkPassword } from '../src/lib/passwordPolicy.js';
import { TERMS_VERSION } from '../src/data/legal.js';

// Sign-up for people without a Costa Rican cédula. Nothing here creates an
// account: it records a request. An admin checks the identity document the
// person sends by WhatsApp and approves it (api/admin/signup-requests.js).
//
//   GET ?config=1   { turnstileSiteKey, whatsappNumber }
//   POST            the sign-up fields; answers { reference }

const isRateLimited = createRateLimiter(6, 60 * 1000);
const HOUR = 60 * 60;
const DAY = 24 * HOUR;
const PER_VISITOR_HOUR = 5;
const PER_VISITOR_DAY = 10;
const EVERYONE_DAY = 300; // a day of abuse can't bury the admins
const UNIQUE_VIOLATION = '23505';

export default async function handler(req, res) {
  const sql = getSql();

  if (req.method === 'GET') {
    return res.status(200).json({
      turnstileSiteKey: botCheckOn() ? process.env.TURNSTILE_SITE_KEY : null,
      whatsappNumber: await getWhatsappNumber(sql),
    });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ip = getClientIp(req);
  if (isRateLimited(ip)) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ error: 'Too many requests, please try again shortly' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const cleaned = cleanForeignSignup(body);
  if (cleaned.error) return res.status(400).json({ error: cleaned.error });
  const f = cleaned.value;
  const password = typeof body.password === 'string' ? body.password : '';
  if (!checkPassword(password, { email: f.email, profileName: f.profileName, realName: f.realName, cedula: f.documentNumber }).ok) {
    return res.status(400).json({ error: 'WEAK_PASSWORD' });
  }
  if (body.acceptedTerms !== true) return res.status(400).json({ error: 'TERMS_NOT_ACCEPTED' });

  if (botCheckOn()) {
    const token = typeof body.botToken === 'string' ? body.botToken : '';
    try {
      if (!token || !(await passedBotCheck(token, ip))) return res.status(403).json({ error: 'bot_check_failed' });
    } catch (err) {
      console.error('Bot check unavailable:', err.message);
      return res.status(503).json({ error: 'verification_unavailable' });
    }
  }

  const visitor = fingerprint(ip);
  const hour = await countHit(sql, `signupreq:hour:${visitor}`, HOUR);
  const day = await countHit(sql, `signupreq:day:${visitor}`, DAY);
  if ((hour !== null && hour > PER_VISITOR_HOUR) || (day !== null && day > PER_VISITOR_DAY)) {
    return res.status(429).json({ error: 'request_limit' });
  }
  const everyone = await countHit(sql, 'signupreq:everyone', DAY);
  if (everyone !== null && everyone > EVERYONE_DAY) return res.status(503).json({ error: 'request_limit' });

  try {
    const conflict = await findConflict(sql, f);
    if (conflict) return res.status(409).json({ error: conflict });

    const passwordHash = await bcrypt.hash(password, 10);
    const id = `signupreq_${randomUUID()}`;
    let reference = generateReference();
    for (let attempt = 0; ; attempt += 1) {
      try {
        await sql`
          INSERT INTO signup_requests (id, reference, document_type, document_country, document_number, real_name, profile_name, email,
                                       password_hash, country_code, phone, residence_country, city, terms_version)
          VALUES (${id}, ${reference}, ${f.documentType}, ${f.documentCountry}, ${f.documentNumber}, ${f.realName}, ${f.profileName}, ${f.email},
                  ${passwordHash}, ${f.countryCode}, ${f.phone}, ${f.residenceCountryName}, ${f.city}, ${TERMS_VERSION})`;
        break;
      } catch (err) {
        if (err.code !== UNIQUE_VIOLATION) throw err;
        if (String(err.constraint || err.detail || '').includes('reference') && attempt < 4) {
          reference = generateReference();
          continue;
        }
        return res.status(409).json({ error: 'REQUEST_PENDING' });
      }
    }

    await alertAdmins(sql, {
      key: `signupreq_${id}`,
      title: `Nueva solicitud de cuenta sin cédula: ${f.realName}`,
      body: `${f.realName} (${f.residenceCountryName}) pidió una cuenta con ${f.documentType === 'passport' ? 'pasaporte' : 'otro documento'}. Referencia ${reference}. Revisa su documento (llega por WhatsApp) y apruébala en Solicitudes de registro.`,
      link: '/admin?tab=signups',
      permission: 'signups',
    });
    return res.status(201).json({ reference, whatsappNumber: await getWhatsappNumber(sql) });
  } catch (err) {
    console.error('Could not save sign-up request:', err.message);
    return res.status(500).json({ error: 'Could not send your request' });
  }
}
