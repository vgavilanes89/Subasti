// Browsing listings a page at a time: what is shown, how it is searched and
// sorted, and what the other lists return.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, makeListing, makeAuction, endAuction, sql } from '../support/app.mjs';
import { SEARCH_TEXT, ACCENTS } from '../../api/_lib/catalog.js';
import { normalizeSearch } from '../../src/lib/search.js';

const browse = async (query = {}) => (await call('items/list', { query })).body;
const titles = (page) => page.items.map((i) => i.title);

test('the accent table lines up, and matches what the browser does', async () => {
  assert.equal([...ACCENTS.from].length, [...ACCENTS.to].length);
  const sample = 'ÁÉÍÓÚ Ñandú Cámara Réflex Ü ç àèìòù';
  const item = await makeListing(await makeUser(), { title: sample, category: 'Electronics' });
  const stored = (await sql.query(`SELECT ${SEARCH_TEXT} AS t FROM items WHERE id = $1`, [item.id]))[0].t;
  assert.equal(stored.trim(), `${normalizeSearch(sample)} electronics`);
});

test('listings come a page at a time, with a total and whether there is more', async () => {
  const seller = await makeUser();
  for (let i = 1; i <= 30; i += 1) await makeListing(seller, { title: `Paged listing number ${String(i).padStart(2, '0')}` });
  const first = await browse({ seller: seller.id });
  assert.equal(first.items.length, 24);
  assert.equal(first.total, 30);
  assert.equal(first.hasMore, true);
  const second = await browse({ seller: seller.id, page: '1' });
  assert.equal(second.items.length, 6);
  assert.equal(second.hasMore, false);
  const seen = new Set([...first.items, ...second.items].map((i) => i.id));
  assert.equal(seen.size, 30, 'no listing twice, none missing');
  const small = await browse({ seller: seller.id, limit: '5' });
  assert.equal(small.items.length, 5);
  assert.equal(small.hasMore, true);
  assert.equal((await browse({ seller: seller.id, page: '50' })).items.length, 0);
});

test('a card has what a card shows and nothing more, and never a reserve', async () => {
  const seller = await makeUser();
  const item = await makeAuction(seller, { title: 'Card shape check', reservePrice: 9000, description: 'A long description that a card has no use for at all.' });
  const res = await call('items/list', { as: seller, query: { seller: seller.id } });
  const card = res.body.items.find((i) => i.id === item.id);
  assert.equal(card.title, 'Card shape check');
  for (const key of ['description', 'images', 'attributes', 'reservePrice']) assert.equal(key in card, false, key);
  for (const key of ['id', 'image', 'currentBid', 'endAt', 'saleType', 'sellerId', 'quantity', 'shippingCost']) assert.ok(key in card, key);
  assert.equal(card.brand, '', 'no brand, nothing to put in front of the title');
});

test('only what can be bought or bid on is browsable', async () => {
  const seller = await makeUser();
  const open = await makeListing(seller, { title: 'Browse open' });
  const soldOut = await makeListing(seller, { title: 'Browse sold out' });
  await sql`UPDATE items SET quantity = 0 WHERE id = ${soldOut.id}`;
  const removed = await makeListing(seller, { title: 'Browse removed' });
  await sql`UPDATE items SET removed_at = now() WHERE id = ${removed.id}`;
  const live = await makeAuction(seller, { title: 'Browse live auction' });
  const over = await makeAuction(seller, { title: 'Browse ended auction' });
  await endAuction(over);
  const page = await browse({ seller: seller.id });
  assert.deepEqual(titles(page).sort(), [open.title, live.title].sort());
});

