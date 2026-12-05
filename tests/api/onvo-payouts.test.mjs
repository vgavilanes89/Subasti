// Paying sellers by bank transfer through ONVO: an admin asks for it, the amount
// comes from the ledger less the commission, a balance can never be paid twice,
// and what ONVO reports back decides whether it counts as paid.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, row, sql } from '../support/app.mjs';
import { normalizeHolderId } from '../../api/_lib/payoutAccount.js';

// A stand-in for api.onvopay.com. What a transfer ends as is set per test.
const onvoCalls = [];
const batches = new Map();
let batchCount = 0;
let createOutcome = null; // { status } makes batch creation answer with that error
let transferOutcome = 'pending'; // transfers are still in flight unless a test says how they end
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  if (!String(url).startsWith('https://api.onvopay.com/v1')) return realFetch(url, init);
  const path = String(url).replace('https://api.onvopay.com/v1', '');
  const body = init.body ? JSON.parse(init.body) : undefined;
  onvoCalls.push({ method: init.method, path, body });
  const json = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
  if (path === '/customer-payouts/batch' && init.method === 'POST') {
    if (createOutcome) return json({ message: 'rejected' }, createOutcome.status);
    batchCount += 1;
    const batchId = `batch_${batchCount}`;
    batches.set(batchId, body.transactions.map((t, i) => ({
      transactionId: `txn_${batchCount}_${i}`,
      recipientIban: t.recipientIban,
      amount: t.amount,
      currency: t.currency,
      commissionAmount: '300',
      reference: t.reference,
      status: transferOutcome,
      errorCode: transferOutcome === 'failed' ? '21' : null,
      errorMessage: transferOutcome === 'failed' ? 'Fondos Insuficientes' : null,
    })));
    return json({ batchId, status: 'pending', transactionCount: body.transactions.length }, 201);
  }
  if (path.startsWith('/customer-payouts/batch/')) {
    const id = path.split('/').pop();
    return json({ batchId: id, status: 'completed', transactions: batches.get(id) || [] });
  }
  return json({}, 404);
};
process.env.ONVO_SECRET_KEY = 'onvo_test_secret_key_stand_in';

// A well-formed Costa Rican IBAN (the real mod-97 check digits for 18 digits).
function iban(digits) {
  const numeric = `${digits}1227${'00'}`; // C=12, R=27, then 00 check digits
  const check = 98n - (BigInt(numeric) % 97n);
  return `CR${String(check).padStart(2, '0')}${digits}`;
}
const GOOD_IBAN = iban('016111095130920101');

const act = (who, path, body) => call(path, { as: who, body });
let orders = 0;
async function sale(seller, amount = 100000, currency = 'CRC') {
  orders += 1;
  const buyer = await makeUser();
  await sql`INSERT INTO orders (id, buyer_id, seller_id, item_id, item_title, amount, currency, shipping_cost, status, fulfillment, order_type, payment_method, purchased_at)
    VALUES (${`ord_payout_${orders}`}, ${buyer.id}, ${seller.id}, 'item_none', 'Something sold', ${amount}, ${currency}, 0, 'completed', 'ship', 'buy_now', 'card', now())`;
}
const bankAccount = (seller, over = {}) => act(seller, 'account/payout-account', {
  method: 'bank', holderName: 'María Rodríguez Solano', bankName: 'BAC', iban: GOOD_IBAN,
  holderIdType: '0', holderIdNumber: '113931919', ...over,
});
const payFor = (admin, ...sellers) => act(admin, 'admin/payouts-onvo', { sellers: sellers.map((s) => ({ sellerId: String(s.id), currency: 'CRC' })) });
const balances = async (admin) => (await call('admin/payouts', { as: admin })).body;
const payoutsOf = (seller) => sql`SELECT * FROM payouts WHERE seller_id = ${String(seller.id)} ORDER BY paid_out_at`;

