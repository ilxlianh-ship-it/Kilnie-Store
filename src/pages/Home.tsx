import React, { useState, useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import { Product } from '../types';
import { Sparkles, ArrowRight, Heart, Star, ShieldCheck, Truck, RefreshCw, Award } from 'lucide-react';

export const Home: React.FC = () => {
  const { navigate, viewProductDetail, toggleWishlist, isInWishlist, formatPrice, addToCart } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/products')
      .then(res => res.json())
      .then(data => {
        setProducts(data);
        setLoading(false);
      })
      .catch(err => {
        console.error('Failed to load products:', err);
        setLoading(false);
      });
  }, []);

  const bestSellers = products.filter(p => p.isBestSeller).slice(0, 4);
  const newArrivals = products.filter(p => p.isNewArrival).slice(0, 4);

  return (
    <div className="space-y-24 pb-20">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#F7DDE8]/30 to-[#FFFCF7] pt-12 pb-20 lg:pt-20 lg:pb-32">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6 text-center lg:text-left z-10">
            <div className="inline-flex items-center gap-2 bg-[#F7DDE8] text-[#34313A] px-4 py-1.5 rounded-full text-xs font-semibold tracking-wider uppercase shadow-xs">
              <Sparkles className="w-3.5 h-3.5" /> Spring/Summer Coquette Collection
            </div>
            <h1 className="font-serif text-4xl sm:text-6xl lg:text-7xl font-normal leading-[1.1] text-[#34313A]">
              A Little More <span className="italic text-rose-400">You.</span>
            </h1>
            <p className="text-base sm:text-lg text-[#85808A] max-w-xl mx-auto lg:mx-0 leading-relaxed font-light">
              Elevate your everyday wardrobe with ethereal pastel hoodies, delicate bow embroidery, and soft luxury loungewear crafted on demand for the modern clean girl.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4 pt-4">
              <button
                onClick={() => navigate('shop')}
                className="w-full sm:w-auto px-8 py-4 bg-[#34313A] text-white hover:bg-black rounded-full text-sm font-medium transition-all shadow-lg flex items-center justify-center gap-2 group"
              >
                Shop Now <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </button>
              <button
                onClick={() => navigate('shop?filter=new')}
                className="w-full sm:w-auto px-8 py-4 bg-white border border-[#F2C6D8] text-[#34313A] hover:bg-[#FFFCF7] rounded-full text-sm font-medium transition-all shadow-xs"
              >
                Discover The Collection
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 relative">
            <div className="relative mx-auto max-w-md lg:max-w-none">
              <div className="absolute -top-6 -left-6 w-32 h-32 bg-[#F7DDE8] rounded-full filter blur-2xl opacity-60 animate-float" />
              <div className="absolute -bottom-6 -right-6 w-36 h-36 bg-[#DCEEFF] rounded-full filter blur-2xl opacity-60 animate-float" style={{ animationDelay: '2s' }} />
              
              <div className="relative rounded-3xl overflow-hidden shadow-2xl border-4 border-white">
                <img
                  src="https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&q=80&w=1000"
                  alt="Pastel fashion model"
                  className="w-full h-[450px] sm:h-[550px] object-cover hover:scale-105 transition-transform duration-700"
                />
              </div>

              {/* Floating review card */}
              <div className="absolute bottom-6 left-6 bg-white/90 backdrop-blur-md p-4 rounded-2xl shadow-xl border border-white/50 flex items-center gap-3">
                <div className="flex text-amber-400">
                  {[...Array(5)].map((_, i) => (
                    <Star key={i} className="w-4 h-4 fill-amber-400" />
                  ))}
                </div>
                <div>
                  <p className="text-xs font-semibold">4.9 / 5.0 Rating</p>
                  <p className="text-[10px] text-[#85808A]">Over 10,000 happy customers</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Categories */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <span className="text-xs uppercase tracking-[0.2em] text-[#85808A] font-medium">Curated Categories</span>
          <h2 className="font-serif text-3xl sm:text-4xl mt-2 font-normal">Explore By Mood</h2>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
          {[
            { name: 'Hoodies', image: 'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&q=80&w=800', count: '12 items' },
            { name: 'Sweatshirts', image: 'https://images.unsplash.com/photo-1578587018452-892bacefd3f2?auto=format&fit=crop&q=80&w=800', count: '8 items' },
            { name: 'Accessories', image: 'https://images.unsplash.com/photo-1535585209827-a15fcdbc4c2d?auto=format&fit=crop&q=80&w=800', count: '15 items' },
            { name: 'Lifestyle', image: 'https://images.unsplash.com/photo-1584100936595-c0654b55a2e2?auto=format&fit=crop&q=80&w=800', count: '10 items' },
          ].map(cat => (
            <div
              key={cat.name}
              onClick={() => navigate(`shop?category=${cat.name}`)}
              className="group relative rounded-3xl overflow-hidden cursor-pointer shadow-md hover:shadow-xl transition-all h-80"
            >
              <img
                src={cat.image}
                alt={cat.name}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent flex flex-col justify-end p-6 text-white">
                <h3 className="font-serif text-xl font-medium">{cat.name}</h3>
                <p className="text-xs text-stone-200 mt-1">{cat.count}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Best Sellers Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between mb-10">
          <div>
            <span className="text-xs uppercase tracking-[0.2em] text-[#85808A] font-medium">Most Loved</span>
            <h2 className="font-serif text-3xl sm:text-4xl mt-2 font-normal">Best Sellers</h2>
          </div>
          <button
            onClick={() => navigate('shop?filter=bestsellers')}
            className="hidden sm:inline-flex items-center gap-1 text-sm font-medium hover:text-rose-400 transition-colors"
          >
            View All <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="animate-pulse bg-stone-200 h-80 rounded-3xl" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {bestSellers.map(product => (
              <div
                key={product.id}
                className="group bg-white rounded-3xl overflow-hidden border border-[#F2C6D8]/30 shadow-xs hover:shadow-xl transition-all flex flex-col"
              >
                <div className="relative aspect-[3/4] overflow-hidden bg-[#FFFCF7] cursor-pointer" onClick={() => viewProductDetail(product.id)}>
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
                    className="absolute top-4 right-4 p-2.5 rounded-full bg-white/80 backdrop-blur-md text-[#34313A] hover:bg-white shadow-md transition-colors"
                    aria-label="Wishlist"
                  >
                    <Heart className={`w-4 h-4 ${isInWishlist(product.id) ? 'fill-rose-400 text-rose-400' : ''}`} />
                  </button>
                  {product.compareAtPrice && (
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
                      {product.compareAtPrice && (
                        <span className="text-xs text-[#85808A] line-through">{formatPrice(product.compareAtPrice)}</span>
                      )}
                    </div>
                    <button
                      onClick={() => addToCart(product, product.colors[0], product.sizes[0], 1)}
                      className="px-4 py-2 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full text-xs font-medium transition-colors shadow-xs"
                    >
                      + Add
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Editorial Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative rounded-3xl overflow-hidden bg-[#F7DDE8] py-20 px-8 sm:px-16 flex flex-col md:flex-row items-center justify-between gap-10 shadow-xl">
          <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#34313A_1px,transparent_1px)] [background-size:16px_16px]" />
          
          <div className="relative z-10 max-w-xl space-y-4">
            <span className="text-xs uppercase tracking-[0.25em] font-semibold bg-white/80 px-3.5 py-1.5 rounded-full text-[#34313A]">
              Sustainable On-Demand
            </span>
            <h2 className="font-serif text-3xl sm:text-5xl font-normal leading-tight">
              Made Exclusively For You, With Zero Waste.
            </h2>
            <p className="text-sm sm:text-base text-[#34313A]/80 leading-relaxed">
              Every Pastel Dream garment is produced on demand upon order confirmation, reducing overproduction while delivering premium luxury quality to your doorstep anywhere in the world.
            </p>
            <button
              onClick={() => navigate('about')}
              className="inline-flex items-center gap-2 px-8 py-3.5 bg-[#34313A] text-white rounded-full text-sm font-medium hover:bg-black transition-colors shadow-md"
            >
              Our Story <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="relative z-10 w-full md:w-80 h-80 rounded-2xl overflow-hidden shadow-2xl border-4 border-white">
            <img
              src="https://images.unsplash.com/photo-1578587018452-892bacefd3f2?auto=format&fit=crop&q=80&w=800"
              alt="Editorial fashion"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Why Shop With Us */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {[
            { icon: Truck, title: 'Global Delivery', desc: 'Fast and reliable international shipping with real-time tracking.' },
            { icon: ShieldCheck, title: 'Secure Checkout', desc: 'Encrypted payments via trusted global gateways.' },
            { icon: RefreshCw, title: 'Easy Returns', desc: 'Hassle-free 30-day return policy for peace of mind.' },
            { icon: Award, title: 'Soft Luxury', desc: 'Premium organic fabrics and exquisite custom embroidery.' },
          ].map((item, idx) => {
            const Icon = item.icon;
            return (
              <div key={idx} className="bg-white p-8 rounded-3xl border border-[#F2C6D8]/30 shadow-xs flex flex-col items-center text-center space-y-4">
                <div className="w-14 h-14 rounded-full bg-[#F7DDE8]/50 flex items-center justify-center text-[#34313A]">
                  <Icon className="w-6 h-6" />
                </div>
                <h3 className="font-serif text-lg font-medium">{item.title}</h3>
                <p className="text-xs text-[#85808A] leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