test('search ignores accents and capitals, and quotes are just letters', async () => {
  const seller = await makeUser();
  await makeListing(seller, { title: 'Cámara Réflex Canon', category: 'Electronics' });
  await makeListing(seller, { title: 'Bicicleta de montaña', category: 'Sports' });
  await makeListing(seller, { title: "Reloj d'Oro 100% real_", category: 'Watches' });
  assert.deepEqual(titles(await browse({ q: 'CAMARA reflex', seller: seller.id })), ['Cámara Réflex Canon']);
  assert.deepEqual(titles(await browse({ q: 'montana', seller: seller.id })), ['Bicicleta de montaña']);
  assert.deepEqual(titles(await browse({ q: 'sports', seller: seller.id })), ['Bicicleta de montaña'], 'the category counts too');
  assert.deepEqual(titles(await browse({ q: "d'oro", seller: seller.id })), ["Reloj d'Oro 100% real_"]);
  assert.equal((await browse({ q: '100%', seller: seller.id })).items.length, 1, '% is not a wildcard');
  assert.equal((await browse({ q: '%', seller: seller.id })).items.length, 1, 'and matches only a real %');
  assert.equal((await browse({ q: "'; DROP TABLE items; --", seller: seller.id })).items.length, 0);
  assert.ok((await browse({ seller: seller.id })).items.length >= 3, 'and nothing was dropped');
});

test('category and subcategory narrow the list', async () => {
  const seller = await makeUser();
  await makeListing(seller, { title: 'Filter phone', category: 'Electronics', subCategory: 'Celulares' });
  await makeListing(seller, { title: 'Filter laptop', category: 'Electronics', subCategory: 'Computadoras' });
  await makeListing(seller, { title: 'Filter chair', category: 'Home', subCategory: 'Muebles' });
  assert.equal((await browse({ seller: seller.id, cat: 'Electronics' })).total, 2);
  assert.deepEqual(titles(await browse({ seller: seller.id, cat: 'Electronics', sub: 'Celulares' })), ['Filter phone']);
  assert.equal((await browse({ seller: seller.id, cat: '*', sub: '*' })).total, 3);
});

test('every way of sorting works, and a made-up one falls back to newest', async () => {
  const seller = await makeUser();
  const cheap = await makeListing(seller, { title: 'Sort B cheap', price: 1000 });
  const dear = await makeListing(seller, { title: 'Sort A dear', price: 90000 });
  const auction = await makeAuction(seller, { title: 'Sort C auction', price: 5000 });
  await sql`UPDATE items SET created_at = now() - interval '3 hours' WHERE id = ${cheap.id}`;
  await sql`UPDATE items SET created_at = now() - interval '2 hours' WHERE id = ${dear.id}`;
  const order = async (sort) => titles(await browse({ seller: seller.id, sort }));
  assert.deepEqual(await order('newest'), ['Sort C auction', 'Sort A dear', 'Sort B cheap']);
  assert.deepEqual(await order('pAsc'), ['Sort B cheap', 'Sort C auction', 'Sort A dear']);
  assert.deepEqual(await order('pDesc'), ['Sort A dear', 'Sort C auction', 'Sort B cheap']);
  assert.deepEqual(await order('titleAsc'), ['Sort A dear', 'Sort B cheap', 'Sort C auction']);
  assert.deepEqual(await order('titleDesc'), ['Sort C auction', 'Sort B cheap', 'Sort A dear']);
  assert.equal((await order('endingSoon'))[0], 'Sort C auction');
  assert.equal((await order('auctionsFirst'))[0], 'Sort C auction');
  assert.equal((await order('buyFirst'))[2], 'Sort C auction');
  assert.equal((await order('mostBids')).length, 3);
  assert.deepEqual(await order('nonsense; DROP TABLE items'), await order('newest'));
  assert.ok(auction.id);
});

test('a suspended seller is not browsable', async () => {
  const seller = await makeUser();
  await makeListing(seller, { title: 'Suspended seller listing' });
  await sql`UPDATE users SET is_suspended = TRUE WHERE id::text = ${seller.id}`;
  assert.equal((await browse({ seller: seller.id })).total, 0);
});

