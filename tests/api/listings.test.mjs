// Publishing, editing, removing and showing listings.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  call, makeUser, makeListing, makeAuction, bid, listingForm, row, sql,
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
