import { getSql } from '../_lib/db.js';
import { getRequestingAdmin } from '../_lib/admin.js';
import { toPublicItem, withEditors } from '../_lib/items.js';
import { SEARCH_TEXT } from '../_lib/catalog.js';
import { normalizeSearch } from '../../src/lib/search.js';

const PAGE = 25;

// The admin's list of every listing that hasn't been removed, a page at a time,
// plus the totals the overview shows.
//   GET ?q=&page=     q matches the title or category, or an exact id or item number
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!(await getRequestingAdmin(req, 'items_view'))) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const sql = getSql();
  const raw = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const q = normalizeSearch(raw);
  const page = Math.max(0, Number.parseInt(req.query.page, 10) || 0);

  const params = [];
  let where = 'removed_at IS NULL';
  if (q) {
    params.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`, raw);
    where += ` AND (${SEARCH_TEXT} LIKE $1 ESCAPE '\\' OR id = $2 OR item_number::text = $2)`;
  }
  const rows = await sql.query(
    `SELECT * FROM items WHERE ${where} ORDER BY created_at DESC, id LIMIT ${PAGE + 1} OFFSET ${page * PAGE}`,
    params,
  );

  const totals = (await sql`
    SELECT count(*)::int AS total, count(*) FILTER (WHERE sale_type = 'auc' AND end_at > now())::int AS active_auctions
    FROM items WHERE removed_at IS NULL
  `)[0];
  const value = await sql`
    SELECT COALESCE(currency, 'CRC') AS currency,
           SUM(CASE WHEN sale_type = 'auc' THEN current_bid ELSE price END) AS value
    FROM items WHERE removed_at IS NULL GROUP BY 1
  `;

  const shown = rows.slice(0, PAGE);
  const items = await withEditors(sql, shown, shown.map((row) => toPublicItem(row, { includeReserve: true, includeDates: true })));

  return res.status(200).json({
    items,
    hasMore: rows.length > PAGE,
    stats: {
      totalItems: totals.total,
      activeAuctions: totals.active_auctions,
      valueByCurrency: Object.fromEntries(value.map((v) => [v.currency, Number(v.value) || 0])),
    },
  });
}
