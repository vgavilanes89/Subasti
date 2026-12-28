// Why a seller can't edit or delete a listing, and what can go wrong trying.
export const MIN_LISTING_IMAGES = 3;

const MESSAGES = {
    HAS_BIDS: {
        en: 'This auction has bids, so it can no longer be changed.',
        es: 'Esta subasta ya tiene ofertas, por lo que no se puede cambiar.',
    },
    HAS_WINNER: {
        en: 'This auction has a winner who still has to pay, so it can\'t be changed or deleted.',
        es: 'Esta subasta tiene un ganador que aún debe pagar, así que no se puede cambiar ni eliminar.',
    },
    OFFER_PENDING: {
        en: 'A second-chance offer is waiting for an answer. Withdraw it first.',
        es: 'Hay una oferta de segunda oportunidad esperando respuesta. Retírala primero.',
    },
    SOLD: {
        en: 'This item has been sold, so it can\'t be edited.',
        es: 'Este artículo ya se vendió, así que no se puede editar.',
    },
    NOT_FOUND: {
        en: 'We couldn\'t find that listing among yours.',
        es: 'No encontramos esa publicación entre las tuyas.',
    },
    LISTING_CHANGED: {
        en: 'Something changed on this listing just now (for example, a new bid). Reload and try again.',
        es: 'Algo cambió en esta publicación hace un momento (por ejemplo, una nueva oferta). Recarga e intenta de nuevo.',
    },
    INVALID_VIDEO: {
        en: 'That video could not be saved. Remove it and add it again.',
        es: 'No se pudo guardar ese video. Quítalo y agrégalo de nuevo.',
    },
    BUY_NOW_TOO_LOW: {
        en: 'The Buy Now price must be at least 15% higher than the starting price.',
        es: 'El precio de Compra Inmediata debe ser al menos 15% más alto que el precio inicial.',
    },
    INVALID_PRICE: {
        en: 'Enter a price greater than zero.',
        es: 'Ingresa un precio mayor que cero.',
    },
    NOT_RELISTABLE: {
        en: 'This auction can\'t be relisted: it is still running, sold, or has a winner who still has to pay.',
        es: 'Esta subasta no se puede volver a publicar: sigue activa, se vendió o tiene un ganador que aún debe pagar.',
    },
    DURATION_REQUIRED: {
        en: 'Choose how long the auction should run again.',
        es: 'Elige cuánto tiempo debe volver a durar la subasta.',
    },
    PAYMENT_METHOD_REQUIRED: {
        en: 'Select at least one accepted payment method.',
        es: 'Selecciona al menos un método de pago aceptado.',
    },
    FITMENT_REQUIRED: {
        en: 'Say which vehicles this part fits, or tick "Universal".',
        es: 'Indica a qué vehículos les queda este repuesto, o marca "Universal".',
    },
    INVALID_FITMENT: {
        en: 'Check the vehicles this part fits: each needs a make, and the years must make sense.',
        es: 'Revisa los vehículos a los que les queda: cada uno necesita una marca y los años deben tener sentido.',
    },
    TOO_MANY_FITMENTS: {
        en: 'That is too many vehicles. List up to 20, or mark the part as universal.',
        es: 'Son demasiados vehículos. Indica hasta 20, o marca el repuesto como universal.',
    },
    CATEGORY_NOT_AVAILABLE: {
        en: 'Cars, trucks and motorcycles can’t be sold here for now. Parts and accessories can.',
        es: 'Por ahora no se pueden vender autos, camiones ni motos aquí. Los repuestos y accesorios sí.',
    },
    IMAGES_REQUIRED: {
        en: `Add at least ${MIN_LISTING_IMAGES} images.`,
        es: `Agrega al menos ${MIN_LISTING_IMAGES} imágenes.`,
    },
};

// '' for a code we have no wording for, so callers can fall back to their own.
export const listingErrorText = (code, loc) => MESSAGES[code]?.[loc === 'en' ? 'en' : 'es'] || '';
