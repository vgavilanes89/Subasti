// Paying sellers: what each is owed, and sending it by bank transfer through ONVO
// (Customer Payouts). Money leaves only when an admin asks for it, and a seller's
// balance is only reduced for transfers that are in flight or confirmed.
import { randomUUID } from 'node:crypto';
import { createPayoutBatch, getPayoutBatch } from './onvo.js';
import { getCommissionRate } from './settings.js';
import { alertAdmins } from './adminAlerts.js';
import { createNotification, formatMoney, getUserContact } from './notify.js';

const BATCH_LIMIT = 100;
// ONVO's smallest transfer, in cents.
const MIN_CENTS = { CRC: 50000, USD: 100 };
// A transfer we never got an answer for this long is worth a human look.
const STUCK_MS = 15 * 60 * 1000;

const cents = (amount) => Math.round(Number(amount) * 100);
export const payoutReference = (payoutId) => `Pago Subasti ${payoutId.slice(7, 15)}`;

// What each seller has earned from completed orders, less what has already been
// settled with them (amount sent + commission kept). Failed transfers don't count.
export async function loadBalances(sql) {
  const [earnedRows, settledRows] = await Promise.all([
    sql`
      SELECT seller_id, currency, SUM(amount + shipping_cost) AS total
      FROM orders WHERE status = 'completed' GROUP BY seller_id, currency
    `,
    sql`
      SELECT seller_id, currency, SUM(amount + commission) AS total
      FROM payouts WHERE status <> 'failed' GROUP BY seller_id, currency
    `,
  ]);
  const key = (sellerId, currency) => `${sellerId}::${currency}`;
  const settled = new Map(settledRows.map((r) => [key(r.seller_id, r.currency), Number(r.total)]));
  return earnedRows.map((r) => {
    const earned = Number(r.total);
    const paid = settled.get(key(r.seller_id, r.currency)) || 0;
    return { sellerId: r.seller_id, currency: r.currency, earned, paidOut: paid, outstanding: earned - paid };
  });
}

const nameOf = async (sql, userId) => {
  const rows = await sql`SELECT profile_name FROM users WHERE id::text = ${String(userId)}`.catch(() => []);
  return rows[0]?.profile_name || `usuario ${userId}`;
};

// Why a seller can't be paid through ONVO right now, or null.
export function onvoBlocker(account) {
  if (!account) return 'NO_ACCOUNT';
  if (account.method !== 'bank') return 'NOT_BANK';
  if (!account.holder_id_type || !account.holder_id_number) return 'MISSING_ID';
  return null;
}

// targets: [{ sellerId, currency }]. Returns one result per target.
export async function sendOnvoPayouts(sql, { adminId, targets }) {
  const rate = await getCommissionRate(sql);
  const balances = await loadBalances(sql);
  const accounts = await sql`SELECT * FROM seller_payout_accounts`;
  const accountOf = new Map(accounts.map((a) => [a.user_id, a]));

  const results = [];
  const queued = []; // rows now pending, waiting to go to ONVO
  const seen = new Set();

  for (const target of targets) {
    const { sellerId, currency } = target;
    const id = `${sellerId}::${currency}`;
    const skip = (reason) => results.push({ sellerId, currency, status: 'skipped', reason });
    if (seen.has(id)) continue;
    seen.add(id);

    const balance = balances.find((b) => b.sellerId === sellerId && b.currency === currency);
    if (!balance || balance.outstanding <= 0.005) { skip('NOTHING_OWED'); continue; }
    const account = accountOf.get(sellerId);
    const blocked = onvoBlocker(account);
    if (blocked) { skip(blocked); continue; }

    const grossCents = cents(balance.outstanding);
    const commissionCents = Math.round((grossCents * rate) / 100);
    const netCents = grossCents - commissionCents;
    if (netCents < (MIN_CENTS[currency] || Infinity)) { skip('BELOW_MINIMUM'); continue; }

    const payoutId = `payout_${randomUUID()}`;
    try {
      await sql`
        INSERT INTO payouts (id, seller_id, amount, currency, commission, status, note, paid_out_by)
        VALUES (${payoutId}, ${sellerId}, ${netCents / 100}, ${currency}, ${commissionCents / 100}, 'pending',
                ${'Transferencia bancaria por ONVO'}, ${String(adminId)})
      `;
    } catch (err) {
      if (err.code === '23505') { skip('ALREADY_PENDING'); continue; }
      throw err;
    }
    queued.push({ payoutId, sellerId, currency, netCents, commissionCents, account });
  }

  for (const currency of ['CRC', 'USD']) {
    const ofCurrency = queued.filter((q) => q.currency === currency);
    for (let i = 0; i < ofCurrency.length; i += BATCH_LIMIT) {
      const chunk = ofCurrency.slice(i, i + BATCH_LIMIT);
      const ids = chunk.map((q) => q.payoutId);
      try {
        const batch = await createPayoutBatch(chunk.map((q) => ({
          recipientIban: q.account.iban,
          recipientIdType: Number(q.account.holder_id_type),
          recipientIdNumber: q.account.holder_id_number,
          // ONVO wants 8 to 150 characters here, and the name is optional.
          ...(q.account.holder_name.length >= 8 ? { recipientName: q.account.holder_name.slice(0, 150) } : {}),
          amount: String(q.netCents),
          currency,
          reference: payoutReference(q.payoutId),
        })));
        await sql`UPDATE payouts SET onvo_batch_id = ${batch.batchId} WHERE id = ANY(${ids})`;
        for (const q of chunk) {
          results.push({ sellerId: q.sellerId, currency, status: 'sent', amount: q.netCents / 100, commission: q.commissionCents / 100 });
        }
      } catch (err) {
        // A refusal (4xx) means nothing was sent, so the balance is owed again.
        // Anything else (no answer, a server error) may have gone through: leave
        // the rows pending so the money isn't paid twice, and tell the admins.
        const refused = err.status >= 400 && err.status < 500;
        console.error('ONVO payout batch failed:', err.message);
        if (refused) {
          await sql`UPDATE payouts SET status = 'failed', failure_reason = ${err.message} WHERE id = ANY(${ids})`;
        } else {
          await alertAdmins(sql, {
            key: `payoutunsure_${ids[0]}`,
            title: 'No sabemos si un pago por ONVO salió',
            body: 'ONVO no respondió al enviar un lote de pagos a vendedores. Revisa tu panel de ONVO antes de volver a pagar: esos pagos quedaron como pendientes.',
            link: '/admin?tab=payouts',
            permission: 'payouts',
          });
        }
        for (const q of chunk) {
          results.push({ sellerId: q.sellerId, currency, status: refused ? 'failed' : 'unsure', reason: err.message });
        }
      }
    }
  }
  return results;
}

