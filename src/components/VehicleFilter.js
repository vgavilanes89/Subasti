import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useHomeFilters } from '../context/HomeFilterContext';
import { useGarage } from '../context/GarageContext';
import { useAuth } from '../context/AuthContext';
import { fetchFitmentOptions } from '../api/garage';
import { DRIVETRAINS, vehicleTitle, textKey, makeKey } from '../data/vehicles';

const select = 'w-full p-2 border border-gray-300 rounded-lg text-sm focus:ring-purple-500 focus:border-purple-500 disabled:bg-gray-100 disabled:text-gray-400';
const NO_OPTIONS = { makes: [], models: [], years: [], trims: [], engines: [], drivetrains: [] };

// "Find parts for your vehicle" above the parts: the person's garage as one-tap
// choices, or make, model, year and (to be exact) trim, engine and drivetrain.
// What each box offers comes from the parts for sale, so every choice finds something.
const VehicleFilter = ({ loc }) => {
    const { vehicle, setVehicle, setVehicleField, clearVehicle } = useHomeFilters();
    const { vehicles } = useGarage();
    const { user } = useAuth();
    const [options, setOptions] = useState(NO_OPTIONS);
    const en = loc === 'en';

    useEffect(() => {
        const controller = new AbortController();
        fetchFitmentOptions({ make: vehicle.make, model: vehicle.model, year: vehicle.year }, controller.signal)
            .then(setOptions)
            .catch(() => {});
        return () => controller.abort();
    }, [vehicle.make, vehicle.model, vehicle.year]);

    const L = en ? {
        title: 'Find parts for your vehicle',
        garage: 'Your garage',
        manage: 'Manage garage',
        signIn: 'Log in and add your vehicle to your Garage to find parts in one tap.',
        addOne: 'Add your vehicle to your Garage to find parts in one tap.',
        make: 'Make', model: 'Model', year: 'Year', trim: 'Trim', engine: 'Engine', drive: 'Drivetrain',
        pick: 'Select…', any: 'Any',
        clear: 'Clear',
        showing: 'Showing parts that fit',
        includes: 'Universal parts are included.',
        exact: 'Add the trim, engine and drivetrain to see only the exact fit.',
    } : {
        title: 'Encuentra repuestos para tu vehículo',
        garage: 'Tu garaje',
        manage: 'Administrar garaje',
        signIn: 'Inicia sesión y agrega tu vehículo a tu Garaje para encontrar repuestos con un toque.',
        addOne: 'Agrega tu vehículo a tu Garaje para encontrar repuestos con un toque.',
        make: 'Marca', model: 'Modelo', year: 'Año', trim: 'Versión (trim)', engine: 'Motor', drive: 'Tracción',
        pick: 'Selecciona…', any: 'Cualquiera',
        clear: 'Limpiar',
        showing: 'Mostrando repuestos que le quedan a',
        includes: 'Se incluyen los repuestos universales.',
        exact: 'Agrega la versión, el motor y la tracción para ver solo lo exacto.',
    };

    const fromGarage = (v) => ({
        make: v.make, model: v.model, year: String(v.year), trim: v.trim || '', engine: v.engine === null || v.engine === undefined ? '' : String(v.engine), drivetrain: v.drivetrain || '',
    });
    const isChosen = (v) => {
        const mine = fromGarage(v);
        return makeKey(vehicle.make) === makeKey(mine.make) && textKey(vehicle.model) === textKey(mine.model)
            && vehicle.year === mine.year && textKey(vehicle.trim) === textKey(mine.trim)
            && vehicle.engine === mine.engine && vehicle.drivetrain === mine.drivetrain;
    };

    // The current choice stays selectable even if no part offers it.
    const withCurrent = (list, current) => (current !== '' && !list.map(String).includes(String(current)) ? [current, ...list] : list);
    const field = (name, label, list, disabled, show = (v) => v) => (
        <label className="text-xs font-semibold text-gray-600">
            {label}
            <select className={`${select} mt-1`} value={vehicle[name]} disabled={disabled} onChange={(e) => setVehicleField(name, e.target.value)}>
                <option value="">{name === 'make' || name === 'model' || name === 'year' ? L.pick : L.any}</option>
                {withCurrent(list, vehicle[name]).map(v => <option key={v} value={v}>{show(v)}</option>)}
            </select>
        </label>
    );

    const chosen = vehicle.make ? [vehicle.year, vehicle.make, vehicle.model, vehicle.trim].filter(Boolean).join(' ') : '';
    const exactMissing = vehicle.make && vehicle.model && vehicle.year && (!vehicle.trim || !vehicle.engine || !vehicle.drivetrain);

    return (
        <section className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm space-y-3" aria-label={L.title} data-testid="vehicle-filter">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-gray-800">{L.title}</h2>
                {vehicle.make && <button type="button" className="text-sm font-semibold text-purple-600 hover:underline" onClick={clearVehicle}>{L.clear}</button>}
            </div>

            {user && vehicles.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-gray-600">{L.garage}:</span>
                    {vehicles.map(v => (
                        <button
                            key={v.id}
                            type="button"
                            onClick={() => setVehicle(fromGarage(v))}
                            className={`px-3 py-1 rounded-full text-sm font-semibold border ${isChosen(v) ? 'bg-purple-600 text-white border-purple-600' : 'bg-white text-gray-700 border-gray-300 hover:border-purple-400'}`}
                            aria-pressed={isChosen(v)}
                        >
                            {v.nickname ? `${v.nickname} · ` : ''}{vehicleTitle(v)}
                        </button>
                    ))}
                    <Link to="/profile?tab=garage" className="text-sm text-purple-600 hover:underline">{L.manage}</Link>
                </div>
            )}
            {user && vehicles.length === 0 && <p className="text-sm text-gray-600">{L.addOne} <Link to="/profile?tab=garage" className="font-semibold text-purple-600 hover:underline">{L.manage}</Link></p>}
            {!user && <p className="text-sm text-gray-600">{L.signIn} <Link to="/login" className="font-semibold text-purple-600 hover:underline">{en ? 'Log in' : 'Iniciar sesión'}</Link></p>}

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                {field('make', L.make, options.makes, false)}
                {field('model', L.model, options.models, !vehicle.make)}
                {field('year', L.year, options.years, !vehicle.model)}
                {field('trim', L.trim, options.trims, !vehicle.year)}
                {field('engine', L.engine, options.engines, !vehicle.year, (v) => `${v} L`)}
                <label className="text-xs font-semibold text-gray-600">
                    {L.drive}
                    <select className={`${select} mt-1`} value={vehicle.drivetrain} disabled={!vehicle.year} onChange={(e) => setVehicleField('drivetrain', e.target.value)}>
                        <option value="">{L.any}</option>
                        {DRIVETRAINS.filter(d => options.drivetrains.includes(d.value) || d.value === vehicle.drivetrain).map(d => <option key={d.value} value={d.value}>{en ? d.en : d.es}</option>)}
                    </select>
                </label>
            </div>

            {chosen && (
                <p className="text-sm text-gray-700" role="status">
                    <strong>{L.showing} {chosen}.</strong> {L.includes} {exactMissing ? L.exact : ''}
                </p>
            )}
        </section>
    );
};

export default VehicleFilter;
