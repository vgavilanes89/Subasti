// Signing up without a Costa Rican cédula: a request, a check by an admin, then an account.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, sql, PASSWORD } from '../support/app.mjs';

let address = 0;
const from = () => ({ 'x-forwarded-for': `10.2.0.${(address += 1)}` });

const requestBody = (over = {}) => ({
  documentType: 'passport', documentCountry: 'ES', documentNumber: 'x1234567', realName: 'Lucía Fernández Gil',
  profileName: 'LuciaF', email: 'lucia@example.test', password: PASSWORD, phoneCountry: 'ES', phone: '612 345 678',
  residenceCountry: 'ES', city: 'Madrid', acceptedTerms: true, ...over,
});
const send = (over) => call('signup-request', { body: requestBody(over), headers: from() });
const login = (email, password) => call('auth/login', { body: { email, password }, headers: from() });
const pendingRow = async () => (await sql`SELECT * FROM signup_requests WHERE status = 'pending' ORDER BY created_at DESC LIMIT 1`)[0];

beforeEach(async () => {
  await sql`DELETE FROM signup_requests`;
  await sql`DELETE FROM users WHERE email LIKE '%@example.test' AND cedula LIKE 'EXT-%'`;
});

test('a request is recorded, creates no account, and keeps only a hash of the password', async () => {
  const res = await send();
  assert.equal(res.status, 201);
  assert.match(res.body.reference, /^SUB-ID-[A-Z2-9]{6}$/);
  const row = await pendingRow();
  assert.equal(row.reference, res.body.reference);
  assert.equal(row.document_number, 'X1234567');
  assert.equal(row.residence_country, 'Spain');
  assert.equal(row.country_code, '+34');
  assert.equal(row.phone, '612345678');
  assert.notEqual(row.password_hash, PASSWORD);
  assert.equal((await sql`SELECT 1 FROM users WHERE email = 'lucia@example.test'`).length, 0);
});

test('until it is approved they cannot log in, and are told why', async () => {
  await send();
  const pending = await login('lucia@example.test', PASSWORD);
  assert.equal(pending.status, 403);
  assert.equal(pending.body.error, 'SIGNUP_PENDING');
  // Someone who doesn't know the password learns nothing.
  assert.equal((await login('lucia@example.test', 'not-the-password-99')).status, 401);
  assert.equal((await login('nobody@example.test', PASSWORD)).status, 401);
});

test('the details are checked', async () => {
  const error = async (over) => (await send(over)).body.error;
  assert.equal(await error({ documentType: 'library card' }), 'INVALID_DOCUMENT_TYPE');
  assert.equal(await error({ documentCountry: 'CR' }), 'INVALID_DOCUMENT_COUNTRY');
  assert.equal(await error({ documentCountry: 'ZZ' }), 'INVALID_DOCUMENT_COUNTRY');
  assert.equal(await error({ documentNumber: '12' }), 'INVALID_DOCUMENT_NUMBER');
  assert.equal(await error({ realName: '12' }), 'INVALID_NAME');
  assert.equal(await error({ profileName: 'has space' }), 'INVALID_PROFILE_NAME');
  assert.equal(await error({ email: 'nope' }), 'INVALID_EMAIL');
  assert.equal(await error({ phone: 'abc' }), 'INVALID_PHONE');
  assert.equal(await error({ residenceCountry: 'ZZ' }), 'INVALID_COUNTRY');
  assert.equal(await error({ city: '' }), 'INVALID_CITY');
  assert.equal(await error({ password: 'password123' }), 'WEAK_PASSWORD');
  assert.equal(await error({ password: 'LuciaF-2026-xyz' }), 'WEAK_PASSWORD'); // made of their own details
  assert.equal(await error({ acceptedTerms: 'true' }), 'TERMS_NOT_ACCEPTED');
  assert.equal((await sql`SELECT 1 FROM signup_requests`).length, 0);
});

test('names, emails and documents that are taken or already waiting are refused', async () => {
  const existing = await makeUser({ name: 'TakenName' });
  assert.equal((await send({ email: existing.email })).body.error, 'EMAIL_TAKEN');
  assert.equal((await send({ profileName: 'takenname' })).body.error, 'PROFILE_NAME_TAKEN');
  await sql`INSERT INTO businesses (user_id, cedula_juridica, legal_name, display_name, name_key) VALUES (${existing.id}, '3101000001', 'Casa Verde SA', 'Casa Verde', 'casaverde')`;
  assert.equal((await send({ profileName: 'CasaVerde' })).body.error, 'PROFILE_NAME_TAKEN');
  await sql`DELETE FROM businesses`;

  assert.equal((await send()).status, 201);
  assert.equal((await send()).body.error, 'REQUEST_PENDING');
  assert.equal((await send({ email: 'other@example.test', profileName: 'OtherName' })).body.error, 'REQUEST_PENDING'); // same document
  assert.equal((await send({ email: 'other@example.test', documentNumber: 'Y7654321' })).body.error, 'PROFILE_NAME_TAKEN');
});

