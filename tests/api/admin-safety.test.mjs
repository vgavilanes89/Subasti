// Things the admin panel does that are hard to take back, and the team's shared
// support inbox.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, makeListing, listingForm, row, sql, resetDatabase } from '../support/app.mjs';
import { roleByKey } from '../../src/data/staffRoles.js';

test.beforeEach(() => resetDatabase());

const owner = () => makeUser({ name: 'Boss', admin: true });
const staffMember = async (name, role) => {
  const user = await makeUser({ name, admin: true });
  await sql`UPDATE users SET staff_role = ${role}, staff_permissions = ${roleByKey(role).permissions} WHERE id = ${user.id}`;
  return user;
};

let orders = 0;
async function order({ seller, buyer, status = 'completed', method = 'sinpe', amount = 8000, shipping = 2000, itemId = 'item_none', currency = 'CRC' }) {
  orders += 1;
  const id = `ord_safety_${orders}`;
  await sql`INSERT INTO orders (id, buyer_id, seller_id, item_id, item_title, amount, currency, shipping_cost, status, fulfillment, order_type, payment_method, purchased_at, confirmation_due_at)
    VALUES (${id}, ${buyer.id}, ${seller.id}, ${itemId}, 'Something sold', ${amount}, ${currency}, ${shipping}, ${status}, 'ship', 'buy_now', ${method}, now(), ${new Date(Date.now() + 3600 * 1000)})`;
  return id;
}
const sale = async (over) => {
  const seller = await makeUser();
  const buyer = await makeUser();
  return { seller, buyer, id: await order({ seller, buyer, ...over }) };
};

// --- Who is told ------------------------------------------------------------

const alerted = async (link) => (await sql`
  SELECT u.profile_name AS name FROM notifications n JOIN users u ON u.id::text = n.user_id
  WHERE n.link = ${link} ORDER BY u.profile_name, n.id`).map((r) => r.name);
const team = async () => {
  await owner();
  await staffMember('Accountant', 'accounting');
  await staffMember('Complaints', 'complaints');
  await staffMember('Helper', 'customer_service');
  const gone = await staffMember('Gone', 'operations_director');
  await sql`UPDATE users SET is_suspended = TRUE WHERE id = ${gone.id}`;
};

test('a reported SINPE transfer alerts only those who can confirm it, again after a rejection', async () => {
  await team();
  await sql`INSERT INTO platform_settings (key, value) VALUES ('sinpe_number', '88887777')`;
  const { buyer, id } = await sale({ status: 'pending_payment' });
  const report = () => call('orders/sinpe', { as: buyer, body: { action: 'report', orderId: id, sinpePhone: '88881111' } });

  assert.equal((await report()).status, 200);
  assert.deepEqual(await alerted('/admin?tab=sinpe'), ['Accountant', 'Boss']);
  await report();
  assert.equal((await alerted('/admin?tab=sinpe')).length, 2, 'pressing twice does not ping twice');

  await sql`UPDATE orders SET payment_reported_at = NULL WHERE id = ${id}`; // what rejecting does
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((await report()).status, 200);
  assert.equal((await alerted('/admin?tab=sinpe')).length, 4);
});

test('a new report alerts only those who handle reports', async () => {
  await team();
  const seller = await makeUser();
  const item = await makeListing(seller);
  const report = async () => call('reports', { as: await makeUser(), body: { targetType: 'item', targetId: item.id, reason: 'other', details: 'Looks wrong.' } });

  assert.equal((await report()).status, 201);
  assert.equal((await report()).status, 201);
  assert.deepEqual(await alerted('/admin?tab=reports'), ['Boss', 'Complaints'], 'once per listing');
});

// --- Platform revenue -------------------------------------------------------

test('platform revenue is commission on item plus shipping, without refunded sales', async () => {
  const admin = await owner();
  await commission(10);
  await sale(); // 8000 + 2000
  await sale({ status: 'escrow_held', amount: 5000, shipping: 0 });
  await sale({ status: 'refunded' });
  await sale({ status: 'cancelled' });
  await sale({ status: 'pending_payment' });

  const { financial } = (await call('admin/analytics', { as: admin, query: { period: '30d' } })).body;
  assert.equal(financial.platformRevenueByCurrency[0].amount, 1500);
  assert.equal(financial.gmvByCurrency[0].amount, 21000, 'gross value still counts the refunded sale');
});

test('a period with only refunded sales has no platform revenue', async () => {
  const admin = await owner();
  await commission(10);
  await sale({ status: 'refunded' });
  const { financial } = (await call('admin/analytics', { as: admin, query: { period: '30d' } })).body;
  assert.equal(financial.platformRevenueByCurrency[0].amount, 0);
});

// --- Manual payouts ---------------------------------------------------------

const commission = (rate) => sql`INSERT INTO platform_settings (key, value) VALUES ('commission_rate', ${String(rate)})
  ON CONFLICT (key) DO UPDATE SET value = ${String(rate)}`;
