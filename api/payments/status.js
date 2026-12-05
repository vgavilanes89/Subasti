import { getSql } from '../_lib/db.js';
import { getActiveUserId } from '../_lib/session.js';
import { toPublicOrder } from '../_lib/orders.js';
import { getOnvoIntent, isOnvoPayment, refundOnvo } from '../_lib/onvo.js';
import { fulfillCardPayment } from '../_lib/cardPayments.js';

// Polled by the checkout page after the card payment is confirmed in the
// browser — the processor's webhook is what actually creates the orders, and it
// can land a beat after the client-side confirmation does.
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const userId = await getActiveUserId(req);
  if (!userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  const paymentIntentId = typeof req.query.paymentIntentId === 'string' ? req.query.paymentIntentId : '';
  if (!paymentIntentId) {
    return res.status(400).json({ error: 'paymentIntentId is required' });
  }

  const sql = getSql();
  const load = () => sql`
    SELECT * FROM orders WHERE stripe_payment_intent_id = ${paymentIntentId} AND buyer_id = ${userId}
  `;
  let rows = await load();

  // ONVO's webhook can be late (or not set up yet): ask ONVO directly whether
  // this buyer's payment went through, and finish the order the same way.
  if (rows.length === 0 && isOnvoPayment(paymentIntentId)) {
    try {
      const intent = await getOnvoIntent(paymentIntentId);
      if (intent.status === 'succeeded' && String(intent.metadata?.buyerId) === String(userId)) {
        await fulfillCardPayment(sql, {
          paymentIntentId,
          orderId: intent.metadata?.orderId,
          processor: 'ONVO',
          refund: (id) => refundOnvo({ paymentIntentId: id }),
        });
        rows = await load();
      }
    } catch (err) {
      console.error('Could not check the ONVO payment:', paymentIntentId, err.message);
    }
  }
  return res.status(200).json({ ready: rows.length > 0, orders: rows.map(toPublicOrder) });
}
