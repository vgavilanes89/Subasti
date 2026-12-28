import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useItems } from '../context/ItemsContext';
import { tCategory, tSubCategory } from '../data/i18n';
import { getAttributeFields, fieldLabel } from '../data/categoryAttributes';
import { uploadImage } from '../api/upload';
import { fetchItem, fetchMyListingStates } from '../api/items';
import { listingErrorText, MIN_LISTING_IMAGES } from '../data/listingMessages';
import { PAYMENT_METHODS, paymentMethodLabel } from '../data/paymentMethods';
import { EMAIL_NOT_CONFIRMED, emailNeededText } from '../data/emailConfirm';
import { isBelowCardMinimum, cardMinimumText } from '../data/cardMinimum';
import VideoUpload from '../components/VideoUpload';
import FitmentEditor, { EMPTY_FITMENT, fitmentFormValid } from '../components/FitmentEditor';
import { VEHICLE_CATEGORY } from '../data/vehicles';

// Reusable Form Components
const FormSection = ({ title, children }) => (
    <div className="border-t border-gray-200 pt-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">{title}</h3>
        <div className="space-y-4">{children}</div>
    </div>
);

const FormField = ({ label, children }) => (
    <div>
        <label className="text-sm font-bold text-gray-700 block mb-2">{label}</label>
        {children}
    </div>
);