const balanceOf = async (admin, seller) => (await call('admin/payouts', { as: admin })).body.balances.find((b) => b.sellerId === seller.id);
const record = (admin, seller, amount, currency = 'CRC') => call('admin/payouts-record', { as: admin, body: { sellerId: seller.id, currency, amount } });

test('sending what the table says settles the whole balance, commission included', async () => {
  const admin = await owner();
  await commission(10);
  const { seller } = await sale();
  assert.equal((await balanceOf(admin, seller)).toSend, 9000);
  const res = await record(admin, seller, 9000);
  assert.equal(res.status, 201);
  assert.equal(res.body.commission, 1000);
  assert.equal(await balanceOf(admin, seller), undefined, 'nothing left owed');
});

test('a part payment keeps only its share of the commission', async () => {
  const admin = await owner();
  await commission(10);
  const { seller } = await sale();
  assert.equal((await record(admin, seller, 4500)).body.commission, 500);
  const left = await balanceOf(admin, seller);
  assert.equal(left.outstanding, 5000);
  assert.equal(left.toSend, 4500);
});

test('colones rounded to a whole number still settle the sale', async () => {
  const admin = await owner();
  await commission(7.5);
  const { seller: up, buyer } = await sale({ amount: 9999, shipping: 0 }); // 9249.07 to send
  assert.equal((await record(admin, up, 9250)).status, 201);
  assert.equal(await balanceOf(admin, up), undefined);
  const down = await makeUser();
  await order({ seller: down, buyer, amount: 9999, shipping: 0 });
  assert.equal((await record(admin, down, 9249)).status, 201);
  assert.equal(await balanceOf(admin, down), undefined);
});

test('a payout larger than what is owed, or with nothing owed, is refused', async () => {
  const admin = await owner();
  await commission(10);
  const { seller } = await sale();
  for (const amount of [999999, 10000, 9002]) {
    const res = await record(admin, seller, amount);
    assert.equal(res.status, 400, String(amount));
    assert.equal(res.body.error, 'EXCEEDS_OWED');
    assert.equal(res.body.max, 9000);
  }
  assert.equal((await record(admin, seller, 9000, 'USD')).body.error, 'NOTHING_OWED');
  assert.equal((await record(admin, await makeUser(), 100)).body.error, 'NOTHING_OWED');
  assert.equal((await sql`SELECT 1 FROM payouts`).length, 0);
});

// --- Claims -----------------------------------------------------------------

test('a claim is announced to the staff who can decide it, with the reason', async () => {
  const admin = await owner();
  const complaints = await staffMember('Claims', 'complaints');
  const sales = await staffMember('Sales', 'sales');
  const { buyer, id } = await sale({ status: 'awaiting_confirmation' });
  const res = await call('orders/claim', { as: buyer, body: { orderId: id, reason: 'Arrived broken' } });
  assert.equal(res.status, 200);
  const told = await sql`SELECT user_id, body, link FROM notifications WHERE starts_with(id, ${`notif_claim_${id}_`})`;
  assert.deepEqual(told.map((n) => n.user_id).sort(), [admin.id, complaints.id].sort());
  assert.ok(!told.some((n) => n.user_id === sales.id));
  assert.match(told[0].body, /Arrived broken/);
  assert.equal(told[0].link, '/admin?tab=orders');
});

// --- Removing and editing listings ------------------------------------------

const remove = (admin, item) => call('items/delete', { as: admin, body: { id: item.id } });

test('removing a listing that has a sale only hides it', async () => {
  const admin = await owner();
  const seller = await makeUser();
  const item = await makeListing(seller);
  await order({ seller, buyer: await makeUser(), status: 'escrow_held', itemId: item.id });
  const res = await remove(admin, item);
  assert.equal(res.status, 200);
  assert.equal(res.body.hidden, true);
  assert.ok((await row('items', item.id)).removed_at, 'the record is kept');
  assert.equal((await call('items/get', { query: { id: item.id } })).status, 404, 'but no one can see it');
});

test('removing a listing with no history deletes it', async () => {
  const admin = await owner();
  const item = await makeListing(await makeUser());
  assert.equal((await remove(admin, item)).body.hidden, false);
  assert.equal(await row('items', item.id), undefined);
  assert.equal((await remove(admin, item)).status, 404);
});

test('editing a sold-out listing does not put it back on sale', async () => {
  const admin = await owner();
  const item = await makeListing(await makeUser());
  await sql`UPDATE items SET quantity = 0 WHERE id = ${item.id}`;
  const edit = (over) => call('admin/update-item', { as: admin, body: { ...listingForm(), id: item.id, title: 'A title with the typo fixed', ...over } });
  for (const quantity of [0, '0', undefined, '', -2]) {
    assert.equal((await edit({ quantity })).status, 200);
    assert.equal((await row('items', item.id)).quantity, 0, `quantity sent: ${JSON.stringify(quantity)}`);
  }
  await edit({ quantity: 4 });
  assert.equal((await row('items', item.id)).quantity, 4, 'restocking still works');
});

// --- Shared support inbox ---------------------------------------------------

