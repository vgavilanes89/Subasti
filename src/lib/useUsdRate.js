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

// "₡442.00" style text for the rate itself.
export const formatRate = (rate, loc) =>
    `₡${Number(rate).toLocaleString(loc === 'en' ? 'en-US' : 'es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
