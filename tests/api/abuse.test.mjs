// Things that anyone, or anyone signed in, could do in bulk, and the sitemap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, makeListing, makeAuction, endAuction, sql } from '../support/app.mjs';
import { fingerprint } from '../../api/_lib/dbRateLimit.js';
import { MESSAGE_MAX } from '../../src/data/messageLimits.js';

const storedMessages = async (threadId) => (await sql`SELECT count(*)::int AS n FROM thread_messages WHERE thread_id = ${threadId}`)[0].n;

test('chat messages have a length limit and a speed limit', async () => {
  const seller = await makeUser();
  const buyer = await makeUser();
  const item = await makeListing(seller);
  const thread = (await call('messages/get-or-create-thread', { as: buyer, body: { itemId: item.id } })).body;
  const send = (text) => call('messages/send', { as: buyer, body: { threadId: thread.id, text } });

  const tooLong = await send('x'.repeat(MESSAGE_MAX + 1));
  assert.equal(tooLong.status, 400);
  assert.equal(tooLong.body.error, 'MESSAGE_TOO_LONG');
  assert.equal(await storedMessages(thread.id), 0);

  assert.equal((await send('x'.repeat(MESSAGE_MAX))).status, 200, 'the longest allowed message goes through');
  for (let i = 1; i < 30; i += 1) assert.equal((await send(`hello ${i}`)).status, 200);
  const flood = await send('one too many');
  assert.equal(flood.status, 429);
  assert.equal(flood.body.error, 'TOO_MANY_REQUESTS');
  assert.equal(await storedMessages(thread.id), 30);
});

test('uploads are limited per person', async () => {
  const user = await makeUser();
  const window = new Date(Math.floor(Date.now() / 3600000) * 3600000).toISOString();
  await sql`INSERT INTO rate_limits (bucket, window_start, hits) VALUES (${`upload:${user.id}`}, ${window}, 60)`;
  const res = await call('upload/image', { as: user, raw: 'not really a photo', headers: { 'content-type': 'image/png' } });
  assert.equal(res.status, 429);
});

test('view logging ignores junk and stops at a limit', async () => {
  const item = await makeListing(await makeUser());
  const views = async () => (await sql`SELECT count(*)::int AS n FROM item_view_events WHERE item_id = ${item.id}`)[0].n;
  const view = (itemId) => call('items/log-view', { body: { itemId } });

  assert.equal((await view('x'.repeat(101))).status, 400);
  assert.equal((await view('item_that_does_not_exist')).status, 204);
  const junk = (await sql`SELECT count(*)::int AS n FROM item_view_events WHERE item_id = 'item_that_does_not_exist'`)[0].n;
  assert.equal(junk, 0, 'nothing is stored for a listing that is not there');

  assert.equal((await view(item.id)).status, 204);
  assert.equal(await views(), 1);

  // The test caller's address, already at the hourly limit.
  const window = new Date(Math.floor(Date.now() / 3600000) * 3600000).toISOString();
  await sql`INSERT INTO rate_limits (bucket, window_start, hits) VALUES (${`view:${fingerprint('10.0.0.1')}`}, ${window}, 600)
    ON CONFLICT (bucket, window_start) DO UPDATE SET hits = 600`;
  assert.equal((await view(item.id)).status, 204);
  assert.equal(await views(), 1, 'over the limit, nothing more is stored');
});

test('the sitemap lists pages and open listings only', async () => {
  const seller = await makeUser();
  const open = await makeListing(seller, { title: 'Sitemap open' });
  const soldOut = await makeListing(seller, { title: 'Sitemap sold out', quantity: 1 });
  await sql`UPDATE items SET quantity = 0 WHERE id = ${soldOut.id}`;
  const removed = await makeListing(seller, { title: 'Sitemap removed' });
  await sql`UPDATE items SET removed_at = now() WHERE id = ${removed.id}`;
  const running = await makeAuction(seller, { title: 'Sitemap running auction' });
  const ended = await makeAuction(seller, { title: 'Sitemap ended auction' });
  await endAuction(ended);
  const suspended = await makeUser();
  const hidden = await makeListing(suspended, { title: 'Sitemap from a suspended seller' });
  await sql`UPDATE users SET is_suspended = TRUE WHERE id::text = ${suspended.id}`;

  const res = await call('sitemap');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /xml/);
  const xml = String(res.body);
  assert.match(xml, /<loc>https?:\/\/[^<]+\/about<\/loc>/);
  for (const item of [open, running]) assert.ok(xml.includes(`/item/${item.id}<`), item.title);
  for (const item of [soldOut, removed, ended, hidden]) assert.ok(!xml.includes(`/item/${item.id}<`), item.title);
});
