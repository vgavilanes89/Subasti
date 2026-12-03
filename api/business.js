import { getSql } from './_lib/db.js';
import { getActiveUserId } from './_lib/session.js';
import { blockUnconfirmed } from './_lib/emailConfirm.js';
import { countHit } from './_lib/dbRateLimit.js';
import { createBusinessToken, verifiedBusinessFor } from './_lib/cedulaToken.js';
import { toOwnBusiness, loadBusiness } from './_lib/business.js';
import { cleanCedulaJuridica, cleanBusinessProfile, prettyBusinessName, nameKey } from '../src/data/business.js';

// A seller's business account. Signed-in people only.
//
//   GET                                          their business, or null
//   POST {action:'lookup', cedulaJuridica}       what the company registry (Verifik) says about a cédula jurídica
//   POST {action:'save', token?, displayName, description, website, phone}
//                                                become a business (token from the lookup), or edit it
//   POST {action:'remove'}                       stop being a business
//
// The registry gives the company's registered name. It says nothing about who
// may act for the company, so the name is shown as "registered as" on the page,
// one account can hold a given cédula jurídica, and moderators can take it away.

const HOUR = 60 * 60;
const DAY = 24 * HOUR;
const PER_PERSON_HOUR = 5;
const PER_PERSON_DAY = 15;
const EVERYONE_DAY = 200; // caps what a day of abuse can cost
const UNIQUE_VIOLATION = '23505';

async function lookup(sql, userId, body, res) {
  const cedulaJuridica = cleanCedulaJuridica(body.cedulaJuridica);
  if (!cedulaJuridica) return res.status(400).json({ error: 'invalid_cedula_juridica' });

  const apiKey = process.env.VERIFIK_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'lookup_unavailable' });
  if (await blockUnconfirmed(sql, userId, res)) return undefined;

  // Already someone's business: say so without paying for a lookup.
  const taken = await sql`SELECT user_id FROM businesses WHERE cedula_juridica = ${cedulaJuridica}`;
  if (taken[0]) return res.status(409).json({ error: String(taken[0].user_id) === String(userId) ? 'ALREADY_YOUR_BUSINESS' : 'BUSINESS_TAKEN' });

  const hour = await countHit(sql, `business:hour:${userId}`, HOUR);
  const day = await countHit(sql, `business:day:${userId}`, DAY);
  if ((hour !== null && hour > PER_PERSON_HOUR) || (day !== null && day > PER_PERSON_DAY)) {
    return res.status(429).json({ error: 'lookup_limit' });
  }
  const everyone = await countHit(sql, 'business:everyone', DAY);
  if (everyone !== null && everyone > EVERYONE_DAY) {
    console.error('Daily company lookup cap reached');
    return res.status(503).json({ error: 'lookup_unavailable' });
  }

  try {
    const url = new URL('https://api.verifik.co/v2/cr/company');
    url.searchParams.set('documentType', 'NITE');
    url.searchParams.set('documentNumber', cedulaJuridica);
    const upstream = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15000),
    });
    if (upstream.status === 404) return res.status(404).json({ error: 'not_found' });
    if (!upstream.ok) {
      console.error('Verifik company lookup failed', upstream.status, (await upstream.text().catch(() => '')).slice(0, 300));
      // 401/402/403 mean our key or account is the problem, not the number.
      if ([401, 402, 403].includes(upstream.status)) return res.status(503).json({ error: 'lookup_unavailable' });
      return res.status(502).json({ error: 'lookup_failed' });
    }

    const data = (await upstream.json())?.data;
    const legalName = typeof data?.businessName === 'string' ? data.businessName.replace(/\s+/g, ' ').trim() : '';
    if (!legalName) return res.status(404).json({ error: 'not_found' });

    return res.status(200).json({
      cedulaJuridica,
      legalName: prettyBusinessName(legalName),
      token: createBusinessToken(userId, cedulaJuridica, prettyBusinessName(legalName)),
    });
  } catch (err) {
    console.error('Verifik company lookup error', err.message);
    return res.status(502).json({ error: 'lookup_failed' });
  }
}

