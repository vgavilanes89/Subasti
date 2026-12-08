import React, { useEffect, useRef, useState } from 'react';
import { tCategory } from '../data/i18n';

// Photos from Unsplash (free licence, commercial use allowed, hotlinking is how
// Unsplash asks to be used). Each id is the part after images.unsplash.com/.
// To swap a picture, replace its id, or point `image` at a file in public/.
const POPULAR = [
    { key: 'Electrónicos', photo: 'photo-1511707171634-5f897ff02aa9' },
    { key: 'Hogar', photo: 'photo-1583847268964-b28dc8f51f92' },
    { key: 'Ropa de Mujer', photo: 'photo-1567401893414-76b7b1e5a7a5' },
    { key: 'Ropa de Hombre', photo: 'photo-1617137968427-85924c800a22' },
    { key: 'Calzado', photo: 'photo-1542291026-7eec264c27ff' },
    { key: 'Deportes', photo: 'photo-1579952363873-27f3bade9f55' },
    { key: 'Vehículos', photo: 'photo-1492144534655-ae79c964c9d7' },
    { key: 'Joyería', photo: 'photo-1617038220319-276d3cfab638' },
    { key: 'Relojes', photo: 'photo-1523170335258-f5ed11844a49' },
    { key: 'Salud y Belleza', photo: 'photo-1512496015851-a90fb38ba796' },
    { key: 'Juguetes y Bebés', photo: 'photo-1596461404969-9ae70f2830c1' },
    { key: 'Mascotas', photo: 'photo-1552053831-71594a27632d' },
];

const photoUrl = (id, size) =>
    `https://images.unsplash.com/${id}?w=${size}&h=${size}&fit=crop&crop=entropy&auto=format&q=70`;

const PopularCategories = ({ loc, categories, active, onPick }) => {
    const shown = POPULAR.filter(c => !categories || categories[c.key]);
    const rowRef = useRef(null);
    // Arrows show only when there is more of the row to that side.
    const [edges, setEdges] = useState({ left: false, right: false });

    useEffect(() => {
        const row = rowRef.current;
        if (!row) return undefined;
        const measure = () => setEdges({
            left: row.scrollLeft > 4,
            right: row.scrollLeft + row.clientWidth < row.scrollWidth - 4,
        });
        measure();
        row.addEventListener('scroll', measure, { passive: true });
        window.addEventListener('resize', measure);
        return () => {
            row.removeEventListener('scroll', measure);
            window.removeEventListener('resize', measure);
        };
    }, []);

    const scroll = (dir) => {
        const row = rowRef.current;
        if (row) row.scrollBy({ left: dir * row.clientWidth * 0.8, behavior: 'smooth' });
    };

    if (shown.length === 0) return null;
    const arrow = (dir, show, label) => show && (
        <button type="button" className={`popular-categories-arrow popular-categories-arrow--${dir < 0 ? 'left' : 'right'}`} onClick={() => scroll(dir)} aria-label={label}>
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={dir < 0 ? 'M12 5l-5 5 5 5' : 'M8 5l5 5-5 5'} />
            </svg>
        </button>
    );
    return (
        <nav className="popular-categories" aria-label={loc === 'en' ? 'Popular categories' : 'Categorías populares'}>
            <h2 className="popular-categories-title">{loc === 'en' ? 'Popular categories' : 'Categorías populares'}</h2>
            <div className="popular-categories-strip">
            {arrow(-1, edges.left, loc === 'en' ? 'Scroll left' : 'Desplazar a la izquierda')}
            <div className="popular-categories-row" ref={rowRef}>
                {shown.map(c => {
                    const name = tCategory(c.key, loc);
                    return (
                        <button
                            type="button"
                            key={c.key}
                            className={`popular-category${active === c.key ? ' is-active' : ''}`}
                            onClick={() => onPick(c.key)}
                            aria-pressed={active === c.key}
                        >
                            <span className="popular-category-img">
                                <img
                                    src={c.image || photoUrl(c.photo, 240)}
                                    srcSet={c.image ? undefined : `${photoUrl(c.photo, 240)} 1x, ${photoUrl(c.photo, 400)} 2x`}
                                    alt=""
                                    loading="lazy"
                                    decoding="async"
                                    width="120"
                                    height="120"
                                />
                            </span>
                            <span className="popular-category-name">{name}</span>
                        </button>
                    );
                })}
            </div>
            {arrow(1, edges.right, loc === 'en' ? 'Scroll right' : 'Desplazar a la derecha')}
            </div>
        </nav>
    );
};

export default PopularCategories;
