// The ways to send a listing to someone. Each is an ordinary link that opens the
// other app with the message filled in; nothing is sent until the person sends it.
const enc = encodeURIComponent;

export const itemUrl = (origin, id) => `${origin}/item/${enc(id)}`;

export const shareMessage = (title, loc) => (loc === 'en'
    ? `Check out "${title}" on Subasti:`
    : `Mira "${title}" en Subasti:`);

// `web` targets open in a new tab; the others hand over to an app on the device.
export const shareTargets = ({ url, title, loc }) => {
    const message = shareMessage(title, loc);
    const full = `${message} ${url}`;
    return [
        { id: 'whatsapp', label: 'WhatsApp', web: true, href: `https://wa.me/?text=${enc(full)}` },
        // "?&body=" is the one form both iPhone and Android read.
        { id: 'sms', label: loc === 'en' ? 'Text message' : 'Mensaje de texto', web: false, href: `sms:?&body=${enc(full)}` },
        { id: 'email', label: loc === 'en' ? 'Email' : 'Correo', web: false, href: `mailto:?subject=${enc(`${title} | Subasti`)}&body=${enc(`${message}\n\n${url}`)}` },
        { id: 'facebook', label: 'Facebook', web: true, href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
        { id: 'telegram', label: 'Telegram', web: true, href: `https://t.me/share/url?url=${enc(url)}&text=${enc(message)}` },
        { id: 'x', label: 'X (Twitter)', web: true, href: `https://twitter.com/intent/tweet?text=${enc(message)}&url=${enc(url)}` },
    ];
};

// Instagram has no link that fills in a post or message: copy, then open it.
export const INSTAGRAM_URL = 'https://www.instagram.com/direct/inbox/';
