import { cardProvider } from '../_lib/onvo.js';

// Which processor takes card payments right now, so the browser shows the
// matching card form. The publishable key is meant for the browser.
export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const provider = cardProvider();
  return res.status(200).json({
    cardProvider: provider,
    onvoPublishableKey: provider === 'onvo'
      ? process.env.ONVO_PUBLISHABLE_KEY || process.env.REACT_APP_ONVO_PUBLISHABLE_KEY || null
      : null,
  });
}
