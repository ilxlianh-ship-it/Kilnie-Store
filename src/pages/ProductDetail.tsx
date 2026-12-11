import React, { useState, useEffect, useMemo } from 'react';
import { useStore } from '../context/StoreContext';
import { Product } from '../types';
import { BoutiqueImage } from '../components/BoutiqueImage';
import { Star, Heart, Truck, ShieldCheck, RefreshCw, Ruler, ChevronRight, Minus, Plus } from 'lucide-react';

export const ProductDetail: React.FC = () => {
  const { selectedProductId, viewProductDetail, addToCart, toggleWishlist, isInWishlist, formatPrice, navigate, t, language } = useStore();
  const [product, setProduct] = useState<Product | null>(null);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [selectedImage, setSelectedImage] = useState(0);
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [isSizeGuideOpen, setIsSizeGuideOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'desc' | 'shipping' | 'care'>('desc');

  useEffect(() => {
    if (!selectedProductId) {
      navigate('shop');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setSelectedImage(0);
    fetch(`/api/products/${selectedProductId}`)
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Product not found');
        return data;
      })
      .then((data: Product) => {
        setProduct(data);
        const firstAvailable = data.variants.find(v => v.inStock) || data.variants[0];
        if (firstAvailable) {
          setSelectedColor(firstAvailable.color);
          setSelectedSize(firstAvailable.size);
        }
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setErrorMsg(err.message || 'Unable to load product');
        setLoading(false);
      });

    fetch('/api/products')
      .then(res => res.json())
      .then(data => setAllProducts(Array.isArray(data) ? data : []))
      .catch(err => console.error(err));
  }, [selectedProductId]);

  const availableSizesForColor = useMemo(() => {
    if (!product) return new Set<string>();
    return new Set(
      product.variants
        .filter(v => v.color === selectedColor && v.inStock)
        .map(v => v.size)
    );
  }, [product, selectedColor]);

  const selectedVariant = useMemo(() => {
    if (!product) return null;
    return product.variants.find(
      v => v.color === selectedColor && v.size === selectedSize && v.inStock
    ) || null;
  }, [product, selectedColor, selectedSize]);

  const handleSelectColor = (color: string) => {
    setSelectedColor(color);
    if (!product) return;
    const validInNewColor = product.variants.find(
      v => v.color === color && v.size === selectedSize && v.inStock
    );
    if (!validInNewColor) {
      const fallback = product.variants.find(v => v.color === color && v.inStock);
      if (fallback) {
        setSelectedSize(fallback.size);
      }
    }
    const variantWithPreview = product.variants.find(v => v.color === color && v.previewImageUrl);
    if (variantWithPreview?.previewImageUrl) {
      const idx = product.images.indexOf(variantWithPreview.previewImageUrl);
      if (idx > -1) setSelectedImage(idx);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-24 text-center">
        <div className="animate-pulse space-y-4 max-w-xl mx-auto">
          <div className="h-96 bg-stone-200 rounded-3xl" />
          <div className="h-8 bg-stone-200 rounded w-3/4 mx-auto" />
        </div>
      </div>
    );
  }

  if (errorMsg || !product) {
    return (
      <div className="max-w-xl mx-auto px-4 py-24 text-center space-y-4">
        <h2 className="font-serif text-2xl">{errorMsg || 'Product not found'}</h2>
        <button
          onClick={() => navigate('shop')}
          className="px-6 py-3 bg-[#34313A] text-white rounded-full text-sm font-medium"
        >
          {t('nav_shop')}
        </button>
      </div>
    );
  }

  const relatedProducts = allProducts.filter(p => p.category === product.category && p.id !== product.id).slice(0, 3);
  const unitPrice = selectedVariant?.price && selectedVariant.price > 0 ? selectedVariant.price : product.price;

  const handleAddToCart = () => {
    if (!selectedVariant) return;
    addToCart(product, selectedColor, selectedSize, quantity);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-16">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-xs text-[#85808A]">
        <button onClick={() => navigate('home')} className="hover:text-[#34313A]">{t('nav_home')}</button>
        <ChevronRight className="w-3.5 h-3.5" />
        <button onClick={() => navigate('shop')} className="hover:text-[#34313A]">{t('nav_shop')}</button>
        <ChevronRight className="w-3.5 h-3.5" />
        <button onClick={() => navigate(`shop?category=${product.category}`)} className="hover:text-[#34313A]">{product.category}</button>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-[#34313A] font-medium truncate">{product.name}</span>
      </nav>

      {/* Main Product Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
        {/* Left: Image Gallery */}
        <div className="lg:col-span-7 space-y-4">
          <div className="relative aspect-[4/5] rounded-3xl overflow-hidden bg-[#FFFCF7] border border-[#F2C6D8]/40 shadow-lg">
            <BoutiqueImage
              src={product.images[selectedImage] || product.images[0]}
              alt={product.name}
              fallbackLabel="KILNIE"
              subLabel={t('product_mockup_pending')}
              className="w-full h-full object-cover"
            />
            {product.compareAtPrice && product.compareAtPrice > unitPrice && (
              <span className="absolute top-4 left-4 bg-[#F7DDE8] text-[#34313A] text-xs font-semibold px-3 py-1 rounded-full shadow-sm">
                Sale
              </span>
            )}
            <button
              onClick={() => toggleWishlist(product.id)}
              className="absolute top-4 right-4 p-3 rounded-full bg-white/80 backdrop-blur-md text-[#34313A] hover:bg-white shadow-md transition-colors"
            >
              <Heart className={`w-5 h-5 ${isInWishlist(product.id) ? 'fill-rose-400 text-rose-400' : ''}`} />
            </button>
          </div>

          {product.images.length > 1 && (
            <div className="flex gap-4 overflow-x-auto pb-2">
              {product.images.map((img, idx) => (
                <button
                  key={idx}
                  onClick={() => setSelectedImage(idx)}
                  className={`relative w-24 h-32 rounded-2xl overflow-hidden border-2 transition-all shrink-0 ${
                    selectedImage === idx ? 'border-[#34313A] shadow-md scale-105' : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={img} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Product Info & Actions */}
        <div className="lg:col-span-5 space-y-6">
          <div>
            <span className="text-xs uppercase tracking-[0.2em] text-[#85808A] font-medium">
              {product.category}{product.collection ? ` · ${product.collection}` : ''}
            </span>
            <h1 className="font-serif text-3xl sm:text-4xl font-normal mt-2 text-[#34313A]">{product.name}</h1>

            {typeof product.reviewsCount === 'number' && product.reviewsCount > 0 && product.rating && (
              <div className="flex items-center gap-3 mt-3">
                <div className="flex items-center gap-1 text-amber-500 text-sm font-semibold">
                  <Star className="w-4 h-4 fill-amber-400" />
                  <span>{product.rating}</span>
                </div>
                <span className="text-stone-300">|</span>
                <span className="text-xs text-[#85808A]">{product.reviewsCount} verified reviews</span>
              </div>
            )}
          </div>

          <div className="flex items-baseline gap-3 pt-2">
            <span className="font-serif text-3xl font-medium text-[#34313A]">{formatPrice(unitPrice)}</span>
            {product.compareAtPrice && product.compareAtPrice > unitPrice && (
              <span className="text-base text-[#85808A] line-through">{formatPrice(product.compareAtPrice)}</span>
            )}
          </div>

          <p className="text-sm text-[#85808A] leading-relaxed border-t border-b border-[#F2C6D8]/30 py-4">
            {product.description}
          </p>

          {/* Color Selection */}
          <div className="space-y-3">
            <div className="flex justify-between text-xs font-semibold">
              <span className="text-[#34313A]">{t('product_color')}: <span className="font-normal text-[#85808A]">{selectedColor}</span></span>
            </div>
            <div className="flex flex-wrap gap-3">
              {product.colors.map(color => (
                <button
                  key={color}
                  onClick={() => handleSelectColor(color)}
                  className={`px-4 py-2 rounded-xl text-xs font-medium transition-all ${
                    selectedColor === color
                      ? 'bg-[#34313A] text-white shadow-sm'
                      : 'bg-white text-[#34313A] border border-[#F2C6D8] hover:bg-[#FFFCF7]'
                  }`}
                >
                  {color}
                </button>
              ))}
            </div>
          </div>

          {/* Size Selection */}
          <div className="space-y-3">
            <div className="flex justify-between text-xs font-semibold">
              <span className="text-[#34313A]">{t('product_size')}: <span className="font-normal text-[#85808A]">{selectedSize}</span></span>
              <button
                onClick={() => setIsSizeGuideOpen(true)}
                className="text-rose-500 hover:underline flex items-center gap-1 font-medium"
              >
                <Ruler className="w-3.5 h-3.5" /> {t('product_size_guide')}
              </button>
            </div>
            <div className="flex flex-wrap gap-3">
              {product.sizes.map(size => {
                const isAvailable = availableSizesForColor.has(size);
                return (
                  <button
                    key={size}
                    disabled={!isAvailable}
                    onClick={() => setSelectedSize(size)}
                    className={`min-w-12 px-3 h-12 rounded-xl text-xs font-semibold transition-all flex items-center justify-center ${
                      !isAvailable
                        ? 'bg-stone-100 text-stone-300 border border-stone-200 line-through cursor-not-allowed'
                        : selectedSize === size
                        ? 'bg-[#34313A] text-white shadow-md'
                        : 'bg-white text-[#34313A] border border-[#F2C6D8] hover:bg-[#FFFCF7]'
                    }`}
                  >
                    {size}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quantity & Add to Cart */}
          <div className="space-y-4 pt-4">
            <div className="flex items-center gap-4">
              <div className="flex items-center bg-white border border-[#F2C6D8] rounded-xl px-3 py-2">
                <button
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  className="text-[#85808A] hover:text-[#34313A]"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-8 text-center font-semibold text-sm">{quantity}</span>
                <button
                  onClick={() => setQuantity(quantity + 1)}
                  className="text-[#85808A] hover:text-[#34313A]"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                onClick={handleAddToCart}
                disabled={!selectedVariant}
                className="flex-1 py-4 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] font-semibold rounded-full shadow-lg transition-all text-center flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {selectedVariant
                  ? `${t('product_add_to_bag')} — ${formatPrice(unitPrice * quantity)}`
                  : t('product_unavailable')}
              </button>
            </div>
          </div>

          {/* Trust badges */}
          <div className="grid grid-cols-3 gap-4 pt-6 border-t border-[#F2C6D8]/30 text-center">
            <div className="space-y-1">
              <Truck className="w-5 h-5 mx-auto text-[#85808A]" />
              <p className="text-[10px] text-[#85808A]">{language === 'fr' ? 'Fait sur commande (2-5j)' : 'Made to Order (2-5 days)'}</p>
            </div>
            <div className="space-y-1">
              <ShieldCheck className="w-5 h-5 mx-auto text-[#85808A]" />
              <p className="text-[10px] text-[#85808A]">Printful Fulfillment</p>
            </div>
            <div className="space-y-1">
              <RefreshCw className="w-5 h-5 mx-auto text-[#85808A]" />
              <p className="text-[10px] text-[#85808A]">{language === 'fr' ? 'Retours sous 30 jours' : '30-Day Support'}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs for details */}
      <div className="bg-white rounded-3xl p-8 border border-[#F2C6D8]/30 shadow-xs space-y-6">
        <div className="flex gap-8 border-b border-[#F2C6D8]/40 pb-4 overflow-x-auto">
          {(['desc', 'shipping', 'care'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`font-serif text-lg font-medium pb-2 border-b-2 transition-colors whitespace-nowrap ${
                activeTab === tab ? 'border-[#34313A] text-[#34313A]' : 'border-transparent text-[#85808A] hover:text-[#34313A]'
              }`}
            >
              {tab === 'desc' ? t('product_tab_desc') : tab === 'shipping' ? t('product_tab_shipping') : t('product_tab_care')}
            </button>
          ))}
        </div>

        <div className="text-sm text-[#85808A] leading-relaxed space-y-2">
          {activeTab === 'desc' && (
            <>
              <p>{product.description}</p>
              {product.materialInfo && (
                <p className="pt-2 text-[#34313A]"><b>{language === 'fr' ? 'Matières' : 'Materials'}:</b> {product.materialInfo}</p>
              )}
            </>
          )}
          {activeTab === 'shipping' && (
            <p>
              {language === 'fr'
                ? 'Production à la demande sous 2 à 5 jours ouvrés via Printful. Délais de livraison internationaux estimés entre 4 et 10 jours ouvrés selon la destination.'
                : 'Made to order within 2–5 business days via Printful. International delivery typically arrives within 4–10 business days depending on destination.'}
            </p>
          )}
          {activeTab === 'care' && (
            <p>
              {product.careInstructions || (language === 'fr'
                ? 'Laver à froid sur l’envers avec des couleurs similaires. Cycle doux. Ne pas utiliser de javel. Séchage à l’air libre conseillé.'
                : 'Machine wash cold, inside out with similar colors. Gentle cycle. Do not bleach. Tumble dry low or hang dry for longevity.')}
            </p>
          )}
        </div>
      </div>

      {/* Genuine Reviews (Rendered ONLY if verified reviews exist in DB) */}
      {product.reviews && product.reviews.length > 0 && (
        <div className="bg-white rounded-3xl p-8 border border-[#F2C6D8]/30 shadow-xs space-y-6">
          <h3 className="font-serif text-2xl font-normal">Customer Reviews ({product.reviews.length})</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {product.reviews.map(rev => (
              <div key={rev.id} className="p-5 bg-[#FFFCF7] rounded-2xl border border-[#F2C6D8]/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm">{rev.authorName}</span>
                  <div className="flex items-center gap-0.5 text-amber-400">
                    {[...Array(rev.rating)].map((_, i) => (
                      <Star key={i} className="w-3.5 h-3.5 fill-amber-400" />
                    ))}
                  </div>
                </div>
                <p className="text-xs text-[#85808A] leading-relaxed">{rev.comment}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <div className="space-y-8 pt-8">
          <h3 className="font-serif text-2xl font-normal text-center">{t('product_related')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {relatedProducts.map(rel => (
              <div
                key={rel.id}
                onClick={() => viewProductDetail(rel.id)}
                className="group bg-white rounded-3xl overflow-hidden border border-[#F2C6D8]/30 shadow-xs cursor-pointer hover:shadow-xl transition-all flex flex-col"
              >
                <div className="aspect-[3/4] overflow-hidden bg-[#FFFCF7]">
                  <BoutiqueImage
                    src={rel.images[0]}
                    alt={rel.name}
                    fallbackLabel="KILNIE"
                    subLabel={t('product_mockup_pending')}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <div className="p-5 flex flex-col flex-1 justify-between">
                  <h4 className="font-serif font-medium text-base line-clamp-1">{rel.name}</h4>
                  <div className="flex items-center justify-between mt-3">
                    <span className="font-semibold">{formatPrice(rel.price)}</span>
                    <span className="text-xs text-rose-400 font-medium">View Item</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Size Guide Modal */}
      {isSizeGuideOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#34313A]/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-lg w-full p-8 shadow-2xl space-y-6 relative">
            <button
              onClick={() => setIsSizeGuideOpen(false)}
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-stone-100"
            >
              ✕
            </button>
            <h3 className="font-serif text-2xl font-medium">{t('product_size_guide')} (Inches)</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left text-[#85808A]">
                <thead className="bg-[#FFFCF7] text-[#34313A] uppercase font-semibold">
                  <tr>
                    <th className="px-4 py-3">Size</th>
                    <th className="px-4 py-3">Chest</th>
                    <th className="px-4 py-3">Length</th>
                    <th className="px-4 py-3">Sleeve</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  <tr><td className="px-4 py-3 font-medium text-[#34313A]">XS</td><td className="px-4 py-3">32-34</td><td className="px-4 py-3">26</td><td className="px-4 py-3">33</td></tr>
                  <tr><td className="px-4 py-3 font-medium text-[#34313A]">S</td><td className="px-4 py-3">34-36</td><td className="px-4 py-3">27</td><td className="px-4 py-3">34</td></tr>
                  <tr><td className="px-4 py-3 font-medium text-[#34313A]">M</td><td className="px-4 py-3">38-40</td><td className="px-4 py-3">28</td><td className="px-4 py-3">35</td></tr>
                  <tr><td className="px-4 py-3 font-medium text-[#34313A]">L</td><td className="px-4 py-3">42-44</td><td className="px-4 py-3">29</td><td className="px-4 py-3">36</td></tr>
                  <tr><td className="px-4 py-3 font-medium text-[#34313A]">XL</td><td className="px-4 py-3">46-48</td><td className="px-4 py-3">30</td><td className="px-4 py-3">37</td></tr>
                </tbody>
              </table>
            </div>
            <button
              onClick={() => setIsSizeGuideOpen(false)}
              className="w-full py-3 bg-[#34313A] text-white rounded-full text-sm font-medium"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
