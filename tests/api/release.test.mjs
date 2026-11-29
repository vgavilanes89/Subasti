// Card payments release themselves when the 48 hours pass without a claim.
// SINPE Móvil payments never do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, row, sql } from '../support/app.mjs';

const HOUR = 3600 * 1000;
let orders = 0;

async function order({ status = 'awaiting_confirmation', dueIn = -HOUR, method = 'card', seller, buyer } = {}) {
  const s = seller || await makeUser();
  const b = buyer || await makeUser();
  orders += 1;
  const id = `ord_release_${orders}`;
  const due = dueIn === null ? null : new Date(Date.now() + dueIn);
  await sql`INSERT INTO orders (id, buyer_id, seller_id, item_id, item_title, amount, currency, shipping_cost, status, fulfillment, order_type, payment_method, purchased_at, confirmation_due_at)
    VALUES (${id}, ${b.id}, ${s.id}, 'item_none', 'Something sold', 10000, 'CRC', 0, ${status}, 'ship', 'buy_now', ${method}, now(), ${due})`;
  return { id, seller: s, buyer: b };
}
const sweep = () => call('cron/auction-results');
const state = async (id) => (await row('orders', id)).status;

test('an order past its window is released, once, and both sides are told', async () => {
  const late = await order();
  assert.equal((await sweep()).body.released, 1);
  const stored = await row('orders', late.id);
  assert.equal(stored.status, 'completed');
  assert.equal(stored.resolved_by, 'auto');
  assert.ok(stored.funds_released_at);
  assert.equal((await sweep()).body.released, 0);
  for (const who of [late.seller, late.buyer]) {
    assert.equal((await sql`SELECT 1 FROM notifications WHERE user_id = ${who.id}`).length, 1);
  }
  const balances = await sql`SELECT seller_id FROM orders WHERE status = 'completed'`;
  assert.ok(balances.some((o) => o.seller_id === late.seller.id));
});

test('nothing else is released', async () => {
  const open = await order({ dueIn: HOUR });
  const claimed = await order({ status: 'claim_pending' });
  const neverReceived = await order({ status: 'shipped', dueIn: null });
  const unpaid = await order({ status: 'pending_payment' });
  const badSeller = await order({ seller: await makeUser({ suspended: true }) });
  const badBuyer = await order({ buyer: await makeUser({ suspended: true }) });
  assert.equal((await sweep()).body.released, 0);
  assert.equal(await state(open.id), 'awaiting_confirmation');
  assert.equal(await state(claimed.id), 'claim_pending');
  assert.equal(await state(neverReceived.id), 'shipped');
  assert.equal(await state(unpaid.id), 'pending_payment');
  assert.equal(await state(badSeller.id), 'awaiting_confirmation', 'a suspended account waits for an admin');
  assert.equal(await state(badBuyer.id), 'awaiting_confirmation');
});

test('a SINPE order waits for an admin, however long it has been', async () => {
  const sinpe = await order({ method: 'sinpe', dueIn: -30 * 24 * HOUR });
  const unrecorded = await order({ method: null });
  assert.equal((await sweep()).body.released, 0);
  assert.equal(await state(sinpe.id), 'awaiting_confirmation');
  assert.equal(await state(unrecorded.id), 'awaiting_confirmation');
  const admin = await makeUser({ admin: true });
  assert.equal((await call('admin/release-order', { as: admin, body: { orderId: sinpe.id } })).status, 200);
  assert.equal(await state(sinpe.id), 'completed');
});

test('the seller is told which way it will be released', async () => {
  const told = async (method) => {
    const o = await order({ status: 'shipped', dueIn: null, method });
    await call('orders/confirm', { as: o.buyer, body: { orderId: o.id } });
    return (await sql`SELECT body FROM notifications WHERE user_id = ${o.seller.id}`)[0].body;
  };
  assert.match(await told('card'), /automáticamente/);
  assert.match(await told('sinpe'), /manualmente/);
});

test('it also runs when someone looks at their orders', async () => {
  const late = await order();
  const res = await call('orders/list', { as: late.seller, query: { role: 'seller' } });
  assert.equal(res.body.find((o) => o.id === late.id).status, 'completed');
});
