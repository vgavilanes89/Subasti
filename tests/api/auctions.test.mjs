// Bidding, winning, second chances, and what suspension does to an auction.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  call, makeUser, makeAuction, bid, endAuction, ordersFor, row, sql,
} from '../support/app.mjs';

const settle = (who, item) => call('orders/settle-auction', { as: who, body: { itemId: item.id } });
const offer = (seller, item, amount) => call('offers', { as: seller, body: { action: 'create', itemId: item.id, amount } });
const myOffers = async (who) => (await call('offers', { as: who, query: { role: 'buyer' } })).body;
const answer = (who, offerId, action) => call('offers', { as: who, body: { action, offerId, fulfillment: 'pickup' } });
const price = async (item) => {
  const r = await row('items', item.id);
  return [Number(r.current_bid), r.highest_bidder_id, r.bids];
};
const suspend = (admin, user) => call('admin/suspend-user', { as: admin, body: { userId: user.id, suspended: true } });
const notices = (user) => sql`SELECT title FROM notifications WHERE user_id = ${user.id}`;

const people = async () => ({
  seller: await makeUser(), ana: await makeUser(), ben: await makeUser(), admin: await makeUser({ admin: true }),
});

test('bids must beat the minimum, and not on your own item or after the end', async () => {
  const { seller, ana, ben } = await people();
  const item = await makeAuction(seller);
  assert.equal((await bid(seller, item, 6000)).body.error, 'OWN_ITEM');
  assert.equal((await bid(ana, item, 5100)).body.error, 'BID_TOO_LOW');
  assert.equal((await bid(ana, item, 6000)).status, 200);
  assert.equal((await bid(ben, item, 7000)).status, 200);
  assert.ok((await notices(ana)).length > 0, 'the outbid bidder is told');
  assert.deepEqual(await price(item), [7000, ben.id, 2]);
  await endAuction(item);
  assert.equal((await bid(ana, item, 9000)).body.error, 'AUCTION_ENDED');
});

test('a bid in the last minute extends the auction', async () => {
  const { seller, ana } = await people();
  const item = await makeAuction(seller);
  await sql`UPDATE items SET end_at = now() + interval '30 seconds' WHERE id = ${item.id}`;
  const res = await bid(ana, item, 6000);
  assert.ok(res.body.endAt > Date.now() + 100 * 1000);
});

test('only the winner gets the order, once, and only if the reserve was met', async () => {
  const { seller, ana, ben } = await people();
  const item = await makeAuction(seller);
  await bid(ana, item, 6000);
  await bid(ben, item, 7000);
  assert.equal((await settle(ben, item)).body.error, 'AUCTION_NOT_ENDED');
  await endAuction(item);
  assert.equal((await settle(ana, item)).body.error, 'NOT_HIGHEST_BIDDER');
  const [first, second] = await Promise.all([settle(ben, item), settle(ben, item)]);
  assert.ok([200, 201].includes(first.status) && [200, 201].includes(second.status));
  const orders = await ordersFor(item);
  assert.equal(orders.length, 1);
  assert.equal(Number(orders[0].amount), 7000);

  const reserved = await makeAuction(seller, { reservePrice: 20000 });
  await bid(ana, reserved, 6000);
  await endAuction(reserved);
  assert.equal((await settle(ana, reserved)).body.error, 'RESERVE_NOT_MET');
});

test('below the reserve, the seller may offer it once to the highest bidder', async () => {
  const { seller, ana, ben } = await people();
  const item = await makeAuction(seller, { reservePrice: 20000 });
  await bid(ana, item, 6000);
  await endAuction(item);
  assert.equal((await offer(seller, item, 5000)).body.error, 'AMOUNT_TOO_LOW');
  assert.equal((await offer(ben, item, 9000)).status, 404);
  assert.equal((await offer(seller, item, 9000)).status, 201);
  assert.equal((await offer(seller, item, 9500)).body.error, 'ALREADY_OFFERED');
  const [mine] = await myOffers(ana);
  assert.equal((await answer(ben, mine.id, 'accept')).status, 404);
  assert.equal((await answer(ana, mine.id, 'accept')).status, 201);
  assert.equal((await ordersFor(item)).length, 1);
});

test("suspending an account takes back its bids on running auctions", async () => {
  const { seller, ana, ben, admin } = await people();
  const led = await makeAuction(seller);
  const alone = await makeAuction(seller);
  await bid(ana, led, 6000);
  await bid(ben, led, 7000);
  await bid(ben, alone, 6000);
  const res = await suspend(admin, ben);
  assert.equal(res.body.auctionsAffected, 2);
  assert.deepEqual(await price(led), [6000, ana.id, 1]);
  assert.deepEqual(await price(alone), [5000, null, 0]);
  const kept = await sql`SELECT cancelled_at FROM bid_history WHERE bidder_id = ${ben.id}`;
  assert.ok(kept.length === 2 && kept.every((b) => b.cancelled_at), 'kept as a record');
});

test('an unpaid win by a suspended account goes back to the seller, who can offer it to the next bidder', async () => {
  const { seller, ana, ben, admin } = await people();
  const item = await makeAuction(seller);
  await bid(ana, item, 6000);
  await bid(ben, item, 7000);
  await endAuction(item);
  const res = await suspend(admin, ben);
  assert.equal(res.body.winsReleased, 1);
  assert.equal((await ordersFor(item))[0].status, 'cancelled');
  assert.equal((await offer(seller, item, 6000)).status, 201);
  const [mine] = await myOffers(ana);
  assert.equal(mine.amount, 6000);
  assert.equal((await ordersFor(item)).length, 1, 'only an offer until accepted');
  await call('admin/suspend-user', { as: admin, body: { userId: ben.id, suspended: false } });
  assert.equal((await settle(ben, item)).status, 409, 'and the old winner cannot take it back');
});

test('people who lost an ended auction are told once', async () => {
  const { seller, ana, ben } = await people();
  const item = await makeAuction(seller);
  await bid(ana, item, 6000);
  await bid(ben, item, 7000);
  await endAuction(item);
  const lost = () => sql`SELECT 1 FROM notifications WHERE id = ${`notif_auctionlost_${item.id}_${ana.id}`}`;
  await call('cron/auction-results');
  await call('cron/auction-results');
  assert.equal((await lost()).length, 1);
});

test('the scheduled job needs its secret when one is set', async (t) => {
  process.env.CRON_SECRET = 'cron-test';
  t.after(() => { delete process.env.CRON_SECRET; });
  assert.equal((await call('cron/auction-results')).status, 401);
  assert.equal((await call('cron/auction-results', { headers: { authorization: 'Bearer cron-test' } })).status, 200);
});
