import { getSql } from '../_lib/db.js';
import { getRequestingAdmin } from '../_lib/admin.js';
import { getOrderById, toPublicOrder } from '../_lib/orders.js';
import { getStripe, toStripeAmount } from '../_lib/stripe.js';
import { isOnvoPayment, refundOnvo } from '../_lib/onvo.js';
import { ORDER_STATUS } from '../../src/data/escrow.js';
import { createNotification, getUserContact, formatMoney } from '../_lib/notify.js';
import { sellerPayoutDue, buyerRefundDue } from '../_lib/adminAlerts.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const admin = await getRequestingAdmin(req, 'claims');
  if (!admin) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const orderId = typeof body.orderId === 'string' ? body.orderId : '';
  const decision = body.decision === 'approve' || body.decision === 'deny' ? body.decision : null;
  if (!orderId || !decision) {
    return res.status(400).json({ error: 'orderId and decision are required' });
  }

  const sql = getSql();
  const order = await getOrderById(sql, orderId);
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }
  if (order.status !== ORDER_STATUS.CLAIM_PENDING) {
    return res.status(409).json({ error: 'NOT_CLAIM_PENDING' });
  }

  const now = Date.now();
  const resolvedBy = String(admin.id);

  if (decision === 'approve') {
    // Real charge to refund (card). SINPE orders never had one — same
    // status-flip trust level SINPE checkout already runs on.
    if (order.stripe_payment_intent_id) {
      // One payment can cover a whole cart, so refund only this order's share.
      const share = Number(order.amount) + Number(order.shipping_cost || 0);
      if (isOnvoPayment(order.stripe_payment_intent_id)) {
        await refundOnvo({ paymentIntentId: order.stripe_payment_intent_id, amount: share });
      } else {
        await getStripe().refunds.create(
          { payment_intent: order.stripe_payment_intent_id, amount: toStripeAmount(share, order.currency) },
          { idempotencyKey: `claim-refund-${order.id}` },
        );
      }
    }
    const rows = await sql`
      UPDATE orders SET
        status = ${ORDER_STATUS.REFUNDED},
        refunded_at = to_timestamp(${now} / 1000.0),
        resolved_by = ${resolvedBy}
      WHERE id = ${order.id}
      RETURNING *
    `;

    // SINPE (or anything Stripe didn't take) has to be sent back by hand.
    const byHand = !order.stripe_payment_intent_id;
    if (byHand) await buyerRefundDue(sql, order);
    const refunded = formatMoney(Number(order.amount) + Number(order.shipping_cost || 0), order.currency);

    const buyer = await getUserContact(sql, order.buyer_id);
    if (buyer) {
      await createNotification({
        sql,
        userId: order.buyer_id,
        type: 'order_status',
        title: `Tu reclamo sobre "${order.item_title}" fue aprobado`,
        body: byHand
          ? `Se aprobó tu reembolso de ${refunded}. Subasti te lo enviará.`
          : `Se te reembolsaron ${refunded}.`,
        link: '/profile?tab=buying',
        email: buyer.email,
        name: buyer.name,
      }).catch((err) => console.error('Claim-approve notification failed:', err.message));
    }
    const sellerNotified = await getUserContact(sql, order.seller_id);
    if (sellerNotified) {
      await createNotification({
        sql,
        userId: order.seller_id,
        type: 'order_status',
        title: `Reclamo aprobado sobre "${order.item_title}"`,
        body: 'Subasti aprobó el reclamo del comprador y le devuelve el pago.',
        link: '/profile?tab=selling',
        email: sellerNotified.email,
        name: sellerNotified.name,
      }).catch((err) => console.error('Claim-approve seller notification failed:', err.message));
    }

    return res.status(200).json(toPublicOrder(rows[0]));
  }

  const rows = await sql`
    UPDATE orders SET
      status = ${ORDER_STATUS.COMPLETED},
      funds_released_at = to_timestamp(${now} / 1000.0),
      resolved_by = ${resolvedBy}
    WHERE id = ${order.id}
    RETURNING *
  `;
  await sellerPayoutDue(sql, rows[0]);

  const sellerOnDeny = await getUserContact(sql, order.seller_id);
  if (sellerOnDeny) {
    await createNotification({
      sql,
      userId: order.seller_id,
      type: 'order_status',
      title: `Reclamo denegado sobre "${order.item_title}"`,
      body: `Subasti denegó el reclamo del comprador. ${formatMoney(Number(order.amount) + Number(order.shipping_cost || 0), order.currency)} quedó aprobado para pagarte.`,
      link: '/profile?tab=selling',
      email: sellerOnDeny.email,
      name: sellerOnDeny.name,
    }).catch((err) => console.error('Claim-deny notification failed:', err.message));
  }
  const buyerOnDeny = await getUserContact(sql, order.buyer_id);
  if (buyerOnDeny) {
    await createNotification({
      sql,
      userId: order.buyer_id,
      type: 'order_status',
      title: `Tu reclamo sobre "${order.item_title}" fue denegado`,
      body: 'Subasti revisó tu reclamo y decidió liberar los fondos al vendedor.',
      link: '/profile?tab=buying',
      email: buyerOnDeny.email,
      name: buyerOnDeny.name,
    }).catch((err) => console.error('Claim-deny buyer notification failed:', err.message));
  }
  return res.status(200).json(toPublicOrder(rows[0]));
}
