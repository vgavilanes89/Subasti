import React from 'react';

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

// "ID verified" badge. Shown only when someone at Subasti confirmed the identity.
export const IdVerifiedBadge = ({ person, loc, className = '' }) => {
    if (!person?.idVerified) return null;
    return (
        <span
            className={`inline-flex items-center gap-1 text-xs font-semibold text-green-700 bg-green-50 border border-green-200 rounded-full px-2 py-0.5 ${className}`}
            title={loc === 'en' ? 'Subasti confirmed this seller\'s identity' : 'Subasti confirmó la identidad de este vendedor'}
        >
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z" /><path d="m9 12 2 2 4-4" /></svg>
            {loc === 'en' ? 'ID verified' : 'ID verificada'}
        </span>
    );
};

// "Member since Sep 2026 · 12 sales". Parts without data are left out.
export const SellerFacts = ({ person, loc, className = '' }) => {
    if (!person) return null;
    const since = person.memberSince || person.createdAt;
    const date = since ? new Date(since) : null;
    const months = loc === 'en' ? MONTHS_EN : MONTHS_ES;
    const sales = Number.isFinite(person.salesCount) ? person.salesCount : null;
    const parts = [];
    if (date && !Number.isNaN(date.getTime())) {
        parts.push(`${loc === 'en' ? 'Member since' : 'Miembro desde'} ${months[date.getMonth()]} ${date.getFullYear()}`);
    }
    if (sales !== null) {
        if (sales === 0) parts.push(loc === 'en' ? 'No sales yet' : 'Aún sin ventas');
        else if (loc === 'en') parts.push(`${sales} ${sales === 1 ? 'sale' : 'sales'}`);
        else parts.push(`${sales} ${sales === 1 ? 'venta' : 'ventas'}`);
    }
    if (parts.length === 0) return null;
    return <p className={`text-sm text-gray-500 ${className}`}>{parts.join(' · ')}</p>;
};
