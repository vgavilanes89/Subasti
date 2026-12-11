import { useEffect, useState } from 'react';

// Subasti's own public details (the WhatsApp number), asked of the server once
// so an admin can change them without a new build.
let pending;

export function getSiteConfig() {
    if (!pending) {
        pending = fetch('/api/site-config')
            .then((res) => (res.ok ? res.json() : null))
            .catch(() => null)
            .then((body) => ({
                whatsappNumber: body && /^\d{8,15}$/.test(body.whatsappNumber || '') ? body.whatsappNumber : null,
            }));
    }
    return pending;
}

// null until the server has answered.
export function useSiteConfig() {
    const [config, setConfig] = useState(null);
    useEffect(() => {
        let cancelled = false;
        getSiteConfig().then((c) => { if (!cancelled) setConfig(c); });
        return () => { cancelled = true; };
    }, []);
    return config;
}
