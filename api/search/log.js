import { randomUUID } from 'crypto';
import { getSql } from '../_lib/db.js';
import { getActiveUserId } from '../_lib/session.js';
import { countHit, fingerprint } from '../_lib/dbRateLimit.js';
import { getClientIp } from '../_lib/rateLimit.js';

// Open to anyone, so capped per visitor.
const SEARCHES_PER_HOUR = 300;

// Search itself stays entirely client-side (instant filtering over the
// already-loaded item list) — this is a fire-and-forget log call so admin
// analytics can see what people search for, not a dependency of search
// actually working.
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const query = typeof body.query === 'string' ? body.query.trim().slice(0, 200) : '';
  const resultCount = Number.isFinite(body.resultCount) ? Math.max(0, Math.floor(body.resultCount)) : 0;
  if (!query) {
    return res.status(400).json({ error: 'query is required' });
  }

  const sql = getSql();
  if ((await countHit(sql, `search:${fingerprint(getClientIp(req))}`, 3600)) > SEARCHES_PER_HOUR) return res.status(204).end();
  const userId = await getActiveUserId(req);
  await sql`
    INSERT INTO search_events (id, query, result_count, user_id)
    VALUES (${`search_${randomUUID()}`}, ${query}, ${resultCount}, ${userId})
  `;
  return res.status(204).end();
}
