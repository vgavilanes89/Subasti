import React, { useState, useMemo, lazy, Suspense } from 'react';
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
import SocialIcons from './components/SocialIcons';
import WhatsAppButton from './components/WhatsAppButton';

// 3. Import Pages
import HomePage from './pages/HomePage';
import ItemViewPage from './pages/ItemViewPage';
import EmailConfirmBanner from './components/EmailConfirmBanner';
import PageMeta from './components/PageMeta';
import ChunkErrorBoundary from './components/ChunkErrorBoundary';
import NotFoundPage from './pages/NotFoundPage';

// Everything else loads when its page is first opened, so the first visit
// downloads only the home and item pages (the admin screens alone are large).
const LoginPage = lazy(() => import('./pages/LoginPage'));
const SignupPage = lazy(() => import('./pages/SignUpPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const SellPage = lazy(() => import('./pages/SellPage'));
const CartPage = lazy(() => import('./pages/CartPage'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));
const SellerProfilePage = lazy(() => import('./pages/SellerProfilePage'));
const FavoritesPage = lazy(() => import('./pages/FavoritesPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const ContactPage = lazy(() => import('./pages/ContactPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const CareersPage = lazy(() => import('./pages/CareersPage'));
const HelpPage = lazy(() => import('./pages/HelpPage'));
const FaqPage = lazy(() => import('./pages/FaqPage'));
const TermsPage = lazy(() => import('./pages/TermsPage'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmailPage'));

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
              <ChunkErrorBoundary loc={loc}>
              <Suspense fallback={<p className="py-16 text-center text-gray-500">{loc === 'en' ? 'Loading…' : 'Cargando…'}</p>}>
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
              </Suspense>
              </ChunkErrorBoundary>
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
                <div className="mt-8 pt-8 border-t border-gray-700 flex flex-col items-center gap-4">
                  <SocialIcons loc={loc} />
                  <p className="text-center text-sm text-gray-400">&copy; {new Date().getFullYear()} Subasti. {L.rights}</p>
                </div>
              </div>
            </footer>
            <WhatsAppButton loc={loc} />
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