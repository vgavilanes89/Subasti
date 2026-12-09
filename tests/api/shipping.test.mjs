// Every cart line pays its own shipping and the server adds them up. The
// checkout page shows the same sum (src/data/pricing.js), not just the dearest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, makeListing } from '../support/app.mjs';
import { calls as stripe } from '../support/stripe.mjs';
import { shippingTotals, priceLine } from '../../src/data/pricing.js';

test('shipping adds up across the cart, per currency, and a free cart is empty', () => {
  assert.deepEqual(shippingTotals([
    { currency: 'CRC', shippingCost: 2000 },
    { currency: 'CRC', shippingCost: 3500 },
    { currency: 'USD', shippingCost: 4 },
    { currency: 'CRC', shippingCost: 0 },
  ]), { CRC: 5500, USD: 4 });
  assert.deepEqual(shippingTotals([{ currency: 'CRC', shippingCost: 0 }]), {}, 'no zero entry, so the page says Free');
  const item = { price: 10000, shippingCost: 2000 };
  assert.equal(priceLine({ item, qty: 3, fulfillment: 'ship', rate: null, payUsd: false }).line.shippingCost, 2000, 'once per line, not per unit');
});

test('the card charge is the items plus the shipping of every line', async () => {
  const seller = await makeUser();
  const buyer = await makeUser();
  const a = await makeListing(seller, { price: 10000, shippingCost: 2000 });
  const b = await makeListing(seller, { price: 15000, shippingCost: 3500 });
  const res = await call('payments/create-intent', {
    as: buyer,
    body: {
      items: [{ id: a.id, qty: 1 }, { id: b.id, qty: 1 }],
      fulfillment: 'ship',
      shippingAddress: { fullName: 'Buyer', address: 'Calle 1', city: 'Escazú', province: 'San José', postalCode: '10201' },
    },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const intent = stripe.findLast((c) => c.type === 'paymentIntent').params;
  assert.equal(intent.amount, (10000 + 15000 + 2000 + 3500) * 100, 'both shipping costs are charged');
});