// Asks ONVO how the transfers in flight ended up and records it. Safe to run
// any time and as often as wanted.
export async function syncOnvoPayouts(sql) {
  if (!process.env.ONVO_SECRET_KEY) return 0;
  const pending = await sql`SELECT * FROM payouts WHERE status = 'pending'`;
  let changed = 0;

  for (const row of pending) {
    if (!row.onvo_batch_id && Date.now() - new Date(row.paid_out_at).getTime() > STUCK_MS) {
      await alertAdmins(sql, {
        key: `payoutstuck_${row.id}`,
        title: 'Un pago a vendedor quedó sin enviar',
        body: 'Un pago por ONVO se preparó pero no llegó a enviarse. Revisa tu panel de ONVO antes de volver a pagarle a ese vendedor.',
        link: '/admin?tab=payouts',
        permission: 'payouts',
      });
    }
  }

  const batchIds = [...new Set(pending.map((r) => r.onvo_batch_id).filter(Boolean))];
  for (const batchId of batchIds) {
    let batch;
    try {
      batch = await getPayoutBatch(batchId);
    } catch (err) {
      console.error('Could not read ONVO payout batch:', batchId, err.message);
      continue;
    }
    for (const row of pending.filter((r) => r.onvo_batch_id === batchId)) {
      const txn = (batch.transactions || []).find((t) => t.reference === payoutReference(row.id));
      if (!txn) continue;
      const fee = txn.commissionAmount === undefined || txn.commissionAmount === null ? null : Number(txn.commissionAmount) / 100;

      if (txn.status === 'completed') {
        const done = await sql`
          UPDATE payouts SET status = 'paid', paid_out_at = now(), onvo_transaction_id = ${txn.transactionId || null}, onvo_fee = ${fee}
          WHERE id = ${row.id} AND status = 'pending' RETURNING id
        `;
        if (!done[0]) continue;
        changed += 1;
        const seller = await getUserContact(sql, row.seller_id);
        await createNotification({
          sql,
          userId: row.seller_id,
          type: 'order_status',
          title: `Te enviamos ${formatMoney(row.amount, row.currency)} por tus ventas`,
          body: 'La transferencia a tu cuenta bancaria ya salió. Puede tardar un poco en verse en tu banco.',
          link: '/profile?tab=selling',
          email: seller?.email,
          name: seller?.name,
        }).catch((err) => console.error('Payout notification failed:', err.message));
      } else if (txn.status === 'failed') {
        const reason = [txn.errorCode, txn.errorMessage].filter(Boolean).join(' ') || 'FAILED';
        const failed = await sql`
          UPDATE payouts SET status = 'failed', failure_reason = ${reason}, onvo_transaction_id = ${txn.transactionId || null}
          WHERE id = ${row.id} AND status = 'pending' RETURNING id
        `;
        if (!failed[0]) continue;
        changed += 1;
        await alertAdmins(sql, {
          key: `payoutfail_${row.id}`,
          title: 'Un pago a un vendedor falló',
          body: `No se pudo enviar ${formatMoney(row.amount, row.currency)} a ${await nameOf(sql, row.seller_id)}: ${reason}. El saldo volvió a quedar pendiente.`,
          link: '/admin?tab=payouts',
          permission: 'payouts',
        });
      }
    }
  }
  return changed;
}
