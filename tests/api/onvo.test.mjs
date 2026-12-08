// Card payments through ONVO: the server sets the price, only a signed ONVO
// message creates orders, and refunds go to the processor that took the money.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  call, makeUser, makeListing, row, ordersFor, sql,
} from '../support/app.mjs';
import { verifyOnvoWebhook } from '../../api/_lib/onvo.js';

const SECRET = 'whsec_test_only';
const act = (who, path, body) => call(path, { as: who, body });

// A stand-in for api.onvopay.com that remembers what it was asked.
const onvoCalls = [];
let intentCount = 0;
const intentStatus = new Map();
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  if (!String(url).startsWith('https://api.onvopay.com/v1')) return realFetch(url, init);
  const path = String(url).replace('https://api.onvopay.com/v1', '');
  const body = init.body ? JSON.parse(init.body) : undefined;
  onvoCalls.push({ method: init.method, path, body, auth: init.headers.Authorization });
  const json = (data, status = 201) => ({ ok: status < 400, status, json: async () => data });
  if (path === '/payment-intents') {
    intentCount += 1;
    const intent = { id: `onvo_pi_${intentCount}`, ...body, status: 'requires_payment_method' };
    intentStatus.set(intent.id, intent);
    return json(intent);
  }
  if (path.startsWith('/payment-intents/')) return json(intentStatus.get(path.split('/').pop()) || {}, 200);
  if (path === '/refunds') return json({ id: 'onvo_re_1' });
  return json({}, 404);
};

process.env.ONVO_SECRET_KEY = 'onvo_test_secret_key_stand_in';
process.env.ONVO_WEBHOOK_SECRET = SECRET;
process.env.CARD_PROVIDER = 'onvo';

const sign = (raw, secret = SECRET, t = Math.floor(Date.now() / 1000)) =>
  `t=${t},v1=${createHmac('sha256', secret).update(`${t}.`).update(raw).digest('hex')}`;
const succeeded = (id, metadata = {}) => JSON.stringify({
  id: `evt_${id}`, object: 'event', type: 'payment_intent.succeeded', data: { object: { object: 'payment_intent', id, metadata } },
});
const hook = (raw, signature) => call('payments/onvo-webhook', { raw, headers: { 'x-onvo-signature': signature } });

async function setup() {
  const seller = await makeUser();
  const buyer = await makeUser();
  const admin = await makeUser({ admin: true });
  await act(admin, 'admin/sinpe-payments', { action: 'setNumber', number: '88884444' });
  return { seller, buyer };
}

