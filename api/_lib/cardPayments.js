// What happens once a card processor says a payment succeeded. Shared by the
// Stripe and ONVO webhooks (and ONVO's status check), and safe to run twice for
// the same payment.
import { generateOrderId } from './orders.js';
import { notifySellerOfSale, createNotification } from './notify.js';
import { ESCROW_WINDOW_MS, ORDER_STATUS } from '../../src/data/escrow.js';
import { alertAdmins } from './adminAlerts.js';

async function fulfillCheckout(sql, pending, paymentMethod) {
  const cart = pending.cart; // jsonb column comes back already parsed
  const now = Date.now();
  const shipByAt = now + ESCROW_WINDOW_MS;

  for (const line of cart) {
    const id = generateOrderId();
    await sql`
      INSERT INTO orders (
        id, buyer_id, seller_id, item_id, item_title, image, amount, currency,
        shipping_cost, status, fulfillment, order_type, payment_method,
        stripe_payment_intent_id, purchased_at, escrow_held_at, ship_by_at, shipping_address,
        listed_amount, listed_shipping, listed_currency, exchange_rate
      ) VALUES (
        ${id}, ${pending.buyer_id}, ${line.sellerId}, ${line.id}, ${line.title}, ${line.image},
        ${line.amount}, ${line.currency}, ${line.shippingCost}, ${ORDER_STATUS.ESCROW_HELD},
        ${pending.fulfillment}, 'buy_now', ${paymentMethod}, ${pending.payment_intent_id},
        to_timestamp(${now} / 1000.0), to_timestamp(${now} / 1000.0), to_timestamp(${shipByAt} / 1000.0),
        ${pending.shipping_address ? JSON.stringify(pending.shipping_address) : null},
        ${line.listedAmount ?? null}, ${line.listedShipping ?? null}, ${line.listedCurrency ?? null}, ${line.exchangeRate ?? null}
      )
    `;
    // Payment already succeeded, so this always fulfills — floor at 0 rather
    // than reject, since stock was already checked (best-effort) before the
    // charge was started.
    if (typeof line.qty === 'number') {
      await sql`UPDATE items SET quantity = GREATEST(0, quantity - ${line.qty}) WHERE id = ${line.id} AND sale_type = 'buy'`;
    }
    // Buying an auction outright ends it (no-op for fixed-price items).
    await sql`UPDATE items SET end_at = now() WHERE id = ${line.id} AND sale_type = 'auc' AND end_at > now()`;
    await notifySellerOfSale({ sql, sellerId: line.sellerId, itemTitle: line.title, quantity: line.qty });
  }
}

// `refund(paymentIntentId)` gives the money back; `processor` names where an
// admin goes if that fails.
export async function fulfillCardPayment(sql, { paymentIntentId, orderId, refund, processor }) {
  if (orderId) {
    // Paying off an existing pending_payment order (an auction win), not a new
    // cart checkout. Guard on status so a retry can't re-apply this.
    const now = Date.now();
    const paidRows = await sql`
      UPDATE orders SET
        status = ${ORDER_STATUS.ESCROW_HELD},
        payment_method = 'card',
        payment_due_at = NULL,
        escrow_held_at = to_timestamp(${now} / 1000.0),
        ship_by_at = to_timestamp(${now + ESCROW_WINDOW_MS} / 1000.0),
        stripe_payment_intent_id = ${paymentIntentId}
      WHERE id = ${orderId} AND status = ${ORDER_STATUS.PENDING_PAYMENT}
      RETURNING seller_id, item_title
    `;
    // Only a real pending->escrow transition returns a row, so a retry can't
    // send the seller a second notification.
    if (paidRows[0]) {
      await notifySellerOfSale({ sql, sellerId: paidRows[0].seller_id, itemTitle: paidRows[0].item_title });
      return;
    }
    // The seller cancelled while this card payment was in flight, so the money
    // was taken for an order that no longer exists — give it back.
    const cancelled = await sql`SELECT buyer_id, item_title FROM orders WHERE id = ${orderId} AND status = ${ORDER_STATUS.CANCELLED}`;
    if (!cancelled[0]) return;
    try {
      await refund(paymentIntentId);
      await createNotification({
        sql,
        userId: cancelled[0].buyer_id,
        type: 'order_status',
        title: `Te reembolsamos el pago de "${cancelled[0].item_title}"`,
        body: 'El vendedor canceló el pedido mientras pagabas, así que te devolvimos el cobro completo.',
        link: '/profile?tab=buying',
      });
    } catch (err) {
      console.error('Refund for cancelled order failed:', paymentIntentId, err.message);
      await alertAdmins(sql, {
        key: `refundfail_${paymentIntentId}`,
        title: 'Un reembolso automático falló',
        body: `No se pudo devolver el pago ${paymentIntentId} del pedido cancelado "${cancelled[0].item_title}". Hazlo desde ${processor}.`,
        link: '/admin?tab=orders',
        permission: 'payouts',
      });
    }
    return;
  }

  // Idempotent: if orders already exist for this payment (a retry, or the
  // processor redelivering), don't create them twice.
  const existing = await sql`SELECT id FROM orders WHERE stripe_payment_intent_id = ${paymentIntentId} LIMIT 1`;
  if (existing.length > 0) return;
  // Deleting the row is what claims it: the webhook and a status check can
  // arrive together, and only one of them gets the row back.
  const claimed = await sql`DELETE FROM pending_checkouts WHERE payment_intent_id = ${paymentIntentId} RETURNING *`;
  if (!claimed[0]) {
    console.error('No pending checkout found for succeeded payment', paymentIntentId);
    return;
  }
  await fulfillCheckout(sql, claimed[0], 'card');
}
