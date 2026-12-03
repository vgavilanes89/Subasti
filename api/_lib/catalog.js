import { toCardItem } from './items.js';
import { normalizeSearch } from '../../src/lib/search.js';
import { makeKey, textKey, DRIVETRAINS, MIN_VEHICLE_YEAR, maxVehicleYear } from '../../src/data/vehicles.js';

// Browsing the listings a page at a time, with the search, filtering and
// sorting done here instead of in every visitor's browser.
export const PAGE_SIZE = 24;
export const MAX_PAGE_SIZE = 48;
export const MAX_IDS = 50;

// What can still be bought or bid on, from sellers in good standing.
export const AVAILABLE = `removed_at IS NULL
  AND ((sale_type = 'auc' AND end_at > now()) OR (sale_type <> 'auc' AND quantity > 0))
  AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id::text = items.seller_id AND u.is_suspended)`;

const PRICE = `CASE WHEN sale_type = 'auc' THEN COALESCE(current_bid, price) ELSE price END`;

// Narrowing parts to a vehicle: fmake, fmodel, fyear, ftrim, fengine, fdrive. Whatever is
// given must not conflict with what a part says it fits; what a part doesn't say fits
// anything, and a part marked universal always passes. (Mirrors fitmentMatch in
// src/data/vehicles.js; a test keeps the two in step.) Needs a make to mean anything.
export function vehicleFilter(query) {
  const make = makeKey(text(query.fmake, 40));
  if (!make) return null;
  const year = Number.parseInt(query.fyear, 10);
  const engine = Number(String(query.fengine ?? '').replace(',', '.'));
  const drive = text(query.fdrive, 10);
  return {
    make,
    model: textKey(text(query.fmodel, 40)) || null,
    year: Number.isInteger(year) && year >= MIN_VEHICLE_YEAR && year <= maxVehicleYear() ? year : null,
    trim: textKey(text(query.ftrim, 40)) || null,
    engine: Number.isFinite(engine) && engine >= 0.1 && engine <= 20 ? Math.round(engine * 10) / 10 : null,
    drivetrain: DRIVETRAINS.some((d) => d.value === drive) ? drive : null,
  };
}

// The conditions on one fitment line f (an element of items.fitments).
// `only` limits them to some attributes (the options lists use make, model and year).
export function fitmentConditions(filter, add, only = ['model', 'year', 'trim', 'engine', 'drivetrain']) {
  const checks = [`f->>'makeKey' = ${add(filter.make)}`];
  if (filter.model && only.includes('model')) checks.push(`(f->>'modelKey' IS NULL OR f->>'modelKey' = ${add(filter.model)})`);
  if (filter.year !== null && filter.year !== undefined && only.includes('year')) {
    const p = add(filter.year);
    checks.push(`(COALESCE((f->>'yearFrom')::int, -1) <= ${p} AND COALESCE((f->>'yearTo')::int, 99999) >= ${p})`);
  }
  if (filter.trim && only.includes('trim')) {
    const p = add(filter.trim);
    checks.push(`(f->>'trimKey' IS NULL OR ${p}::text LIKE '%' || (f->>'trimKey') || '%' OR (f->>'trimKey') LIKE '%' || ${p}::text || '%')`);
  }
  if (filter.engine !== null && filter.engine !== undefined && only.includes('engine')) {
    checks.push(`(f->>'engine' IS NULL OR (f->>'engine')::numeric = ${add(filter.engine)}::numeric)`);
  }
  if (filter.drivetrain && only.includes('drivetrain')) {
    const p = add(filter.drivetrain);
    checks.push(`(f->>'drivetrain' IS NULL OR f->>'drivetrain' = ${p}::text
      OR (f->>'drivetrain' IN ('fwd', 'rwd', '4x2') AND ${p}::text IN ('fwd', 'rwd', '4x2') AND (f->>'drivetrain' = '4x2' OR ${p}::text = '4x2')))`);
  }
  return checks.join(' AND ');
}

// Chosen from this list only, never built from what the visitor sends.
const SORTS = {
  newest: 'created_at DESC',
  pAsc: `${PRICE} ASC, created_at DESC`,
  pDesc: `${PRICE} DESC, created_at DESC`,
  titleAsc: 'lower(title) ASC, created_at DESC',
  titleDesc: 'lower(title) DESC, created_at DESC',
  endingSoon: `(sale_type = 'auc') DESC, end_at ASC NULLS LAST, created_at DESC`,
  mostBids: 'bids DESC NULLS LAST, created_at DESC',
  auctionsFirst: `(sale_type = 'auc') DESC, created_at DESC`,
  buyFirst: `(sale_type <> 'auc') DESC, created_at DESC`,
};

// The same idea as normalizeSearch in the browser: no accents, no capitals, so
// "camara" finds "Cámara". Both lists are the same length, lower- then upper-case.
const FROM = 'áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ';
const TO = 'aaaaaeeeeiiiiooooouuuunc'.repeat(2);
export const ACCENTS = { from: FROM, to: TO };
export const SEARCH_TEXT = `lower(translate(coalesce(title, '') || ' ' || coalesce(category, '') || ' ' || coalesce(sub_category, ''), '${FROM}', '${TO}'))`;

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const whole = (value, fallback, min, max) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

// One page of the listings that match, in the card shape.
export async function catalogPage(sql, query = {}) {
  const params = [];
  const add = (value) => { params.push(value); return `$${params.length}`; };
  const where = [AVAILABLE];

  const q = normalizeSearch(text(query.q, 100));
  if (q) where.push(`${SEARCH_TEXT} LIKE ${add(`%${q.replace(/[\\%_]/g, '\\$&')}%`)} ESCAPE '\\'`);
  const cat = text(query.cat, 100);
  if (cat && cat !== '*') where.push(`category = ${add(cat)}`);
  const sub = text(query.sub, 100);
  if (sub && sub !== '*') where.push(`sub_category = ${add(sub)}`);
  const seller = text(query.seller, 100);
  if (seller) where.push(`seller_id = ${add(seller)}`);
  const vehicle = vehicleFilter(query);
  if (vehicle) where.push(`(fits_all OR EXISTS (SELECT 1 FROM jsonb_array_elements(fitments) f WHERE ${fitmentConditions(vehicle, add)}))`);

  const order = SORTS[query.sort] || SORTS.newest;
  const limit = whole(query.limit, PAGE_SIZE, 1, MAX_PAGE_SIZE);
  const offset = whole(query.page, 0, 0, 10000) * limit;
  // One more than asked for tells us whether there is a next page.
  const rows = await sql.query(
    `SELECT *, count(*) OVER() AS match_count FROM items WHERE ${where.join(' AND ')}
     ORDER BY ${order}, id LIMIT ${add(limit + 1)} OFFSET ${add(offset)}`,
    params,
  );
  return {
    items: rows.slice(0, limit).map(toCardItem),
    total: rows.length ? Number(rows[0].match_count) : 0,
    hasMore: rows.length > limit,
  };
}

// Specific listings by id (a cart, favorites): sold out and ended ones too, so
// the page can say so, but never removed ones or those of a suspended seller.
export async function itemsByIds(sql, rawIds) {
  const ids = [...new Set(String(rawIds || '').split(',').map((id) => id.trim()).filter((id) => id && id.length <= 100))].slice(0, MAX_IDS);
  if (!ids.length) return [];
  const rows = await sql.query(
    `SELECT * FROM items WHERE id = ANY($1::text[]) AND removed_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id::text = items.seller_id AND u.is_suspended)`,
    [ids],
  );
  return rows.map(toCardItem);
}
