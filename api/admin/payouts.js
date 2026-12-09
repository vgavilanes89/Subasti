import { getSql } from '../_lib/db.js';
import { getRequestingAdmin } from '../_lib/admin.js';
import { toPublicPayoutAccount } from '../_lib/payoutAccount.js';
import { runDueTasksSometimes } from '../_lib/sweeps.js';
import { loadBalances, onvoBlocker, syncOnvoPayouts } from '../_lib/payouts.js';
import { getCommissionRate } from '../_lib/settings.js';
import { withMonitoring } from '../_lib/monitor.js';

// A seller's outstanding balance = revenue from their completed orders minus
// what has already been settled with them (sent, or in flight, plus the
// commission kept) — see sql/009 and sql/033. Admins can send it by hand and
// record it, or send it by bank transfer through ONVO.
async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const admin = await getRequestingAdmin(req, 'payouts');
  if (!admin) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const sql = getSql();
  await runDueTasksSometimes(sql);
  // Opening the tab is also when in-flight transfers get their result.
  await syncOnvoPayouts(sql).catch((err) => console.error('ONVO payout sync failed:', err.message));

  const [balanceRows, history, userRows, accountRows, commissionRate] = await Promise.all([
    loadBalances(sql),
    sql`SELECT * FROM payouts ORDER BY paid_out_at DESC LIMIT 50`,
    sql`SELECT id, profile_name FROM users`,
    // Tolerate the table not existing yet so the payouts tab never breaks.
    sql`SELECT * FROM seller_payout_accounts`.catch(() => []),
    getCommissionRate(sql),
  ]);
  const accountBySeller = new Map(accountRows.map((a) => [a.user_id, a]));
  const nameById = new Map(userRows.map((u) => [String(u.id), u.profile_name]));

  const balances = balanceRows.filter((b) => b.outstanding > 0.005).map((b) => {
    const account = accountBySeller.get(b.sellerId) || null;
    const commission = Math.round(b.outstanding * 100 * commissionRate / 100) / 100;
    return {
      ...b,
      sellerName: nameById.get(b.sellerId) || b.sellerId,
      payoutAccount: toPublicPayoutAccount(account),
      // Why this balance can't go out through ONVO (null = it can).
      onvoBlocked: onvoBlocker(account),
      commission,
      toSend: b.outstanding - commission,
    };
  });

  return res.status(200).json({
    commissionRate,
    onvoEnabled: Boolean(process.env.ONVO_SECRET_KEY),
    balances,
    history: history.map((r) => ({
      id: r.id,
      sellerId: r.seller_id,
      sellerName: nameById.get(r.seller_id) || r.seller_id,
      amount: Number(r.amount),
      commission: Number(r.commission || 0),
      currency: r.currency,
      note: r.note,
      status: r.status || 'paid',
      failureReason: r.failure_reason || null,
      viaOnvo: Boolean(r.onvo_batch_id),
      paidOutBy: r.paid_out_by,
      paidOutAt: r.paid_out_at ? new Date(r.paid_out_at).getTime() : null,
    })),
  });
}

export default withMonitoring(handler);
