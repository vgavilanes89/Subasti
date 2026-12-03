import React, { useState, useMemo } from 'react';
import { Routes, Route, Link, useLocation } from 'react-router-dom';

// 1. Import Context Providers
import { AuthProvider } from './context/AuthContext';
import { ItemsProvider } from './context/ItemsContext';
import { CartProvider } from './context/CartContext';
import { HomeFilterProvider } from './context/HomeFilterContext';
import { MessagesProvider } from './context/MessagesContext';
import { NotificationsProvider } from './context/NotificationsContext';
import { GarageProvider } from './context/GarageContext';
import { ShareProvider } from './context/ShareContext';

// 2. Import Layout Components
import Header from './components/Header';
import WelcomeBanner from './components/WelcomeBanner';

// 3. Import Pages
import HomePage from './pages/HomePage';
import ItemViewPage from './pages/ItemViewPage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignUpPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import ProfilePage from './pages/ProfilePage';
import SellPage from './pages/SellPage';
import CartPage from './pages/CartPage';
import CheckoutPage from './pages/CheckoutPage';
import SellerProfilePage from './pages/SellerProfilePage';
import FavoritesPage from './pages/FavoritesPage';
import AdminPage from './pages/AdminPage';
import ContactPage from './pages/ContactPage';
import AboutPage from './pages/AboutPage';
import CareersPage from './pages/CareersPage';
import HelpPage from './pages/HelpPage';
import FaqPage from './pages/FaqPage';
import TermsPage from './pages/TermsPage';
import PrivacyPage from './pages/PrivacyPage';
import EmailConfirmBanner from './components/EmailConfirmBanner';
import VerifyEmailPage from './pages/VerifyEmailPage';
import PageMeta from './components/PageMeta';
import NotFoundPage from './pages/NotFoundPage';

const footerLinkClass = 'hover:text-white transition-colors';

