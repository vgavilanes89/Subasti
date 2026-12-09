import { getSql } from '../_lib/db.js';
import { verifyOnvoWebhook, refundOnvo } from '../_lib/onvo.js';
import { fulfillCardPayment } from '../_lib/cardPayments.js';
import { withMonitoring } from '../_lib/monitor.js';

// ONVO signs the exact raw bytes of the request, so read the stream ourselves.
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

  const rawBody = await readRawBody(req);
  const signature = req.headers['x-onvo-signature'];
  if (!verifyOnvoWebhook(rawBody, signature, process.env.ONVO_WEBHOOK_SECRET)) {
    console.error('ONVO webhook signature verification failed');
    return res.status(400).json({ error: 'Invalid signature' });
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Invalid body' });
  }

  // ONVO delivers at least once and out of order; fulfilling is idempotent.
  if (event.type === 'payment_intent.succeeded') {
    const intent = event.data?.object;
    if (intent?.id) {
      await fulfillCardPayment(getSql(), {
        paymentIntentId: intent.id,
        orderId: intent.metadata?.orderId,
        processor: 'ONVO',
        refund: (id) => refundOnvo({ paymentIntentId: id }),
      });
    }
  }

  return res.status(200).json({ received: true });
}

export default withMonitoring(handler);
