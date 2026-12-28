import React, { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { useItems } from '../context/ItemsContext';
import { useReviews } from '../lib/useReviews';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { PLACEHOLDER_IMG, CRC, CountdownTimer, StarRating, useCountdown, itemCurrency } from '../components/Shared';
import { tCategory, tSubCategory, formatCondition } from '../data/i18n';
import { getAttributeFields, fieldLabel, optionLabel } from '../data/categoryAttributes';
import { getMinBid, fetchItem } from '../api/items';
import { useMessages } from '../context/MessagesContext';
import ChatPanel from '../components/ChatPanel';
import { IdVerifiedBadge, SellerFacts } from '../components/SellerTrust';
import EscrowPanel from '../components/EscrowPanel';
import Avatar from '../components/Avatar';
import { acceptedMethods, paymentMethodLabel } from '../data/paymentMethods';
import { EMAIL_NOT_CONFIRMED, emailNeededText } from '../data/emailConfirm';
import ReportButton from '../components/ReportButton';
import ShareButton from '../components/ShareButton';
import { FitNotice, FitmentList } from '../components/FitmentList';
import { VEHICLE_CATEGORY } from '../data/vehicles';
import { displayName } from '../data/business';
import BusinessBadge from '../components/BusinessBadge';
import NotFoundPage from './NotFoundPage';
import { usePageMeta } from '../lib/usePageMeta';
import { pageTitle, summarize } from '../data/pageMeta';
import { titleWithBrand } from '../lib/itemTitle';
import { useUsdRate, formatRate } from '../lib/useUsdRate';
import { toColones } from '../data/pricing';
import ConversionWhy from '../components/ConversionWhy';
import ListingImage from '../components/ListingImage';

const ItemViewPage = ({ loc }) => {
    // 1. Get ID from URL and tools from Context
    const { id } = useParams();
    const navigate = useNavigate();
    // 'default' marks the first page of this visit to the site, e.g. a shared link
    // opened in a new tab: there is nothing before it to go back to.
    const { key: historyKey } = useLocation();
    const goBack = () => (historyKey === 'default' ? navigate('/') : navigate(-1));
    const { items, isFav, toggleFav, placeBid, replaceItem, loadItem } = useItems();
    const { addToCart } = useCart();
    // We access 'users' map here to look up seller details by ID
    const { user, users, ensureUserLoaded } = useAuth();
    const { getOrCreateThread, buyerThreads } = useMessages();

    // 2. Find specific data
    // A card from a list has no photos or description yet: the page waits for the
    // whole listing, which is asked for below.
    const found = items.find(i => i.id === id);
    const item = found && Array.isArray(found.images) ? found : undefined;
    const usdRate = useUsdRate();
    const [problem, setProblem] = useState(null);
    const seller = item ? users[item.sellerId] : null;

    useEffect(() => {
        if (item && !users[item.sellerId]) ensureUserLoaded(item.sellerId);
    }, [item, users, ensureUserLoaded]);

    // Asked for again when the person signs in or out: a seller sees their reserve price.
    useEffect(() => {
        if (!id) return undefined;
        let cancelled = false;
        setProblem(null);
        loadItem(id)
            .then((loaded) => { if (!cancelled && !loaded) setProblem({ id, kind: 'missing' }); })
            .catch(() => { if (!cancelled) setProblem({ id, kind: 'failed' }); });
        return () => { cancelled = true; };
    }, [id, user?.id, loadItem]);

    // Fire-and-forget view log for admin conversion-rate analytics — not a
    // dependency of anything on this page.
    useEffect(() => {
        if (!id) return;
        fetch('/api/items/log-view', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ itemId: id }),
        }).catch(() => {});
    }, [id]);

    // 3. Local State
    const [currentImageIndex, setCurrentImageIndex] = useState(0);
    const [selectedQuantity, setSelectedQuantity] = useState(1);
    const [bidAmount, setBidAmount] = useState('');
    const [bidError, setBidError] = useState('');
    const [chatOpen, setChatOpen] = useState(false);
    const [chatThreadId, setChatThreadId] = useState(null);
    const [chatLoading, setChatLoading] = useState(false);
    const [bidding, setBidding] = useState(false);
    // Tracks whether the bidder has typed their own amount, so a live poll
    // picking up someone else's bid doesn't silently overwrite what they're
    // about to submit — only the suggested minimum auto-fills the field.
    const [bidAmountTouched, setBidAmountTouched] = useState(false);

    const minBid = useMemo(() => (item ? getMinBid(item) : 0), [item]);

    useEffect(() => {
        if (minBid > 0 && !bidAmountTouched) setBidAmount(String(minBid));
    }, [minBid, bidAmountTouched]);

    const targetDate = item ? item.endAt : Date.now();
    const { isFinished } = useCountdown(targetDate);

    // Live sync: poll this auction while it's still running so the
    // countdown, current bid, and bid count stay current for everyone
    // watching the page, not just whoever just bid.
    useEffect(() => {
        if (!item || item.saleType !== 'auc' || isFinished) return;
        const itemId = item.id;
        const poll = async () => {
            if (document.hidden) return;
            try {
                const updated = await fetchItem(itemId);
                if (updated) replaceItem(updated);
            } catch {
                // Transient network/poll failure — next tick will retry.
            }
        };
        const interval = setInterval(poll, 5000);
        // Catch up immediately on return from a backgrounded tab instead of
        // waiting out the rest of the interval on stale data.
        document.addEventListener('visibilitychange', poll);
        return () => {
            clearInterval(interval);
            document.removeEventListener('visibilitychange', poll);
        };
    }, [item?.id, item?.saleType, isFinished, replaceItem]);

    // Whether the reserve was met is only revealed once the auction is over, so ask
    // once more when the clock runs out.
    useEffect(() => {
        if (!item || item.saleType !== 'auc' || !isFinished || item.reserveMet !== null) return;
        const itemId = item.id;
        const timer = setTimeout(() => { fetchItem(itemId).then((updated) => { if (updated) replaceItem(updated); }).catch(() => {}); }, 2000);
        return () => clearTimeout(timer);
    }, [item, isFinished, replaceItem]);
    const { average: averageRating, count: reviewCount } = useReviews(item?.sellerId, 'seller');
    const attributeFields = useMemo(
        () => (item ? getAttributeFields(item.category, item.subCategory) : []),
        [item]
    );

    usePageMeta(item ? { title: pageTitle(titleWithBrand(item, loc)), description: summarize(item.description) } : null);

    // 5. Handle "Not Found" case AFTER hooks
    if (!item) {
        if (problem?.id === id && problem.kind === 'missing') return <NotFoundPage loc={loc} kind="item" />;
        const note = problem?.id === id
            ? (loc === 'en' ? 'This listing could not be loaded. Check your connection and reload the page.' : 'No se pudo cargar esta publicación. Revisa tu conexión y recarga la página.')
            : (loc === 'en' ? 'Loading…' : 'Cargando…');
        return <div className="bg-white p-8 rounded-lg shadow-md border text-center text-gray-500">{note}</div>;
    }

    // 6. Localization & Logic
    const L = loc === 'en' ? { 
        back: 'Back', 
        add: 'Add to cart', 
        placeBid: 'Place Bid', 
        fav: 'Favorite', 
        details: 'Details', 
        sale: 'Sale type', 
        buy: 'Buy Now', 
        auc: 'Auction', 
        condition: 'Condition', 
        ends: 'Ends in', 
        bids: 'Bids', 
        acceptedPayments: 'Accepted payment methods',
        quantity: 'Quantity', 
        approxColones: 'Charged at checkout in colones:',
        perDollar: 'per US$1',
        shipping: 'Shipping Options', 
        ship: 'Available for shipping', 
        localPickup: 'Local pickup', 
        buyNow: 'Buy Now', 
        auctionEnded: 'Auction Ended', 
        sold: 'Sold! Winning Bid:', 
        reserveNotMet: 'Reserve price not met.',
        endedNoBids: 'The auction ended with no bids.',
        finalBid: 'Final Bid:', 
        available: 'available', 
        soldBy: 'Sold by', 
        favAdd: 'Add to favorites', 
        favRemove: 'Remove from favorites', 
        new: 'New', 
        used: 'Used',
        noDescription: 'No detailed description available.',
        noShipping: 'No shipping options specified.',
        buyNowFor: 'Buy Now for',
        currentBid: 'Current Bid',
        price: 'Price',
        minBid: 'Minimum bid',
        yourBid: 'Your bid amount',
        bidTooLow: 'Your bid must be at least',
        bidSuccess: 'Bid placed successfully!',
        bidExtended: 'This auction was extended by 2 minutes because it was about to end.',
        ownItem: 'You cannot bid on your own listing.',
        bidCount: 'Total bids',
        messageSeller: 'Message seller',
        manageListing: 'Edit or delete it from your seller profile',
        closeChat: 'Close chat',
        loginToMessage: 'Log in to message the seller',
        ownItemMessage: 'You cannot message yourself about your own listing.',
        viewInProfile: 'View all messages in your profile',
        ownItemBuy: 'You cannot buy your own listing.',
        outOfStock: 'Out of stock',
        yourListingNotice: "This is your listing, so you can't bid on it or buy it.",
        itemNumber: 'Item Number',
        returnPolicy: 'Return Policy',
        noReturnPolicy: 'This seller has not set their own return policy.',
        escrowProtection: 'Your payment is held by Subasti until you receive the item. If it is not as described, you can file a claim within 48 hours of receiving it.',
        howClaimsWork: 'How claims work',
    } : {
        back: 'Atrás', 
        add: 'Agregar al carrito', 
        placeBid: 'Hacer Puja', 
        fav: 'Favorito', 
        details: 'Detalles', 
        sale: 'Tipo de venta', 
        buy: 'Compra inmediata', 
        auc: 'Subasta', 
        condition: 'Condición', 
        ends: 'Termina en', 
        bids: 'Ofertas', 
        acceptedPayments: 'Métodos de pago aceptados',
        quantity: 'Cantidad', 
        approxColones: 'Se cobra en colones al pagar:',
        perDollar: 'por US$1',
        shipping: 'Opciones de Envío', 
        ship: 'Disponible para envío', 
        localPickup: 'Recogida local', 
        buyNow: 'Comprar Ahora', 
        auctionEnded: 'Subasta Terminada', 
        sold: '¡Vendido! Oferta Ganadora:', 
        reserveNotMet: 'Precio de reserva no alcanzado.',
        endedNoBids: 'La subasta terminó sin pujas.',
        finalBid: 'Oferta Final:', 
        available: 'disponibles', 
        soldBy: 'Vendido por', 
        favAdd: 'Agregar a favoritos', 
        favRemove: 'Quitar de favoritos', 
        new: 'Nuevo', 
        used: 'Usado',
        noDescription: 'No hay descripción detallada.',
        noShipping: 'No se especificaron opciones de envío.',
        buyNowFor: 'Comprar Ahora por',
        currentBid: 'Oferta Actual',
        price: 'Precio',
        minBid: 'Puja mínima',
        yourBid: 'Monto de tu puja',
        bidTooLow: 'Tu puja debe ser al menos',
        bidSuccess: '¡Puja realizada con éxito!',
        bidExtended: 'Esta subasta se extendió 2 minutos porque estaba a punto de terminar.',
        ownItem: 'No puedes pujar en tu propio artículo.',
        bidCount: 'Ofertas totales',
        messageSeller: 'Enviar mensaje al vendedor',
        manageListing: 'Edítala o elimínala desde tu perfil de vendedor',
        closeChat: 'Cerrar chat',
        loginToMessage: 'Inicia sesión para escribirle al vendedor',
        ownItemMessage: 'No puedes enviarte mensajes sobre tu propio artículo.',
        viewInProfile: 'Ver todos los mensajes en tu perfil',
        ownItemBuy: 'No puedes comprar tu propio artículo.',
        outOfStock: 'Agotado',
        yourListingNotice: 'Esta es tu publicación, así que no puedes pujar ni comprarla.',
        itemNumber: 'Número de Artículo',
        returnPolicy: 'Política de Devoluciones',
        noReturnPolicy: 'Este vendedor no ha definido su propia política de devoluciones.',
        escrowProtection: 'Subasti retiene tu pago hasta que recibas el artículo. Si no es como se describió, puedes presentar un reclamo dentro de 48 horas de recibirlo.',
        howClaimsWork: 'Cómo funcionan los reclamos',
    };

    const currency = itemCurrency(item);
    // true / false once ended; null while it isn't known yet.
    const reserveMet = item.reserveMet;
    const images = item.images && item.images.length > 0 ? item.images : [PLACEHOLDER_IMG];
    // The video, if any, comes after the photos.
    const slides = images.length + (item.video ? 1 : 0);
    const slide = Math.min(currentImageIndex, slides - 1);
    const showingVideo = slide === images.length;

    const isOwn = !!user && user.id === item.sellerId;

    const handleAddToCart = () => {
        if(!user) { navigate('/login'); return; }
        if (isOwn) { alert(L.ownItemBuy); return; }
        addToCart(item.id, selectedQuantity);
    };

    const handleBuyNow = () => {
        if(!user) { navigate('/login'); return; }
        if (isOwn) { alert(L.ownItemBuy); return; }
        if (!addToCart(item.id, selectedQuantity)) return;
        navigate('/cart');
    };

    const handleSellerClick = (sellerId) => {
        navigate(`/seller/${sellerId}`);
    };
    
    const handleToggleFav = () => {
        if(!user) { navigate('/login'); return; }
        toggleFav(item.id);
    };

    const handleMessageSeller = async () => {
        if (!user) {
            navigate('/login');
            return;
        }
        if (user.id === item.sellerId) {
            alert(L.ownItemMessage);
            return;
        }
        setChatLoading(true);
        try {
            const thread = await getOrCreateThread({
                itemId: item.id,
                itemTitle: item.title,
                sellerId: item.sellerId,
                buyerId: user.id,
            });
            setChatThreadId(thread.id);
            setChatOpen(true);
        } finally {
            setChatLoading(false);
        }
    };

    const activeChatThread = buyerThreads.find(t => t.id === chatThreadId)
        || (chatThreadId ? { id: chatThreadId, itemTitle: item.title, messages: [], buyerId: user?.id, sellerId: item.sellerId } : null);

    const handlePlaceBid = async () => {
        if (bidding) return;
        if (!user) {
            navigate('/login');
            return;
        }
        if (user.id === item.sellerId) {
            setBidError(L.ownItem);
            return;
        }
        const amount = Number(bidAmount);
        if (!Number.isFinite(amount) || amount < minBid) {
            setBidError(`${L.bidTooLow} ${CRC(minBid, loc, currency)}`);
            return;
        }
        setBidding(true);
        try {
            const prevEndAt = item.endAt;
            const updated = await placeBid(item.id, amount, user.id);
            setBidError('');
            setBidAmountTouched(false);
            alert(updated.endAt > prevEndAt ? `${L.bidSuccess} ${L.bidExtended}` : L.bidSuccess);
        } catch (err) {
            setBidError(err.message === EMAIL_NOT_CONFIRMED ? emailNeededText(loc) : `${L.bidTooLow} ${CRC(minBid, loc, currency)}`);
        } finally {
            setBidding(false);
        }
    };

    return (
        <div>
            <button className="tap-target text-purple-600 font-semibold mb-4 inline-flex items-center" onClick={goBack}>
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
                {L.back}
            </button>
            <div className="grid md:grid-cols-5 gap-8 mb-8">
                {/* Image Gallery */}
                <div className="md:col-span-3">
                    <div className="item-hero group">
                        {showingVideo ? (
                            <video src={item.video} controls autoPlay playsInline preload="metadata" className="item-hero-img bg-black" aria-label={`${titleWithBrand(item, loc)} (video)`} />
                        ) : (
                            <ListingImage src={images[slide]} width={640} eager alt={titleWithBrand(item, loc)} className="item-hero-img" />
                        )}
                        {slides > 1 && (
                            <div className="absolute top-1/2 w-full flex justify-between px-2 -translate-y-1/2">
                                <button onClick={() => setCurrentImageIndex((slide - 1 + slides) % slides)} className="bg-black bg-opacity-30 text-white rounded-full p-2 hover:bg-opacity-50 transition-all" aria-label={loc === 'en' ? 'Previous photo' : 'Foto anterior'}>←</button>
                                <button onClick={() => setCurrentImageIndex((slide + 1) % slides)} className="bg-black bg-opacity-30 text-white rounded-full p-2 hover:bg-opacity-50 transition-all" aria-label={loc === 'en' ? 'Next photo' : 'Foto siguiente'}>→</button>
                            </div>
                        )}
                    </div>
                    <div className="flex gap-2 overflow-x-auto">
                        {images.map((img, index) => (
                            <ListingImage key={index} src={img} width={128} alt={`${titleWithBrand(item, loc)} (${index + 1}/${images.length})`} onClick={() => setCurrentImageIndex(index)} className={`w-20 h-20 flex-shrink-0 object-cover rounded-md cursor-pointer border-2 ${slide === index ? 'border-purple-600' : 'border-transparent hover:border-gray-300'}`} />
                        ))}
                        {item.video && (
                            <button type="button" onClick={() => setCurrentImageIndex(images.length)} aria-label={loc === 'en' ? 'Play video' : 'Ver video'} className={`w-20 h-20 flex-shrink-0 rounded-md border-2 bg-gray-900 text-white text-2xl ${showingVideo ? 'border-purple-600' : 'border-transparent hover:border-gray-300'}`}>{'\u25B6\uFE0E'}</button>
                        )}
                    </div>
                </div>

                {/* Product Info & Actions */}
                <div className="md:col-span-2">
                    <div className="bg-white p-6 rounded-lg shadow-md border border-gray-200">
                        {/* Below large screens the info column is narrow, so the Share and heart
                            buttons sit under the title and the title gets the full width. */}
                        <div className="flex flex-col gap-2 xl:flex-row xl:justify-between xl:items-start">
                            <div className="min-w-0">
                                <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 break-words">{titleWithBrand(item, loc)}</h1>
                                <p className="text-md text-gray-500 mt-1">{tCategory(item.category, loc)} {item.subCategory && <span>&gt; {tSubCategory(item.subCategory, loc)}</span>}</p>
                            </div>
                            <div className="flex items-center gap-1 xl:flex-shrink-0">
                            <ShareButton item={item} loc={loc} labelled />
                            <button onClick={handleToggleFav} className={`p-2 rounded-full transition-colors ${isFav(item.id) ? 'text-red-500' : 'text-gray-500 hover:text-red-500'}`} title={isFav(item.id) ? L.favRemove : L.favAdd}>
                                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill={isFav(item.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
                            </button>
                            </div>
                        </div>
                        
                        {item.category === VEHICLE_CATEGORY && <FitNotice item={item} loc={loc} />}

                        <EscrowPanel loc={loc} compact />

                        <div className="mt-6">
                            {item.saleType === 'auc' ? (
                                <div>
                                    {isFinished ? (
                                        <div className="bg-gray-100 p-4 rounded-lg text-center">
                                            <h3 className="text-lg font-bold text-gray-800">{L.auctionEnded}</h3>
                                            {reserveMet !== null && (
                                                <p className="mt-2">{!item.highestBidderId ? L.endedNoBids : reserveMet ? `${L.sold} ${CRC(item.currentBid, loc, currency)}` : L.reserveNotMet}</p>
                                            )}
                                        </div>
                                    ) : (
                                        <>
                                            <p className="text-sm text-gray-500">{L.currentBid}</p>
                                            <p className="text-4xl font-extrabold text-gray-900">{CRC(item.currentBid, loc, currency)}</p>
                                            <p className="text-xs text-gray-500 mt-1">{L.bidCount}: {item.bids || 0}</p>
                                            {isOwn ? (
                                                <div className="mt-4 bg-gray-100 p-4 rounded-lg text-center text-gray-700">{L.yourListingNotice}<button type="button" className="tap-target block mx-auto mt-2 text-purple-600 font-semibold hover:underline" onClick={() => navigate('/profile?tab=selling')}>{L.manageListing}</button></div>
                                            ) : (
                                            <div className="mt-4 space-y-2">
                                                <label className="block text-sm font-semibold text-gray-700">{L.yourBid}</label>
                                                <input
                                                    type="number"
                                                    value={bidAmount}
                                                    onChange={(e) => { setBidAmount(e.target.value); setBidAmountTouched(true); setBidError(''); }}
                                                    min={minBid}
                                                    step={currency === 'USD' ? '0.01' : '1000'}
                                                    className="w-full p-3 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500"
                                                />
                                                <p className="text-xs text-gray-500">{L.minBid}: <span className="font-semibold">{CRC(minBid, loc, currency)}</span></p>
                                                {bidError && <p className="text-sm text-red-500">{bidError}</p>}
                                                <button
                                                    type="button"
                                                    onClick={handlePlaceBid}
                                                    disabled={bidding}
                                                    className="w-full bg-indigo-500 text-white py-3 rounded-lg font-bold hover:bg-indigo-600 transition-colors disabled:opacity-60"
                                                >
                                                    {L.placeBid}
                                                </button>
                                                {item.buyNowPrice && (
                                                    <button className="w-full bg-purple-600 text-white py-3 rounded-lg font-bold hover:bg-purple-700 transition-colors" onClick={handleBuyNow}>{L.buyNowFor} {CRC(item.buyNowPrice, loc, currency)}</button>
                                                )}
                                            </div>
                                            )}
                                            <div className="mt-4 bg-gray-50 p-4 rounded-lg">
                                                <p className="font-semibold text-gray-700">{L.ends}</p>
                                                <CountdownTimer targetDate={item.endAt} loc={loc} />
                                            </div>
                                        </>
                                    )}
                                </div>
                            ) : (
                                <div>
                                    <p className="text-sm text-gray-500">{L.price}</p>
                                    <p className="text-4xl font-extrabold text-gray-900">{CRC(item.price * selectedQuantity, loc, currency)}</p>
                                    {currency === 'USD' && !isOwn && (
                                        <div className="mt-2 space-y-1">
                                            {usdRate && usdRate.rate && (
                                                <p className="text-sm text-gray-600">{L.approxColones} {CRC(toColones(item.price, usdRate.rate) * selectedQuantity, loc, 'CRC')} ({formatRate(usdRate.rate, loc)} {L.perDollar})</p>
                                            )}
                                            <ConversionWhy loc={loc} rate={usdRate && usdRate.rate} />
                                        </div>
                                    )}
                                    {item.quantity > 1 && !isOwn && (
                                        <div className="mt-4 flex items-center gap-2">
                                            <button onClick={() => setSelectedQuantity(q => Math.max(1, q - 1))} className="w-10 h-10 border rounded-md font-bold">-</button>
                                            <input type="number" value={selectedQuantity} onChange={(e) => setSelectedQuantity(Math.max(1, Math.min(item.quantity, Number(e.target.value) || 1)))} className="w-16 text-center border rounded-md h-10" />
                                            <button onClick={() => setSelectedQuantity(q => Math.min(item.quantity, q + 1))} className="w-10 h-10 border rounded-md font-bold">+</button>
                                        </div>
                                    )}
                                    {item.quantity <= 0 ? (
                                        <p className="mt-6 text-red-600 font-bold">{L.outOfStock}</p>
                                    ) : isOwn ? (
                                        <div className="mt-6 bg-gray-100 p-4 rounded-lg text-center text-gray-700">{L.yourListingNotice}<button type="button" className="tap-target block mx-auto mt-2 text-purple-600 font-semibold hover:underline" onClick={() => navigate('/profile?tab=selling')}>{L.manageListing}</button></div>
                                    ) : (
                                        <div className="mt-6 flex gap-4">
                                            <button className="flex-1 bg-purple-100 text-purple-700 py-3 rounded-lg font-bold hover:bg-purple-200" onClick={handleAddToCart}>{L.add}</button>
                                            <button className="flex-1 bg-purple-600 text-white py-3 rounded-lg font-bold hover:bg-purple-700" onClick={handleBuyNow}>{L.buyNow}</button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Seller Details — directly under the bid/buy box */}
                    {seller && (
                            <div className="bg-white p-6 rounded-lg shadow-md border border-gray-200 mt-4">
                                <p className="flex items-center gap-2 flex-wrap">
                                    <b>{L.soldBy}:</b>
                                    <Avatar name={displayName(seller)} src={seller.avatarUrl} size={28} />
                                    <button onClick={() => handleSellerClick(seller.id)} className="tap-target text-purple-600 hover:underline font-semibold">{displayName(seller)}</button>
                                    <BusinessBadge person={seller} loc={loc} />
                                    <IdVerifiedBadge person={seller} loc={loc} />
                                    {averageRating > 0 && (
                                        <span className="inline-flex items-center">
                                            <StarRating rating={averageRating} />
                                            <span className="text-xs text-gray-500 ml-1">({reviewCount})</span>
                                        </span>
                                    )}
                                </p>
                                <SellerFacts person={seller} loc={loc} className="mt-1" />
                                {user?.id !== item.sellerId && (
                                    <button
                                        type="button"
                                        onClick={handleMessageSeller}
                                        disabled={chatLoading}
                                        className="item-message-seller-btn mt-3"
                                    >
                                        {chatLoading ? '…' : L.messageSeller}
                                    </button>
                                )}
                                <div className="border-t mt-4 pt-4">
                                    <h4 className="font-bold text-sm text-gray-700 mb-1">{L.returnPolicy}</h4>
                                    {seller.returnPolicy ? (
                                        <p className="text-sm text-gray-600 whitespace-pre-line break-words">{seller.returnPolicy}</p>
                                    ) : (
                                        <p className="text-sm text-gray-600">
                                            {L.noReturnPolicy} {L.escrowProtection}{' '}
                                            <Link to="/help#help-esc-claim" className="text-purple-600 hover:underline">{L.howClaimsWork}</Link>
                                        </p>
                                    )}
                                </div>
                                {user?.id !== item.sellerId && (
                                    <div className="border-t mt-4 pt-3">
                                        <ReportButton key={item.id} targetType="item" targetId={item.id} loc={loc} />
                                    </div>
                                )}
                            </div>
                        )}
                </div>
            </div>

            {/* Details Section */}
            <div className="bg-white p-6 rounded-lg shadow-md border border-gray-200 text-base">
                <h3 className="font-bold text-xl mb-3">{L.details}</h3>
                <p className="mb-1"><b>{L.itemNumber}:</b> <span>{item.itemNumber}</span></p>
                <p className="mb-1"><b>{L.sale}:</b> <span className="capitalize">{item.saleType==='auc'?L.auc:L.buy}</span></p>
                <p className="mb-1"><b>{L.condition}:</b> <span>{formatCondition(item.condition, loc, item.conditionDetail, item.usedCondition)}</span></p>
                {item.saleType === 'buy' && item.quantity > 1 && <p className="mb-1"><b>{L.quantity}:</b> {item.quantity}</p>}
                <p className="mb-1"><b>{L.acceptedPayments}:</b> {acceptedMethods(item).map((m) => paymentMethodLabel(m, loc)).join(' · ')}</p>
                {attributeFields.map((field) => {
                    const value = item.attributes?.[field.key];
                    if (!value) return null;
                    const display = field.type === 'select' ? optionLabel(field, value, loc) : value;
                    return (
                        <p className="mb-1" key={field.key}><b>{fieldLabel(field, loc)}:</b> <span>{display}</span></p>
                    );
                })}
                <p className="mt-3 text-gray-600">{item.description || L.noDescription}</p>
                {item.category === VEHICLE_CATEGORY && <FitmentList item={item} loc={loc} />}
                <div className="border-t mt-4 pt-4">
                    <h4 className="font-bold text-lg mb-2">{L.shipping}</h4>
                    <ul className="list-disc list-inside text-gray-600">
                        {item.shippingShip && <li>{L.ship} {item.shippingCost > 0 ? `(${CRC(item.shippingCost, loc, currency)})` : ''}</li>}
                        {item.shippingLocal && <li>{L.localPickup}</li>}
                        {!item.shippingShip && !item.shippingLocal && <li>{L.noShipping}</li>}
                    </ul>
                </div>
            </div>

            {chatOpen && user && activeChatThread && (
                <div className="item-chat-box">
                    <div className="item-chat-box-header">
                        <h3 className="font-bold text-gray-800">{L.messageSeller}</h3>
                        <div className="item-chat-box-actions">
                            <button
                                type="button"
                                onClick={() => navigate('/profile?tab=messages')}
                                className="text-sm text-purple-600 hover:underline"
                            >
                                {L.viewInProfile}
                            </button>
                            <button
                                type="button"
                                onClick={() => setChatOpen(false)}
                                className="item-chat-close"
                                aria-label={L.closeChat}
                            >
                                ×
                            </button>
                        </div>
                    </div>
                    <ChatPanel
                        loc={loc}
                        user={user}
                        users={users}
                        threads={[activeChatThread]}
                        role="buyer"
                        activeThreadId={chatThreadId}
                        onSelectThread={setChatThreadId}
                        compact
                        userEmail={user.email}
                    />
                </div>
            )}
        </div>
    );
};

export default ItemViewPage;