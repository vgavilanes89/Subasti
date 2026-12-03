import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { fetchBusiness, lookupBusiness, saveBusiness, removeBusiness } from '../api/business';
import { cleanCedulaJuridica, formatCedulaJuridica, MAX_BUSINESS_NAME, MAX_BUSINESS_DESCRIPTION } from '../data/business';
import { EMAIL_NOT_CONFIRMED, emailNeededText } from '../data/emailConfirm';

const input = 'w-full p-2 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500 text-sm';
const primary = 'bg-purple-600 text-white py-2 px-4 rounded-lg font-semibold hover:bg-purple-700 disabled:opacity-60';
const secondary = 'border border-gray-300 text-gray-700 py-2 px-4 rounded-lg font-semibold hover:bg-gray-50';

// Profile > Business: sell as a registered company. The company is looked up by
// its cédula jurídica in the national registry; its name, description and contact
// details then appear on a business page that lists everything it sells.
const BusinessPanel = ({ loc }) => {
    const navigate = useNavigate();
    const { user, refreshUser } = useAuth();
    const en = loc === 'en';
    const [business, setBusiness] = useState(undefined); // undefined = loading, null = none
    const [step, setStep] = useState('start'); // start | details
    const [cedula, setCedula] = useState('');
    const [found, setFound] = useState(null); // { cedulaJuridica, legalName, token }
    const [form, setForm] = useState({ displayName: '', description: '', website: '', phone: '' });
    const [editing, setEditing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [saved, setSaved] = useState(false);

    const L = en ? {
        title: 'Business account',
        intro: 'Selling as a company? Add your business to get a business page: your name, description and contact details, and everything you sell in one place. Buyers who click your name from a listing land there.',
        cedula: 'Cédula jurídica',
        cedulaHelp: 'For example 3-101-122876. We check it against the national registry.',
        lookup: 'Look up my business',
        looking: 'Looking up…',
        registeredAs: 'Registered as',
        displayName: 'Business name shown on the site',
        displayHelp: 'This replaces your profile name on your listings, chats and reviews. The registered name is also shown on your page.',
        description: 'About your business (optional)',
        website: 'Website (optional)',
        phone: 'Phone shown on your page (optional)',
        create: 'Create business account',
        saveChanges: 'Save changes',
        saving: 'Saving…',
        cancel: 'Cancel',
        edit: 'Edit',
        view: 'View my business page',
        photoTip: 'Your profile photo is your logo. Change it in the Account tab.',
        stop: 'Stop being a business',
        confirmStop: 'Stop selling as a business? Your listings stay, but the business page and name go away. You can add it again later.',
        savedNote: 'Saved.',
        removed: 'Subasti removed the business label from your account. Your listings are not affected. Contact us if you think this is a mistake.',
        errors: {
            invalid_cedula_juridica: 'A cédula jurídica has 10 digits and starts with 3, for example 3-101-122876.',
            not_found: 'We could not find that number in the registry. Check it and try again.',
            lookup_limit: 'You have looked up many businesses. Please try again later.',
            lookup_unavailable: 'Looking up businesses is not available right now. Please try again later.',
            lookup_failed: 'The lookup did not work. Please try again.',
            BUSINESS_TAKEN: 'That business already has an account on Subasti. If it is yours and someone else registered it, contact us.',
            ALREADY_YOUR_BUSINESS: 'That is already your business.',
            BUSINESS_NAME_TAKEN: 'That name is already used by someone else. Choose another.',
            BUSINESS_NOT_VERIFIED: 'Look the business up again before saving.',
            BUSINESS_REMOVED: 'Subasti removed the business label from your account.',
            INVALID_BUSINESS_NAME: `Use a name of 3 to ${MAX_BUSINESS_NAME} characters, without links or email addresses.`,
            INVALID_BUSINESS_DESCRIPTION: `The description can be up to ${MAX_BUSINESS_DESCRIPTION} characters.`,
            INVALID_WEBSITE: 'That website address does not look right.',
            INVALID_BUSINESS_PHONE: 'That phone number does not look right.',
            REQUEST_FAILED: 'That did not work. Please try again.',
        },
    } : {
        title: 'Cuenta de empresa',
        intro: '¿Vendes como empresa? Agrega tu negocio para tener una página de empresa: tu nombre, descripción, datos de contacto y todo lo que vendes en un solo lugar. Los compradores que toquen tu nombre desde un artículo llegan ahí.',
        cedula: 'Cédula jurídica',
        cedulaHelp: 'Por ejemplo 3-101-122876. La verificamos en el registro nacional.',
        lookup: 'Buscar mi empresa',
        looking: 'Buscando…',
        registeredAs: 'Inscrita como',
        displayName: 'Nombre de la empresa que se muestra en el sitio',
        displayHelp: 'Reemplaza tu nombre de perfil en tus artículos, chats y reseñas. El nombre inscrito también aparece en tu página.',
        description: 'Sobre tu empresa (opcional)',
        website: 'Sitio web (opcional)',
        phone: 'Teléfono que se muestra en tu página (opcional)',
        create: 'Crear cuenta de empresa',
        saveChanges: 'Guardar cambios',
        saving: 'Guardando…',
        cancel: 'Cancelar',
        edit: 'Editar',
        view: 'Ver la página de mi empresa',
        photoTip: 'Tu foto de perfil es tu logo. Cámbiala en la pestaña Cuenta.',
        stop: 'Dejar de ser empresa',
        confirmStop: '¿Dejar de vender como empresa? Tus artículos se quedan, pero la página y el nombre de la empresa desaparecen. Puedes agregarla de nuevo después.',
        savedNote: 'Guardado.',
        removed: 'Subasti quitó la etiqueta de empresa de tu cuenta. Tus artículos no se ven afectados. Contáctanos si crees que fue un error.',
        errors: {
            invalid_cedula_juridica: 'Una cédula jurídica tiene 10 dígitos y empieza con 3, por ejemplo 3-101-122876.',
            not_found: 'No encontramos ese número en el registro. Revísalo e inténtalo de nuevo.',
            lookup_limit: 'Has buscado muchas empresas. Inténtalo más tarde.',
            lookup_unavailable: 'Buscar empresas no está disponible por ahora. Inténtalo más tarde.',
            lookup_failed: 'La búsqueda no funcionó. Inténtalo de nuevo.',
            BUSINESS_TAKEN: 'Esa empresa ya tiene una cuenta en Subasti. Si es tuya y otra persona la registró, contáctanos.',
            ALREADY_YOUR_BUSINESS: 'Esa ya es tu empresa.',
            BUSINESS_NAME_TAKEN: 'Otra persona ya usa ese nombre. Elige otro.',
            BUSINESS_NOT_VERIFIED: 'Busca la empresa de nuevo antes de guardar.',
            BUSINESS_REMOVED: 'Subasti quitó la etiqueta de empresa de tu cuenta.',
            INVALID_BUSINESS_NAME: `Usa un nombre de 3 a ${MAX_BUSINESS_NAME} caracteres, sin enlaces ni correos.`,
            INVALID_BUSINESS_DESCRIPTION: `La descripción puede tener hasta ${MAX_BUSINESS_DESCRIPTION} caracteres.`,
            INVALID_WEBSITE: 'Esa dirección web no parece correcta.',
            INVALID_BUSINESS_PHONE: 'Ese número de teléfono no parece correcto.',
            REQUEST_FAILED: 'Eso no funcionó. Inténtalo de nuevo.',
        },
    };
    const errorText = (code) => (code === EMAIL_NOT_CONFIRMED ? emailNeededText(loc) : (L.errors[code] || L.errors.REQUEST_FAILED));

    useEffect(() => {
        let cancelled = false;
        fetchBusiness().then((b) => { if (!cancelled) setBusiness(b); }).catch(() => { if (!cancelled) setBusiness(null); });
        return () => { cancelled = true; };
    }, []);

    const set = (name) => (e) => { setForm((prev) => ({ ...prev, [name]: e.target.value })); setSaved(false); };

    const handleLookup = async (e) => {
        e.preventDefault();
        setError('');
        if (!cleanCedulaJuridica(cedula)) { setError(L.errors.invalid_cedula_juridica); return; }
        setBusy(true);
        try {
            const result = await lookupBusiness(cedula);
            setFound(result);
            setForm((prev) => ({ ...prev, displayName: result.legalName.slice(0, MAX_BUSINESS_NAME) }));
            setStep('details');
        } catch (err) {
            setError(errorText(err.message));
        } finally {
            setBusy(false);
        }
    };

    const handleSave = async (e) => {
        e.preventDefault();
        setError('');
        setBusy(true);
        try {
            const result = await saveBusiness({
                ...form,
                ...(business ? {} : { cedulaJuridica: found.cedulaJuridica, token: found.token }),
            });
            setBusiness(result);
            setEditing(false);
            setStep('start');
            setFound(null);
            setSaved(true);
            refreshUser();
        } catch (err) {
            setError(errorText(err.message));
        } finally {
            setBusy(false);
        }
    };

    const handleStop = async () => {
        if (!window.confirm(L.confirmStop)) return;
        setError('');
        try {
            await removeBusiness();
            setBusiness(null);
            setCedula('');
            refreshUser();
        } catch (err) {
            setError(errorText(err.message));
        }
    };

    const startEdit = () => {
        setForm({ displayName: business.name, description: business.description || '', website: business.website || '', phone: business.phone || '' });
        setError('');
        setSaved(false);
        setEditing(true);
    };

    const fields = (
        <>
            <div>
                <label className="text-sm font-bold text-gray-700 block mb-1" htmlFor="biz-name">{L.displayName}</label>
                <input id="biz-name" className={input} value={form.displayName} onChange={set('displayName')} maxLength={MAX_BUSINESS_NAME} required />
                <p className="text-xs text-gray-500 mt-1">{L.displayHelp}</p>
            </div>
            <div>
                <label className="text-sm font-bold text-gray-700 block mb-1" htmlFor="biz-desc">{L.description}</label>
                <textarea id="biz-desc" className={`${input} min-h-[96px]`} value={form.description} onChange={set('description')} maxLength={MAX_BUSINESS_DESCRIPTION} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                    <label className="text-sm font-bold text-gray-700 block mb-1" htmlFor="biz-web">{L.website}</label>
                    <input id="biz-web" className={input} value={form.website} onChange={set('website')} inputMode="url" placeholder="www.mitienda.cr" maxLength={200} />
                </div>
                <div>
                    <label className="text-sm font-bold text-gray-700 block mb-1" htmlFor="biz-phone">{L.phone}</label>
                    <input id="biz-phone" className={input} value={form.phone} onChange={set('phone')} inputMode="tel" placeholder="+506 2222 3333" maxLength={30} />
                </div>
            </div>
        </>
    );

    if (business === undefined) {
        return <p className="text-gray-500">{en ? 'Loading…' : 'Cargando…'}</p>;
    }

    return (
        <div className="space-y-5 max-w-2xl">
            <div>
                <h3 className="text-xl font-bold text-gray-800">{L.title}</h3>
                <p className="text-gray-600 mt-1">{L.intro}</p>
            </div>

            {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">{error}</p>}

            {business?.status === 'removed' && (
                <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">{L.removed}</p>
            )}

            {business && business.status === 'active' && !editing && (
                <div className="border border-gray-200 rounded-lg p-4 space-y-2">
                    <p className="text-lg font-bold text-gray-800">{business.name}</p>
                    <p className="text-sm text-gray-600">{L.registeredAs}: {business.legalName} · {L.cedula} {business.cedulaJuridica}</p>
                    {business.description && <p className="text-gray-700 whitespace-pre-line break-words">{business.description}</p>}
                    {(business.website || business.phone) && (
                        <p className="text-sm text-gray-600 break-words">{[business.website, business.phone].filter(Boolean).join(' · ')}</p>
                    )}
                    <p className="text-xs text-gray-500">{L.photoTip}</p>
                    {saved && <p className="text-sm text-green-700 font-semibold">{L.savedNote}</p>}
                    <div className="flex flex-wrap gap-3 pt-2">
                        <button type="button" className={primary} onClick={() => navigate(`/seller/${user.id}`)}>{L.view}</button>
                        <button type="button" className={secondary} onClick={startEdit}>{L.edit}</button>
                        <button type="button" className="text-sm text-red-700 hover:underline px-2" onClick={handleStop}>{L.stop}</button>
                    </div>
                </div>
            )}

            {business && business.status === 'active' && editing && (
                <form onSubmit={handleSave} className="space-y-4">
                    <p className="text-sm text-gray-600">{L.registeredAs}: {business.legalName} · {L.cedula} {business.cedulaJuridica}</p>
                    {fields}
                    <div className="flex gap-3">
                        <button type="submit" className={primary} disabled={busy}>{busy ? L.saving : L.saveChanges}</button>
                        <button type="button" className={secondary} onClick={() => { setEditing(false); setError(''); }}>{L.cancel}</button>
                    </div>
                </form>
            )}

            {!business && step === 'start' && (
                <form onSubmit={handleLookup} className="space-y-3">
                    <div>
                        <label className="text-sm font-bold text-gray-700 block mb-1" htmlFor="biz-cedula">{L.cedula}</label>
                        <input id="biz-cedula" className={input} value={cedula} onChange={(e) => setCedula(e.target.value)} inputMode="numeric" placeholder="3-101-122876" maxLength={14} />
                        <p className="text-xs text-gray-500 mt-1">{L.cedulaHelp}</p>
                    </div>
                    <button type="submit" className={primary} disabled={busy || !cedula.trim()}>{busy ? L.looking : L.lookup}</button>
                </form>
            )}

            {!business && step === 'details' && found && (
                <form onSubmit={handleSave} className="space-y-4">
                    <p className="text-sm text-gray-700 bg-gray-50 border border-gray-200 rounded-lg p-3">
                        <b>{L.registeredAs}:</b> {found.legalName}<br />
                        <b>{L.cedula}:</b> {formatCedulaJuridica(found.cedulaJuridica)}
                    </p>
                    {fields}
                    <div className="flex gap-3">
                        <button type="submit" className={primary} disabled={busy}>{busy ? L.saving : L.create}</button>
                        <button type="button" className={secondary} onClick={() => { setStep('start'); setFound(null); setError(''); }}>{L.cancel}</button>
                    </div>
                </form>
            )}
        </div>
    );
};

export default BusinessPanel;
