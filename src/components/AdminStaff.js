import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { ROLES, PERMISSIONS, roleByKey, staffRoleOf, permissionsOf } from '../data/staffRoles';
import StaffRolePicker from './StaffRolePicker';
import AdminCreateUserModal from './AdminCreateUserModal';
import StaffDetailsFields from './StaffDetailsFields';

// Admin panel → Staff: the people who work for Subasti, their roles and what
// they may do. Needs the 'staff' permission (the server checks it too).
const ERRORS = {
    en: {
        OWNER_ONLY: 'Only an owner can do that to an owner.',
        CANNOT_GRANT_MORE_THAN_YOU_HAVE: 'You cannot give a permission you do not have.',
        CANNOT_CHANGE_OWN_ACCESS: 'You cannot change your own access. Ask another admin.',
        LAST_OWNER: 'Subasti needs at least one owner.',
        USER_NOT_FOUND: 'No account with that email.',
        USER_SUSPENDED: 'That account is suspended.',
        NO_PERMISSIONS: 'Tick at least one permission.',
        NOT_STAFF: 'That account is not staff.',
        INVALID_START_DATE: 'That start date is not valid.',
    },
    es: {
        OWNER_ONLY: 'Solo un propietario puede hacer eso a un propietario.',
        CANNOT_GRANT_MORE_THAN_YOU_HAVE: 'No puedes dar un permiso que no tienes.',
        CANNOT_CHANGE_OWN_ACCESS: 'No puedes cambiar tu propio acceso. Pídeselo a otro administrador.',
        LAST_OWNER: 'Subasti necesita al menos un propietario.',
        USER_NOT_FOUND: 'No hay ninguna cuenta con ese correo.',
        USER_SUSPENDED: 'Esa cuenta está suspendida.',
        NO_PERMISSIONS: 'Marca al menos un permiso.',
        NOT_STAFF: 'Esa cuenta no es del personal.',
        INVALID_START_DATE: 'Esa fecha de inicio no es válida.',
    },
};