function App() {
  const location = useLocation();
  const isHomePage = location.pathname === '/';

  // Local state for language toggling (passed to Header and used in Footer).
  // Defaults to the browser's language on first load; anything other than
  // English falls back to Spanish, since that's this site's primary market.
  const [loc, setLoc] = useState(() => {
    const browserLang = navigator.language || navigator.languages?.[0] || '';
    return browserLang.toLowerCase().startsWith('en') ? 'en' : 'es';
  });

  // Static Categories definition
  const CATEGORIES = useMemo(() => ({
    'Electrónicos': ['Celulares', 'Computadoras', 'Tablets', 'Cámaras', 'Televisores', 'Audio y Video', 'Videojuegos', 'Accesorios Tech', 'Otro'],
    'Hogar': ['Muebles', 'Electrodomésticos', 'Cocina', 'Decoración', 'Jardinería', 'Herramientas', 'Limpieza', 'Otro'],
    'Deportes': ['Fútbol', 'Fútbol Americano', 'Baloncesto', 'Béisbol', 'Tenis', 'Pádel', 'Rugby', 'Voleibol', 'Golf', 'Natación', 'Surf', 'Ciclismo', 'Atletismo y Running', 'Boxeo y Artes Marciales', 'Fitness', 'Pesca', 'Camping', 'Otro'],
    'Ropa de Mujer': ['Blusas y Camisas', 'Camisetas y Tops', 'Pantalones y Jeans', 'Shorts y Faldas', 'Vestidos y Enterizos', 'Abrigos y Chaquetas', 'Ropa Deportiva', 'Trajes de Baño', 'Ropa Interior y Pijamas', 'Otro'],
    'Ropa de Hombre': ['Camisas', 'Camisetas y Polos', 'Pantalones y Jeans', 'Shorts', 'Abrigos y Chaquetas', 'Trajes y Formal', 'Ropa Deportiva', 'Trajes de Baño', 'Ropa Interior y Pijamas', 'Otro'],
    'Ropa Infantil': ['Ropa de Niña', 'Ropa de Niño', 'Ropa de Bebé', 'Uniformes Escolares', 'Disfraces', 'Otro'],
    'Calzado': ['Tenis y Deportivos', 'Zapatos Formales', 'Sandalias y Chancletas', 'Botas', 'Tacones', 'Calzado Infantil', 'Otro'],
    'Accesorios de Moda': ['Gorras y Sombreros', 'Cinturones', 'Lentes de Sol', 'Bufandas y Guantes', 'Corbatas y Pañuelos', 'Otro'],
    'Bolsos y Equipaje': ['Bolsos de Mano', 'Mochilas', 'Carteras y Billeteras', 'Maletas y Equipaje', 'Otro'],
    'Joyería': ['Anillos', 'Collares y Cadenas', 'Aretes', 'Pulseras', 'Otro'],
    'Relojes': ['Relojes de Hombre', 'Relojes de Mujer', 'Relojes Inteligentes', 'Otro'],
    'Salud y Belleza': ['Cuidado Personal', 'Maquillaje', 'Perfumes', 'Suplementos', 'Otro'],
    'Juguetes y Bebés': ['Juguetes', 'Bebés', 'Juegos de Mesa', 'Otro'],
    'Mascotas': ['Alimentos para Mascotas', 'Accesorios para Mascotas', 'Higiene Animal', 'Otro'],
    'Libros': ['Ficción', 'No Ficción', 'Infantil y Juvenil', 'Académicos', 'Comics y Manga', 'Otro'],
    'Música e Instrumentos': ['Guitarras', 'Teclados', 'Batería y Percusión', 'Audio DJ', 'Otro'],
    'Arte y Artesanía': ['Arte y Dibujo', 'Hecho a Mano', 'Manualidades', 'Otro'],
    'Coleccionables': ['Monedas y Billetes', 'Tarjetas Coleccionables', 'Memorabilia', 'Antigüedades', 'Otro'],
    'Oficina y Escuela': ['Útiles Escolares', 'Muebles de Oficina', 'Impresión', 'Otro'],
    'Jardín y Exterior': ['Plantas', 'Parrillas', 'Muebles de Exterior', 'Otro'],
    'Alimentos': ['Gourmet', 'Bebidas', 'Orgánicos', 'Otro'],
    'Vehículos': ['Repuestos y Accesorios', 'Llantas y Rines', 'Audio para Carro', 'Otro'],
  }), []);

  // Localization for Layout elements
  const L = loc === 'en' ? {
    about: 'About Us',
    careers: 'Careers',
    support: 'Support',
    contact: 'Contact Us',
    help: 'Help Center',
    faq: 'FAQ',
    legal: 'Legal',
    terms: 'Terms and Conditions',
    privacy: 'Privacy Policy',
    rights: 'All rights reserved.',
  } : {
    about: 'Sobre Nosotros',
    careers: 'Carreras',
    support: 'Soporte',
    contact: 'Contáctenos',
    help: 'Centro de Ayuda',
    faq: 'Preguntas Frecuentes',
    legal: 'Legal',
    terms: 'Términos y Condiciones',
    privacy: 'Política de Privacidad',
    rights: 'Todos los derechos reservados.',
  };

  return (
    <AuthProvider>
      <NotificationsProvider>
      <MessagesProvider>
      <ItemsProvider>
        <GarageProvider>
        <CartProvider>
          <HomeFilterProvider>
          <ShareProvider loc={loc}>
            <div className="bg-brand-cream min-h-screen text-gray-800 font-sans flex flex-col">
            
            {/* Persistent Header */}
            <Header loc={loc} setLoc={setLoc} />

            <EmailConfirmBanner loc={loc} />
            <PageMeta loc={loc} />

            {isHomePage && <WelcomeBanner loc={loc} />}

            {/* Main Content Area with Routing */}
            <main className="container mx-auto p-4 sm:p-6 lg:p-8 flex-grow">
              <Routes>
                {/* Core Routes */}
                <Route path="/" element={<HomePage loc={loc} categories={CATEGORIES} />} />
                <Route path="/item/:id" element={<ItemViewPage loc={loc} />} />
                
                {/* Auth Routes */}
                <Route path="/login" element={<LoginPage loc={loc} />} />
                <Route path="/verify-email" element={<VerifyEmailPage loc={loc} />} />
                <Route path="/signup" element={<SignupPage loc={loc} />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage loc={loc} />} />
                <Route path="/reset-password" element={<ResetPasswordPage loc={loc} />} />
                
                {/* User Routes */}
                <Route path="/profile" element={<ProfilePage loc={loc} />} />
                <Route path="/sell" element={<SellPage key="new" loc={loc} categories={CATEGORIES} />} />
                <Route path="/sell/:id" element={<SellPage key="edit" loc={loc} categories={CATEGORIES} />} />
                <Route path="/favorites" element={<FavoritesPage loc={loc} />} />
                
                {/* Transaction Routes */}
                <Route path="/cart" element={<CartPage loc={loc} />} />
                <Route path="/checkout" element={<CheckoutPage loc={loc} />} />
                
                {/* Public Profiles */}
                <Route path="/seller/:id" element={<SellerProfilePage loc={loc} />} />
                
                {/* Misc Routes */}
                <Route path="/admin" element={<AdminPage loc={loc} />} />
                <Route path="/contact" element={<ContactPage loc={loc} />} />
                <Route path="/about" element={<AboutPage loc={loc} />} />
                <Route path="/careers" element={<CareersPage loc={loc} />} />
                <Route path="/help" element={<HelpPage loc={loc} />} />
                <Route path="/faq" element={<FaqPage loc={loc} />} />
                <Route path="/terms" element={<TermsPage loc={loc} />} />
                <Route path="/privacy" element={<PrivacyPage loc={loc} />} />
                <Route path="*" element={<NotFoundPage loc={loc} />} />
              </Routes>
            </main>

            {/* Persistent Footer */}
            <footer className="bg-purple-900 text-white">
              <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-12">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 text-center">
                  <div>
                    <h3 className="font-bold mb-4">Subasti</h3>
                    <ul className="space-y-2 text-sm text-gray-400">
                      <li><Link to="/about" className={footerLinkClass}>{L.about}</Link></li>
                      <li><Link to="/careers" className={footerLinkClass}>{L.careers}</Link></li>
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-bold mb-4">{L.support}</h3>
                    <ul className="space-y-2 text-sm text-gray-400">
                      <li><Link to="/contact" className={footerLinkClass}>{L.contact}</Link></li>
                      <li><Link to="/help" className={footerLinkClass}>{L.help}</Link></li>
                      <li><Link to="/faq" className={footerLinkClass}>{L.faq}</Link></li>
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-bold mb-4">{L.legal}</h3>
                    <ul className="space-y-2 text-sm text-gray-400">
                      <li><Link to="/terms" className={footerLinkClass}>{L.terms}</Link></li>
                      <li><Link to="/privacy" className={footerLinkClass}>{L.privacy}</Link></li>
                    </ul>
                  </div>
                </div>
                <div className="mt-8 pt-8 border-t border-gray-700 text-center text-sm text-gray-400">
                  &copy; {new Date().getFullYear()} Subasti. {L.rights}
                </div>
              </div>
            </footer>
            </div>
          </ShareProvider>
          </HomeFilterProvider>
        </CartProvider>
        </GarageProvider>
      </ItemsProvider>
      </MessagesProvider>
      </NotificationsProvider>
    </AuthProvider>
  );
}

export default App;