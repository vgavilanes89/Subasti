import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { can, roleByKey } from '../data/staffRoles';
import AdminStaff from '../components/AdminStaff';
import { useNavigate } from 'react-router-dom';
import { CRC, itemCurrency, formatMoneyTotals } from '../components/Shared';
import { fetchAdminItems } from '../api/items';
import { useAuth } from '../context/AuthContext';
import { useItems } from '../context/ItemsContext';
import { useMessages } from '../context/MessagesContext';
import { buyerStatusLabel } from '../data/escrow';
import { normalizeSearch } from '../lib/search';
import ChatPanel from '../components/ChatPanel';
import AdminUserDetailModal from '../components/AdminUserDetailModal';
import AdminItemEditModal from '../components/AdminItemEditModal';
import AdminCreateUserModal from '../components/AdminCreateUserModal';
import AdminSinpePayments from '../components/AdminSinpePayments';
import AdminSignupRequests from '../components/AdminSignupRequests';
import AdminOverdueReviews from '../components/AdminOverdueReviews';
import { overdueReviews, overdueDeliveries, DEFAULT_GRACE_DAYS } from '../lib/reviewWindow';
import AdminReports from '../components/AdminReports';

const money = (amount, currency, loc) => CRC(amount, loc, currency);

const moneyList = (rows, loc) => {
    const entries = (rows || []).filter((r) => r.amount > 0.005);
    if (entries.length === 0) return '—';
    return entries.map((r) => money(r.amount, r.currency, loc)).join(' + ');
};

// The day on one line, the time under it.
const DateCell = ({ ms, loc }) => {
    if (!ms) return '—';
    const at = new Date(ms);
    const lang = loc === 'en' ? 'en-US' : 'es-CR';
    return (
        <span className="whitespace-nowrap">
            {at.toLocaleDateString(lang, { dateStyle: 'medium' })}
            <span className="block text-xs text-gray-400">{at.toLocaleTimeString(lang, { timeStyle: 'short' })}</span>
        </span>
    );
};

