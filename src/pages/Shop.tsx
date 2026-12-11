import React, { useState, useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import { Product } from '../types';
import { Search, SlidersHorizontal, Heart, Star, X, Check, ArrowUpDown } from 'lucide-react';

export const Shop: React.FC = () => {
  const { navigate, viewProductDetail, toggleWishlist, isInWishlist, formatPrice, addToCart } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & sorting state
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedColor, setSelectedColor] = useState('All');
  const [selectedSize, setSelectedSize] = useState('All');
  const [sortBy, setSortBy] = useState('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  useEffect(() => {
    // Parse URL query params if any
    const params = new URLSearchParams(window.location.search);
    const cat = params.get('category');
    const search = params.get('search');
    const filter = params.get('filter');

    if (cat) setSelectedCategory(cat);
    if (search) setSearchQuery(search);
    if (filter === 'bestsellers') setSortBy('popularity');
    if (filter === 'new') setSortBy('newest');

    fetch('/api/categories')
      .then(res => res.json())
      .then(data => setCategories(data))
      .catch(err => console.error(err));
  }, []);

  useEffect(() => {
    setLoading(true);
    const queryParams = new URLSearchParams();
    if (selectedCategory && selectedCategory !== 'All') {
      queryParams.append('category', selectedCategory);
    }
    if (searchQuery) {
      queryParams.append('search', searchQuery);
    }
    queryParams.append('sort', sortBy);

    fetch(`/api/products?${queryParams.toString()}`)
      .then(res => res.json())
      .then(data => {
        let filtered = data;
        if (selectedColor && selectedColor !== 'All') {
          filtered = filtered.filter((p: Product) => p.colors.includes(selectedColor));
        }
        if (selectedSize && selectedSize !== 'All') {
          filtered = filtered.filter((p: Product) => p.sizes.includes(selectedSize));
        }
        setProducts(filtered);
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setLoading(false);
      });
  }, [selectedCategory, selectedColor, selectedSize, sortBy, searchQuery]);

  const allColors = ['All', 'Ballet Pink', 'Soft Ivory', 'Heather Grey', 'Butter Yellow', 'Lavender', 'Pastel Blue', 'Blush Pink'];
  const allSizes = ['All', 'XS', 'S', 'M', 'L', 'XL', '2XL'];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      {/* Page Title */}
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <span className="text-xs uppercase tracking-[0.25em] text-[#85808A] font-medium">Complete Catalog</span>
        <h1 className="font-serif text-4xl sm:text-5xl font-normal">The Pastel Dream Collection</h1>
        <p className="text-sm text-[#85808A]">
          Discover made-to-order coquette apparel, luxury satin accessories, and aesthetic homeware.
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
            <SlidersHorizontal className="w-4 h-4" /> Filters {selectedColor !== 'All' || selectedSize !== 'All' ? '(Active)' : ''}
          </button>

          <div className="relative">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="appearance-none bg-[#FFFCF7] border border-[#F2C6D8]/60 text-[#34313A] rounded-xl px-4 py-2 pr-10 text-xs font-medium focus:outline-none focus:border-[#34313A] cursor-pointer"
            >
              <option value="newest">Sort by: Newest</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="popularity">Most Popular</option>
            </select>
            <ArrowUpDown className="absolute right-3 top-2.5 w-3.5 h-3.5 text-[#85808A] pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Expanded Filters Drawer / Section */}
      {isFilterOpen && (
        <div className="bg-white p-6 rounded-3xl border border-[#F2C6D8]/60 shadow-lg grid grid-cols-1 md:grid-cols-2 gap-6 animate-fadeIn">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#85808A] mb-3">Color Filter</label>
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
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#85808A] mb-3">Size Filter</label>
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
              onClick={() => { setSelectedColor('All'); setSelectedSize('All'); }}
              className="px-4 py-2 text-xs font-medium text-[#85808A] hover:text-[#34313A]"
            >
              Reset Filters
            </button>
            <button
              onClick={() => setIsFilterOpen(false)}
              className="px-6 py-2 bg-[#34313A] text-white text-xs font-medium rounded-xl hover:bg-black"
            >
              Apply Filters
            </button>
          </div>
        </div>
      )}

      {/* Product Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="animate-pulse bg-stone-200 h-96 rounded-3xl" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="text-center py-20 space-y-4 bg-white rounded-3xl border border-[#F2C6D8]/30">
          <h3 className="font-serif text-2xl">No products found</h3>
          <p className="text-sm text-[#85808A]">Try adjusting your search or category filters.</p>
          <button
            onClick={() => { setSelectedCategory('All'); setSelectedColor('All'); setSelectedSize('All'); setSearchQuery(''); }}
            className="px-6 py-2.5 bg-[#34313A] text-white text-xs font-medium rounded-full hover:bg-black"
          >
            Clear All Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {products.map(product => (
            <div
              key={product.id}
              className="group bg-white rounded-3xl overflow-hidden border border-[#F2C6D8]/30 shadow-xs hover:shadow-2xl transition-all flex flex-col"
            >
              <div
                className="relative aspect-[3/4] overflow-hidden bg-[#FFFCF7] cursor-pointer"
                onClick={() => viewProductDetail(product.id)}
              >
                <img
                  src={product.images[0]}
                  alt={product.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                {product.images[1] && (
                  <img
                    src={product.images[1]}
                    alt={`${product.name} alternate`}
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
                {product.compareAtPrice && (
                  <span className="absolute top-4 left-4 bg-[#F7DDE8] text-[#34313A] text-xs font-semibold px-3 py-1 rounded-full shadow-xs">
                    Sale
                  </span>
                )}
              </div>

              <div className="p-6 flex flex-col flex-1 justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-widest text-[#85808A]">{product.category}</span>
                    <div className="flex items-center gap-1 text-xs text-amber-500 font-medium">
                      <Star className="w-3.5 h-3.5 fill-amber-400" />
                      <span>{product.rating} ({product.reviewsCount})</span>
                    </div>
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
                    {product.compareAtPrice && (
                      <span className="text-xs text-[#85808A] line-through">{formatPrice(product.compareAtPrice)}</span>
                    )}
                  </div>
                  <button
                    onClick={() => addToCart(product, product.colors[0], product.sizes[0], 1)}
                    className="px-5 py-2.5 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full text-xs font-semibold transition-colors shadow-xs"
                  >
                    + Quick Add
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
