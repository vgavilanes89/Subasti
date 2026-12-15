// The rules shared by the browser and the server, with no database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPassword } from '../../src/lib/passwordPolicy.js';
import { getBidIncrement, getMinBid } from '../../src/lib/bidding.js';
import { overdueReviews, openReviews, overdueDeliveries, formatElapsed } from '../../src/lib/reviewWindow.js';
import { isAvailable, unavailableLabel } from '../../src/lib/availability.js';
import { commonPaymentMethods, acceptedMethods } from '../../src/data/paymentMethods.js';
import { reviewClosesAt, REVIEW_WINDOW_DAYS } from '../../src/data/reviewRules.js';
import { summarize } from '../../src/data/pageMeta.js';
import { listingState, parseListingInput } from '../../api/_lib/listing.js';
import { toPublicItem, sanitizeAttributes } from '../../api/_lib/items.js';
import { toStripeAmount } from '../../api/_lib/stripe.js';
import { escapeHtml } from '../../api/_lib/notify.js';
import { listingForm } from '../support/app.mjs';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

test('passwords: length, mix, common ones and personal details', () => {
  const problems = (pw, context) => checkPassword(pw, context).problems;
  assert.deepEqual(problems('maple-river-sunrise-42'), []);
  assert.ok(problems('ab1').includes('LENGTH'));
  assert.ok(problems('onlyletterslong').includes('NEEDS_LETTER_AND_NUMBER'));
  assert.ok(problems('Password123!').includes('TOO_COMMON'));
  assert.ok(problems('abababababab1').includes('TOO_COMMON'));
  assert.ok(problems('mariposa-2026', { realName: 'Mariposa Solano' }).includes('PERSONAL'));
  assert.ok(problems('clave-109876543', { cedula: '1-0987-6543' }).includes('PERSONAL'));
});

test('the minimum bid grows with the price', () => {
  assert.equal(getBidIncrement(100), 10);
  assert.equal(getBidIncrement(5000), 250);
  assert.equal(getBidIncrement(20000), 1000);
  assert.equal(getBidIncrement(200000), 10000);
  assert.equal(getBidIncrement(1638, 'USD'), 81.9);
  assert.equal(getBidIncrement(0.5, 'USD'), 0.05);
  assert.equal(getMinBid({ saleType: 'auc', currentBid: 100, currency: 'CRC' }), 110);
  assert.equal(getMinBid({ saleType: 'buy', price: 100 }), 0);
});

test('what a seller may do with a listing', () => {
  const now = Date.now();
  const auction = (over) => ({ sale_type: 'auc', end_at: new Date(now + DAY), bids: 0, reserve_price: null, current_bid: 100, highest_bidder_id: null, ...over });
  const state = (row, extra) => listingState(row, { now, ...extra });
  const ended = { end_at: new Date(now - DAY), bids: 2, highest_bidder_id: '7' };

  const free = { editBlocked: null, removeBlocked: null, canRelist: false };
  assert.deepEqual(state({ sale_type: 'buy' }, { orders: [{ status: 'completed' }] }), free);
  assert.deepEqual(state(auction()), free);
  assert.equal(state(auction({ bids: 1, highest_bidder_id: '7' })).removeBlocked, 'HAS_BIDS');
  assert.equal(state(auction(ended)).removeBlocked, 'HAS_WINNER');
  assert.equal(state(auction({ ...ended, reserve_price: 500 })).removeBlocked, null);
  assert.equal(state(auction(ended), { orders: [{ status: 'cancelled', order_type: 'auction_won' }] }).removeBlocked, null);
  assert.equal(state(auction(ended), { orders: [{ status: 'completed', order_type: 'auction_won' }] }).editBlocked, 'SOLD');
  assert.equal(state({ sale_type: 'buy' }, { pendingOffer: true }).removeBlocked, 'OFFER_PENDING');

  // Relisting: ended with nothing sold and nobody still owed it.
  const relistable = (row, extra) => state(row, extra).canRelist;
  assert.equal(relistable(auction({ bids: 0 })), false, 'still running');
  assert.equal(relistable(auction({ end_at: new Date(now - DAY) })), true, 'no bids');
  assert.equal(relistable(auction({ ...ended, reserve_price: 500 })), true, 'reserve not met');
  assert.equal(relistable(auction(ended)), false, 'the winner has yet to pay');
  assert.equal(relistable(auction(ended), { orders: [{ status: 'cancelled', order_type: 'auction_won' }] }), true, 'the winner never paid');
  assert.equal(relistable(auction(ended), { orders: [{ status: 'pending_payment', order_type: 'auction_won' }] }), false, 'an order is open');
  assert.equal(relistable(auction({ end_at: new Date(now - DAY) }), { pendingOffer: true }), false);
  const again = { ...ended, relisted_at: new Date(now - DAY / 2) };
  const oldOrder = { status: 'cancelled', order_type: 'auction_won', purchased_at: new Date(now - 3 * DAY) };
  assert.equal(relistable(auction(again), { orders: [oldOrder] }), false, 'a winner of the new run, whatever happened to the old one');
  assert.equal(state(auction(again), { orders: [oldOrder] }).editBlocked, 'HAS_WINNER');
});

