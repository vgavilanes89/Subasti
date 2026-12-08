import { cardProvider } from '../_lib/onvo.js';
import { getSql } from '../_lib/db.js';
import { getCommissionRate } from '../_lib/settings.js';

// Which processor takes card payments right now, so the browser shows the
// matching card form. The publishable key is meant for the browser. Also the
// commission sellers pay, which the About page states (public on purpose).
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const provider = cardProvider();
  // The card form must not break if the database is slow or down.
  let commissionRate = null;
  try { commissionRate = await getCommissionRate(getSql()); } catch { commissionRate = null; }
  return res.status(200).json({
    commissionRate,
    cardProvider: provider,
    onvoPublishableKey: provider === 'onvo'
      ? process.env.ONVO_PUBLISHABLE_KEY || process.env.REACT_APP_ONVO_PUBLISHABLE_KEY || null
      : null,
  });
}
