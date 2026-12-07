import React, { useState } from 'react';
import { formatRate } from '../lib/useUsdRate';

// The short "why am I being charged in colones?" explanation shown wherever a
// dollar price is converted. `rate` is optional; `canPayUsd` mentions the
// card-only dollars option where the buyer actually has it.
const TEXT = {
    en: {
        summary: 'Why is this in colones?',
        why: 'Subasti collects payments in colones, by SINPE Móvil or card. A price the seller listed in dollars is converted to colones at the average of the last 3 days of the official reference rate (the midpoint of buy and sell), so the amount does not jump with one day\'s rate.',
        rate: (value) => `Today's average: ${value} per US$1.`,
        locked: 'The rate is locked in for your order when you place it or start paying.',
        usd: 'If you prefer, you can pay dollar-priced items in dollars instead, by card only, as a separate order.',
    },
    es: {
        summary: '¿Por qué está en colones?',
        why: 'Subasti cobra en colones, por SINPE Móvil o tarjeta. Un precio que el vendedor publicó en dólares se convierte a colones con el promedio de los últimos 3 días del tipo de cambio de referencia oficial (el punto medio entre compra y venta), para que el monto no cambie bruscamente con el tipo de cambio de un solo día.',
        rate: (value) => `Promedio de hoy: ${value} por US$1.`,
        locked: 'El tipo de cambio queda fijo para tu pedido cuando lo haces o empiezas a pagar.',
        usd: 'Si prefieres, puedes pagar los artículos con precio en dólares en dólares, solo con tarjeta, como un pedido aparte.',
    },
};

const STORAGE_KEY = 'subasti:conversion-box-minimized';
const readMinimized = () => {
    try { return window.localStorage.getItem(STORAGE_KEY) === '1'; } catch (e) { return false; }
};

const ConversionWhy = ({ loc, rate, canPayUsd = true, banner = false, className = '' }) => {
    const L = TEXT[loc === 'en' ? 'en' : 'es'];
    // The banner starts open and can be minimized with the caret; the choice is remembered.
    const [minimized, setMinimized] = useState(readMinimized);
    const toggle = () => {
        const next = !minimized;
        setMinimized(next);
        try { window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0'); } catch (e) { /* ignore */ }
    };
    // Banner: for the top of a page, next to the title.
    if (banner) {
        const label = minimized
            ? (loc === 'en' ? 'Show the explanation' : 'Mostrar la explicación')
            : (loc === 'en' ? 'Minimize the explanation' : 'Minimizar la explicación');
        return (
            <div className={`relative bg-blue-50 border border-blue-200 rounded-lg p-4 pr-12 text-sm text-gray-700 ${className}`}>
                <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={!minimized}
                    aria-label={label}
                    title={label}
                    className="absolute top-2 right-2 w-8 h-8 flex items-center justify-center rounded-full text-blue-900 hover:bg-blue-100"
                >
                    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: minimized ? 'rotate(180deg)' : 'none' }}>
                        <path d="M5 12l5-5 5 5" />
                    </svg>
                </button>
                <p className={`font-semibold text-blue-900 ${minimized ? '' : 'mb-1'}`}>{L.summary}</p>
                {!minimized && (
                    <p>
                        {L.why}
                        {rate ? ` ${L.rate(formatRate(rate, loc))}` : ''}
                        {` ${L.locked}`}
                        {canPayUsd ? ` ${L.usd}` : ''}
                    </p>
                )}
            </div>
        );
    }
    return (
        <details className={`text-xs text-gray-600 ${className}`}>
            <summary className="cursor-pointer font-semibold text-purple-700">{L.summary}</summary>
            <p className="mt-1">
                {L.why}
                {rate ? ` ${L.rate(formatRate(rate, loc))}` : ''}
                {` ${L.locked}`}
                {canPayUsd ? ` ${L.usd}` : ''}
            </p>
        </details>
    );
};

export default ConversionWhy;
