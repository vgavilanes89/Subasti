// Reviews and reports.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, makeListing, row, sql } from '../support/app.mjs';

let orders = 0;
async function settledSale({ daysAgo = 0, status = 'completed' } = {}) {
  const seller = await makeUser();
  const buyer = await makeUser();
  orders += 1;
  const id = `ord_review_${orders}`;
  const at = new Date(Date.now() - daysAgo * 86400000);
  await sql`INSERT INTO orders (id, buyer_id, seller_id, item_id, item_title, amount, currency, shipping_cost, status, fulfillment, order_type, purchased_at, funds_released_at)
    VALUES (${id}, ${buyer.id}, ${seller.id}, 'item_none', 'Something sold', 10000, 'CRC', 0, ${status}, 'pickup', 'buy_now', ${at}, ${at})`;
  return { seller, buyer, id };
}
const review = (who, orderId, rating, comment = '') => call('reviews', { as: who, body: { orderId, rating, comment } });
const shown = async (query) => (await call('reviews', { query })).body;

test('neither review shows until both are written', async () => {
  const { seller, buyer, id } = await settledSale();
  assert.equal((await review(await makeUser(), id, 5)).status, 404, 'only the two sides of the sale');
  assert.equal((await review(buyer, id, 9)).body.error, 'INVALID_RATING');
  assert.equal((await review(buyer, id, 2, 'Late')).body.published, false);
  assert.equal((await shown({ sellerId: seller.id })).count, 0);
  assert.equal((await review(seller, id, 5, 'Paid fast')).body.published, true);
  assert.equal((await shown({ sellerId: seller.id })).average, 2);
  const asBuyer = await shown({ buyerId: buyer.id });
  assert.equal(asBuyer.average, 5);
  assert.equal(asBuyer.reviews[0].itemTitle, '', 'a profile does not list what someone bought');
  assert.equal((await review(buyer, id, 5)).body.error, 'ALREADY_REVIEWED');
});

test('reviews are only for settled sales, within 14 days', async () => {
  const open = await settledSale({ status: 'shipped' });
  assert.equal((await review(open.buyer, open.id, 5)).body.error, 'NOT_REVIEWABLE');
  const old = await settledSale({ daysAgo: 15 });
  assert.equal((await review(old.buyer, old.id, 5)).body.error, 'REVIEW_CLOSED');
});

test('an admin can remove a review, and it cannot be written again', async () => {
  const { seller, buyer, id } = await settledSale();
  await review(buyer, id, 1, 'Rude');
  await review(seller, id, 5);
  const admin = await makeUser({ admin: true });
  const [written] = (await shown({ sellerId: seller.id })).reviews;
  const remove = (who) => call('reviews', { as: who, body: { action: 'remove', reviewId: written.id } });
  assert.equal((await remove(seller)).status, 403);
  assert.equal((await remove(admin)).status, 200);
  assert.equal((await shown({ sellerId: seller.id })).count, 0);
  assert.equal((await review(buyer, id, 1)).body.error, 'ALREADY_REVIEWED');
});

test('reports reach admins, and hiding the listing closes them', async () => {
  const seller = await makeUser();
  const reporter = await makeUser();
  const admin = await makeUser({ admin: true });
  const item = await makeListing(seller);
  const report = (who, body) => call('reports', { as: who, body: { targetType: 'item', targetId: item.id, ...body } });

  assert.equal((await report(seller, { reason: 'scam' })).body.error, 'OWN_TARGET');
  assert.equal((await report(reporter, { reason: 'because' })).body.error, 'REASON_REQUIRED');
  assert.equal((await report(reporter, { reason: 'other' })).body.error, 'DETAILS_REQUIRED');
  assert.equal((await report(reporter, { reason: 'scam' })).status, 201);
  assert.equal((await report(reporter, { reason: 'scam' })).body.error, 'ALREADY_REPORTED');
  const told = await sql`SELECT user_id FROM notifications WHERE link = '/admin?tab=reports'`;
  assert.ok(told.some((n) => n.user_id === admin.id) && !told.some((n) => n.user_id === seller.id));

  const queue = async () => (await call('reports', { as: admin, query: { status: 'open' } })).body.groups;
  assert.equal((await queue()).length, 1);
  assert.equal((await report(admin, { action: 'hide_item' })).status, 200);
  assert.equal((await queue()).length, 0);
  assert.ok((await row('items', item.id)).removed_at);
});
