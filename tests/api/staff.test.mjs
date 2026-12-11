// Staff accounts with roles: what each role can reach, and who may give access.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, sql, resetDatabase, PASSWORD } from '../support/app.mjs';
import { alertAdmins } from '../../api/_lib/adminAlerts.js';

test.beforeEach(() => resetDatabase());

let hires = 0;
const hire = (by, staffRole, permissions) => {
  hires += 1;
  return call('admin/create-user', {
    as: by,
    body: {
      cedula: String(300000000 + hires),
      realName: `Hire ${hires}`,
      profileName: `Hire${hires}`,
      email: `hire${hires}@subasti.test`,
      password: PASSWORD,
      countryCode: '+506',
      phone: String(70000000 + hires),
      province: 'San José',
      city: 'San José',
      staffRole,
      ...(permissions ? { permissions } : {}),
    },
  });
};
const asUser = (res) => ({ id: res.body.id });

test('an admin from before roles is an owner and can hire into any role', async () => {
  const owner = await makeUser({ admin: true });
  const res = await hire(owner, 'accounting');
  assert.equal(res.status, 201);
  assert.equal(res.body.isAdmin, true);
  assert.equal(res.body.staffRole, 'accounting');
  assert.deepEqual(res.body.permissions, ['users_view', 'orders_view', 'sinpe', 'payouts', 'analytics']);
  const events = await sql`SELECT action, staff_role FROM staff_events WHERE user_id = ${res.body.id}`;
  assert.deepEqual(events.map((e) => [e.action, e.staff_role]), [['added', 'accounting']]);
});

test('each role reaches only its own parts of the admin panel', async () => {
  const owner = await makeUser({ admin: true });
  const accounting = asUser(await hire(owner, 'accounting'));
  const service = asUser(await hire(owner, 'customer_service'));
  const sales = asUser(await hire(owner, 'sales'));

  assert.equal((await call('admin/payouts', { as: accounting })).status, 200);
  assert.equal((await call('admin/sinpe-payments', { as: accounting })).status, 200);
  assert.equal((await call('admin/items', { as: accounting })).status, 403);
  assert.equal((await call('admin/staff', { as: accounting })).status, 403);
  assert.equal((await call('admin/settings', { as: accounting, body: { commissionRate: 1 } })).status, 403, 'settings are not accounting\'s');
  assert.equal((await call('admin/settings', { as: accounting })).status, 200, 'but every staff member can read them');
  assert.equal((await call('admin/sinpe-payments', { as: accounting, body: { action: 'setNumber', number: '88884444' } })).status, 403);

  assert.equal((await call('admin/orders', { as: service })).status, 200);
  assert.equal((await call('admin/signup-requests', { as: service })).status, 200);
  assert.equal((await call('admin/signup-requests', { as: service, body: { action: 'setWhatsapp', number: '50688884444' } })).status, 403);
  assert.equal((await call('admin/release-order', { as: service, body: { orderId: 'x' } })).status, 403);
  assert.equal((await call('admin/resolve-claim', { as: service, body: { orderId: 'x' } })).status, 403);
  assert.equal((await call('admin/payouts', { as: service })).status, 403);

  assert.equal((await call('admin/analytics', { as: sales })).status, 200);
  assert.equal((await call('admin/orders', { as: sales })).status, 403);
  assert.equal((await call('reports', { as: sales })).status, 403);
});

test('an operations director manages staff but cannot touch owners', async () => {
  const owner = await makeUser({ admin: true });
  const director = asUser(await hire(owner, 'operations_director'));
  const customer = await makeUser();

  assert.equal((await hire(director, 'owner')).body.error, 'OWNER_ONLY');
  assert.equal((await hire(director, 'complaints')).status, 201);

  const promoted = await call('admin/staff', { as: director, body: { action: 'set', email: customer.email, role: 'customer_service' } });
  assert.equal(promoted.status, 200);
  assert.equal(promoted.body.staff.find((s) => s.id === customer.id).staffRole, 'customer_service');

  assert.equal((await call('admin/staff', { as: director, body: { action: 'remove', userId: owner.id } })).body.error, 'OWNER_ONLY');
  assert.equal((await call('admin/staff', { as: director, body: { action: 'set', userId: owner.id, role: 'sales' } })).body.error, 'OWNER_ONLY');
  assert.equal((await call('admin/update-user', { as: director, body: { userId: owner.id, cedula: '123456789', realName: 'X', profileName: 'Hijack', email: 'evil@example.test', countryCode: '+506', phone: '1', province: 'a', city: 'b' } })).body.error, 'STAFF_ACCOUNT');
  assert.equal((await call('admin/staff', { as: director, body: { action: 'remove', userId: director.id } })).body.error, 'CANNOT_CHANGE_OWN_ACCESS');
});

test('nobody can give a permission they do not have', async () => {
  const owner = await makeUser({ admin: true });
  const lead = asUser(await hire(owner, 'custom', ['staff', 'users_view', 'messages']));
  assert.equal((await hire(lead, 'customer_service')).body.error, 'CANNOT_GRANT_MORE_THAN_YOU_HAVE');
  assert.equal((await hire(lead, 'operations_director')).body.error, 'CANNOT_GRANT_MORE_THAN_YOU_HAVE');
  const ok = await hire(lead, 'custom', ['messages']);
  assert.equal(ok.status, 201);
  assert.deepEqual(ok.body.permissions, ['messages']);
  assert.equal((await hire(lead, 'custom', [])).body.error, 'NO_PERMISSIONS');
  assert.equal((await hire(lead, 'janitor')).body.error, 'INVALID_ROLE');
  const user = await makeUser();
  assert.equal((await hire(user, 'sales')).status, 403, 'regular users cannot hire at all');
});

