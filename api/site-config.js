import { getSql } from './_lib/db.js';
import { getWhatsappNumber } from './_lib/settings.js';

// What every page needs to know about Subasti itself, to anyone: for now the
// WhatsApp number for the chat button. null until an admin sets it (Admin →
// Sign-up requests), which keeps the button hidden.
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  let whatsappNumber = null;
  try {
    whatsappNumber = await getWhatsappNumber(getSql());
  } catch (err) {
    console.error('Site config unavailable:', err.message);
  }
  // A minute of caching: a changed number shows up quickly, and the page does
  // not ask the database on every visit.
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  return res.status(200).json({ whatsappNumber });
}
