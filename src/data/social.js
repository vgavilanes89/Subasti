// Subasti's accounts, shown as icons in the footer. These are PLACEHOLDERS (the
// platforms' home pages) until the real accounts exist: put each account's
// address in `url`, and delete a line to stop showing it.
export const SOCIAL_LINKS = [
    { id: 'instagram', label: 'Instagram', url: 'https://www.instagram.com/' },
    { id: 'facebook', label: 'Facebook', url: 'https://www.facebook.com/' },
    { id: 'tiktok', label: 'TikTok', url: 'https://www.tiktok.com/' },
];

// wa.me opens a chat with the number; the text is only a starting message the
// person can change before sending.
export const whatsappUrl = (number, loc) => {
    const text = loc === 'en'
        ? 'Hi Subasti, I have a question.'
        : 'Hola Subasti, tengo una consulta.';
    return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
};
