import { useEffect, useState } from 'react';

// Which processor takes card payments ('stripe' or 'onvo'). Asked of the server
// once, so the site can switch without a new build.
let pending;

export function getCardConfig() {
    if (!pending) {
        pending = fetch('/api/payments/config')
            .then((res) => (res.ok ? res.json() : null))
            .catch(() => null)
            .then((body) => ({
                cardProvider: body && body.cardProvider === 'onvo' ? 'onvo' : 'stripe',
                onvoPublishableKey: (body && body.onvoPublishableKey) || null,
                // Seller commission in percent; null when unknown.
                commissionRate: body && Number.isFinite(body.commissionRate) ? body.commissionRate : null,
            }));
    }
    return pending;
}

// null until the server has answered.
export function useCardConfig() {
    const [config, setConfig] = useState(null);
    useEffect(() => {
        let cancelled = false;
        getCardConfig().then((c) => { if (!cancelled) setConfig(c); });
        return () => { cancelled = true; };
    }, []);
    return config;
}