test('the holder identification is checked and written the way ONVO expects', () => {
  assert.deepEqual(normalizeHolderId('0', '1-1393-1919'), { type: '0', number: '01-1393-1919' });
  assert.deepEqual(normalizeHolderId('0', '01-1393-1919'), { type: '0', number: '01-1393-1919' });
  assert.deepEqual(normalizeHolderId('1', '129381746112'), { type: '1', number: '129381746112' });
  assert.deepEqual(normalizeHolderId('3', '3101212393'), { type: '3', number: '3-101-212393' });
  assert.deepEqual(normalizeHolderId('6', 'ca9381461127'), { type: '6', number: '9CA9381461127' });
  assert.equal(normalizeHolderId('0', '12345'), null);
  assert.equal(normalizeHolderId('3', '1101212393'), null);
  assert.equal(normalizeHolderId('2', '2100000001'), null, 'only the types a seller can have');
});

test('a seller saves the holder identification with a bank account', async () => {
  const seller = await makeUser();
  const bad = await bankAccount(seller, { holderIdNumber: '12' });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, 'INVALID_HOLDER_ID');
  const ok = await bankAccount(seller);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.holderIdType, '0');
  assert.equal(ok.body.holderIdNumber, '01-1393-1919');
});

test('only an admin can send payouts', async () => {
  const seller = await makeUser();
  assert.equal((await payFor(seller, seller)).status, 403);
  assert.equal((await call('admin/payouts-onvo', { body: { sellers: [] } })).status, 403);
});

test('a payout is the balance less the commission, sent to the seller\'s account', async () => {
  const admin = await makeUser({ admin: true });
  const seller = await makeUser();
  await act(admin, 'admin/settings', { commissionRate: 10 });
  await sale(seller, 100000);
  await bankAccount(seller);

  const before = (await balances(admin)).balances.find((b) => b.sellerId === String(seller.id));
  assert.equal(before.outstanding, 100000);
  assert.equal(before.commission, 10000);
  assert.equal(before.toSend, 90000);
  assert.equal(before.onvoBlocked, null);

  const res = await payFor(admin, seller);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.results[0].status, 'sent');

  const create = onvoCalls.findLast((c) => c.path === '/customer-payouts/batch');
  assert.equal(create.body.transactions.length, 1);
  const t = create.body.transactions[0];
  assert.equal(t.amount, '9000000', 'cents, as a string, after the 10% commission');
  assert.equal(t.currency, 'CRC');
  assert.equal(t.recipientIban, GOOD_IBAN);
  assert.equal(t.recipientIdType, 0);
  assert.equal(t.recipientIdNumber, '01-1393-1919');
  assert.equal(t.recipientName, 'María Rodríguez Solano');
  assert.ok(t.reference.length >= 15, 'ONVO wants a reference of at least 15 characters');

  const [payout] = await payoutsOf(seller);
  assert.equal(payout.status, 'pending');
  assert.equal(Number(payout.amount), 90000);
  assert.equal(Number(payout.commission), 10000);
  const after = await balances(admin);
  assert.equal(after.balances.some((b) => b.sellerId === String(seller.id)), false, 'in flight, so no longer owed');
  assert.equal(after.history[0].status, 'pending');
});

test('the same balance cannot be sent twice, even by two clicks at once', async () => {
  const admin = await makeUser({ admin: true });
  const seller = await makeUser();
  await act(admin, 'admin/settings', { commissionRate: 0 });
  await sale(seller);
  await bankAccount(seller);
  const sentBefore = onvoCalls.filter((c) => c.path === '/customer-payouts/batch').length;

  const [a, b] = await Promise.all([payFor(admin, seller), payFor(admin, seller)]);
  const outcomes = [...a.body.results, ...b.body.results].map((r) => r.status);
  assert.equal(outcomes.filter((s) => s === 'sent').length, 1, JSON.stringify(outcomes));
  assert.equal((await payoutsOf(seller)).length, 1);
  assert.equal(onvoCalls.filter((c) => c.path === '/customer-payouts/batch').length - sentBefore, 1);
});

