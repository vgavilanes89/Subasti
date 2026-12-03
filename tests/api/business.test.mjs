// Business accounts: the registry lookup, becoming a business, the public page's data, moderation.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, makeListing, sql } from '../support/app.mjs';

// One company number can belong to one account, across the whole database.
beforeEach(async () => { await sql`DELETE FROM businesses`; });

const biz = (as, body) => call('business', { as, body });
const REGISTRY = { data: { businessName: 'ENLACES CASUALES COSTA RICA SOCIEDAD ANONIMA', documentNumber: '3101122876', documentType: 'NITE' }, signature: { message: 'Certified by Verifik.co' }, id: 'U6IYC' };

async function withRegistry(answer, fn) {
  const real = globalThis.fetch;
  const asked = [];
  process.env.VERIFIK_API_KEY = 'test-key';
  globalThis.fetch = async (url, options) => {
    asked.push({ url: String(url), options });
    const { status = 200, body = {} } = answer;
    return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
  };
  try {
    return await fn(asked);
  } finally {
    globalThis.fetch = real;
    delete process.env.VERIFIK_API_KEY;
  }
}

// Looks a company up and saves it as the person's business.
async function becomeBusiness(me, over = {}, cedulaJuridica = '3-101-122876') {
  const found = await withRegistry({ body: REGISTRY }, () => biz(me, { action: 'lookup', cedulaJuridica }));
  assert.equal(found.status, 200, JSON.stringify(found.body));
  return biz(me, { action: 'save', cedulaJuridica: found.body.cedulaJuridica, token: found.body.token, displayName: 'Casual Shop', description: 'We sell things.', ...over });
}

