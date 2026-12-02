import React, { useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useItems } from '../context/ItemsContext';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useHomeFilters } from '../context/HomeFilterContext';
import { PLACEHOLDER_IMG, CRC, CountdownTimer, itemCurrency } from '../components/Shared';
import ShareButton from '../components/ShareButton';
import { tCategory, tSubCategory, formatCondition } from '../data/i18n';
import { normalizeSearch } from '../lib/search';
import EscrowPanel from '../components/EscrowPanel';
import CategoryTree from '../components/CategoryTree';
import CardScroller from '../components/CardScroller';
import { isAvailable } from '../lib/availability';

const getItemPrice = (item) =>
  item.saleType === 'auc' ? (item.currentBid ?? item.price ?? 0) : (item.price ?? 0);

const sortItems = (list, sortKey, itemOrder, locale) => {
  const sorted = [...list];
  const localeTag = locale === 'en' ? 'en' : 'es';

  switch (sortKey) {
    case 'pAsc':
      return sorted.sort((a, b) => getItemPrice(a) - getItemPrice(b));
    case 'pDesc':
      return sorted.sort((a, b) => getItemPrice(b) - getItemPrice(a));
    case 'titleAsc':
      return sorted.sort((a, b) => a.title.localeCompare(b.title, localeTag, { sensitivity: 'base' }));
    case 'titleDesc':
      return sorted.sort((a, b) => b.title.localeCompare(a.title, localeTag, { sensitivity: 'base' }));
    case 'endingSoon':
      return sorted.sort((a, b) => {
        if (a.saleType !== 'auc' && b.saleType !== 'auc') return 0;
        if (a.saleType !== 'auc') return 1;
        if (b.saleType !== 'auc') return -1;
        return (a.endAt ?? 0) - (b.endAt ?? 0);
      });
    case 'mostBids':
      return sorted.sort((a, b) => (b.bids ?? 0) - (a.bids ?? 0));
    case 'auctionsFirst':
      return sorted.sort((a, b) => {
        if (a.saleType === b.saleType) return (itemOrder.get(a.id) ?? 0) - (itemOrder.get(b.id) ?? 0);
        return a.saleType === 'auc' ? -1 : 1;
      });
    case 'buyFirst':
      return sorted.sort((a, b) => {
        if (a.saleType === b.saleType) return (itemOrder.get(a.id) ?? 0) - (itemOrder.get(b.id) ?? 0);
        return a.saleType === 'buy' ? -1 : 1;
      });
    case 'newest':
    default:
      return sorted.sort((a, b) => (itemOrder.get(a.id) ?? 0) - (itemOrder.get(b.id) ?? 0));
  }
};

