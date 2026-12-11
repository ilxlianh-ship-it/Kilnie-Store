import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { Sparkles, Instagram, PinIcon as Pinterest, Mail, Heart } from 'lucide-react';

export const Footer: React.FC = () => {
  const { navigate, showToast, t, language } = useStore();
  const [email, setEmail] = useState('');

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes('@')) {
      showToast(language === 'fr' ? 'Veuillez saisir une adresse e-mail valide.' : 'Please enter a valid email address.', 'error');
      return;
    }

    fetch('/api/newsletter/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    })
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to subscribe');
        return data;
      })
      .then(() => {
        showToast(language === 'fr' ? 'Merci de votre inscription à KILNIE !' : 'Thank you for subscribing to KILNIE!', 'success');
        setEmail('');
      })
      .catch(err => {
        showToast(err.message || 'Subscription failed.', 'error');
      });
  };

  return (
    <footer className="bg-[#34313A] text-[#FFFCF7] pt-16 pb-12 mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Top Newsletter Section */}
        <div className="bg-[#F7DDE8] text-[#34313A] rounded-3xl p-8 sm:p-12 mb-16 flex flex-col md:flex-row items-center justify-between gap-8 shadow-xl">
          <div className="space-y-2 text-center md:text-left">
            <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest font-semibold bg-white/60 px-3 py-1 rounded-full">
              <Sparkles className="w-3.5 h-3.5" /> {t('footer_inner_circle')}
            </span>
            <h3 className="font-serif text-2xl sm:text-3xl font-medium">{t('footer_newsletter_title')}</h3>
            <p className="text-sm text-[#85808A] max-w-md">
              {t('footer_newsletter_desc')}
            </p>
          </div>

          <form onSubmit={handleSubscribe} className="flex w-full md:w-auto gap-2">
            <div className="relative flex-1 md:w-80">
              <Mail className="absolute left-4 top-3.5 w-5 h-5 text-[#85808A]" />
              <input
                type="email"
                placeholder={language === 'fr' ? 'Votre adresse e-mail...' : 'Enter your email...'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-12 pr-4 py-3 bg-white border border-[#F2C6D8] rounded-full text-sm text-[#34313A] focus:outline-none focus:border-[#34313A]"
              />
            </div>
            <button
              type="submit"
              className="px-6 py-3 bg-[#34313A] text-white hover:bg-black rounded-full text-sm font-medium transition-colors shrink-0 shadow-md"
            >
              {t('footer_subscribe')}
            </button>
          </form>
        </div>

        {/* Main Footer Links */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-white/10">
          <div className="lg:col-span-2 space-y-4">
            <div>
              <span className="font-serif text-3xl font-normal tracking-wide block">KILNIE</span>
              <span className="text-xs italic text-[#F7DDE8]">{t('brand_tagline')}</span>
            </div>
            <p className="text-sm text-[#85808A] max-w-sm leading-relaxed">
              {language === 'fr'
                ? 'Une maison internationale à l’esthétique coquette et épurée. Confectionnée à la demande avec douceur et souci du détail.'
                : 'A premium international coquette and clean-girl boutique. Crafted on demand with softness, intention, and timeless elegance.'}
            </p>
            <div className="flex items-center gap-4 pt-2">
              <a href="https://instagram.com" target="_blank" rel="noreferrer" className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center transition-colors" aria-label="Instagram">
                <Instagram className="w-5 h-5 text-[#FFFCF7]" />
              </a>
              <a href="https://pinterest.com" target="_blank" rel="noreferrer" className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center transition-colors" aria-label="Pinterest">
                <Pinterest className="w-5 h-5 text-[#FFFCF7]" />
              </a>
            </div>
          </div>

          <div className="space-y-4">
            <h4 className="font-serif text-lg font-medium text-white">{t('footer_shop_col')}</h4>
            <ul className="space-y-2.5 text-sm text-[#85808A]">
              <li><button onClick={() => navigate('shop')} className="hover:text-white transition-colors">{t('nav_shop')}</button></li>
              <li><button onClick={() => navigate('shop?filter=new')} className="hover:text-white transition-colors">{t('nav_new')}</button></li>
              <li><button onClick={() => navigate('shop?filter=bestsellers')} className="hover:text-white transition-colors">{t('nav_bestsellers')}</button></li>
              <li><button onClick={() => navigate('collections')} className="hover:text-white transition-colors">{t('nav_collections')}</button></li>
              <li><button onClick={() => navigate('wishlist')} className="hover:text-white transition-colors">{t('nav_wishlist')}</button></li>
            </ul>
          </div>

          <div className="space-y-4">
            <h4 className="font-serif text-lg font-medium text-white">{t('footer_care_col')}</h4>
            <ul className="space-y-2.5 text-sm text-[#85808A]">
              <li><button onClick={() => navigate('track-order')} className="hover:text-white transition-colors">{t('nav_track')}</button></li>
              <li><button onClick={() => navigate('info-shipping')} className="hover:text-white transition-colors">{t('footer_shipping')}</button></li>
              <li><button onClick={() => navigate('info-faq')} className="hover:text-white transition-colors">{t('footer_faq')}</button></li>
              <li><button onClick={() => navigate('contact')} className="hover:text-white transition-colors">{t('nav_contact')}</button></li>
              <li><button onClick={() => navigate('about')} className="hover:text-white transition-colors">{t('nav_about')}</button></li>
            </ul>
          </div>

          <div className="space-y-4">
            <h4 className="font-serif text-lg font-medium text-white">{t('footer_legal_col')}</h4>
            <ul className="space-y-2.5 text-sm text-[#85808A]">
              <li><button onClick={() => navigate('info-privacy')} className="hover:text-white transition-colors">{t('footer_privacy')}</button></li>
              <li><button onClick={() => navigate('info-terms')} className="hover:text-white transition-colors">{t('footer_terms')}</button></li>
              <li><button onClick={() => navigate('login')} className="hover:text-white transition-colors">{t('nav_login')}</button></li>
              <li><button onClick={() => navigate('register')} className="hover:text-white transition-colors">{t('nav_register')}</button></li>
            </ul>
          </div>
        </div>

        {/* Bottom copyright */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between text-xs text-[#85808A] gap-4">
          <p>© {new Date().getFullYear()} KILNIE. {language === 'fr' ? 'Tous droits réservés.' : 'All rights reserved.'}</p>
          <div className="flex items-center gap-1">
            <span>{language === 'fr' ? 'Pensé avec' : 'Crafted with'}</span>
            <Heart className="w-3.5 h-3.5 text-rose-300 fill-rose-300" />
            <span>KILNIE — Wear your little dream.</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
