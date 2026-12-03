// Business accounts: shared by the browser and the server, so both check the same way.

export const MAX_BUSINESS_NAME = 60;
export const MIN_BUSINESS_NAME = 3;
export const MAX_BUSINESS_DESCRIPTION = 1000;

// A company's cédula jurídica: 10 digits, starting with 3 (e.g. 3-101-122876).
export const cleanCedulaJuridica = (value) => {
    const digits = String(value ?? '').replace(/[\s-]/g, '');
    return /^3\d{9}$/.test(digits) ? digits : null;
};

export const formatCedulaJuridica = (digits) => (/^\d{10}$/.test(String(digits)) ? `${digits[0]}-${digits.slice(1, 4)}-${digits.slice(4)}` : String(digits || ''));

// The registry writes names in capitals ("ENLACES CASUALES SOCIEDAD ANONIMA").
const SMALL_WORDS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'para', 'por']);
const KEEP_UPPER = new Set(['S.A.', 'SA', 'S.R.L.', 'SRL', 'CR', 'USA']);
export const prettyBusinessName = (value) => String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((word, index) => {
        const upper = word.toUpperCase();
        if (KEEP_UPPER.has(upper)) return upper;
        const lower = word.toLowerCase();
        if (index > 0 && SMALL_WORDS.has(lower)) return lower;
        return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');

const controlChars = /[\u0000-\u001F\u007F]/g;
const oneLine = (value) => String(value ?? '').replace(controlChars, ' ').replace(/\s+/g, ' ').trim();

// A web address, written with or without https://. Only http and https links are kept.
export const cleanWebsite = (value) => {
    const text = oneLine(value);
    if (!text) return { value: null };
    if (text.length > 200) return { error: 'INVALID_WEBSITE' };
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
    try {
        const url = new URL(withScheme);
        if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.') || url.username || url.password) return { error: 'INVALID_WEBSITE' };
        return { value: url.toString() };
    } catch {
        return { error: 'INVALID_WEBSITE' };
    }
};

export const cleanBusinessPhone = (value) => {
    const text = oneLine(value);
    if (!text) return { value: null };
    return /^\+?[\d][\d\s-]{6,24}$/.test(text) ? { value: text } : { error: 'INVALID_BUSINESS_PHONE' };
};

// The part of a business profile the owner writes. Returns { value } or { error }.
export function cleanBusinessProfile(input) {
    const body = input && typeof input === 'object' ? input : {};
    const displayName = oneLine(body.displayName);
    if (displayName.length < MIN_BUSINESS_NAME || displayName.length > MAX_BUSINESS_NAME) return { error: 'INVALID_BUSINESS_NAME' };
    // A name that is an address or a link isn't a name.
    if (/https?:\/\/|www\.|@/i.test(displayName)) return { error: 'INVALID_BUSINESS_NAME' };

    const description = String(body.description ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').trim();
    if (description.length > MAX_BUSINESS_DESCRIPTION) return { error: 'INVALID_BUSINESS_DESCRIPTION' };

    const website = cleanWebsite(body.website);
    if (website.error) return { error: website.error };
    const phone = cleanBusinessPhone(body.phone);
    if (phone.error) return { error: phone.error };

    return { value: { displayName, description: description || null, website: website.value, phone: phone.value } };
}

// What to call someone: the business name when they sell as a business, else their profile name.
export const displayName = (person) => person?.business?.name || person?.profileName || '';

// The same name compared loosely, so "Casa  Verde" and "casaverde" can't both exist.
export const nameKey = (value) => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
