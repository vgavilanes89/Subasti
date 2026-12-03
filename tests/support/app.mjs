// Calls the api/ handlers the way Vercel does, and makes the people and listings
// tests need.
import { Readable } from 'node:stream';
import bcrypt from 'bcryptjs';
import { getSql, resetDatabase } from './db.mjs';
import { createSessionToken, SESSION_COOKIE } from '../../api/_lib/session.js';

export const sql = getSql();
export { resetDatabase };

const handlers = new Map();
const load = async (path) => {
  if (!handlers.has(path)) handlers.set(path, (await import(`../../api/${path}.js`)).default);
  return handlers.get(path);
};

// call('items/bid', { as: user, body: {...} }) -> { status, body, headers }
export async function call(path, { as, body, query = {}, method, headers = {}, cookie, raw } = {}) {
  const handler = await load(path);
  const req = raw === undefined ? { on: () => {} } : Readable.from([Buffer.from(raw)]);
  Object.assign(req, {
    method: method || (body === undefined && raw === undefined ? 'GET' : 'POST'),
    query,
    body,
    headers,
    cookies: as || cookie ? { [SESSION_COOKIE]: cookie || createSessionToken(String(as.id)) } : {},
    socket: { remoteAddress: '10.0.0.1' },
  });
  const out = { status: 200, body: undefined, headers: {} };
  const res = {
    set statusCode(code) { out.status = code; },
    get statusCode() { return out.status; },
    setHeader: (name, value) => { out.headers[name.toLowerCase()] = value; },
    getHeader: (name) => out.headers[name.toLowerCase()],
    status(code) { out.status = code; return res; },
    json(data) { out.body = data; return res; },
    send(data) { out.body = data; return res; },
    end(data) { if (data !== undefined) out.body = data; return res; },
  };
  await handler(req, res);
  return out;
}

export const PASSWORD = 'maple-river-sunrise-42';
let people = 0;

export async function makeUser({ name, admin = false, suspended = false } = {}) {
  people += 1;
  const profileName = name || `Person${people}`;
  const email = `${profileName.toLowerCase()}@example.test`;
  const hash = await bcrypt.hash(PASSWORD, 4);
  const rows = await sql`
    INSERT INTO users (account_number, cedula, real_name, profile_name, email, password_hash, country_code, phone, province, city, is_admin, is_suspended)
    VALUES (${`SUB-${10000000 + people}`}, ${String(100000000 + people)}, ${`${profileName} Tester`}, ${profileName}, ${email},
            ${hash}, '+506', ${String(80000000 + people)}, 'San José', 'San José', ${admin}, ${suspended})
    RETURNING id
  `;
  return { id: String(rows[0].id), email, profileName };
}

export const listingForm = (over = {}) => ({
  title: 'A listing made for testing',
  description: 'This listing exists only so that an automated test has something to buy, bid on or edit today.',
  saleType: 'buy',
  category: 'Electronics',
  condition: 'new',
  currency: 'CRC',
  price: 10000,
  quantity: 3,
  auctionDuration: '7',
  images: ['https://images.example.test/photo.jpg', 'https://images.example.test/photo2.jpg', 'https://images.example.test/photo3.jpg'],
  shippingShip: true,
  shippingCost: 2000,
  shippingLocal: true,
  attributes: {},
  paymentMethods: ['card', 'sinpe'],
  ...over,
});

export async function makeListing(seller, over = {}) {
  const res = await call('items/create', { as: seller, body: listingForm(over) });
  if (res.status !== 201) throw new Error(`could not make a listing: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

export const makeAuction = (seller, over = {}) => makeListing(seller, { saleType: 'auc', price: 5000, ...over });

export const bid = (bidder, item, amount) => call('items/bid', { as: bidder, body: { itemId: item.id, amount } });

export const endAuction = (item) => sql`UPDATE items SET end_at = now() - interval '1 minute' WHERE id = ${item.id}`;

export const row = async (table, id) => (await sql.query(`SELECT * FROM ${table} WHERE id = $1`, [id]))[0];

export const ordersFor = (item) => sql`SELECT * FROM orders WHERE item_id = ${item.id} ORDER BY purchased_at`;