test('what ONVO reports decides: paid tells the seller, failed puts the money back', async () => {
  const admin = await makeUser({ admin: true });
  const paidSeller = await makeUser();
  const failedSeller = await makeUser();
  for (const s of [paidSeller, failedSeller]) { await sale(s); await bankAccount(s); }

  transferOutcome = 'completed';
  await payFor(admin, paidSeller);
  transferOutcome = 'failed';
  await payFor(admin, failedSeller);
  transferOutcome = 'pending';

  const view = await balances(admin); // opening the tab asks ONVO how they ended
  const told = () => sql`SELECT 1 FROM notifications WHERE user_id = ${String(paidSeller.id)} AND title LIKE 'Te enviamos%'`;
  const paid = (await payoutsOf(paidSeller))[0];
  assert.equal(paid.status, 'paid');
  assert.equal(Number(paid.onvo_fee), 3, 'the fee ONVO charged Subasti, in colones');
  assert.equal((await told()).length, 1, 'the seller is told');

  const failed = (await payoutsOf(failedSeller))[0];
  assert.equal(failed.status, 'failed');
  assert.match(failed.failure_reason, /Fondos Insuficientes/);
  assert.ok(view.balances.some((b) => b.sellerId === String(failedSeller.id) && b.outstanding === 100000), 'owed again');
  assert.ok(view.history.some((h) => h.status === 'failed' && h.failureReason));
  const alerts = await sql`SELECT 1 FROM notifications WHERE user_id = ${String(admin.id)} AND title LIKE '%pago a un vendedor falló%'`;
  assert.equal(alerts.length, 1, 'the admin is told');

  await balances(admin); // asking again changes nothing and notifies no one twice
  assert.equal((await told()).length, 1);
});

test('sellers who cannot be paid this way are skipped, with the reason', async () => {
  const admin = await makeUser({ admin: true });
  const noAccount = await makeUser();
  const sinpe = await makeUser();
  const noId = await makeUser();
  const tiny = await makeUser();
  for (const s of [noAccount, sinpe, noId]) await sale(s);
  await sale(tiny, 400);
  await act(sinpe, 'account/payout-account', { method: 'sinpe', holderName: 'Ana Pérez Mora', sinpePhone: '88887777' });
  await bankAccount(noId, { holderIdType: undefined, holderIdNumber: undefined });
  await bankAccount(tiny);
  const sentBefore = onvoCalls.length;

  const res = await payFor(admin, noAccount, sinpe, noId, tiny);
  const reason = (u) => res.body.results.find((r) => r.sellerId === String(u.id)).reason;
  assert.equal(reason(noAccount), 'NO_ACCOUNT');
  assert.equal(reason(sinpe), 'NOT_BANK');
  assert.equal(reason(noId), 'MISSING_ID');
  assert.equal(reason(tiny), 'BELOW_MINIMUM', 'ONVO will not send less than ₡500');
  assert.equal(onvoCalls.length, sentBefore, 'ONVO is not even asked');
});

test('a refused batch gives the money back; an unanswered one is left pending', async () => {
  const admin = await makeUser({ admin: true });
  const refused = await makeUser();
  const unsure = await makeUser();
  for (const s of [refused, unsure]) { await sale(s); await bankAccount(s); }

  createOutcome = { status: 400 };
  const a = await payFor(admin, refused);
  assert.equal(a.body.results[0].status, 'failed');
  assert.equal((await payoutsOf(refused))[0].status, 'failed');
  assert.ok((await balances(admin)).balances.some((b) => b.sellerId === String(refused.id)), 'owed again');

  createOutcome = { status: 500 };
  const b = await payFor(admin, unsure);
  assert.equal(b.body.results[0].status, 'unsure');
  assert.equal((await payoutsOf(unsure))[0].status, 'pending', 'it may have gone out, so no second payment');
  createOutcome = null;
  const again = await payFor(admin, unsure);
  assert.equal(again.body.results[0].reason, 'NOTHING_OWED');
});

test('a payout row can be read back for the ledger', async () => {
  const admin = await makeUser({ admin: true });
  const manual = await makeUser();
  await sale(manual);
  const rec = await act(admin, 'admin/payouts-record', { sellerId: String(manual.id), currency: 'CRC', amount: 100000, note: 'por SINPE' });
  assert.equal(rec.status, 201);
  const stored = await row('payouts', rec.body.id);
  assert.equal(stored.status, 'paid', 'a payout recorded by hand is already paid');
  assert.equal(Number(stored.commission), 0);
});
