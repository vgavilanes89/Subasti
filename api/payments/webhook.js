import { getSql } from '../_lib/db.js';
import { getStripe } from '../_lib/stripe.js';
import { fulfillCardPayment } from '../_lib/cardPayments.js';
import { withMonitoring } from '../_lib/monitor.js';

// Stripe signs the exact raw bytes of the request; Vercel's default JSON
// parsing would re-serialize the body and break that signature, so this
// route reads the stream itself instead of touching req.body.
export const config = {
  api: {
    bodyParser: false,
  },
};

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const stripe = getStripe();
  const rawBody = await readRawBody(req);
  const signature = req.headers['stripe-signature'];

  let event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Stripe webhook signature verification failed', err.message);
    return res.status(400).json({ error: 'Invalid signature' });
  }

  if (event.type === 'payment_intent.succeeded') {
    const paymentIntent = event.data.object;
    await fulfillCardPayment(getSql(), {
      paymentIntentId: paymentIntent.id,
      orderId: paymentIntent.metadata?.orderId,
      processor: 'Stripe',
      refund: (id) => stripe.refunds.create({ payment_intent: id }, { idempotencyKey: `refund-cancelled-order-${id}` }),
    });
  }

  return res.status(200).json({ received: true });
}

export default withMonitoring(handler);
