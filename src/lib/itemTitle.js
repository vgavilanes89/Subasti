// An item's title with its brand in front, when it has one: "Samsung Galaxy S24"
// rather than "Galaxy S24". Used on the cards and the item page.
import { getAttributeFields, optionLabel } from '../data/categoryAttributes.js';

const plain = (text) => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Not a brand: what sellers pick or type when there isn't one.
const NO_BRAND = new Set(['other', 'otro', 'otra', 'n/a', 'na', 'none', 'ninguna']);

// The brand as a person reads it ("Apple"), or '' when there is none. A card
// carries just `brand`; the full item carries it among its `attributes`.
export function brandOf(item, loc) {
    const raw = item?.brand ?? item?.attributes?.brand;
    if (raw === undefined || raw === null || !String(raw).trim()) return '';
    const field = getAttributeFields(item.category, item.subCategory).find((f) => f.key === 'brand');
    const label = field && field.type === 'select' ? optionLabel(field, raw, loc) : String(raw);
    const brand = label.trim();
    return NO_BRAND.has(plain(raw).trim()) || NO_BRAND.has(plain(brand)) ? '' : brand;
}

// Left alone when the title already says the brand, so it is never doubled.
export function titleWithBrand(item, loc) {
    const title = item?.title || '';
    const brand = brandOf(item, loc);
    if (!brand) return title;
    const already = new RegExp(`(^|[^a-z0-9])${escapeRegExp(plain(brand))}([^a-z0-9]|$)`).test(plain(title));
    return already ? title : `${brand} ${title}`;
}
