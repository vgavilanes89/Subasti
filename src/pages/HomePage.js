import React, { useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useItems } from '../context/ItemsContext';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useHomeFilters } from '../context/HomeFilterContext';
import { PLACEHOLDER_IMG, CRC, CountdownTimer, itemCurrency } from '../components/Shared';
import ShareButton from '../components/ShareButton';
import VehicleFilter from '../components/VehicleFilter';
import FitBadge, { fitCardClass } from '../components/FitBadge';
import { useGarage } from '../context/GarageContext';
import { VEHICLE_CATEGORY, bestFit } from '../data/vehicles';
import { tCategory, tSubCategory, formatCondition } from '../data/i18n';
import { useCatalog } from '../lib/useCatalog';
import { titleWithBrand } from '../lib/itemTitle';
import EscrowPanel from '../components/EscrowPanel';
import CategoryTree from '../components/CategoryTree';
import CardScroller from '../components/CardScroller';
import PopularCategories from '../components/PopularCategories';

// Most popular first: the links under the search bar show as many of these as
// fit on one line, then any other category in its usual order.
const QUICK_LINK_ORDER = ['Electrónicos', 'Hogar', 'Deportes', 'Ropa de Mujer', 'Ropa de Hombre', 'Calzado', 'Vehículos', 'Joyería', 'Relojes', 'Salud y Belleza', 'Accesorios de Moda', 'Bolsos y Equipaje', 'Juguetes y Bebés', 'Mascotas', 'Ropa Infantil'];