test('taking staff access away keeps the account and closes the admin panel', async () => {
  const owner = await makeUser({ admin: true });
  const accounting = asUser(await hire(owner, 'accounting'));
  const removed = await call('admin/staff', { as: owner, body: { action: 'remove', userId: accounting.id } });
  assert.equal(removed.status, 200);
  assert.equal(removed.body.staff.some((s) => s.id === accounting.id), false);
  assert.deepEqual(removed.body.events.map((e) => e.action).slice(0, 2), ['removed', 'added']);
  assert.equal((await call('admin/payouts', { as: accounting })).status, 403);
  const row = (await sql`SELECT is_admin, staff_role FROM users WHERE id::text = ${accounting.id}`)[0];
  assert.equal(row.is_admin, false);
  assert.equal(row.staff_role, null);
});

test('alerts about money go to the staff who handle it', async () => {
  const owner = await makeUser({ admin: true });
  const accounting = asUser(await hire(owner, 'accounting'));
  const sales = asUser(await hire(owner, 'sales'));
  await alertAdmins(sql, { key: 'test_payout', title: 'Pay someone', body: 'x', link: '/admin?tab=payouts', permission: 'payouts' });
  const got = async (who) => (await sql`SELECT 1 FROM notifications WHERE user_id = ${String(who.id)} AND title LIKE '%Pay someone'`).length;
  assert.equal(await got(owner), 1);
  assert.equal(await got(accounting), 1);
  assert.equal(await got(sales), 0);
});

// ---- details kept about each staff member ----
const details = { jobTitle: 'Support lead', department: 'Operations', startDate: '2026-03-02', notes: 'Works the evening shift.' };
const staffList = async (who) => (await call('admin/staff', { as: who })).body.staff;

test('a staff account is created with job title, department, start date and notes, and the list shows them with the phone and cédula', async () => {
  const owner = await makeUser({ admin: true });
  const res = await call('admin/create-user', {
    as: owner,
    body: { cedula: '300000777', realName: 'Ana Mora', profileName: 'AnaM', email: 'ana@subasti.test', password: PASSWORD, countryCode: '+506', phone: '71234567', province: 'Heredia', city: 'Heredia', staffRole: 'customer_service', ...details },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const person = (await staffList(owner)).find((p) => p.email === 'ana@subasti.test');
  assert.equal(person.jobTitle, 'Support lead');
  assert.equal(person.department, 'Operations');
  assert.equal(person.startDate, '2026-03-02');
  assert.equal(person.notes, 'Works the evening shift.');
  assert.equal(person.phone, '71234567');
  assert.equal(person.cedula, '300000777');
});

test('the notes and job details reach nobody but those who manage staff', async () => {
  const owner = await makeUser({ admin: true });
  const hired = await call('admin/create-user', {
    as: owner,
    body: { cedula: '300000778', realName: 'Beto Rojas', profileName: 'BetoR', email: 'beto@subasti.test', password: PASSWORD, countryCode: '+506', phone: '71234568', province: 'Cartago', city: 'Cartago', staffRole: 'customer_service', ...details },
  });
  const person = { id: hired.body.id };
  for (const body of [hired.body, (await call('users/get', { query: { id: person.id } })).body, (await call('admin/user-detail', { as: owner, query: { id: person.id } })).body.profile]) {
    const text = JSON.stringify(body);
    assert.equal(text.includes('evening shift'), false);
    assert.equal(text.includes('Support lead'), false);
  }
  // a support agent has no 'staff' permission, so no list at all
  assert.equal((await call('admin/staff', { as: person })).status, 403);
});

test('details can be changed later, cleared, and are checked', async () => {
  const owner = await makeUser({ admin: true });
  const hired = await hire(owner, 'customer_service');
  const person = asUser(hired);
  const edit = (body) => call('admin/staff', { as: owner, body: { action: 'details', userId: person.id, ...body } });

  assert.equal((await edit(details)).status, 200);
  assert.equal((await staffList(owner)).find((p) => p.id === person.id).department, 'Operations');

  assert.equal((await edit({ jobTitle: '  ', department: '', startDate: '', notes: '' })).status, 200);
  const cleared = (await staffList(owner)).find((p) => p.id === person.id);
  assert.deepEqual([cleared.jobTitle, cleared.department, cleared.startDate, cleared.notes], ['', '', '', '']);

  assert.equal((await edit({ startDate: '2026-02-31' })).body.error, 'INVALID_START_DATE');
  assert.equal((await edit({ startDate: 'tomorrow' })).body.error, 'INVALID_START_DATE');
  assert.equal((await edit({ notes: 'x'.repeat(5000), jobTitle: 'y'.repeat(500) })).status, 200);
  const trimmed = (await staffList(owner)).find((p) => p.id === person.id);
  assert.equal(trimmed.notes.length, 2000);
  assert.equal(trimmed.jobTitle.length, 100);
});

test('details are for staff only, need the staff permission, and an owner is only changed by an owner', async () => {
  const owner = await makeUser({ admin: true });
  const customer = await makeUser();
  assert.equal((await call('admin/staff', { as: owner, body: { action: 'details', userId: customer.id, ...details } })).body.error, 'NOT_STAFF');

  const support = asUser(await hire(owner, 'customer_service'));
  assert.equal((await call('admin/staff', { as: support, body: { action: 'details', userId: owner.id, ...details } })).status, 403, 'no staff permission');

  const director = asUser(await hire(owner, 'operations_director'));
  const res = await call('admin/staff', { as: director, body: { action: 'details', userId: owner.id, ...details } });
  assert.equal(res.status, 403);
  assert.equal(res.body.error, 'OWNER_ONLY');
});
