import React, { useState } from 'react';
import { listingErrorText } from '../data/listingMessages';

const DAYS = ['1', '3', '7', '15', '21'];

// Asks how a seller wants to run an unsold auction again: for how long, and at
// what starting price, reserve and Buy Now price. They start out as they were.
const RelistDialog = ({ item, loc, onClose, onRelist }) => {
    const en = loc === 'en';
    const text = (v) => (v === null || v === undefined ? '' : String(v));
    const [days, setDays] = useState('7');
    const [price, setPrice] = useState(text(item.price));
    const [reserve, setReserve] = useState(text(item.reservePrice));
    const [buyNow, setBuyNow] = useState(text(item.buyNowPrice));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const step = item.currency === 'USD' ? '0.01' : '1';
    const L = en ? {
        title: 'Relist this auction',
        intro: 'It runs again as the same listing, with its photos and description.',
        bids: 'The earlier bids are cleared and bidding starts over.',
        duration: 'Run for',
        price: 'Starting price',
        reserve: 'Reserve price (optional)',
        buyNow: 'Buy Now price (optional)',
        cancel: 'Cancel',
        relist: 'Relist',
        day: 'day', days: 'days',
        failed: 'Could not relist the auction. Please try again.',
    } : {
        title: 'Volver a publicar esta subasta',
        intro: 'Se publica de nuevo como la misma publicación, con sus fotos y descripción.',
        bids: 'Se borran las ofertas anteriores y las pujas empiezan de nuevo.',
        duration: 'Duración',
        price: 'Precio inicial',
        reserve: 'Precio de reserva (opcional)',
        buyNow: 'Precio de compra inmediata (opcional)',
        cancel: 'Cancelar',
        relist: 'Volver a publicar',
        day: 'día', days: 'días',
        failed: 'No se pudo volver a publicar la subasta. Intenta de nuevo.',
    };

    const submit = async (e) => {
        e.preventDefault();
        setSaving(true);
        setError('');
        try {
            await onRelist({ auctionDuration: days, price, reservePrice: reserve, buyNowPrice: buyNow });
        } catch (err) {
            setError(listingErrorText(err.message, loc) || L.failed);
            setSaving(false);
        }
    };

    const field = (label, value, setValue, required) => (
        <label className="block text-sm font-medium text-gray-700">
            {label}
            <input
                type="number" min="0" step={step} required={required} value={value}
                onChange={(e) => setValue(e.target.value)}
                className="mt-1 w-full p-2 border border-gray-300 rounded-lg"
            />
        </label>
    );

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={onClose}>
            <form
                onSubmit={submit}
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-label={L.title}
                className="bg-white rounded-lg shadow-xl w-full max-w-md p-6 space-y-4"
            >
                <div>
                    <h3 className="text-lg font-bold">{L.title}</h3>
                    <p className="text-sm text-gray-600 mt-1">{item.title}</p>
                    <p className="text-sm text-gray-500 mt-2">{L.intro}{item.bids > 0 ? ` ${L.bids}` : ''}</p>
                </div>
                <label className="block text-sm font-medium text-gray-700">
                    {L.duration}
                    <select value={days} onChange={(e) => setDays(e.target.value)} className="mt-1 w-full p-2 border border-gray-300 rounded-lg">
                        {DAYS.map((d) => <option key={d} value={d}>{d} {d === '1' ? L.day : L.days}</option>)}
                    </select>
                </label>
                {field(`${L.price} (${item.currency || 'CRC'})`, price, setPrice, true)}
                {field(L.reserve, reserve, setReserve, false)}
                {field(L.buyNow, buyNow, setBuyNow, false)}
                {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
                <div className="flex justify-end gap-3 pt-2">
                    <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 font-semibold">{L.cancel}</button>
                    <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-purple-600 text-white font-semibold disabled:opacity-60">
                        {saving ? '…' : L.relist}
                    </button>
                </div>
            </form>
        </div>
    );
};

export default RelistDialog;
