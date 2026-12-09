import { getSql } from '../_lib/db.js';
import { getActiveUserId } from '../_lib/session.js';
import { getStripe, toStripeAmount } from '../_lib/stripe.js';
import { getItemById } from '../_lib/items.js';
import { sanitizeShippingAddress } from '../_lib/orders.js';
import { savedCardIntentOptions } from '../_lib/wallet.js';
import { cardProvider, createOnvoIntent } from '../_lib/onvo.js';
import { itemAcceptsMethod } from '../../src/data/paymentMethods.js';
import { blockUnconfirmed } from '../_lib/emailConfirm.js';
import { isBelowCardMinimum } from '../../src/data/cardMinimum.js';
import { priceLine } from '../../src/data/pricing.js';
import { getUsdRate } from '../_lib/exchangeRate.js';
import { withMonitoring } from '../_lib/monitor.js';

async function handler(req, res) {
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
  const cart = Array.isArray(body.items) ? body.items : [];
  const fulfillment = body.fulfillment === 'pickup' ? 'pickup' : 'ship';
  const shippingAddress = fulfillment === 'ship' ? sanitizeShippingAddress(body.shippingAddress) : null;
  // Everything is charged in colones unless the buyer chose to pay dollar-priced
  // items in dollars: a checkout of its own, by card.
  const payUsd = body.pay === 'usd';

  if (cart.length === 0) {
    return res.status(400).json({ error: 'Cart is empty' });
  }

  // Recompute everything from the server's own item data — never trust a
  // client-submitted price — same as the SINPE/mock checkout path.
  const sql = getSql();
  const resolved = [];
  for (const cartItem of cart) {
    const item = await getItemById(sql, cartItem.id);
    if (!item) {
      return res.status(400).json({ error: `Item ${cartItem.id} not found` });
    }
    const requestedQty = Number.isFinite(cartItem.qty) && cartItem.qty > 0 ? Math.floor(cartItem.qty) : 1;
    // An auction is a single one-off lot.
    const qty = item.saleType === 'auc' ? 1 : requestedQty;
    resolved.push({ item, qty });
  }

  // Sellers can't buy their own listings.
  for (const { item } of resolved) {
    if (item.sellerId === userId) {
      return res.status(409).json({ error: 'OWN_ITEM', itemId: item.id });
    }
  }

  for (const { item } of resolved) {
    if (!itemAcceptsMethod(item, 'card')) {
      return res.status(409).json({ error: 'PAYMENT_METHOD_NOT_ACCEPTED', itemId: item.id });
    }
  }

  // An auction can only be bought outright through its Buy Now price, and only
  // while it's still running — otherwise `buyNowPrice || price` below would
  // charge the starting price.
  for (const { item } of resolved) {
    if (item.saleType === 'auc' && (!item.buyNowPrice || !item.endAt || item.endAt <= Date.now())) {
      return res.status(409).json({ error: 'AUCTION_NOT_BUYABLE', itemId: item.id });
    }
  }

  for (const { item, qty } of resolved) {
    if (item.saleType === 'buy' && item.quantity < qty) {
      return res.status(409).json({ error: 'OUT_OF_STOCK', itemId: item.id });
    }
  }

  // Dollar-priced items are converted at the 3-day average rate, unless this
  // whole checkout is being paid in dollars.
  const needsRate = !payUsd && resolved.some(({ item }) => (item.currency || 'CRC') === 'USD');
  const { rate } = needsRate ? await getUsdRate(sql) : { rate: null };
  let total = 0;
  const currencies = new Set();
  const snapshot = [];
  for (const { item, qty } of resolved) {
    const priced = priceLine({ item, qty, fulfillment, rate, payUsd });
    if (priced.error) {
      return res.status(priced.error === 'RATE_UNAVAILABLE' ? 503 : 400).json({ error: priced.error, itemId: item.id });
    }
    const { line } = priced;
    currencies.add(line.currency);
    total += line.amount + line.shippingCost;
    snapshot.push({
      id: item.id,
      qty,
      title: item.title,
      image: item.image,
      sellerId: item.sellerId,
      currency: line.currency,
      amount: line.amount,
      shippingCost: line.shippingCost,
      // What the seller listed, when this line was converted to colones.
      ...(line.listed ? {
        listedAmount: line.listed.amount, listedShipping: line.listed.shippingCost,
        listedCurrency: line.listed.currency, exchangeRate: line.listed.rate,
      } : {}),
    });
  }
  // Only dollars are paid in dollars, so a mix can't happen here; a card pays one currency.
  if (currencies.size > 1) {
    return res.status(400).json({ error: 'MIXED_CURRENCY_CART' });
  }
  const currency = [...currencies][0];

  if (total <= 0) {
    return res.status(400).json({ error: 'Invalid order total' });
  }

  if (isBelowCardMinimum(total, currency)) {
    return res.status(409).json({ error: 'BELOW_CARD_MINIMUM' });
  }

  const provider = cardProvider();
  let paymentIntentId;
  let clientSecret = null;
  if (provider === 'onvo') {
    // ONVO's own form collects the card, so there is no client secret.
    const intent = await createOnvoIntent({
      amount: total,
      currency,
      description: 'Subasti',
      metadata: { buyerId: String(userId) },
    });
    paymentIntentId = intent.id;
  } else {
    const saved = await savedCardIntentOptions(sql, userId, body);
    if (saved.error) return res.status(saved.status).json({ error: saved.error });

    const stripe = getStripe();
    const intent = await stripe.paymentIntents.create({
      amount: toStripeAmount(total, currency),
      currency: currency.toLowerCase(),
      // Card only: a bank debit would take days, which orders don't handle.
      payment_method_types: ['card'],
      metadata: { buyerId: userId },
      ...saved.params,
    });
    paymentIntentId = intent.id;
    clientSecret = intent.client_secret;
  }

  await sql`
    INSERT INTO pending_checkouts (payment_intent_id, buyer_id, fulfillment, cart, shipping_address)
    VALUES (${paymentIntentId}, ${userId}, ${fulfillment}, ${JSON.stringify(snapshot)}, ${shippingAddress ? JSON.stringify(shippingAddress) : null})
    ON CONFLICT (payment_intent_id) DO UPDATE SET cart = EXCLUDED.cart, fulfillment = EXCLUDED.fulfillment, shipping_address = EXCLUDED.shipping_address
  `;

  return res.status(200).json({ provider, clientSecret, paymentIntentId, currency, total, exchangeRate: rate });
}

export default withMonitoring(handler);
