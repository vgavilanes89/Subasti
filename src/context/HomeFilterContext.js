import React, { createContext, useContext, useState, useCallback } from 'react';

const HomeFilterContext = createContext();

export const useHomeFilters = () => useContext(HomeFilterContext);

const NO_VEHICLE = { make: '', model: '', year: '', trim: '', engine: '', drivetrain: '' };

export const HomeFilterProvider = ({ children }) => {
    const [q, setQ] = useState('');
    const [cat, setCatRaw] = useState('*');
    const [subCat, setSubCat] = useState('*');
    const [sort, setSort] = useState('newest');
    // Narrowing vehicle parts to one vehicle (see src/components/VehicleFilter.js).
    const [vehicle, setVehicle] = useState(NO_VEHICLE);

    // Switching top-level category (from either the dropdown, the link row,
    // or the sidebar tree) clears any subcategory filter — otherwise you can
    // end up with a subcategory selected under a category it doesn't belong
    // to, silently matching nothing.
    const setCat = useCallback((value) => {
        setCatRaw(value);
        setSubCat('*');
    }, []);

    // Each choice depends on the ones before it, so changing one clears what follows.
    const setVehicleField = useCallback((name, value) => {
        setVehicle(prev => {
            if (name === 'make') return { ...NO_VEHICLE, make: value };
            if (name === 'model') return { ...NO_VEHICLE, make: prev.make, model: value };
            if (name === 'year') return { ...NO_VEHICLE, make: prev.make, model: prev.model, year: value };
            return { ...prev, [name]: value };
        });
    }, []);
    const clearVehicle = useCallback(() => setVehicle(NO_VEHICLE), []);

    const resetFilters = useCallback(() => {
        setVehicle(NO_VEHICLE);
        setQ('');
        setCatRaw('*');
        setSubCat('*');
        setSort('newest');
    }, []);

    return (
        <HomeFilterContext.Provider value={{ q, setQ, cat, setCat, subCat, setSubCat, sort, setSort, resetFilters, vehicle, setVehicle, setVehicleField, clearVehicle }}>
            {children}
        </HomeFilterContext.Provider>
    );
};
