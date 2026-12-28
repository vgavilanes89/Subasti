// Rules shared by creating, editing and removing a listing.
import { del } from '@vercel/blob';
import { sanitizeAttributes, parsePaymentMethods } from './items.js';
import { ORDER_STATUS } from '../../src/data/escrow.js';
import { USED_CONDITIONS } from '../../src/data/usedConditions.js';
import { MIN_LISTING_IMAGES } from '../../src/data/listingMessages.js';
import { VEHICLE_CATEGORY, REMOVED_VEHICLE_SUBCATEGORIES, cleanFitments } from '../../src/data/vehicles.js';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const AUCTION_DAYS = [1, 3, 7, 15, 21];
const MAX_IMAGES = 5;
// Images are uploaded to Blob storage client-side (see src/api/upload.js)
// before the server ever sees them, so it should only receive short URLs —
// never raw base64.
const MAX_IMAGE_URL_CHARS = 2048;
const IMAGE_URL_PATTERN = /^https?:\/\//i;

const positive = (value) => {
  const n = Number(value);
  return value && Number.isFinite(n) && n > 0 ? n : null;
};

// The video address a seller sends. Not sent = keep what there is; empty =
// remove it; anything else must be a video they uploaded themselves.
export function parseVideo(sent, userId, current = null) {
  if (sent === undefined) return { value: current };
  if (sent === null || sent === '') return { value: null };
  if (sent === current) return { value: current };
  const own = new RegExp(`^https://[a-z0-9-]+\\.public\\.blob\\.vercel-storage\\.com/videos/${userId}-[A-Za-z0-9_-]+\\.(mp4|mov|webm)$`);
  if (typeof sent !== 'string' || sent.length > MAX_IMAGE_URL_CHARS || !own.test(sent)) return { error: 'INVALID_VIDEO' };
  return { value: sent };
}

// The fields a seller types into the Sell form, cleaned. Returns { error } or { value }.
export function parseListingInput(body) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const category = typeof body.category === 'string' ? body.category : '';
  const subCategory = typeof body.subCategory === 'string' && body.subCategory ? body.subCategory : null;
  const condition = body.condition === 'used' ? 'used' : 'new';
  // SellPage's form state calls this field usedConditionDetail; the catalog
  // (and every reader of it) calls it conditionDetail.
  const conditionDetail = condition === 'used' && typeof body.usedConditionDetail === 'string'
    ? body.usedConditionDetail.trim() || null
    : null;
  const usedCondition = condition === 'used' && USED_CONDITIONS.includes(body.usedCondition) ? body.usedCondition : null;
  const currency = body.currency === 'USD' ? 'USD' : 'CRC';
  const price = Number(body.price);
  const images = Array.isArray(body.images)
    ? body.images.filter((u) => typeof u === 'string' && u.length <= MAX_IMAGE_URL_CHARS && IMAGE_URL_PATTERN.test(u))
    : [];
  const shippingShip = Boolean(body.shippingShip);
  const shippingLocal = Boolean(body.shippingLocal);
  const shippingCost = shippingShip ? Number(body.shippingCost) || 0 : 0;
  const attributes = sanitizeAttributes(body.attributes);
  const paymentMethods = parsePaymentMethods(body.paymentMethods);
  const quantity = positive(body.quantity) ? Math.max(1, Math.floor(Number(body.quantity))) : 1;

  if (!title || title.length < 10) return { error: 'INVALID_TITLE' };
  if (!category) return { error: 'INVALID_CATEGORY' };
  // Whole vehicles aren't sold here for now; parts and accessories are.
  if (category === VEHICLE_CATEGORY && REMOVED_VEHICLE_SUBCATEGORIES.includes(subCategory)) return { error: 'CATEGORY_NOT_AVAILABLE' };
  // A part says which vehicles it is for (or that it is universal).
  const fitment = category === VEHICLE_CATEGORY
    ? cleanFitments(body.fitments, body.fitsAll, { required: true })
    : { value: { fitsAll: false, fitments: [] } };
  if (fitment.error) return { error: fitment.error };
  if (!Number.isFinite(price) || price <= 0) return { error: 'INVALID_PRICE' };
  if (!paymentMethods) return { error: 'PAYMENT_METHOD_REQUIRED' };
  if (images.length < MIN_LISTING_IMAGES) return { error: 'IMAGES_REQUIRED' };
  if (images.length > MAX_IMAGES) return { error: 'TOO_MANY_IMAGES' };

  return {
    value: {
      title, description, category, subCategory, condition, conditionDetail, usedCondition, currency, price, images,
      shippingShip, shippingLocal, shippingCost, attributes, paymentMethods, quantity,
      fitsAll: fitment.value.fitsAll, fitments: fitment.value.fitments,
      reservePrice: positive(body.reservePrice),
      buyNowPrice: positive(body.buyNowPrice),
    },
  };
}

// Saved apart from the rest of the listing so publishing and editing still
// work before sql/025 adds the column. Returns the row as it now stands.
export async function saveUsedCondition(sql, row, usedCondition) {
  try {
    await sql`UPDATE items SET used_condition = ${usedCondition} WHERE id = ${row.id}`;
    return { ...row, used_condition: usedCondition };
  } catch (err) {
    console.error('Could not save the used condition (has sql/025 been run?):', err.message);
    return row;
  }
}

