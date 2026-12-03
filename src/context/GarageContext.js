import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import * as garageApi from '../api/garage';
import { useAuth } from './AuthContext';

const GarageContext = createContext({ vehicles: [], loaded: false });

export const useGarage = () => useContext(GarageContext);

// The signed-in person's vehicles, kept here so a card anywhere on the site can
// say "fits your Hilux" without asking again.
export const GarageProvider = ({ children }) => {
    const { user } = useAuth();
    const [vehicles, setVehicles] = useState([]);
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
        if (!user) {
            setVehicles([]);
            setLoaded(true);
            return undefined;
        }
        let cancelled = false;
        setLoaded(false);
        garageApi.fetchGarage()
            .then((list) => { if (!cancelled) setVehicles(list); })
            .catch(() => { if (!cancelled) setVehicles([]); })
            .finally(() => { if (!cancelled) setLoaded(true); });
        return () => { cancelled = true; };
    }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

    const addVehicle = useCallback(async (vehicle, source) => {
        const saved = await garageApi.addVehicle(vehicle, source);
        setVehicles(prev => [...prev, saved]);
        return saved;
    }, []);

    const updateVehicle = useCallback(async (id, vehicle) => {
        const saved = await garageApi.updateVehicle(id, vehicle);
        setVehicles(prev => prev.map(v => (v.id === id ? saved : v)));
        return saved;
    }, []);

    const removeVehicle = useCallback(async (id) => {
        await garageApi.removeVehicle(id);
        setVehicles(prev => prev.filter(v => v.id !== id));
    }, []);

    const value = useMemo(() => ({ vehicles, loaded, addVehicle, updateVehicle, removeVehicle }), [vehicles, loaded, addVehicle, updateVehicle, removeVehicle]);
    return <GarageContext.Provider value={value}>{children}</GarageContext.Provider>;
};
