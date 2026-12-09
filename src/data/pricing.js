// Prices listed in dollars are charged in colones at the exchange rate (the
// average of the last 3 days). Whole colones, converted per unit so that the
// total on the screen is exactly what the server charges.
export const toColones = (usdAmount, rate) => Math.round(Number(usdAmount) * Number(rate));

// Shipping for a whole checkout, per currency. Each cart line pays its own
// shipping once (not per unit) and the server adds the lines up, so this must
// add them too, or the screen would show less than is charged. `lines` are
// { currency, shippingCost } as returned by priceLine (or the same on the cart).
export function shippingTotals(lines) {
    const sums = {};
    lines.forEach(({ currency, shippingCost }) => {
        if (shippingCost > 0) sums[currency] = (sums[currency] || 0) + shippingCost;
    });
    return sums;
}

// A cart line as it will be charged. `item` is the listing, `qty` how many,
// `rate` the colones per dollar (null when unknown), `payUsd` true when the
// buyer chose to pay this checkout in dollars (card only). Returns
// { error } or { line: { currency, amount, shippingCost, listed } } where
// `listed` is what the seller listed, set only when the line was converted.
export function priceLine({ item, qty, fulfillment, rate, payUsd }) {
    const listedCurrency = item.currency || 'CRC';
    const unit = item.buyNowPrice || item.price;
    const shipping = fulfillment === 'ship' ? (item.shippingCost || 0) : 0;

    if (payUsd) {
        if (listedCurrency !== 'USD') return { error: 'USD_ONLY' };
        return { line: { currency: 'USD', amount: unit * qty, shippingCost: shipping, listed: null } };
    }
    if (listedCurrency !== 'USD') {
        return { line: { currency: listedCurrency, amount: unit * qty, shippingCost: shipping, listed: null } };
    }
    if (!rate) return { error: 'RATE_UNAVAILABLE' };
    return {
        line: {
            currency: 'CRC',
            amount: toColones(unit, rate) * qty,
            shippingCost: toColones(shipping, rate),
            listed: { amount: unit * qty, shippingCost: shipping, currency: 'USD', rate },
        },
    };
}