// Saved apart from the rest, like the used condition, so publishing and editing
// still work before sql/030 adds the columns. Returns the row as it now stands.
export async function saveFitments(sql, row, { fitsAll, fitments }) {
  const had = row.fits_all || (Array.isArray(row.fitments) && row.fitments.length > 0);
  if (row.category !== VEHICLE_CATEGORY && !had) return row;
  try {
    const rows = await sql`
      UPDATE items SET fits_all = ${fitsAll}, fitments = ${JSON.stringify(fitments)}::jsonb
      WHERE id = ${row.id} RETURNING *
    `;
    return rows[0] || row;
  } catch (err) {
    console.error('Could not save which vehicles it fits (has sql/030 been run?):', err.message);
    return row;
  }
}

// Orders in these states no longer count as a sale.
const FELL_THROUGH = [ORDER_STATUS.CANCELLED, ORDER_STATUS.REFUNDED];

// Where an auction stands. A relisted auction starts over: orders from its
// earlier run (they fell through, or it could not have been relisted) do not
// say anything about the current one, except that nothing was sold.
function auctionFacts(row, { orders = [], now = Date.now() } = {}) {
  const runStart = row.relisted_at ? new Date(row.relisted_at).getTime() : null;
  const thisRun = runStart === null
    ? orders
    : orders.filter((o) => !o.purchased_at || new Date(o.purchased_at).getTime() >= runStart);
  const hasBids = Number(row.bids) > 0;
  const boughtOutright = thisRun.some((o) => o.order_type === 'buy_now');
  const reserveMet = row.reserve_price === null || row.reserve_price === undefined
    || Number(row.current_bid) >= Number(row.reserve_price);
  return {
    ended: Boolean(row.end_at) && new Date(row.end_at).getTime() < now,
    hasBids,
    sold: orders.some((o) => !FELL_THROUGH.includes(o.status)),
    // The winner's order is only created when they come to pay.
    winnerToPay: Boolean(hasBids && row.highest_bidder_id && reserveMet && !boughtOutright && thisRun.length === 0),
  };
}

function editState(row, opts) {
  const locked = (reason) => ({ editBlocked: reason, removeBlocked: reason });
  if (opts.pendingOffer) return locked('OFFER_PENDING');
  if (row.sale_type !== 'auc') return { editBlocked: null, removeBlocked: null };

  const facts = auctionFacts(row, opts);
  // People have committed to this price and this description.
  if (facts.hasBids && !facts.ended) return locked('HAS_BIDS');
  if (facts.winnerToPay) return locked('HAS_WINNER');
  if (facts.sold) return { editBlocked: 'SOLD', removeBlocked: null };
  if (facts.hasBids) return { editBlocked: 'HAS_BIDS', removeBlocked: null };
  return { editBlocked: null, removeBlocked: null };
}

// An auction that ended without a sale and nobody is still owed it: no bids, the
// reserve was not met, or the winner's order fell through.
function canRelist(row, opts) {
  if (opts.pendingOffer || row.sale_type !== 'auc' || row.removed_at) return false;
  const facts = auctionFacts(row, opts);
  return facts.ended && !facts.sold && !facts.winnerToPay;
}

// What a seller may do with a listing right now. Each value is null (allowed)
// or the reason it isn't; canRelist is a plain yes or no. `row` is the items row;
// `orders` the orders for it.
export function listingState(row, { orders = [], pendingOffer = false, now = Date.now() } = {}) {
  const opts = { orders, pendingOffer, now };
  return { ...editState(row, opts), canRelist: canRelist(row, opts) };
}

// The orders and open second-chance offers behind a set of listings.
export async function loadListingRefs(sql, itemIds) {
  if (itemIds.length === 0) return { ordersFor: () => [], hasPendingOffer: () => false };
  const orders = await sql`SELECT item_id, status, order_type, purchased_at FROM orders WHERE item_id = ANY(${itemIds})`;
  const offers = await sql`
    SELECT item_id FROM second_chance_offers
    WHERE item_id = ANY(${itemIds}) AND status = 'pending' AND expires_at > now()
  `.catch(() => []);
  const withOffer = new Set(offers.map((o) => o.item_id));
  return {
    ordersFor: (id) => orders.filter((o) => o.item_id === id),
    hasPendingOffer: (id) => withOffer.has(id),
  };
}

// Frees storage for photos nothing shows any more. A photo's address comes
// from the client, so check it isn't also another listing's, an order's or
// someone's profile picture before deleting it.
export async function deleteUnusedImages(sql, urls) {
  const candidates = [...new Set(urls)].filter(
    (u) => typeof u === 'string' && u.includes('.blob.vercel-storage.com'),
  );
  const unused = [];
  try {
    for (const url of candidates) {
      const used = await sql`
        SELECT 1 FROM items WHERE image = ${url} OR images @> ${JSON.stringify([url])}::jsonb
        UNION ALL SELECT 1 FROM items WHERE video_url = ${url}
        UNION ALL SELECT 1 FROM orders WHERE image = ${url}
        UNION ALL SELECT 1 FROM users WHERE avatar_url = ${url}
        LIMIT 1
      `;
      if (!used[0]) unused.push(url);
    }
    if (unused.length > 0) await del(unused);
  } catch (err) {
    console.error('Failed to delete unused image(s):', err.message);
  }
}
