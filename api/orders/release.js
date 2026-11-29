import { getSql } from '../_lib/db.js';
import { getActiveUserId } from '../_lib/session.js';
import { toPublicOrder, getOrderById } from '../_lib/orders.js';
import { ORDER_STATUS } from '../../src/data/escrow.js';
import { createNotification, getUserContact, formatMoney } from '../_lib/notify.js';
import { sellerPayoutDue } from '../_lib/adminAlerts.js';

export default async function handler(req, res) {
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
  if (order.status !== ORDER_STATUS.AWAITING_CONFIRMATION) {
    return res.status(409).json({ error: 'NOT_READY' });
  }

  const rows = await sql`
    UPDATE orders SET
      status = ${ORDER_STATUS.COMPLETED},
      funds_released_at = to_timestamp(${Date.now()} / 1000.0)
    WHERE id = ${order.id} AND status = ${ORDER_STATUS.AWAITING_CONFIRMATION}
    RETURNING *
  `;
  // A claim (or another release) got there first.
  if (!rows[0]) {
    return res.status(409).json({ error: 'NOT_READY' });
  }

  await sellerPayoutDue(sql, rows[0]);

  const seller = await getUserContact(sql, order.seller_id);
  // Only used for a reminder in the notification — never let it block the release.
  const hasAccount = await sql`SELECT 1 FROM seller_payout_accounts WHERE user_id = ${order.seller_id}`
    .then((rows) => rows.length > 0)
    .catch(() => true);
  if (seller) {
    await createNotification({
      sql,
      userId: order.seller_id,
      type: 'order_status',
      title: `¡Venta completada! Fondos liberados por "${order.item_title}"`,
      body: `Se liberaron ${formatMoney(order.amount, order.currency)} a tu favor.${hasAccount ? '' : ' Agrega tu cuenta para recibir pagos en tu perfil (pestaña Ventas) para que Subasti pueda enviarte el dinero.'}`,
      link: '/profile?tab=selling',
      email: seller.email,
      name: seller.name,
    }).catch((err) => console.error('Release notification failed:', err.message));
  }

  return res.status(200).json(toPublicOrder(rows[0]));
}
