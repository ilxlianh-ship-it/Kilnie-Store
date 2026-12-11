import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useStore } from '../context/StoreContext';
import { Search, Heart, ShoppingBag, User, Menu, X, Sparkles } from 'lucide-react';

export const Navbar: React.FC = () => {
  const {
    currentRoute,
    navigate,
    cartTotalItems,
    wishlist,
    setIsCartOpen,
    currentUser,
    setIsAuthOpen,
    currency,
    setCurrency,
    language,
    setLanguage,
    t,
    storeSettings
  } = useStore();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`shop?search=${encodeURIComponent(searchQuery.trim())}`);
      setIsSearchOpen(false);
      setSearchQuery('');
    }
  };

  const announcement = language === 'fr' ? storeSettings.announcementFr : storeSettings.announcementEn;

  return (
    <header className="sticky top-0 z-40 bg-[#FFFCF7]/90 backdrop-blur-md border-b border-[#F2C6D8]/30 transition-all">
      {/* Top announcement bar */}
      <div className="bg-[#F7DDE8] text-[#34313A] px-4 py-2 text-xs font-medium text-center flex items-center justify-center gap-2">
        <Sparkles className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">{announcement}</span>
        <div className="hidden md:flex items-center gap-3 ml-6 shrink-0">
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as any)}
            className="bg-transparent text-xs font-medium focus:outline-none cursor-pointer"
            aria-label="Currency"
          >
            <option value="USD">USD ($)</option>
            <option value="EUR">EUR (€)</option>
            <option value="GBP">GBP (£)</option>
            <option value="XOF">XOF (CFA)</option>
          </select>
          <span>|</span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as any)}
            className="bg-transparent text-xs font-medium focus:outline-none cursor-pointer"
            aria-label="Language"
          >
            <option value="en">English</option>
            <option value="fr">Français</option>
          </select>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
        {/* Mobile Hamburger */}
        <div className="flex items-center lg:hidden">
          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="p-2 text-[#34313A] hover:bg-[#F7DDE8]/50 rounded-full"
            aria-label="Open menu"
          >
            <Menu className="w-6 h-6" />
          </button>
        </div>

        {/* Brand Logo */}
        <div
          onClick={() => navigate('home')}
          className="cursor-pointer text-center lg:text-left flex flex-col items-center lg:items-start"
        >
          <span className="font-serif text-2xl sm:text-3xl tracking-wide font-normal text-[#34313A]">
            KILNIE
          </span>
          <span className="text-[10px] uppercase tracking-[0.22em] text-[#85808A] -mt-1 font-sans">
            {t('brand_tagline')}
          </span>
        </div>

        {/* Desktop Navigation Links (No public Admin tab) */}
        <nav className="hidden lg:flex items-center gap-7 text-sm font-medium">
          <button
            onClick={() => navigate('home')}
            className={`transition-colors hover:text-rose-400 ${currentRoute === 'home' ? 'text-rose-400 font-semibold' : 'text-[#34313A]'}`}
          >
            {t('nav_home')}
          </button>
          <button
            onClick={() => navigate('shop')}
            className={`transition-colors hover:text-rose-400 ${currentRoute === 'shop' ? 'text-rose-400 font-semibold' : 'text-[#34313A]'}`}
          >
            {t('nav_shop')}
          </button>
          <button
            onClick={() => navigate('shop?filter=new')}
            className={`transition-colors hover:text-rose-400 ${currentRoute.includes('filter=new') ? 'text-rose-400 font-semibold' : 'text-[#34313A]'}`}
          >
            {t('nav_new')}
          </button>
          <button
            onClick={() => navigate('shop?filter=bestsellers')}
            className={`transition-colors hover:text-rose-400 ${currentRoute.includes('bestsellers') ? 'text-rose-400 font-semibold' : 'text-[#34313A]'}`}
          >
            {t('nav_bestsellers')}
          </button>
          <button
            onClick={() => navigate('collections')}
            className={`transition-colors hover:text-rose-400 ${currentRoute === 'collections' ? 'text-rose-400 font-semibold' : 'text-[#34313A]'}`}
          >
            {t('nav_collections')}
          </button>
          <button
            onClick={() => navigate('about')}
            className={`transition-colors hover:text-rose-400 ${currentRoute === 'about' ? 'text-rose-400 font-semibold' : 'text-[#34313A]'}`}
          >
            {t('nav_about')}
          </button>
          <button
            onClick={() => navigate('contact')}
            className={`transition-colors hover:text-rose-400 ${currentRoute === 'contact' ? 'text-rose-400 font-semibold' : 'text-[#34313A]'}`}
          >
            {t('nav_contact')}
          </button>
        </nav>

        {/* Right Action Icons */}
        <div className="flex items-center gap-2 sm:gap-4">
          <button
            onClick={() => setIsSearchOpen(!isSearchOpen)}
            className="p-2 text-[#34313A] hover:bg-[#F7DDE8]/50 rounded-full transition-colors"
            aria-label="Search"
          >
            <Search className="w-5 h-5" />
          </button>

          <button
            onClick={() => {
              if (currentUser) {
                navigate('account');
              } else {
                setIsAuthOpen(true);
              }
            }}
            className="p-2 text-[#34313A] hover:bg-[#F7DDE8]/50 rounded-full transition-colors relative"
            aria-label="Account"
            title={currentUser ? currentUser.firstName : t('nav_login')}
          >
            <User className="w-5 h-5" />
            {currentUser && (
              <span className="absolute bottom-1 right-1 w-2 h-2 bg-emerald-500 rounded-full ring-2 ring-[#FFFCF7]" />
            )}
          </button>

          <button
            onClick={() => navigate('wishlist')}
            className="p-2 text-[#34313A] hover:bg-[#F7DDE8]/50 rounded-full transition-colors relative"
            aria-label="Wishlist"
          >
            <Heart className="w-5 h-5" />
            {wishlist.length > 0 && (
              <span className="absolute -top-1 -right-1 bg-[#F2C6D8] text-[#34313A] text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
                {wishlist.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setIsCartOpen(true)}
            className="p-2 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full transition-colors relative flex items-center justify-center w-10 h-10 shadow-xs"
            aria-label="Shopping bag"
          >
            <ShoppingBag className="w-5 h-5" />
            {cartTotalItems > 0 && (
              <span className="absolute -top-1 -right-1 bg-[#34313A] text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
                {cartTotalItems}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Search Bar Dropdown */}
      <AnimatePresence>
        {isSearchOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="bg-white border-b border-[#F2C6D8]/40 overflow-hidden shadow-md"
          >
            <div className="py-4 px-4">
              <form onSubmit={handleSearchSubmit} className="max-w-2xl mx-auto flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-4 top-3.5 w-5 h-5 text-[#85808A]" />
                  <input
                    type="text"
                    placeholder={t('search_placeholder')}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    autoFocus
                    className="w-full pl-12 pr-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8]/60 rounded-full text-sm focus:outline-none focus:border-[#34313A]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-6 py-3 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full text-sm font-medium transition-colors"
                >
                  {t('search_btn')}
                </button>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-[#34313A]/40 backdrop-blur-xs"
              onClick={() => setIsMobileMenuOpen(false)}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 260 }}
              className="absolute inset-y-0 left-0 w-4/5 max-w-sm bg-[#FFFCF7] shadow-2xl flex flex-col p-6 space-y-6 overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-[#F2C6D8]/40 pb-4">
                <div>
                  <span className="font-serif text-2xl font-medium block">KILNIE</span>
                  <span className="text-[10px] uppercase tracking-widest text-[#85808A]">{t('brand_tagline')}</span>
                </div>
                <button
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="p-2 rounded-full hover:bg-[#F7DDE8]/50"
                  aria-label="Close menu"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <nav className="flex flex-col space-y-3 text-base font-medium">
                {[
                  { route: 'home', label: t('nav_home') },
                  { route: 'shop', label: t('nav_shop') },
                  { route: 'shop?filter=new', label: t('nav_new') },
                  { route: 'shop?filter=bestsellers', label: t('nav_bestsellers') },
                  { route: 'collections', label: t('nav_collections') },
                  { route: 'track-order', label: t('nav_track') },
                  { route: 'about', label: t('nav_about') },
                  { route: 'contact', label: t('nav_contact') },
                ].map(item => (
                  <button
                    key={item.route}
                    onClick={() => { navigate(item.route); setIsMobileMenuOpen(false); }}
                    className="text-left py-2 hover:text-rose-400 transition-colors"
                  >
                    {item.label}
                  </button>
                ))}
              </nav>

              <div className="pt-6 border-t border-[#F2C6D8]/40 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[#85808A]">Currency</span>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as any)}
                    className="bg-white border border-[#F2C6D8] rounded-lg px-3 py-1.5 text-xs font-medium"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="XOF">XOF (CFA)</option>
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-sm text-[#85808A]">Language</span>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as any)}
                    className="bg-white border border-[#F2C6D8] rounded-lg px-3 py-1.5 text-xs font-medium"
                  >
                    <option value="en">English</option>
                    <option value="fr">Français</option>
                  </select>
                </div>

                <div className="pt-2 flex gap-2">
                  {currentUser ? (
                    <button
                      onClick={() => { navigate('account'); setIsMobileMenuOpen(false); }}
                      className="flex-1 py-2.5 bg-[#34313A] text-white rounded-full text-xs font-medium"
                    >
                      {t('nav_account')}
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => { navigate('login'); setIsMobileMenuOpen(false); }}
                        className="flex-1 py-2.5 border border-[#F2C6D8] rounded-full text-xs font-medium"
                      >
                        {t('nav_login')}
                      </button>
                      <button
                        onClick={() => { navigate('register'); setIsMobileMenuOpen(false); }}
                        className="flex-1 py-2.5 bg-[#F7DDE8] rounded-full text-xs font-medium"
                      >
                        {t('nav_register')}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </header>
  );
};
