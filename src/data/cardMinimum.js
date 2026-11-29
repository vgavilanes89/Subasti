// The card processor refuses charges worth less than about US$0.50, so smaller
// totals can only be paid by SINPE Móvil. The colón figure leaves room for the
// exchange rate to move.
export const CARD_MINIMUM = { CRC: 250, USD: 0.5 };

export const isBelowCardMinimum = (total, currency) => total < (CARD_MINIMUM[currency || 'CRC'] ?? 0);

// True when a checkout's whole total is too small for a card. `lines` are
// {total, currency}; a checkout in two currencies can't be paid by card anyway.
export const checkoutBelowCardMinimum = (lines) => {
    const currencies = new Set(lines.map((line) => line.currency || 'CRC'));
    if (currencies.size !== 1) return false;
    return isBelowCardMinimum(lines.reduce((sum, line) => sum + line.total, 0), [...currencies][0]);
};

export const cardMinimumText = (currency, loc) => {
    const amount = currency === 'USD' ? '$0.50' : '₡250';
    return loc === 'en'
        ? `Card payments need at least ${amount}. Smaller totals can only be paid by SINPE Móvil.`
        : `El pago con tarjeta requiere al menos ${amount}. Los montos menores solo se pueden pagar por SINPE Móvil.`;
};
