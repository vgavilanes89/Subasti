// Money: prices are the server's, and an order only moves when the right person
// moves it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  call, makeUser, makeListing, row, ordersFor, sql,
} from '../support/app.mjs';
import { calls as stripe } from '../support/stripe.mjs';

const act = (who, path, body) => call(path, { as: who, body });
const sinpeBuy = (buyer, item, over = {}) => act(buyer, 'orders/create', {
  items: [{ id: item.id, qty: 1, price: 1 }], paymentMethod: 'sinpe', fulfillment: 'pickup', sinpePhone: '88883333', ...over,
});
const status = async (id) => (await row('orders', id)).status;
const stock = async (item) => (await row('items', item.id)).quantity;

async function setup() {
  const seller = await makeUser();
  const buyer = await makeUser();
  const admin = await makeUser({ admin: true });
  const res = await act(admin, 'admin/sinpe-payments', { action: 'setNumber', number: '88884444' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { seller, buyer, admin };
}

test('the server sets the price, holds the stock and refuses shortcuts', async () => {
  const { seller, buyer } = await setup();
  const item = await makeListing(seller, { quantity: 1 });
  assert.equal((await sinpeBuy(seller, item)).body.error, 'OWN_ITEM');
  assert.equal((await sinpeBuy(buyer, item, { paymentMethod: 'card' })).body.error, 'INVALID_PAYMENT_METHOD',
    'a card order can never be created without a charge');
  const res = await sinpeBuy(buyer, item);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body[0].amount, 10000, 'not the price the browser sent');
  assert.equal(res.body[0].status, 'pending_payment');
  assert.equal(await stock(item), 0);
  assert.equal((await sinpeBuy(buyer, item)).body.error, 'OUT_OF_STOCK');
});

test('a SINPE order from payment to release', async () => {
  const { seller, buyer, admin } = await setup();
  const item = await makeListing(seller);
  const [order] = (await sinpeBuy(buyer, item)).body;
  const ship = (who) => act(who, 'orders/ship', { orderId: order.id, shippingTimeframe: '3 days' });
  const move = (who, step, extra) => act(who, `orders/${step}`, { orderId: order.id, ...extra });

  assert.equal((await ship(seller)).body.error, 'FUNDS_NOT_SECURED', 'nothing ships before payment');
  const confirm = (who) => act(who, 'admin/sinpe-payments', { action: 'confirm', reference: order.paymentReference });
  assert.equal((await confirm(buyer)).status, 403, 'buyers cannot confirm their own payment');
  assert.equal((await confirm(seller)).status, 403);
  assert.equal((await confirm(admin)).status, 200);
  assert.equal(await status(order.id), 'escrow_held');

  assert.equal((await ship(buyer)).status, 404);
  assert.equal((await ship(seller)).status, 200);
  assert.equal((await move(buyer, 'release')).body.error, 'NOT_READY', 'not before it is received');
  assert.equal((await move(seller, 'confirm')).status, 404);
  assert.equal((await move(buyer, 'confirm')).status, 200);
  assert.equal((await move(seller, 'release')).status, 404, 'a seller cannot release their own money');
  assert.equal((await move(buyer, 'release')).status, 200);
  assert.equal(await status(order.id), 'completed');
});

test('claims close 48 hours after the item is received', async () => {
  const { seller, buyer } = await setup();
  const item = await makeListing(seller);
  const make = async (id, dueIn) => {
    await sql`INSERT INTO orders (id, buyer_id, seller_id, item_id, item_title, amount, currency, shipping_cost, status, fulfillment, order_type, purchased_at, received_at, confirmation_due_at)
      VALUES (${id}, ${buyer.id}, ${seller.id}, ${item.id}, ${item.title}, 10000, 'CRC', 0, 'awaiting_confirmation', 'ship', 'buy_now', now(), now(), ${new Date(Date.now() + dueIn)})`;
  };
  await make('ord_open', 3600 * 1000);
  await make('ord_late', -60 * 1000);
  const claim = (orderId, reason) => act(buyer, 'orders/claim', { orderId, reason });
  assert.equal((await claim('ord_open', '  ')).body.error, 'REASON_REQUIRED');
  assert.equal((await claim('ord_open', 'It arrived broken')).status, 200);
  assert.equal((await claim('ord_late', 'It arrived broken')).body.error, 'CLAIM_WINDOW_CLOSED');
});

test('a seller can cancel only unpaid orders, and the stock comes back', async () => {
  const { seller, buyer } = await setup();
  const item = await makeListing(seller, { quantity: 2 });
  const [order] = (await sinpeBuy(buyer, item)).body;
  assert.equal((await act(buyer, 'orders/cancel', { orderId: order.id })).status, 404);
  assert.equal((await act(seller, 'orders/cancel', { orderId: order.id })).status, 200);
  assert.equal(await stock(item), 2);
  assert.equal((await act(seller, 'orders/cancel', { orderId: order.id })).body.error, 'CANNOT_CANCEL');
});

test('a card purchase is charged at the server price and created only by Stripe', async () => {
  const { seller, buyer } = await setup();
  const item = await makeListing(seller, { price: 10000, shippingCost: 2000 });
  const res = await act(buyer, 'payments/create-intent', {
    items: [{ id: item.id, qty: 2, price: 1 }], fulfillment: 'ship', shippingAddress: { address: 'A street 1' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const charge = stripe.at(-1);
  assert.equal(charge.params.amount, (10000 * 2 + 2000) * 100);
  assert.equal((await ordersFor(item)).length, 0, 'no order until the payment succeeds');

  const event = JSON.stringify({ type: 'payment_intent.succeeded', data: { object: { id: charge.intent.id, metadata: {} } } });
  const webhook = (signature) => call('payments/webhook', { raw: event, headers: { 'stripe-signature': signature } });
  assert.equal((await webhook('forged')).status, 400);
  assert.equal((await ordersFor(item)).length, 0);
  await webhook('valid');
  await webhook('valid');
  const orders = await ordersFor(item);
  assert.equal(orders.length, 1, 'once, even if Stripe repeats itself');
  assert.equal(orders[0].status, 'escrow_held');
  assert.equal(await stock(item), 1);
});

test('money taken for an order the seller had just cancelled is refunded', async () => {
  const { seller, buyer } = await setup();
  const item = await makeListing(seller);
  const [order] = (await sinpeBuy(buyer, item)).body;
  await act(seller, 'orders/cancel', { orderId: order.id });
  const event = JSON.stringify({ type: 'payment_intent.succeeded', data: { object: { id: 'pi_late', metadata: { orderId: order.id } } } });
  await call('payments/webhook', { raw: event, headers: { 'stripe-signature': 'valid' } });
  assert.deepEqual(stripe.at(-1), { type: 'refund', params: { payment_intent: 'pi_late' } });
  assert.equal(await status(order.id), 'cancelled');
});

test('no new money goes to a suspended seller', async () => {
  const { seller, buyer, admin } = await setup();
  const item = await makeListing(seller);
  await act(admin, 'admin/suspend-user', { userId: seller.id, suspended: true });
  assert.ok((await sinpeBuy(buyer, item)).status >= 400);
  assert.equal((await act(buyer, 'payments/create-intent', { items: [{ id: item.id }], fulfillment: 'pickup' })).status, 400);
  assert.equal((await ordersFor(item)).length, 0);
});
