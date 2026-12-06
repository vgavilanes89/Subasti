import { getSql } from '../_lib/db.js';
import { getActiveUserId } from '../_lib/session.js';
import { getStripe, toStripeAmount } from '../_lib/stripe.js';
import { getOrderById, convertOrderToColones } from '../_lib/orders.js';
import { ORDER_STATUS } from '../../src/data/escrow.js';
import { getItemById, isSuspendedUser } from '../_lib/items.js';
import { itemAcceptsMethod } from '../../src/data/paymentMethods.js';
import { savedCardIntentOptions } from '../_lib/wallet.js';
import { cardProvider, createOnvoIntent } from '../_lib/onvo.js';
import { blockUnconfirmed } from '../_lib/emailConfirm.js';
import { isBelowCardMinimum } from '../../src/data/cardMinimum.js';
import { getUsdRate } from '../_lib/exchangeRate.js';

// Pays off an EXISTING pending_payment order (an auction win) — unlike
// create-intent.js, there's no cart to resolve; the order already has the
// authoritative amount/currency from when it was created.
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const userId = await getActiveUserId(req);
  if (!userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  if (await blockUnconfirmed(getSql(), userId, res)) return undefined;

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const orderId = typeof body.orderId === 'string' ? body.orderId : '';

  const sql = getSql();
  let order = await getOrderById(sql, orderId);
  if (!order || order.buyer_id !== userId) {
    return res.status(404).json({ error: 'Order not found' });
  }
  if (order.status !== ORDER_STATUS.PENDING_PAYMENT) {
    return res.status(409).json({ error: 'NOT_PAYABLE' });
  }

  if (await isSuspendedUser(sql, order.seller_id)) return res.status(409).json({ error: 'SELLER_UNAVAILABLE' });

  const orderItem = await getItemById(sql, order.item_id);
  if (orderItem && !itemAcceptsMethod(orderItem, 'card')) {
    return res.status(409).json({ error: 'PAYMENT_METHOD_NOT_ACCEPTED' });
  }

  // A dollar order is charged in colones at the 3-day average rate, unless the
  // buyer chose to pay it in dollars.
  if (body.pay === 'usd') {
    if (order.currency !== 'USD') return res.status(409).json({ error: 'USD_ONLY' });
  } else if (order.currency === 'USD') {
    const { rate } = await getUsdRate(sql);
    if (!rate) return res.status(503).json({ error: 'RATE_UNAVAILABLE' });
    order = await convertOrderToColones(sql, order, rate);
    if (order.status !== ORDER_STATUS.PENDING_PAYMENT) return res.status(409).json({ error: 'NOT_PAYABLE' });
  }

  if (isBelowCardMinimum(Number(order.amount) + Number(order.shipping_cost || 0), order.currency)) {
    return res.status(409).json({ error: 'BELOW_CARD_MINIMUM' });
  }

  const total = Number(order.amount) + Number(order.shipping_cost);

  if (cardProvider() === 'onvo') {
    const intent = await createOnvoIntent({
      amount: total,
      currency: order.currency,
      description: `Subasti ${order.id}`,
      metadata: { orderId: String(order.id), buyerId: String(userId) },
    });
    return res.status(200).json({ provider: 'onvo', clientSecret: null, paymentIntentId: intent.id });
  }

  const saved = await savedCardIntentOptions(sql, userId, body);
  if (saved.error) return res.status(saved.status).json({ error: saved.error });

  const stripe = getStripe();
  const intent = await stripe.paymentIntents.create({
    amount: toStripeAmount(total, order.currency),
    currency: order.currency.toLowerCase(),
    // Card only: a bank debit would take days, which orders don't handle.
    payment_method_types: ['card'],
    metadata: { orderId: order.id, buyerId: userId },
    ...saved.params,
  });

  return res.status(200).json({ provider: 'stripe', clientSecret: intent.client_secret, paymentIntentId: intent.id });
}
