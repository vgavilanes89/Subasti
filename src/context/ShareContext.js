import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import ShareDialog from '../components/ShareDialog';

// The share window lives here, above the pages, so a list that redraws its
// cards can't close it.
const ShareContext = createContext(() => {});

export const useShare = () => useContext(ShareContext);

export const ShareProvider = ({ loc, children }) => {
    const [item, setItem] = useState(null);
    const { pathname } = useLocation();
    const openShare = useCallback((next) => setItem({ id: next.id, title: next.title }), []);
    const close = useCallback(() => setItem(null), []);

    // The browser's Back button leaves the item the window was about.
    useEffect(() => { setItem(null); }, [pathname]);

    return (
        <ShareContext.Provider value={openShare}>
            {children}
            {item && <ShareDialog key={item.id} item={item} loc={loc} onClose={close} />}
        </ShareContext.Provider>
    );
};
