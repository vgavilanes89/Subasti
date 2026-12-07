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
