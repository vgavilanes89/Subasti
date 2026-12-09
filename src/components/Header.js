import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useHomeFilters } from '../context/HomeFilterContext';
import NotificationBell from './NotificationBell';
import Avatar from './Avatar';
import logoImage from '../images/subasti-logo-header.webp';

const Header = ({ loc, setLoc }) => {
    const { user, logout } = useAuth();
    const { cartCount } = useCart();
    const { resetFilters } = useHomeFilters();
    const navigate = useNavigate();
    const location = useLocation();
    const [menuOpen, setMenuOpen] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    const handleLogout = () => {
        logout();
        setMenuOpen(false);
        navigate('/');
    };

    const handleLogoClick = (e) => {
        resetFilters();
        if (location.pathname !== '/') {
            e.preventDefault();
            navigate('/');
        }
    };

    return (
        <header className="bg-white shadow-sm sticky top-0 z-50 border-b border-[#e5e0d6]">
            <div className="container mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex items-center justify-between h-16">
                    {/* Logo */}
                    <Link to="/" onClick={handleLogoClick} className="header-logo-link">
                        <img src={logoImage} alt="Subasti" className="header-logo-img" width="190" height="192" />
                    </Link>

                    {/* Navigation Actions */}
                    <div className="flex items-center space-x-2">
                        {/* Language Toggle */}
                        <button className="px-3 py-2 text-sm font-medium text-gray-600 hover:text-purple-600 rounded-md" onClick={() => setLoc(loc === 'es' ? 'en' : 'es')}>
                            {loc === 'es' ? 'EN' : 'ES'}
                        </button>

                        {/* Admin Link */}
                        {user?.isAdmin && (
                            <Link to="/admin" className="header-wide-only px-3 py-2 text-sm font-medium text-red-600 hover:text-red-800 rounded-md">
                                {loc === 'en' ? 'Admin' : 'Administración'}
                            </Link>
                        )}

                        {/* Favorites */}
                        {user && !user.isAdmin && (
                            <Link to="/favorites" className="header-wide-only px-3 py-2 text-sm font-medium text-gray-600 hover:text-purple-600 rounded-md">
                                {loc === 'en' ? 'Favorites' : 'Favoritos'}
                            </Link>
                        )}

                        {/* Notifications */}
                        {user && <NotificationBell loc={loc} />}

                        {/* Cart */}
                        <Link to="/cart" className="px-3 py-2 text-sm font-medium text-gray-600 hover:text-purple-600 rounded-md">
                            {loc === 'en' ? 'Cart' : 'Carrito'}
                            {cartCount > 0 && <span className="ml-1 bg-purple-500 text-white text-xs font-bold rounded-full px-2 py-1">{cartCount}</span>}
                        </Link>

                        {/* Sell Button */}
                        <Link to={user ? "/sell" : "/login"} className="hidden md:block bg-indigo-500 text-white px-4 py-2 rounded-lg font-semibold hover:bg-indigo-600 transition-colors">
                            {loc === 'en' ? 'Sell' : 'Vender'}
                        </Link>

                        {/* User Menu (logged in) — desktop only; mobile gets Profile/Sign
                            out via the hamburger menu below. A variable-length username
                            plus the admin link/bell/cart already fills a mobile row, so
                            this doesn't get a mobile fallback inline like Sell/Login do. */}
                        {user && (
                            <div className="relative hidden md:block">
                                <button onClick={() => setMenuOpen(o => !o)} className="capitalize text-gray-600 hover:text-purple-600 inline-flex items-center gap-2">
                                    <Avatar name={user.profileName} src={user.avatarUrl} size={28} />
                                    <span>{loc === 'en' ? 'Hi' : 'Hola'}, {user.profileName.split(' ')[0]}</span>
                                </button>
                                {menuOpen && (
                                    <div className="absolute right-0 mt-2 w-48 bg-white rounded-lg shadow-xl py-1 z-50 border">
                                        <Link to="/profile" className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100" onClick={() => setMenuOpen(false)}>
                                            {loc === 'en' ? 'Profile' : 'Perfil'}
                                        </Link>
                                        <button className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100" onClick={handleLogout}>
                                            {loc === 'en' ? 'Sign out' : 'Cerrar sesión'}
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Login/Signup (logged out) — desktop only; mobile gets them via the hamburger menu below */}
                        {!user && (
                            <div className="hidden md:flex items-center space-x-2">
                                <Link to="/login" className="px-3 py-2 text-sm font-medium text-gray-600 hover:text-purple-600 rounded-md">
                                    {loc === 'en' ? 'Log in' : 'Iniciar sesión'}
                                </Link>
                                <Link to="/signup" className="bg-purple-600 text-white px-4 py-2 rounded-lg font-semibold hover:bg-purple-700 transition-colors">
                                    {loc === 'en' ? 'Sign up' : 'Crear cuenta'}
                                </Link>
                            </div>
                        )}

                        {/* Mobile menu toggle — covers Sell (always hidden on mobile above)
                            and Log in/Sign up (hidden on mobile when logged out above), so
                            neither is ever completely unreachable on a phone. */}
                        <button
                            type="button"
                            onClick={() => setMobileMenuOpen(o => !o)}
                            className="md:hidden p-2 text-gray-600 hover:text-purple-600"
                            aria-label={loc === 'en' ? 'Menu' : 'Menú'}
                            aria-expanded={mobileMenuOpen}
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                {mobileMenuOpen ? <path d="M18 6 6 18M6 6l12 12" /> : <><line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="18" x2="20" y2="18" /></>}
                            </svg>
                        </button>
                    </div>
                </div>
            </div>

            {mobileMenuOpen && (
                <div className="md:hidden border-t border-[#e5e0d6] bg-white px-4 py-3 space-y-1">
                    <Link
                        to={user ? "/sell" : "/login"}
                        onClick={() => setMobileMenuOpen(false)}
                        className="block bg-indigo-500 text-white text-center px-4 py-2 rounded-lg font-semibold hover:bg-indigo-600 transition-colors"
                    >
                        {loc === 'en' ? 'Sell' : 'Vender'}
                    </Link>
                    {!user && (
                        <>
                            <Link
                                to="/login"
                                onClick={() => setMobileMenuOpen(false)}
                                className="block px-3 py-2 text-sm font-medium text-gray-600 hover:text-purple-600 rounded-md"
                            >
                                {loc === 'en' ? 'Log in' : 'Iniciar sesión'}
                            </Link>
                            <Link
                                to="/signup"
                                onClick={() => setMobileMenuOpen(false)}
                                className="block bg-purple-600 text-white text-center px-4 py-2 rounded-lg font-semibold hover:bg-purple-700 transition-colors"
                            >
                                {loc === 'en' ? 'Sign up' : 'Crear cuenta'}
                            </Link>
                        </>
                    )}
                    {user && (
                        <>
                            <div className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700">
                                <Avatar name={user.profileName} src={user.avatarUrl} size={28} />
                                <span>{user.profileName}</span>
                            </div>
                            {user.isAdmin ? (
                                <Link
                                    to="/admin"
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="header-narrow-only px-3 py-2 text-sm font-medium text-red-600 hover:text-red-800 rounded-md"
                                >
                                    {loc === 'en' ? 'Admin' : 'Administración'}
                                </Link>
                            ) : (
                                <Link
                                    to="/favorites"
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="header-narrow-only px-3 py-2 text-sm font-medium text-gray-600 hover:text-purple-600 rounded-md"
                                >
                                    {loc === 'en' ? 'Favorites' : 'Favoritos'}
                                </Link>
                            )}
                            <Link
                                to="/profile"
                                onClick={() => setMobileMenuOpen(false)}
                                className="block px-3 py-2 text-sm font-medium text-gray-600 hover:text-purple-600 rounded-md"
                            >
                                {loc === 'en' ? 'Profile' : 'Perfil'}
                            </Link>
                            <button
                                type="button"
                                onClick={() => { setMobileMenuOpen(false); handleLogout(); }}
                                className="block w-full text-left px-3 py-2 text-sm font-medium text-gray-600 hover:text-purple-600 rounded-md"
                            >
                                {loc === 'en' ? 'Sign out' : 'Cerrar sesión'}
                            </button>
                        </>
                    )}
                </div>
            )}
        </header>
    );
};

export default Header;