import React from 'react';
import { useShare } from '../context/ShareContext';

// `labelled`: a button with the word on it (item page). Otherwise the round icon
// that sits on a card's photo; `className` places it.
const ShareButton = ({ item, loc, labelled = false, className = '' }) => {
    const openShare = useShare();
    const label = loc === 'en' ? 'Share' : 'Compartir';
    const size = labelled ? 18 : 20;

    return (
        <button
            type="button"
            // Cards open the item when clicked; sharing shouldn't.
            onClick={(e) => { e.stopPropagation(); openShare(item); }}
            className={labelled
                ? `share-button ${className}`
                : `bg-white/70 backdrop-blur-sm p-1.5 rounded-full text-gray-600 hover:text-purple-600 hover:bg-white transition-all ${className}`}
            title={label}
            aria-label={`${label}: ${item.title}`}
        >
            <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" />
                <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
            </svg>
            {labelled && <span>{label}</span>}
        </button>
    );
};

export default ShareButton;
