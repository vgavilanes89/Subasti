import React from 'react';
import { SOCIAL_LINKS } from '../data/social';

const ICONS = {
    instagram: <><rect width="20" height="20" x="2" y="2" rx="5" ry="5" /><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" /><line x1="17.5" x2="17.51" y1="6.5" y2="6.5" /></>,
    facebook: <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />,
    tiktok: <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />,
};

// Footer row of social icons. Opens in a new tab and tells the other site
// nothing about the visitor (noreferrer).
const SocialIcons = ({ loc }) => (
    <ul className="flex justify-center gap-4" aria-label={loc === 'en' ? 'Follow us' : 'Síguenos'}>
        {SOCIAL_LINKS.filter((s) => s.url && ICONS[s.id]).map((s) => (
            <li key={s.id}>
                <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={s.label}
                    title={s.label}
                    className="tap-target inline-flex items-center justify-center text-gray-400 hover:text-white transition-colors"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[s.id]}</svg>
                </a>
            </li>
        ))}
    </ul>
);

export default SocialIcons;
