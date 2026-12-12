// Everything is charged in colones. A dollar price is converted at the average of
// the last 3 days' rate; the buyer may instead pay a dollar item in dollars, as a
// checkout of its own, by card.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  call, makeUser, makeListing, makeAuction, bid, endAuction, ordersFor, sql,
} from '../support/app.mjs';
import { calls as stripe } from '../support/stripe.mjs';
import { getUsdRate } from '../../api/_lib/exchangeRate.js';
import { toColones, priceLine } from '../../src/data/pricing.js';

const DAY = 24 * 3600 * 1000;
const crDay = (offset = 0) => new Date(Date.now() - 6 * 3600 * 1000 + offset * DAY).toISOString().slice(0, 10);
const setRates = async (rows) => {
  await sql`DELETE FROM exchange_rates`;
  for (const [offset, buy, sell] of rows) {
    await sql`INSERT INTO exchange_rates (day, buy, sell) VALUES (${crDay(offset)}, ${buy}, ${sell})`;
  }
};
// Midpoints 442, 444 and 440 over the last three days = 442. An older day must not count.
const GOOD_RATES = [[0, 438, 446], [-1, 440, 448], [-2, 436, 444], [-5, 300, 310]];
const RATE = 442;

async function setup() {
  await setRates(GOOD_RATES);
  const seller = await makeUser();
  const buyer = await makeUser();
  const admin = await makeUser({ admin: true });
  await call('admin/sinpe-payments', { as: admin, body: { action: 'setNumber', number: '88884444' } });
  return { seller, buyer };
}
const usdItem = (seller, over) => makeListing(seller, { price: 50, currency: 'USD', shippingCost: 0, ...over });
const crcItem = (seller, over) => makeListing(seller, { price: 20000, shippingCost: 0, ...over });
const card = (buyer, items, extra = {}) => call('payments/create-intent', {
  as: buyer, body: { items: items.map((i) => ({ id: i.id, qty: 1 })), fulfillment: 'pickup', ...extra },
});
const sinpe = (buyer, items) => call('orders/create', {
  as: buyer, body: { items: items.map((i) => ({ id: i.id, qty: 1 })), paymentMethod: 'sinpe', fulfillment: 'pickup', sinpePhone: '88883333' },
});
const lastIntent = () => stripe.findLast((c) => c.type === 'paymentIntent').params;

test('the rate is the average of the last 3 days, ignoring older ones', async () => {
  await setRates(GOOD_RATES);
  const got = await getUsdRate(sql);
  assert.equal(got.rate, RATE);
  assert.equal(got.days, 3);
  assert.equal(got.stale, false);
  assert.equal((await call('payments/exchange-rate')).body.rate, RATE, 'public, so the cart can show it');
});

test('with fewer days it averages what there is, and a rate that is too old is not used', async () => {
  await setRates([[0, 438, 446]]);
  assert.equal((await getUsdRate(sql)).rate, 442);
  await setRates([[-4, 438, 446]]);
  const stale = await getUsdRate(sql);
  assert.equal(stale.rate, 442);
  assert.equal(stale.stale, true, 'older than the window but recent enough to still use');
  await setRates([[-20, 438, 446]]);
  assert.equal((await getUsdRate(sql)).rate, null);
});

test('dollars become whole colones, per unit', () => {
  assert.equal(toColones(50, 442), 22100);
  assert.equal(toColones(9.99, 442.37), 4419);
  const item = { price: 25, currency: 'USD', shippingCost: 3 };
  const { line } = priceLine({ item, qty: 3, fulfillment: 'ship', rate: 442.37, payUsd: false });
  assert.equal(line.amount, toColones(25, 442.37) * 3);
  assert.equal(line.shippingCost, toColones(3, 442.37));
  assert.equal(line.currency, 'CRC');
  assert.equal(priceLine({ item, qty: 1, fulfillment: 'pickup', rate: null, payUsd: false }).error, 'RATE_UNAVAILABLE');
});

test('a dollar item paid by card is charged in colones at the rate', async () => {
  const { seller, buyer } = await setup();
  const item = await usdItem(seller);
  const res = await card(buyer, [item]);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(lastIntent().currency, 'crc');
  assert.equal(lastIntent().amount, 50 * RATE * 100, 'US$50 at 442 is ₡22,100, in hundredths');
  assert.equal(res.body.currency, 'CRC');
  assert.equal(res.body.exchangeRate, RATE);
});

test('dollars and colones in one cart are no problem: both are charged in colones', async () => {
  const { seller, buyer } = await setup();
  const dollars = await usdItem(seller);
  const colones = await crcItem(seller);
  const res = await card(buyer, [dollars, colones]);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(lastIntent().amount, (50 * RATE + 20000) * 100);
});