test('a company is looked up by its cédula jurídica', async () => {
  const me = await makeUser();
  await withRegistry({ body: REGISTRY }, async (asked) => {
    const res = await biz(me, { action: 'lookup', cedulaJuridica: '3-101-122876' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.cedulaJuridica, '3101122876');
    assert.equal(res.body.legalName, 'Enlaces Casuales Costa Rica Sociedad Anonima');
    assert.ok(res.body.token);
    assert.equal(asked.length, 1);
    assert.ok(asked[0].url.includes('/v2/cr/company'));
    assert.ok(asked[0].url.includes('documentType=NITE'));
    assert.ok(asked[0].url.includes('documentNumber=3101122876'));
    assert.equal(asked[0].options.headers.Authorization, 'Bearer test-key');
  });
});

test('a lookup that cannot work says why, and costs nothing when it should not run', async () => {
  const me = await makeUser();
  for (const bad of ['', '123', '1101122876', '310112287a']) {
    assert.equal((await biz(me, { action: 'lookup', cedulaJuridica: bad })).body.error, 'invalid_cedula_juridica', bad);
  }
  assert.equal((await biz(me, { action: 'lookup', cedulaJuridica: '3101122876' })).body.error, 'lookup_unavailable', 'no key set');
  assert.equal((await call('business', { body: { action: 'lookup', cedulaJuridica: '3101122876' } })).status, 401);

  await withRegistry({ status: 404 }, async () => assert.equal((await biz(me, { action: 'lookup', cedulaJuridica: '3101122876' })).status, 404));
  await withRegistry({ body: { data: {} } }, async () => assert.equal((await biz(me, { action: 'lookup', cedulaJuridica: '3101122876' })).body.error, 'not_found'));
  await withRegistry({ status: 402 }, async () => assert.equal((await biz(me, { action: 'lookup', cedulaJuridica: '3101122876' })).body.error, 'lookup_unavailable'));
  await withRegistry({ status: 500 }, async () => assert.equal((await biz(me, { action: 'lookup', cedulaJuridica: '3101122876' })).body.error, 'lookup_failed'));
});

test('someone becomes a business, and it shows on their public profile and their own', async () => {
  const me = await makeUser();
  const made = await becomeBusiness(me, { website: 'casual.example.cr', phone: '+506 2222 3333' });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal(made.body.business.name, 'Casual Shop');
  assert.equal(made.body.business.legalName, 'Enlaces Casuales Costa Rica Sociedad Anonima');
  assert.equal(made.body.business.cedulaJuridica, '3-101-122876');
  assert.equal(made.body.business.website, 'https://casual.example.cr/');
  assert.equal(made.body.business.status, 'active');

  const mine = await call('business', { as: me });
  assert.equal(mine.body.business.name, 'Casual Shop');
  assert.equal((await call('business', { as: await makeUser() })).body.business, null);

  const publicProfile = (await call('users/get', { query: { id: me.id } })).body;
  assert.equal(publicProfile.business.name, 'Casual Shop');
  assert.equal(publicProfile.business.description, 'We sell things.');
  assert.ok(!('status' in publicProfile.business));
  assert.ok(!JSON.stringify(publicProfile).includes(me.email), 'no email on the public page');

  const session = (await call('auth/me', { as: me })).body;
  assert.equal(session.business.name, 'Casual Shop');
  assert.equal((await call('users/get', { query: { id: (await makeUser()).id } })).body.business, null);
});

test('a business cannot be made up: it needs the registry answer, for this person and this number', async () => {
  const me = await makeUser();
  const other = await makeUser();
  const form = { action: 'save', displayName: 'Casual Shop' };
  assert.equal((await biz(me, { ...form, cedulaJuridica: '3101122876' })).body.error, 'BUSINESS_NOT_VERIFIED');
  assert.equal((await biz(me, { ...form, cedulaJuridica: '3101122876', token: 'junk' })).body.error, 'BUSINESS_NOT_VERIFIED');

  const found = await withRegistry({ body: REGISTRY }, () => biz(me, { action: 'lookup', cedulaJuridica: '3101122876' }));
  // Someone else's proof, or the proof for another number, is no use.
  assert.equal((await biz(other, { ...form, cedulaJuridica: '3101122876', token: found.body.token })).body.error, 'BUSINESS_NOT_VERIFIED');
  assert.equal((await biz(me, { ...form, cedulaJuridica: '3101999999', token: found.body.token })).body.error, 'BUSINESS_NOT_VERIFIED');
  assert.equal((await biz(me, { ...form, cedulaJuridica: '3101122876', token: found.body.token })).status, 201);
});

test('one company belongs to one account, and nobody pays to look up one that is taken', async () => {
  const first = await makeUser();
  const second = await makeUser();
  assert.equal((await becomeBusiness(first)).status, 201);
  await withRegistry({ body: REGISTRY }, async (asked) => {
    assert.equal((await biz(second, { action: 'lookup', cedulaJuridica: '3101122876' })).body.error, 'BUSINESS_TAKEN');
    assert.equal((await biz(first, { action: 'lookup', cedulaJuridica: '3101122876' })).body.error, 'ALREADY_YOUR_BUSINESS');
    assert.equal(asked.length, 0, 'no paid lookups');
  });
});

test('names: a business cannot take the name of another business or of a person', async () => {
  const first = await makeUser();
  const second = await makeUser();
    assert.equal((await becomeBusiness(first, { displayName: 'Casa Verde CR' })).status, 201);
  const person = await makeUser({ name: 'TiendaOnline' });

  const found = await withRegistry({ body: { data: { businessName: 'OTRA EMPRESA SA' } } }, () => biz(second, { action: 'lookup', cedulaJuridica: '3101000001' }));
  const attempt = (displayName) => biz(second, { action: 'save', cedulaJuridica: '3101000001', token: found.body.token, displayName });
  assert.equal((await attempt('casa  verde cr')).body.error, 'BUSINESS_NAME_TAKEN', 'same name, spaced and cased differently');
  assert.equal((await attempt('Casa Verde CR')).status, 409);

  const third = await makeUser();
  const f3 = await withRegistry({ body: { data: { businessName: 'TERCERA EMPRESA SA' } } }, () => biz(third, { action: 'lookup', cedulaJuridica: '3101000003' }));
  assert.equal((await biz(third, { action: 'save', cedulaJuridica: '3101000003', token: f3.body.token, displayName: person.profileName })).body.error, 'BUSINESS_NAME_TAKEN', "a person's profile name");

  // And a person can't rename themselves into a business's name.
  const rename = await call('account/update-profile', { as: second, body: { profileName: 'CasaVerdeCR2', phone: '88888888' } });
  assert.equal(rename.status, 200);
  const clash = await call('account/update-profile', { as: second, body: { profileName: 'CasaVerdeCR', phone: '88888888' } });
  assert.equal(clash.status, 409, 'matches the business Casa Verde CR');
});

test('the owner can change the profile, and what they write is checked', async () => {
  const me = await makeUser();
  await becomeBusiness(me);
  const edit = await biz(me, { action: 'save', displayName: 'Casual Shop CR', description: 'New text', website: '', phone: '' });
  assert.equal(edit.status, 200, JSON.stringify(edit.body));
  assert.equal(edit.body.business.name, 'Casual Shop CR');
  assert.equal(edit.body.business.website, null);
  assert.equal(edit.body.business.legalName, 'Enlaces Casuales Costa Rica Sociedad Anonima', 'the registered name does not change');

  const bad = (over) => biz(me, { action: 'save', displayName: 'Casual Shop CR', ...over });
  assert.equal((await bad({ displayName: 'ab' })).body.error, 'INVALID_BUSINESS_NAME');
  assert.equal((await bad({ displayName: 'visit www.shop.cr now' })).body.error, 'INVALID_BUSINESS_NAME');
  assert.equal((await bad({ displayName: 'x'.repeat(61) })).body.error, 'INVALID_BUSINESS_NAME');
  assert.equal((await bad({ website: 'javascript:alert(1)' })).body.error, 'INVALID_WEBSITE');
  assert.equal((await bad({ website: 'not a url' })).body.error, 'INVALID_WEBSITE');
  assert.equal((await bad({ phone: 'abc' })).body.error, 'INVALID_BUSINESS_PHONE');
  assert.equal((await bad({ description: 'x'.repeat(1001) })).body.error, 'INVALID_BUSINESS_DESCRIPTION');
});

test('stopping being a business frees the company, and the listings stay', async () => {
  const me = await makeUser();
  const item = await makeListing(me);
  await becomeBusiness(me);
  assert.equal((await biz(me, { action: 'remove' })).status, 200);
  assert.equal((await call('users/get', { query: { id: me.id } })).body.business, null);
  assert.equal((await call('items/get', { query: { id: item.id } })).status, 200);
  assert.equal((await becomeBusiness(await makeUser())).status, 201, 'someone can now claim it');
});

test('a moderator can take the label away, and the company stays reserved', async () => {
  const me = await makeUser();
  const admin = await makeUser({ admin: true });
  await becomeBusiness(me);

  assert.equal((await call('admin/remove-business', { as: me, body: { userId: me.id } })).status, 403, 'not for the owner');
  const removed = await call('admin/remove-business', { as: admin, body: { userId: me.id } });
  assert.equal(removed.status, 200);
  assert.equal(removed.body.business.status, 'removed');

  assert.equal((await call('users/get', { query: { id: me.id } })).body.business, null, 'no longer shown');
  assert.equal((await call('business', { as: me })).body.business.status, 'removed', 'the owner sees why');
  assert.equal((await biz(me, { action: 'save', displayName: 'Casual Shop 2' })).body.error, 'BUSINESS_REMOVED');
  assert.equal((await biz(me, { action: 'remove' })).status, 404, 'the owner cannot clear the record');
  await withRegistry({ body: REGISTRY }, async () => {
    assert.equal((await biz(await makeUser(), { action: 'lookup', cedulaJuridica: '3101122876' })).body.error, 'BUSINESS_TAKEN', 'nobody else can claim the company');
  });
  assert.equal((await call('items/list', { query: { seller: me.id } })).status, 200);

  const back = await call('admin/remove-business', { as: admin, body: { userId: me.id, restore: true } });
  assert.equal(back.body.business.status, 'active');
  assert.equal((await call('users/get', { query: { id: me.id } })).body.business.name, 'Casual Shop');
  const detail = await call('admin/user-detail', { as: admin, query: { id: me.id } });
  assert.equal(detail.body.business.legalName, 'Enlaces Casuales Costa Rica Sociedad Anonima');
});

test('lookups are limited per person and overall', async () => {
  const me = await makeUser();
  await withRegistry({ body: REGISTRY }, async () => {
    for (let i = 0; i < 5; i += 1) assert.equal((await biz(me, { action: 'lookup', cedulaJuridica: '3101122876' })).status, 200);
    const sixth = await biz(me, { action: 'lookup', cedulaJuridica: '3101122876' });
    assert.equal(sixth.status, 429);
    assert.equal(sixth.body.error, 'lookup_limit');
  });
  await sql`DELETE FROM rate_limits WHERE key LIKE 'business:%'`.catch(() => {});
});
