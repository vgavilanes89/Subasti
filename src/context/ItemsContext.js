import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import * as itemsService from '../api/items';
import * as favoritesApi from '../api/favorites';
import { useAuth } from './AuthContext';

const ItemsContext = createContext();

export const useItems = () => useContext(ItemsContext);

// Newer facts win, but a card (no description or photos) never wipes out the
// full listing that is already here.
const merge = (old, incoming) => (old ? { ...old, ...incoming } : incoming);

// The site no longer downloads every listing. This holds the ones the visitor's
// pages have asked for so far (a page of the home list, a cart, a favorite, the
// listing being viewed), and each page asks for what it needs.
export const ItemsProvider = ({ children }) => {
    const { user } = useAuth();
    const [byId, setById] = useState({});
    // The signed-in seller's own listings; null until they have been asked for.
    const [myListings, setMyListings] = useState(null);
    const [favorites, setFavorites] = useState([]);

    const byIdRef = useRef(byId);
    byIdRef.current = byId;
    const inFlight = useRef(new Map());
    const missing = useRef(new Set());

    const upsertItems = useCallback((list) => {
        if (!list.length) return;
        setById(prev => {
            const next = { ...prev };
            list.forEach(item => { next[item.id] = merge(prev[item.id], item); });
            return next;
        });
    }, []);

    // Fetch whichever of these ids are not here yet. Never throws: a failure just
    // leaves them unloaded, so the next ask tries again.
    const loadItems = useCallback(async (ids) => {
        const wanted = [...new Set(ids)].filter(id => id && !byIdRef.current[id] && !missing.current.has(id));
        const pending = wanted.filter(id => !inFlight.current.has(id));
        if (pending.length) {
            const request = itemsService.fetchItemsByIds(pending)
                .then(found => {
                    upsertItems(found);
                    const got = new Set(found.map(item => item.id));
                    pending.forEach(id => { if (!got.has(id)) missing.current.add(id); });
                })
                .catch(() => {})
                .finally(() => pending.forEach(id => inFlight.current.delete(id)));
            pending.forEach(id => inFlight.current.set(id, request));
        }
        await Promise.all(wanted.map(id => inFlight.current.get(id)).filter(Boolean));
    }, [upsertItems]);

    // The whole listing, fresh from the server. Null if there is no such listing.
    const loadItem = useCallback(async (id) => {
        const item = await itemsService.fetchItem(id);
        if (item) upsertItems([item]);
        return item;
    }, [upsertItems]);

    const loadMyListings = useCallback(async () => {
        const list = await itemsService.fetchMyListings();
        setMyListings(list);
        upsertItems(list);
    }, [upsertItems]);

    // A seller or admin is sent reserve prices that others aren't: when the
    // person changes, drop what was sent to the last one.
    useEffect(() => {
        setMyListings(null);
        missing.current.clear();
        setById(prev => {
            if (!Object.values(prev).some(item => 'reservePrice' in item)) return prev;
            const next = {};
            Object.values(prev).forEach(({ reservePrice, ...rest }) => { next[rest.id] = rest; });
            return next;
        });
    }, [user?.id]);

    // Favorites are per-account (see api/favorites/*): reload them whenever the
    // logged-in user changes, and clear on logout rather than leaking the
    // previous account's list.
    useEffect(() => {
        if (!user) {
            setFavorites([]);
            return;
        }
        favoritesApi.fetchFavorites().then(setFavorites).catch(() => setFavorites([]));
    }, [user]);

    // Keeps the seller's own list in step with a changed listing.
    const replaceItem = useCallback((updated) => {
        upsertItems([updated]);
        setMyListings(prev => (prev ? prev.map(i => (i.id === updated.id ? updated : i)) : prev));
    }, [upsertItems]);

    const dropItem = useCallback((id) => {
        setById(prev => {
            const { [id]: gone, ...rest } = prev;
            return gone ? rest : prev;
        });
        setMyListings(prev => (prev ? prev.filter(i => i.id !== id) : prev));
    }, []);

    const addItem = async (item) => {
        const newItem = await itemsService.createItem(item);
        upsertItems([newItem]);
        setMyListings(prev => (prev ? [newItem, ...prev] : prev));
    };

    const removeItem = async (id) => {
        await itemsService.deleteItem(id);
        dropItem(id);
    };

    // The seller's own edit and delete (see api/items/mine.js).
    const updateMyListing = async (id, fields) => {
        const updated = await itemsService.updateListing(id, fields);
        replaceItem(updated);
        return updated;
    };

    // Runs an auction that ended without a sale again, as the same listing.
    const relistMyListing = async (id, fields) => {
        const updated = await itemsService.relistListing(id, fields);
        replaceItem(updated);
        return updated;
    };

    const removeMyListing = async (id) => {
        await itemsService.removeListing(id);
        dropItem(id);
    };

    // Every call site already redirects to /login when there's no user
    // before calling this, so it's safe to assume one here.
    const toggleFav = useCallback(async (id) => {
        setFavorites(prev => prev.includes(id) ? prev.filter(f => f !== id) : [...prev, id]);
        try {
            await favoritesApi.toggleFavorite(id);
        } catch {
            // Revert the optimistic update if the request failed.
            setFavorites(prev => prev.includes(id) ? prev.filter(f => f !== id) : [...prev, id]);
        }
    }, []);

    const isFav = (id) => favorites.includes(id);

    const placeBidOnItem = async (id, amount, bidderId) => {
        const updated = await itemsService.placeBid(id, amount, bidderId);
        replaceItem(updated);
        return updated;
    };

    const items = useMemo(() => Object.values(byId), [byId]);

    return (
        <ItemsContext.Provider value={{
            items, itemsById: byId, myListings, upsertItems, loadItems, loadItem, loadMyListings,
            updateMyListing, relistMyListing, removeMyListing, addItem, removeItem, replaceItem, placeBid: placeBidOnItem,
            favorites, toggleFav, isFav,
        }}>
            {children}
        </ItemsContext.Provider>
    );
};

// Makes sure these listings are loaded. True while that is still going on, so a
// page can say "loading" instead of "nothing here".
export function useItemsByIds(ids) {
    const { loadItems } = useItems();
    const key = [...new Set(ids)].filter(Boolean).sort().join(',');
    const [loading, setLoading] = useState(Boolean(key));

    useEffect(() => {
        if (!key) { setLoading(false); return undefined; }
        let cancelled = false;
        setLoading(true);
        loadItems(key.split(',')).finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [key, loadItems]);

    return loading;
}
