// Totals too small for the card processor can only be paid by SINPE Móvil.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, makeListing, sql } from '../support/app.mjs';
import { calls as stripe } from '../support/stripe.mjs';
import { isBelowCardMinimum, checkoutBelowCardMinimum } from '../../src/data/cardMinimum.js';

async function setup() {
  const seller = await makeUser();
  const buyer = await makeUser();
  const admin = await makeUser({ admin: true });
  await call('admin/sinpe-payments', { as: admin, body: { action: 'setNumber', number: '88884444' } });
  return { seller, buyer };
}
const cheap = (seller, over) => makeListing(seller, { price: 200, shippingCost: 0, paymentMethods: ['card'], ...over });
const card = (buyer, item, qty = 1) => call('payments/create-intent', {
  as: buyer, body: { items: [{ id: item.id, qty }], fulfillment: 'pickup' },
});
const sinpe = (buyer, item, qty = 1) => call('orders/create', {
  as: buyer, body: { items: [{ id: item.id, qty }], paymentMethod: 'sinpe', fulfillment: 'pickup', sinpePhone: '88883333' },
});

test('where the line is', () => {
  assert.equal(isBelowCardMinimum(249, 'CRC'), true);
  assert.equal(isBelowCardMinimum(250, 'CRC'), false);
  assert.equal(isBelowCardMinimum(0.49, 'USD'), true);
  assert.equal(isBelowCardMinimum(0.5, 'USD'), false);
  assert.equal(checkoutBelowCardMinimum([{ total: 100, currency: 'CRC' }, { total: 200, currency: 'CRC' }]), false);
});

test('a small total is refused by card and no charge is attempted', async () => {
  const { seller, buyer } = await setup();
  const item = await cheap(seller);
  const before = stripe.length;
  assert.equal((await card(buyer, item)).body.error, 'BELOW_CARD_MINIMUM');
  assert.equal(stripe.length, before);
  assert.equal((await card(buyer, item, 2)).status, 200, 'two of them reach the minimum');
});

test('a small total can be paid by SINPE even if the seller chose card only', async () => {
  const { seller, buyer } = await setup();
  const item = await cheap(seller);
  const res = await sinpe(buyer, item);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const prepare = await call('orders/sinpe', { as: buyer, body: { action: 'prepare', reference: res.body[0].paymentReference } });
  assert.equal(prepare.status, 200, JSON.stringify(prepare.body));
  assert.equal((await sinpe(buyer, await cheap(seller, { price: 5000 }))).body.error, 'PAYMENT_METHOD_NOT_ACCEPTED',
    'a normal total still follows the seller');
});

test('an unpaid auction win below the minimum cannot be paid by card', async () => {
  const { seller, buyer } = await setup();
  await sql`INSERT INTO orders (id, buyer_id, seller_id, item_id, item_title, amount, currency, shipping_cost, status, fulfillment, order_type, purchased_at)
    VALUES ('ord_small', ${buyer.id}, ${seller.id}, 'item_none', 'A small win', 150, 'CRC', 0, 'pending_payment', 'pickup', 'auction_won', now())`;
  const res = await call('payments/create-intent-for-order', { as: buyer, body: { orderId: 'ord_small' } });
  assert.equal(res.body.error, 'BELOW_CARD_MINIMUM');
});
