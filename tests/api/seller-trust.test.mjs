// What buyers see about a seller: member since, completed sales, and whether
// their identity was confirmed (automatically at sign-up, or by an admin).
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, sql, PASSWORD } from '../support/app.mjs';
import { createCedulaToken } from '../../api/_lib/cedulaToken.js';

let orders = 0;
const order = async (seller, buyer, status) => {
  orders += 1;
  await sql`INSERT INTO orders (id, buyer_id, seller_id, item_id, item_title, amount, currency, shipping_cost, status, fulfillment, order_type, purchased_at)
    VALUES (${`ord_trust_${orders}`}, ${buyer.id}, ${seller.id}, 'item_none', 'Something', 10000, 'CRC', 0, ${status}, 'pickup', 'buy_now', now())`;
};
const profile = async (who) => (await call('users/get', { query: { id: who.id } })).body;

test('a new seller shows no sales yet, is not verified, and has a member-since date', async () => {
  const seller = await makeUser();
  const p = await profile(seller);
  assert.equal(p.salesCount, 0);
  assert.equal(p.idVerified, false);
  assert.ok(p.memberSince > Date.now() - 60000, 'the date the account was made');
});

test('only sales that went all the way through are counted', async () => {
  const seller = await makeUser();
  const buyer = await makeUser();
  for (const status of ['completed', 'completed', 'escrow_held', 'shipped', 'refunded', 'cancelled', 'claim_pending']) {
    await order(seller, buyer, status);
  }
  assert.equal((await profile(seller)).salesCount, 2);
  assert.equal((await profile(buyer)).salesCount, 0, 'buying is not selling');
});

test('the public profile leaks nothing private while adding these signals', async () => {
  const p = await profile(await makeUser());
  for (const key of ['cedula', 'email', 'phone', 'accountNumber', 'realName', 'id_verified_by', 'idVerifiedAt']) {
    assert.equal(key in p, false, key);
  }
});

test('an account made through the cédula check is verified from the start', async () => {
  const res = await call('auth/signup', {
    headers: { 'x-forwarded-for': '10.9.9.9' },
    body: {
      cedula: '109990777', profileName: 'CheckedPerson', email: 'checked@example.test', password: PASSWORD,
      countryCode: '+506', phone: '88887777', province: 'San José', city: 'San José',
      verificationToken: createCedulaToken('109990777', 'Registry Name'), acceptedTerms: true,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal((await profile({ id: res.body.id })).idVerified, true);
});

test('an admin can mark and unmark an account as ID verified, nobody else can', async () => {
  const admin = await makeUser({ admin: true });
  const seller = await makeUser();
  const stranger = await makeUser();
  const set = (as, verified) => call('admin/update-user', { as, body: { userId: seller.id, action: 'setIdVerified', verified } });

  assert.equal((await set(stranger, true)).status, 403);
  assert.equal((await profile(seller)).idVerified, false);

  const on = await set(admin, true);
  assert.equal(on.status, 200);
  assert.equal(on.body.idVerified, true);
  assert.equal((await profile(seller)).idVerified, true);
  const [row] = await sql`SELECT id_verified_by FROM users WHERE id::text = ${seller.id}`;
  assert.equal(row.id_verified_by, admin.id, 'who checked is recorded');

  assert.equal((await set(admin, false)).body.idVerified, false);
  assert.equal((await profile(seller)).idVerified, false);
  assert.equal((await call('admin/update-user', { as: admin, body: { userId: '999999', action: 'setIdVerified', verified: true } })).status, 404);
});