const HomePage = ({ loc, categories }) => {
  // Use global state from Contexts
  const { items, isFav, toggleFav } = useItems();
  const { addToCart } = useCart();
  const { user } = useAuth();
  
  // Use React Router for navigation
  const navigate = useNavigate();
  const { q, setQ, cat, setCat, subCat, sort, setSort } = useHomeFilters();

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
  };

  const allCats = useMemo(() => ['*', ...Object.keys(categories)], [categories]);

  // Filter out ended auctions and sold-out buy-now listings
  const activeItems = useMemo(() => {
    const now = new Date().getTime();
    return items.filter(item => isAvailable(item, now));
  }, [items]);

  const categoryKeys = useMemo(() => Object.keys(categories), [categories]);

  const categoryLinkClass = (value) =>
    `transition-colors ${cat === value ? 'text-purple-600 font-semibold' : 'text-gray-600 hover:text-purple-600'}`;

  const itemOrder = useMemo(() => new Map(items.map((item, index) => [item.id, index])), [items]);

  // Apply search and category filters
  const filtered = activeItems.filter(i => {
    const qq = normalizeSearch((q ?? '').trim());
    const mq = !qq || normalizeSearch(`${i.title} ${i.category} ${i.subCategory || ''}`).includes(qq);
    const mc = cat === '*' || i.category === cat;
    const msc = subCat === '*' || i.subCategory === subCat;
    return mq && mc && msc;
  });

  // Search itself is instant client-side filtering above — this just logs
  // the term for admin analytics (top/zero-result searches), debounced so
  // it fires once after the user stops typing rather than per keystroke.
  useEffect(() => {
    const trimmed = (q ?? '').trim();
    if (!trimmed) return;
    const qq = normalizeSearch(trimmed);
    const resultCount = activeItems.filter(i =>
      normalizeSearch(`${i.title} ${i.category} ${i.subCategory || ''}`).includes(qq)
    ).length;
    const timer = setTimeout(() => {
      fetch('/api/search/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed, resultCount }),
      }).catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  // Apply sorting
  const showing = useMemo(
    () => sortItems(filtered, sort, itemOrder, loc),
    [filtered, sort, itemOrder, loc]
  );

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
    <div className="bg-white border border-gray-200 rounded-lg shadow-sm hover:shadow-lg transition-shadow duration-300 flex flex-col group cursor-pointer" onClick={() => handleOpen(it.id)}>
      <div className="relative">
        <img src={it.image || PLACEHOLDER_IMG} alt={it.title} className="w-full h-48 object-cover rounded-t-lg" />
        
        {/* Type Badge */}
        {it.saleType === 'auc' ? (
          <span className="absolute top-2 left-2 bg-indigo-500 text-white text-xs font-bold px-2 py-1 rounded-full">{L.auction}</span>
        ) : (
          <span className="absolute top-2 left-2 bg-purple-600 text-white text-xs font-bold px-2 py-1 rounded-full">{L.buyNowBadge}</span>
        )}

        <ShareButton item={it} loc={loc} className="absolute top-12 right-2" />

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
          <h2 className="text-md font-bold text-gray-800 group-hover:text-purple-700 transition-colors">{it.title}</h2>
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
          <div className="flex items-center gap-2">
            <button className="w-full bg-indigo-100 text-indigo-700 py-2 rounded-lg font-semibold hover:bg-indigo-200 transition-colors" onClick={(e) => handleBidClick(e, it.id)}>
              {L.placeBid}
            </button>
            {it.buyNowPrice && (
              <button className="w-full bg-indigo-500 text-white py-2 rounded-lg font-semibold hover:bg-indigo-600 transition-colors" onClick={(e) => { e.stopPropagation(); handleBuyNow(it.id); }}>
                {L.buyNow}
              </button>
            )}
          </div>
        ) : it.quantity <= 0 ? (
          <p className="text-center text-sm font-semibold text-red-600 py-2">{L.outOfStock}</p>
        ) : (
          <div className="flex items-center gap-2">
            <button className="w-full bg-purple-100 text-purple-700 py-2 rounded-lg font-semibold hover:bg-purple-200 transition-colors" onClick={(e) => handleAddToCart(e, it.id)}>
              {L.add}
            </button>
            <button className="w-full bg-purple-600 text-white py-2 rounded-lg font-semibold hover:bg-purple-700 transition-colors" onClick={(e) => { e.stopPropagation(); handleBuyNow(it.id); }}>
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
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 items-start">
        <aside className="hidden lg:block">
          <CategoryTree categories={categories} loc={loc} />
        </aside>
        <div className="space-y-6 min-w-0">
      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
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

      {/* Grid */}
      <CardScroller>
        <div className="home-card-grid">
          {showing.map(it => <ProductCard key={it.id} it={it} />)}
          {showing.length === 0 && (
            <div className="col-span-full text-center text-gray-500 py-16">
              <h3 className="text-xl font-semibold">{L.none}</h3>
              <p>{L.adjustFilters}</p>
            </div>
          )}
        </div>
      </CardScroller>
        </div>
      </div>
    </div>
  );
}

export default HomePage;