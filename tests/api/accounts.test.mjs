// Signing up, signing in, and the links sent by email.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, listingForm, sql, PASSWORD } from '../support/app.mjs';
import { createCedulaToken } from '../../api/_lib/cedulaToken.js';
import { createResetToken } from '../../api/_lib/passwordReset.js';
import { createEmailToken } from '../../api/_lib/emailConfirm.js';
import { createSessionToken, verifySessionToken } from '../../api/_lib/session.js';

// Each request from its own address, so the per-address rate limits don't trip.
let address = 0;
const from = () => ({ 'x-forwarded-for': `10.1.0.${(address += 1)}` });

const signupBody = (over = {}) => ({
  cedula: '109990001', realName: 'Typed By The Browser', profileName: 'NewPerson', email: 'new@example.test',
  password: PASSWORD, countryCode: '+506', phone: '88881111', province: 'San José', city: 'San José',
  verificationToken: createCedulaToken('109990001', 'Verified Name From Registry'), acceptedTerms: true, ...over,
});
const signup = (over) => call('auth/signup', { body: signupBody(over), headers: from() });
const login = (email, password) => call('auth/login', { body: { email, password }, headers: from() });
const account = async (email) => (await sql`SELECT * FROM users WHERE email = ${email}`)[0];

test('sign-up needs a verified ID, agreement to the terms and a strong password', async () => {
  assert.equal((await signup({ verificationToken: undefined })).body.error, 'CEDULA_NOT_VERIFIED');
  assert.equal((await signup({ verificationToken: createCedulaToken('999999999', 'Someone Else') })).body.error, 'CEDULA_NOT_VERIFIED');
  assert.equal((await signup({ acceptedTerms: 'true' })).body.error, 'TERMS_NOT_ACCEPTED');
  assert.equal((await signup({ password: 'password123' })).status, 400);
  assert.equal(await account('new@example.test'), undefined);
});

test('a new account takes its name from the ID check and starts signed in', async () => {
  const res = await signup();
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.match(res.headers['set-cookie'], /HttpOnly/);
  assert.match(res.headers['set-cookie'], /SameSite=Lax/);
  const stored = await account('new@example.test');
  assert.equal(stored.real_name, 'Verified Name From Registry');
  assert.notEqual(stored.password_hash, PASSWORD);
  assert.ok(stored.terms_accepted_at);
  assert.equal(JSON.stringify(res.body).includes(stored.password_hash), false);
  assert.equal((await signup()).status, 409, 'the same details cannot register twice');
});

test('signing in', async () => {
  const user = await makeUser();
  assert.equal((await login(user.email, 'wrong-password-1')).status, 401);
  assert.equal((await login('nobody@example.test', PASSWORD)).status, 401);
  const ok = await login(user.email, PASSWORD);
  assert.equal(ok.status, 200);
  const token = ok.headers['set-cookie'].split(';')[0].split('=')[1];
  assert.equal(String(verifySessionToken(token)), user.id);
  const banned = await makeUser({ suspended: true });
  assert.equal((await login(banned.email, PASSWORD)).body.error, 'ACCOUNT_SUSPENDED');
});

test('a public profile gives away no contact or identity details', async () => {
  const user = await makeUser();
  const res = await call('users/get', { query: { id: user.id } });
  assert.equal(res.status, 200);
  for (const field of ['email', 'cedula', 'phone', 'realName', 'accountNumber', 'passwordHash']) {
    assert.equal(field in res.body, false, field);
  }
});

test('a reset link works once, and the answer does not reveal who has an account', async () => {
  const user = await makeUser();
  const known = await call('auth/forgot-password', { body: { email: user.email }, headers: from() });
  const unknown = await call('auth/forgot-password', { body: { email: 'nobody@example.test' }, headers: from() });
  assert.deepEqual(known.body, unknown.body);

  const token = createResetToken((await sql`SELECT * FROM users WHERE id = ${user.id}`)[0]);
  const reset = (password) => call('auth/reset-password', { body: { token, password }, headers: from() });
  assert.equal((await reset('harbor-lantern-quiet-7')).status, 200);
  assert.equal((await reset('another-good-one-88')).body.error, 'INVALID_OR_EXPIRED_LINK');
  assert.equal((await login(user.email, 'harbor-lantern-quiet-7')).status, 200);
});

test('one kind of token cannot be used as another', async () => {
  const user = await makeUser();
  const row = (await sql`SELECT * FROM users WHERE id = ${user.id}`)[0];
  for (const token of [createResetToken(row), createEmailToken(row), createCedulaToken('109990002', 'A')]) {
    assert.equal(verifySessionToken(token), null);
  }
  const res = await call('auth/reset-password', {
    body: { token: createSessionToken(user.id), password: 'harbor-lantern-quiet-7' }, headers: from(),
  });
  assert.equal(res.body.error, 'INVALID_OR_EXPIRED_LINK');
});

test('with email confirmation on, a new account can only browse until it confirms', async (t) => {
  process.env.REQUIRE_EMAIL_CONFIRMATION = 'true';
  t.after(() => { delete process.env.REQUIRE_EMAIL_CONFIRMATION; });
  const res = await signup({
    cedula: '109990003', profileName: 'Unconfirmed', email: 'unconfirmed@example.test', phone: '88882222',
    verificationToken: createCedulaToken('109990003', 'Not Yet Confirmed'),
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.emailUnconfirmed, true);
  const me = { id: res.body.id };
  assert.equal((await call('items/create', { as: me, body: listingForm() })).body.error, 'EMAIL_NOT_CONFIRMED');
  assert.equal((await call('orders/list', { as: me, query: {} })).status, 200);

  const row = await account('unconfirmed@example.test');
  assert.equal((await call('auth/verify-email', { body: { token: 'nonsense' } })).status, 400);
  const oldLink = createEmailToken({ ...row, email: 'old-address@example.test' });
  assert.equal((await call('auth/verify-email', { body: { token: oldLink } })).status, 400);
  assert.equal((await call('auth/verify-email', { body: { token: createEmailToken(row) } })).status, 200);
  assert.equal((await call('items/create', { as: me, body: listingForm() })).status, 201);

  const existing = await makeUser();
  assert.equal((await call('items/create', { as: existing, body: listingForm() })).status, 201, 'older accounts are not asked');
});

test('auth/me answers null, not an error, when nobody is signed in', async () => {
  const anon = await call('auth/me');
  assert.equal(anon.status, 200);
  assert.equal(anon.body, null);
  const user = await makeUser();
  const me = await call('auth/me', { as: user });
  assert.equal(me.status, 200);
  assert.equal(me.body.id, user.id);
});
