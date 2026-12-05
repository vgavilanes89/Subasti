// ONVO (Costa Rican card processor) — server side. Amounts are in the smallest
// unit of the currency (CRC 500000 = ₡5,000), like Stripe's.
import { createHmac, timingSafeEqual } from 'node:crypto';

const BASE_URL = 'https://api.onvopay.com/v1';

export function toOnvoAmount(amount) {
  return Math.round(Number(amount) * 100);
}

async function onvoRequest(method, path, body) {
  const key = process.env.ONVO_SECRET_KEY;
  if (!key) throw new Error('ONVO_SECRET_KEY is not configured');
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`ONVO ${method} ${path} failed: ${data.code || data.message || res.status}`);
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
}

// One intent per payment. `metadata` comes back on every webhook for it.
export function createOnvoIntent({ amount, currency, description, metadata }) {
  return onvoRequest('POST', '/payment-intents', {
    amount: toOnvoAmount(amount),
    currency,
    description,
    metadata,
  });
}

export function getOnvoIntent(id) {
  return onvoRequest('GET', `/payment-intents/${encodeURIComponent(id)}`);
}

// `amount` omitted refunds the whole payment.
export function refundOnvo({ paymentIntentId, amount }) {
  return onvoRequest('POST', '/refunds', {
    paymentIntentId,
    ...(amount === undefined ? {} : { amount: toOnvoAmount(amount) }),
  });
}

// Customer Payouts: bank transfers (IBAN) out of Subasti's account, up to 100 per
// batch, one currency per batch. Amounts here are cents as numeric strings.
export function createPayoutBatch(transactions) {
  return onvoRequest('POST', '/customer-payouts/batch', { transactions });
}

export function getPayoutBatch(batchId) {
  return onvoRequest('GET', `/customer-payouts/batch/${encodeURIComponent(batchId)}`);
}

// Stripe ids start with pi_; ONVO's do not. Tells which processor took a payment.
export function isOnvoPayment(paymentIntentId) {
  return typeof paymentIntentId === 'string' && paymentIntentId !== '' && !paymentIntentId.startsWith('pi_');
}

// Which processor takes NEW card payments. Stripe until ONVO is switched on.
export function cardProvider() {
  return process.env.CARD_PROVIDER === 'onvo' ? 'onvo' : 'stripe';
}

// X-Onvo-Signature: t=<seconds>,v1=<hex hmac of "<t>.<raw body>">
export function verifyOnvoWebhook(rawBody, header, secret, now = Date.now()) {
  if (!secret || typeof header !== 'string') return false;
  const parts = header.split(',').map((part) => part.trim().split('=', 2));
  const timestamp = Number(parts.find(([key]) => key === 't')?.[1]);
  const signatures = parts.filter(([key]) => key === 'v1').map(([, value]) => value);
  if (!Number.isSafeInteger(timestamp) || Math.abs(Math.floor(now / 1000) - timestamp) > 300) return false;

  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest();
  return signatures.some((candidate) => {
    if (!/^[0-9a-f]{64}$/i.test(candidate)) return false;
    const received = Buffer.from(candidate, 'hex');
    return received.length === expected.length && timingSafeEqual(received, expected);
  });
}