test('only an admin sees or decides requests', async () => {
  await send();
  const person = await makeUser();
  assert.equal((await call('admin/signup-requests', { as: person })).status, 403);
  assert.equal((await call('admin/signup-requests', { as: person, body: { action: 'approve', id: 'x' } })).status, 403);
});

test('approving creates the account from the request', async () => {
  const admin = await makeUser({ admin: true });
  await send();
  const row = await pendingRow();

  const listed = await call('admin/signup-requests', { as: admin });
  assert.equal(listed.body.requests[0].documentNumber, 'X1234567');
  assert.equal(listed.body.requests[0].password_hash, undefined);

  const res = await call('admin/signup-requests', { as: admin, body: { action: 'approve', id: row.id } });
  assert.equal(res.status, 200);
  const user = (await sql`SELECT * FROM users WHERE email = 'lucia@example.test'`)[0];
  assert.equal(user.cedula, 'EXT-ES-X1234567');
  assert.equal(user.real_name, 'Lucía Fernández Gil');
  assert.equal(user.province, 'Spain');
  assert.equal(user.city, 'Madrid');
  assert.equal(user.country_code, '+34');
  assert.ok(user.terms_accepted_at);
  assert.ok(user.id_verified_at, 'an admin reviewed the document, so the identity is confirmed');
  assert.equal((await sql`SELECT status, user_id FROM signup_requests WHERE id = ${row.id}`)[0].user_id, String(user.id));

  const session = await login('lucia@example.test', PASSWORD);
  assert.equal(session.status, 200);
  assert.equal(session.body.profileName, 'LuciaF');
  // A second approval finds nothing waiting.
  assert.equal((await call('admin/signup-requests', { as: admin, body: { action: 'approve', id: row.id } })).status, 404);
});

test('an approval stops if the name or email was taken in the meantime', async () => {
  const admin = await makeUser({ admin: true });
  await send();
  const row = await pendingRow();
  await makeUser({ name: 'Rival' });
  await sql`UPDATE users SET profile_name = 'LuciaF' WHERE profile_name = 'Rival'`;
  const res = await call('admin/signup-requests', { as: admin, body: { action: 'approve', id: row.id } });
  assert.equal(res.status, 409);
  assert.equal(res.body.error, 'PROFILE_NAME_TAKEN');
  assert.equal((await sql`SELECT status FROM signup_requests WHERE id = ${row.id}`)[0].status, 'pending');
  assert.equal((await sql`SELECT 1 FROM users WHERE email = 'lucia@example.test'`).length, 0);
  await sql`DELETE FROM users WHERE profile_name = 'LuciaF'`;
});

test('a rejected request makes no account, says so at login, and can be sent again', async () => {
  const admin = await makeUser({ admin: true });
  await send();
  const row = await pendingRow();
  const res = await call('admin/signup-requests', { as: admin, body: { action: 'reject', id: row.id, note: 'The photo was blurry' } });
  assert.equal(res.status, 200);
  assert.equal((await sql`SELECT 1 FROM users WHERE email = 'lucia@example.test'`).length, 0);
  assert.equal((await login('lucia@example.test', PASSWORD)).body.error, 'SIGNUP_REJECTED');
  assert.equal((await send()).status, 201);
});

test('the WhatsApp number people send documents to', async () => {
  const admin = await makeUser({ admin: true });
  assert.equal((await call('signup-request', { query: { config: '1' } })).body.whatsappNumber, null);
  assert.equal((await call('admin/signup-requests', { as: admin, body: { action: 'setWhatsapp', number: '12' } })).body.error, 'INVALID_WHATSAPP_NUMBER');
  const saved = await call('admin/signup-requests', { as: admin, body: { action: 'setWhatsapp', number: '+506 8888-1111' } });
  assert.equal(saved.body.whatsappNumber, '50688881111');
  assert.equal((await call('signup-request', { query: { config: '1' } })).body.whatsappNumber, '50688881111');
  assert.equal((await send()).body.whatsappNumber, '50688881111');
});
