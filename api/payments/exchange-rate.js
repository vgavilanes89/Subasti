import { getSql } from '../_lib/db.js';
import { getUsdRate } from '../_lib/exchangeRate.js';

// The rate dollar-priced listings are converted at, so the cart can show it.
// Public: it is the same number anyone can read from the central bank.
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    return res.status(200).json(await getUsdRate(getSql()));
  } catch (err) {
    console.error('Exchange rate lookup failed:', err.message);
    return res.status(200).json({ rate: null });
  }
}
