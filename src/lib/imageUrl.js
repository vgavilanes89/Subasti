// Listing photos are stored at up to 1600px, but most places show them small
// (a card is ~210px wide). On Vercel, /_vercel/image resizes and re-encodes a
// stored photo to WebP on the fly, so a card downloads ~10-30 KB instead of the
// whole photo. The widths must match `images.sizes` in vercel.json.
export const IMAGE_WIDTHS = [128, 256, 384, 640, 1080];

const STORED_PHOTO = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/items\//;

// Resizing exists only on the deployed site, not in `npm start`.
const canResize = () => typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1';

// The smallest allowed width that is at least `width` CSS pixels (times the
// screen's density when asked), or the original when it can't be resized.
export function sizedImage(url, width) {
    if (!url || !STORED_PHOTO.test(url) || !canResize()) return url;
    const w = IMAGE_WIDTHS.find(size => size >= width) || IMAGE_WIDTHS[IMAGE_WIDTHS.length - 1];
    return `/_vercel/image?url=${encodeURIComponent(url)}&w=${w}&q=75`;
}