// Is this name already someone's (another business, or a person's profile name)?
async function nameInUse(sql, userId, displayName) {
  const key = nameKey(displayName);
  const other = await sql`SELECT 1 FROM businesses WHERE name_key = ${key} AND user_id <> ${String(userId)} LIMIT 1`;
  if (other[0]) return true;
  const people = await sql`
    SELECT 1 FROM users
    WHERE id::text <> ${String(userId)} AND lower(regexp_replace(profile_name, '[^a-zA-Z0-9]', '', 'g')) = ${key}
    LIMIT 1`;
  return Boolean(people[0]);
}

export default async function handler(req, res) {
  const userId = await getActiveUserId(req);
  if (!userId) return res.status(401).json({ error: 'Not authenticated' });
  const sql = getSql();

  if (req.method === 'GET') {
    const row = await loadBusiness(sql, userId, { activeOnly: false });
    return res.status(200).json({ business: row ? toOwnBusiness(row) : null });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};

  if (body.action === 'lookup') return lookup(sql, userId, body, res);

  if (body.action === 'save') {
    const cleaned = cleanBusinessProfile(body);
    if (cleaned.error) return res.status(400).json({ error: cleaned.error });
    const profile = cleaned.value;
    if (await nameInUse(sql, userId, profile.displayName)) return res.status(409).json({ error: 'BUSINESS_NAME_TAKEN' });

    try {
      const existing = (await sql`SELECT * FROM businesses WHERE user_id = ${String(userId)}`)[0];
      if (existing) {
        if (existing.status !== 'active') return res.status(403).json({ error: 'BUSINESS_REMOVED' });
        const rows = await sql`
          UPDATE businesses SET display_name = ${profile.displayName}, name_key = ${nameKey(profile.displayName)},
            description = ${profile.description}, website = ${profile.website}, phone = ${profile.phone}, updated_at = now()
          WHERE user_id = ${String(userId)}
          RETURNING *`;
        return res.status(200).json({ business: toOwnBusiness(rows[0]) });
      }

      if (await blockUnconfirmed(sql, userId, res)) return undefined;
      const cedulaJuridica = cleanCedulaJuridica(body.cedulaJuridica);
      const legalName = cedulaJuridica ? verifiedBusinessFor(body.token, userId, cedulaJuridica) : null;
      if (!legalName) return res.status(400).json({ error: 'BUSINESS_NOT_VERIFIED' });
      const rows = await sql`
        INSERT INTO businesses (user_id, cedula_juridica, legal_name, display_name, name_key, description, website, phone)
        VALUES (${String(userId)}, ${cedulaJuridica}, ${legalName}, ${profile.displayName}, ${nameKey(profile.displayName)},
                ${profile.description}, ${profile.website}, ${profile.phone})
        RETURNING *`;
      return res.status(201).json({ business: toOwnBusiness(rows[0]) });
    } catch (err) {
      if (err.code === UNIQUE_VIOLATION) {
        const detail = `${err.constraint_name || err.constraint || ''} ${err.detail || ''}`;
        return res.status(409).json({ error: /cedula/.test(detail) ? 'BUSINESS_TAKEN' : /name_key/.test(detail) ? 'BUSINESS_NAME_TAKEN' : 'BUSINESS_TAKEN' });
      }
      throw err;
    }
  }

  if (body.action === 'remove') {
    // A business a moderator took away stays taken away: the owner can't clear the record.
    const rows = await sql`DELETE FROM businesses WHERE user_id = ${String(userId)} AND status = 'active' RETURNING user_id`;
    if (!rows[0]) return res.status(404).json({ error: 'Business not found' });
    return res.status(200).json({ business: null });
  }

  return res.status(400).json({ error: 'INVALID_REQUEST' });
}