const HomePage = ({ loc, categories }) => {
  // Use global state from Contexts
  const { isFav, toggleFav } = useItems();
  const { addToCart } = useCart();
  const { user } = useAuth();
  
  // Use React Router for navigation
  const navigate = useNavigate();
  const { q, setQ, cat, setCat, subCat, sort, setSort, vehicle } = useHomeFilters();
  const { vehicles: garage } = useGarage();
  // Which of the person's vehicles a part fits, to make it stand out.
  const fitFor = (it) => (it.fitments || it.fitsAll ? bestFit(it, garage) : null);

  // Localization strings
  const L = loc === 'en' ? { 
    newest: 'Newest', 
    pAsc: 'Price: Low→High', 
    pDesc: 'Price: High→Low', 
    add: 'Add to cart', 
    all: 'All', 
    none: 'No items match your filters.', 
    fav: 'Favorite', 
    placeBid: 'Place Bid', 
    buyNow: 'Buy Now', 
    favAdd: 'Add to favorites', 
    favRemove: 'Remove from favorites',
    adjustFilters: 'Try adjusting your search filters.',
    shipping: 'shipping',
    auction: 'AUCTION',
    buyNowBadge: 'BUY NOW',
    allCategories: 'All',
    titleAsc: 'Title: A→Z',
    titleDesc: 'Title: Z→A',
    endingSoon: 'Ending soon',
    mostBids: 'Most bids',
    auctionsFirst: 'Auctions first',
    buyFirst: 'Buy now first',
    outOfStock: 'Out of stock',
    yourListing: 'Your listing',
    loading: 'Loading…',
    loadError: 'Could not load the listings. Check your connection and try again.',
    loadMore: 'Load more',
    shownCount: (shown, all) => `Showing ${shown} of ${all}`,
  } : {
    newest: 'Más recientes', 
    pAsc: 'Precio: menor→mayor', 
    pDesc: 'Precio: mayor→menor', 
    add: 'Agregar al carrito', 
    all: 'Todos', 
    none: 'No hay artículos que coincidan con tus filtros.', 
    fav: 'Favorito', 
    placeBid: 'Hacer Puja', 
    buyNow: 'Comprar Ahora', 
    favAdd: 'Agregar a favoritos', 
    favRemove: 'Quitar de favoritos',
    adjustFilters: 'Intenta ajustar tus filtros de búsqueda.',
    shipping: 'envío',
    auction: 'SUBASTA',
    buyNowBadge: 'COMPRA',
    allCategories: 'Todos',
    titleAsc: 'Título: A→Z',
    titleDesc: 'Título: Z→A',
    endingSoon: 'Termina pronto',
    mostBids: 'Más ofertas',
    auctionsFirst: 'Subastas primero',
    buyFirst: 'Compra primero',
    outOfStock: 'Agotado',
    yourListing: 'Tu publicación',
    loading: 'Cargando…',
    loadError: 'No se pudieron cargar los artículos. Revisa tu conexión e intenta de nuevo.',
    loadMore: 'Ver más',
    shownCount: (shown, all) => `Mostrando ${shown} de ${all}`,
  };

  const allCats = useMemo(() => ['*', ...Object.keys(categories)], [categories]);

  // The server searches, filters and sorts, and sends a page at a time.
  const { results: showing, total, loading, loadingMore, hasMore, error, loadMore } = useCatalog({ q, cat, subCat, sort, vehicle: cat === VEHICLE_CATEGORY ? vehicle : undefined });

  // The links under the search bar, most popular first. On wider screens only
  // the ones that fit on one line show (CSS); on phones the line scrolls.
  const categoryKeys = useMemo(() => [
    ...QUICK_LINK_ORDER.filter(key => categories[key]),
    ...Object.keys(categories).filter(key => !QUICK_LINK_ORDER.includes(key)),
  ], [categories]);

  const categoryLinkClass = (value) =>
    `transition-colors ${cat === value ? 'text-purple-600 font-semibold' : 'text-gray-600 hover:text-purple-600'}`;

  // Logs the term for admin analytics (top and zero-result searches), once the
  // results are in and the person has paused typing.
  // Picking a category card shows its listings: filter, then bring the
  // results into view (the cards sit above the filters).
  const filtersRef = useRef(null);
  const pickCategory = (key) => {
    setCat(cat === key ? '*' : key);
    const el = filtersRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.6) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const lastLogged = useRef('');
  useEffect(() => {
    const trimmed = (q ?? '').trim();
    if (!trimmed || loading || lastLogged.current === trimmed) return undefined;
    const timer = setTimeout(() => {
      lastLogged.current = trimmed;
      fetch('/api/search/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed, resultCount: total }),
      }).catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [q, loading, total]);

  // Handlers
  const handleBuyNow = (id) => {
    if (!user) { navigate('/login'); return; }
    if (!addToCart(id, 1)) return;
    navigate('/cart');
  };

  const handleOpen = (id) => navigate(`/item/${id}`);

  const handleToggleFav = (e, id) => {
      e.stopPropagation();
      if(!user) { navigate('/login'); return; }
      toggleFav(id);
  };

  const handleAddToCart = (e, id) => {
      // e.stopPropagation() prevents clicking the card itself (which opens details)
      if (e) e.stopPropagation(); 
      addToCart(id);
  };

  const handleBidClick = (e, id) => {
      if (e) e.stopPropagation();
      handleOpen(id);
  };

  // Internal Component for this page
  const ProductCard = ({ it }) => (
    <div className={`bg-white border border-gray-200 rounded-lg shadow-sm hover:shadow-lg transition-shadow duration-300 flex flex-col group cursor-pointer ${fitCardClass(fitFor(it))}`} onClick={() => handleOpen(it.id)}>
      <div className="relative">
        <img src={it.image || PLACEHOLDER_IMG} alt={titleWithBrand(it, loc)} className="w-full h-48 object-cover rounded-t-lg" />
        
        {/* Type Badge */}
        {it.saleType === 'auc' ? (
          <span className="absolute top-2 left-2 bg-indigo-500 text-white text-xs font-bold px-2 py-1 rounded-full">{L.auction}</span>
        ) : (
          <span className="absolute top-2 left-2 bg-purple-600 text-white text-xs font-bold px-2 py-1 rounded-full">{L.buyNowBadge}</span>
        )}

        <ShareButton item={it} loc={loc} className="absolute top-12 right-2" />
        <FitBadge item={it} loc={loc} className="absolute bottom-2 left-2" />

        {/* Favorite Button */}
        <button onClick={(e) => handleToggleFav(e, it.id)} className="absolute top-2 right-2 bg-white/70 backdrop-blur-sm p-1.5 rounded-full text-gray-600 hover:text-red-500 hover:bg-white transition-all" title={isFav(it.id) ? L.favRemove : L.favAdd}>
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill={isFav(it.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={isFav(it.id) ? 'text-red-500' : ''}>
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
          </svg>
        </button>
      </div>

      <div className="p-4 flex flex-col flex-grow">
        <h3 className="text-sm text-gray-500 mb-1">{tCategory(it.category, loc)} {it.subCategory && <span className="text-gray-400">&gt; {tSubCategory(it.subCategory, loc)}</span>}</h3>
        <div className="flex-grow">
          <h2 className="text-md font-bold text-gray-800 group-hover:text-purple-700 transition-colors">{titleWithBrand(it, loc)}</h2>
          <p className="text-xs text-gray-500 mt-1">{formatCondition(it.condition, loc, it.conditionDetail, it.usedCondition)}</p>
        </div>
        <div className="mt-4">
          {it.saleType === 'auc' ? (
            <div>
              <p className="text-xs text-gray-500">{loc === 'en' ? 'Current Bid' : 'Oferta Actual'}</p>
              <p className="text-xl font-black text-gray-900">{CRC(it.currentBid, loc, itemCurrency(it))}</p>
              {it.shippingShip && it.shippingCost > 0 && <p className="text-xs text-gray-500">+ {CRC(it.shippingCost, loc, itemCurrency(it))} {L.shipping}</p>}
              {it.buyNowPrice && <p className="text-xs text-gray-500 mt-1">{L.buyNow}: {CRC(it.buyNowPrice, loc, itemCurrency(it))}</p>}
              <div className="mt-2">
                <CountdownTimer targetDate={it.endAt} loc={loc} />
              </div>
            </div>
          ) : (
            <div>
              <p className="text-xs text-gray-500">{loc === 'en' ? 'Price' : 'Precio'}</p>
              <p className="text-xl font-black text-gray-900">{CRC(it.price, loc, itemCurrency(it))}</p>
              {it.shippingShip && it.shippingCost > 0 && <p className="text-xs text-gray-500">+ {CRC(it.shippingCost, loc, itemCurrency(it))} {L.shipping}</p>}
            </div>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="p-4 pt-0">
        {user && it.sellerId === user.id ? (
          <p className="text-center text-sm font-semibold text-gray-500 py-2">{L.yourListing}</p>
        ) : it.saleType === 'auc' ? (
          <div className="flex items-stretch gap-2">
            <button className="flex-1 min-w-0 px-1 text-sm leading-tight bg-indigo-100 text-indigo-700 py-2 rounded-lg font-semibold hover:bg-indigo-200 transition-colors" onClick={(e) => handleBidClick(e, it.id)}>
              {L.placeBid}
            </button>
            {it.buyNowPrice && (
              <button className="flex-1 min-w-0 px-1 text-sm leading-tight bg-indigo-500 text-white py-2 rounded-lg font-semibold hover:bg-indigo-600 transition-colors" onClick={(e) => { e.stopPropagation(); handleBuyNow(it.id); }}>
                {L.buyNow}
              </button>
            )}
          </div>
        ) : it.quantity <= 0 ? (
          <p className="text-center text-sm font-semibold text-red-600 py-2">{L.outOfStock}</p>
        ) : (
          <div className="flex items-stretch gap-2">
            <button className="flex-1 min-w-0 px-1 text-sm leading-tight bg-purple-100 text-purple-700 py-2 rounded-lg font-semibold hover:bg-purple-200 transition-colors" onClick={(e) => handleAddToCart(e, it.id)}>
              {L.add}
            </button>
            <button className="flex-1 min-w-0 px-1 text-sm leading-tight bg-purple-600 text-white py-2 rounded-lg font-semibold hover:bg-purple-700 transition-colors" onClick={(e) => { e.stopPropagation(); handleBuyNow(it.id); }}>
              {L.buyNow}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <h1 className="sr-only">{loc === 'en' ? 'Subasti: auctions and marketplace in Costa Rica' : 'Subasti: subastas y mercado en Costa Rica'}</h1>
      <EscrowPanel loc={loc} />
      <PopularCategories loc={loc} categories={categories} active={cat} onPick={pickCategory} />
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 items-start">
        <aside className="hidden lg:block">
          <CategoryTree categories={categories} loc={loc} />
        </aside>
        <div className="space-y-6 min-w-0">
      {/* Filter Bar */}
      <div ref={filtersRef} className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm scroll-mt-24">
        <div className="home-filter-bar">
          <input 
            className="home-filter-search border-gray-300 rounded-lg shadow-sm focus:ring-purple-500 focus:border-purple-500 p-2.5 border" 
            placeholder={loc === 'en' ? 'Search items…' : 'Buscar artículos…'} 
            value={q} 
            onChange={e => setQ(e.target.value)} 
          />
          <select 
            className="home-filter-category border-gray-300 rounded-lg shadow-sm focus:ring-purple-500 focus:border-purple-500 p-2.5 border text-sm" 
            value={cat} 
            onChange={e => setCat(e.target.value)}
          >
            {allCats.map(c => (
              <option key={c} value={c}>{c === '*' ? (loc === 'en' ? 'All Categories' : 'Todas las Categorías') : tCategory(c, loc)}</option>
            ))}
          </select>
          <select 
            className="home-filter-sort border-gray-300 rounded-lg shadow-sm focus:ring-purple-500 focus:border-purple-500 p-2.5 border text-sm" 
            value={sort} 
            onChange={e => setSort(e.target.value)}
          >
            <option value="newest">{L.newest}</option>
            <option value="pAsc">{L.pAsc}</option>
            <option value="pDesc">{L.pDesc}</option>
            <option value="titleAsc">{L.titleAsc}</option>
            <option value="titleDesc">{L.titleDesc}</option>
            <option value="endingSoon">{L.endingSoon}</option>
            <option value="mostBids">{L.mostBids}</option>
            <option value="auctionsFirst">{L.auctionsFirst}</option>
            <option value="buyFirst">{L.buyFirst}</option>
          </select>
        </div>
        <nav className="home-category-links mt-3 pt-3 border-t border-gray-100" aria-label={loc === 'en' ? 'Browse by category' : 'Explorar por categoría'}>
          <div className="home-category-links-inner">
            <button type="button" onClick={() => setCat('*')} className={categoryLinkClass('*')}>
              {L.allCategories}
            </button>
            {categoryKeys.map((key) => (
              <button type="button" key={key} onClick={() => setCat(key)} className={categoryLinkClass(key)}>
                {tCategory(key, loc)}
              </button>
            ))}
          </div>
        </nav>
      </div>

      {cat === VEHICLE_CATEGORY && <VehicleFilter loc={loc} />}

      {/* Grid */}
      <CardScroller>
        <div className="home-card-grid">
          {showing.map(it => <ProductCard key={it.id} it={it} />)}
          {showing.length === 0 && (
            <div className="col-span-full text-center text-gray-500 py-16">
              {loading ? <p>{L.loading}</p> : error ? <p>{L.loadError}</p> : (
                <>
                  <h3 className="text-xl font-semibold">{L.none}</h3>
                  <p>{L.adjustFilters}</p>
                </>
              )}
            </div>
          )}
        </div>
      </CardScroller>

      {showing.length > 0 && (
        <div className="text-center space-y-3">
          <p className="text-sm text-gray-500">{L.shownCount(showing.length, total)}</p>
          {hasMore && (
            <button type="button" onClick={loadMore} disabled={loadingMore} className="bg-white border border-gray-300 text-gray-800 py-2 px-6 rounded-lg font-semibold hover:bg-gray-50 transition-colors disabled:opacity-60">
              {loadingMore ? L.loading : L.loadMore}
            </button>
          )}
          {error && <p className="text-sm text-red-600">{L.loadError}</p>}
        </div>
      )}
        </div>
      </div>
    </div>
  );
}

export default HomePage;