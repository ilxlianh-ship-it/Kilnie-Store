import React, { useEffect } from 'react';
import { StoreProvider, useStore } from './context/StoreContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { CartDrawer } from './components/CartDrawer';
import { AuthModal } from './components/AuthModal';
import { ToastContainer } from './components/Toast';

import { Home } from './pages/Home';
import { Shop } from './pages/Shop';
import { ProductDetail } from './pages/ProductDetail';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { CheckoutSuccessPage } from './pages/CheckoutSuccessPage';
import { AccountPage } from './pages/AccountPage';
import { SettingsPage } from './pages/SettingsPage';
import { AboutPage, ContactPage, ShippingInfoPage, ReturnsPage, FAQPage, PrivacyPage, TermsPage } from './pages/InfoPages';

function AppContent() {
  const { currentRoute, navigate } = useStore();

  useEffect(() => {
    // Handle initial route or query params from URL hash/path
    const path = window.location.pathname.replace(/^\/+/, '');
    if (path === 'checkout/success') {
      navigate('checkout-success');
    } else if (path === 'shop') {
      navigate('shop');
    } else if (path === 'about') {
      navigate('about');
    } else if (path === 'contact') {
      navigate('contact');
    }
  }, []);

  const renderRoute = () => {
    if (currentRoute === 'home') return <Home />;
    if (currentRoute === 'shop') return <Shop />;
    if (currentRoute === 'product-detail') return <ProductDetail />;
    if (currentRoute === 'cart') return <CartPage />;
    if (currentRoute === 'checkout') return <CheckoutPage />;
    if (currentRoute === 'checkout-success') return <CheckoutSuccessPage />;
    if (currentRoute === 'account') return <AccountPage />;
    if (currentRoute === 'settings') return <SettingsPage />;
    if (currentRoute === 'about') return <AboutPage />;
    if (currentRoute === 'contact') return <ContactPage />;
    if (currentRoute === 'info-shipping') return <ShippingInfoPage />;
    if (currentRoute === 'info-returns') return <ReturnsPage />;
    if (currentRoute === 'info-faq') return <FAQPage />;
    if (currentRoute === 'info-privacy') return <PrivacyPage />;
    if (currentRoute === 'info-terms') return <TermsPage />;
    if (currentRoute === 'wishlist') return <Shop />; // fallback wishlist filter or shop
    return <Home />;
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFCF7] text-[#34313A]">
      <Navbar />
      <main className="flex-1">
        {renderRoute()}
      </main>
      <Footer />
      <CartDrawer />
      <AuthModal />
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <AppContent />
    </StoreProvider>
  );
}
