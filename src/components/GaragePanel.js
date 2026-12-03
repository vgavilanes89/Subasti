import React, { useState } from 'react';
import { useGarage } from '../context/GarageContext';
import { lookupPlate } from '../api/garage';
import { MAKES, DRIVETRAINS, drivetrainLabel, vehicleTitle, MIN_VEHICLE_YEAR, maxVehicleYear, MAX_GARAGE_VEHICLES } from '../data/vehicles';
import { EMAIL_NOT_CONFIRMED, emailNeededText } from '../data/emailConfirm';

const EMPTY = { id: null, plate: '', make: '', model: '', year: '', trim: '', engine: '', drivetrain: '', nickname: '', source: 'manual' };
const input = 'w-full p-2 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500 text-sm';
const primary = 'bg-purple-600 text-white py-2 px-4 rounded-lg font-semibold hover:bg-purple-700 disabled:opacity-60';
const secondary = 'border border-gray-300 text-gray-700 py-2 px-4 rounded-lg font-semibold hover:bg-gray-50';

const toForm = (v) => ({
    id: v.id,
    plate: v.plate || '',
    make: v.make,
    model: v.model,
    year: String(v.year),
    trim: v.trim || '',
    engine: v.engine === null || v.engine === undefined ? '' : String(v.engine),
    drivetrain: v.drivetrain || '',
    nickname: v.nickname || '',
    source: v.source || 'manual',
});

