import React, { useState, useEffect, useCallback } from 'react';
import { countryName } from '../data/countries';
import { useAuth } from '../context/AuthContext';
import { can } from '../data/staffRoles';

// Admin: sign-up requests from people without a Costa Rican cédula. They send a
// photo of their identity document to Subasti's WhatsApp, quoting their
// reference code. Check it against the request below, then approve (which
// creates the account) or reject.
const TEXT = {
    en: {
        title: 'Sign-up requests (no cédula)',
        intro: 'People who are not Costa Rican nationals send a photo of their passport or other ID to the WhatsApp number below, quoting their reference code. Compare the document with the details here. Approving creates their account and emails them.',
        numberHeading: 'Subasti\'s WhatsApp number',
        numberHelp: 'With the country code, digits only (for example 50688881111). Used for the WhatsApp chat button on every page, and people are sent to this number after they send a sign-up request.',
        numberMissing: 'Not set. The WhatsApp button stays hidden, and people sending a sign-up request are told you will contact them by email.',
        saveNumber: 'Save number',
        saving: 'Saving…',
        waiting: 'Waiting for review',
        decided: 'Already reviewed',
        none: 'No requests are waiting.',
        reference: 'Reference',
        name: 'Name to match',
        document: 'Document',
        types: { passport: 'Passport', national_id: 'National ID card', residence_permit: 'Residence permit', other: 'Other ID' },
        issuedBy: 'issued by',
        profileName: 'Profile name',
        email: 'Email',
        phone: 'Phone',
        lives: 'Lives in',
        sent: 'Sent',
        contact: 'Open WhatsApp chat with them',
        approve: 'Approve and create account',
        reject: 'Reject',
        working: 'Working…',
        approvePrompt: (n) => `Create the account for ${n}? Only do this once you have checked their document. They will be emailed.`,
        rejectPrompt: 'Why can you not verify them? (optional, they will see this in an email)',
        approved: 'Approved',
        rejected: 'Rejected',
        loadError: 'Could not load the requests.',
        actionError: 'That did not work. Please try again.',
        invalidNumber: 'Enter the number with country code, 8 to 15 digits.',
        conflicts: {
            EMAIL_TAKEN: 'An account with this email already exists.',
            PROFILE_NAME_TAKEN: 'That profile name has been taken since the request was sent.',
            DOCUMENT_REGISTERED: 'An account already exists for this document.',
        },
    },
    es: {
        title: 'Solicitudes de registro (sin cédula)',
        intro: 'Las personas que no son costarricenses envían una foto de su pasaporte u otro documento al número de WhatsApp de abajo, indicando su código de referencia. Compara el documento con los datos de aquí. Al aprobar se crea su cuenta y se les avisa por correo.',
        numberHeading: 'Número de WhatsApp de Subasti',
        numberHelp: 'Con el código de país, solo dígitos (por ejemplo 50688881111). Se usa para el botón de WhatsApp en todas las páginas y se envía a las personas a este número después de mandar su solicitud de registro.',
        numberMissing: 'Sin configurar. El botón de WhatsApp queda oculto y a quienes envían una solicitud de registro se les indica que los contactarás por correo.',
        saveNumber: 'Guardar número',
        saving: 'Guardando…',
        waiting: 'Esperando revisión',
        decided: 'Ya revisadas',
        none: 'No hay solicitudes pendientes.',
        reference: 'Referencia',
        name: 'Nombre a comparar',
        document: 'Documento',
        types: { passport: 'Pasaporte', national_id: 'Cédula o DNI', residence_permit: 'Permiso de residencia', other: 'Otro documento' },
        issuedBy: 'emitido por',
        profileName: 'Nombre de perfil',
        email: 'Correo',
        phone: 'Teléfono',
        lives: 'Vive en',
        sent: 'Enviada',
        contact: 'Abrir chat de WhatsApp con la persona',
        approve: 'Aprobar y crear cuenta',
        reject: 'Rechazar',
        working: 'Procesando…',
        approvePrompt: (n) => `¿Crear la cuenta de ${n}? Hazlo solo cuando hayas revisado su documento. Se le avisará por correo.`,
        rejectPrompt: '¿Por qué no puedes verificarla? (opcional, lo verá en un correo)',
        approved: 'Aprobada',
        rejected: 'Rechazada',
        loadError: 'No se pudieron cargar las solicitudes.',
        actionError: 'Eso no funcionó. Inténtalo de nuevo.',
        invalidNumber: 'Escribe el número con código de país, de 8 a 15 dígitos.',
        conflicts: {
            EMAIL_TAKEN: 'Ya existe una cuenta con este correo.',
            PROFILE_NAME_TAKEN: 'Ese nombre de perfil fue tomado después de enviar la solicitud.',
            DOCUMENT_REGISTERED: 'Ya existe una cuenta para este documento.',
        },
    },
};

