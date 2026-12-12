import React, { useEffect } from 'react';
import { MotionConfig, AnimatePresence, motion } from 'motion/react';
import { StoreProvider, useStore } from './context/StoreContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { CartDrawer } from './components/CartDrawer';
import { AuthModal } from './components/AuthModal';
import { ToastContainer } from './components/Toast';

import { Home } from './pages/Home';
import { Shop } from './pages/Shop';
import { CollectionsPage } from './pages/CollectionsPage';
import { ProductDetail } from './pages/ProductDetail';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { CheckoutSuccessPage } from './pages/CheckoutSuccessPage';
import { CheckoutFailedPage } from './pages/CheckoutFailedPage';
import { TrackOrderPage } from './pages/TrackOrderPage';
import { LoginPage, RegisterPage, ResetPasswordPage } from './pages/AuthPages';
import { AccountPage } from './pages/AccountPage';
import { SettingsPage } from './pages/SettingsPage';
import { AboutPage, ContactPage, ShippingInfoPage, ReturnsPage, FAQPage, PrivacyPage, TermsPage } from './pages/InfoPages';
import { AdminManagement } from './pages/AdminManagement';

function AppContent() {
  const { currentRoute, navigate } = useStore();

  useEffect(() => {
    const path = window.location.pathname.replace(/^\/+/, '');
    if (path === 'checkout/success') navigate('checkout-success');
    else if (path === 'checkout/failed') navigate('checkout-failed');
    else if (path === 'checkout') navigate('checkout');
    else if (path === 'shop') navigate(`shop${window.location.search}`);
    else if (path === 'collections') navigate('collections');
    else if (path === 'track-order') navigate('track-order');
    else if (path === 'login') navigate('login');
    else if (path === 'register') navigate('register');
    else if (path === 'reset-password') navigate('reset-password');
    else if (path === 'account') navigate('account');
    else if (path === 'settings') navigate('settings');
    else if (path === 'wishlist') navigate('wishlist');
    else if (path === 'cart') navigate('cart');
    else if (path === 'about') navigate('about');
    else if (path === 'contact') navigate('contact');
    else if (path === 'faq') navigate('info-faq');
    else if (path === 'shipping') navigate('info-shipping');
    else if (path === 'privacy') navigate('info-privacy');
    else if (path === 'terms') navigate('info-terms');
    else if (path === 'admin') navigate('admin');
  }, []);

  const renderRoute = () => {
    if (currentRoute === 'home') return <Home />;
    if (currentRoute === 'shop' || currentRoute.startsWith('shop?') || currentRoute === 'wishlist') return <Shop />;
    if (currentRoute === 'collections') return <CollectionsPage />;
    if (currentRoute === 'product-detail') return <ProductDetail />;
    if (currentRoute === 'cart') return <CartPage />;
    if (currentRoute === 'checkout') return <CheckoutPage />;
    if (currentRoute === 'checkout-success' || currentRoute.startsWith('checkout-success?')) return <CheckoutSuccessPage />;
    if (currentRoute === 'checkout-failed' || currentRoute.startsWith('checkout-failed?')) return <CheckoutFailedPage />;
    if (currentRoute === 'track-order') return <TrackOrderPage />;
    if (currentRoute === 'login') return <LoginPage />;
    if (currentRoute === 'register') return <RegisterPage />;
    if (currentRoute === 'reset-password') return <ResetPasswordPage />;
    if (currentRoute === 'account') return <AccountPage />;
    if (currentRoute === 'settings') return <SettingsPage />;
    if (currentRoute === 'admin') return <AdminManagement />;
    if (currentRoute === 'about') return <AboutPage />;
    if (currentRoute === 'contact') return <ContactPage />;
    if (currentRoute === 'info-shipping') return <ShippingInfoPage />;
    if (currentRoute === 'info-returns') return <ReturnsPage />;
    if (currentRoute === 'info-faq') return <FAQPage />;
    if (currentRoute === 'info-privacy') return <PrivacyPage />;
    if (currentRoute === 'info-terms') return <TermsPage />;
    return <Home />;
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFCF7] text-[#34313A]">
      <Navbar />
      <main className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentRoute}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            {renderRoute()}
          </motion.div>
        </AnimatePresence>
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
    <MotionConfig reducedMotion="user">
      <StoreProvider>
        <AppContent />
      </StoreProvider>
    </MotionConfig>
  );
}
