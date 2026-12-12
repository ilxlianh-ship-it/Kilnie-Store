import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion } from 'motion/react';
import { useStore } from '../context/StoreContext';
import { Product } from '../types';
import { BoutiqueImage } from '../components/BoutiqueImage';
import { supabase, isClientSupabaseConfigured } from '../lib/supabase';
import { SlidersHorizontal, Heart, Star, ArrowUpDown } from 'lucide-react';

export const Shop: React.FC = () => {
  const { currentRoute, wishlist, viewProductDetail, toggleWishlist, isInWishlist, formatPrice, addToCart, t } = useStore();
  const [allFetched, setAllFetched] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>(['All']);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedCollection, setSelectedCollection] = useState('All');
  const [selectedColor, setSelectedColor] = useState('All');
  const [selectedSize, setSelectedSize] = useState('All');
  const [sortBy, setSortBy] = useState('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState('');
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  const isWishlistView = currentRoute === 'wishlist';

  useEffect(() => {
    const routeQuery = currentRoute.includes('?') ? currentRoute.split('?')[1] : '';
    const params = new URLSearchParams(routeQuery || window.location.search);
    const cat = params.get('category');
    const col = params.get('collection');
    const search = params.get('search');
    const filter = params.get('filter');

    setSelectedCategory(cat || 'All');
    setSelectedCollection(col || 'All');
    setSearchQuery(search || '');
    setFilterMode(filter || '');
    if (filter === 'bestsellers') setSortBy('popularity');
    else if (filter === 'new') setSortBy('newest');
  }, [currentRoute]);

  const fetchCategories = useCallback(() => {
    fetch('/api/categories')
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) setCategories(data);
      })
      .catch(err => console.error(err));
  }, []);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  const fetchProducts = useCallback((silent = false) => {
    if (!silent) {
      setLoading(true);
      setErrorMsg('');
    }
    const queryParams = new URLSearchParams();
    if (selectedCategory && selectedCategory !== 'All') {
      queryParams.append('category', selectedCategory);
    }
    if (selectedCollection && selectedCollection !== 'All') {
      queryParams.append('collection', selectedCollection);
    }
    if (filterMode === 'bestsellers') {
      queryParams.append('isBestSeller', 'true');
    } else if (filterMode === 'new') {
      queryParams.append('isNewArrival', 'true');
    }
    if (searchQuery) {
      queryParams.append('search', searchQuery);
    }
    queryParams.append('sort', sortBy);

    fetch(`/api/products?${queryParams.toString()}`)
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load products');
        return data;
      })
      .then(data => {
        setAllFetched(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        if (!silent) {
          setErrorMsg(err.message || 'Unable to load catalog');
          setLoading(false);
        }
      });
  }, [selectedCategory, selectedCollection, filterMode, sortBy, searchQuery]);

  useEffect(() => {
    fetchProducts(false);
  }, [fetchProducts]);

  // Live-refresh when Printful sync updates Supabase products or tab regains focus
  useEffect(() => {
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        fetchProducts(true);
        fetchCategories();
      }
    };

    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchProducts(true);
      }
    }, 30000);

    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (isClientSupabaseConfigured && supabase) {
      channel = supabase
        .channel('kilnie-shop-products-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
          fetchProducts(true);
          fetchCategories();
        })
        .subscribe();
    }

    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.clearInterval(intervalId);
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [fetchProducts, fetchCategories]);

  const allColors = useMemo(() => {
    const set = new Set<string>();
    allFetched.forEach(p => p.colors.forEach(c => set.add(c)));
    return ['All', ...Array.from(set)];
  }, [allFetched]);

  const allSizes = useMemo(() => {
    const set = new Set<string>();
    allFetched.forEach(p => p.sizes.forEach(s => set.add(s)));
    return ['All', ...Array.from(set)];
  }, [allFetched]);

  const products = useMemo(() => {
    let list = [...allFetched];
    if (isWishlistView) {
      list = list.filter(p => wishlist.includes(p.id));
    }
    if (selectedColor && selectedColor !== 'All') {
      list = list.filter(p => p.colors.includes(selectedColor));
    }
    if (selectedSize && selectedSize !== 'All') {
      list = list.filter(p => p.sizes.includes(selectedSize));
    }
    return list;
  }, [allFetched, isWishlistView, wishlist, selectedColor, selectedSize]);

  const pageTitle = isWishlistView
    ? t('shop_wishlist_title')
    : filterMode === 'new'
    ? t('nav_new')
    : filterMode === 'bestsellers'
    ? t('nav_bestsellers')
    : selectedCollection !== 'All'
    ? selectedCollection
    : t('shop_title');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      {/* Page Title */}
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <span className="text-xs uppercase tracking-[0.25em] text-[#85808A] font-medium">
          {isWishlistView ? t('shop_wishlist_eyebrow') : t('shop_eyebrow')}
        </span>
        <h1 className="font-serif text-4xl sm:text-5xl font-normal">
          {pageTitle}
        </h1>
        <p className="text-sm text-[#85808A]">
          {t('shop_subtitle')}
        </p>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-[#F2C6D8]/40 shadow-xs">
        <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-2 md:pb-0">
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                selectedCategory === cat
                  ? 'bg-[#34313A] text-white shadow-sm'
                  : 'bg-[#FFFCF7] text-[#34313A] hover:bg-[#F7DDE8]/50 border border-[#F2C6D8]/50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto justify-end">
          <button
            onClick={() => setIsFilterOpen(!isFilterOpen)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#FFFCF7] border border-[#F2C6D8]/60 text-[#34313A] rounded-xl text-xs font-medium hover:bg-[#F7DDE8]/50 transition-colors"
          >
            <SlidersHorizontal className="w-4 h-4" /> {t('shop_filters')} {selectedColor !== 'All' || selectedSize !== 'All' ? '(Active)' : ''}
          </button>

          <div className="relative">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="appearance-none bg-[#FFFCF7] border border-[#F2C6D8]/60 text-[#34313A] rounded-xl px-4 py-2 pr-10 text-xs font-medium focus:outline-none focus:border-[#34313A] cursor-pointer"
            >
              <option value="newest">{t('shop_sort_newest')}</option>
              <option value="price-asc">{t('shop_sort_asc')}</option>
              <option value="price-desc">{t('shop_sort_desc')}</option>
              <option value="popularity">{t('shop_sort_featured')}</option>
            </select>
            <ArrowUpDown className="absolute right-3 top-2.5 w-3.5 h-3.5 text-[#85808A] pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Expanded Filters Drawer */}
      {isFilterOpen && (
        <div className="bg-white p-6 rounded-3xl border border-[#F2C6D8]/60 shadow-lg grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#85808A] mb-3">{t('product_color')}</label>
            <div className="flex flex-wrap gap-2">
              {allColors.map(color => (
                <button
                  key={color}
                  onClick={() => setSelectedColor(color)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    selectedColor === color
                      ? 'bg-[#F7DDE8] text-[#34313A] font-bold border border-[#F2C6D8]'
                      : 'bg-[#FFFCF7] text-[#85808A] hover:bg-stone-100 border border-stone-200'
                  }`}
                >
                  {color}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#85808A] mb-3">{t('product_size')}</label>
            <div className="flex flex-wrap gap-2">
              {allSizes.map(size => (
                <button
                  key={size}
                  onClick={() => setSelectedSize(size)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    selectedSize === size
                      ? 'bg-[#F7DDE8] text-[#34313A] font-bold border border-[#F2C6D8]'
                      : 'bg-[#FFFCF7] text-[#85808A] hover:bg-stone-100 border border-stone-200'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-2 flex justify-end gap-3 pt-4 border-t border-stone-100">
            <button
              onClick={() => { setSelectedColor('All'); setSelectedSize('All'); setSelectedCollection('All'); setFilterMode(''); }}
              className="px-4 py-2 text-xs font-medium text-[#85808A] hover:text-[#34313A]"
            >
              Reset
            </button>
            <button
              onClick={() => setIsFilterOpen(false)}
              className="px-6 py-2 bg-[#34313A] text-white text-xs font-medium rounded-xl hover:bg-black"
            >
              Apply
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 text-sm text-center">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="animate-pulse bg-stone-200 h-96 rounded-3xl" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="text-center py-20 space-y-4 bg-white rounded-3xl border border-[#F2C6D8]/30 px-6">
          <h3 className="font-serif text-2xl">
            {isWishlistView ? t('shop_wishlist_empty') : t('shop_empty')}
          </h3>
          <p className="text-sm text-[#85808A] max-w-md mx-auto">
            {isWishlistView ? t('cart_empty_desc') : t('home_empty_desc')}
          </p>
          {(selectedCategory !== 'All' || selectedCollection !== 'All' || selectedColor !== 'All' || selectedSize !== 'All' || searchQuery || filterMode) && (
            <button
              onClick={() => {
                setSelectedCategory('All');
                setSelectedCollection('All');
                setSelectedColor('All');
                setSelectedSize('All');
                setSearchQuery('');
                setFilterMode('');
              }}
              className="px-6 py-2.5 bg-[#34313A] text-white text-xs font-medium rounded-full hover:bg-black"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {products.map((product, idx) => {
            const firstAvailable = product.variants.find(v => v.inStock);
            return (
              <motion.div
                key={product.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: Math.min(idx * 0.04, 0.25) }}
                className="group bg-white rounded-3xl overflow-hidden border border-[#F2C6D8]/30 shadow-xs hover:shadow-2xl transition-all flex flex-col"
              >
                <div
                  className="relative aspect-[3/4] overflow-hidden bg-[#FFFCF7] cursor-pointer"
                  onClick={() => viewProductDetail(product.id)}
                >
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
                    className="absolute top-4 right-4 p-2.5 rounded-full bg-white/85 backdrop-blur-md text-[#34313A] hover:bg-white shadow-md transition-colors"
                    aria-label="Wishlist"
                  >
                    <Heart className={`w-4 h-4 ${isInWishlist(product.id) ? 'fill-rose-400 text-rose-400' : ''}`} />
                  </button>
                  {product.compareAtPrice && product.compareAtPrice > product.price && (
                    <span className="absolute top-4 left-4 bg-[#F7DDE8] text-[#34313A] text-xs font-semibold px-3 py-1 rounded-full shadow-xs">
                      Sale
                    </span>
                  )}
                </div>

                <div className="p-6 flex flex-col flex-1 justify-between space-y-4">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-widest text-[#85808A]">{product.category}</span>
                      {typeof product.reviewsCount === 'number' && product.reviewsCount > 0 && product.rating && (
                        <div className="flex items-center gap-1 text-xs text-amber-500 font-medium">
                          <Star className="w-3.5 h-3.5 fill-amber-400" />
                          <span>{product.rating} ({product.reviewsCount})</span>
                        </div>
                      )}
                    </div>
                    <h3
                      onClick={() => viewProductDetail(product.id)}
                      className="font-serif font-medium text-lg mt-1 cursor-pointer hover:text-rose-400 transition-colors line-clamp-1"
                    >
                      {product.name}
                    </h3>
                    <p className="text-xs text-[#85808A] mt-1.5 line-clamp-2 leading-relaxed">
                      {product.description}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t border-stone-100">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-lg">{formatPrice(product.price)}</span>
                      {product.compareAtPrice && product.compareAtPrice > product.price && (
                        <span className="text-xs text-[#85808A] line-through">{formatPrice(product.compareAtPrice)}</span>
                      )}
                    </div>
                    <button
                      disabled={!firstAvailable}
                      onClick={() => firstAvailable && addToCart(product, firstAvailable.color, firstAvailable.size, 1)}
                      className="px-5 py-2.5 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full text-xs font-semibold transition-colors shadow-xs disabled:opacity-50"
                    >
                      {firstAvailable ? t('shop_quick_add') : t('shop_sold_out')}
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};
