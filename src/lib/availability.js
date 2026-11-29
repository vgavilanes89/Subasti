// Whether a listing can still be bid on or bought. Browsing pages (home, seller
// profiles) only show these; places that keep a person's own picks (favorites,
// recently viewed) show the rest with a label.
export const isAvailable = (item, now = Date.now()) =>
    item.saleType === 'auc' ? !(item.endAt < now) : !(item.quantity <= 0);

export const unavailableLabel = (item, loc) => {
    if (isAvailable(item)) return '';
    if (item.saleType === 'auc') return loc === 'en' ? 'Auction ended' : 'Subasta finalizada';
    return loc === 'en' ? 'Sold out' : 'Agotado';
};
