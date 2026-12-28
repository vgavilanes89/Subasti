import React, { useState, useMemo } from 'react';
import { getAttributeFields, fieldLabel } from '../data/categoryAttributes';
import { PAYMENT_METHODS, acceptedMethods, paymentMethodLabel } from '../data/paymentMethods';

const toDatetimeLocal = (ms) => {
    if (!ms) return '';
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const AdminItemEditModal = ({ item, loc, onClose, onSaved }) => {
    const isAuction = item.saleType === 'auc';
    const [form, setForm] = useState({
        title: item.title || '',
        description: item.description || '',
        category: item.category || '',
        subCategory: item.subCategory || '',
        currency: item.currency || 'CRC',
        price: item.price ?? '',
        condition: item.condition || 'new',
        conditionDetail: item.conditionDetail || '',
        quantity: item.quantity ?? 1,
        shippingShip: !!item.shippingShip,
        shippingLocal: !!item.shippingLocal,
        shippingCost: item.shippingCost ?? 0,
        buyNowPrice: item.buyNowPrice ?? '',
        reservePrice: item.reservePrice ?? '',
        endAt: toDatetimeLocal(item.endAt),
        attributes: item.attributes || {},
        paymentMethods: acceptedMethods(item),
    });
    const [saving, setSaving] = useState(false);
    const [removeVideo, setRemoveVideo] = useState(false);
    const [error, setError] = useState('');

    const attributeFields = useMemo(
        () => getAttributeFields(form.category, form.subCategory),
        [form.category, form.subCategory]
    );

    const setAttribute = (key, value) => {
        setForm(prev => ({ ...prev, attributes: { ...prev.attributes, [key]: value } }));
    };

    const L = loc === 'en' ? {
        title: 'Edit Item', save: 'Save Changes', saving: 'Saving…', cancel: 'Cancel',
        itemTitle: 'Title', description: 'Description', category: 'Category', subCategory: 'Subcategory',
        currency: 'Currency', price: isAuction ? 'Starting Price' : 'Price', condition: 'Condition',
        conditionNew: 'New', conditionUsed: 'Used', conditionDetail: 'Condition Detail',
        quantity: 'Quantity', shippingShip: 'Available for shipping', shippingCost: 'Shipping Cost',
        shippingLocal: 'Local pickup available', paymentMethods: 'Accepted payment methods', paymentRequired: 'Select at least one payment method.', buyNowPrice: 'Buy Now Price (optional)',
        reservePrice: 'Reserve Price (optional)', endAt: 'Auction End Date/Time',
        saveFailed: 'Save failed. Please try again.',
    } : {
        title: 'Editar Artículo', save: 'Guardar Cambios', saving: 'Guardando…', cancel: 'Cancelar',
        itemTitle: 'Título', description: 'Descripción', category: 'Categoría', subCategory: 'Subcategoría',
        currency: 'Moneda', price: isAuction ? 'Precio Inicial' : 'Precio', condition: 'Condición',
        conditionNew: 'Nuevo', conditionUsed: 'Usado', conditionDetail: 'Detalle de Condición',
        quantity: 'Cantidad', shippingShip: 'Disponible para envío', shippingCost: 'Costo de Envío',
        shippingLocal: 'Recogida local disponible', paymentMethods: 'Métodos de pago aceptados', paymentRequired: 'Selecciona al menos un método de pago.', buyNowPrice: 'Precio de Compra Inmediata (opcional)',
        reservePrice: 'Precio de Reserva (opcional)', endAt: 'Fecha/Hora de Fin de Subasta',
        saveFailed: 'Error al guardar. Intenta de nuevo.',
    };

    const set = (name) => (e) => {
        const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
        setForm(prev => {
            const next = { ...prev, [name]: value };
            // Attribute fields depend on category/sub-category (see
            // src/data/categoryAttributes.js) — without this, changing an
            // item's category leaves its old attributes in place, which
            // then get shown to buyers as if they belonged to the new
            // category (e.g. a guitar's "Fender" brand surviving a change
            // to Footwear and displaying as the shoe's brand).
            if (name === 'category' || name === 'subCategory') next.attributes = {};
            return next;
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (form.paymentMethods.length === 0) {
            setError(L.paymentRequired);
            return;
        }
        setSaving(true);
        setError('');
        try {
            const res = await fetch('/api/admin/update-item', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                // If this screen never received the reserve, don't send an empty one (that would delete it).
                body: JSON.stringify({ id: item.id, ...form, ...(item.reservePrice === undefined && form.reservePrice === '' ? { reservePrice: undefined } : {}), ...(removeVideo ? { video: null } : {}) }),
            });
            const body = await res.json();
            if (!res.ok) throw new Error(body.error || 'SAVE_FAILED');
            onSaved(body);
            onClose();
        } catch {
            setError(L.saveFailed);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={onClose}>
            <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
                <div className="flex justify-between items-center mb-4">
                    <h2 className="text-xl font-bold text-gray-800">{L.title}</h2>
                    <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
                </div>
                <form onSubmit={handleSubmit} className="space-y-4">
                    {item.video && (
                        <div>
                            <span className="text-xs font-semibold text-gray-500 block mb-1">Video</span>
                            {removeVideo ? (
                                <p className="text-sm text-gray-600">
                                    {loc === 'en' ? 'The video will be removed when you save.' : 'El video se quitará al guardar.'}{' '}
                                    <button type="button" onClick={() => setRemoveVideo(false)} className="font-semibold text-blue-600 hover:underline">{loc === 'en' ? 'Undo' : 'Deshacer'}</button>
                                </p>
                            ) : (
                                <>
                                    <video src={item.video} controls playsInline preload="metadata" className="w-full max-w-xs rounded-lg border bg-black" />
                                    <button type="button" onClick={() => setRemoveVideo(true)} className="mt-1 text-sm font-semibold text-red-600 hover:underline">{loc === 'en' ? 'Remove video' : 'Quitar video'}</button>
                                </>
                            )}
                        </div>
                    )}
                    <div>
                        <label className="text-xs font-semibold text-gray-500 block mb-1">{L.itemTitle}</label>
                        <input type="text" value={form.title} onChange={set('title')} className="w-full p-2 border rounded-lg text-sm" required />
                    </div>
                    <div>
                        <label className="text-xs font-semibold text-gray-500 block mb-1">{L.description}</label>
                        <textarea value={form.description} onChange={set('description')} className="w-full p-2 border rounded-lg text-sm" rows={3} />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="text-xs font-semibold text-gray-500 block mb-1">{L.category}</label>
                            <input type="text" value={form.category} onChange={set('category')} className="w-full p-2 border rounded-lg text-sm" required />
                        </div>
                        <div>
                            <label className="text-xs font-semibold text-gray-500 block mb-1">{L.subCategory}</label>
                            <input type="text" value={form.subCategory} onChange={set('subCategory')} className="w-full p-2 border rounded-lg text-sm" />
                        </div>
                    </div>

                    {attributeFields.length > 0 && (
                        <div className="grid grid-cols-2 gap-4">
                            {attributeFields.map((field) => (
                                <div key={field.key}>
                                    <label className="text-xs font-semibold text-gray-500 block mb-1">{fieldLabel(field, loc)}</label>
                                    {field.type === 'select' ? (
                                        <select
                                            value={form.attributes[field.key] || ''}
                                            onChange={(e) => setAttribute(field.key, e.target.value)}
                                            className="w-full p-2 border rounded-lg text-sm"
                                        >
                                            <option value="">{loc === 'en' ? 'Select…' : 'Selecciona…'}</option>
                                            {field.options.map((o) => (
                                                <option key={o.value} value={o.value}>{loc === 'en' ? o.en : o.es}</option>
                                            ))}
                                        </select>
                                    ) : (
                                        <input
                                            type="text"
                                            value={form.attributes[field.key] || ''}
                                            onChange={(e) => setAttribute(field.key, e.target.value)}
                                            className="w-full p-2 border rounded-lg text-sm"
                                        />
                                    )}
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="grid grid-cols-3 gap-4">
                        <div>
                            <label className="text-xs font-semibold text-gray-500 block mb-1">{L.currency}</label>
                            <select value={form.currency} onChange={set('currency')} className="w-full p-2 border rounded-lg text-sm">
                                <option value="CRC">CRC</option>
                                <option value="USD">USD</option>
                            </select>
                        </div>
                        <div>
                            <label className="text-xs font-semibold text-gray-500 block mb-1">{L.price}</label>
                            <input type="number" step="0.01" value={form.price} onChange={set('price')} className="w-full p-2 border rounded-lg text-sm" required />
                        </div>
                        <div>
                            <label className="text-xs font-semibold text-gray-500 block mb-1">{L.condition}</label>
                            <select value={form.condition} onChange={set('condition')} className="w-full p-2 border rounded-lg text-sm">
                                <option value="new">{L.conditionNew}</option>
                                <option value="used">{L.conditionUsed}</option>
                            </select>
                        </div>
                    </div>
                    {form.condition === 'used' && (
                        <div>
                            <label className="text-xs font-semibold text-gray-500 block mb-1">{L.conditionDetail}</label>
                            <input type="text" value={form.conditionDetail} onChange={set('conditionDetail')} className="w-full p-2 border rounded-lg text-sm" />
                        </div>
                    )}

                    {!isAuction && (
                        <div>
                            <label className="text-xs font-semibold text-gray-500 block mb-1">{L.quantity}</label>
                            <input type="number" min="0" value={form.quantity} onChange={set('quantity')} className="w-full p-2 border rounded-lg text-sm" />
                        </div>
                    )}

                    {isAuction && (
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="text-xs font-semibold text-gray-500 block mb-1">{L.reservePrice}</label>
                                <input type="number" step="0.01" value={form.reservePrice} onChange={set('reservePrice')} className="w-full p-2 border rounded-lg text-sm" />
                            </div>
                            <div>
                                <label className="text-xs font-semibold text-gray-500 block mb-1">{L.buyNowPrice}</label>
                                <input type="number" step="0.01" value={form.buyNowPrice} onChange={set('buyNowPrice')} className="w-full p-2 border rounded-lg text-sm" />
                            </div>
                            <div className="col-span-2">
                                <label className="text-xs font-semibold text-gray-500 block mb-1">{L.endAt}</label>
                                <input type="datetime-local" value={form.endAt} onChange={set('endAt')} className="w-full p-2 border rounded-lg text-sm" required />
                            </div>
                        </div>
                    )}

                    <div className="flex items-center gap-6">
                        <label className="flex items-center gap-2 text-sm text-gray-700">
                            <input type="checkbox" checked={form.shippingShip} onChange={set('shippingShip')} />
                            {L.shippingShip}
                        </label>
                        <label className="flex items-center gap-2 text-sm text-gray-700">
                            <input type="checkbox" checked={form.shippingLocal} onChange={set('shippingLocal')} />
                            {L.shippingLocal}
                        </label>
                    </div>
                    <div>
                        <label className="text-xs font-semibold text-gray-500 block mb-1">{L.paymentMethods}</label>
                        <div className="flex items-center gap-6">
                            {PAYMENT_METHODS.map((method) => (
                                <label key={method} className="flex items-center gap-2 text-sm text-gray-700">
                                    <input
                                        type="checkbox"
                                        checked={form.paymentMethods.includes(method)}
                                        onChange={() => setForm((f) => ({
                                            ...f,
                                            paymentMethods: f.paymentMethods.includes(method)
                                                ? f.paymentMethods.filter((m) => m !== method)
                                                : PAYMENT_METHODS.filter((m) => m === method || f.paymentMethods.includes(m)),
                                        }))}
                                    />
                                    {paymentMethodLabel(method, loc)}
                                </label>
                            ))}
                        </div>
                    </div>
                    {form.shippingShip && (
                        <div>
                            <label className="text-xs font-semibold text-gray-500 block mb-1">{L.shippingCost}</label>
                            <input type="number" step="0.01" value={form.shippingCost} onChange={set('shippingCost')} className="w-full p-2 border rounded-lg text-sm" />
                        </div>
                    )}

                    {error && <p className="text-sm text-red-500">{error}</p>}

                    <div className="flex justify-end gap-3 pt-2">
                        <button type="button" onClick={onClose} className="text-sm font-semibold text-gray-600 hover:underline">{L.cancel}</button>
                        <button type="submit" disabled={saving} className="bg-purple-600 text-white py-2 px-4 rounded-lg font-semibold hover:bg-purple-700 disabled:opacity-60">
                            {saving ? L.saving : L.save}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default AdminItemEditModal;
