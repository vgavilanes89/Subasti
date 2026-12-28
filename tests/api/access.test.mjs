// Every endpoint, called by people who shouldn't be able to use it. A new
// endpoint fails here until it either checks who is calling or is added to
// PUBLIC on purpose.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import jwt from 'jsonwebtoken';
import { call, makeUser, sql } from '../support/app.mjs';

const API = new URL('../../api/', import.meta.url);
const endpoints = (dir = '') => readdirSync(new URL(dir, API), { withFileTypes: true }).flatMap((e) => {
  if (e.isDirectory()) return e.name === '_lib' ? [] : endpoints(`${dir}${e.name}/`);
  return e.name.endsWith('.js') ? [`${dir}${e.name.slice(0, -3)}`] : [];
});

// What anyone may call without signing in, and why.
const PUBLIC = {
  'auth/login': ['POST'], // signing in
  'auth/signup': ['POST'],
  'signup-request': ['GET', 'POST'], // sign-up without a cédula (bot check, limits, nothing is created until an admin approves)
  'auth/me': ['GET'], // asked on every page load: answers null when nobody is signed in
  'auth/logout': ['POST'],
  'auth/forgot-password': ['POST'],
  'auth/reset-password': ['POST'], // needs the emailed token
  'auth/verify-email': ['POST'], // needs the emailed token, or a session
  cedula: ['GET'], // identity check during sign-up (bot check and limits)
  contact: ['POST'], // contact form
  'items/list': ['GET'], // browsing
  'items/fitment-options': ['GET'], // the choices in the vehicle filter
  'items/get': ['GET'],
  'items/log-view': ['POST'], // analytics only
  'upload/video': ['POST'],
  'search/log': ['POST'], // analytics only
  'users/get': ['GET'], // public profile
  reviews: ['GET'], // public reviews
  page: ['GET'], // link previews
  sitemap: ['GET'], // search engines
  'payments/webhook': ['POST'], // needs Stripe's signature
  'payments/onvo-webhook': ['POST'], // needs ONVO's signature
  'payments/config': ['GET'], // which card form to show
  'payments/exchange-rate': ['GET'], // the rate dollar listings are converted at
  'cron/auction-results': ['GET'], // open only while CRON_SECRET is unset
  'site-config': ['GET'], // Subasti's own WhatsApp number, for the chat button
  monitor: ['POST'], // errors from people's browsers (limited per address, sizes capped, does nothing without a Sentry address)
};
// Admin endpoints outside api/admin/.
const ADMIN_ONLY = [['items/delete', 'POST'], ['messages/get-or-create-admin-thread', 'POST'], ['reports', 'GET']];

const REFUSED = [401, 403, 405];
const isPublic = (path, method) => (PUBLIC[path] || []).includes(method);

// A request with a plausible body, so a handler can't pass just by finding it empty.
const attempt = (path, method, who, extra = {}) => call(path, {
  method,
  ...who,
  query: {},
  body: method === 'POST'
    ? { id: 'x', itemId: 'x', orderId: 'x', userId: '1', targetType: 'user', targetId: '1', amount: 1, action: 'x', ...extra }
    : undefined,
});

async function openEndpoints(who) {
  const open = [];
  for (const path of endpoints()) {
    for (const method of ['GET', 'POST']) {
      if (isPublic(path, method)) continue;
      const res = await attempt(path, method, who);
      if (!REFUSED.includes(res.status)) open.push(`${method} ${path} -> ${res.status}`);
    }
  }
  return open;
}

const rowCounts = async () => {
  const out = {};
  for (const table of ['items', 'orders', 'bid_history', 'message_threads', 'second_chance_offers', 'saved_addresses']) {
    out[table] = (await sql.query(`SELECT COUNT(*)::int AS n FROM ${table}`))[0].n;
  }
  return out;
};

test('the public list names only endpoints that exist', () => {
  const all = endpoints();
  assert.deepEqual(Object.keys(PUBLIC).filter((p) => !all.includes(p)), []);
});

test('signed out: everything else refuses', async () => {
  assert.deepEqual(await openEndpoints({}), []);
});

test('signed out: sending a report is refused, not only the admin actions', async () => {
  const res = await attempt('reports', 'POST', {}, { action: undefined, reason: 'scam' });
  assert.equal(res.status, 401);
});

test('a forged or expired session is the same as none', async () => {
  const user = await makeUser();
  const forged = jwt.sign({ sub: user.id }, 'not-the-secret');
  const stale = jwt.sign({ sub: user.id, iat: Math.floor(Date.now() / 1000) - 4 * 3600 }, process.env.SESSION_SECRET);
  assert.equal((await call('orders/list', { cookie: forged })).status, 401);
  assert.equal((await call('orders/list', { cookie: stale })).status, 401);
  assert.equal((await call('orders/list', { as: user })).status, 200);
});

test('a suspended account keeps its cookie but can do nothing', async () => {
  const user = await makeUser({ suspended: true });
  const before = await rowCounts();
  assert.deepEqual(await openEndpoints({ as: user }), []);
  assert.deepEqual(await rowCounts(), before);
});

test('an ordinary account cannot use admin endpoints', async () => {
  const user = await makeUser();
  const adminPaths = endpoints().filter((p) => p.startsWith('admin/')).flatMap((p) => [[p, 'GET'], [p, 'POST']]);
  const open = [];
  for (const [path, method] of [...adminPaths, ...ADMIN_ONLY]) {
    const res = await attempt(path, method, { as: user });
    if (![403, 405].includes(res.status)) open.push(`${method} ${path} -> ${res.status}`);
  }
  assert.deepEqual(open, []);
});
