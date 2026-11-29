import { createNotification, getUserContact, formatMoney } from './notify.js';
import { ORDER_STATUS } from '../../src/data/escrow.js';
import { sellerPayoutDue } from './adminAlerts.js';

// Releases the funds of card orders whose buyer marked the item received and
// then neither released nor claimed within the 48 hours.
//
// Not released here:
//   - SINPE Móvil orders (or any not recorded as card): an admin releases those
//   - shipped orders nobody marked received: nothing shows the item arrived
//   - orders where the buyer or seller is suspended: an admin decides
//
// "Released" adds the sale to the seller's balance; an admin still sends the
// money from Payouts.

const tell = async (sql, userId, title, body, link) => {
  try {
    const contact = await getUserContact(sql, userId);
    await createNotification({ sql, userId, type: 'order_status', title, body, link, email: contact?.email, name: contact?.name });
  } catch (err) {
    console.error('Auto-release notification failed:', err.message);
  }
};

export async function releaseOverdueOrders(sql) {
  // One statement, so two sweeps can't release an order twice, and a claim
  // (accepted only until confirmation_due_at) can't cross with it.
  const released = await sql`
    UPDATE orders o SET status = ${ORDER_STATUS.COMPLETED}, funds_released_at = now(), resolved_by = 'auto'
    WHERE o.status = ${ORDER_STATUS.AWAITING_CONFIRMATION}
      AND o.payment_method = 'card'
      AND o.confirmation_due_at < now()
      AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id::text IN (o.seller_id, o.buyer_id) AND u.is_suspended)
    RETURNING o.*
  `;
  for (const order of released) {
    await sellerPayoutDue(sql, order);
    const amount = formatMoney(Number(order.amount) + Number(order.shipping_cost || 0), order.currency);
    const account = await sql`SELECT 1 FROM seller_payout_accounts WHERE user_id = ${order.seller_id}`.catch(() => [true]);
    await tell(sql, order.seller_id, `¡Venta completada! Pago aprobado por "${order.item_title}"`,
      `Pasaron las 48 horas sin reclamo, así que ${amount} quedó aprobado para pagarte. Subasti te enviará el dinero.${account.length ? '' : ' Agrega tu cuenta para recibir pagos en tu perfil (pestaña Ventas).'}`,
      '/profile?tab=selling');
    await tell(sql, order.buyer_id, `Pago aprobado para el vendedor: "${order.item_title}"`,
      'Pasaron las 48 horas desde que marcaste el artículo como recibido sin un reclamo, así que el pago quedó aprobado para el vendedor.',
      '/profile?tab=buying');
  }
  return released.length;
}
