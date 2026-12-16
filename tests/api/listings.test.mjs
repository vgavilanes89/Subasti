// Publishing, editing, removing and showing listings.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  call, makeUser, makeListing, makeAuction, bid, endAuction, ordersFor, listingForm, row, sql,
} from '../support/app.mjs';
import { deleted } from '../support/blob.mjs';

// By id, the way a cart or favorites list asks. Browsing is covered in catalog.test.mjs.
const listed = async (item, who) => (await call('items/list', { query: { ids: item.id }, ...(who ? { as: who } : {}) })).body.items.find((i) => i.id === item.id);
const adminListed = async (item, admin) => (await call('admin/items', { as: admin })).body.items.find((i) => i.id === item.id);
const get = (item, who) => call('items/get', { query: { id: item.id }, ...(who ? { as: who } : {}) });
const manage = (who, item, action, form) => call('items/mine', { as: who, body: { ...(form || {}), action, id: item.id } });

test('only the seller and admins see a reserve price', async () => {
  const [seller, buyer, admin] = [await makeUser(), await makeUser(), await makeUser({ admin: true })];
  const item = await makeAuction(seller, { reservePrice: 9000 });
  assert.equal('reservePrice' in (await listed(item)), false);
  assert.equal('reservePrice' in (await listed(item, buyer)), false);
  assert.equal('reservePrice' in (await get(item, buyer)).body, false);
  // Cards, which everyone gets alike, never carry it.
  assert.equal('reservePrice' in (await listed(item, seller)), false);
  assert.equal('reservePrice' in (await listed(item, admin)), false);
  const mine = (await call('items/list', { as: seller, query: { mine: '1' } })).body.items;
  assert.equal(mine.find((i) => i.id === item.id).reservePrice, 9000);
  assert.equal((await get(item, seller)).body.reservePrice, 9000);
  assert.equal((await get(item, admin)).body.reservePrice, 9000);
  assert.equal((await adminListed(item, admin)).reservePrice, 9000);
});

test('only the owner can edit or remove a listing', async () => {
  const [seller, other] = [await makeUser(), await makeUser()];
  const item = await makeListing(seller);
  assert.equal((await manage(other, item, 'update', listingForm({ price: 1 }))).status, 404);
  assert.equal((await manage(other, item, 'remove')).status, 404);
  const res = await manage(seller, item, 'update', listingForm({ title: 'An edited title for testing', price: 12000, saleType: 'auc' }));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const stored = await row('items', item.id);
  assert.equal(Number(stored.price), 12000);
  assert.equal(stored.sale_type, 'buy', 'how it sells cannot change');
});

test('an auction with bids is locked while it runs', async () => {
  const [seller, buyer] = [await makeUser(), await makeUser()];
  const item = await makeAuction(seller);
  await bid(buyer, item, 6000);
  assert.equal((await manage(seller, item, 'update', listingForm({ saleType: 'auc' }))).body.error, 'HAS_BIDS');
  assert.equal((await manage(seller, item, 'remove')).body.error, 'HAS_BIDS');
});

test('removing erases an untouched listing and its photos, but keeps one with history', async () => {
  const [seller, buyer] = [await makeUser(), await makeUser()];
  const photo = 'https://abc.public.blob.vercel-storage.com/items/only-here.jpg';
  const untouched = await makeListing(seller, { images: [photo, 'https://images.example.test/x2.jpg', 'https://images.example.test/x3.jpg'] });
  assert.equal((await manage(seller, untouched, 'remove')).status, 200);
  assert.equal(await row('items', untouched.id), undefined);
  assert.ok(deleted.includes(photo));

  const sold = await makeListing(seller);
  await sql`INSERT INTO orders (id, buyer_id, seller_id, item_id, item_title, amount, currency, shipping_cost, status, fulfillment, order_type, purchased_at)
    VALUES ('ord_history', ${buyer.id}, ${seller.id}, ${sold.id}, ${sold.title}, 10000, 'CRC', 0, 'completed', 'pickup', 'buy_now', now())`;
  assert.equal((await manage(seller, sold, 'remove')).status, 200);
  assert.ok((await row('items', sold.id)).removed_at);
  assert.equal(await listed(sold), undefined);
  assert.equal((await get(sold)).status, 404);
});

test("a photo that another listing uses is not deleted", async () => {
  const seller = await makeUser();
  const shared = 'https://abc.public.blob.vercel-storage.com/items/shared.jpg';
  const others = ['https://images.example.test/y2.jpg', 'https://images.example.test/y3.jpg'];
  const first = await makeListing(seller, { images: [shared, ...others] });
  await makeListing(seller, { images: [shared, ...others] });
  await manage(seller, first, 'remove');
  assert.equal(deleted.includes(shared), false);
});

