import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchCatalog } from '../api/items';
import { useItems } from '../context/ItemsContext';

// A page of listings at a time, searched, filtered and sorted by the server.
// filters: { q, cat, subCat, sort, seller }
//
// Coming back to a list (Back from a listing) shows where the visitor was,
// including the pages they had loaded, if it was a moment ago.
const KEEP_MS = 2 * 60 * 1000;
const remembered = new Map();
const remember = (key, state) => {
    remembered.set(key, { state, at: Date.now() });
    if (remembered.size > 20) remembered.delete(remembered.keys().next().value);
};

const START = { ids: [], total: 0, hasMore: false, page: 0, loading: true, loadingMore: false, error: false };

export function useCatalog({ q = '', cat = '*', subCat = '*', sort = 'newest', seller = '', vehicle }) {
    const { upsertItems, itemsById } = useItems();
    const query = (q ?? '').trim();
    // Parts narrowed to a vehicle: the server reads these as fmake, fmodel and so on.
    const fit = vehicle?.make ? {
        fmake: vehicle.make, fmodel: vehicle.model, fyear: vehicle.year, ftrim: vehicle.trim, fengine: vehicle.engine, fdrive: vehicle.drivetrain,
    } : {};
    const key = JSON.stringify([query, cat, subCat, sort, seller, fit]);
    const keyRef = useRef(key);
    keyRef.current = key;

    const [state, setState] = useState(() => {
        const kept = remembered.get(key);
        return kept && Date.now() - kept.at < KEEP_MS ? kept.state : START;
    });
    const stateRef = useRef(state);
    stateRef.current = state;

    useEffect(() => {
        const kept = remembered.get(key);
        if (kept && Date.now() - kept.at < KEEP_MS) {
            setState(kept.state);
            return undefined;
        }
        const controller = new AbortController();
        // While someone is typing, wait for a pause before asking.
        const timer = setTimeout(async () => {
            setState(prev => ({ ...prev, loading: true, error: false }));
            try {
                const page = await fetchCatalog({ q: query, cat, sub: subCat, sort, seller, ...fit }, controller.signal);
                upsertItems(page.items);
                const next = { ...START, ids: page.items.map(i => i.id), total: page.total, hasMore: page.hasMore, loading: false };
                remember(key, next);
                setState(next);
            } catch (err) {
                if (err.name !== 'AbortError') setState(prev => ({ ...prev, loading: false, error: true }));
            }
        }, query ? 300 : 0);
        return () => { clearTimeout(timer); controller.abort(); };
        // key covers every filter; upsertItems never changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    const loadMore = useCallback(async () => {
        const current = stateRef.current;
        if (current.loading || current.loadingMore || !current.hasMore) return;
        const startedWith = keyRef.current;
        setState(prev => ({ ...prev, loadingMore: true }));
        try {
            const page = await fetchCatalog({ q: query, cat, sub: subCat, sort, seller, ...fit, page: current.page + 1 });
            if (keyRef.current !== startedWith) return;
            upsertItems(page.items);
            setState(prev => {
                const have = new Set(prev.ids);
                const next = {
                    ...prev,
                    ids: [...prev.ids, ...page.items.map(i => i.id).filter(id => !have.has(id))],
                    total: page.total || prev.total,
                    hasMore: page.hasMore,
                    page: current.page + 1,
                    loadingMore: false,
                };
                remember(startedWith, next);
                return next;
            });
        } catch {
            if (keyRef.current === startedWith) setState(prev => ({ ...prev, loadingMore: false, error: true }));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, upsertItems]);

    // Read through what is cached, so a bid placed on a listing's own page shows
    // on its card here too.
    const results = state.ids.map(id => itemsById[id]).filter(Boolean);

    return { results, total: state.total, hasMore: state.hasMore, loading: state.loading, loadingMore: state.loadingMore, error: state.error, loadMore };
}
