import { getSql } from '../_lib/db.js';
import { getActiveUserId } from '../_lib/session.js';
import { toPublicOrder, getOrderById } from '../_lib/orders.js';
import { ESCROW_WINDOW_MS, ORDER_STATUS } from '../../src/data/escrow.js';
import { createNotification, getUserContact } from '../_lib/notify.js';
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

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const orderId = typeof body.orderId === 'string' ? body.orderId : '';

  const sql = getSql();
  const order = await getOrderById(sql, orderId);
  if (!order || order.buyer_id !== userId) {
    return res.status(404).json({ error: 'Order not found' });
  }
  if (order.status !== ORDER_STATUS.SHIPPED) {
    return res.status(409).json({ error: 'NOT_SHIPPED' });
  }

  const receivedAt = Date.now();
  const rows = await sql`
    UPDATE orders SET
      status = ${ORDER_STATUS.AWAITING_CONFIRMATION},
      received_at = to_timestamp(${receivedAt} / 1000.0),
      confirmation_due_at = to_timestamp(${receivedAt + ESCROW_WINDOW_MS} / 1000.0)
    WHERE id = ${order.id}
    RETURNING *
  `;

  const seller = await getUserContact(sql, order.seller_id);
  if (seller) {
    await createNotification({
      sql,
      userId: order.seller_id,
      type: 'order_status',
      title: `El comprador confirmó la recepción de "${order.item_title}"`,
      // Only card payments release by themselves (api/_lib/autoRelease.js).
      body: order.payment_method === 'card'
        ? 'Si no hay reclamo en 48 horas, el pago se aprobará automáticamente y Subasti te enviará el dinero.'
        : 'Si no hay reclamo en 48 horas, Subasti liberará los fondos. Los pagos por SINPE Móvil se liberan manualmente.',
      link: '/profile?tab=selling',
      email: seller.email,
      name: seller.name,
    }).catch((err) => console.error('Confirm notification failed:', err.message));
  }

  return res.status(200).json(toPublicOrder(rows[0]));
}

export default withMonitoring(handler);
