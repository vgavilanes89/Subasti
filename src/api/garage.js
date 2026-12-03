import { queryString } from '../lib/queryString';

// The garage and the vehicle choices. Errors carry the server's code as their message.
const post = async (body) => {
    const res = await fetch('/api/garage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'REQUEST_FAILED');
    return data;
};

export const fetchGarage = async () => {
    const res = await fetch('/api/garage');
    if (!res.ok) throw new Error('Could not load your garage');
    return (await res.json()).vehicles;
};

// What the vehicle registry says about a Costa Rican plate (no owner details).
export const lookupPlate = (plate) => post({ action: 'lookup', plate });
export const addVehicle = (vehicle, source) => post({ action: 'add', vehicle, source });
export const updateVehicle = (id, vehicle) => post({ action: 'update', id, vehicle });
export const removeVehicle = (id) => post({ action: 'remove', id });

// The choices in the vehicle filter: { makes, models, years, trims, engines, drivetrains }.
export const fetchFitmentOptions = async ({ make = '', model = '', year = '' } = {}, signal) => {
    const res = await fetch(`/api/items/fitment-options?${queryString({ fmake: make, fmodel: model, fyear: year })}`, { signal });
    if (!res.ok) throw new Error('Could not load the vehicle choices');
    return res.json();
};
