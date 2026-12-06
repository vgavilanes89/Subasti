// Admins are told, once, whenever money has to be moved by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, sql } from '../support/app.mjs';
import { calls as stripe } from '../support/stripe.mjs';

let orders = 0;
async function order({ status, method, intent = null, reported = false, dueIn = -3600 * 1000, amount = 10000, shipping = 2000 }) {
  const seller = await makeUser();
  const buyer = await makeUser();
  orders += 1;
  const id = `ord_alert_${orders}`;
  await sql`INSERT INTO orders (id, buyer_id, seller_id, item_id, item_title, amount, currency, shipping_cost, status, fulfillment, order_type, payment_method, stripe_payment_intent_id, payment_reported_at, purchased_at, confirmation_due_at)
    VALUES (${id}, ${buyer.id}, ${seller.id}, 'item_none', ${'Thing ' + orders}, ${amount}, 'CRC', ${shipping}, ${status}, 'ship', 'buy_now', ${method}, ${intent}, ${reported ? new Date() : null}, now(), ${new Date(Date.now() + dueIn)})`;
  return { id, seller, buyer };
}
const admins = [];
test.before(async () => { admins.push(await makeUser({ admin: true }), await makeUser({ admin: true })); });
const alerts = async (key) => sql`SELECT user_id, title, body, link FROM notifications WHERE starts_with(id, ${'notif_' + key + '_'})`;
const sweep = () => call('cron/auction-results');

test('an approved card sale asks every admin to pay the seller', async () => {
  const sale = await order({ status: 'awaiting_confirmation', method: 'card' });
  await sweep();
  await sweep();
  const told = await alerts(`payout_${sale.id}`);
  assert.deepEqual(told.map((n) => n.user_id).sort(), admins.map((a) => a.id).sort());
  assert.match(told[0].body, /12[\s\u00a0.]?000/, 'item plus shipping');
  assert.equal(told[0].link, '/admin?tab=payouts');
  assert.equal((await alerts(`release_${sale.id}`)).length, 0);
});

test('a SINPE sale past its window asks an admin to release it, once, then to pay', async () => {
  const sale = await order({ status: 'awaiting_confirmation', method: 'sinpe' });
  await sweep();
  await sweep();
  assert.equal((await alerts(`release_${sale.id}`)).length, admins.length);
  assert.equal((await alerts(`payout_${sale.id}`)).length, 0, 'not owed until released');
  await call('admin/release-order', { as: admins[0], body: { orderId: sale.id } });
  assert.equal((await alerts(`payout_${sale.id}`)).length, admins.length);
});

test('a buyer releasing the funds also raises the transfer', async () => {
  const sale = await order({ status: 'awaiting_confirmation', method: 'sinpe', dueIn: 3600 * 1000 });
  await call('orders/release', { as: sale.buyer, body: { orderId: sale.id } });
  assert.equal((await alerts(`payout_${sale.id}`)).length, admins.length);
});

test('a SINPE refund is done by hand; a card refund returns only that order', async () => {
  const resolve = (id) => call('admin/resolve-claim', { as: admins[0], body: { orderId: id, decision: 'approve' } });
  const bySinpe = await order({ status: 'claim_pending', method: 'sinpe' });
  assert.equal((await resolve(bySinpe.id)).status, 200);
  assert.equal((await alerts(`refund_${bySinpe.id}`)).length, admins.length);

  const byCard = await order({ status: 'claim_pending', method: 'card', intent: 'pi_cart_of_several' });
  assert.equal((await resolve(byCard.id)).status, 200);
  assert.equal((await alerts(`refund_${byCard.id}`)).length, 0);
  assert.deepEqual(stripe.at(-1).params, { payment_intent: 'pi_cart_of_several', amount: (10000 + 2000) * 100 });
});

test('cancelling after the buyer says they paid raises a possible refund', async () => {
  const paid = await order({ status: 'pending_payment', method: 'sinpe', reported: true });
  const unpaid = await order({ status: 'pending_payment', method: 'sinpe' });
  for (const o of [paid, unpaid]) await call('orders/cancel', { as: o.seller, body: { orderId: o.id } });
  assert.equal((await alerts(`refund_${paid.id}`)).length, admins.length);
  assert.equal((await alerts(`refund_${unpaid.id}`)).length, 0);
});

test('card forms are card only', async () => {
  const seller = await makeUser();
  const buyer = await makeUser();
  const item = (await call('items/create', { as: seller, body: {
    title: 'Listing priced in dollars', description: 'A listing used only to check what a card payment is allowed to use.',
    saleType: 'buy', category: 'Electronics', currency: 'USD', price: 20, quantity: 1,
    images: ['https://images.example.test/a.jpg', 'https://images.example.test/b.jpg', 'https://images.example.test/c.jpg'], shippingLocal: true, paymentMethods: ['card'],
  } })).body;
  await call('payments/create-intent', { as: buyer, body: { items: [{ id: item.id, qty: 1 }], fulfillment: 'pickup', pay: 'usd' } });
  const made = stripe.at(-1).params;
  assert.deepEqual(made.payment_method_types, ['card']);
  assert.equal('automatic_payment_methods' in made, false);
});