const SellPage = ({ loc, categories }) => {
    const { user } = useAuth();
    const { addItem, updateMyListing } = useItems();
    const navigate = useNavigate();
    // /sell lists a new item; /sell/:id edits one of your own.
    const { id: editId } = useParams();
    const isEdit = Boolean(editId);
    // If categories is not passed, fallback to empty object to prevent crash
    const CATEGORIES = categories || {}; 
    const initialCategory = Object.keys(CATEGORIES)[0] || '';
    const initialSubCategory = (CATEGORIES[initialCategory] && CATEGORIES[initialCategory][0]) || '';
    
    const [formData, setFormData] = useState({
        title: '',
        description: '',
        saleType: 'auc', // 'buy' or 'auc'
        category: initialCategory,
        subCategory: initialSubCategory,
        condition: 'new', // 'new' or 'used'
        usedCondition: 'good', // 'like_new', 'good', 'fair', 'parts_only'
        usedConditionDetail: '',
        price: '',
        buyNowPrice: '',
        quantity: 1,
        reservePrice: '',
        auctionDuration: '7',
        images: [],
        video: '',
        shippingShip: true,
        shippingLocal: false,
        shippingCost: '3000',
        currency: 'CRC',
        attributes: {},
        // Vehicle parts: which vehicles it fits (or universal).
        fitsAll: false,
        fitments: [{ ...EMPTY_FITMENT }],
        // Which ways the buyer may pay; at least one must stay selected.
        paymentMethods: [...PAYMENT_METHODS],
    });
    // null = ready; otherwise what to show instead of the form.
    const [editStatus, setEditStatus] = useState(isEdit ? 'loading' : null);
    // An auction that already ended needs a new duration to run again.
    const [hasEnded, setHasEnded] = useState(false);
    const [currentEndAt, setCurrentEndAt] = useState(null);
    const userId = user?.id;

    useEffect(() => {
        if (!editId || !userId) return undefined;
        let cancelled = false;
        setEditStatus('loading');
        Promise.all([fetchItem(editId), fetchMyListingStates()])
            .then(([item, states]) => {
                if (cancelled) return;
                const state = states[editId];
                if (!item || item.sellerId !== userId || !state) { setEditStatus('NOT_FOUND'); return; }
                if (state.editBlocked) { setEditStatus(state.editBlocked); return; }
                const ended = item.saleType === 'auc' && item.endAt <= Date.now();
                const text = (v) => (v === null || v === undefined ? '' : String(v));
                setHasEnded(ended);
                setCurrentEndAt(item.endAt);
                setFormData(prev => ({
                    ...prev,
                    title: item.title,
                    description: item.description || '',
                    saleType: item.saleType,
                    category: item.category,
                    subCategory: item.subCategory || '',
                    condition: item.condition || 'new',
                    // '' = published before the grade was saved.
                    usedCondition: item.condition === 'used' ? item.usedCondition || '' : prev.usedCondition,
                    usedConditionDetail: item.conditionDetail || '',
                    price: text(item.price),
                    buyNowPrice: text(item.buyNowPrice),
                    reservePrice: text(item.reservePrice),
                    quantity: Math.max(1, item.quantity || 1),
                    // '' keeps the current end time.
                    auctionDuration: ended ? '7' : '',
                    images: item.images?.length ? item.images : [item.image].filter(Boolean),
                    video: item.video || '',
                    shippingShip: item.shippingShip,
                    shippingLocal: item.shippingLocal,
                    shippingCost: item.shippingShip ? text(item.shippingCost) : prev.shippingCost,
                    currency: item.currency || 'CRC',
                    attributes: item.attributes || {},
                    fitsAll: Boolean(item.fitsAll),
                    fitments: item.fitments?.length
                        ? item.fitments.map(f => ({
                            make: f.make, model: f.model || '', trim: f.trim || '', drivetrain: f.drivetrain || '',
                            yearFrom: text(f.yearFrom), yearTo: text(f.yearTo), engine: text(f.engine),
                        }))
                        : [{ ...EMPTY_FITMENT }],
                    paymentMethods: item.paymentMethods,
                }));
                setEditStatus(null);
            })
            .catch(() => { if (!cancelled) setEditStatus('NOT_FOUND'); });
        return () => { cancelled = true; };
    }, [editId, userId]);

    // Older listings can carry a category that has since been renamed; keep it
    // selectable rather than silently switching the listing to another one.
    const categoryOptions = Object.keys(CATEGORIES);
    if (formData.category && !categoryOptions.includes(formData.category)) categoryOptions.unshift(formData.category);
    const subCategoryOptions = [...(CATEGORIES[formData.category] || [])];
    if (formData.subCategory && !subCategoryOptions.includes(formData.subCategory)) subCategoryOptions.unshift(formData.subCategory);

    const [isDragging, setIsDragging] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [uploadingImages, setUploadingImages] = useState(false);
    const [uploadingVideo, setUploadingVideo] = useState(false);
    const fileInputRef = React.useRef(null);

    const L = loc === 'en' ? {
        title: 'List Your Item',
        itemTitle: 'Item Title',
        description: 'Description',
        saleType: 'Sale Type',
        buyNow: 'Buy Now',
        buyNowPrice: 'Buy Now Price (Optional)',
        auction: 'Auction',
        category: 'Category',
        subCategory: 'Sub-Category',
        condition: 'Condition',
        new: 'New',
        used: 'Used',
        usedInfo: 'Used Item Details',
        usedCondition: 'Condition',
        likeNew: 'Like New',
        good: 'Good',
        fair: 'Fair',
        partsOnly: 'Parts Only',
        conditionDetail: 'Condition Details (e.g., scratches, defects)',
        pricing: 'Pricing & Quantity',
        price: 'Price',
        quantity: 'Quantity Available',
        startBid: 'Starting Bid',
        reservePrice: 'Reserve Price (Optional)',
        auctionDuration: 'Auction Duration',
        fastAuc24h: '24 Hour Auction',
        days3: '3 Days',
        days7: '7 Days',
        days15: '15 Days',
        days21: '21 Days',
        endsOn: 'Ends on',
        images: 'Images',
        imageDesc: 'Drag & drop images here, or click to select files. (Min 3, max 5)',
        uploadingImages: 'Uploading images…',
        addImage: 'Add Image',
        publish: 'Publish Item',
        publishing: 'Publishing…',
        errorMsg: 'Please add at least 3 images to publish your item.',
        titleLengthError: 'Title must be at least 10 characters long.',
        descLengthError: 'Description must be at least 15 words long.',
        buyNowPriceError: 'Buy Now price must be at least 15% higher than the starting bid.',
        imageProcessError: "One or more images couldn't be processed and were skipped.",
        publishError: 'Could not publish your item. Please try again.',
        wordCount: 'words',
        paymentTitle: 'Accepted Payment Methods',
        paymentDesc: 'Choose how buyers can pay for this item. Select at least one.',
        paymentRequired: 'Select at least one accepted payment method.',
        fitmentRequired: 'Say which vehicles this part fits (each needs a make), or tick "Universal".',
        compatibleVehicles: 'Compatible vehicles',
        shippingOptions: 'Shipping Options',
        shippingDesc: 'Select how the buyer can receive your item.',
        ship: 'Ship this item',
        shippingCost: 'Shipping Cost',
        localPickup: 'Local pickup available',
        currency: 'Currency',
        colones: 'Colones (₡ CRC)',
        dollars: 'US Dollars ($ USD)',
        pricingNote: 'All prices for this listing use the selected currency.',
        dollarsNote: 'Buyers are normally charged in colones: a dollar price is converted at the average of the last 3 days of the official reference rate, and your payout is based on that colones amount. A buyer who prefers can pay in dollars, by card only.',
        itemDetails: 'Item Details',
        editTitle: 'Edit Your Listing',
        save: 'Save Changes',
        saving: 'Saving…',
        saveError: 'Could not save your changes. Please try again.',
        keepEnd: 'Keep the current end time',
        saleTypeFixed: 'The sale type can\'t be changed after publishing.',
        notSpecified: 'Not specified',
        loadingListing: 'Loading your listing…',
        backToProfile: 'Back to your profile',
    } : {
        title: 'Publica Tu Artículo',
        itemTitle: 'Título del Artículo',
        description: 'Descripción',
        saleType: 'Tipo de Venta',
        buyNow: 'Compra Inmediata',
        buyNowPrice: 'Precio de Compra Inmediata (Opcional)',
        auction: 'Subasta',
        category: 'Categoría',
        subCategory: 'Sub-Categoría',
        condition: 'Condición',
        new: 'Nuevo',
        used: 'Usado',
        usedInfo: 'Detalles del Artículo Usado',
        usedCondition: 'Condición',
        likeNew: 'Como Nuevo',
        good: 'Bueno',
        fair: 'Aceptable',
        partsOnly: 'Solo Partes',
        conditionDetail: 'Detalles de la condición (ej. rayones, defectos)',
        pricing: 'Precio y Cantidad',
        price: 'Precio',
        quantity: 'Cantidad Disponible',
        startBid: 'Oferta Inicial',
        reservePrice: 'Precio de Reserva (Opcional)',
        auctionDuration: 'Duración de Subasta',
        fastAuc24h: 'Subasta de 24 Horas',
        days3: '3 Días',
        days7: '7 Días',
        days15: '15 Días',
        days21: '21 Días',
        endsOn: 'Termina el',
        images: 'Imágenes',
        imageDesc: 'Arrastra y suelta imágenes aquí, o haz clic para seleccionar archivos. (Mín 3, máx 5)',
        uploadingImages: 'Subiendo imágenes…',
        addImage: 'Agregar Imagen',
        publish: 'Publicar Artículo',
        publishing: 'Publicando…',
        errorMsg: 'Por favor, agrega al menos 3 imágenes para publicar tu artículo.',
        titleLengthError: 'El título debe tener al menos 10 caracteres.',
        descLengthError: 'La descripción debe tener al menos 15 palabras.',
        buyNowPriceError: 'El precio de Compra Inmediata debe ser al menos 15% más alto que la oferta inicial.',
        imageProcessError: 'Una o más imágenes no se pudieron procesar y fueron omitidas.',
        publishError: 'No se pudo publicar tu artículo. Intenta de nuevo.',
        wordCount: 'palabras',
        paymentTitle: 'Métodos de Pago Aceptados',
        paymentDesc: 'Elige cómo pueden pagar los compradores este artículo. Selecciona al menos uno.',
        paymentRequired: 'Selecciona al menos un método de pago aceptado.',
        fitmentRequired: 'Indica a qué vehículos les queda este repuesto (cada uno necesita una marca), o marca "Universal".',
        compatibleVehicles: 'Vehículos compatibles',
        shippingOptions: 'Opciones de Envío',
        shippingDesc: 'Selecciona cómo el comprador puede recibir tu artículo.',
        ship: 'Enviar este artículo',
        shippingCost: 'Costo de Envío',
        localPickup: 'Recogida local disponible',
        currency: 'Moneda',
        colones: 'Colones (₡ CRC)',
        dollars: 'Dólares ($ USD)',
        pricingNote: 'Todos los precios de esta publicación usarán la moneda seleccionada.',
        dollarsNote: 'A los compradores normalmente se les cobra en colones: un precio en dólares se convierte con el promedio de los últimos 3 días del tipo de cambio de referencia oficial, y tu pago se calcula sobre ese monto en colones. Un comprador que lo prefiera puede pagar en dólares, solo con tarjeta.',
        itemDetails: 'Detalles del Artículo',
        editTitle: 'Editar Publicación',
        save: 'Guardar Cambios',
        saving: 'Guardando…',
        saveError: 'No se pudieron guardar los cambios. Intenta de nuevo.',
        keepEnd: 'Mantener la fecha de cierre actual',
        saleTypeFixed: 'El tipo de venta no se puede cambiar después de publicar.',
        notSpecified: 'Sin especificar',
        loadingListing: 'Cargando tu publicación…',
        backToProfile: 'Volver a tu perfil',
    };

    const descriptionWordCount = useMemo(() => {
        return formData.description.trim().split(/\s+/).filter(Boolean).length;
    }, [formData.description]);

    const auctionEndDate = useMemo(() => {
        if (formData.saleType !== 'auc') return null;
        if (!formData.auctionDuration) return currentEndAt ? new Date(currentEndAt) : null;
        const now = new Date();
        const durationDays = parseInt(formData.auctionDuration, 10);
        now.setDate(now.getDate() + durationDays);
        return now;
    }, [formData.saleType, formData.auctionDuration, currentEndAt]);

    const attributeFields = useMemo(
        () => getAttributeFields(formData.category, formData.subCategory),
        [formData.category, formData.subCategory]
    );

    const handleAttributeChange = (key, value) => {
        setFormData(prev => ({ ...prev, attributes: { ...prev.attributes, [key]: value } }));
    };

    const togglePaymentMethod = (method) => {
        setFormData(prev => ({
            ...prev,
            paymentMethods: prev.paymentMethods.includes(method)
                ? prev.paymentMethods.filter(m => m !== method)
                : PAYMENT_METHODS.filter(m => m === method || prev.paymentMethods.includes(m)),
        }));
    };

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setFormData(prev => {
            const newState = {
                ...prev,
                [name]: type === 'checkbox' ? checked : value
            };
            if (name === 'category') {
                const subCats = CATEGORIES[value];
                newState.subCategory = subCats && subCats.length > 0 ? subCats[0] : '';
                // Attribute fields depend on category/sub-category, so
                // whatever was filled in for the old one (e.g. shoe size)
                // shouldn't linger and get submitted under the new one.
                newState.attributes = {};
            }
            if (name === 'subCategory') {
                newState.attributes = {};
            }
            if (name === 'currency') {
                newState.shippingCost = value === 'USD' ? '5' : '3000';
            }
            return newState;
        });
    };

    // Real phone photos are routinely 3-10MB. Downscaling + re-encoding to
    // JPEG here keeps uploads fast and storage lean; the compressed file
    // then goes straight to Blob storage from the browser (see
    // src/api/upload.js), never through our own serverless function — so
    // there's no request-body size limit to worry about on publish.
    const MAX_DIMENSION = 1600;
    const JPEG_QUALITY = 0.82;

    const compressImage = (file) => new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(img.src);
            canvas.toBlob((blob) => {
                if (!blob) { reject(new Error('IMAGE_ENCODE_FAILED')); return; }
                resolve(new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
            }, 'image/jpeg', JPEG_QUALITY);
        };
        img.onerror = () => {
            URL.revokeObjectURL(img.src);
            reject(new Error('IMAGE_DECODE_FAILED'));
        };
        img.src = URL.createObjectURL(file);
    });

    const processFiles = async (files) => {
        if (!files) return;
        const remaining = Math.max(0, 5 - formData.images.length);
        const candidates = [...files].filter((f) => f.type.startsWith('image/')).slice(0, remaining);
        if (candidates.length === 0) return;

        setUploadingImages(true);
        try {
            const compressed = await Promise.allSettled(candidates.map(compressImage));
            const compressedFiles = compressed.filter((r) => r.status === 'fulfilled').map((r) => r.value);
            const uploaded = await Promise.allSettled(compressedFiles.map(uploadImage));
            const newUrls = uploaded.filter((r) => r.status === 'fulfilled').map((r) => r.value);
            if (newUrls.length > 0) {
                setFormData(prev => ({ ...prev, images: [...prev.images, ...newUrls] }));
            }
            if (newUrls.length < candidates.length) {
                alert(L.imageProcessError);
            }
        } finally {
            setUploadingImages(false);
        }
    };
    
    const handleDragOver = (e) => {
        e.preventDefault();
        setIsDragging(true);
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        setIsDragging(false);
    };

    const handleDrop = (e) => {
        e.preventDefault();
        setIsDragging(false);
        processFiles(e.dataTransfer.files);
    };

    const handleFileSelect = (e) => {
        processFiles(e.target.files);
    }

    const handleRemoveImage = (index) => {
        setFormData(prev => ({...prev, images: prev.images.filter((_, i) => i !== index) }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (submitting || uploadingImages || uploadingVideo) return;
        // Validation checks
        if (formData.title.trim().length < 10) {
            alert(L.titleLengthError);
            return;
        }
        if (descriptionWordCount < 15) {
            alert(L.descLengthError);
            return;
        }
        if (formData.paymentMethods.length === 0) {
            alert(L.paymentRequired);
            return;
        }
        if (formData.category === VEHICLE_CATEGORY && !fitmentFormValid(formData)) {
            alert(L.fitmentRequired);
            return;
        }
        if (formData.images.length < MIN_LISTING_IMAGES) {
            alert(L.errorMsg);
            return;
        }

        const startPrice = Number(formData.price);
        const buyNowPrice = Number(formData.buyNowPrice);

        if (formData.saleType === 'auc' && buyNowPrice > 0) {
            if (buyNowPrice < startPrice * 1.15) {
                alert(L.buyNowPriceError);
                return;
            }
        }

        if (isEdit) {
            setSubmitting(true);
            try {
                await updateMyListing(editId, { ...formData, fitments: formData.fitments.filter(f => f.make.trim()) });
                navigate(`/item/${editId}`);
            } catch (err) {
                alert(listingErrorText(err.message, loc) || L.saveError);
            } finally {
                setSubmitting(false);
            }
            return;
        }

        const newItem = {
            id: `item_${Date.now()}`,
            sellerId: user.id,
            currency: formData.currency,
            ...formData,
            fitments: formData.fitments.filter(f => f.make.trim()),
            price: Number(formData.price),
            buyNowPrice: formData.buyNowPrice ? Number(formData.buyNowPrice) : null,
            quantity: formData.saleType === 'buy' ? Number(formData.quantity) : 1,
            reservePrice: formData.reservePrice ? Number(formData.reservePrice) : null,
            shippingCost: formData.shippingShip ? Number(formData.shippingCost) : 0,
            image: formData.images[0], // Use first image as main
            images: formData.images, // Save all images
            // For auctions, set initial bid and end time
            ...(formData.saleType === 'auc' && {
                currentBid: Number(formData.price),
                bids: 0,
                endAt: new Date().getTime() + parseInt(formData.auctionDuration, 10) * 24 * 60 * 60 * 1000
            })
        };
        setSubmitting(true);
        try {
            await addItem(newItem);
            navigate('/'); // Redirect to home after publishing
        } catch (err) {
            const knownErrors = {
                TOO_MANY_IMAGES: L.errorMsg,
                IMAGES_REQUIRED: L.errorMsg,
                PAYMENT_METHOD_REQUIRED: L.paymentRequired,
                [EMAIL_NOT_CONFIRMED]: emailNeededText(loc),
            };
            alert(knownErrors[err.message] || listingErrorText(err.message, loc) || L.publishError);
        } finally {
            setSubmitting(false);
        }
    };

    if (!user) {
        return (
            <div className="bg-white p-8 rounded-lg shadow-md border text-center">
                <h1 className="text-2xl font-bold text-gray-800">{loc === 'en' ? 'Please log in to sell' : 'Por favor inicia sesión para vender'}</h1>
                <button onClick={() => navigate('/login')} className="mt-6 bg-purple-600 text-white py-3 px-6 rounded-lg font-semibold hover:bg-purple-700 transition-colors">
                    {loc === 'en' ? 'Log In' : 'Iniciar Sesión'}
                </button>
            </div>
        );
    }
    
    if (editStatus) {
        return (
            <div className="bg-white p-8 rounded-lg shadow-md border text-center max-w-2xl mx-auto">
                <p className="text-gray-700">{editStatus === 'loading' ? L.loadingListing : (listingErrorText(editStatus, loc) || L.saveError)}</p>
                {editStatus !== 'loading' && (
                    <button onClick={() => navigate('/profile?tab=selling')} className="mt-6 bg-purple-600 text-white py-3 px-6 rounded-lg font-semibold hover:bg-purple-700 transition-colors">
                        {L.backToProfile}
                    </button>
                )}
            </div>
        );
    }

    return (
        <div className="max-w-4xl mx-auto">
            <div className="bg-white p-8 rounded-lg shadow-md border border-gray-200">
                <h1 className="text-3xl font-bold text-center text-gray-800 mb-8">{isEdit ? L.editTitle : L.title}</h1>
                <form onSubmit={handleSubmit} className="space-y-8">
                    {/* Basic Info */}
                    <div>
                        <FormField label={L.itemTitle}>
                            <input type="text" name="title" value={formData.title} onChange={handleChange} required minLength="10" className="w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500" />
                        </FormField>
                        <FormField label={L.description}>
                            <textarea name="description" value={formData.description} onChange={handleChange} rows="4" required className="w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500"></textarea>
                            <p className={`text-sm mt-1 ${descriptionWordCount < 15 ? 'text-red-500' : 'text-gray-500'}`}>{descriptionWordCount} / 15 {L.wordCount}</p>
                        </FormField>
                    </div>

                    {/* Sale Details */}
                    <FormSection title={L.saleType}>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <FormField label={L.category}>
                                <select name="category" value={formData.category} onChange={handleChange} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500">
                                    {categoryOptions.map(c => <option key={c} value={c}>{tCategory(c, loc)}</option>)}
                                </select>
                            </FormField>
                            <FormField label={L.subCategory}>
                                <select 
                                    name="subCategory" 
                                    value={formData.subCategory} 
                                    onChange={handleChange} 
                                    disabled={subCategoryOptions.length === 0}
                                    className="w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500 disabled:bg-gray-100"
                                >
                                    {subCategoryOptions.map(sub => <option key={sub} value={sub}>{tSubCategory(sub, loc)}</option>)}
                                </select>
                            </FormField>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
                            <FormField label={L.saleType}>
                                <select name="saleType" value={formData.saleType} onChange={handleChange} disabled={isEdit} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500 disabled:bg-gray-100">
                                    <option value="auc">{L.auction}</option>
                                    <option value="buy">{L.buyNow}</option>
                                </select>
                                {isEdit && <p className="text-xs text-gray-500 mt-1">{L.saleTypeFixed}</p>}
                            </FormField>
                            <FormField label={L.condition}>
                                <select name="condition" value={formData.condition} onChange={handleChange} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500">
                                    <option value="new">{L.new}</option>
                                    <option value="used">{L.used}</option>
                                </select>
                            </FormField>
                        </div>
                    </FormSection>

                    {/* Category-specific details (brand/model/size/etc. — depends on the category+sub-category picked above) */}
                    {attributeFields.length > 0 && (
                        <FormSection title={L.itemDetails}>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {attributeFields.map((field) => (
                                    <FormField key={field.key} label={fieldLabel(field, loc)}>
                                        {field.type === 'select' ? (
                                            <select
                                                value={formData.attributes[field.key] || ''}
                                                onChange={(e) => handleAttributeChange(field.key, e.target.value)}
                                                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500"
                                            >
                                                <option value="">{loc === 'en' ? 'Select…' : 'Selecciona…'}</option>
                                                {field.options.map((o) => (
                                                    <option key={o.value} value={o.value}>{loc === 'en' ? o.en : o.es}</option>
                                                ))}
                                            </select>
                                        ) : (
                                            <input
                                                type="text"
                                                value={formData.attributes[field.key] || ''}
                                                onChange={(e) => handleAttributeChange(field.key, e.target.value)}
                                                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500"
                                            />
                                        )}
                                    </FormField>
                                ))}
                            </div>
                        </FormSection>
                    )}

                    {/* Which vehicles a part is for */}
                    {formData.category === VEHICLE_CATEGORY && (
                        <FormSection title={L.compatibleVehicles}>
                            <FitmentEditor
                                value={{ fitsAll: formData.fitsAll, fitments: formData.fitments }}
                                onChange={(next) => setFormData(prev => ({ ...prev, ...next }))}
                                loc={loc}
                            />
                        </FormSection>
                    )}

                    {/* Used Condition Details */}
                    {formData.condition === 'used' && (
                        <FormSection title={L.usedInfo}>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <FormField label={L.usedCondition}>
                                    <select name="usedCondition" value={formData.usedCondition} onChange={handleChange} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500">
                                        {isEdit && <option value="">{L.notSpecified}</option>}
                                        <option value="like_new">{L.likeNew}</option>
                                        <option value="good">{L.good}</option>
                                        <option value="fair">{L.fair}</option>
                                        <option value="parts_only">{L.partsOnly}</option>
                                    </select>
                                </FormField>
                                <FormField label={L.conditionDetail}>
                                    <input type="text" name="usedConditionDetail" value={formData.usedConditionDetail} onChange={handleChange} required={formData.usedCondition === 'fair' || formData.usedCondition === 'parts_only'} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500" />
                                </FormField>
                            </div>
                        </FormSection>
                    )}
                    
                    {/* Pricing */}
                    <FormSection title={L.pricing}>
                        <p className="text-sm text-gray-500 -mt-2 mb-2">{L.pricingNote}</p>
                        <FormField label={L.currency}>
                            <select name="currency" value={formData.currency} onChange={handleChange} className="w-full md:w-1/2 p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500">
                                <option value="CRC">{L.colones}</option>
                                <option value="USD">{L.dollars}</option>
                            </select>
                        </FormField>
                        {formData.currency === 'USD' && <p className="text-sm text-gray-600 bg-blue-50 border border-blue-100 rounded-lg p-3">{L.dollarsNote}</p>}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <FormField label={formData.saleType === 'auc' ? L.startBid : L.price}>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-semibold">{formData.currency === 'USD' ? '$' : '₡'}</span>
                                    <input type="number" name="price" value={formData.price} onChange={handleChange} required min="0" step={formData.currency === 'USD' ? '0.01' : '1'} className="w-full pl-8 p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500" />
                                </div>
                            </FormField>
                            {Number(formData.price) > 0 && isBelowCardMinimum(Number(formData.price), formData.currency) && (
                                <p className="text-sm text-amber-700 md:col-span-2">{cardMinimumText(formData.currency, loc)}</p>
                            )}
                            {formData.saleType === 'buy' ? (
                                <FormField label={L.quantity}>
                                    <input type="number" name="quantity" value={formData.quantity} onChange={handleChange} required min="1" className="w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500" />
                                </FormField>
                            ) : ( // Auction fields
                                <>
                                <FormField label={L.reservePrice}>
                                    <div className="relative">
                                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-semibold">{formData.currency === 'USD' ? '$' : '₡'}</span>
                                        <input type="number" name="reservePrice" value={formData.reservePrice} onChange={handleChange} min="0" step={formData.currency === 'USD' ? '0.01' : '1'} className="w-full pl-8 p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500" />
                                    </div>
                                </FormField>
                                <FormField label={L.buyNowPrice}>
                                    <div className="relative">
                                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-semibold">{formData.currency === 'USD' ? '$' : '₡'}</span>
                                        <input type="number" name="buyNowPrice" value={formData.buyNowPrice} onChange={handleChange} min="0" step={formData.currency === 'USD' ? '0.01' : '1'} className="w-full pl-8 p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500" />
                                    </div>
                                </FormField>
                                <div className="md:col-span-2">
                                    <FormField label={L.auctionDuration}>
                                        <select name="auctionDuration" value={formData.auctionDuration} onChange={handleChange} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500">
                                            {isEdit && !hasEnded && <option value="">{L.keepEnd}</option>}
                                            <option value="1">{L.fastAuc24h}</option>
                                            <option value="3">{L.days3}</option>
                                            <option value="7">{L.days7}</option>
                                            <option value="15">{L.days15}</option>
                                            <option value="21">{L.days21}</option>
                                        </select>
                                    </FormField>
                                    {auctionEndDate && (
                                        <p className="text-sm text-gray-600 mt-2">
                                            {L.endsOn}: {auctionEndDate.toLocaleString(loc === 'en' ? 'en-US' : 'es-CR', { dateStyle: 'full', timeStyle: 'short' })}
                                        </p>
                                    )}
                                </div>
                                </>
                            )}
                        </div>
                    </FormSection>

                    {/* Shipping Options */}
                    <FormSection title={L.shippingOptions}>
                        <p className="text-sm text-gray-500 -mt-2 mb-4">{L.shippingDesc}</p>
                        <div className="space-y-2">
                            <div className="flex items-center">
                                <input 
                                    type="checkbox" 
                                    id="shippingShip" 
                                    name="shippingShip" 
                                    checked={formData.shippingShip} 
                                    onChange={handleChange}
                                    className="h-4 w-4 text-purple-600 border-gray-300 rounded focus:ring-purple-500"
                                />
                                <label htmlFor="shippingShip" className="ml-3 block text-sm font-medium text-gray-700">{L.ship}</label>
                            </div>
                            {formData.shippingShip && (
                                <div className="pl-7 pt-2">
                                    <FormField label={L.shippingCost}>
                                        <div className="relative">
                                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-semibold">{formData.currency === 'USD' ? '$' : '₡'}</span>
                                            <input 
                                                type="number" 
                                                name="shippingCost" 
                                                value={formData.shippingCost} 
                                                onChange={handleChange} 
                                                required 
                                                min="0"
                                                step={formData.currency === 'USD' ? '0.01' : '1'}
                                                className="w-full md:w-1/2 pl-8 p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500" 
                                            />
                                        </div>
                                    </FormField>
                                </div>
                            )}
                            <div className="flex items-center">
                                <input 
                                    type="checkbox" 
                                    id="shippingLocal" 
                                    name="shippingLocal" 
                                    checked={formData.shippingLocal} 
                                    onChange={handleChange}
                                    className="h-4 w-4 text-purple-600 border-gray-300 rounded focus:ring-purple-500"
                                />
                                <label htmlFor="shippingLocal" className="ml-3 block text-sm font-medium text-gray-700">{L.localPickup}</label>
                            </div>
                        </div>
                    </FormSection>

                    {/* Accepted Payment Methods */}
                    <FormSection title={L.paymentTitle}>
                        <p className="text-sm text-gray-500 -mt-2 mb-4">{L.paymentDesc}</p>
                        <div className="space-y-2" role="group" aria-label={L.paymentTitle}>
                            {PAYMENT_METHODS.map((method) => (
                                <div key={method} className="flex items-center">
                                    <input
                                        type="checkbox"
                                        id={`pay-${method}`}
                                        checked={formData.paymentMethods.includes(method)}
                                        onChange={() => togglePaymentMethod(method)}
                                        className="h-4 w-4 text-purple-600 border-gray-300 rounded focus:ring-purple-500"
                                    />
                                    <label htmlFor={`pay-${method}`} className="ml-3 block text-sm font-medium text-gray-700">{paymentMethodLabel(method, loc)}</label>
                                </div>
                            ))}
                        </div>
                        {formData.paymentMethods.length === 0 && (
                            <p className="mt-3 text-sm text-red-600" role="alert">{L.paymentRequired}</p>
                        )}
                    </FormSection>

                    {/* Image Uploader */}
                    <FormSection title={L.images}>
                        <div
                            onDragOver={handleDragOver}
                            onDragLeave={handleDragLeave}
                            onDrop={handleDrop}
                            onClick={() => fileInputRef.current.click()}
                            className={`flex flex-col items-center justify-center p-6 border-2 border-dashed rounded-lg cursor-pointer transition-colors ${
                                isDragging ? 'border-purple-600 bg-purple-50' : 'border-gray-300 hover:border-purple-400'
                            }`}
                        >
                            <input
                                ref={fileInputRef}
                                type="file"
                                multiple
                                accept="image/*"
                                className="hidden"
                                onChange={handleFileSelect}
                            />
                            <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-400 mb-2"><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7"/><line x1="16" x2="22" y1="5" y2="5"/><line x1="19" x2="19" y1="2" y2="8"/><path d="m9 12 2.221 2.221a2 2 0 0 0 2.828 0L17 11"/></svg>
                            <p className="text-sm text-gray-500">{uploadingImages ? L.uploadingImages : L.imageDesc}</p>
                        </div>
                        <div className="mt-4 grid grid-cols-3 sm:grid-cols-5 gap-4">
                            {formData.images.map((img, index) => (
                                <div key={index} className="relative">
                                    <img src={img} alt="" className="w-full h-24 object-cover rounded-lg border" />
                                    <button type="button" onClick={() => handleRemoveImage(index)} className="absolute top-1 right-1 bg-red-500 text-white rounded-full h-6 w-6 flex items-center justify-center font-bold">&times;</button>
                                </div>
                            ))}
                        </div>
                        {formData.images.length < MIN_LISTING_IMAGES && (
                            <p className="mt-3 text-sm text-red-600" role="alert">{L.errorMsg} ({formData.images.length}/{MIN_LISTING_IMAGES})</p>
                        )}
                    </FormSection>

                    <FormSection title="Video">
                        <VideoUpload
                            value={formData.video}
                            userId={user.id}
                            loc={loc}
                            onChange={(video) => setFormData(prev => ({ ...prev, video }))}
                            onBusy={setUploadingVideo}
                        />
                    </FormSection>

                    <button type="submit" disabled={submitting || uploadingImages || uploadingVideo} className="w-full bg-purple-600 text-white py-4 mt-6 rounded-lg font-semibold text-lg hover:bg-purple-700 transition-colors disabled:opacity-60">{submitting ? (isEdit ? L.saving : L.publishing) : (uploadingImages ? L.uploadingImages : (isEdit ? L.save : L.publish))}</button>
                </form>
            </div>
        </div>
    );
}

export default SellPage;