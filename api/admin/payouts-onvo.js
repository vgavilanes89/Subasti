import { getSql } from '../_lib/db.js';
import { getRequestingAdmin } from '../_lib/admin.js';
import { sendOnvoPayouts } from '../_lib/payouts.js';
import { withMonitoring } from '../_lib/monitor.js';

// Sends sellers' outstanding balances by bank transfer through ONVO. The admin
// names who to pay; the amounts always come from the ledger, never from here.
async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const admin = await getRequestingAdmin(req, 'payouts');
  if (!admin) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  if (!process.env.ONVO_SECRET_KEY) {
    return res.status(503).json({ error: 'ONVO_NOT_CONFIGURED' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const targets = Array.isArray(body.sellers)
    ? body.sellers
      .filter((s) => s && typeof s.sellerId === 'string' && (s.currency === 'CRC' || s.currency === 'USD'))
      .map((s) => ({ sellerId: s.sellerId, currency: s.currency }))
    : [];
  if (targets.length === 0 || targets.length > 200) {
    return res.status(400).json({ error: 'sellers must list between 1 and 200 sellers with a currency' });
  }

  try {
    const results = await sendOnvoPayouts(getSql(), { adminId: admin.id, targets });
    return res.status(200).json({ results });
  } catch (err) {
    console.error('Sending ONVO payouts failed:', err.message);
    return res.status(500).json({ error: 'PAYOUT_FAILED' });
  }
}

export default withMonitoring(handler);