const AdminSignupRequests = ({ loc }) => {
    const L = TEXT[loc === 'en' ? 'en' : 'es'];
    const { user } = useAuth();
    const canEditSettings = can(user, 'settings');
    const [whatsapp, setWhatsapp] = useState(null);
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [numberInput, setNumberInput] = useState('');
    const [saving, setSaving] = useState(false);
    const [busyId, setBusyId] = useState(null);

    const apply = (data) => {
        setWhatsapp(data.whatsappNumber || null);
        setNumberInput(data.whatsappNumber || '');
        setRequests(data.requests || []);
    };

    const load = useCallback(async () => {
        setError('');
        try {
            const res = await fetch('/api/admin/signup-requests');
            if (!res.ok) throw new Error('LOAD_FAILED');
            apply(await res.json());
        } catch {
            setError(L.loadError);
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => { load(); }, [load]);

    const post = async (body) => {
        const res = await fetch('/api/admin/signup-requests', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'REQUEST_FAILED');
        return data;
    };

    const saveNumber = async (e) => {
        e.preventDefault();
        setSaving(true);
        setError('');
        try {
            apply(await post({ action: 'setWhatsapp', number: numberInput }));
        } catch (err) {
            setError(err.message === 'INVALID_WHATSAPP_NUMBER' ? L.invalidNumber : L.actionError);
        } finally {
            setSaving(false);
        }
    };

    const decide = async (r, action) => {
        let note = '';
        if (action === 'approve') {
            if (!window.confirm(L.approvePrompt(r.realName))) return;
        } else {
            note = window.prompt(L.rejectPrompt, '');
            if (note === null) return;
        }
        setBusyId(r.id);
        setError('');
        try {
            apply(await post({ action, id: r.id, note }));
        } catch (err) {
            setError(L.conflicts[err.message] || L.actionError);
            load();
        } finally {
            setBusyId(null);
        }
    };

    const fmt = (ts) => (ts ? new Date(ts).toLocaleString(loc === 'en' ? 'en-US' : 'es-CR') : '—');
    const pending = requests.filter((r) => r.status === 'pending');
    const decided = requests.filter((r) => r.status !== 'pending');

    const card = (r) => (
        <div key={r.id} className="border rounded-lg p-4 text-sm space-y-1.5" data-testid="signup-request">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-lg font-bold font-mono text-purple-700">{r.reference}</p>
                <p className="text-xs text-gray-500">{L.sent}: {fmt(r.createdAt)}</p>
            </div>
            <p className="text-gray-800"><strong>{L.name}:</strong> {r.realName}</p>
            <p className="text-gray-700">
                <strong>{L.document}:</strong> {L.types[r.documentType] || r.documentType} · <span className="font-mono">{r.documentNumber}</span> · {L.issuedBy} {countryName(r.documentCountry, loc)}
            </p>
            <p className="text-gray-700"><strong>{L.profileName}:</strong> {r.profileName} · <strong>{L.email}:</strong> {r.email}</p>
            <p className="text-gray-700"><strong>{L.phone}:</strong> {r.countryCode} {r.phone} · <strong>{L.lives}:</strong> {r.city}, {r.residenceCountry}</p>
            {r.status === 'pending' ? (
                <div className="flex flex-wrap gap-3 items-center pt-1">
                    <button type="button" disabled={busyId === r.id} onClick={() => decide(r, 'approve')} className="seller-action-btn">{busyId === r.id ? L.working : L.approve}</button>
                    <button type="button" disabled={busyId === r.id} onClick={() => decide(r, 'reject')} className="buyer-order-link-btn">{L.reject}</button>
                    <a href={`https://wa.me/${String(r.countryCode).replace(/\D/g, '')}${r.phone}`} target="_blank" rel="noopener noreferrer" className="text-purple-600 hover:underline">{L.contact}</a>
                </div>
            ) : (
                <p className={r.status === 'approved' ? 'text-green-700 font-semibold' : 'text-red-700 font-semibold'}>
                    {r.status === 'approved' ? L.approved : L.rejected} · {fmt(r.decidedAt)}{r.decisionNote ? ` · ${r.decisionNote}` : ''}
                </p>
            )}
        </div>
    );

    return (
        <div className="bg-white p-6 rounded-lg shadow-md border space-y-5">
            <div>
                <h2 className="text-2xl font-bold mb-1">{L.title}</h2>
                <p className="text-sm text-gray-600">{L.intro}</p>
            </div>

            <form onSubmit={saveNumber} className="border rounded-lg p-4 space-y-2 text-sm">
                <label className="block font-semibold text-gray-700">{L.numberHeading}</label>
                <div className="flex flex-wrap gap-2 items-center">
                    <input type="tel" value={numberInput} onChange={(e) => setNumberInput(e.target.value)} placeholder="50688881111" maxLength={20} readOnly={!canEditSettings} className="seller-input font-mono" />
                    {canEditSettings && <button type="submit" disabled={saving} className="seller-action-btn">{saving ? L.saving : L.saveNumber}</button>}
                </div>
                <p className="text-xs text-gray-500">{L.numberHelp}</p>
                {!whatsapp && !loading && <p className="seller-notice seller-notice--warn">{L.numberMissing}</p>}
            </form>

            {error && <p className="text-sm text-red-600" role="alert">{error}</p>}

            {loading ? (
                <p className="text-sm text-gray-500">…</p>
            ) : (
                <>
                    <div className="space-y-3">
                        <h3 className="font-bold text-gray-800">{L.waiting} ({pending.length})</h3>
                        {pending.length === 0 ? <p className="text-sm text-gray-500">{L.none}</p> : pending.map(card)}
                    </div>
                    {decided.length > 0 && (
                        <div className="space-y-3">
                            <h3 className="font-bold text-gray-500">{L.decided}</h3>
                            {decided.map(card)}
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

export default AdminSignupRequests;
