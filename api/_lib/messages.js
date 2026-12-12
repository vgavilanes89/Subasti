import { randomUUID } from 'crypto';
import { can } from '../../src/data/staffRoles.js';

// A support chat belongs to the user (buyer_id) on one side and the whole team
// on the other: any staff member who may message can read and answer it.
// seller_id only records who started it.
export const SUPPORT_ITEM = 'admin_support';

export async function getSupportStaff(sql) {
  const staff = await sql`SELECT * FROM users WHERE is_admin = TRUE AND is_suspended = FALSE`;
  return staff.filter((row) => can(row, 'messages'));
}

export async function isSupportStaff(sql, userId) {
  const rows = await sql`SELECT * FROM users WHERE id = ${userId}`;
  const row = rows[0];
  return Boolean(row && row.is_admin && !row.is_suspended && can(row, 'messages'));
}

// Which side of a thread this person is on: 'seller', 'buyer', or null (not theirs).
export async function threadSide(sql, thread, userId) {
  if (thread.item_id === SUPPORT_ITEM) {
    if (thread.buyer_id === userId) return 'buyer';
    return (await isSupportStaff(sql, userId)) ? 'seller' : null;
  }
  if (thread.seller_id === userId) return 'seller';
  return thread.buyer_id === userId ? 'buyer' : null;
}

export function generateThreadId() {
  return `thread_${randomUUID()}`;
}

export function generateMessageId() {
  return `msg_${randomUUID()}`;
}

// Matches the shape the old client-side mock (src/api/messages.js) used, so
// MessagesContext/ChatPanel/BuyerDashboard/SellerDashboard/AdminPage don't
// need to change: unread counts are derived from each side's last-read
// timestamp rather than stored as a running counter.
export function toPublicThread(row, messages, viewerId) {
  const isSupport = row.item_id === SUPPORT_ITEM;
  const sellerLastRead = row.seller_last_read_at ? new Date(row.seller_last_read_at).getTime() : 0;
  const buyerLastRead = row.buyer_last_read_at ? new Date(row.buyer_last_read_at).getTime() : 0;

  const mapped = messages.map((m) => ({
    id: m.id,
    from: m.sender_id,
    text: m.body,
    at: new Date(m.created_at).getTime(),
    viaEmail: false,
  }));

  const unreadForSeller = mapped.filter((m) => m.from === row.buyer_id && m.at > sellerLastRead).length;
  // In a support chat any team member's message is new to the user.
  const unreadForBuyer = mapped.filter((m) => (isSupport ? m.from !== row.buyer_id : m.from === row.seller_id) && m.at > buyerLastRead).length;

  return {
    id: row.id,
    sellerId: row.seller_id,
    buyerId: row.buyer_id,
    itemId: row.item_id,
    itemTitle: row.item_title,
    isSupport,
    // The viewer is answering for Subasti (only staff are ever sent these).
    asStaff: isSupport && Boolean(viewerId) && row.buyer_id !== viewerId,
    unreadForSeller,
    unreadForBuyer,
    messages: mapped,
    lastMessageAt: mapped.length ? Math.max(...mapped.map((m) => m.at)) : new Date(row.created_at).getTime(),
  };
}

export async function getThreadById(sql, threadId) {
  const rows = await sql`SELECT * FROM message_threads WHERE id = ${threadId}`;
  return rows[0] || null;
}
