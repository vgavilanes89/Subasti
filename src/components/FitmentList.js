import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useGarage } from '../context/GarageContext';
import { drivetrainLabel, vehicleTitle } from '../data/vehicles';
import { useFit } from './FitBadge';

// "Toyota Hilux · 2010–2015 · SRV · 2.5 L · Four-wheel drive (4x4)"
export const fitmentText = (f, loc) => {
    const en = loc === 'en';
    let years = '';
    if (f.yearFrom && f.yearTo) years = f.yearFrom === f.yearTo ? String(f.yearFrom) : `${f.yearFrom}–${f.yearTo}`;
    else if (f.yearFrom) years = en ? `${f.yearFrom} and newer` : `${f.yearFrom} en adelante`;
    else if (f.yearTo) years = en ? `${f.yearTo} and older` : `${f.yearTo} y anteriores`;
    return [
        [f.make, f.model || (en ? '(all models)' : '(todos los modelos)')].join(' '),
        years,
        f.trim,
        f.engine ? `${f.engine} L` : '',
        f.drivetrain ? drivetrainLabel(f.drivetrain, loc) : '',
    ].filter(Boolean).join(' · ');
};

// The list of vehicles a part is for, on its page.
export const FitmentList = ({ item, loc }) => {
    const L = loc === 'en'
        ? { title: 'Compatible vehicles', universal: 'Universal: this part fits all vehicles.', none: 'The seller has not listed which vehicles this fits.' }
        : { title: 'Vehículos compatibles', universal: 'Universal: este repuesto le queda a todos los vehículos.', none: 'El vendedor no indicó a qué vehículos les queda.' };
    return (
        <div className="border-t mt-4 pt-4">
            <h4 className="font-bold text-lg mb-2">{L.title}</h4>
            {item.fitsAll ? <p className="text-gray-600">{L.universal}</p> : (
                <ul className="list-disc list-inside text-gray-600 space-y-1">
                    {(item.fitments || []).length === 0 && <li>{L.none}</li>}
                    {(item.fitments || []).map((f, i) => <li key={i}>{fitmentText(f, loc)}</li>)}
                </ul>
            )}
        </div>
    );
};

// The answer to "will this fit my vehicle?", up in the buying box.
export const FitNotice = ({ item, loc }) => {
    const { user } = useAuth();
    const { vehicles, loaded } = useGarage();
    const found = useFit(item);
    const en = loc === 'en';
    if (!item.fitsAll && !(item.fitments || []).length) return null;

    const box = (tone, children) => (
        <div className={`mt-4 rounded-lg border p-3 text-sm ${tone}`} role="status">{children}</div>
    );
    const garageLink = <Link to="/profile?tab=garage" className="font-semibold underline">{en ? 'your Garage' : 'tu Garaje'}</Link>;

    if (!user) {
        return box('bg-gray-50 border-gray-200 text-gray-700', en
            ? <>Will it fit your vehicle? <Link to="/login" className="font-semibold underline">Log in</Link> and add it to your Garage.</>
            : <>¿Le queda a tu vehículo? <Link to="/login" className="font-semibold underline">Inicia sesión</Link> y agrégalo a tu Garaje.</>);
    }
    if (!loaded) return null;
    if (vehicles.length === 0) {
        return box('bg-gray-50 border-gray-200 text-gray-700', en
            ? <>Will it fit your vehicle? Add it to {garageLink} with your plate and we will tell you.</>
            : <>¿Le queda a tu vehículo? Agrégalo a {garageLink} con tu placa y te lo decimos.</>);
    }
    if (found?.fit === 'fits') {
        return box('bg-green-50 border-green-300 text-green-900', <strong>{en ? `✓ Fits your ${vehicleTitle(found.vehicle)}` : `✓ Es compatible con tu ${vehicleTitle(found.vehicle)}`}</strong>);
    }
    if (found?.fit === 'maybe') {
        return box('bg-amber-50 border-amber-300 text-amber-900', en
            ? <><strong>May fit your {vehicleTitle(found.vehicle)}.</strong> The part depends on the trim, engine or drivetrain and your Garage doesn’t have it yet. Add it in {garageLink} to be sure.</>
            : <><strong>Podría ser compatible con tu {vehicleTitle(found.vehicle)}.</strong> El repuesto depende de la versión, el motor o la tracción y tu Garaje aún no lo tiene. Agrégalo en {garageLink} para estar seguro.</>);
    }
    if (found?.fit === 'universal') {
        return box('bg-green-50 border-green-300 text-green-900', <strong>{en ? '✓ Universal: fits any vehicle, including yours' : '✓ Universal: le queda a cualquier vehículo, incluido el tuyo'}</strong>);
    }
    return box('bg-red-50 border-red-200 text-red-900', en
        ? <><strong>The seller doesn’t list your {vehicles.map(vehicleTitle).join(' or ')}.</strong> Check the compatible vehicles below, or ask the seller.</>
        : <><strong>El vendedor no indica tu {vehicles.map(vehicleTitle).join(' ni tu ')}.</strong> Revisa los vehículos compatibles abajo, o pregúntale al vendedor.</>);
};
