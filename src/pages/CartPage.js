import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useItems } from '../context/ItemsContext';
import { PLACEHOLDER_IMG, CRC, itemCurrency, formatMoneyTotals } from '../components/Shared';
import { tCategory } from '../data/i18n';
import { itemAcceptsMethod } from '../data/paymentMethods';
import { toColones } from '../data/pricing';
import { useUsdRate, formatRate } from '../lib/useUsdRate';
import ConversionWhy from '../components/ConversionWhy';
import ListingImage from '../components/ListingImage';

const CartPage = ({ loc }) => {
    const { cart, cartLoading, updateQuantity, removeFromCart, setPayUsd } = useCart();
    const usdRate = useUsdRate();
    const rate = usdRate && usdRate.rate ? usdRate.rate : null;
    const { items } = useItems();
    const navigate = useNavigate();
    const L = loc === 'en' ? {
        title: 'My Cart',
        item: 'Item',
        price: 'Price',
        quantity: 'Quantity',
        total: 'Total',
        subtotal: 'Subtotal',
        shipping: 'Shipping',
        orderTotal: 'Order Total',
        checkout: 'Proceed to Checkout',
        emptyCart: 'Your cart is empty.',
        continueShopping: 'Continue Shopping',
        shippingNote: 'Calculated at next step',
        remove: 'Remove',
        each: 'each',
        escrowNote: 'Subasti holds your payment in escrow until you receive the item and confirm satisfaction.',
        payInDollars: 'Pay this item in dollars (separate checkout, card only)',
        listedAt: 'listed at',
        perDollar: 'per US$1',
        rateNote: (value) => `Prices in dollars are charged in colones at ${value} per US$1, the average of the last 3 days of the official reference rate.`,
        noRate: 'The exchange rate is not available right now, so dollar-priced items cannot be charged in colones yet. You can still pay them in dollars by card.',
        inColones: 'Pay in colones',
        inDollars: 'Pay in dollars, by card',
        twoCheckouts: 'You will complete two separate checkouts: one in colones and one in dollars.',
    } : {
        title: 'Mi Carrito',
        item: 'Artículo',
        price: 'Precio',
        quantity: 'Cantidad',
        total: 'Total',
        subtotal: 'Subtotal',
        shipping: 'Envío',
        orderTotal: 'Total de la Orden',
        checkout: 'Proceder al Pago',
        emptyCart: 'Tu carrito está vacío.',
        continueShopping: 'Seguir Comprando',
        shippingNote: 'Calculado en el siguiente paso',
        remove: 'Eliminar',
        each: 'c/u',
        escrowNote: 'Subasti retiene su pago en depósito hasta que reciba el artículo y confirme conformidad.',
        payInDollars: 'Pagar este artículo en dólares (compra aparte, solo tarjeta)',
        listedAt: 'publicado en',
        perDollar: 'por US$1',
        rateNote: (value) => `Los precios en dólares se cobran en colones a ${value} por US$1, el promedio de los últimos 3 días del tipo de cambio de referencia oficial.`,
        noRate: 'El tipo de cambio no está disponible por ahora, así que los artículos en dólares aún no se pueden cobrar en colones. Aún puedes pagarlos en dólares con tarjeta.',
        inColones: 'Pagar en colones',
        inDollars: 'Pagar en dólares, con tarjeta',
        twoCheckouts: 'Harás dos compras separadas: una en colones y otra en dólares.',
    };

    const cartWithDetails = useMemo(() => {
        return cart.map(cartItem => {
            const itemDetails = items.find(item => item.id === cartItem.id);
            return { ...cartItem, ...itemDetails };
        });
    }, [cart, items]);

    // Dollar items are shown in colones at the rate, unless the buyer chose to pay
    // that item in dollars. `shown` is what each line will be charged.
    const shownLines = useMemo(() => cartWithDetails.map(item => {
        const unitPrice = item.buyNowPrice || item.price;
        const dollars = itemCurrency(item) === 'USD';
        const canPayUsd = dollars && itemAcceptsMethod(item, 'card');
        const inDollars = dollars && (item.payUsd ? canPayUsd : !rate);
        const converted = dollars && !inDollars;
        const unit = converted ? toColones(unitPrice, rate) : unitPrice;
        return { item, unitPrice, unit, currency: converted ? 'CRC' : itemCurrency(item), converted, canPayUsd, chosenUsd: Boolean(item.payUsd) && canPayUsd };
    }), [cartWithDetails, rate]);

    const subtotalsByCurrency = useMemo(() => shownLines.reduce((sums, line) => {
        sums[line.currency] = (sums[line.currency] || 0) + line.unit * line.item.qty;
        return sums;
    }, {}), [shownLines]);
    const hasDollarCheckout = shownLines.some(line => line.chosenUsd);
    const hasColonesCheckout = shownLines.some(line => !line.chosenUsd);
    const needsRateButMissing = usdRate !== undefined && !rate && shownLines.some(line => line.item && itemCurrency(line.item) === 'USD' && !line.chosenUsd);

    if (cartLoading) {
        return (
            <div className="bg-white p-8 rounded-lg shadow-md border text-center text-gray-500">
                {loc === 'en' ? 'Loading your cart…' : 'Cargando tu carrito…'}
            </div>
        );
    }

    if (cart.length === 0) {
        return (
            <div className="bg-white p-8 rounded-lg shadow-md border text-center">
                <h1 className="text-2xl font-bold text-gray-800">{L.emptyCart}</h1>
                <button onClick={() => navigate('/')} className="mt-6 bg-purple-600 text-white py-3 px-6 rounded-lg font-semibold hover:bg-purple-700 transition-colors">
                    {L.continueShopping}
                </button>
            </div>
        );
    }

    return (
        <div>
            <h1 className="text-3xl font-bold text-gray-800 mb-4">{L.title}</h1>
            {rate && shownLines.some(line => line.converted) && (
                <ConversionWhy banner loc={loc} rate={rate} canPayUsd={shownLines.some(line => line.canPayUsd)} className="mb-6" />
            )}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 bg-white p-6 rounded-lg shadow-md border space-y-4">
                    {shownLines.map(({ item, unitPrice, unit, currency, converted, canPayUsd, chosenUsd }) => (
                        <div key={item.id} className="flex flex-wrap items-center gap-4 border-b pb-4 last:border-b-0">
                            <ListingImage src={item.image || PLACEHOLDER_IMG} width={128} alt={item.title} className="w-24 h-24 object-cover rounded-lg" />
                            <div className="flex-1 min-w-[140px]">
                                <h3 className="font-semibold text-lg">{item.title}</h3>
                                <p className="text-sm text-gray-500">{tCategory(item.category, loc)}</p>
                                <button onClick={() => removeFromCart(item.id)} className="tap-target text-red-500 text-sm font-semibold hover:underline mt-1">{L.remove}</button>
                                {canPayUsd && (
                                    <label className="flex items-start gap-2 mt-2 text-sm text-gray-700 cursor-pointer">
                                        <input type="checkbox" checked={chosenUsd} onChange={(e) => setPayUsd(item.id, e.target.checked)} className="mt-1 h-4 w-4" />
                                        <span>{L.payInDollars}</span>
                                    </label>
                                )}
                            </div>
                            <div className="flex items-center gap-2">
                                <button onClick={() => updateQuantity(item.id, item.qty - 1)} className="w-8 h-8 border rounded-md">-</button>
                                <input type="number" value={item.qty} onChange={(e) => updateQuantity(item.id, parseInt(e.target.value, 10))} className="w-12 text-center border rounded-md" />
                                <button onClick={() => updateQuantity(item.id, item.qty + 1)} className="w-8 h-8 border rounded-md">+</button>
                            </div>
                            <div className="text-right w-24 ml-auto">
                                <p className="font-bold">{CRC(unit * item.qty, loc, currency)}</p>
                                {item.qty > 1 && <p className="text-sm text-gray-500">{CRC(unit, loc, currency)} {L.each}</p>}
                                {converted && <p className="text-xs text-gray-400">{L.listedAt} {CRC(unitPrice * item.qty, loc, 'USD')}{rate ? ` · ${formatRate(rate, loc)} ${L.perDollar}` : ''}</p>}
                            </div>
                        </div>
                    ))}
                </div>
                <div className="lg:col-span-1">
                    <div className="bg-white p-6 rounded-lg shadow-md border">
                        <h2 className="text-xl font-bold border-b pb-4 mb-4">{L.orderTotal}</h2>
                        <div className="space-y-2">
                            {hasDollarCheckout && hasColonesCheckout ? (
                                <>
                                    <div className="flex justify-between">
                                        <span>{L.inColones}</span>
                                        <span>{formatMoneyTotals(Object.fromEntries(Object.entries(subtotalsByCurrency).filter(([currency]) => currency !== 'USD')), loc) || '—'}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span>{L.inDollars}</span>
                                        <span>{formatMoneyTotals(Object.fromEntries(Object.entries(subtotalsByCurrency).filter(([currency]) => currency === 'USD')), loc) || '—'}</span>
                                    </div>
                                    <p className="text-xs text-amber-700">{L.twoCheckouts}</p>
                                </>
                            ) : (
                                <div className="flex justify-between">
                                    <span>{L.subtotal}</span>
                                    <span>{formatMoneyTotals(subtotalsByCurrency, loc)}</span>
                                </div>
                            )}
                            <div className="flex justify-between text-gray-500">
                                <span>{L.shipping}</span>
                                <span>{L.shippingNote}</span>
                            </div>
                            {!(hasDollarCheckout && hasColonesCheckout) && (
                                <div className="flex justify-between font-bold text-lg border-t pt-4 mt-2">
                                    <span>{L.orderTotal}</span>
                                    <span>{formatMoneyTotals(subtotalsByCurrency, loc)}</span>
                                </div>
                            )}
                        </div>
                        {rate && shownLines.some(line => line.converted) && <p className="text-xs text-gray-500 mt-3">{L.rateNote(formatRate(rate, loc))}</p>}
                        {needsRateButMissing && <p className="text-xs text-red-600 mt-3">{L.noRate}</p>}
                        <p className="text-xs text-gray-500 mt-4">{L.escrowNote}</p>
                        <button onClick={() => navigate('/checkout')} className="mt-4 w-full bg-purple-600 text-white py-3 rounded-lg font-semibold hover:bg-purple-700 transition-colors">
                            {L.checkout}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default CartPage;