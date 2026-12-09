import React, { useState } from 'react';
import { sizedImage } from '../lib/imageUrl';

// A listing photo that downloads at about the size it is shown (1x and 2x
// screens), loads lazily, and falls back to the stored original if the resized
// copy can't be served, so a photo never goes missing because of this.
// `width` is how wide it appears in CSS pixels; pass `eager` for photos at the
// very top of the page.
const ListingImage = ({ src, width, eager = false, alt = '', ...rest }) => {
    const [failed, setFailed] = useState(false);
    const resized = !failed && sizedImage(src, width) !== src;
    return (
        <img
            src={resized ? sizedImage(src, width) : src}
            srcSet={resized ? `${sizedImage(src, width)} 1x, ${sizedImage(src, width * 2)} 2x` : undefined}
            alt={alt}
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            onError={failed ? undefined : () => setFailed(true)}
            {...rest}
        />
    );
};

export default ListingImage;
