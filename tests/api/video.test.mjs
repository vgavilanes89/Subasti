// The optional listing video: who may upload, what a listing will accept, and
// that files nothing shows any more are deleted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, listingForm, row, resetDatabase } from '../support/app.mjs';
import { deleted } from '../support/blob.mjs';
import { MAX_VIDEO_BYTES } from '../../src/data/video.js';

test.beforeEach(() => resetDatabase());

const videoOf = (user, name = 'clip') => `https://abc123.public.blob.vercel-storage.com/videos/${user.id}-${name}.mp4`;
const publish = (seller, video) => call('items/create', { as: seller, body: listingForm({ video }) });
const edit = (seller, id, over = {}) => call('items/mine', { as: seller, body: { ...listingForm(over), action: 'update', id } });
const permission = (who, pathname, type = 'blob.generate-client-token') =>
  call('upload/video', { ...(who ? { as: who } : {}), body: { type, payload: { pathname } } });

test('a seller may upload only under their own name, within the limits', async () => {
  const [seller, other] = [await makeUser(), await makeUser()];
  assert.equal((await permission(null, `videos/${seller.id}-1.mp4`)).status, 401);
  const ok = await permission(seller, `videos/${seller.id}-1700000000000.mov`);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.allowed.maximumSizeInBytes, MAX_VIDEO_BYTES);
  assert.deepEqual(ok.body.allowed.allowedContentTypes, ['video/mp4', 'video/quicktime', 'video/webm']);
  for (const path of [`videos/${other.id}-1.mp4`, `items/${seller.id}-1.mp4`, `videos/${seller.id}-1.exe`, `videos/${seller.id}-1.mp4/../x.mp4`]) {
    assert.equal((await permission(seller, path)).status, 400, path);
  }
  assert.equal((await permission(seller, `videos/${seller.id}-1.mp4`, 'blob.upload-completed')).status, 400);
});

test('upload permissions are limited per hour', async () => {
  const seller = await makeUser();
  for (let i = 0; i < 10; i += 1) assert.equal((await permission(seller, `videos/${seller.id}-${i}.mp4`)).status, 200);
  assert.equal((await permission(seller, `videos/${seller.id}-99.mp4`)).status, 429);
});

test("a listing takes the seller's own video and nothing else", async () => {
  const [seller, other] = [await makeUser(), await makeUser()];
  for (const bad of [videoOf(other), 'https://evil.test/videos/x.mp4', `https://abc.public.blob.vercel-storage.com/items/${seller.id}-a.mp4`, 'javascript:alert(1)', 42]) {
    const res = await publish(seller, bad);
    assert.equal(res.status, 400, String(bad));
    assert.equal(res.body.error, 'INVALID_VIDEO');
  }
  const made = await publish(seller, videoOf(seller));
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal(made.body.video, videoOf(seller));
  assert.equal((await call('items/get', { query: { id: made.body.id } })).body.video, videoOf(seller));
  const card = (await call('items/list', { query: { ids: made.body.id } })).body.items[0];
  assert.equal('video' in card, false, 'cards stay small');
  assert.equal((await publish(seller, '')).body.video, null, 'it is optional');
});

test('editing keeps the video unless it is changed, and a replaced one is deleted', async () => {
  const seller = await makeUser();
  const { body: item } = await publish(seller, videoOf(seller, 'first'));
  const stored = async () => (await row('items', item.id)).video_url;
  deleted.length = 0;

  assert.equal((await edit(seller, item.id)).status, 200);
  assert.equal(await stored(), videoOf(seller, 'first'), 'not sent = kept');
  assert.equal(deleted.includes(videoOf(seller, 'first')), false);

  assert.equal((await edit(seller, item.id, { video: videoOf(seller, 'second') })).status, 200);
  assert.equal(await stored(), videoOf(seller, 'second'));
  assert.ok(deleted.includes(videoOf(seller, 'first')));

  assert.equal((await edit(seller, item.id, { video: '' })).status, 200);
  assert.equal(await stored(), null);
  assert.ok(deleted.includes(videoOf(seller, 'second')));
});

test('removing an untouched listing deletes its video', async () => {
  const seller = await makeUser();
  const { body: item } = await publish(seller, videoOf(seller));
  deleted.length = 0;
  assert.equal((await call('items/mine', { as: seller, body: { action: 'remove', id: item.id } })).status, 200);
  assert.ok(deleted.includes(videoOf(seller)));
});

test('staff can take a video down, but not put one up', async () => {
  const [seller, admin] = [await makeUser(), await makeUser({ admin: true })];
  const { body: item } = await publish(seller, videoOf(seller));
  const save = (over) => call('admin/update-item', { as: admin, body: { ...listingForm(), id: item.id, ...over } });
  deleted.length = 0;

  assert.equal((await save({ video: videoOf(admin) })).body.video, videoOf(seller), 'unchanged');
  const res = await save({ video: null });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.video, null);
  assert.ok(deleted.includes(videoOf(seller)));
});