const openSupport = (staff, user) => call('messages/get-or-create-admin-thread', { as: staff, body: { targetUserId: user.id } });
const say = (who, thread, text) => call('messages/send', { as: who, body: { threadId: thread.id, text } });
const inbox = async (who) => (await call('messages/list', { as: who })).body;

test('every staff member who may message shares the support chats', async () => {
  const first = await owner();
  const second = await staffMember('Helper', 'customer_service');
  const customer = await makeUser();
  const thread = (await openSupport(first, customer)).body;
  await say(first, thread, 'How can we help?');
  await say(customer, thread, 'My order is late');

  assert.equal((await inbox(second))[0].unreadForSeller, 1);
  const opened = (await openSupport(second, customer)).body;
  assert.equal(opened.id, thread.id);
  assert.equal(opened.messages.length, 2, 'with the history');
  assert.equal(opened.asStaff, true);
  assert.equal((await say(second, thread, 'Looking into it')).status, 200);

  const seen = (await inbox(customer))[0];
  assert.equal(seen.asStaff, false);
  assert.equal(seen.isSupport, true);
  assert.equal(seen.unreadForBuyer, 1, 'the colleague answer counts as new');
  assert.equal((await inbox(first))[0].messages.length, 3);

  await call('messages/mark-read', { as: second, body: { threadId: thread.id } });
  assert.equal((await inbox(first))[0].unreadForSeller, 0, 'read for the team');
});

test('support chats are closed to everyone else, including staff who lost the role', async () => {
  const boss = await owner();
  const leaver = await staffMember('Leaver', 'customer_service');
  const accounting = await staffMember('Books', 'accounting');
  const customer = await makeUser();
  const thread = (await openSupport(leaver, customer)).body;
  await say(leaver, thread, 'Hello');
  await sql`UPDATE users SET is_admin = FALSE, staff_role = NULL WHERE id = ${leaver.id}`;

  for (const who of [leaver, accounting, await makeUser()]) {
    assert.deepEqual(await inbox(who), []);
    assert.equal((await say(who, thread, 'let me in')).status, 403);
    assert.equal((await call('messages/mark-read', { as: who, body: { threadId: thread.id } })).status, 403);
  }
  assert.equal((await inbox(boss)).length, 1);
});

test('a reply from a customer is emailed to the whole support team', async (t) => {
  const boss = await owner();
  const helper = await staffMember('Helper', 'customer_service');
  await staffMember('Books', 'accounting');
  const customer = await makeUser();
  const thread = (await openSupport(boss, customer)).body;

  const sent = [];
  const blocked = globalThis.fetch;
  process.env.RESEND_API_KEY = 'test';
  globalThis.fetch = async (url, options) => {
    sent.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({}) };
  };
  t.after(() => { globalThis.fetch = blocked; delete process.env.RESEND_API_KEY; });

  await say(customer, thread, 'Anyone there?');
  assert.deepEqual(sent.map((m) => m.to).sort(), [boss.email, helper.email].sort());

  sent.length = 0;
  await say(helper, thread, 'Yes, here');
  assert.deepEqual(sent.map((m) => m.to), [customer.email]);
  assert.match(sent[0].subject, /Soporte Subasti/);
});

// --- Dates in the admin's item list ------------------------------------------

test('the admin list shows when a listing was posted and last edited', async () => {
  const admin = await owner();
  const seller = await makeUser();
  const item = await makeListing(seller);
  const listed = async () => (await call('admin/items', { as: admin })).body.items[0];

  const fresh = await listed();
  assert.equal(fresh.updatedBy, null);
  assert.ok(fresh.postedAt > Date.now() - 60000);
  assert.equal(fresh.updatedAt, null, 'not edited yet');

  const bySeller = await call('items/mine', { as: seller, body: { ...listingForm({ title: 'Retitled by the seller' }), action: 'update', id: item.id } });
  assert.equal(bySeller.status, 200);
  const first = (await listed()).updatedAt;
  assert.ok(first >= fresh.postedAt);
  assert.equal((await listed()).postedAt, fresh.postedAt, 'the posted date stays');
  assert.deepEqual((await listed()).updatedBy, { name: (await row('users', seller.id)).profile_name, isSeller: true });

  await sql`UPDATE items SET updated_at = now() - interval '1 day' WHERE id = ${item.id}`;
  const byStaff = await call('admin/update-item', { as: admin, body: { ...listingForm(), id: item.id, title: 'Retitled by the staff' } });
  assert.ok(byStaff.body.updatedAt >= first, 'the saved row carries the new date');
  const staffName = (await row('users', admin.id)).real_name;
  assert.deepEqual(byStaff.body.updatedBy, { name: staffName, isSeller: false });
  assert.deepEqual((await listed()).updatedBy, { name: staffName, isSeller: false });
  const forBuyers = (await call('items/get', { query: { id: item.id } })).body;
  assert.equal(forBuyers.updatedAt, undefined, 'buyers are not sent it');
  assert.equal(forBuyers.updatedBy, undefined);
});