test('a suspended seller disappears from the site, except to admins', async () => {
  const [seller, buyer, admin] = [await makeUser(), await makeUser(), await makeUser({ admin: true })];
  const item = await makeListing(seller);
  await call('admin/suspend-user', { as: admin, body: { userId: seller.id, suspended: true } });
  assert.equal(await listed(item), undefined);
  assert.equal(await listed(item, buyer), undefined);
  assert.equal((await get(item, buyer)).status, 404);
  assert.equal(await listed(item, admin), undefined);
  assert.ok(await adminListed(item, admin), 'admins can still find it to review it');
  assert.equal((await get(item, admin)).status, 200);
  await call('admin/suspend-user', { as: admin, body: { userId: seller.id, suspended: false } });
  assert.ok(await listed(item), 'and returns when reinstated');
});

test('link previews describe the listing safely', async () => {
  const seller = await makeUser();
  const item = await makeListing(seller, { title: 'Bike "<script>alert(1)</script>" for sale' });
  const preview = (id) => call('page', { query: { type: 'item', id } });
  const res = await preview(item.id);
  assert.equal(res.status, 200);
  assert.match(res.body, /og:title/);
  assert.equal(res.body.includes('<script>'), false);
  await manage(seller, item, 'remove');
  const gone = await preview(item.id);
  assert.equal(gone.status, 404);
  assert.equal(gone.body.includes('for sale'), false);
});

// --- Relisting an auction that did not sell ---------------------------------

const stateOf = async (who, item) => (await call('items/mine', { as: who })).body.listings[item.id];
const relist = (who, item, auctionDuration = 7) => manage(who, item, 'relist', { auctionDuration });
const settle = (who, item) => call('orders/settle-auction', { as: who, body: { itemId: item.id } });

test('an auction nobody bid on can be run again as the same listing', async () => {
  const seller = await makeUser();
  const item = await makeAuction(seller, { price: 5000 });
  assert.equal((await stateOf(seller, item)).canRelist, false, 'still running');
  assert.equal((await relist(seller, item)).status, 409);

  await endAuction(item);
  assert.equal((await stateOf(seller, item)).canRelist, true);
  assert.equal((await relist(seller, item, 4)).status, 400, 'only the lengths on offer');
  const res = await relist(seller, item, 7);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.id, item.id);
  const days = (res.body.endAt - Date.now()) / 86400000;
  assert.ok(days > 6.9 && days <= 7, `ends in ${days} days`);
  assert.equal(res.body.currentBid, 5000);
  assert.equal((await stateOf(seller, item)).canRelist, false, 'running again');
  assert.equal((await relist(seller, item)).status, 409);
});

test('an auction that missed its reserve starts over with its bids cleared', async () => {
  const [seller, ben, other] = [await makeUser(), await makeUser(), await makeUser()];
  const item = await makeAuction(seller, { price: 5000, reservePrice: 20000 });
  assert.equal((await bid(ben, item, 6000)).status, 200);
  assert.equal((await relist(seller, item)).status, 409, 'not while it runs');
  await endAuction(item);

  assert.equal((await manage(seller, item, 'update', listingForm({ saleType: 'auc' }))).status, 409, 'bids still stop editing');
  assert.equal((await relist(other, item)).status, 404, 'only its seller');
  const res = await relist(seller, item, 3);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const stored = await row('items', item.id);
  assert.equal(stored.bids, 0);
  assert.equal(stored.highest_bidder_id, null);
  assert.equal(Number(stored.current_bid), 5000);
  assert.equal(Number(stored.reserve_price), 20000, 'the reserve stays');
  assert.ok(stored.relisted_at);

  const kept = await sql`SELECT cancelled_at FROM bid_history WHERE item_id = ${item.id}`;
  assert.equal(kept.length, 1, 'the old bid is kept');
  assert.ok(kept[0].cancelled_at, 'but no longer counts');
  assert.equal((await call('account/my-bids', { as: ben })).body.length, 0, 'it is no longer among the old bidder\'s bids');

  assert.equal((await bid(other, item, 5000)).status, 400, 'bidding starts again at the starting price');
  assert.equal((await bid(other, item, 5500)).status, 200);
});