test('an ONVO card checkout is charged at the server price in minor units', async () => {
  const { seller, buyer } = await setup();
  const item = await makeListing(seller, { price: 10000, shippingCost: 2000 });
  const res = await act(buyer, 'payments/create-intent', {
    items: [{ id: item.id, qty: 2, price: 1 }], fulfillment: 'ship', shippingAddress: { address: 'A street 1' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.provider, 'onvo');
  assert.equal(res.body.clientSecret, null);
  const create = onvoCalls.findLast((c) => c.path === '/payment-intents');
  assert.equal(create.body.amount, (10000 * 2 + 2000) * 100);
  assert.equal(create.body.currency, 'CRC');
  assert.equal(create.auth, 'Bearer onvo_test_secret_key_stand_in');
  assert.equal((await ordersFor(item)).length, 0, 'no order until ONVO says it was paid');
});

test('only a correctly signed ONVO message creates the order, once', async () => {
  const { seller, buyer } = await setup();
  const item = await makeListing(seller, { price: 10000 });
  const { body } = await act(buyer, 'payments/create-intent', { items: [{ id: item.id, qty: 1 }], fulfillment: 'pickup' });
  const raw = succeeded(body.paymentIntentId);

  assert.equal((await hook(raw, sign(raw, 'whsec_someone_else'))).status, 400, 'wrong secret');
  assert.equal((await hook(raw, sign(raw, SECRET, Math.floor(Date.now() / 1000) - 3600))).status, 400, 'too old');
  assert.equal((await hook(raw, undefined)).status, 400, 'no signature');
  assert.equal((await hook(raw + ' ', sign(raw))).status, 400, 'body changed');
  assert.equal((await ordersFor(item)).length, 0);

  assert.equal((await hook(raw, sign(raw))).status, 200);
  assert.equal((await hook(raw, sign(raw))).status, 200);
  const orders = await ordersFor(item);
  assert.equal(orders.length, 1, 'once, even if ONVO repeats itself');
  assert.equal(orders[0].status, 'escrow_held');
  assert.equal(orders[0].payment_method, 'card');
  assert.equal(orders[0].stripe_payment_intent_id, body.paymentIntentId);
});

test('the status check finishes the order when ONVO has the payment but the webhook is late', async () => {
  const { seller, buyer } = await setup();
  const other = await makeUser();
  const item = await makeListing(seller, { price: 10000 });
  const { body } = await act(buyer, 'payments/create-intent', { items: [{ id: item.id, qty: 1 }], fulfillment: 'pickup' });
  const ask = (who) => call('payments/status', { as: who, query: { paymentIntentId: body.paymentIntentId } });

  assert.equal((await ask(buyer)).body.ready, false, 'not paid yet');
  intentStatus.get(body.paymentIntentId).status = 'succeeded';
  assert.equal((await ask(other)).body.ready, false, "someone else can't trigger or see it");
  const done = await ask(buyer);
  assert.equal(done.body.ready, true);
  assert.equal((await ask(buyer)).body.orders.length, 1);
  assert.equal((await ordersFor(item)).length, 1, 'webhook and status check together make one order');
});

test('paying off an auction win through ONVO, and refunding one cancelled mid-payment', async () => {
  const { seller, buyer } = await setup();
  const item = await makeListing(seller, { price: 10000 });
  const sinpe = await act(buyer, 'orders/create', { items: [{ id: item.id, qty: 1 }], paymentMethod: 'sinpe', fulfillment: 'pickup', sinpePhone: '88883333' });
  assert.equal(sinpe.status, 201, JSON.stringify(sinpe.body));
  const [order] = sinpe.body;

  const res = await act(buyer, 'payments/create-intent-for-order', { orderId: order.id });
  assert.equal(res.body.provider, 'onvo');
  const create = onvoCalls.findLast((c) => c.path === '/payment-intents');
  assert.deepEqual(create.body.metadata, { orderId: String(order.id), buyerId: String(buyer.id) });

  await act(seller, 'orders/cancel', { orderId: order.id });
  const raw = succeeded(res.body.paymentIntentId, { orderId: String(order.id) });
  await hook(raw, sign(raw));
  assert.deepEqual(onvoCalls.findLast((c) => c.path === '/refunds').body, { paymentIntentId: res.body.paymentIntentId });
  assert.equal((await row('orders', order.id)).status, 'cancelled');
});

test('verifyOnvoWebhook accepts either signature while a secret is being rotated', () => {
  const raw = '{"a":1}';
  const t = Math.floor(Date.now() / 1000);
  const good = sign(raw, SECRET, t);
  const both = `t=${t},v1=${'0'.repeat(64)},${good.split(',')[1]}`;
  assert.equal(verifyOnvoWebhook(Buffer.from(raw), both, SECRET), true);
  assert.equal(verifyOnvoWebhook(Buffer.from(raw), good, ''), false);
  assert.equal(verifyOnvoWebhook(Buffer.from(raw), 'garbage', SECRET), false);
});

test('the site learns which card form to show, and Stripe stays the default', async () => {
  process.env.ONVO_PUBLISHABLE_KEY = 'onvo_test_publishable_key_stand_in';
  const on = await call('payments/config', {});
  const { commissionRate, ...card } = on.body;
  assert.deepEqual(card, { cardProvider: 'onvo', onvoPublishableKey: 'onvo_test_publishable_key_stand_in' });
  assert.equal(typeof commissionRate, 'number', 'the seller commission is public, for the About page');
  delete process.env.CARD_PROVIDER;
  const off = await call('payments/config', {});
  const { commissionRate: _rate, ...offCard } = off.body;
  assert.deepEqual(offCard, { cardProvider: 'stripe', onvoPublishableKey: null }, 'no key is sent while Stripe is in charge');
  process.env.CARD_PROVIDER = 'onvo';
});

test('the public config states the commission admins set', async () => {
  await sql`INSERT INTO platform_settings (key, value) VALUES ('commission_rate', '7.5')
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
  const res = await call('payments/config', {});
  assert.equal(res.body.commissionRate, 7.5);
  await sql`DELETE FROM platform_settings WHERE key = 'commission_rate'`;
});
