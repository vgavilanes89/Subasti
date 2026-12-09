import React, { useState, useEffect, useCallback } from 'react';
import { CRC } from './Shared';
import Avatar from './Avatar';
import { useAuth } from '../context/AuthContext';
import { can } from '../data/staffRoles';

const money = (amount, currency, loc) => CRC(amount, loc, currency);

const moneysByCurrency = (byCurrency, loc) => {
    const entries = Object.entries(byCurrency || {}).filter(([, v]) => v > 0);
    if (entries.length === 0) return '—';
    return entries.map(([currency, v]) => money(v, currency, loc)).join(' + ');
};

const ItemLink = ({ id, title }) => (
    <a href={`/item/${id}`} target="_blank" rel="noopener noreferrer" className="text-purple-600 hover:underline">
        {title}
    </a>
);

const EMPTY_FORM = {
    realName: '', profileName: '', email: '', cedula: '',
    countryCode: '', phone: '', province: '', city: '',
};

const AdminUserDetailModal = ({ userId, loc, onClose, onUserUpdated }) => {
    const { user: me } = useAuth();
    // Staff accounts are changed from the Staff tab, by those who manage staff.
    const mayEdit = (profile) => can(me, 'users_manage') && (!profile || !profile.isAdmin || can(me, 'staff'));
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [editing, setEditing] = useState(false);
    const [form, setForm] = useState(EMPTY_FORM);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [businessBusy, setBusinessBusy] = useState(false);
    const [idBusy, setIdBusy] = useState(false);

    const L = loc === 'en' ? {
        profile: 'Profile', edit: 'Edit', cancel: 'Cancel', save: 'Save Changes', saving: 'Saving…',
        removePhoto: 'Remove photo', confirmRemovePhoto: "Remove this user's profile picture?", removePhotoFailed: 'Could not remove the photo.',
        realName: 'Full Name', profileName: 'Profile Name', email: 'Email', cedula: 'Cédula',
        countryCode: 'Country Code', phone: 'Phone', province: 'Province', city: 'City',
        stats: 'Statistics', spent: 'Total Spent', earned: 'Total Earned',
        ordersAsBuyer: 'Orders as Buyer', ordersAsSeller: 'Orders as Seller',
        itemsListed: 'Items Listed', activeListings: 'Active Listings',
        bidsPlaced: 'Bids Placed', auctionsWon: 'Auctions Won', watching: 'Watching',
        purchaseHistory: 'Purchase History', salesHistory: 'Sales History',
        listedItems: 'Items Listed', bidHistory: 'Bid History', watchlist: 'Watchlist',
        item: 'Item', with: 'With', status: 'Status', amount: 'Amount', date: 'Date',
        price: 'Price', winning: 'Winning', outbid: 'Outbid', ended: 'Ended',
        noData: 'None yet.', loading: 'Loading…', close: 'Close',
        joined: 'Joined',
        idVerified: 'ID verified', idNotVerified: 'ID not verified', markVerified: 'Mark ID verified', unmarkVerified: 'Remove ID verified',
        confirmMarkVerified: 'Confirm you have checked this person\'s identity. Buyers will see an "ID verified" badge next to their name.',
        confirmUnmarkVerified: 'Remove the "ID verified" badge from this account?', idFailed: 'Could not change the ID status.',
        business: 'Business account', registeredAs: 'Registered as', removeBusiness: 'Remove business label', restoreBusiness: 'Restore business label',
        confirmRemoveBusiness: 'Take the business label away from this account? Its listings are not affected, and the company number stays reserved.',
        businessRemoved: 'Removed', businessActive: 'Active', businessFailed: 'Could not change the business.',
    } : {
        profile: 'Perfil', edit: 'Editar', cancel: 'Cancelar', save: 'Guardar Cambios', saving: 'Guardando…',
        removePhoto: 'Quitar foto', confirmRemovePhoto: '¿Quitar la foto de perfil de este usuario?', removePhotoFailed: 'No se pudo quitar la foto.',
        realName: 'Nombre Completo', profileName: 'Nombre de Perfil', email: 'Correo', cedula: 'Cédula',
        countryCode: 'Código de País', phone: 'Teléfono', province: 'Provincia', city: 'Ciudad',
        stats: 'Estadísticas', spent: 'Total Gastado', earned: 'Total Ganado',
        ordersAsBuyer: 'Pedidos como Comprador', ordersAsSeller: 'Pedidos como Vendedor',
        itemsListed: 'Artículos Publicados', activeListings: 'Publicaciones Activas',
        bidsPlaced: 'Pujas Realizadas', auctionsWon: 'Subastas Ganadas', watching: 'Siguiendo',
        purchaseHistory: 'Historial de Compras', salesHistory: 'Historial de Ventas',
        listedItems: 'Artículos Publicados', bidHistory: 'Historial de Pujas', watchlist: 'Lista de Seguimiento',
        item: 'Artículo', with: 'Con', status: 'Estado', amount: 'Monto', date: 'Fecha',
        price: 'Precio', winning: 'Ganando', outbid: 'Superado', ended: 'Terminada',
        noData: 'Aún no hay nada.', loading: 'Cargando…', close: 'Cerrar',
        joined: 'Se unió',
        idVerified: 'ID verificada', idNotVerified: 'ID sin verificar', markVerified: 'Marcar ID verificada', unmarkVerified: 'Quitar ID verificada',
        confirmMarkVerified: 'Confirma que revisaste la identidad de esta persona. Los compradores verán una insignia "ID verificada" junto a su nombre.',
        confirmUnmarkVerified: '¿Quitar la insignia "ID verificada" de esta cuenta?', idFailed: 'No se pudo cambiar el estado de la ID.',
        business: 'Cuenta de empresa', registeredAs: 'Inscrita como', removeBusiness: 'Quitar etiqueta de empresa', restoreBusiness: 'Restaurar etiqueta de empresa',
        confirmRemoveBusiness: '¿Quitar la etiqueta de empresa de esta cuenta? Sus artículos no se ven afectados y la cédula jurídica queda reservada.',
        businessRemoved: 'Quitada', businessActive: 'Activa', businessFailed: 'No se pudo cambiar la empresa.',
    };

    const handleBusiness = async (restore) => {
        if (!restore && !window.confirm(L.confirmRemoveBusiness)) return;
        setBusinessBusy(true);
        try {
            const res = await fetch('/api/admin/remove-business', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId, restore }),
            });
            if (!res.ok) throw new Error('BUSINESS_FAILED');
            const body = await res.json();
            setData((prev) => (prev ? { ...prev, business: body.business } : prev));
        } catch {
            setError(L.businessFailed);
        } finally {
            setBusinessBusy(false);
        }
    };

    const handleIdVerified = async (verified) => {
        if (!window.confirm(verified ? L.confirmMarkVerified : L.confirmUnmarkVerified)) return;
        setIdBusy(true);
        try {
            const res = await fetch('/api/admin/update-user', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId, action: 'setIdVerified', verified }),
            });
            if (!res.ok) throw new Error('ID_FAILED');
            const body = await res.json();
            setData((prev) => (prev ? { ...prev, profile: body } : prev));
            onUserUpdated?.(body);
        } catch {
            setSaveError(L.idFailed);
        } finally {
            setIdBusy(false);
        }
    };

    const handleRemoveAvatar = async () => {
        if (!window.confirm(L.confirmRemovePhoto)) return;
        try {
            const res = await fetch('/api/admin/remove-avatar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId }),
            });
            if (!res.ok) throw new Error('REMOVE_FAILED');
            setData((prev) => (prev ? { ...prev, profile: { ...prev.profile, avatarUrl: null } } : prev));
        } catch {
            setError(L.removePhotoFailed);
        }
    };

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const res = await fetch(`/api/admin/user-detail?id=${encodeURIComponent(userId)}`);
            if (!res.ok) throw new Error('LOAD_FAILED');
            const body = await res.json();
            setData(body);
            setForm({
                realName: body.profile.realName || '',
                profileName: body.profile.profileName || '',
                email: body.profile.email || '',
                cedula: body.profile.cedula || '',
                countryCode: body.profile.countryCode || '',
                phone: body.profile.phone || '',
                province: body.profile.province || '',
                city: body.profile.city || '',
            });
        } catch {
            setError(loc === 'en' ? 'Could not load this user.' : 'No se pudo cargar este usuario.');
        } finally {
            setLoading(false);
        }
    }, [userId, loc]);

    useEffect(() => { load(); }, [load]);

    const handleSave = async (e) => {
        e.preventDefault();
        setSaving(true);
        setSaveError('');
        try {
            const res = await fetch('/api/admin/update-user', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId, ...form }),
            });
            const body = await res.json();
            if (!res.ok) throw new Error(body.error || 'SAVE_FAILED');
            setData(prev => ({ ...prev, profile: body }));
            setEditing(false);
            onUserUpdated?.(body);
        } catch (err) {
            setSaveError(err.message === 'SAVE_FAILED' ? (loc === 'en' ? 'Save failed.' : 'Error al guardar.') : err.message);
        } finally {
            setSaving(false);
        }
    };

    const StatCard = ({ title, value }) => (
        <div className="bg-gray-50 p-3 rounded-lg border">
            <h4 className="text-xs text-gray-500 font-medium">{title}</h4>
            <p className="text-xl font-bold text-gray-900">{value}</p>
        </div>
    );

    const field = (name, label, type = 'text') => (
        <div>
            <label className="text-xs font-semibold text-gray-500 block mb-1">{label}</label>
            {editing ? (
                <input
                    type={type}
                    value={form[name]}
                    onChange={(e) => setForm(prev => ({ ...prev, [name]: e.target.value }))}
                    className="w-full p-2 border rounded-lg text-sm"
                    required
                />
            ) : (
                <p className="text-sm text-gray-800">{data.profile[name] || '—'}</p>
            )}
        </div>
    );

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={onClose}>
            <div className="bg-white rounded-lg shadow-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
                <div className="flex justify-between items-start mb-4">
                    <div className="flex items-center gap-3">
                        {data && !loading && <Avatar name={data.profile.profileName} src={data.profile.avatarUrl} size={48} />}
                        <h2 className="text-2xl font-bold text-gray-800">
                            {loading ? L.loading : data?.profile.profileName}
                        </h2>
                        {data?.profile.avatarUrl && !loading && mayEdit(data.profile) && (
                            <button type="button" onClick={handleRemoveAvatar} className="text-sm font-medium text-red-600 hover:underline">{L.removePhoto}</button>
                        )}
                    </div>
                    <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
                </div>

                {loading && <p className="text-gray-500">{L.loading}</p>}
                {error && <p className="text-red-500">{error}</p>}

                {data && !loading && (
                    <div className="space-y-6">
                        {data.business && (
                            <div className="bg-purple-50 p-4 rounded-lg border border-purple-200">
                                <div className="flex flex-wrap justify-between items-center gap-2">
                                    <h3 className="font-bold text-gray-800">{L.business}: {data.business.name} ({data.business.status === 'active' ? L.businessActive : L.businessRemoved})</h3>
                                    {mayEdit(data.profile) && (
                                        <button type="button" disabled={businessBusy} onClick={() => handleBusiness(data.business.status !== 'active')} className="text-sm font-medium text-red-600 hover:underline disabled:opacity-60">
                                            {data.business.status === 'active' ? L.removeBusiness : L.restoreBusiness}
                                        </button>
                                    )}
                                </div>
                                <p className="text-sm text-gray-600 mt-1">{L.registeredAs}: {data.business.legalName} · {data.business.cedulaJuridica}</p>
                            </div>
                        )}
                        <div className="bg-gray-50 p-4 rounded-lg border">
                            <div className="flex justify-between items-center mb-3">
                                <h3 className="text-lg font-bold">{L.profile}</h3>
                                {!mayEdit(data.profile) ? null : !editing ? (
                                    <button type="button" onClick={() => setEditing(true)} className="text-sm font-semibold text-purple-600 hover:underline">{L.edit}</button>
                                ) : (
                                    <button type="button" onClick={() => { setEditing(false); setSaveError(''); }} className="text-sm font-semibold text-gray-500 hover:underline">{L.cancel}</button>
                                )}
                            </div>
                            <form onSubmit={handleSave}>
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                    {field('profileName', L.profileName)}
                                    {field('realName', L.realName)}
                                    {field('email', L.email, 'email')}
                                    {field('cedula', L.cedula)}
                                    {field('countryCode', L.countryCode)}
                                    {field('phone', L.phone)}
                                    {field('province', L.province)}
                                    {field('city', L.city)}
                                </div>
                                <div className="flex flex-wrap items-center gap-3 mt-3">
                                    <span className={`text-sm font-semibold ${data.profile.idVerified ? 'text-green-700' : 'text-gray-500'}`}>
                                        {data.profile.idVerified ? `✓ ${L.idVerified}` : L.idNotVerified}
                                    </span>
                                    {mayEdit(data.profile) && (
                                        <button type="button" disabled={idBusy} onClick={() => handleIdVerified(!data.profile.idVerified)} className="text-sm font-medium text-purple-600 hover:underline disabled:opacity-60">
                                            {data.profile.idVerified ? L.unmarkVerified : L.markVerified}
                                        </button>
                                    )}
                                </div>
                                {!editing && (
                                    <p className="text-xs text-gray-400 mt-3">{L.joined}: {data.profile.createdAt ? new Date(data.profile.createdAt).toLocaleDateString() : '—'}</p>
                                )}
                                {saveError && <p className="text-sm text-red-500 mt-3">{saveError}</p>}
                                {editing && (
                                    <div className="flex justify-end mt-4">
                                        <button type="submit" disabled={saving} className="bg-purple-600 text-white py-2 px-4 rounded-lg font-semibold hover:bg-purple-700 disabled:opacity-60">
                                            {saving ? L.saving : L.save}
                                        </button>
                                    </div>
                                )}
                            </form>
                        </div>

                        <div>
                            <h3 className="text-lg font-bold mb-3">{L.stats}</h3>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                <StatCard title={L.spent} value={moneysByCurrency(data.stats.spentByCurrency, loc)} />
                                <StatCard title={L.earned} value={moneysByCurrency(data.stats.earnedByCurrency, loc)} />
                                <StatCard title={L.ordersAsBuyer} value={data.stats.ordersAsBuyer} />
                                <StatCard title={L.ordersAsSeller} value={data.stats.ordersAsSeller} />
                                <StatCard title={L.itemsListed} value={data.stats.itemsListed} />
                                <StatCard title={L.activeListings} value={data.stats.activeListings} />
                                <StatCard title={L.bidsPlaced} value={data.stats.bidsPlaced} />
                                <StatCard title={L.auctionsWon} value={data.stats.auctionsWon} />
                            </div>
                        </div>

                        <div>
                            <h3 className="text-lg font-bold mb-2">{L.purchaseHistory}</h3>
                            {data.buyerOrders.length === 0 ? <p className="text-sm text-gray-400">{L.noData}</p> : (
                                <table className="w-full text-sm text-left text-gray-500">
                                    <tbody>
                                        {data.buyerOrders.map(o => (
                                            <tr key={o.id} className="border-b">
                                                <td className="py-2"><ItemLink id={o.itemId} title={o.itemTitle} /></td>
                                                <td className="py-2 text-gray-400">{L.with} {o.counterpartyName}</td>
                                                <td className="py-2">{o.status}</td>
                                                <td className="py-2 text-right">{money(o.amount + (o.shippingCost || 0), o.currency, loc)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>

                        <div>
                            <h3 className="text-lg font-bold mb-2">{L.salesHistory}</h3>
                            {data.sellerOrders.length === 0 ? <p className="text-sm text-gray-400">{L.noData}</p> : (
                                <table className="w-full text-sm text-left text-gray-500">
                                    <tbody>
                                        {data.sellerOrders.map(o => (
                                            <tr key={o.id} className="border-b">
                                                <td className="py-2"><ItemLink id={o.itemId} title={o.itemTitle} /></td>
                                                <td className="py-2 text-gray-400">{L.with} {o.counterpartyName}</td>
                                                <td className="py-2">{o.status}</td>
                                                <td className="py-2 text-right">{money(o.amount + (o.shippingCost || 0), o.currency, loc)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>

                        <div>
                            <h3 className="text-lg font-bold mb-2">{L.listedItems}</h3>
                            {data.listedItems.length === 0 ? <p className="text-sm text-gray-400">{L.noData}</p> : (
                                <table className="w-full text-sm text-left text-gray-500">
                                    <tbody>
                                        {data.listedItems.map(i => (
                                            <tr key={i.id} className="border-b">
                                                <td className="py-2"><ItemLink id={i.id} title={i.title} /></td>
                                                <td className="py-2 text-gray-400">{i.saleType === 'auc' ? 'Auction' : 'Buy Now'}</td>
                                                <td className="py-2 text-right">{money(i.saleType === 'auc' ? (i.currentBid ?? i.price) : i.price, i.currency, loc)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>

                        <div>
                            <h3 className="text-lg font-bold mb-2">{L.bidHistory}</h3>
                            {data.bids.length === 0 ? <p className="text-sm text-gray-400">{L.noData}</p> : (
                                <table className="w-full text-sm text-left text-gray-500">
                                    <tbody>
                                        {data.bids.map(b => (
                                            <tr key={b.id} className="border-b">
                                                <td className="py-2"><ItemLink id={b.itemId} title={b.itemTitle} /></td>
                                                <td className="py-2 text-right">{money(b.amount, b.currency, loc)}</td>
                                                <td className="py-2 text-gray-400">{new Date(b.placedAt).toLocaleDateString()}</td>
                                                <td className="py-2 text-right">
                                                    <span className={`text-xs font-semibold uppercase ${b.isWinning ? 'text-green-600' : 'text-gray-400'}`}>
                                                        {b.isWinning ? L.winning : L.outbid}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>

                        <div>
                            <h3 className="text-lg font-bold mb-2">{L.watchlist}</h3>
                            {data.favorites.length === 0 ? <p className="text-sm text-gray-400">{L.noData}</p> : (
                                <table className="w-full text-sm text-left text-gray-500">
                                    <tbody>
                                        {data.favorites.map(f => (
                                            <tr key={f.itemId} className="border-b">
                                                <td className="py-2"><ItemLink id={f.itemId} title={f.itemTitle} /></td>
                                                <td className="py-2 text-right">
                                                    {money(f.saleType === 'auc' ? (f.currentBid ?? f.price) : f.price, f.currency, loc)}
                                                </td>
                                                <td className="py-2 text-gray-400 text-right">
                                                    {f.saleType === 'auc' && f.endAt && f.endAt < Date.now() ? L.ended : ''}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AdminUserDetailModal;
