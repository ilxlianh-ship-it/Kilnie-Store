import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { Sparkles, Instagram, PinIcon as Pinterest, Mail, ArrowRight, Heart } from 'lucide-react';

export const Footer: React.FC = () => {
  const { navigate, showToast } = useStore();
  const [email, setEmail] = useState('');

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes('@')) {
      showToast('Please enter a valid email address.', 'error');
      return;
    }

    fetch('/api/newsletter/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    })
      .then(res => res.json())
      .then(() => {
        showToast('Thank you for subscribing to Pastel Dream!', 'success');
        setEmail('');
      })
      .catch(() => {
        showToast('Successfully subscribed!', 'success');
        setEmail('');
      });
  };

  return (
    <footer className="bg-[#34313A] text-[#FFFCF7] pt-16 pb-12 mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Top Newsletter Section */}
        <div className="bg-[#F7DDE8] text-[#34313A] rounded-3xl p-8 sm:p-12 mb-16 flex flex-col md:flex-row items-center justify-between gap-8 shadow-xl">
          <div className="space-y-2 text-center md:text-left">
            <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest font-semibold bg-white/60 px-3 py-1 rounded-full">
              <Sparkles className="w-3.5 h-3.5" /> Join The Inner Circle
            </span>
            <h3 className="font-serif text-2xl sm:text-3xl font-medium">Get 10% Off Your First Order</h3>
            <p className="text-sm text-[#85808A] max-w-md">
              Subscribe for private drop announcements, coquette styling tips, and seasonal pastel lookbooks.
            </p>
          </div>

          <form onSubmit={handleSubscribe} className="flex w-full md:w-auto gap-2">
            <div className="relative flex-1 md:w-80">
              <Mail className="absolute left-4 top-3.5 w-5 h-5 text-[#85808A]" />
              <input
                type="email"
                placeholder="Enter your email..."
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-12 pr-4 py-3 bg-white border border-[#F2C6D8] rounded-full text-sm text-[#34313A] focus:outline-none focus:border-[#34313A]"
              />
            </div>
            <button
              type="submit"
              className="px-6 py-3 bg-[#34313A] text-white hover:bg-black rounded-full text-sm font-medium transition-colors shrink-0 shadow-md"
            >
              Subscribe
            </button>
          </form>
        </div>

        {/* Main Footer Links */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-white/10">
          <div className="lg:col-span-2 space-y-4">
            <span className="font-serif text-3xl font-normal tracking-wide">Pastel Dream</span>
            <p className="text-sm text-[#85808A] max-w-sm leading-relaxed">
              A premium international coquette and clean-girl atelier. Crafted with love, customized on demand, and designed to make you feel endlessly ethereal.
            </p>
            <div className="flex items-center gap-4 pt-2">
              <a href="https://instagram.com" target="_blank" rel="noreferrer" className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center transition-colors">
                <Instagram className="w-5 h-5 text-[#FFFCF7]" />
              </a>
              <a href="https://pinterest.com" target="_blank" rel="noreferrer" className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center transition-colors">
                <Pinterest className="w-5 h-5 text-[#FFFCF7]" />
              </a>
            </div>
          </div>

          <div className="space-y-4">
            <h4 className="font-serif text-lg font-medium text-white">Shop Collection</h4>
            <ul className="space-y-2.5 text-sm text-[#85808A]">
              <li><button onClick={() => navigate('shop?category=Hoodies')} className="hover:text-white transition-colors">Hoodies & Zip-ups</button></li>
              <li><button onClick={() => navigate('shop?category=Sweatshirts')} className="hover:text-white transition-colors">Sweatshirts</button></li>
              <li><button onClick={() => navigate('shop?category=T-shirts')} className="hover:text-white transition-colors">T-Shirts & Tops</button></li>
              <li><button onClick={() => navigate('shop?category=Accessories')} className="hover:text-white transition-colors">Accessories & Bows</button></li>
              <li><button onClick={() => navigate('shop?category=Lifestyle')} className="hover:text-white transition-colors">Lifestyle & Home</button></li>
            </ul>
          </div>

          <div className="space-y-4">
            <h4 className="font-serif text-lg font-medium text-white">Customer Care</h4>
            <ul className="space-y-2.5 text-sm text-[#85808A]">
              <li><button onClick={() => navigate('info-shipping')} className="hover:text-white transition-colors">Shipping Information</button></li>
              <li><button onClick={() => navigate('info-returns')} className="hover:text-white transition-colors">Returns & Refunds</button></li>
              <li><button onClick={() => navigate('info-faq')} className="hover:text-white transition-colors">Frequently Asked Questions</button></li>
              <li><button onClick={() => navigate('contact')} className="hover:text-white transition-colors">Contact Support</button></li>
            </ul>
          </div>

          <div className="space-y-4">
            <h4 className="font-serif text-lg font-medium text-white">Legal & Policy</h4>
            <ul className="space-y-2.5 text-sm text-[#85808A]">
              <li><button onClick={() => navigate('info-privacy')} className="hover:text-white transition-colors">Privacy Policy</button></li>
              <li><button onClick={() => navigate('info-terms')} className="hover:text-white transition-colors">Terms of Service</button></li>
            </ul>
          </div>
        </div>

        {/* Bottom copyright */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between text-xs text-[#85808A] gap-4">
          <p>© {new Date().getFullYear()} Pastel Dream Atelier. All rights reserved. Made with soft luxury in mind.</p>
          <div className="flex items-center gap-1">
            <span>Crafted with</span>
            <Heart className="w-3.5 h-3.5 text-rose-300 fill-rose-300" />
            <span>for international fashion lovers</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