test('an auction is not relisted while someone is owed it, or once it sold', async () => {
  const [seller, ben] = [await makeUser(), await makeUser()];
  const item = await makeAuction(seller, { price: 5000 });
  await bid(ben, item, 6000);
  await endAuction(item);
  assert.equal((await stateOf(seller, item)).canRelist, false, 'the winner has yet to pay');
  assert.equal((await relist(seller, item)).status, 409);

  assert.equal((await settle(ben, item)).status, 201);
  assert.equal((await stateOf(seller, item)).canRelist, false, 'the winner has an order');
  assert.equal((await relist(seller, item)).status, 409);

  const bought = await makeAuction(seller, { price: 5000 });
  await endAuction(bought);
  await sql`INSERT INTO orders (id, buyer_id, seller_id, item_id, item_title, amount, currency, shipping_cost, status, fulfillment, order_type, purchased_at)
    VALUES ('ord_bought', ${ben.id}, ${seller.id}, ${bought.id}, 'Bought', 5000, 'CRC', 0, 'escrow_held', 'pickup', 'buy_now', now())`;
  assert.equal((await stateOf(seller, bought)).canRelist, false, 'sold');
  assert.equal((await relist(seller, bought)).status, 409);

  const fixed = await makeListing(seller);
  assert.equal((await stateOf(seller, fixed)).canRelist, false, 'only auctions');
});

test('a winner who never paid can be passed over, and may win again after the relist', async () => {
  const [seller, ben] = [await makeUser(), await makeUser()];
  const item = await makeAuction(seller, { price: 5000 });
  await bid(ben, item, 6000);
  await endAuction(item);
  assert.equal((await settle(ben, item)).status, 201);
  await sql`UPDATE orders SET status = 'cancelled' WHERE item_id = ${item.id}`; // what cancelling an unpaid order does

  assert.equal((await stateOf(seller, item)).canRelist, true);
  assert.equal((await relist(seller, item, 3)).status, 200);

  assert.equal((await bid(ben, item, 5500)).status, 200);
  await endAuction(item);
  const after = await stateOf(seller, item);
  assert.equal(after.editBlocked, 'HAS_WINNER', 'the new winner is owed it, whatever happened before');
  assert.equal(after.canRelist, false);

  const again = await settle(ben, item);
  assert.equal(again.status, 201, 'a fresh order, not the cancelled one');
  assert.equal(again.body.amount, 5500);
  assert.notEqual(again.body.status, 'cancelled');
  assert.equal((await ordersFor(item)).length, 2);
});

test('relisting can change the starting price, reserve and Buy Now price', async () => {
  const [seller, ben] = [await makeUser(), await makeUser()];
  const item = await makeAuction(seller, { price: 5000, reservePrice: 20000, buyNowPrice: 30000 });
  await bid(ben, item, 6000);
  await endAuction(item);
  const stored = () => row('items', item.id);

  assert.equal((await relist(seller, item, 7)).status, 200);
  let now = await stored();
  assert.deepEqual([Number(now.price), Number(now.current_bid), Number(now.reserve_price), Number(now.buy_now_price)], [5000, 5000, 20000, 30000], 'nothing changes unless asked');

  await endAuction(item);
  const res = await manage(seller, item, 'relist', { auctionDuration: 3, price: 4000, reservePrice: 12000, buyNowPrice: 9000 });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual([res.body.price, res.body.currentBid, res.body.reservePrice, res.body.buyNowPrice], [4000, 4000, 12000, 9000]);
  assert.equal((await bid(ben, item, 4100)).status, 400, 'the first bid must beat the new price by an increment');
  assert.equal((await bid(ben, item, 4500)).status, 200);

  await endAuction(item);
  await sql`UPDATE bid_history SET cancelled_at = now()`; // so no one is owed it
  await sql`UPDATE items SET bids = 0, highest_bidder_id = NULL WHERE id = ${item.id}`;
  const cleared = await manage(seller, item, 'relist', { auctionDuration: 7, reservePrice: '', buyNowPrice: null });
  assert.equal(cleared.status, 200, JSON.stringify(cleared.body));
  now = await stored();
  assert.equal(now.reserve_price, null);
  assert.equal(now.buy_now_price, null);
  assert.equal(Number(now.price), 4000, 'the price stays when it is not sent');
});

test('relisting refuses prices that make no sense', async () => {
  const seller = await makeUser();
  const item = await makeAuction(seller, { price: 5000 });
  await endAuction(item);
  for (const body of [{ price: 0 }, { price: -5 }, { price: 'abc' }, { reservePrice: -1 }, { buyNowPrice: 'x' }]) {
    const res = await manage(seller, item, 'relist', { auctionDuration: 7, ...body });
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(res.body.error, 'INVALID_PRICE');
  }
  const low = await manage(seller, item, 'relist', { auctionDuration: 7, price: 5000, buyNowPrice: 5500 });
  assert.equal(low.body.error, 'BUY_NOW_TOO_LOW', 'at least 15% above the start, as on the Sell form');
  assert.equal(low.status, 400);
  assert.equal(Number((await row('items', item.id)).price), 5000, 'nothing was changed');
  assert.equal((await stateOf(seller, item)).canRelist, true, 'and it can still be relisted');
  assert.equal((await manage(seller, item, 'relist', { auctionDuration: 7, price: 5000, buyNowPrice: 5750 })).status, 200);
});
