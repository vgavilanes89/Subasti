import React from 'react';
import { useGarage } from '../context/GarageContext';
import { bestFit, vehicleTitle } from '../data/vehicles';

// Which of the signed-in person's vehicles a part fits: { fit, vehicle } or null.
// 'fits' is confirmed; 'maybe' means the part restricts something (trim, engine,
// drivetrain) their vehicle record doesn't have; 'universal' fits anything.
export function useFit(item) {
    const { vehicles } = useGarage();
    return item?.fitments || item?.fitsAll ? bestFit(item, vehicles) : null;
}

// The class that makes a card with a fitting part stand out.
export const fitCardClass = (found) => (found?.fit === 'fits' ? 'card-fits' : found?.fit === 'maybe' ? 'card-maybe' : '');

// A small label on a card: "Fits your 2014 Toyota Hilux".
const FitBadge = ({ item, loc, className = '' }) => {
    const found = useFit(item);
    if (!found || found.fit === 'universal') return null;
    // Short on the card (year and model); the whole name is in the tooltip.
    const name = [found.vehicle.year, found.vehicle.model].filter(Boolean).join(' ');
    const fits = found.fit === 'fits';
    const text = loc === 'en'
        ? (fits ? `✓ Fits your ${name}` : `May fit your ${name}`)
        : (fits ? `✓ Compatible con tu ${name}` : `Podría ser compatible con tu ${name}`);
    const full = loc === 'en'
        ? (fits ? `Fits your ${vehicleTitle(found.vehicle)}` : `May fit your ${vehicleTitle(found.vehicle)}: add its trim, engine and drivetrain in your Garage to be sure`)
        : (fits ? `Compatible con tu ${vehicleTitle(found.vehicle)}` : `Podría ser compatible con tu ${vehicleTitle(found.vehicle)}: agrega su versión, motor y tracción en tu Garaje para estar seguro`);
    return <span className={`fit-badge ${fits ? 'fit-badge--fits' : 'fit-badge--maybe'} ${className}`} title={full}>{text}</span>;
};

export default FitBadge;
