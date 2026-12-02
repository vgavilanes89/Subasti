import { getSql } from './_lib/db.js';
import { suspendedUserIds } from './_lib/items.js';
import { escapeHtml } from './_lib/notify.js';

// What search engines are told to look at: the fixed pages and every listing
// that can still be bought or bid on. Served at /sitemap.xml (see vercel.json).
const appUrl = () => process.env.APP_URL || 'https://subasti.vercel.app';
const PAGES = ['/', '/about', '/help', '/faq', '/contact', '/careers', '/terms', '/privacy'];
const MAX_ITEMS = 5000;

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const sql = getSql();
  const hidden = await suspendedUserIds(sql);
  const rows = await sql`
    SELECT id, seller_id, created_at FROM items
    WHERE removed_at IS NULL
      AND ((sale_type = 'auc' AND end_at > now()) OR (sale_type <> 'auc' AND quantity > 0))
    ORDER BY created_at DESC
    LIMIT ${MAX_ITEMS}
  `.catch(() => []);
  const open = rows.filter((row) => !hidden.has(row.seller_id));

  const base = appUrl();
  const url = (path) => `  <url><loc>${escapeHtml(base + path)}</loc></url>`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...PAGES, ...open.map((row) => `/item/${encodeURIComponent(row.id)}`)].map(url).join('\n')}
</urlset>
`;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.end(xml);
}
