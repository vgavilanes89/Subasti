import { getSql } from '../_lib/db.js';
import { getActiveUserId } from '../_lib/session.js';
import { toPublicThread, generateMessageId, getThreadById, threadSide, getSupportStaff, SUPPORT_ITEM } from '../_lib/messages.js';
import { sendEmail, escapeHtml } from '../_lib/notify.js';
import { blockUnconfirmed } from '../_lib/emailConfirm.js';
import { countHit } from '../_lib/dbRateLimit.js';
import { MESSAGE_MAX } from '../../src/data/messageLimits.js';

// Every message sends an email, so a flood would fill someone's inbox.
const MESSAGES_PER_10_MIN = 30;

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
  const threadId = typeof body.threadId === 'string' ? body.threadId : '';
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) {
    return res.status(400).json({ error: 'EMPTY_MESSAGE' });
  }
  if (text.length > MESSAGE_MAX) {
    return res.status(400).json({ error: 'MESSAGE_TOO_LONG' });
  }

  const sql = getSql();
  const thread = await getThreadById(sql, threadId);
  if (!thread) {
    return res.status(404).json({ error: 'Thread not found' });
  }
  const side = await threadSide(sql, thread, userId);
  if (!side) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  // Support chats stay open, so someone stuck confirming can still ask.
  const isSupport = thread.item_id === SUPPORT_ITEM;
  if (!isSupport && await blockUnconfirmed(sql, userId, res)) return undefined;

  if ((await countHit(sql, `message:${userId}`, 600)) > MESSAGES_PER_10_MIN) {
    return res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
  }

  const id = generateMessageId();
  await sql`
    INSERT INTO thread_messages (id, thread_id, sender_id, body)
    VALUES (${id}, ${threadId}, ${userId}, ${text})
  `;

  // Sending your own message counts as reading up through it too, so the
  // sender's own unread count doesn't tick up from what they just sent.
  if (side === 'seller') {
    await sql`UPDATE message_threads SET seller_last_read_at = now() WHERE id = ${threadId}`;
  } else {
    await sql`UPDATE message_threads SET buyer_last_read_at = now() WHERE id = ${threadId}`;
  }

  // A user writing to support reaches everyone who can answer them.
  let recipients;
  if (isSupport && side === 'buyer') {
    recipients = await getSupportStaff(sql);
  } else {
    const recipientId = side === 'seller' ? thread.buyer_id : thread.seller_id;
    recipients = await sql`SELECT email, real_name, profile_name FROM users WHERE id = ${recipientId}`;
  }
  const senderRows = await sql`SELECT profile_name FROM users WHERE id = ${userId}`;
  const senderName = isSupport && side === 'seller' ? 'Soporte Subasti' : (senderRows[0]?.profile_name || 'Subasti');

  const appUrl = process.env.APP_URL || 'https://subasti.com';
  const link = `${appUrl}/profile?tab=messages`;
  const subject = `Nuevo mensaje de ${senderName}${thread.item_title ? ` sobre "${thread.item_title}"` : ''}`;
  for (const recipient of recipients) {
    if (!recipient?.email) continue;
    const html = `
      <p>Hola ${escapeHtml(recipient.real_name || recipient.profile_name || '')},</p>
      <p><strong>${escapeHtml(senderName)}</strong> te escribió:</p>
      <p style="padding:12px;background:#f3f4f6;border-radius:8px;">${escapeHtml(text)}</p>
      <p><a href="${link}">Responder en Subasti</a></p>
      <p>— Subasti</p>
    `;
    try {
      await sendEmail({ to: recipient.email, subject, html });
    } catch (err) {
      console.error('Message email failed:', err.message);
    }
  }

  const refreshedRows = await sql`SELECT * FROM message_threads WHERE id = ${threadId}`;
  const messages = await sql`SELECT * FROM thread_messages WHERE thread_id = ${threadId} ORDER BY created_at ASC`;
  return res.status(200).json(toPublicThread(refreshedRows[0], messages, userId));
}