const AdminStaff = ({ loc }) => {
    const lang = loc === 'en' ? 'en' : 'es';
    const { user: me } = useAuth();
    const iAmOwner = staffRoleOf(me) === 'owner';
    const [data, setData] = useState({ staff: [], events: [] });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [draft, setDraft] = useState({ role: 'customer_service', permissions: [] });
    const [adding, setAdding] = useState(false);
    const [detailsId, setDetailsId] = useState(null);
    const [detailsDraft, setDetailsDraft] = useState({ jobTitle: '', department: '', startDate: '', notes: '' });
    const [existing, setExisting] = useState({ email: '', role: 'customer_service', permissions: roleByKey('customer_service').permissions });
    const [showGuide, setShowGuide] = useState(false);

    const L = lang === 'en' ? {
        title: 'Staff', intro: 'People who work for Subasti and what each one can do in the admin panel. Every action is checked on the server too.',
        newHire: 'Create a staff account', existingTitle: 'Give staff access to an existing account', email: 'Their account email', give: 'Give access',
        role: 'Role', permissions: 'Permissions', edit: 'Change access', save: 'Save', cancel: 'Cancel', remove: 'Remove staff access',
        confirmRemove: (name) => `Remove ${name}'s staff access? Their account stays, as a regular account.`, you: 'you',
        guide: 'What each role can do', history: 'Recent changes', loading: 'Loading…', failed: 'Something went wrong. Try again.',
        actions: { added: 'given access as', changed: 'changed to', removed: 'access removed' }, by: 'by', suspended: 'suspended',
        cell: 'Cell', cedula: 'Cédula', startedOn: 'Started', editDetails: 'Edit details', noDetails: 'No job details yet.', notes: 'Notes',
    } : {
        title: 'Personal', intro: 'Las personas que trabajan para Subasti y lo que cada una puede hacer en el panel. Cada acción también se verifica en el servidor.',
        newHire: 'Crear cuenta de personal', existingTitle: 'Dar acceso de personal a una cuenta existente', email: 'Correo de su cuenta', give: 'Dar acceso',
        role: 'Rol', permissions: 'Permisos', edit: 'Cambiar acceso', save: 'Guardar', cancel: 'Cancelar', remove: 'Quitar acceso de personal',
        confirmRemove: (name) => `¿Quitar el acceso de personal de ${name}? Su cuenta se mantiene, como cuenta normal.`, you: 'tú',
        guide: 'Qué puede hacer cada rol', history: 'Cambios recientes', loading: 'Cargando…', failed: 'Algo salió mal. Inténtalo de nuevo.',
        actions: { added: 'recibió acceso como', changed: 'cambió a', removed: 'acceso retirado' }, by: 'por', suspended: 'suspendida',
        cell: 'Celular', cedula: 'Cédula', startedOn: 'Inicio', editDetails: 'Editar datos', noDetails: 'Aún sin datos del puesto.', notes: 'Notas',
    };
    const errorText = (code) => ERRORS[lang][code] || L.failed;
    const roleLabel = (key) => (roleByKey(key) ? roleByKey(key).label[lang] : key);
    const permLabel = (key) => (PERMISSIONS.find((p) => p.key === key) || { label: { [lang]: key } }).label[lang];

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/admin/staff');
            if (!res.ok) throw new Error();
            setData(await res.json());
        } catch {
            setError(L.failed);
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => { load(); }, [load]);

    const post = async (body) => {
        setBusy(true);
        setError('');
        try {
            const res = await fetch('/api/admin/staff', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            const out = await res.json().catch(() => ({}));
            if (!res.ok) { setError(errorText(out.error)); return false; }
            setData(out);
            return true;
        } catch {
            setError(L.failed);
            return false;
        } finally {
            setBusy(false);
        }
    };

    const mayChange = (person) => person.id !== me.id && (iAmOwner || person.staffRole !== 'owner');
    const startDetails = (person) => {
        setDetailsId(person.id);
        setDetailsDraft({ jobTitle: person.jobTitle || '', department: person.department || '', startDate: person.startDate || '', notes: person.notes || '' });
    };
    const mayEditDetails = (person) => iAmOwner || person.staffRole !== 'owner';
    const startEdit = (person) => { setEditingId(person.id); setDraft({ role: person.staffRole, permissions: person.permissions || [] }); };

    return (
        <div className="space-y-6">
            {adding && (
                <AdminCreateUserModal loc={loc} staffMode onClose={() => setAdding(false)} onCreated={() => { setAdding(false); load(); }} />
            )}
            <div className="bg-white p-6 rounded-lg shadow-md border space-y-4">
                <div className="flex flex-wrap justify-between items-start gap-3">
                    <div>
                        <h2 className="text-2xl font-bold">{L.title}</h2>
                        <p className="text-sm text-gray-600">{L.intro}</p>
                    </div>
                    <button type="button" onClick={() => setAdding(true)} className="bg-purple-600 text-white py-2 px-4 rounded-lg font-semibold hover:bg-purple-700 text-sm">{L.newHire}</button>
                </div>

                <button type="button" onClick={() => setShowGuide((v) => !v)} className="text-sm font-semibold text-purple-700 hover:underline">
                    {L.guide} {showGuide ? '▴' : '▾'}
                </button>
                {showGuide && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {ROLES.map((r) => (
                            <div key={r.key} className="border rounded-lg p-3 text-sm">
                                <p className="font-semibold text-gray-800">{r.label[lang]}</p>
                                <p className="text-gray-600">{r.about[lang]}</p>
                                {r.permissions.length > 0 && r.key !== 'owner' && r.key !== 'operations_director' && (
                                    <ul className="list-disc list-inside text-xs text-gray-500 mt-1">
                                        {r.permissions.map((p) => <li key={p}>{permLabel(p)}</li>)}
                                    </ul>
                                )}
                            </div>
                        ))}
                    </div>
                )}

                {error && <p className="text-sm text-red-600" role="alert">{error}</p>}

                {loading ? <p className="text-sm text-gray-500">{L.loading}</p> : (
                    <div className="divide-y border rounded-lg">
                        {data.staff.map((person) => (
                            <div key={person.id} className="p-4 space-y-2">
                                <div className="flex flex-wrap justify-between items-start gap-2">
                                    <div>
                                        <p className="font-semibold text-gray-800">
                                            {person.realName || person.profileName}
                                            {person.id === me.id && <span className="text-gray-400 font-normal"> ({L.you})</span>}
                                            {person.isSuspended && <span className="ml-2 text-xs font-semibold text-red-600 uppercase">{L.suspended}</span>}
                                        </p>
                                        <p className="text-sm text-gray-500">{person.email} · @{person.profileName}</p>
                                        <p className="text-sm text-gray-500">
                                            {L.cell}: {person.countryCode} {person.phone} · {L.cedula}: {person.cedula}
                                        </p>
                                        {(person.jobTitle || person.department || person.startDate) ? (
                                            <p className="text-sm text-gray-700">
                                                {[person.jobTitle, person.department].filter(Boolean).join(' · ')}
                                                {person.startDate && <span className="text-gray-500">{person.jobTitle || person.department ? ' · ' : ''}{L.startedOn} {new Date(`${person.startDate}T00:00:00`).toLocaleDateString(lang === 'en' ? 'en-US' : 'es-CR', { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
                                            </p>
                                        ) : <p className="text-sm text-gray-400">{L.noDetails}</p>}
                                        {person.notes && <p className="text-sm text-gray-500 whitespace-pre-line break-words mt-1"><strong>{L.notes}:</strong> {person.notes}</p>}
                                    </div>
                                    <span className="text-xs font-semibold bg-purple-100 text-purple-800 rounded-full px-3 py-1">{roleLabel(person.staffRole)}</span>
                                </div>
                                {detailsId === person.id && (
                                    <div className="bg-gray-50 border rounded-lg p-3 space-y-3">
                                        <StaffDetailsFields loc={loc} value={detailsDraft} onChange={setDetailsDraft} />
                                        <div className="flex gap-3">
                                            <button type="button" disabled={busy} onClick={async () => { if (await post({ action: 'details', userId: person.id, ...detailsDraft })) setDetailsId(null); }} className="seller-action-btn">{L.save}</button>
                                            <button type="button" onClick={() => setDetailsId(null)} className="buyer-order-link-btn">{L.cancel}</button>
                                        </div>
                                    </div>
                                )}
                                {editingId === person.id ? (
                                    <div className="bg-gray-50 border rounded-lg p-3 space-y-3">
                                        <StaffRolePicker loc={loc} me={me} role={draft.role} permissions={draft.permissions} onChange={setDraft} />
                                        <div className="flex gap-3">
                                            <button type="button" disabled={busy} onClick={async () => { if (await post({ action: 'set', userId: person.id, ...draft })) setEditingId(null); }} className="seller-action-btn">{L.save}</button>
                                            <button type="button" onClick={() => setEditingId(null)} className="buyer-order-link-btn">{L.cancel}</button>
                                        </div>
                                    </div>
                                ) : (
                                    <>
                                        <p className="text-xs text-gray-500">
                                            {permissionsOf(person).map(permLabel).join(' · ')}
                                        </p>
                                        {mayEditDetails(person) && detailsId !== person.id && (
                                            <button type="button" onClick={() => startDetails(person)} className="text-sm font-medium text-purple-600 hover:underline">{L.editDetails}</button>
                                        )}
                                        {mayChange(person) && (
                                            <div className="flex flex-wrap gap-4 text-sm">
                                                <button type="button" onClick={() => startEdit(person)} className="font-medium text-purple-600 hover:underline">{L.edit}</button>
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={() => { if (window.confirm(L.confirmRemove(person.realName || person.profileName))) post({ action: 'remove', userId: person.id }); }}
                                                    className="font-medium text-red-600 hover:underline"
                                                >{L.remove}</button>
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <form
                className="bg-white p-6 rounded-lg shadow-md border space-y-3"
                onSubmit={async (e) => {
                    e.preventDefault();
                    if (await post({ action: 'set', email: existing.email, role: existing.role, permissions: existing.permissions })) {
                        setExisting((prev) => ({ ...prev, email: '' }));
                    }
                }}
            >
                <h3 className="text-lg font-bold">{L.existingTitle}</h3>
                <div>
                    <label className="text-xs font-semibold text-gray-500 block mb-1">{L.email}</label>
                    <input type="email" required value={existing.email} onChange={(e) => setExisting((prev) => ({ ...prev, email: e.target.value }))} className="w-full p-2 border rounded-lg text-sm" />
                </div>
                <StaffRolePicker loc={loc} me={me} role={existing.role} permissions={existing.permissions} onChange={(v) => setExisting((prev) => ({ ...prev, ...v }))} />
                <button type="submit" disabled={busy} className="seller-action-btn">{L.give}</button>
            </form>

            {data.events.length > 0 && (
                <div className="bg-white p-6 rounded-lg shadow-md border">
                    <h3 className="text-lg font-bold mb-3">{L.history}</h3>
                    <ul className="space-y-1 text-sm text-gray-600">
                        {data.events.map((e) => (
                            <li key={e.id}>
                                {new Date(e.createdAt).toLocaleString(lang === 'en' ? 'en-US' : 'es-CR')} · <strong>{e.userName || e.userId}</strong>{' '}
                                {L.actions[e.action] || e.action}{e.staffRole ? ` ${roleLabel(e.staffRole)}` : ''} · {L.by} {e.changedByName || e.changedBy}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
};

export default AdminStaff;
