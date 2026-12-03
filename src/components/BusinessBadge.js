import React from 'react';

// "Business" next to a seller's name, for sellers with a business account.
const BusinessBadge = ({ person, loc, className = '' }) => {
    if (!person?.business) return null;
    return (
        <span
            className={`inline-flex items-center gap-1 text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 rounded-full px-2 py-0.5 ${className}`}
            title={loc === 'en' ? 'Registered business' : 'Empresa registrada'}
        >
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
            {loc === 'en' ? 'Business' : 'Empresa'}
        </span>
    );
};

export default BusinessBadge;