test('listings by id include ended and sold out ones, but not removed ones, and at most 50', async () => {
  const seller = await makeUser();
  const open = await makeListing(seller, { title: 'Ids listing open' });
  const over = await makeAuction(seller, { title: 'Ids listing ended' });
  await endAuction(over);
  const gone = await makeListing(seller, { title: 'Ids listing removed' });
  await sql`UPDATE items SET removed_at = now() WHERE id = ${gone.id}`;
  const res = await call('items/list', { query: { ids: [open.id, over.id, gone.id, 'item_nothing', open.id].join(',') } });
  assert.deepEqual(res.body.items.map((i) => i.title).sort(), ['Ids listing ended', 'Ids listing open']);
  assert.equal(res.headers['cache-control'], 'no-store');
  const many = await call('items/list', { query: { ids: Array.from({ length: 80 }, (_, i) => `item_${i}`).join(',') } });
  assert.deepEqual(many.body.items, []);
});

test("a seller's own list needs sign-in, keeps ended listings and shows the reserve", async () => {
  const seller = await makeUser();
  const other = await makeUser();
  const live = await makeListing(seller, { title: 'Mine listing live' });
  const over = await makeAuction(seller, { title: 'Mine listing ended', reservePrice: 8000 });
  await endAuction(over);
  await makeListing(other, { title: 'Not mine at all' });
  assert.equal((await call('items/list', { query: { mine: '1' } })).status, 401);
  const res = await call('items/list', { as: seller, query: { mine: '1' } });
  assert.deepEqual(res.body.items.map((i) => i.title).sort(), ['Mine listing ended', 'Mine listing live']);
  assert.equal(res.body.items.find((i) => i.id === over.id).reservePrice, 8000);
  assert.ok(Array.isArray(res.body.items.find((i) => i.id === live.id).images), 'the full listing');
  assert.match(res.headers['cache-control'], /no-store/);
});

test('the browsing page may be kept for a few seconds; nothing personal is on it', async () => {
  const res = await call('items/list', { as: await makeUser(), query: {} });
  assert.match(res.headers['cache-control'], /public.*s-maxage=10/);
  assert.equal(JSON.stringify(res.body).includes('reservePrice'), false);
});

test('the admin list is for admins, searchable, and carries the totals', async () => {
  const seller = await makeUser();
  const admin = await makeUser({ admin: true });
  const a = await makeListing(seller, { title: 'Admin list apple', currency: 'CRC', price: 4000 });
  await makeListing(seller, { title: 'Admin list banana', currency: 'USD', price: 20 });
  const gone = await makeListing(seller, { title: 'Admin list removed' });
  await sql`UPDATE items SET removed_at = now() WHERE id = ${gone.id}`;
  assert.equal((await call('admin/items', { as: seller })).status, 403);
  const all = (await call('admin/items', { as: admin })).body;
  assert.ok(all.items.some((i) => i.id === a.id));
  assert.ok(!all.items.some((i) => i.id === gone.id));
  assert.equal(all.stats.totalItems, (await sql`SELECT count(*)::int AS n FROM items WHERE removed_at IS NULL`)[0].n);
  assert.ok(all.stats.valueByCurrency.CRC >= 4000 && all.stats.valueByCurrency.USD >= 20);
  const found = (await call('admin/items', { as: admin, query: { q: 'APPLE' } })).body;
  assert.deepEqual(found.items.map((i) => i.title), ['Admin list apple']);
  assert.equal((await call('admin/items', { as: admin, query: { q: a.id } })).body.items.length, 1, 'by id');
  assert.ok('description' in found.items[0], 'the full listing, for editing');
});

test('a card carries the brand, and only the brand, of the extra details', async () => {
  const seller = await makeUser();
  const item = await makeAuction(seller, {
    title: 'Galaxy S24 128GB', category: 'Electrónicos', subCategory: 'Celulares', attributes: { brand: 'samsung', model: 'S24' },
  });
  const res = await call('items/list', { query: { seller: seller.id } });
  const card = res.body.items.find((i) => i.id === item.id);
  assert.equal(card.brand, 'samsung');
  assert.equal('attributes' in card, false);
});