test('paying a dollar item in dollars is a checkout of its own, in dollars', async () => {
  const { seller, buyer } = await setup();
  const item = await usdItem(seller);
  const res = await card(buyer, [item], { pay: 'usd' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(lastIntent().currency, 'usd');
  assert.equal(lastIntent().amount, 5000);
  assert.equal(res.body.currency, 'USD');
  const colones = await crcItem(seller);
  assert.equal((await card(buyer, [colones], { pay: 'usd' })).body.error, 'USD_ONLY', 'only dollar items can be paid in dollars');
  assert.equal((await card(buyer, [item, colones], { pay: 'usd' })).body.error, 'USD_ONLY');
});

test('a card payment records what the seller listed next to the colones charged', async () => {
  const { seller, buyer } = await setup();
  const item = await usdItem(seller);
  const { body } = await card(buyer, [item]);
  const raw = JSON.stringify({ type: 'payment_intent.succeeded', data: { object: { id: body.paymentIntentId, metadata: { buyerId: buyer.id } } } });
  assert.equal((await call('payments/webhook', { raw, headers: { 'stripe-signature': 'valid' } })).status, 200);
  const [order] = await ordersFor(item);
  assert.equal(order.currency, 'CRC');
  assert.equal(Number(order.amount), 50 * RATE);
  assert.equal(order.listed_currency, 'USD');
  assert.equal(Number(order.listed_amount), 50);
  assert.equal(Number(order.exchange_rate), RATE);
});

test('a SINPE checkout converts too, and keeps what was listed', async () => {
  const { seller, buyer } = await setup();
  const dollars = await usdItem(seller, { paymentMethods: ['sinpe'] });
  const res = await sinpe(buyer, [dollars]);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body[0].currency, 'CRC');
  assert.equal(res.body[0].amount, 50 * RATE);
  assert.equal(res.body[0].listedAmount, 50);
  assert.equal(res.body[0].listedCurrency, 'USD');
  assert.equal(res.body[0].exchangeRate, RATE);
  const info = await call('orders/sinpe', { as: buyer, body: { action: 'prepare', reference: res.body[0].paymentReference } });
  assert.deepEqual(info.body.totals, { CRC: 50 * RATE }, 'one total, in colones');
  assert.equal(info.body.exchangeRate, RATE, 'the payment instructions say which rate was used');
  assert.equal(info.body.listedTotal, 50);
});

test('with no usable rate a dollar item cannot be converted, but can still be paid in dollars', async () => {
  const { seller, buyer } = await setup();
  const item = await usdItem(seller);
  await setRates([]);
  const refused = await card(buyer, [item]);
  assert.equal(refused.status, 503);
  assert.equal(refused.body.error, 'RATE_UNAVAILABLE');
  assert.equal((await sinpe(buyer, [item])).body.error, 'RATE_UNAVAILABLE');
  assert.equal((await card(buyer, [item], { pay: 'usd' })).status, 200);
  const colones = await crcItem(seller);
  assert.equal((await card(buyer, [colones])).status, 200, 'colones items never need a rate');
});

async function dollarAuctionWin(seller, buyer) {
  const item = await makeAuction(seller, { price: 40, currency: 'USD', shippingCost: 0 });
  await bid(buyer, item, 60);
  await endAuction(item);
  assert.ok([200, 201].includes((await call('orders/settle-auction', { as: buyer, body: { itemId: item.id } })).status));
  return (await ordersFor(item))[0];
}

test('a dollar auction win paid by card is converted, or paid in dollars if the buyer says so', async () => {
  const { seller, buyer } = await setup();
  const inDollars = await dollarAuctionWin(seller, buyer);
  assert.equal(inDollars.currency, 'USD');
  const usd = await call('payments/create-intent-for-order', { as: buyer, body: { orderId: inDollars.id, pay: 'usd' } });
  assert.equal(usd.status, 200, JSON.stringify(usd.body));
  assert.equal(lastIntent().currency, 'usd');
  assert.equal(lastIntent().amount, 6000);
  assert.equal((await ordersFor({ id: inDollars.item_id }))[0].currency, 'USD', 'asking to pay in dollars changes nothing');

  const inColones = await call('payments/create-intent-for-order', { as: buyer, body: { orderId: inDollars.id } });
  assert.equal(inColones.status, 200, JSON.stringify(inColones.body));
  assert.equal(lastIntent().currency, 'crc');
  assert.equal(lastIntent().amount, 60 * RATE * 100);
  const converted = (await ordersFor({ id: inDollars.item_id }))[0];
  assert.equal(converted.currency, 'CRC');
  assert.equal(Number(converted.listed_amount), 60);
  assert.equal(converted.listed_currency, 'USD');
  assert.equal(Number(converted.exchange_rate), RATE);
  assert.equal((await call('payments/create-intent-for-order', { as: buyer, body: { orderId: inDollars.id, pay: 'usd' } })).body.error, 'USD_ONLY', 'once converted it stays in colones');
});

test('a dollar auction win paid by SINPE is converted when the buyer asks how to pay', async () => {
  const { seller, buyer } = await setup();
  const won = await dollarAuctionWin(seller, buyer);
  const info = await call('orders/sinpe', { as: buyer, body: { action: 'prepare', orderId: won.id } });
  assert.equal(info.status, 200, JSON.stringify(info.body));
  assert.deepEqual(info.body.totals, { CRC: 60 * RATE });
  const stored = (await ordersFor({ id: won.item_id }))[0];
  assert.equal(stored.currency, 'CRC');
  assert.equal(Number(stored.amount), 60 * RATE);
});

// Last in the file: it moves the clock ahead to get past the retry pause.
test('a failed refresh is only reported once the rate has fallen behind', async () => {
  const { warn, error } = console;
  let seen = [];
  console.warn = () => seen.push('warn');
  console.error = () => seen.push('error');
  const failedRefresh = async (daysAhead, rates) => {
    await setRates(rates);
    seen = [];
    await getUsdRate(sql, Date.now() + daysAhead * DAY); // fetch is blocked in tests
    return seen;
  };
  try {
    assert.deepEqual(await failedRefresh(10, [[9, 438, 446]]), ['warn'], "yesterday's figure is on hand");
    assert.deepEqual(await failedRefresh(20, [[18, 438, 446]]), ['error'], 'two days behind');
    assert.deepEqual(await failedRefresh(30, []), ['error'], 'no rate at all');
  } finally {
    Object.assign(console, { warn, error });
  }
});
