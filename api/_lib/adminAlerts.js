// Tells the staff when something is waiting for them, above all money that has to
// be moved by hand. Each alert goes to the notification bell and email of those
// allowed to act on it, once per key. Bank details are never put in the message:
// they are on the admin screens.
import { createNotification, formatMoney } from './notify.js';
import { ORDER_STATUS } from '../../src/data/escrow.js';
import { can } from '../../src/data/staffRoles.js';

const total = (order) => formatMoney(Number(order.amount) + Number(order.shipping_cost || 0), order.currency);
const paidBy = (order) => (order.payment_method === 'card' ? 'tarjeta' : order.payment_method === 'sinpe' ? 'SINPE Móvil' : 'otro medio');

// Never throws: an alert that fails must not undo the action that caused it.
// `permission` sends it only to the staff who can act on it (owners always get it).
export async function alertAdmins(sql, { key, title, body, link, permission }) {
  try {
    const staff = await sql`SELECT id, email, real_name, profile_name, is_admin, staff_role, staff_permissions FROM users WHERE is_admin = TRUE AND is_suspended = FALSE`;
    const admins = permission ? staff.filter((row) => can(row, permission)) : staff;
    for (const admin of admins) {
      await createNotification({
        sql,
        id: `notif_${key}_${admin.id}`,
        userId: String(admin.id),
        type: 'order_status',
        title: `⚠️ ${title}`,
        body,
        link,
        email: admin.email,
        name: admin.real_name || admin.profile_name,
      });
    }
  } catch (err) {
    console.error('Admin alert failed:', key, err.message);
  }
}

const nameOf = async (sql, userId) => {
  const rows = await sql`SELECT profile_name FROM users WHERE id::text = ${String(userId)}`.catch(() => []);
  return rows[0]?.profile_name || `usuario ${userId}`;
};

// A sale was approved for payout: the seller is owed.
export async function sellerPayoutDue(sql, order) {
  const seller = await nameOf(sql, order.seller_id);
  const account = await sql`SELECT 1 FROM seller_payout_accounts WHERE user_id = ${order.seller_id}`.catch(() => [true]);
  await alertAdmins(sql, {
    key: `payout_${order.id}`,
    title: `Transferencia pendiente: pagar a ${seller}`,
    body: `Envía ${total(order)} a ${seller} por "${order.item_title}" (el comprador pagó con ${paidBy(order)}).${account.length ? '' : ' El vendedor todavía no agregó su cuenta de pago.'} Registra el envío en Pagos a Vendedores.`,
    link: '/admin?tab=payouts',
    permission: 'payouts',
  });
}

// A refund Stripe can't make for us (SINPE, or a card refund that failed).
export async function buyerRefundDue(sql, order, why = 'Reclamo aprobado.') {
  const buyer = await nameOf(sql, order.buyer_id);
  await alertAdmins(sql, {
    key: `refund_${order.id}`,
    title: `Transferencia pendiente: reembolsar a ${buyer}`,
    body: `${why} Devuelve ${total(order)} a ${buyer} por "${order.item_title}" (pagó con ${paidBy(order)}).`,
    link: '/admin?tab=orders',
    permission: 'payouts',
  });
}

// Orders past the 48-hour window that won't release themselves: SINPE, and any
// with a suspended account. Run by the sweeps; alerts each order once.
export async function alertReleasesNeeded(sql) {
  const rows = await sql`
    SELECT o.* FROM orders o
    WHERE o.status = ${ORDER_STATUS.AWAITING_CONFIRMATION} AND o.confirmation_due_at < now()
      AND (o.payment_method IS DISTINCT FROM 'card'
           OR EXISTS (SELECT 1 FROM users u WHERE u.id::text IN (o.seller_id, o.buyer_id) AND u.is_suspended))
      AND NOT EXISTS (SELECT 1 FROM notifications n WHERE starts_with(n.id, 'notif_release_' || o.id || '_'))
    LIMIT 50
  `;
  for (const order of rows) {
    const seller = await nameOf(sql, order.seller_id);
    await alertAdmins(sql, {
      key: `release_${order.id}`,
      title: `Pedido por liberar y transferir: ${total(order)}`,
      body: `Pasaron las 48 horas sin reclamo en "${order.item_title}" (pagó con ${paidBy(order)}). Revisa y libera el pedido; después envía el dinero a ${seller}.`,
      link: '/admin?tab=review',
      permission: 'claims',
    });
  }
  return rows.length;
}