test('listing input is checked and cleaned', () => {
  const error = (over) => parseListingInput(listingForm(over)).error;
  assert.equal(error(), undefined);
  assert.equal(error({ title: 'short' }), 'INVALID_TITLE');
  assert.equal(error({ price: 0 }), 'INVALID_PRICE');
  assert.equal(error({ images: [] }), 'IMAGES_REQUIRED');
  assert.equal(error({ images: ['javascript:alert(1)', 'data:image/png;base64,AAAA'] }), 'IMAGES_REQUIRED');
  assert.equal(error({ images: ['https://a.test/1.jpg', 'https://a.test/2.jpg'] }), 'IMAGES_REQUIRED');
  assert.equal(error({ images: Array(6).fill('https://a.test/x.jpg') }), 'TOO_MANY_IMAGES');
  assert.equal(error({ paymentMethods: ['cash'] }), 'PAYMENT_METHOD_REQUIRED');
  assert.equal(parseListingInput(listingForm({ quantity: 2.9 })).value.quantity, 2);
  assert.equal(parseListingInput(listingForm({ condition: 'used', usedCondition: 'mint' })).value.usedCondition, null);
  assert.deepEqual(sanitizeAttributes({ brand: ' Canon ', nested: { a: 1 }, empty: '' }), { brand: 'Canon' });
});

test('the reserve price stays private', () => {
  const row = { reserve_price: '9000', current_bid: '9500', end_at: new Date(Date.now() + DAY), bids: 1 };
  const running = toPublicItem(row);
  assert.equal('reservePrice' in running, false);
  assert.equal(running.hasReserve, true);
  assert.equal(running.reserveMet, null, 'not even whether it is met, while bidding is open');
  assert.equal(toPublicItem({ ...row, end_at: new Date(Date.now() - DAY) }).reserveMet, true);
  assert.equal(toPublicItem(row, { includeReserve: true }).reservePrice, 9000);
});

test('browsing shows only what can still be bought', () => {
  assert.equal(isAvailable({ saleType: 'auc', endAt: Date.now() + HOUR }), true);
  assert.equal(isAvailable({ saleType: 'auc', endAt: Date.now() - HOUR }), false);
  assert.equal(isAvailable({ saleType: 'buy', quantity: 0 }), false);
  assert.equal(unavailableLabel({ saleType: 'buy', quantity: 0 }, 'es'), 'Agotado');
  assert.equal(unavailableLabel({ saleType: 'buy', quantity: 1 }, 'es'), '');
});

test('checkout offers only what every item accepts', () => {
  assert.deepEqual(commonPaymentMethods([{ paymentMethods: ['card', 'sinpe'] }, { paymentMethods: ['sinpe'] }]), ['sinpe']);
  assert.deepEqual(commonPaymentMethods([{ paymentMethods: ['card'] }, { paymentMethods: ['sinpe'] }]), []);
  assert.deepEqual(acceptedMethods({}), ['card', 'sinpe'], 'listings from before the setting accept both');
});

test('orders the admin has to chase', () => {
  const now = Date.now();
  const orders = [
    { id: 'late', status: 'awaiting_confirmation', confirmationDueAt: now - HOUR },
    { id: 'open', status: 'awaiting_confirmation', confirmationDueAt: now + HOUR },
    { id: 'lost', status: 'shipped', shippedAt: now - 20 * DAY },
    { id: 'fresh', status: 'shipped', shippedAt: now - DAY },
  ];
  assert.deepEqual(overdueReviews(orders, now).map((o) => o.id), ['late']);
  assert.deepEqual(openReviews(orders, now).map((o) => o.id), ['open']);
  assert.deepEqual(overdueDeliveries(orders, 3, now).map((o) => o.id), ['lost']);
  assert.equal(formatElapsed(26 * HOUR), '1 d 2 h');
});

test('small helpers', () => {
  assert.equal(reviewClosesAt({ fundsReleasedAt: 1000 }), 1000 + REVIEW_WINDOW_DAYS * DAY);
  assert.equal(toStripeAmount(1500, 'CRC'), 150000, 'colones are charged in céntimos');
  assert.equal(toStripeAmount(19.99, 'USD'), 1999);
  assert.equal(escapeHtml(`<a href="x">&'</a>`), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  assert.equal(summarize('one\n  two   three', 100), 'one two three');
  assert.equal(summarize('alpha beta gamma', 12), 'alpha beta…');
});
