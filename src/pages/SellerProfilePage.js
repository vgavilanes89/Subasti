import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useItems } from '../context/ItemsContext';
import { useCatalog } from '../lib/useCatalog';
import { StarRating } from '../components/Shared';
import { useReviews } from '../lib/useReviews';
import { removeReview } from '../api/reviews';
import ProductCard from '../components/ProductCard';
import Avatar from '../components/Avatar';
import ReportButton from '../components/ReportButton';
import { IdVerifiedBadge, SellerFacts } from '../components/SellerTrust';
import BusinessBadge from '../components/BusinessBadge';
import { displayName } from '../data/business';
import NotFoundPage from './NotFoundPage';
import { usePageMeta } from '../lib/usePageMeta';
import { pageTitle } from '../data/pageMeta';

const SellerProfilePage = ({ loc }) => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { user, users, ensureUserLoaded } = useAuth();
    const { isFav, toggleFav } = useItems();
    // Only what can still be bought, as on the home page, a page at a time.
    const [search, setSearch] = useState('');
    const { results: sellerItems, total: sellerTotal, loading: listingsLoading, hasMore, loadingMore, loadMore } = useCatalog({ seller: id, q: search });

    const seller = users[id];
    const business = seller?.business || null;

    // Which id came back empty, so "not found" only shows once we know.
    const [missingId, setMissingId] = useState(null);
    useEffect(() => {
        if (!id || users[id]) return undefined;
        let cancelled = false;
        ensureUserLoaded(id).then((profile) => { if (!cancelled && !profile) setMissingId(id); });
        return () => { cancelled = true; };
    }, [id, users, ensureUserLoaded]);

    usePageMeta(seller ? { title: pageTitle(displayName(seller)) } : null);
    const L = loc === 'en' ? {
        title: "'s Profile",
        listings: "'s Listings",
        noListings: "This seller has no active listings.",
        noMatches: 'Nothing here matches your search.',
        searchPlaceholder: 'Search this shop…',
        registeredAs: 'Registered as',
        website: 'Website',
        phone: 'Phone',
        businessListings: 'Everything sold by',
        back: "Back",
        reviewsTitle: "Seller Reviews",
        reviewsFrom: "from",
        reviews: "reviews",
        review: "review",
        anonymous: "Anonymous",
        noReviews: "No reviews yet.",
        remove: "Remove review",
        confirmRemove: "Remove this review for everyone?",
        removeFailed: "Could not remove the review.",
        asSeller: "As a seller",
        asBuyerLabel: "As a buyer",
        buyerReviewsTitle: "Reviews as a Buyer",
    } : {
        title: "Perfil de",
        listings: "Artículos de",
        noListings: "Este vendedor no tiene artículos activos.",
        noMatches: 'Nada aquí coincide con tu búsqueda.',
        searchPlaceholder: 'Buscar en esta tienda…',
        registeredAs: 'Inscrita como',
        website: 'Sitio web',
        phone: 'Teléfono',
        businessListings: 'Todo lo que vende',
        back: "Atrás",
        reviewsTitle: "Reseñas del Vendedor",
        reviewsFrom: "de",
        reviews: "reseñas",
        review: "reseña",
        anonymous: "Anónimo",
        noReviews: "Aún no hay reseñas.",
        remove: "Quitar reseña",
        confirmRemove: "¿Quitar esta reseña para todos?",
        removeFailed: "No se pudo quitar la reseña.",
        asSeller: "Como vendedor",
        asBuyerLabel: "Como comprador",
        buyerReviewsTitle: "Reseñas como Comprador",
    };

    const { reviews, count, average, loaded, reload } = useReviews(id, 'seller');
    const asBuyer = useReviews(id, 'buyer');

    const handleRemoveReview = async (reviewId) => {
        if (!window.confirm(L.confirmRemove)) return;
        try {
            await removeReview(reviewId);
            reload();
            asBuyer.reload();
        } catch {
            alert(L.removeFailed);
        }
    };

    const handleOpen = (itemId) => {
        navigate(`/item/${itemId}`);
    };

    if (!seller) {
        return missingId === id
            ? <NotFoundPage loc={loc} kind="seller" />
            : <div className="bg-white p-8 rounded-lg shadow-md border text-center text-gray-500">{loc === 'en' ? 'Loading…' : 'Cargando…'}</div>;
    }

    const ratingLine = (label, value, total) => total > 0 && (
        <div className="flex items-center flex-wrap gap-2 mt-2">
            <span className="text-sm font-semibold text-gray-700">{label}:</span>
            <StarRating rating={value} />
            <span className="text-gray-600">({value.toFixed(1)} {L.reviewsFrom} {total} {total === 1 ? L.review : L.reviews})</span>
        </div>
    );

    const renderReview = (review) => (
        <div key={review.id} className="border-b pb-4">
            <div className="flex items-center flex-wrap gap-2 mb-1">
                <StarRating rating={review.rating} />
                <p className="font-bold">{review.from || L.anonymous}</p>
                <p className="text-xs text-gray-500">
                    {new Date(review.createdAt).toLocaleDateString(loc === 'en' ? 'en-US' : 'es-CR', { month: 'short', day: 'numeric', year: 'numeric' })}
                    {review.itemTitle ? ` · ${review.itemTitle}` : ''}
                </p>
            </div>
            {review.comment && <p className="text-gray-600 break-words">{review.comment}</p>}
            {user?.isAdmin && (
                <button type="button" className="tap-target text-xs text-red-700 hover:underline mt-1" onClick={() => handleRemoveReview(review.id)}>{L.remove}</button>
            )}
        </div>
    );

    return (
        <div>
            <button className="text-purple-600 font-semibold mb-4 inline-flex items-center" onClick={() => navigate('/')}>
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                {L.back}
            </button>
            <div className="bg-white p-6 rounded-lg shadow-md border mb-6">
                <div className="flex items-center gap-4">
                    <Avatar name={displayName(seller)} src={seller.avatarUrl} size={72} />
                    <div className="min-w-0">
                        <h1 className="text-3xl font-bold break-words">{business ? business.name : (loc === 'en' ? `${seller.profileName}${L.title}` : `${L.title} ${seller.profileName}`)}</h1>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                            {business && <BusinessBadge person={seller} loc={loc} />}
                            <IdVerifiedBadge person={seller} loc={loc} />
                        </div>
                        <SellerFacts person={seller} loc={loc} className="mt-1" />
                    </div>
                </div>
                {business && (
                    <div className="mt-3 space-y-1">
                        {business.description && <p className="text-gray-700 whitespace-pre-line break-words">{business.description}</p>}
                        <p className="text-sm text-gray-500">{L.registeredAs}: {business.legalName} · {business.cedulaJuridica}</p>
                        {(business.website || business.phone) && (
                            <p className="text-sm text-gray-700 break-words">
                                {business.website && <>{L.website}: <a href={business.website} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-purple-600 hover:underline">{business.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a></>}
                                {business.website && business.phone && ' · '}
                                {business.phone && <>{L.phone}: <a href={`tel:${business.phone.replace(/[^+\d]/g, '')}`} className="text-purple-600 hover:underline">{business.phone}</a></>}
                            </p>
                        )}
                    </div>
                )}
                {ratingLine(L.asSeller, average, count)}
                {ratingLine(L.asBuyerLabel, asBuyer.average, asBuyer.count)}
                <p className="text-gray-500 mt-1">{`${seller.city}, ${seller.province}`}</p>
                {user?.id !== seller.id && !seller.isAdmin && (
                    <div className="mt-3">
                        <ReportButton key={seller.id} targetType="user" targetId={seller.id} loc={loc} />
                    </div>
                )}
            </div>
            
            <div className="bg-white p-6 rounded-lg shadow-md border mb-6">
                <h2 className="text-2xl font-bold mb-4">{L.reviewsTitle}</h2>
                <div className="space-y-4">
                    {reviews.map(renderReview)}
                    {loaded && reviews.length === 0 && <p className="text-gray-500">{L.noReviews}</p>}
                </div>
            </div>

            {asBuyer.count > 0 && (
                <div className="bg-white p-6 rounded-lg shadow-md border mb-6">
                    <h2 className="text-2xl font-bold mb-4">{L.buyerReviewsTitle}</h2>
                    <div className="space-y-4">{asBuyer.reviews.map(renderReview)}</div>
                </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="text-2xl font-bold">{business ? `${L.businessListings} ${business.name}` : (loc === 'en' ? `${seller.profileName}${L.listings}` : `${L.listings} ${seller.profileName}`)} ({sellerTotal})</h2>
                {(business || search) && (
                    <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={L.searchPlaceholder} aria-label={L.searchPlaceholder} className="w-full sm:w-64 p-2 border border-gray-300 rounded-lg text-sm focus:ring-purple-500 focus:border-purple-500" />
                )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                {sellerItems.length > 0 ? (
                    sellerItems.map(it => <ProductCard key={it.id} it={it} onOpen={handleOpen} loc={loc} isFav={isFav} onToggleFav={toggleFav} />)
                ) : (
                    <div className="col-span-full text-center text-gray-500 py-16">
                        <h3 className="text-xl font-semibold">{listingsLoading ? (loc === 'en' ? 'Loading…' : 'Cargando…') : (search.trim() ? L.noMatches : L.noListings)}</h3>
                    </div>
                )}
            </div>
            {hasMore && (
                <div className="text-center mt-6">
                    <button type="button" onClick={loadMore} disabled={loadingMore} className="bg-white border border-gray-300 text-gray-800 py-2 px-6 rounded-lg font-semibold hover:bg-gray-50 transition-colors disabled:opacity-60">
                        {loadingMore ? (loc === 'en' ? 'Loading…' : 'Cargando…') : (loc === 'en' ? 'Load more' : 'Ver más')}
                    </button>
                </div>
            )}
        </div>
    );
}

export default SellerProfilePage;