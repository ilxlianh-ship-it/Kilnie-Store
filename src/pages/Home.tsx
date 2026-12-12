import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { useStore } from '../context/StoreContext';
import { Product } from '../types';
import { EDITORIAL_ASSETS } from '../lib/editorialAssets';
import { BoutiqueImage } from '../components/BoutiqueImage';
import { Sparkles, ArrowRight, Heart, ShieldCheck, Truck, RefreshCw, Award, Instagram } from 'lucide-react';

export const Home: React.FC = () => {
  const { navigate, viewProductDetail, toggleWishlist, isInWishlist, formatPrice, addToCart, t } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/products')
      .then(res => res.json())
      .then(data => {
        setProducts(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch(err => {
        console.error('Failed to load products:', err);
        setLoading(false);
      });
  }, []);

  const newArrivals = (products.filter(p => p.isNewArrival).length > 0
    ? products.filter(p => p.isNewArrival)
    : products
  ).slice(0, 4);

  const bestSellers = (products.filter(p => p.isBestSeller).length > 0
    ? products.filter(p => p.isBestSeller)
    : products
  ).slice(0, 4);

  const getCategoryCountLabel = (catName: string) => {
    const count = products.filter(p => p.category.toLowerCase() === catName.toLowerCase()).length;
    if (count === 0) return t('hero_cta_secondary');
    return `${count} ${count === 1 ? 'item' : 'items'}`;
  };

  const renderProductGrid = (list: Product[]) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
      {list.map((product, idx) => {
        const firstAvailable = product.variants.find(v => v.inStock);
        return (
          <motion.div
            key={product.id}
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.4, delay: idx * 0.06 }}
            className="group bg-white rounded-3xl overflow-hidden border border-[#F2C6D8]/30 shadow-xs hover:shadow-xl transition-all flex flex-col"
          >
            <div className="relative aspect-[3/4] overflow-hidden bg-[#FFFCF7] cursor-pointer" onClick={() => viewProductDetail(product.id)}>
              <BoutiqueImage
                src={product.images[0]}
                alt={product.name}
                fallbackLabel="KILNIE"
                subLabel={t('product_mockup_pending')}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              {product.images[1] && (
                <img
                  src={product.images[1]}
                  alt={`${product.name} alternate`}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 transition-opacity duration-500"
                />
              )}
              <button
                onClick={(e) => { e.stopPropagation(); toggleWishlist(product.id); }}
                className="absolute top-4 right-4 p-2.5 rounded-full bg-white/80 backdrop-blur-md text-[#34313A] hover:bg-white shadow-md transition-colors"
                aria-label="Wishlist"
              >
                <Heart className={`w-4 h-4 ${isInWishlist(product.id) ? 'fill-rose-400 text-rose-400' : ''}`} />
              </button>
              {product.compareAtPrice && product.compareAtPrice > product.price && (
                <span className="absolute top-4 left-4 bg-[#F7DDE8] text-[#34313A] text-xs font-semibold px-2.5 py-1 rounded-full">
                  Sale
                </span>
              )}
            </div>

            <div className="p-5 flex flex-col flex-1 justify-between">
              <div>
                <span className="text-[10px] uppercase tracking-widest text-[#85808A]">{product.category}</span>
                <h3
                  onClick={() => viewProductDetail(product.id)}
                  className="font-serif font-medium text-base mt-1 cursor-pointer hover:text-rose-400 transition-colors line-clamp-1"
                >
                  {product.name}
                </h3>
              </div>

              <div className="flex items-center justify-between mt-4">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-lg">{formatPrice(product.price)}</span>
                  {product.compareAtPrice && product.compareAtPrice > product.price && (
                    <span className="text-xs text-[#85808A] line-through">{formatPrice(product.compareAtPrice)}</span>
                  )}
                </div>
                <button
                  disabled={!firstAvailable}
                  onClick={() => firstAvailable && addToCart(product, firstAvailable.color, firstAvailable.size, 1)}
                  className="px-4 py-2 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full text-xs font-medium transition-colors shadow-xs disabled:opacity-50"
                >
                  {firstAvailable ? t('shop_quick_add') : t('shop_sold_out')}
                </button>
              </div>
            </div>
          </motion.div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-24 pb-20">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#F7DDE8]/30 to-[#FFFCF7] pt-12 pb-20 lg:pt-20 lg:pb-32">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="lg:col-span-6 space-y-6 text-center lg:text-left z-10"
          >
            <div className="inline-flex items-center gap-2 bg-[#F7DDE8] text-[#34313A] px-4 py-1.5 rounded-full text-xs font-semibold tracking-wider uppercase shadow-xs">
              <Sparkles className="w-3.5 h-3.5" /> {t('hero_badge')}
            </div>
            <h1 className="font-serif text-4xl sm:text-6xl lg:text-7xl font-normal leading-[1.1] text-[#34313A]">
              {t('hero_title_prefix')}<span className="italic text-rose-400">{t('hero_title_accent')}</span>
            </h1>
            <p className="text-base sm:text-lg text-[#85808A] max-w-xl mx-auto lg:mx-0 leading-relaxed font-light">
              {t('hero_subtitle')}
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4 pt-4">
              <button
                onClick={() => navigate('shop')}
                className="w-full sm:w-auto px-8 py-4 bg-[#34313A] text-white hover:bg-black rounded-full text-sm font-medium transition-all shadow-lg flex items-center justify-center gap-2 group"
              >
                {t('hero_cta_primary')} <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </button>
              <button
                onClick={() => navigate('collections')}
                className="w-full sm:w-auto px-8 py-4 bg-white border border-[#F2C6D8] text-[#34313A] hover:bg-[#FFFCF7] rounded-full text-sm font-medium transition-all shadow-xs"
              >
                {t('hero_cta_secondary')}
              </button>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.7 }}
            className="lg:col-span-6 relative"
          >
            <div className="relative mx-auto max-w-md lg:max-w-none">
              <div className="absolute -top-6 -left-6 w-32 h-32 bg-[#F7DDE8] rounded-full filter blur-2xl opacity-60 animate-float" />
              <div className="absolute -bottom-6 -right-6 w-36 h-36 bg-[#DCEEFF] rounded-full filter blur-2xl opacity-60 animate-float" style={{ animationDelay: '2s' }} />

              <div className="relative rounded-3xl overflow-hidden shadow-2xl border-4 border-white">
                <BoutiqueImage
                  src={EDITORIAL_ASSETS.y2kHeroTeen}
                  alt="KILNIE soft Y2K streetwear editorial"
                  className="w-full h-[450px] sm:h-[550px] object-cover hover:scale-105 transition-transform duration-700"
                  placeholderClassName="w-full h-[450px] sm:h-[550px]"
                />
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* New Arrivals Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between mb-10">
          <div>
            <span className="text-xs uppercase tracking-[0.2em] text-[#85808A] font-medium">{t('home_new_eyebrow')}</span>
            <h2 className="font-serif text-3xl sm:text-4xl mt-2 font-normal">{t('home_new_title')}</h2>
          </div>
          <button
            onClick={() => navigate('shop?filter=new')}
            className="hidden sm:inline-flex items-center gap-1 text-sm font-medium hover:text-rose-400 transition-colors"
          >
            {t('home_view_all')} <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="animate-pulse bg-stone-200 h-80 rounded-3xl" />
            ))}
          </div>
        ) : newArrivals.length === 0 ? (
          <div className="bg-white rounded-3xl border border-[#F2C6D8]/30 p-12 text-center space-y-3 shadow-xs">
            <h3 className="font-serif text-2xl font-normal">{t('home_empty_title')}</h3>
            <p className="text-sm text-[#85808A] max-w-md mx-auto">
              {t('home_empty_desc')}
            </p>
          </div>
        ) : renderProductGrid(newArrivals)}
      </section>

      {/* Featured Collections */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <span className="text-xs uppercase tracking-[0.2em] text-[#85808A] font-medium">{t('home_collections_eyebrow')}</span>
          <h2 className="font-serif text-3xl sm:text-4xl mt-2 font-normal">{t('home_collections_title')}</h2>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
          {[
            { name: 'Hoodies', image: EDITORIAL_ASSETS.pastelBlueHoodie },
            { name: 'Sweatshirts', image: EDITORIAL_ASSETS.pinkSweatshirt },
            { name: 'Accessories', image: EDITORIAL_ASSETS.accessoriesFlatlay },
            { name: 'Lifestyle', image: EDITORIAL_ASSETS.powderBlueSet },
          ].map((cat, idx) => (
            <motion.div
              key={cat.name}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.4, delay: idx * 0.06 }}
              onClick={() => navigate(`shop?category=${cat.name}`)}
              className="group relative rounded-3xl overflow-hidden cursor-pointer shadow-md hover:shadow-xl transition-all h-80"
            >
              <BoutiqueImage
                src={cat.image}
                alt={cat.name}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent flex flex-col justify-end p-6 text-white">
                <h3 className="font-serif text-xl font-medium">{cat.name}</h3>
                <p className="text-xs text-stone-200 mt-1">{getCategoryCountLabel(cat.name)}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Best Sellers Grid (only shown when published products exist or loading) */}
      {(loading || bestSellers.length > 0) && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between mb-10">
            <div>
              <span className="text-xs uppercase tracking-[0.2em] text-[#85808A] font-medium">{t('home_bestsellers_eyebrow')}</span>
              <h2 className="font-serif text-3xl sm:text-4xl mt-2 font-normal">{t('home_bestsellers_title')}</h2>
            </div>
            <button
              onClick={() => navigate('shop?filter=bestsellers')}
              className="hidden sm:inline-flex items-center gap-1 text-sm font-medium hover:text-rose-400 transition-colors"
            >
              {t('home_view_all')} <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="animate-pulse bg-stone-200 h-80 rounded-3xl" />
              ))}
            </div>
          ) : renderProductGrid(bestSellers)}
        </section>
      )}

      {/* Brand Story & On-Demand Production Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5 }}
          className="relative rounded-3xl overflow-hidden bg-[#F7DDE8] py-20 px-8 sm:px-16 flex flex-col md:flex-row items-center justify-between gap-10 shadow-xl"
        >
          <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#34313A_1px,transparent_1px)] [background-size:16px_16px]" />

          <div className="relative z-10 max-w-xl space-y-4">
            <span className="text-xs uppercase tracking-[0.25em] font-semibold bg-white/80 px-3.5 py-1.5 rounded-full text-[#34313A]">
              {t('home_story_badge')}
            </span>
            <h2 className="font-serif text-3xl sm:text-5xl font-normal leading-tight">
              {t('home_story_title')}
            </h2>
            <p className="text-sm sm:text-base text-[#34313A]/80 leading-relaxed">
              {t('home_story_desc')}
            </p>
            <button
              onClick={() => navigate('about')}
              className="inline-flex items-center gap-2 px-8 py-3.5 bg-[#34313A] text-white rounded-full text-sm font-medium hover:bg-black transition-colors shadow-md"
            >
              {t('home_story_cta')} <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="relative z-10 w-full md:w-80 h-80 rounded-2xl overflow-hidden shadow-2xl border-4 border-white">
            <BoutiqueImage
              src={EDITORIAL_ASSETS.pinkCardigan}
              alt="KILNIE atelier editorial"
              className="w-full h-full object-cover"
            />
          </div>
        </motion.div>
      </section>

      {/* Instagram-Inspired Editorial Lookbook Gallery */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span className="text-xs uppercase tracking-[0.2em] text-[#85808A] font-medium inline-flex items-center gap-1.5">
              <Instagram className="w-3.5 h-3.5" /> {t('home_lookbook_eyebrow')}
            </span>
            <h2 className="font-serif text-3xl sm:text-4xl mt-2 font-normal">{t('home_lookbook_title')}</h2>
          </div>
          <p className="text-xs text-[#85808A] max-w-xs">{t('home_lookbook_note')}</p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            EDITORIAL_ASSETS.y2kTeenBlack1,
            EDITORIAL_ASSETS.y2kTeenBlack2,
            EDITORIAL_ASSETS.y2kStreetwear1,
            EDITORIAL_ASSETS.y2kStreetwear2,
          ].map((url, idx) => (
            <motion.div
              key={idx}
              initial={{ opacity: 0, scale: 0.96 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.4, delay: idx * 0.05 }}
              onClick={() => navigate('shop')}
              className="aspect-[4/5] rounded-3xl overflow-hidden border border-[#F2C6D8]/40 shadow-xs cursor-pointer group"
            >
              <BoutiqueImage
                src={url}
                alt={`KILNIE lookbook ${idx + 1}`}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
            </motion.div>
          ))}
        </div>
      </section>

      {/* Teen Soft Pinterest Campaign Posters */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <span className="text-xs uppercase tracking-[0.25em] bg-[#F7DDE8] text-[#34313A] px-4 py-1.5 rounded-full font-semibold">
            Pinterest Teen Soft Aesthetic
          </span>
          <h2 className="font-serif text-3xl sm:text-4xl font-normal">Campaign Posters & Moods</h2>
          <p className="text-sm text-[#85808A] leading-relaxed">
            Dreamy pastel pink, pure white, and baby blue editorial moments capturing youthful coquette and clean-girl luxury.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {[
            { title: 'Soft Pink Dreams', subtitle: 'Dreamy pink editorial photography', image: EDITORIAL_ASSETS.y2kTeenBlack1 },
            { title: 'Pretty Little Moments', subtitle: 'Youthful lifestyle imagery', image: EDITORIAL_ASSETS.prettyLittleMoments },
            { title: 'Clean Girl Era', subtitle: 'Minimalist fashion campaign', image: EDITORIAL_ASSETS.cleanGirlEra },
            { title: 'Blueberry Milk', subtitle: 'Pastel blue and white aesthetic', image: EDITORIAL_ASSETS.y2kTeenBlack2 },
            { title: 'Coquette Diaries', subtitle: 'Delicate bows, ribbons & feminine details', image: EDITORIAL_ASSETS.coquetteDiaries },
            { title: 'Everyday Softness', subtitle: 'Casual pastel outfits & natural poses', image: EDITORIAL_ASSETS.y2kStreetwear1 },
          ].map((poster, idx) => (
            <motion.div
              key={poster.title}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.4, delay: idx * 0.06 }}
              onClick={() => navigate('shop')}
              className="group bg-white rounded-3xl overflow-hidden border border-[#F2C6D8]/40 shadow-md hover:shadow-2xl transition-all cursor-pointer flex flex-col"
            >
              <div className="aspect-[4/5] overflow-hidden bg-[#FFFCF7]">
                <BoutiqueImage
                  src={poster.image}
                  alt={poster.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                />
              </div>
              <div className="p-6 space-y-1.5 bg-gradient-to-b from-white to-[#FFFCF7]">
                <span className="text-[10px] uppercase tracking-widest text-rose-400 font-semibold">KILNIE Campaign</span>
                <h3 className="font-serif text-xl font-medium text-[#34313A]">{poster.title}</h3>
                <p className="text-xs text-[#85808A]">{poster.subtitle}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </section>


      {/* Why Shop With Us */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {[
            { icon: Truck, title: t('home_why_1_t'), desc: t('home_why_1_d') },
            { icon: ShieldCheck, title: t('home_why_2_t'), desc: t('home_why_2_d') },
            { icon: RefreshCw, title: t('home_why_3_t'), desc: t('home_why_3_d') },
            { icon: Award, title: t('home_why_4_t'), desc: t('home_why_4_d') },
          ].map((item, idx) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.4, delay: idx * 0.06 }}
                className="bg-white p-8 rounded-3xl border border-[#F2C6D8]/30 shadow-xs flex flex-col items-center text-center space-y-4"
              >
                <div className="w-14 h-14 rounded-full bg-[#F7DDE8]/50 flex items-center justify-center text-[#34313A]">
                  <Icon className="w-6 h-6" />
                </div>
                <h3 className="font-serif text-lg font-medium">{item.title}</h3>
                <p className="text-xs text-[#85808A] leading-relaxed">{item.desc}</p>
              </motion.div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
