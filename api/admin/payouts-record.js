import { randomUUID } from 'crypto';
import { getSql } from '../_lib/db.js';
import { getRequestingAdmin } from '../_lib/admin.js';
import { loadBalances } from '../_lib/payouts.js';
import { getCommissionRate } from '../_lib/settings.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const admin = await getRequestingAdmin(req, 'payouts');
  if (!admin) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const sellerId = typeof body.sellerId === 'string' ? body.sellerId : '';
  const currency = typeof body.currency === 'string' ? body.currency : '';
  const amount = Number(body.amount);
  const note = typeof body.note === 'string' ? body.note.trim() || null : null;

  if (!sellerId || !currency || !Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'sellerId, currency and a positive amount are required' });
  }

  const sql = getSql();
  const [balances, rate] = await Promise.all([loadBalances(sql), getCommissionRate(sql)]);
  const balance = balances.find((b) => b.sellerId === sellerId && b.currency === currency);
  const grossCents = Math.round((balance?.outstanding || 0) * 100);
  if (grossCents <= 0) {
    return res.status(409).json({ error: 'NOTHING_OWED' });
  }

  // What is left to send once our commission is kept (same math as ONVO payouts).
  const dueCents = grossCents - Math.round((grossCents * rate) / 100);
  // Colones are sent by hand in whole units, so the cents may be rounded either way.
  const unit = currency === 'CRC' ? 100 : 1;
  const amountCents = Math.round(amount * 100);
  if (amountCents < 1 || amountCents > Math.ceil(dueCents / unit) * unit) {
    return res.status(400).json({ error: 'EXCEEDS_OWED', max: dueCents / 100 });
  }
  // Paying it all settles the whole balance; a part payment keeps its share of commission.
  const commissionCents = amountCents >= Math.floor(dueCents / unit) * unit
    ? Math.max(0, grossCents - amountCents)
    : Math.round((amountCents * rate) / (100 - rate));

  const id = `payout_${randomUUID()}`;
  const rows = await sql`
    INSERT INTO payouts (id, seller_id, amount, commission, currency, note, paid_out_by)
    VALUES (${id}, ${sellerId}, ${amountCents / 100}, ${commissionCents / 100}, ${currency}, ${note}, ${String(admin.id)})
    RETURNING *
  `;
  const row = rows[0];
  return res.status(201).json({
    id: row.id,
    sellerId: row.seller_id,
    amount: Number(row.amount),
    commission: Number(row.commission),
    currency: row.currency,
    note: row.note,
    paidOutBy: row.paid_out_by,
    paidOutAt: new Date(row.paid_out_at).getTime(),
  });
}
