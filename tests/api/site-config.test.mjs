// The public details the chat button needs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, sql } from '../support/app.mjs';

test('the WhatsApp number is public, and null until an admin sets it', async () => {
  await sql`DELETE FROM platform_settings WHERE key = 'whatsapp_number'`;
  const before = await call('site-config');
  assert.equal(before.status, 200);
  assert.equal(before.body.whatsappNumber, null);

  const admin = await makeUser({ admin: true });
  assert.equal((await call('admin/signup-requests', { as: admin, body: { action: 'setWhatsapp', number: '+506 8888 1111' } })).status, 200);
  assert.equal((await call('site-config')).body.whatsappNumber, '50688881111');
});

test('nothing else about the site or its people comes with it', async () => {
  assert.deepEqual(Object.keys((await call('site-config')).body), ['whatsappNumber']);
  assert.equal((await call('site-config', { method: 'POST', body: {} })).status, 405);
});
