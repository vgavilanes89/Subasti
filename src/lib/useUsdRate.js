import { useEffect, useState } from 'react';

// The colones-per-dollar rate dollar listings are charged at (the average of the
// last 3 days). undefined while loading, then { rate, asOf, days } with rate null
// when the server has none it can trust. The server is what charges; this is
// what the screens show, so it is read fresh each time a page that needs it opens.
export function useUsdRate() {
    const [info, setInfo] = useState(undefined);
    useEffect(() => {
        let cancelled = false;
        fetch('/api/payments/exchange-rate')
            .then((res) => (res.ok ? res.json() : { rate: null }))
            .catch(() => ({ rate: null }))
            .then((body) => { if (!cancelled) setInfo(body && body.rate ? body : { rate: null }); });
        return () => { cancelled = true; };
    }, []);
    return info;
}

// For an order that was converted from dollars: "Listed at US$350.00 · converted at
// ₡441.69 per US$1". Null for orders that were never converted.
export function convertedOrderNote(order, loc) {
    if (!order || order.listedCurrency !== 'USD' || !order.exchangeRate) return null;
    const listed = Number(order.listedAmount || 0) + Number(order.listedShipping || 0);
    const usd = new Intl.NumberFormat(loc === 'en' ? 'en-US' : 'es-CR', { style: 'currency', currency: 'USD' }).format(listed);
    const rate = formatRate(order.exchangeRate, loc);
    return loc === 'en'
        ? `Listed at ${usd} · converted at ${rate} per US$1`
        : `Publicado en ${usd} · convertido a ${rate} por US$1`;
}

// "₡442.00" style text for the rate itself.
export const formatRate = (rate, loc) =>
    `₡${Number(rate).toLocaleString(loc === 'en' ? 'en-US' : 'es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