const PayoutModal = ({ balance, loc, onClose, onSubmit, L }) => {
    const toSend = Math.round(balance.toSend * 100) / 100;
    const [amount, setAmount] = useState(String(toSend));
    const [note, setNote] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = async (e) => {
        e.preventDefault();
        const parsed = Number(amount);
        if (!Number.isFinite(parsed) || parsed <= 0) {
            setError(L.invalidAmount);
            return;
        }
        setSubmitting(true);
        setError('');
        try {
            await onSubmit({ sellerId: balance.sellerId, currency: balance.currency, amount: parsed, note });
            onClose();
        } catch (err) {
            setError(err.message === 'EXCEEDS_OWED' ? L.exceedsOwed
                : err.message === 'NOTHING_OWED' ? L.nothingOwed
                    : L.actionFailed);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={onClose}>
            <div className="bg-white p-6 rounded-lg shadow-xl w-full max-w-md" onClick={(e) => e.stopPropagation()}>
                <h3 className="text-lg font-bold mb-4">{L.payOut} — {balance.sellerName}</h3>
                <div className="text-sm text-gray-500 mb-4">
                    <p>{L.outstanding}: {money(balance.outstanding, balance.currency, loc)}</p>
                    {balance.commission > 0 && <p>{L.commissionNote}: −{money(balance.commission, balance.currency, loc)}</p>}
                    <p className="font-semibold text-gray-900">{L.toSend}: {money(toSend, balance.currency, loc)}</p>
                </div>
                {balance.payoutAccount ? (
                    <div className="bg-gray-50 border rounded-lg p-3 mb-4 text-sm">
                        <p className="font-semibold text-gray-800">{L.sendTo}: {balance.payoutAccount.method === 'bank' ? L.bankTransfer : L.sinpeMovil}</p>
                        <p className="text-gray-700">{L.accountHolder}: {balance.payoutAccount.holderName}</p>
                        {balance.payoutAccount.method === 'bank' ? (
                            <>
                                <p className="text-gray-700">{L.bankLabel}: {balance.payoutAccount.bankName}</p>
                                <p className="font-mono text-gray-900 select-all">{balance.payoutAccount.iban}</p>
                            </>
                        ) : (
                            <p className="font-mono text-gray-900 select-all">{balance.payoutAccount.sinpePhone}</p>
                        )}
                    </div>
                ) : (
                    <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">{L.noPayoutAccount}</p>
                )}
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="text-sm font-semibold text-gray-700 block mb-1">{L.amount}</label>
                        <input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full p-2 border rounded-lg" required />
                    </div>
                    <div>
                        <label className="text-sm font-semibold text-gray-700 block mb-1">{L.note}</label>
                        <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className="w-full p-2 border rounded-lg" placeholder={L.notePlaceholder} />
                    </div>
                    {error && <p className="text-sm text-red-500">{error}</p>}
                    <div className="flex justify-end gap-3">
                        <button type="button" onClick={onClose} className="text-sm font-semibold text-gray-600 hover:underline">{L.cancel}</button>
                        <button type="submit" disabled={submitting} className="bg-purple-600 text-white py-2 px-4 rounded-lg font-semibold hover:bg-purple-700 disabled:opacity-60">
                            {submitting ? L.saving : L.confirmPayout}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

const AdminPage = ({ loc }) => {
    const navigate = useNavigate();
    const { user, users: usersMap } = useAuth();
    const { removeItem, replaceItem } = useItems();
    const { threads, getOrCreateAdminThread } = useMessages();
    const supportThreads = useMemo(() => threads.filter(t => t.asStaff), [threads]);

    const [tab, setTab] = useState(() => {
        const wanted = new URLSearchParams(window.location.search).get('tab');
        return ['overview', 'users', 'items', 'orders', 'analytics', 'payouts', 'sinpe', 'signups', 'review', 'reports', 'staff'].includes(wanted) ? wanted : 'overview';
    });
    const [allUsers, setAllUsers] = useState([]);
    const [loadingUsers, setLoadingUsers] = useState(true);
    const [orders, setOrders] = useState([]);
    const [loadingOrders, setLoadingOrders] = useState(true);
    const [analytics, setAnalytics] = useState(null);
    const [loadingAnalytics, setLoadingAnalytics] = useState(true);
    const [payoutsData, setPayoutsData] = useState({ balances: [], history: [] });
    const [loadingPayouts, setLoadingPayouts] = useState(true);
    const [actionError, setActionError] = useState('');
    const [openReports, setOpenReports] = useState(0);
    const loadReportCount = useCallback(() => {
        fetch('/api/reports?count=1')
            .then((res) => (res.ok ? res.json() : { open: 0 }))
            .then((data) => setOpenReports(data.open))
            .catch(() => {});
    }, []);
    useEffect(() => { if (can(user, 'reports')) loadReportCount(); }, [loadReportCount, user]);
    const [messagingThreadId, setMessagingThreadId] = useState(null);
    const [payoutTarget, setPayoutTarget] = useState(null);
    const [onvoSending, setOnvoSending] = useState(false);
    const [onvoNotice, setOnvoNotice] = useState('');
    const [resolvingClaim, setResolvingClaim] = useState(null);
    const [graceDays, setGraceDays] = useState(DEFAULT_GRACE_DAYS);
    const [userQuery, setUserQuery] = useState('');
    const [userStatusFilter, setUserStatusFilter] = useState('all');
    const [userSort, setUserSort] = useState('newest');
    const [viewingUserId, setViewingUserId] = useState(null);
    const [editingItem, setEditingItem] = useState(null);
    // Listings, a page at a time, and the totals the overview shows (api/admin/items.js).
    const [adminItems, setAdminItems] = useState([]);
    const [itemStats, setItemStats] = useState({ totalItems: 0, activeAuctions: 0, valueByCurrency: {} });
    const [itemQuery, setItemQuery] = useState('');
    const [itemPage, setItemPage] = useState(0);
    const [itemsHasMore, setItemsHasMore] = useState(false);
    const [loadingItems, setLoadingItems] = useState(true);
    const loadAdminItems = useCallback(async ({ q, page }) => {
        setLoadingItems(true);
        try {
            const data = await fetchAdminItems({ q, page });
            setAdminItems(prev => (page === 0 ? data.items : [...prev, ...data.items.filter(i => !prev.some(p => p.id === i.id))]));
            setItemPage(page);
            setItemsHasMore(data.hasMore);
            setItemStats(data.stats);
        } catch {
            // Keep showing what is already there.
        } finally {
            setLoadingItems(false);
        }
    }, []);
    useEffect(() => {
        const timer = setTimeout(() => loadAdminItems({ q: itemQuery.trim(), page: 0 }), itemQuery ? 300 : 0);
        return () => clearTimeout(timer);
    }, [itemQuery, loadAdminItems]);
    const handleRemoveItem = async (item) => {
        if (!window.confirm(L.confirmRemove.replace('{title}', item.title))) return;
        setActionError('');
        try {
            await removeItem(item.id);
        } catch {
            setActionError(L.actionFailed);
            return;
        }
        setAdminItems(prev => prev.filter(i => i.id !== item.id));
        loadAdminItems({ q: itemQuery.trim(), page: 0 });
    };
    const handleItemSaved = (updated) => {
        replaceItem(updated);
        setAdminItems(prev => prev.map(i => (i.id === updated.id ? updated : i)));
    };
    const [creatingUser, setCreatingUser] = useState(false);
    const [analyticsPeriod, setAnalyticsPeriod] = useState('30d');
    const [commissionRate, setCommissionRate] = useState(null);
    const [commissionInput, setCommissionInput] = useState('');
    const [savingCommission, setSavingCommission] = useState(false);

    const L = loc === 'en' ? {
        title: 'Admin Dashboard',
        tabOverview: 'Overview',
        tabUsers: 'Users',
        tabItems: 'Items',
        tabOrders: 'Orders & Logistics',
        tabAnalytics: 'Analytics',
        tabPayouts: 'Payouts',
        tabSinpe: 'SINPE Payments',
        tabSignups: 'Sign-up Requests',
        tabReview: 'Overdue Orders',
        tabReports: 'Reports',
        tabStaff: 'Staff',
        signedInAs: 'Your role:',
        confirmReleaseUnconfirmed: 'The buyer has NOT confirmed they received this item. Release the funds only if you have checked that it arrived (tracking, or the buyer told you). This cannot be undone.',
        releaseToSeller: 'Release funds to seller',
        confirmRelease: 'Release the held funds to the seller for this order? Do this once the item was received, or when the buyer and seller have settled it between themselves.',
        userManagement: 'User Management',
        itemManagement: 'Item Management',
        searchItems: 'Search by title, category, id or item number',
        loadMore: 'Load more',
        noItemsFound: 'No listings found.',
        itemsShown: (shown, all) => `Showing ${shown} of ${all} listings`,
        accountNumber: 'Account #',
        profileName: 'Profile Name',
        email: 'Email',
        actions: 'Actions',
        suspend: 'Suspend',
        confirmSuspend: 'Suspend this account? It is signed out, its listings come off sale, its bids on running auctions are cancelled, and auctions it won but has not paid for are released to their sellers. Reinstating it does not undo either.',
        bidCancelFailed: 'The account is suspended, but its bids or unpaid wins could not be cancelled. Unsuspend and suspend it again.',
        unsuspend: 'Unsuspend',
        suspended: 'Suspended',
        message: 'Message',
        itemId: 'Item ID',
        itemTitle: 'Title',
        seller: 'Seller',
        price: 'Price',
        posted: 'Posted',
        lastModified: 'Last modified',
        modifiedBy: 'Modified by',
        bySeller: 'Seller',
        byStaff: 'Staff',
        remove: 'Remove',
        confirmRemove: 'Remove "{title}" from the site? If it has sales, bids or chats it is hidden and its records are kept; otherwise it is deleted for good. You cannot undo this here.',
        confirmRefundCard: 'Approve the claim and refund {amount} to the buyer\'s card? This cannot be undone.',
        confirmRefundByHand: 'Approve the claim for {amount}? Nothing is sent automatically for this order: you have to send the money to the buyer yourself. This cannot be undone.',
        confirmDenyClaim: 'Deny the claim and release {amount} to the seller? This cannot be undone.',
        claimReasonLabel: "Buyer's claim",
        exceedsOwed: 'That is more than this seller is owed after commission.',
        nothingOwed: 'Nothing is owed to this seller any more. Refresh the page.',
        editItem: 'Edit',
        platformStats: 'Platform Statistics',
        totalUsers: 'Total Users',
        totalItems: 'Total Items',
        activeAuctions: 'Active Auctions',
        totalValue: 'Total Listing Value',
        messages: 'Messages',
        loginRequired: 'Please log in',
        loginButton: 'Log In',
        notAuthorized: 'You are not authorized to view this page.',
        goHome: 'Go Home',
        actionFailed: 'That action failed. Please try again.',
        orderId: 'Order',
        buyer: 'Buyer',
        status: 'Status',
        amount: 'Amount',
        fulfillment: 'Fulfillment',
        tracking: 'Tracking',
        purchased: 'Purchased',
        noOrders: 'No orders yet.',
        approveRefund: 'Approve refund',
        denyReleaseFunds: 'Deny — release funds',
        resolving: 'Resolving…',
        revenueSummary: 'Net Revenue (captured, not refunded)',
        refundedSummary: 'Refunded',
        ordersByStatus: 'Orders by Status',
        topItems: 'Top Items by Revenue',
        topSellers: 'Top Sellers by Revenue',
        topBuyers: 'Top Buyers by Spend',
        orders30d: 'Orders in the Last 30 Days',
        revenue: 'Revenue',
        orderCount: 'Orders',
        outstandingBalances: 'Outstanding Seller Balances',
        payoutHistory: 'Payout History',
        sendTo: 'Send payment to',
        noPayoutAccount: 'No payout account on file — ask the seller to add one before paying out.',
        bankTransfer: 'Bank transfer (IBAN)',
        sinpeMovil: 'SINPE Móvil',
        accountHolder: 'Account holder',
        bankLabel: 'Bank',
        payOut: 'Pay out',
        outstanding: 'Outstanding',
        note: 'Note (optional)',
        notePlaceholder: 'e.g. Bank transfer ref #1234',
        cancel: 'Cancel',
        saving: 'Saving…',
        confirmPayout: 'Record Payout',
        invalidAmount: 'Enter a valid amount.',
        noBalances: 'No outstanding balances.',
        noPayouts: 'No payouts recorded yet.',
        toSend: 'To send (after commission)',
        payWithOnvo: 'Pay by bank transfer (ONVO)',
        payAllOnvo: 'Pay all eligible by bank transfer',
        onvoConfirm: 'Send {n} bank transfer(s) through ONVO now? The money leaves Subasti\'s account and cannot be reversed once it completes.',
        onvoOffNote: 'ONVO payouts are not set up on this site yet, so payouts are recorded by hand.',
        commissionNote: 'Commission',
        statusLabel: 'Status',
        payoutStatus: { pending: 'In progress', paid: 'Paid', failed: 'Failed' },
        viaOnvo: 'ONVO transfer',
        onvoBlocked: {
            NO_ACCOUNT: 'No payout account',
            NOT_BANK: 'Wants SINPE Móvil — pay by hand',
            MISSING_ID: 'Account has no holder identification',
        },
        onvoResult: {
            sent: 'sent',
            skipped: 'not sent',
            failed: 'refused by ONVO',
            unsure: 'unconfirmed — check ONVO before paying again',
            NOTHING_OWED: 'nothing owed',
            ALREADY_PENDING: 'a transfer is already in progress',
            BELOW_MINIMUM: 'below ONVO\'s minimum (₡500 / $1)',
            NO_ACCOUNT: 'no payout account',
            NOT_BANK: 'wants SINPE Móvil',
            MISSING_ID: 'no holder identification',
        },
        onvoFailed: 'Could not send the transfers. Please try again.',
        paidBy: 'Recorded by',
        loading: 'Loading…',
        phone: 'Phone',
        location: 'Location',
        searchUsers: 'Search by name, email, account #, or phone…',
        allStatuses: 'All statuses',
        activeOnly: 'Active only',
        suspendedOnly: 'Suspended only',
        sortNewest: 'Newest first',
        sortOldest: 'Oldest first',
        sortNameAsc: 'Name: A→Z',
        sortNameDesc: 'Name: Z→A',
        sortEmailAsc: 'Email: A→Z',
        noUsersMatch: 'No users match your search or filters.',
        viewProfile: 'View Profile',
        addUser: 'Add User',
        period7d: 'Last 7 days', period30d: 'Last 30 days', period90d: 'Last 90 days', periodAll: 'All time',
        financialMetrics: 'Financial Metrics (Gross & Net Revenue)',
        gmv: 'Gross Merchandise Value (GMV)',
        platformRevenue: 'Platform Revenue (Take Rate)',
        aov: 'Average Order Value (AOV)',
        payoutsTotal: 'Payouts to Vendors',
        refundsTotal: 'Refunds Processed',
        commissionRateLabel: 'Commission / Take Rate (%)',
        saveRate: 'Save', savingRate: 'Saving…',
        invalidCommission: 'Enter a rate between 0 and 100.',
        userGrowth: 'Buyer & Seller (User) Growth',
        activeUsers: 'Active Users (DAU / MAU)',
        newVsReturning: 'New vs. Returning Buyers',
        vendorGrowth: 'Vendor Growth',
        buyerSellerRatio: 'Buyer-to-Seller Ratio',
        newBuyersLabel: 'New Buyers', returningBuyersLabel: 'Returning Buyers',
        newSellersLabel: 'New Sellers', activeSellersLabel: 'Active Sellers', churnedSellersLabel: 'Churned Sellers', totalSellersLabel: 'Total Sellers',
        liquidityOps: 'Marketplace Liquidity & Operations',
        conversionRateLabel: 'Conversion Rate',
        listingStats: 'Listing & Inventory Stats',
        disputeStats: 'Dispute Rate',
        searchStats: 'Search & Discovery',
        totalListingsLabel: 'Total Listings', activeListingsLabel2: 'Active Listings', outOfStockLabel: 'Out of Stock',
        disputedOrdersLabel: 'Disputed Orders', totalOrdersLabel: 'Total Orders',
        topSearchesLabel: 'Top Searches', topZeroResultLabel: 'Top Zero-Result Searches',
        views: 'Item Views', conversions: 'Conversions',
        noSearches: 'No searches logged yet.',
    } : {
        title: 'Panel de Administración',
        tabOverview: 'Resumen',
        tabUsers: 'Usuarios',
        tabItems: 'Artículos',
        tabOrders: 'Pedidos y Logística',
        tabAnalytics: 'Analítica',
        tabPayouts: 'Pagos a Vendedores',
        tabSinpe: 'Pagos SINPE',
        tabSignups: 'Solicitudes de Registro',
        tabReview: 'Pedidos Vencidos',
        tabReports: 'Reportes',
        tabStaff: 'Personal',
        signedInAs: 'Tu rol:',
        confirmReleaseUnconfirmed: 'El comprador NO ha confirmado que recibió este artículo. Libera los fondos solo si verificaste que llegó (rastreo, o el comprador te lo dijo). Esto no se puede deshacer.',
        releaseToSeller: 'Liberar fondos al vendedor',
        confirmRelease: '¿Liberar al vendedor los fondos retenidos de este pedido? Hazlo cuando el artículo fue recibido, o cuando comprador y vendedor lo arreglaron entre ellos.',
        userManagement: 'Gestión de Usuarios',
        itemManagement: 'Gestión de Artículos',
        searchItems: 'Buscar por título, categoría, id o número de artículo',
        loadMore: 'Ver más',
        noItemsFound: 'No se encontraron publicaciones.',
        itemsShown: (shown, all) => `Mostrando ${shown} de ${all} publicaciones`,
        accountNumber: 'N° de Cuenta',
        profileName: 'Nombre de Perfil',
        email: 'Correo',
        actions: 'Acciones',
        suspend: 'Suspender',
        confirmSuspend: '¿Suspender esta cuenta? Se cierra su sesión, sus publicaciones salen de la venta se anulan sus pujas en subastas activas y las subastas que ganó sin pagar quedan libres para sus vendedores. Reactivarla no deshace ninguna de las dos.',
        bidCancelFailed: 'La cuenta quedó suspendida, pero no se pudieron anular sus pujas o subastas ganadas. Reactívala y suspéndela de nuevo.',
        unsuspend: 'Reactivar',
        suspended: 'Suspendido',
        message: 'Mensaje',
        itemId: 'ID Artículo',
        itemTitle: 'Título',
        seller: 'Vendedor',
        price: 'Precio',
        posted: 'Publicado',
        lastModified: 'Última modificación',
        modifiedBy: 'Modificado por',
        bySeller: 'Vendedor',
        byStaff: 'Personal',
        remove: 'Eliminar',
        confirmRemove: '¿Quitar "{title}" del sitio? Si tiene ventas, pujas o chats, se oculta y se guarda su historial; si no, se borra por completo. Aquí no se puede deshacer.',
        confirmRefundCard: '¿Aprobar el reclamo y reembolsar {amount} a la tarjeta del comprador? Esto no se puede deshacer.',
        confirmRefundByHand: '¿Aprobar el reclamo por {amount}? En este pedido no se envía nada automáticamente: tienes que mandarle el dinero al comprador. Esto no se puede deshacer.',
        confirmDenyClaim: '¿Denegar el reclamo y liberar {amount} al vendedor? Esto no se puede deshacer.',
        claimReasonLabel: 'Reclamo del comprador',
        exceedsOwed: 'Es más de lo que se le debe a este vendedor después de la comisión.',
        nothingOwed: 'Ya no se le debe nada a este vendedor. Recarga la página.',
        editItem: 'Editar',
        platformStats: 'Estadísticas de la Plataforma',
        totalUsers: 'Usuarios Totales',
        totalItems: 'Artículos Totales',
        activeAuctions: 'Subastas Activas',
        totalValue: 'Valor Total de Artículos',
        messages: 'Mensajes',
        loginRequired: 'Por favor inicia sesión',
        loginButton: 'Iniciar Sesión',
        notAuthorized: 'No tienes autorización para ver esta página.',
        goHome: 'Ir al Inicio',
        actionFailed: 'La acción falló. Intenta de nuevo.',
        orderId: 'Pedido',
        buyer: 'Comprador',
        status: 'Estado',
        amount: 'Monto',
        fulfillment: 'Entrega',
        tracking: 'Rastreo',
        purchased: 'Comprado',
        noOrders: 'Aún no hay pedidos.',
        approveRefund: 'Aprobar reembolso',
        denyReleaseFunds: 'Denegar — liberar fondos',
        resolving: 'Resolviendo…',
        revenueSummary: 'Ingresos Netos (capturados, no reembolsados)',
        refundedSummary: 'Reembolsado',
        ordersByStatus: 'Pedidos por Estado',
        topItems: 'Artículos con Más Ingresos',
        topSellers: 'Vendedores con Más Ingresos',
        topBuyers: 'Compradores con Más Gasto',
        orders30d: 'Pedidos en los Últimos 30 Días',
        revenue: 'Ingresos',
        orderCount: 'Pedidos',
        outstandingBalances: 'Saldos Pendientes de Vendedores',
        payoutHistory: 'Historial de Pagos',
        sendTo: 'Enviar pago a',
        noPayoutAccount: 'No hay cuenta registrada — pide al vendedor que agregue una antes de pagarle.',
        bankTransfer: 'Transferencia bancaria (IBAN)',
        sinpeMovil: 'SINPE Móvil',
        accountHolder: 'Titular',
        bankLabel: 'Banco',
        payOut: 'Pagar',
        outstanding: 'Pendiente',
        note: 'Nota (opcional)',
        notePlaceholder: 'ej. Transferencia bancaria ref #1234',
        cancel: 'Cancelar',
        saving: 'Guardando…',
        confirmPayout: 'Registrar Pago',
        invalidAmount: 'Ingresa un monto válido.',
        noBalances: 'No hay saldos pendientes.',
        noPayouts: 'Aún no se han registrado pagos.',
        toSend: 'A enviar (tras la comisión)',
        payWithOnvo: 'Pagar por transferencia (ONVO)',
        payAllOnvo: 'Pagar a todos los elegibles por transferencia',
        onvoConfirm: '¿Enviar ya {n} transferencia(s) bancaria(s) por ONVO? El dinero sale de la cuenta de Subasti y no se puede revertir una vez completada.',
        onvoOffNote: 'Los pagos por ONVO aún no están configurados en este sitio, así que los pagos se registran a mano.',
        commissionNote: 'Comisión',
        statusLabel: 'Estado',
        payoutStatus: { pending: 'En proceso', paid: 'Pagado', failed: 'Falló' },
        viaOnvo: 'Transferencia por ONVO',
        onvoBlocked: {
            NO_ACCOUNT: 'Sin cuenta para recibir pagos',
            NOT_BANK: 'Prefiere SINPE Móvil — pagar a mano',
            MISSING_ID: 'La cuenta no tiene identificación del titular',
        },
        onvoResult: {
            sent: 'enviado',
            skipped: 'no enviado',
            failed: 'rechazado por ONVO',
            unsure: 'sin confirmar — revisa ONVO antes de volver a pagar',
            NOTHING_OWED: 'no hay saldo pendiente',
            ALREADY_PENDING: 'ya hay una transferencia en proceso',
            BELOW_MINIMUM: 'menos del mínimo de ONVO (₡500 / $1)',
            NO_ACCOUNT: 'sin cuenta para recibir pagos',
            NOT_BANK: 'prefiere SINPE Móvil',
            MISSING_ID: 'sin identificación del titular',
        },
        onvoFailed: 'No se pudieron enviar las transferencias. Intenta de nuevo.',
        paidBy: 'Registrado por',
        loading: 'Cargando…',
        phone: 'Teléfono',
        location: 'Ubicación',
        searchUsers: 'Buscar por nombre, correo, N° de cuenta o teléfono…',
        allStatuses: 'Todos los estados',
        activeOnly: 'Solo activos',
        suspendedOnly: 'Solo suspendidos',
        sortNewest: 'Más recientes',
        sortOldest: 'Más antiguos',
        sortNameAsc: 'Nombre: A→Z',
        sortNameDesc: 'Nombre: Z→A',
        sortEmailAsc: 'Correo: A→Z',
        noUsersMatch: 'Ningún usuario coincide con tu búsqueda o filtros.',
        viewProfile: 'Ver Perfil',
        addUser: 'Agregar Usuario',
        period7d: 'Últimos 7 días', period30d: 'Últimos 30 días', period90d: 'Últimos 90 días', periodAll: 'Todo el tiempo',
        financialMetrics: 'Métricas Financieras (Ingresos Brutos y Netos)',
        gmv: 'Valor Bruto de Mercancía (GMV)',
        platformRevenue: 'Ingresos de la Plataforma (Comisión)',
        aov: 'Valor Promedio de Pedido (AOV)',
        payoutsTotal: 'Pagos a Vendedores',
        refundsTotal: 'Reembolsos Procesados',
        commissionRateLabel: 'Tasa de Comisión (%)',
        saveRate: 'Guardar', savingRate: 'Guardando…',
        invalidCommission: 'Ingresa una tasa entre 0 y 100.',
        userGrowth: 'Crecimiento de Usuarios (Compradores y Vendedores)',
        activeUsers: 'Usuarios Activos (DAU / MAU)',
        newVsReturning: 'Compradores Nuevos vs. Recurrentes',
        vendorGrowth: 'Crecimiento de Vendedores',
        buyerSellerRatio: 'Proporción Comprador-Vendedor',
        newBuyersLabel: 'Compradores Nuevos', returningBuyersLabel: 'Compradores Recurrentes',
        newSellersLabel: 'Vendedores Nuevos', activeSellersLabel: 'Vendedores Activos', churnedSellersLabel: 'Vendedores Inactivos', totalSellersLabel: 'Vendedores Totales',
        liquidityOps: 'Liquidez y Operaciones del Mercado',
        conversionRateLabel: 'Tasa de Conversión',
        listingStats: 'Estadísticas de Inventario',
        disputeStats: 'Tasa de Disputas',
        searchStats: 'Búsqueda y Descubrimiento',
        totalListingsLabel: 'Publicaciones Totales', activeListingsLabel2: 'Publicaciones Activas', outOfStockLabel: 'Agotados',
        disputedOrdersLabel: 'Pedidos en Disputa', totalOrdersLabel: 'Pedidos Totales',
        topSearchesLabel: 'Búsquedas Más Frecuentes', topZeroResultLabel: 'Búsquedas Sin Resultados',
        views: 'Vistas de Artículos', conversions: 'Conversiones',
        noSearches: 'Aún no se han registrado búsquedas.',
    };

    const isAdmin = !!user?.isAdmin;
    // What this staff member may do (src/data/staffRoles.js). The server checks
    // every action again; this only hides what they cannot use.
    const canDo = (permission) => can(user, permission);
    const canUsers = isAdmin && can(user, 'users_view');
    const canOrders = isAdmin && can(user, 'orders_view');
    const canAnalytics = isAdmin && can(user, 'analytics');
    const canPayouts = isAdmin && can(user, 'payouts');

    const loadUsers = useCallback(async () => {
        if (!canUsers) { setLoadingUsers(false); return; }
        setLoadingUsers(true);
        try {
            const res = await fetch('/api/admin/list-users');
            if (res.ok) setAllUsers(await res.json());
        } finally {
            setLoadingUsers(false);
        }
    }, [canUsers]);

    const loadOrders = useCallback(async () => {
        if (!canOrders) { setLoadingOrders(false); return; }
        setLoadingOrders(true);
        try {
            const res = await fetch('/api/admin/orders');
            if (res.ok) setOrders(await res.json());
        } finally {
            setLoadingOrders(false);
        }
    }, [canOrders]);

    const loadAnalytics = useCallback(async () => {
        if (!canAnalytics) { setLoadingAnalytics(false); return; }
        setLoadingAnalytics(true);
        try {
            const res = await fetch(`/api/admin/analytics?period=${analyticsPeriod}`);
            if (res.ok) {
                const body = await res.json();
                setAnalytics(body);
                setCommissionRate(body.financial.commissionRate);
                setCommissionInput(String(body.financial.commissionRate));
            }
        } finally {
            setLoadingAnalytics(false);
        }
    }, [canAnalytics, analyticsPeriod]);

    const loadPayouts = useCallback(async () => {
        if (!canPayouts) { setLoadingPayouts(false); return; }
        setLoadingPayouts(true);
        try {
            const res = await fetch('/api/admin/payouts');
            if (res.ok) setPayoutsData(await res.json());
        } finally {
            setLoadingPayouts(false);
        }
    }, [canPayouts]);

    useEffect(() => { loadUsers(); }, [loadUsers]);
    useEffect(() => { loadOrders(); }, [loadOrders]);
    useEffect(() => { loadAnalytics(); }, [loadAnalytics]);
    useEffect(() => { loadPayouts(); }, [loadPayouts]);
    // Statuses change while this page is open (e.g. an admin confirms a SINPE payment
    // in its own tab), so refresh whenever these tabs are opened.
    useEffect(() => {
        if (tab === 'orders' || tab === 'review') loadOrders();
        if (tab === 'payouts') loadPayouts();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab]);

    // Includes every real user the admin can see, not just the ones this
    // session happened to log in/sign up (which is all AuthContext's mock
    // usersMap tracks) — needed so ChatPanel can resolve a target's name.
    const chatUsers = useMemo(() => ({
        ...usersMap,
        ...Object.fromEntries(allUsers.map(u => [u.id, u])),
    }), [usersMap, allUsers]);

    const stats = useMemo(() => {
        const regularUsers = allUsers.filter(u => !u.isAdmin);
        return {
            totalUsers: regularUsers.length,
            totalItems: itemStats.totalItems,
            activeAuctions: itemStats.activeAuctions,
            totalValue: itemStats.valueByCurrency,
        };
    }, [allUsers, itemStats]);

    const visibleUsers = useMemo(() => {
        const qq = normalizeSearch(userQuery.trim());
        let list = allUsers.filter(u => {
            const matchesQuery = !qq || normalizeSearch(
                `${u.profileName} ${u.email} ${u.accountNumber} ${u.countryCode || ''} ${u.phone || ''}`
            ).includes(qq);
            const matchesStatus =
                userStatusFilter === 'all' ||
                (userStatusFilter === 'suspended' ? u.isSuspended : !u.isSuspended);
            return matchesQuery && matchesStatus;
        });

        list = [...list].sort((a, b) => {
            switch (userSort) {
                case 'oldest':
                    return (a.createdAt ?? 0) - (b.createdAt ?? 0);
                case 'nameAsc':
                    return a.profileName.localeCompare(b.profileName, loc === 'en' ? 'en' : 'es', { sensitivity: 'base' });
                case 'nameDesc':
                    return b.profileName.localeCompare(a.profileName, loc === 'en' ? 'en' : 'es', { sensitivity: 'base' });
                case 'emailAsc':
                    return a.email.localeCompare(b.email);
                case 'newest':
                default:
                    return (b.createdAt ?? 0) - (a.createdAt ?? 0);
            }
        });

        return list;
    }, [allUsers, userQuery, userStatusFilter, userSort, loc]);

    // chatUsers (usersMap merged with the full real user list) so this
    // resolves correctly even for sellers who haven't logged in this session.
    const allItems = adminItems.map(item => ({ ...item, sellerName: chatUsers[item.sellerId]?.profileName || 'N/A' }));

    const claimPendingOrders = useMemo(() => orders.filter(o => o.status === 'claim_pending'), [orders]);
    const ordersClaimsFirst = useMemo(
        () => [...orders].sort((a, b) => Number(b.status === 'claim_pending') - Number(a.status === 'claim_pending')),
        [orders]
    );

    // Long amounts (e.g. two currencies added together) take the full row on
    // phones instead of being squeezed into half a row and broken mid-number.
    const StatCard = ({ title, value }) => (
        <div className={`bg-gray-50 p-4 rounded-lg border ${String(value).length >= 10 ? 'col-span-2 md:col-span-1' : ''}`}>
            <h4 className="text-sm text-gray-500 font-medium">{title}</h4>
            <p className="text-xl sm:text-3xl font-bold text-gray-900 break-words">{value}</p>
        </div>
    );

    const handleToggleSuspend = async (targetUser) => {
        if (!targetUser.isSuspended && !window.confirm(L.confirmSuspend)) return;
        setActionError('');
        try {
            const res = await fetch('/api/admin/suspend-user', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId: targetUser.id, suspended: !targetUser.isSuspended }),
            });
            if (!res.ok) throw new Error('SUSPEND_FAILED');
            const updated = await res.json();
            setAllUsers(prev => prev.map(u => (u.id === updated.id ? updated : u)));
            if (updated.bidCancelFailed) setActionError(L.bidCancelFailed);
        } catch {
            setActionError(L.actionFailed);
        }
    };

    const handleOpenMessage = async (targetUser) => {
        setActionError('');
        try {
            const thread = await getOrCreateAdminThread(targetUser.id);
            setMessagingThreadId(thread.id);
        } catch {
            setActionError(L.actionFailed);
        }
    };

    const handleResolveClaim = async (order, decision) => {
        // Card money goes back by itself; anything else someone has to send.
        const question = decision === 'deny' ? L.confirmDenyClaim
            : order.paymentMethod === 'card' ? L.confirmRefundCard : L.confirmRefundByHand;
        const total = money(order.amount + (order.shippingCost || 0), order.currency, loc);
        if (!window.confirm(question.replace('{amount}', total))) return;
        setActionError('');
        setResolvingClaim(order.id);
        try {
            const res = await fetch('/api/admin/resolve-claim', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId: order.id, decision }),
            });
            if (!res.ok) throw new Error('RESOLVE_FAILED');
            const updated = await res.json();
            setOrders(prev => prev.map(o => (o.id === updated.id ? { ...o, ...updated } : o)));
        } catch {
            setActionError(L.actionFailed);
            loadOrders();
        } finally {
            setResolvingClaim(null);
        }
    };

    const handleReleaseFunds = async (order) => {
        // Stronger warning when nobody has confirmed the item ever arrived.
        if (!window.confirm(order.status === 'shipped' ? L.confirmReleaseUnconfirmed : L.confirmRelease)) return;
        setActionError('');
        setResolvingClaim(order.id);
        try {
            const res = await fetch('/api/admin/release-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId: order.id }),
            });
            if (!res.ok) throw new Error('RELEASE_FAILED');
            const updated = await res.json();
            setOrders(prev => prev.map(o => (o.id === updated.id ? { ...o, ...updated } : o)));
        } catch {
            setActionError(L.actionFailed);
            // The order probably changed (e.g. the buyer just filed a claim): show it as it is now.
            loadOrders();
        } finally {
            setResolvingClaim(null);
        }
    };

    const handleRecordPayout = async ({ sellerId, currency, amount, note }) => {
        const res = await fetch('/api/admin/payouts-record', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sellerId, currency, amount, note }),
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'PAYOUT_FAILED');
        await loadPayouts();
    };

    const handleSendOnvo = async (balances) => {
        if (!window.confirm(L.onvoConfirm.replace('{n}', String(balances.length)))) return;
        setOnvoSending(true);
        setOnvoNotice('');
        setActionError('');
        try {
            const res = await fetch('/api/admin/payouts-onvo', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sellers: balances.map(b => ({ sellerId: b.sellerId, currency: b.currency })) }),
            });
            if (!res.ok) throw new Error('ONVO_PAYOUT_FAILED');
            const { results } = await res.json();
            const nameOf = (id) => (payoutsData.balances.find(b => b.sellerId === id) || {}).sellerName || id;
            setOnvoNotice(results.map(r => `${nameOf(r.sellerId)}: ${L.onvoResult[r.status === 'skipped' ? r.reason : r.status] || r.status}`).join(' · '));
        } catch {
            setActionError(L.onvoFailed);
        } finally {
            setOnvoSending(false);
            await loadPayouts();
        }
    };

    const handleSaveCommission = async () => {
        const rate = Number(commissionInput);
        if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
            setActionError(L.invalidCommission);
            return;
        }
        setSavingCommission(true);
        setActionError('');
        try {
            const res = await fetch('/api/admin/settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ commissionRate: rate }),
            });
            if (!res.ok) throw new Error('SETTINGS_FAILED');
            setCommissionRate(rate);
            await loadAnalytics();
        } catch {
            setActionError(L.actionFailed);
        } finally {
            setSavingCommission(false);
        }
    };

    if (!user) {
        return (
            <div className="bg-white p-8 rounded-lg shadow-md border text-center">
                <h2 className="text-2xl font-bold text-gray-800">{L.loginRequired}</h2>
                <button onClick={() => navigate('/login')} className="mt-6 bg-purple-600 text-white py-3 px-6 rounded-lg font-semibold hover:bg-purple-700 transition-colors">
                    {L.loginButton}
                </button>
            </div>
        );
    }

    if (!isAdmin) {
        return (
            <div className="bg-white p-8 rounded-lg shadow-md border text-center">
                <h2 className="text-2xl font-bold text-gray-800">{L.notAuthorized}</h2>
                <button onClick={() => navigate('/')} className="mt-6 bg-purple-600 text-white py-3 px-6 rounded-lg font-semibold hover:bg-purple-700 transition-colors">
                    {L.goHome}
                </button>
            </div>
        );
    }

    // Each tab and the permission it needs.
    const tabs = [
        ['overview', L.tabOverview, null],
        ['users', L.tabUsers, 'users_view'],
        ['items', L.tabItems, 'items_view'],
        ['orders', L.tabOrders, 'orders_view'],
        ['analytics', L.tabAnalytics, 'analytics'],
        ['payouts', L.tabPayouts, 'payouts'],
        ['sinpe', L.tabSinpe, 'sinpe'],
        ['signups', L.tabSignups, 'signups'],
        ['review', L.tabReview, 'orders_view'],
        ['reports', L.tabReports, 'reports'],
        ['staff', L.tabStaff, 'staff'],
    ].filter(([, , permission]) => !permission || canDo(permission));
    const shownTab = tabs.some(([key]) => key === tab) ? tab : 'overview';
    const myRole = roleByKey(user.staffRole);

    return (
        <>
            {messagingThreadId && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={() => setMessagingThreadId(null)}>
                    <div className="bg-white p-6 rounded-lg shadow-xl w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-lg font-bold">{L.messages}</h3>
                            <button type="button" onClick={() => setMessagingThreadId(null)} className="text-gray-400 hover:text-gray-600">×</button>
                        </div>
                        <ChatPanel
                            loc={loc}
                            user={user}
                            users={chatUsers}
                            threads={supportThreads}
                            role="seller"
                            activeThreadId={messagingThreadId}
                            onSelectThread={setMessagingThreadId}
                        />
                    </div>
                </div>
            )}
            {payoutTarget && (
                <PayoutModal
                    balance={payoutTarget}
                    loc={loc}
                    L={L}
                    onClose={() => setPayoutTarget(null)}
                    onSubmit={handleRecordPayout}
                />
            )}
            {viewingUserId && (
                <AdminUserDetailModal
                    userId={viewingUserId}
                    loc={loc}
                    onClose={() => setViewingUserId(null)}
                    onUserUpdated={(updated) => setAllUsers(prev => prev.map(u => (u.id === updated.id ? updated : u)))}
                />
            )}
            {editingItem && (
                <AdminItemEditModal
                    item={editingItem}
                    loc={loc}
                    onClose={() => setEditingItem(null)}
                    onSaved={handleItemSaved}
                />
            )}
            {creatingUser && (
                <AdminCreateUserModal
                    loc={loc}
                    onClose={() => setCreatingUser(false)}
                    onCreated={(newUser) => setAllUsers(prev => [newUser, ...prev])}
                />
            )}
            <div className="space-y-6">
                <h1 className="text-3xl font-bold text-gray-800">{L.title}</h1>
                {myRole && <p className="text-sm text-gray-500 -mt-4">{L.signedInAs} {myRole.label[loc === 'en' ? 'en' : 'es']}</p>}

                {actionError && <div className="p-3 bg-red-100 text-red-700 rounded-lg text-sm">{actionError}</div>}

                <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-2">
                    {tabs.map(([key, label]) => (
                        <button
                            key={key}
                            onClick={() => setTab(key)}
                            className={`px-4 py-2 rounded-lg text-sm font-semibold ${shownTab === key ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                        >
                            {label}
                            {key === 'payouts' && payoutsData.balances.length > 0 && (
                                <span className="ml-2 bg-red-500 text-white text-xs rounded-full px-1.5 py-0.5">{payoutsData.balances.length}</span>
                            )}
                            {key === 'review' && overdueReviews(orders).length + overdueDeliveries(orders, graceDays).length > 0 && (
                                <span className="ml-2 bg-red-500 text-white text-xs rounded-full px-1.5 py-0.5">{overdueReviews(orders).length + overdueDeliveries(orders, graceDays).length}</span>
                            )}
                            {key === 'reports' && openReports > 0 && (
                                <span className="ml-2 bg-red-500 text-white text-xs rounded-full px-1.5 py-0.5">{openReports}</span>
                            )}
                            {key === 'orders' && claimPendingOrders.length > 0 && (
                                <span className="ml-2 bg-red-500 text-white text-xs rounded-full px-1.5 py-0.5">{claimPendingOrders.length}</span>
                            )}
                        </button>
                    ))}
                </div>

                {shownTab === 'overview' && (
                    <div className="space-y-6">
                        <div className="bg-white p-6 rounded-lg shadow-md border">
                            <h2 className="text-2xl font-bold mb-4">{L.platformStats}</h2>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                <StatCard title={L.totalUsers} value={stats.totalUsers} />
                                <StatCard title={L.totalItems} value={stats.totalItems} />
                                <StatCard title={L.activeAuctions} value={stats.activeAuctions} />
                                <StatCard title={L.totalValue} value={formatMoneyTotals(stats.totalValue, loc) || '—'} />
                            </div>
                        </div>

                        {analytics && (
                            <>
                                <div className="bg-white p-6 rounded-lg shadow-md border">
                                    <h2 className="text-lg font-bold mb-4">{L.financialMetrics}</h2>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                        <StatCard title={L.gmv} value={moneyList(analytics.financial.gmvByCurrency, loc)} />
                                        <StatCard title={L.platformRevenue} value={moneyList(analytics.financial.platformRevenueByCurrency, loc)} />
                                        <StatCard title={L.aov} value={moneyList(analytics.financial.aovByCurrency, loc)} />
                                        <StatCard title={L.payoutsTotal} value={moneyList(analytics.financial.payoutsByCurrency, loc)} />
                                    </div>
                                </div>
                                <div className="bg-white p-6 rounded-lg shadow-md border">
                                    <h2 className="text-lg font-bold mb-4">{L.userGrowth}</h2>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                        <StatCard title={L.activeUsers} value={`${analytics.growth.dau} / ${analytics.growth.mau}`} />
                                        <StatCard title={L.newVsReturning} value={`${analytics.growth.newBuyers} / ${analytics.growth.returningBuyers}`} />
                                        <StatCard title={L.vendorGrowth} value={analytics.growth.totalSellers} />
                                        <StatCard title={L.buyerSellerRatio} value={analytics.growth.buyerToSellerRatio !== null ? `${analytics.growth.buyerToSellerRatio.toFixed(1)} : 1` : '—'} />
                                    </div>
                                </div>
                                <div className="bg-white p-6 rounded-lg shadow-md border">
                                    <h2 className="text-lg font-bold mb-4">{L.liquidityOps}</h2>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                        <StatCard title={L.conversionRateLabel} value={`${analytics.liquidity.conversionRate.toFixed(1)}%`} />
                                        <StatCard title={L.activeListingsLabel2} value={analytics.liquidity.activeListings} />
                                        <StatCard title={L.outOfStockLabel} value={analytics.liquidity.outOfStock} />
                                        <StatCard title={L.disputeStats} value={`${analytics.liquidity.disputeRate.toFixed(1)}%`} />
                                    </div>
                                </div>
                            </>
                        )}
                    </div>
                )}

                {shownTab === 'users' && (
                    <div className="bg-white p-6 rounded-lg shadow-md border">
                        <div className="flex justify-between items-center mb-4">
                            <h2 className="text-2xl font-bold">{L.userManagement}</h2>
                            {canDo('users_manage') && <button onClick={() => setCreatingUser(true)} className="bg-purple-600 text-white py-2 px-4 rounded-lg font-semibold hover:bg-purple-700 text-sm">
                                {L.addUser}
                            </button>}
                        </div>
                        <div className="flex flex-wrap gap-3 mb-4">
                            <input
                                type="text"
                                value={userQuery}
                                onChange={(e) => setUserQuery(e.target.value)}
                                placeholder={L.searchUsers}
                                className="flex-1 min-w-[220px] border-gray-300 rounded-lg shadow-sm focus:ring-purple-500 focus:border-purple-500 p-2.5 border text-sm"
                            />
                            <select
                                value={userStatusFilter}
                                onChange={(e) => setUserStatusFilter(e.target.value)}
                                className="border-gray-300 rounded-lg shadow-sm focus:ring-purple-500 focus:border-purple-500 p-2.5 border text-sm"
                            >
                                <option value="all">{L.allStatuses}</option>
                                <option value="active">{L.activeOnly}</option>
                                <option value="suspended">{L.suspendedOnly}</option>
                            </select>
                            <select
                                value={userSort}
                                onChange={(e) => setUserSort(e.target.value)}
                                className="border-gray-300 rounded-lg shadow-sm focus:ring-purple-500 focus:border-purple-500 p-2.5 border text-sm"
                            >
                                <option value="newest">{L.sortNewest}</option>
                                <option value="oldest">{L.sortOldest}</option>
                                <option value="nameAsc">{L.sortNameAsc}</option>
                                <option value="nameDesc">{L.sortNameDesc}</option>
                                <option value="emailAsc">{L.sortEmailAsc}</option>
                            </select>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm text-left text-gray-500">
                                <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                                    <tr>
                                        <th scope="col" className="px-6 py-3">{L.accountNumber}</th>
                                        <th scope="col" className="px-6 py-3">{L.profileName}</th>
                                        <th scope="col" className="px-6 py-3">{L.email}</th>
                                        <th scope="col" className="px-6 py-3">{L.phone}</th>
                                        <th scope="col" className="px-6 py-3">{L.location}</th>
                                        <th scope="col" className="px-6 py-3">{L.actions}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {loadingUsers && (
                                        <tr><td className="px-6 py-4" colSpan={6}>{L.loading}</td></tr>
                                    )}
                                    {!loadingUsers && visibleUsers.length === 0 && (
                                        <tr><td className="px-6 py-4" colSpan={6}>{L.noUsersMatch}</td></tr>
                                    )}
                                    {visibleUsers.map(u => (
                                        <tr key={u.id} className="bg-white border-b">
                                            <td className="px-6 py-4">{u.accountNumber}</td>
                                            <td className="px-6 py-4 font-medium text-gray-900">
                                                {u.profileName}
                                                {u.isSuspended && (
                                                    <span className="ml-2 text-xs font-semibold text-red-600 uppercase">{L.suspended}</span>
                                                )}
                                            </td>
                                            <td className="px-6 py-4">{u.email}</td>
                                            <td className="px-6 py-4">{u.countryCode} {u.phone}</td>
                                            <td className="px-6 py-4">{[u.city, u.province].filter(Boolean).join(', ') || '—'}</td>
                                            <td className="px-6 py-4 space-x-4">
                                                <button onClick={() => setViewingUserId(u.id)} className="font-medium text-purple-600 hover:underline">{L.viewProfile}</button>
                                                {canDo('messages') && <button onClick={() => handleOpenMessage(u)} className="font-medium text-blue-600 hover:underline" disabled={u.isAdmin}>{L.message}</button>}
                                                {canDo('users_manage') && (
                                                    <button onClick={() => handleToggleSuspend(u)} className="font-medium text-red-600 hover:underline" disabled={u.isAdmin}>
                                                        {u.isSuspended ? L.unsuspend : L.suspend}
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {shownTab === 'items' && (
                    <div className="bg-white p-6 rounded-lg shadow-md border">
                        <h2 className="text-2xl font-bold mb-4">{L.itemManagement}</h2>
                        <input
                            type="search"
                            value={itemQuery}
                            onChange={(e) => setItemQuery(e.target.value)}
                            placeholder={L.searchItems}
                            aria-label={L.searchItems}
                            className="w-full sm:w-80 p-2 border border-gray-300 rounded-lg mb-4"
                        />
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm text-left text-gray-500">
                                <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                                    <tr>
                                        <th scope="col" className="px-6 py-3">{L.itemId}</th>
                                        <th scope="col" className="px-6 py-3">{L.itemTitle}</th>
                                        <th scope="col" className="px-6 py-3">{L.seller}</th>
                                        <th scope="col" className="px-6 py-3">{L.price}</th>
                                        <th scope="col" className="px-6 py-3">{L.posted}</th>
                                        <th scope="col" className="px-6 py-3">{L.lastModified}</th>
                                        <th scope="col" className="px-6 py-3">{L.modifiedBy}</th>
                                        <th scope="col" className="px-6 py-3">{L.actions}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {allItems.map(item => (
                                        <tr key={item.id} className="bg-white border-b">
                                            <td className="px-6 py-4">{item.id}</td>
                                            <td className="px-6 py-4 font-medium text-gray-900">
                                                <a href={`/item/${item.id}`} target="_blank" rel="noopener noreferrer" className="text-purple-600 hover:underline">{item.title}</a>
                                            </td>
                                            <td className="px-6 py-4">{item.sellerName}</td>
                                            <td className="px-6 py-4">{CRC(item.price || item.currentBid, loc, itemCurrency(item))}</td>
                                            <td className="px-6 py-4"><DateCell ms={item.postedAt} loc={loc} /></td>
                                            <td className="px-6 py-4"><DateCell ms={item.updatedAt} loc={loc} /></td>
                                            <td className="px-6 py-4">
                                                {item.updatedBy ? (
                                                    <>
                                                        {item.updatedBy.name}
                                                        <span className="block text-xs text-gray-400">{item.updatedBy.isSeller ? L.bySeller : L.byStaff}</span>
                                                    </>
                                                ) : '—'}
                                            </td>
                                            <td className="px-6 py-4 space-x-4">
                                                {canDo('items_manage') && <button onClick={() => setEditingItem(item)} className="font-medium text-blue-600 hover:underline">{L.editItem}</button>}
                                                {canDo('items_manage') && <button onClick={() => handleRemoveItem(item)} className="font-medium text-red-600 hover:underline">{L.remove}</button>}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <div className="mt-4 text-center space-y-2">
                            <p className="text-sm text-gray-500">
                                {loadingItems ? L.loading : (allItems.length === 0 ? L.noItemsFound : L.itemsShown(allItems.length, itemStats.totalItems))}
                            </p>
                            {itemsHasMore && !loadingItems && (
                                <button type="button" onClick={() => loadAdminItems({ q: itemQuery.trim(), page: itemPage + 1 })} className="bg-white border border-gray-300 text-gray-800 py-2 px-6 rounded-lg font-semibold hover:bg-gray-50">
                                    {L.loadMore}
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {shownTab === 'orders' && (
                    <div className="bg-white p-6 rounded-lg shadow-md border">
                        <h2 className="text-2xl font-bold mb-4">{L.tabOrders}</h2>
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm text-left text-gray-500">
                                <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                                    <tr>
                                        <th scope="col" className="px-4 py-3">{L.orderId}</th>
                                        <th scope="col" className="px-4 py-3">{L.itemTitle}</th>
                                        <th scope="col" className="px-4 py-3">{L.buyer}</th>
                                        <th scope="col" className="px-4 py-3">{L.seller}</th>
                                        <th scope="col" className="px-4 py-3">{L.status}</th>
                                        <th scope="col" className="px-4 py-3">{L.amount}</th>
                                        <th scope="col" className="px-4 py-3">{L.fulfillment}</th>
                                        <th scope="col" className="px-4 py-3">{L.tracking}</th>
                                        <th scope="col" className="px-4 py-3">{L.actions}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {loadingOrders && (
                                        <tr><td className="px-4 py-4" colSpan={9}>{L.loading}</td></tr>
                                    )}
                                    {!loadingOrders && orders.length === 0 && (
                                        <tr><td className="px-4 py-4" colSpan={9}>{L.noOrders}</td></tr>
                                    )}
                                    {ordersClaimsFirst.map(o => (
                                        <React.Fragment key={o.id}>
                                        <tr className={`align-top ${o.status === 'claim_pending' ? 'bg-amber-50' : 'bg-white'} ${o.claimReason ? '' : 'border-b'}`}>
                                            <td className="px-4 py-3 font-mono text-xs">{o.id}</td>
                                            <td className="px-4 py-3">{o.itemTitle}</td>
                                            <td className="px-4 py-3">{o.buyerName}</td>
                                            <td className="px-4 py-3">{o.sellerName}</td>
                                            <td className="px-4 py-3">{buyerStatusLabel(o, loc)}</td>
                                            <td className="px-4 py-3">{money(o.amount + (o.shippingCost || 0), o.currency, loc)}</td>
                                            <td className="px-4 py-3">{o.fulfillment}</td>
                                            <td className="px-4 py-3">{o.trackingNumber || '—'}</td>
                                            <td className="px-4 py-3">
                                                {canDo('claims') && ['escrow_held', 'shipped', 'awaiting_confirmation'].includes(o.status) && (
                                                    <button
                                                        onClick={() => handleReleaseFunds(o)}
                                                        disabled={resolvingClaim === o.id}
                                                        className="font-medium text-purple-600 hover:underline text-left disabled:opacity-50"
                                                    >
                                                        {resolvingClaim === o.id ? L.resolving : L.releaseToSeller}
                                                    </button>
                                                )}
                                                {canDo('claims') && o.status === 'claim_pending' && (
                                                    <div className="flex flex-col gap-1">
                                                        <button
                                                            onClick={() => handleResolveClaim(o, 'approve')}
                                                            disabled={resolvingClaim === o.id}
                                                            className="font-medium text-red-600 hover:underline text-left disabled:opacity-50"
                                                        >
                                                            {resolvingClaim === o.id ? L.resolving : L.approveRefund}
                                                        </button>
                                                        <button
                                                            onClick={() => handleResolveClaim(o, 'deny')}
                                                            disabled={resolvingClaim === o.id}
                                                            className="font-medium text-green-600 hover:underline text-left disabled:opacity-50"
                                                        >
                                                            {resolvingClaim === o.id ? L.resolving : L.denyReleaseFunds}
                                                        </button>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                        {o.claimReason && (
                                            <tr className={`border-b ${o.status === 'claim_pending' ? 'bg-amber-50' : 'bg-white'}`}>
                                                <td className="px-4 pb-3" colSpan={9}>
                                                    <p className="sticky left-0 max-w-[60vw] lg:max-w-3xl whitespace-pre-wrap break-words text-gray-800">
                                                        <span className="font-semibold">
                                                            {L.claimReasonLabel}
                                                            {o.claimFiledAt ? ` (${new Date(o.claimFiledAt).toLocaleDateString(loc === 'en' ? 'en-US' : 'es-CR')})` : ''}:
                                                        </span>{' '}
                                                        {o.claimReason}
                                                    </p>
                                                </td>
                                            </tr>
                                        )}
                                        </React.Fragment>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {shownTab === 'analytics' && (
                    <div className="space-y-6">
                        <div className="flex justify-end">
                            <select
                                value={analyticsPeriod}
                                onChange={(e) => setAnalyticsPeriod(e.target.value)}
                                className="border-gray-300 rounded-lg shadow-sm focus:ring-purple-500 focus:border-purple-500 p-2.5 border text-sm"
                            >
                                <option value="7d">{L.period7d}</option>
                                <option value="30d">{L.period30d}</option>
                                <option value="90d">{L.period90d}</option>
                                <option value="all">{L.periodAll}</option>
                            </select>
                        </div>

                        {loadingAnalytics && <div className="bg-white p-6 rounded-lg shadow-md border">{L.loading}</div>}
                        {analytics && (
                            <>
                                {/* Financial Metrics */}
                                <div className="bg-white p-6 rounded-lg shadow-md border">
                                    <h2 className="text-2xl font-bold mb-4">{L.financialMetrics}</h2>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                                        <StatCard title={L.gmv} value={moneyList(analytics.financial.gmvByCurrency, loc)} />
                                        <StatCard title={L.platformRevenue} value={moneyList(analytics.financial.platformRevenueByCurrency, loc)} />
                                        <StatCard title={L.aov} value={moneyList(analytics.financial.aovByCurrency, loc)} />
                                        <StatCard title={L.payoutsTotal} value={moneyList(analytics.financial.payoutsByCurrency, loc)} />
                                        <StatCard title={L.refundsTotal} value={moneyList(analytics.financial.refundsByCurrency, loc)} />
                                    </div>
                                    <div className="pt-4 border-t flex items-end gap-3">
                                        <div>
                                            <label className="text-xs font-semibold text-gray-500 block mb-1">{L.commissionRateLabel}</label>
                                            <input
                                                type="number" min="0" max="100" step="0.1"
                                                value={commissionInput}
                                                onChange={(e) => setCommissionInput(e.target.value)}
                                                className="w-32 p-2 border rounded-lg text-sm"
                                            />
                                        </div>
                                        {canDo('settings') && <button
                                            onClick={handleSaveCommission}
                                            disabled={savingCommission || Number(commissionInput) === commissionRate}
                                            className="bg-purple-600 text-white py-2 px-4 rounded-lg font-semibold hover:bg-purple-700 disabled:opacity-60 text-sm"
                                        >
                                            {savingCommission ? L.savingRate : L.saveRate}
                                        </button>}
                                    </div>
                                </div>

                                <div className="bg-white p-6 rounded-lg shadow-md border">
                                    <h2 className="text-xl font-bold mb-4">{L.ordersByStatus}</h2>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                        {Object.entries(analytics.statusCounts).map(([status, count]) => (
                                            <StatCard key={status} title={status} value={count} />
                                        ))}
                                    </div>
                                </div>

                                <div className="grid md:grid-cols-2 gap-6">
                                    <div className="bg-white p-6 rounded-lg shadow-md border">
                                        <h2 className="text-xl font-bold mb-4">{L.topSellers}</h2>
                                        <table className="w-full text-sm text-left text-gray-500">
                                            <tbody>
                                                {analytics.topSellers.map((r, i) => (
                                                    <tr key={i} className="border-b">
                                                        <td className="py-2">{r.sellerName}</td>
                                                        <td className="py-2 text-right">{money(r.revenue, r.currency, loc)}</td>
                                                        <td className="py-2 text-right text-gray-400">{r.orders}</td>
                                                    </tr>
                                                ))}
                                                {analytics.topSellers.length === 0 && <tr><td className="py-2 text-gray-400">—</td></tr>}
                                            </tbody>
                                        </table>
                                    </div>
                                    <div className="bg-white p-6 rounded-lg shadow-md border">
                                        <h2 className="text-xl font-bold mb-4">{L.topBuyers}</h2>
                                        <table className="w-full text-sm text-left text-gray-500">
                                            <tbody>
                                                {analytics.topBuyers.map((r, i) => (
                                                    <tr key={i} className="border-b">
                                                        <td className="py-2">{r.buyerName}</td>
                                                        <td className="py-2 text-right">{money(r.revenue, r.currency, loc)}</td>
                                                        <td className="py-2 text-right text-gray-400">{r.orders}</td>
                                                    </tr>
                                                ))}
                                                {analytics.topBuyers.length === 0 && <tr><td className="py-2 text-gray-400">—</td></tr>}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>

                                <div className="bg-white p-6 rounded-lg shadow-md border">
                                    <h2 className="text-xl font-bold mb-4">{L.topItems}</h2>
                                    <table className="w-full text-sm text-left text-gray-500">
                                        <tbody>
                                            {analytics.topItems.map((r, i) => (
                                                <tr key={i} className="border-b">
                                                    <td className="py-2">{r.itemTitle}</td>
                                                    <td className="py-2 text-gray-400">{r.sellerName}</td>
                                                    <td className="py-2 text-right">{money(r.revenue, r.currency, loc)}</td>
                                                    <td className="py-2 text-right text-gray-400">{r.orders}</td>
                                                </tr>
                                            ))}
                                            {analytics.topItems.length === 0 && <tr><td className="py-2 text-gray-400">—</td></tr>}
                                        </tbody>
                                    </table>
                                </div>

                                {/* Buyer & Seller (User) Growth */}
                                <div className="bg-white p-6 rounded-lg shadow-md border">
                                    <h2 className="text-2xl font-bold mb-4">{L.userGrowth}</h2>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                        <StatCard title={`DAU / MAU`} value={`${analytics.growth.dau} / ${analytics.growth.mau}`} />
                                        <StatCard title={L.newBuyersLabel} value={analytics.growth.newBuyers} />
                                        <StatCard title={L.returningBuyersLabel} value={analytics.growth.returningBuyers} />
                                        <StatCard title={L.buyerSellerRatio} value={analytics.growth.buyerToSellerRatio !== null ? `${analytics.growth.buyerToSellerRatio.toFixed(1)} : 1` : '—'} />
                                        <StatCard title={L.newSellersLabel} value={analytics.growth.newSellers} />
                                        <StatCard title={L.activeSellersLabel} value={analytics.growth.activeSellers} />
                                        <StatCard title={L.churnedSellersLabel} value={analytics.growth.churnedSellers} />
                                        <StatCard title={L.totalSellersLabel} value={analytics.growth.totalSellers} />
                                    </div>
                                </div>

                                {/* Marketplace Liquidity & Operations */}
                                <div className="bg-white p-6 rounded-lg shadow-md border">
                                    <h2 className="text-2xl font-bold mb-4">{L.liquidityOps}</h2>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                                        <StatCard title={L.conversionRateLabel} value={`${analytics.liquidity.conversionRate.toFixed(1)}%`} />
                                        <StatCard title={L.views} value={analytics.liquidity.views} />
                                        <StatCard title={L.conversions} value={analytics.liquidity.conversions} />
                                        <StatCard title={L.disputeStats} value={`${analytics.liquidity.disputeRate.toFixed(1)}%`} />
                                        <StatCard title={L.totalListingsLabel} value={analytics.liquidity.totalListings} />
                                        <StatCard title={L.activeListingsLabel2} value={analytics.liquidity.activeListings} />
                                        <StatCard title={L.outOfStockLabel} value={analytics.liquidity.outOfStock} />
                                        <StatCard title={L.disputedOrdersLabel} value={`${analytics.liquidity.disputedOrders} / ${analytics.liquidity.totalOrdersInPeriod}`} />
                                    </div>
                                    <div className="grid md:grid-cols-2 gap-6 pt-4 border-t">
                                        <div>
                                            <h3 className="text-sm font-semibold text-gray-500 mb-2">{L.topSearchesLabel}</h3>
                                            {analytics.liquidity.topSearches.length === 0 ? <p className="text-sm text-gray-400">{L.noSearches}</p> : (
                                                <table className="w-full text-sm text-left text-gray-500">
                                                    <tbody>
                                                        {analytics.liquidity.topSearches.map((s, i) => (
                                                            <tr key={i} className="border-b">
                                                                <td className="py-1">{s.term}</td>
                                                                <td className="py-1 text-right text-gray-400">{s.count}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            )}
                                        </div>
                                        <div>
                                            <h3 className="text-sm font-semibold text-gray-500 mb-2">{L.topZeroResultLabel}</h3>
                                            {analytics.liquidity.topZeroResultSearches.length === 0 ? <p className="text-sm text-gray-400">{L.noSearches}</p> : (
                                                <table className="w-full text-sm text-left text-gray-500">
                                                    <tbody>
                                                        {analytics.liquidity.topZeroResultSearches.map((s, i) => (
                                                            <tr key={i} className="border-b">
                                                                <td className="py-1">{s.term}</td>
                                                                <td className="py-1 text-right text-gray-400">{s.count}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </>
                        )}
                    </div>
                )}

                {shownTab === 'sinpe' && <AdminSinpePayments loc={loc} />}
                {shownTab === 'staff' && <AdminStaff loc={loc} />}
                {shownTab === 'signups' && <AdminSignupRequests loc={loc} />}

                {shownTab === 'reports' && (
                    <AdminReports
                        loc={loc}
                        onChanged={(action) => {
                            loadReportCount();
                            // A hidden listing or suspended account shows elsewhere too.
                            if (action === 'hide_item' || action === 'suspend_user') window.location.assign('/admin?tab=reports');
                        }}
                        onMessage={canDo('messages') ? (userId) => handleOpenMessage({ id: userId }) : null}
                    />
                )}

                {shownTab === 'review' && (
                    <AdminOverdueReviews
                        loc={loc}
                        orders={orders}
                        loading={loadingOrders}
                        busyId={resolvingClaim}
                        onRelease={canDo('claims') ? handleReleaseFunds : null}
                        onMessage={canDo('messages') ? (userId) => handleOpenMessage({ id: userId }) : null}
                        graceDays={graceDays}
                        onGraceDaysChange={setGraceDays}
                    />
                )}

                {shownTab === 'payouts' && (
                    <div className="space-y-6">
                        <div className="bg-white p-6 rounded-lg shadow-md border">
                            <h2 className="text-2xl font-bold mb-4">{L.outstandingBalances}</h2>
                            {!payoutsData.onvoEnabled && <p className="text-sm text-gray-500 mb-3">{L.onvoOffNote}</p>}
                            {onvoNotice && <p className="text-sm text-gray-700 bg-gray-50 border rounded-lg p-3 mb-3">{onvoNotice}</p>}
                            {payoutsData.onvoEnabled && payoutsData.balances.filter(b => !b.onvoBlocked).length > 1 && (
                                <button
                                    disabled={onvoSending}
                                    onClick={() => handleSendOnvo(payoutsData.balances.filter(b => !b.onvoBlocked))}
                                    className="mb-3 bg-green-600 text-white py-2 px-4 rounded-lg text-sm font-semibold hover:bg-green-700 disabled:opacity-60"
                                >
                                    {onvoSending ? L.saving : `${L.payAllOnvo} (${payoutsData.balances.filter(b => !b.onvoBlocked).length})`}
                                </button>
                            )}
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm text-left text-gray-500">
                                    <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                                        <tr>
                                            <th className="px-4 py-3">{L.seller}</th>
                                            <th className="px-4 py-3">{L.outstanding}</th>
                                            <th className="px-4 py-3">{L.toSend}</th>
                                            <th className="px-4 py-3">{L.actions}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {loadingPayouts && (
                                            <tr><td className="px-4 py-4" colSpan={4}>{L.loading}</td></tr>
                                        )}
                                        {!loadingPayouts && payoutsData.balances.length === 0 && (
                                            <tr><td className="px-4 py-4" colSpan={4}>{L.noBalances}</td></tr>
                                        )}
                                        {payoutsData.balances.map((b, i) => (
                                            <tr key={i} className="bg-white border-b">
                                                <td className="px-4 py-3 font-medium text-gray-900">
                                                    {b.sellerName}
                                                    {!b.payoutAccount && <span className="block text-xs font-normal text-amber-700">{L.noPayoutAccount}</span>}
                                                </td>
                                                <td className="px-4 py-3">{money(b.outstanding, b.currency, loc)}</td>
                                                <td className="px-4 py-3">
                                                    {money(b.toSend, b.currency, loc)}
                                                    {b.commission > 0 && <span className="block text-xs text-gray-400">{L.commissionNote}: {money(b.commission, b.currency, loc)}</span>}
                                                </td>
                                                <td className="px-4 py-3 space-x-4 whitespace-nowrap">
                                                    {payoutsData.onvoEnabled && !b.onvoBlocked && (
                                                        <button disabled={onvoSending} onClick={() => handleSendOnvo([b])} className="font-medium text-green-700 hover:underline disabled:opacity-60">{L.payWithOnvo}</button>
                                                    )}
                                                    <button onClick={() => setPayoutTarget(b)} className="font-medium text-purple-600 hover:underline">{L.payOut}</button>
                                                    {payoutsData.onvoEnabled && b.onvoBlocked && <span className="block text-xs text-amber-700">{L.onvoBlocked[b.onvoBlocked]}</span>}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="bg-white p-6 rounded-lg shadow-md border">
                            <h2 className="text-xl font-bold mb-4">{L.payoutHistory}</h2>
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm text-left text-gray-500">
                                    <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                                        <tr>
                                            <th className="px-4 py-3">{L.seller}</th>
                                            <th className="px-4 py-3">{L.amount}</th>
                                            <th className="px-4 py-3">{L.statusLabel}</th>
                                            <th className="px-4 py-3">{L.note}</th>
                                            <th className="px-4 py-3">{L.purchased}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {!loadingPayouts && payoutsData.history.length === 0 && (
                                            <tr><td className="px-4 py-4" colSpan={5}>{L.noPayouts}</td></tr>
                                        )}
                                        {payoutsData.history.map(p => (
                                            <tr key={p.id} className="bg-white border-b">
                                                <td className="px-4 py-3">{p.sellerName}</td>
                                                <td className="px-4 py-3">
                                                    {money(p.amount, p.currency, loc)}
                                                    {p.commission > 0 && <span className="block text-xs text-gray-400">{L.commissionNote}: {money(p.commission, p.currency, loc)}</span>}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span className={p.status === 'paid' ? 'text-green-700' : p.status === 'failed' ? 'text-red-600' : 'text-amber-700'}>{L.payoutStatus[p.status] || p.status}</span>
                                                    {p.status === 'failed' && p.failureReason && <span className="block text-xs text-gray-500">{p.failureReason}</span>}
                                                </td>
                                                <td className="px-4 py-3">{p.viaOnvo ? L.viaOnvo : (p.note || '—')}</td>
                                                <td className="px-4 py-3">{new Date(p.paidOutAt).toLocaleDateString()}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </>
    );
};

export default AdminPage;