// Profile > Garage: the vehicles a person owns. Add one with its Costa Rican plate
// (the details come from the vehicle registry) or by hand, and parts that fit it
// are pointed out across the site.
const GaragePanel = ({ loc }) => {
    const { vehicles, loaded, addVehicle, updateVehicle, removeVehicle } = useGarage();
    const [form, setForm] = useState(null); // null = not adding or editing
    const [lookingUp, setLookingUp] = useState(false);
    const [note, setNote] = useState(null); // { tone: 'ok' | 'error', text }
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const en = loc === 'en';

    const L = en ? {
        title: 'My Garage',
        intro: 'Add the vehicles you own. When you browse parts, the ones that fit your vehicle are marked, and you can search by vehicle in one tap.',
        empty: 'Your garage is empty.',
        add: 'Add a vehicle',
        full: `You can keep up to ${MAX_GARAGE_VEHICLES} vehicles.`,
        plate: 'License plate',
        plateHelp: 'e.g. ABC123',
        lookup: 'Look up my vehicle',
        looking: 'Looking up…',
        orManual: 'Or fill in the details yourself:',
        make: 'Make', model: 'Model', year: 'Year', trim: 'Trim (optional)', engine: 'Engine size in litres (optional)', drive: 'Drivetrain (optional)', nickname: 'Nickname (optional)',
        none: 'Not specified',
        save: 'Save vehicle', saving: 'Saving…', cancel: 'Cancel', edit: 'Edit', remove: 'Remove',
        confirmRemove: 'Remove this vehicle from your garage?',
        exact: 'Add the trim, engine size and drivetrain so we can tell exactly which parts fit.',
        found: (text, needsYear) => `Found: ${text}. Check the details below${needsYear ? ' and add the year, which the registry does not give' : ''}.`,
        errors: {
            invalid_plate: 'That does not look like a Costa Rican plate. Use letters and numbers only, for example ABC123.',
            not_found: 'We could not find that plate. Check it, or fill in the details yourself.',
            lookup_limit: 'You have looked up many plates. Please try again later, or fill in the details yourself.',
            lookup_unavailable: 'Looking up plates is not available right now. Fill in the details yourself.',
            lookup_failed: 'The lookup did not work. Try again, or fill in the details yourself.',
            INVALID_VEHICLE: 'Enter the make, model and year of the vehicle.',
            INVALID_PLATE: 'That plate is not valid. Use letters and numbers only.',
            ALREADY_IN_GARAGE: 'That plate is already in your garage.',
            GARAGE_FULL: `You can keep up to ${MAX_GARAGE_VEHICLES} vehicles.`,
            REQUEST_FAILED: 'Something went wrong. Please try again.',
        },
    } : {
        title: 'Mi Garaje',
        intro: 'Agrega los vehículos que tienes. Al buscar repuestos, se marcan los que le quedan a tu vehículo y puedes buscar por vehículo con un toque.',
        empty: 'Tu garaje está vacío.',
        add: 'Agregar un vehículo',
        full: `Puedes guardar hasta ${MAX_GARAGE_VEHICLES} vehículos.`,
        plate: 'Placa',
        plateHelp: 'Ej. ABC123',
        lookup: 'Buscar mi vehículo',
        looking: 'Buscando…',
        orManual: 'O llena los datos tú mismo:',
        make: 'Marca', model: 'Modelo', year: 'Año', trim: 'Versión (trim) (opcional)', engine: 'Tamaño del motor en litros (opcional)', drive: 'Tracción (opcional)', nickname: 'Apodo (opcional)',
        none: 'Sin especificar',
        save: 'Guardar vehículo', saving: 'Guardando…', cancel: 'Cancelar', edit: 'Editar', remove: 'Quitar',
        confirmRemove: '¿Quitar este vehículo de tu garaje?',
        exact: 'Agrega la versión, el tamaño del motor y la tracción para saber exactamente qué repuestos le quedan.',
        found: (text, needsYear) => `Encontrado: ${text}. Revisa los datos abajo${needsYear ? ' y agrega el año, que el registro no da' : ''}.`,
        errors: {
            invalid_plate: 'Eso no parece una placa costarricense. Usa solo letras y números, por ejemplo ABC123.',
            not_found: 'No encontramos esa placa. Revísala, o llena los datos tú mismo.',
            lookup_limit: 'Has buscado muchas placas. Intenta más tarde, o llena los datos tú mismo.',
            lookup_unavailable: 'La búsqueda de placas no está disponible ahora. Llena los datos tú mismo.',
            lookup_failed: 'La búsqueda no funcionó. Intenta de nuevo, o llena los datos tú mismo.',
            INVALID_VEHICLE: 'Escribe la marca, el modelo y el año del vehículo.',
            INVALID_PLATE: 'Esa placa no es válida. Usa solo letras y números.',
            ALREADY_IN_GARAGE: 'Esa placa ya está en tu garaje.',
            GARAGE_FULL: `Puedes guardar hasta ${MAX_GARAGE_VEHICLES} vehículos.`,
            REQUEST_FAILED: 'Algo salió mal. Intenta de nuevo.',
        },
    };

    const errorText = (code) => (code === EMAIL_NOT_CONFIRMED ? emailNeededText(loc) : (L.errors[code] || L.errors.REQUEST_FAILED));
    const set = (field, value) => setForm(prev => ({ ...prev, [field]: value }));
    const close = () => { setForm(null); setNote(null); setError(''); };

    const handleLookup = async () => {
        setLookingUp(true);
        setNote(null);
        setError('');
        try {
            const found = await lookupPlate(form.plate);
            setForm(prev => ({
                ...prev,
                plate: found.plate,
                make: found.make || prev.make,
                model: found.model || prev.model,
                trim: found.trim || '',
                year: found.year ? String(found.year) : prev.year,
                engine: found.engine ? String(found.engine) : '',
                drivetrain: found.drivetrain || '',
                source: 'plate',
            }));
            setNote({ tone: 'ok', text: L.found(found.description, !found.year) });
        } catch (err) {
            setNote({ tone: 'error', text: errorText(err.message) });
        } finally {
            setLookingUp(false);
        }
    };

    const handleSave = async (e) => {
        e.preventDefault();
        setSaving(true);
        setError('');
        const vehicle = {
            plate: form.plate.trim() || null,
            make: form.make,
            model: form.model,
            year: form.year === '' ? null : Number(form.year),
            trim: form.trim || null,
            engine: form.engine === '' ? null : Number(form.engine),
            drivetrain: form.drivetrain || null,
            nickname: form.nickname || null,
        };
        try {
            if (form.id) await updateVehicle(form.id, vehicle);
            else await addVehicle(vehicle, form.source);
            close();
        } catch (err) {
            setError(errorText(err.message));
        } finally {
            setSaving(false);
        }
    };

    const handleRemove = async (v) => {
        if (!window.confirm(L.confirmRemove)) return;
        try { await removeVehicle(v.id); } catch { alert(L.errors.REQUEST_FAILED); }
    };

    const incomplete = (v) => !v.trim || v.engine === null || !v.drivetrain;

    return (
        <div className="space-y-4" data-testid="garage">
            <div>
                <h2 className="text-xl font-bold text-gray-800">{L.title}</h2>
                <p className="text-sm text-gray-600 mt-1">{L.intro}</p>
            </div>

            {!loaded && <p className="text-gray-500">{en ? 'Loading…' : 'Cargando…'}</p>}
            {loaded && vehicles.length === 0 && !form && <p className="text-gray-500">{L.empty}</p>}

            <ul className="space-y-3">
                {vehicles.map(v => (
                    <li key={v.id} className="border border-gray-200 rounded-lg p-4 bg-white flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                            <p className="font-bold text-gray-900">{v.nickname ? `${v.nickname} · ` : ''}{vehicleTitle(v)}</p>
                            <p className="text-sm text-gray-600">
                                {[v.plate && `${en ? 'Plate' : 'Placa'} ${v.plate}`, v.engine ? `${v.engine} L` : '', v.drivetrain ? drivetrainLabel(v.drivetrain, loc) : ''].filter(Boolean).join(' · ') || '—'}
                            </p>
                            {incomplete(v) && <p className="text-sm text-amber-700 mt-1">{L.exact}</p>}
                        </div>
                        <div className="flex gap-3 text-sm">
                            <button type="button" className="font-semibold text-purple-600 hover:underline" onClick={() => { setForm(toForm(v)); setNote(null); setError(''); }}>{L.edit}</button>
                            <button type="button" className="font-semibold text-red-600 hover:underline" onClick={() => handleRemove(v)}>{L.remove}</button>
                        </div>
                    </li>
                ))}
            </ul>

            {!form && (
                vehicles.length >= MAX_GARAGE_VEHICLES
                    ? <p className="text-sm text-gray-500">{L.full}</p>
                    : <button type="button" className={primary} onClick={() => { setForm({ ...EMPTY }); setNote(null); setError(''); }}>{L.add}</button>
            )}

            {form && (
                <form onSubmit={handleSave} className="border border-purple-200 rounded-lg p-4 bg-purple-50 space-y-4">
                    {!form.id && (
                        <div className="space-y-2">
                            <label className="text-sm font-bold text-gray-700 block" htmlFor="garage-plate">{L.plate}</label>
                            <div className="flex flex-wrap gap-2">
                                <input
                                    id="garage-plate"
                                    className={`${input} sm:max-w-xs`}
                                    value={form.plate}
                                    maxLength={12}
                                    placeholder={L.plateHelp}
                                    autoComplete="off"
                                    onChange={(e) => set('plate', e.target.value.toUpperCase())}
                                />
                                <button type="button" className={primary} disabled={lookingUp || form.plate.trim().length < 4} onClick={handleLookup}>
                                    {lookingUp ? L.looking : L.lookup}
                                </button>
                            </div>
                            {note && <p className={`text-sm ${note.tone === 'ok' ? 'text-green-800' : 'text-red-700'}`} role="status">{note.text}</p>}
                            <p className="text-sm text-gray-600">{L.orManual}</p>
                        </div>
                    )}

                    <datalist id="garage-makes">{MAKES.map(make => <option key={make} value={make} />)}</datalist>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <label className="text-xs font-semibold text-gray-600">{L.make} *
                            <input list="garage-makes" className={`${input} mt-1`} value={form.make} maxLength={40} onChange={(e) => set('make', e.target.value)} required />
                        </label>
                        <label className="text-xs font-semibold text-gray-600">{L.model} *
                            <input className={`${input} mt-1`} value={form.model} maxLength={40} onChange={(e) => set('model', e.target.value)} required />
                        </label>
                        <label className="text-xs font-semibold text-gray-600">{L.year} *
                            <input type="number" className={`${input} mt-1`} value={form.year} min={MIN_VEHICLE_YEAR} max={maxVehicleYear()} onChange={(e) => set('year', e.target.value)} required />
                        </label>
                        <label className="text-xs font-semibold text-gray-600">{L.trim}
                            <input className={`${input} mt-1`} value={form.trim} maxLength={40} onChange={(e) => set('trim', e.target.value)} />
                        </label>
                        <label className="text-xs font-semibold text-gray-600">{L.engine}
                            <input type="number" step="0.1" min="0.1" max="20" className={`${input} mt-1`} value={form.engine} onChange={(e) => set('engine', e.target.value)} />
                        </label>
                        <label className="text-xs font-semibold text-gray-600">{L.drive}
                            <select className={`${input} mt-1`} value={form.drivetrain} onChange={(e) => set('drivetrain', e.target.value)}>
                                <option value="">{L.none}</option>
                                {DRIVETRAINS.map(d => <option key={d.value} value={d.value}>{en ? d.en : d.es}</option>)}
                            </select>
                        </label>
                        <label className="text-xs font-semibold text-gray-600 sm:col-span-2 lg:col-span-3">{L.nickname}
                            <input className={`${input} mt-1 sm:max-w-xs`} value={form.nickname} maxLength={40} onChange={(e) => set('nickname', e.target.value)} />
                        </label>
                    </div>

                    {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
                    <div className="flex gap-3">
                        <button type="submit" className={primary} disabled={saving}>{saving ? L.saving : L.save}</button>
                        <button type="button" className={secondary} onClick={close}>{L.cancel}</button>
                    </div>
                </form>
            )}
        </div>
    );
};

export default GaragePanel;
