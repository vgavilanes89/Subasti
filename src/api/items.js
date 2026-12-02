export { getBidIncrement, getMinBid } from '../lib/bidding';

async function parseErrorMessage(res, fallback) {
    try {
        const body = await res.json();
        return body?.error || fallback;
    } catch {
        return fallback;
    }
}

// One page of what can be bought now: { items, total, hasMore }. Cards only.
// params: q, cat, sub, seller, sort, page.
export const fetchCatalog = async (params, signal) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '' && value !== '*' && value !== 0) query.set(key, String(value));
    });
    const res = await fetch(`/api/items/list?${query}`, { signal });
    if (!res.ok) throw new Error('Could not load items');
    return res.json();
};

// Specific listings (a cart, favorites), in groups the server accepts.
export const fetchItemsByIds = async (ids) => {
    const found = [];
    for (let i = 0; i < ids.length; i += 50) {
        const res = await fetch(`/api/items/list?ids=${ids.slice(i, i + 50).map(encodeURIComponent).join(',')}`);
        if (!res.ok) throw new Error('Could not load items');
        found.push(...(await res.json()).items);
    }
    return found;
};

// Everything the signed-in seller has listed, in full.
export const fetchMyListings = async () => {
    const res = await fetch('/api/items/list?mine=1');
    if (!res.ok) throw new Error('Could not load your listings');
    return (await res.json()).items;
};

// The admin's list: { items, hasMore, stats }.
export const fetchAdminItems = async ({ q = '', page = 0 } = {}) => {
    const query = new URLSearchParams({ page: String(page) });
    if (q) query.set('q', q);
    const res = await fetch(`/api/admin/items?${query}`);
    if (!res.ok) throw new Error('Could not load items');
    return res.json();
};

// The whole listing; null when it doesn't exist (or isn't shown to this person).
export const fetchItem = async (id) => {
    const res = await fetch(`/api/items/get?id=${encodeURIComponent(id)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('Could not load item');
    return res.json();
};

export const createItem = async (item) => {
    const res = await fetch('/api/items/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item),
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not create item'));
    return res.json();
};

export const deleteItem = async (id) => {
    const res = await fetch('/api/items/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not delete item'));
    return id;
};

// bidderId is accepted for backward compatibility with existing call sites,
// but the server derives the real bidder from the session — never trusted
// from the client.
export const placeBid = async (id, amount) => {
    const res = await fetch('/api/items/bid', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: id, amount }),
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not place bid'));
    return res.json();
};

// A seller's own listings: what may be changed, editing and taking down.
export const fetchMyListingStates = async () => {
    const res = await fetch('/api/items/mine');
    if (!res.ok) throw new Error('Could not load your listings');
    return (await res.json()).listings;
};

const manageListing = async (body) => {
    const res = await fetch('/api/items/mine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Could not update your listing'));
    return res.json();
};

export const updateListing = (id, fields) => manageListing({ ...fields, action: 'update', id });
export const removeListing = (id) => manageListing({ action: 'remove', id });
