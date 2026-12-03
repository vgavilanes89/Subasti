import React from 'react';
import { MAKES, DRIVETRAINS, MIN_VEHICLE_YEAR, maxVehicleYear, MAX_FITMENTS } from '../data/vehicles';

// "Which vehicles does this part fit?" on the Sell page. A part either fits
// everything (universal) or lists the vehicles it is for, one line each. What a
// line leaves empty means "any": an empty trim fits every trim.
export const EMPTY_FITMENT = { make: '', model: '', yearFrom: '', yearTo: '', trim: '', engine: '', drivetrain: '' };

// Whether the form is complete enough to send: universal, or at least one line with a make.
export const fitmentFormValid = ({ fitsAll, fitments }) => fitsAll || fitments.some(f => f.make.trim());

const input = 'w-full p-2 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500 text-sm';

const FitmentEditor = ({ value, onChange, loc }) => {
    const en = loc === 'en';
    const L = en ? {
        title: 'Which vehicles does it fit?',
        help: 'Buyers search by vehicle, so list every vehicle this part is for. Leave a box empty if the part fits any: an empty trim fits every trim.',
        universal: 'Universal: it fits all vehicles (for example a 12V battery or wiper fluid)',
        vehicle: 'Vehicle',
        make: 'Make',
        model: 'Model',
        yearFrom: 'From year',
        yearTo: 'To year',
        trim: 'Trim',
        engine: 'Engine (litres)',
        drive: 'Drivetrain',
        any: 'Any',
        add: '+ Add another vehicle',
        remove: 'Remove',
        modelHint: 'Leave empty for every model',
    } : {
        title: '¿A qué vehículos les queda?',
        help: 'Los compradores buscan por vehículo, así que indica todos los vehículos para los que sirve este repuesto. Deja un campo vacío si le queda a cualquiera: un trim vacío sirve para todos los trims.',
        universal: 'Universal: le queda a todos los vehículos (por ejemplo una batería de 12V o líquido limpiaparabrisas)',
        vehicle: 'Vehículo',
        make: 'Marca',
        model: 'Modelo',
        yearFrom: 'Desde el año',
        yearTo: 'Hasta el año',
        trim: 'Versión (trim)',
        engine: 'Motor (litros)',
        drive: 'Tracción',
        any: 'Cualquiera',
        add: '+ Agregar otro vehículo',
        remove: 'Quitar',
        modelHint: 'Vacío para todos los modelos',
    };

    const setRow = (index, field, text) => onChange({
        ...value,
        fitments: value.fitments.map((row, i) => (i === index ? { ...row, [field]: text } : row)),
    });
    const addRow = () => onChange({ ...value, fitments: [...value.fitments, { ...EMPTY_FITMENT }] });
    const removeRow = (index) => onChange({ ...value, fitments: value.fitments.filter((_, i) => i !== index) });
    const toggleUniversal = (checked) => onChange({
        ...value,
        fitsAll: checked,
        fitments: !checked && value.fitments.length === 0 ? [{ ...EMPTY_FITMENT }] : value.fitments,
    });

    return (
        <div className="space-y-4" data-testid="fitment-editor">
            <p className="text-sm text-gray-600">{L.help}</p>
            <label className="flex items-start gap-2 cursor-pointer">
                <input type="checkbox" className="mt-1 h-4 w-4" checked={value.fitsAll} onChange={(e) => toggleUniversal(e.target.checked)} />
                <span className="text-sm font-semibold text-gray-800">{L.universal}</span>
            </label>

            {!value.fitsAll && (
                <>
                    <datalist id="vehicle-makes">{MAKES.map(make => <option key={make} value={make} />)}</datalist>
                    {value.fitments.map((row, index) => (
                        <div key={index} className="border border-gray-200 rounded-lg p-3 bg-gray-50 space-y-3">
                            <div className="flex justify-between items-center">
                                <span className="text-sm font-bold text-gray-700">{L.vehicle} {index + 1}</span>
                                {value.fitments.length > 1 && (
                                    <button type="button" className="text-sm text-red-600 hover:underline" onClick={() => removeRow(index)}>{L.remove}</button>
                                )}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                <label className="text-xs font-semibold text-gray-600">
                                    {L.make} *
                                    <input list="vehicle-makes" className={`${input} mt-1`} value={row.make} maxLength={40} onChange={(e) => setRow(index, 'make', e.target.value)} />
                                </label>
                                <label className="text-xs font-semibold text-gray-600">
                                    {L.model}
                                    <input className={`${input} mt-1`} value={row.model} maxLength={40} placeholder={L.modelHint} onChange={(e) => setRow(index, 'model', e.target.value)} />
                                </label>
                                <label className="text-xs font-semibold text-gray-600">
                                    {L.trim}
                                    <input className={`${input} mt-1`} value={row.trim} maxLength={40} placeholder={L.any} onChange={(e) => setRow(index, 'trim', e.target.value)} />
                                </label>
                                <label className="text-xs font-semibold text-gray-600">
                                    {L.yearFrom}
                                    <input type="number" className={`${input} mt-1`} value={row.yearFrom} min={MIN_VEHICLE_YEAR} max={maxVehicleYear()} placeholder={L.any} onChange={(e) => setRow(index, 'yearFrom', e.target.value)} />
                                </label>
                                <label className="text-xs font-semibold text-gray-600">
                                    {L.yearTo}
                                    <input type="number" className={`${input} mt-1`} value={row.yearTo} min={MIN_VEHICLE_YEAR} max={maxVehicleYear()} placeholder={L.any} onChange={(e) => setRow(index, 'yearTo', e.target.value)} />
                                </label>
                                <label className="text-xs font-semibold text-gray-600">
                                    {L.engine}
                                    <input type="number" step="0.1" min="0.1" max="20" className={`${input} mt-1`} value={row.engine} placeholder={L.any} onChange={(e) => setRow(index, 'engine', e.target.value)} />
                                </label>
                                <label className="text-xs font-semibold text-gray-600 sm:col-span-2 lg:col-span-1">
                                    {L.drive}
                                    <select className={`${input} mt-1`} value={row.drivetrain} onChange={(e) => setRow(index, 'drivetrain', e.target.value)}>
                                        <option value="">{L.any}</option>
                                        {DRIVETRAINS.map(d => <option key={d.value} value={d.value}>{en ? d.en : d.es}</option>)}
                                    </select>
                                </label>
                            </div>
                        </div>
                    ))}
                    {value.fitments.length < MAX_FITMENTS && (
                        <button type="button" className="text-sm font-semibold text-purple-600 hover:underline" onClick={addRow}>{L.add}</button>
                    )}
                </>
            )}
        </div>
    );
};

export default FitmentEditor;
