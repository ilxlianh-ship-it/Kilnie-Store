import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useStore } from '../context/StoreContext';
import { BoutiqueImage } from './BoutiqueImage';
import { X, Trash2, Plus, Minus, ShoppingBag, ArrowRight, Tag } from 'lucide-react';

export const CartDrawer: React.FC = () => {
  const {
    cart,
    isCartOpen,
    setIsCartOpen,
    removeFromCart,
    updateQuantity,
    formatPrice,
    currency,
    navigate,
    discountCode,
    setDiscountCode,
    appliedDiscount,
    setAppliedDiscount,
    applyDiscount,
    t
  } = useStore();

  const [calc, setCalc] = useState<{
    subtotalUSD: number;
    discountUSD: number;
    shippingUSD: number;
    shippingEstimated?: boolean;
    taxUSD: number;
    totalUSD: number;
  }>({ subtotalUSD: 0, discountUSD: 0, shippingUSD: 0, taxUSD: 0, totalUSD: 0 });

  useEffect(() => {
    if (isCartOpen) {
      fetch('/api/cart/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: cart, currency, discountCode: appliedDiscount })
      })
        .then(res => res.json())
        .then(data => setCalc(data))
        .catch(err => console.error('Cart calculation error:', err));
    }
  }, [cart, currency, appliedDiscount, isCartOpen]);

  return (
    <AnimatePresence>
      {isCartOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-[#34313A]/40 backdrop-blur-xs"
            onClick={() => setIsCartOpen(false)}
          />

          <div className="absolute inset-y-0 right-0 max-w-full flex pl-10">
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 260 }}
              className="w-screen max-w-md bg-[#FFFCF7] shadow-2xl flex flex-col"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-5 border-b border-[#F2C6D8]/40">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-[#34313A]" />
                  <h2 className="font-serif text-xl font-medium">{t('cart_title')}</h2>
                  <span className="ml-2 text-xs bg-[#F7DDE8] px-2.5 py-0.5 rounded-full font-medium">
                    {cart.reduce((s, i) => s + i.quantity, 0)}
                  </span>
                </div>
                <button
                  onClick={() => setIsCartOpen(false)}
                  className="p-2 rounded-full hover:bg-[#F7DDE8]/50 transition-colors"
                  aria-label="Close cart"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Cart Items List */}
              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                {cart.length === 0 ? (
                  <div className="text-center py-16 space-y-4">
                    <div className="w-16 h-16 mx-auto bg-[#F7DDE8]/40 rounded-full flex items-center justify-center text-[#85808A]">
                      <ShoppingBag className="w-8 h-8" />
                    </div>
                    <h3 className="font-serif text-lg">{t('cart_empty')}</h3>
                    <p className="text-sm text-[#85808A] max-w-xs mx-auto">
                      {t('cart_empty_desc')}
                    </p>
                    <button
                      onClick={() => {
                        setIsCartOpen(false);
                        navigate('shop');
                      }}
                      className="mt-2 inline-flex items-center gap-2 px-6 py-3 bg-[#34313A] text-white rounded-full text-sm font-medium hover:bg-black transition-colors"
                    >
                      {t('cart_start_shopping')} <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  cart.map((item, idx) => (
                    <div
                      key={`${item.productId}-${item.color}-${item.size}-${idx}`}
                      className="flex gap-4 p-4 bg-white rounded-2xl border border-[#F2C6D8]/30 shadow-xs"
                    >
                      <BoutiqueImage
                        src={item.product.images[0]}
                        alt={item.product.name}
                        fallbackLabel="KILNIE"
                        compact
                        className="w-20 h-24 object-cover rounded-xl bg-[#FFFCF7] shrink-0"
                        placeholderClassName="w-20 h-24 rounded-xl border border-[#F2C6D8]/30 shrink-0"
                      />
                      <div className="flex-1 flex flex-col justify-between">
                        <div>
                          <h4 className="font-medium text-sm line-clamp-1">{item.product.name}</h4>
                          <p className="text-xs text-[#85808A] mt-0.5">
                            {t('product_color')}: {item.color} | {t('product_size')}: {item.size}
                          </p>
                        </div>

                        <div className="flex items-center justify-between mt-2">
                          <span className="font-semibold text-sm">
                            {formatPrice(item.product.price)}
                          </span>

                          <div className="flex items-center gap-2 bg-[#FFFCF7] border border-[#F2C6D8]/50 rounded-lg px-2 py-1">
                            <button
                              onClick={() => updateQuantity(item.productId, item.color, item.size, item.quantity - 1)}
                              className="text-[#85808A] hover:text-[#34313A]"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-xs font-medium w-4 text-center">{item.quantity}</span>
                            <button
                              onClick={() => updateQuantity(item.productId, item.color, item.size, item.quantity + 1)}
                              className="text-[#85808A] hover:text-[#34313A]"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <button
                            onClick={() => removeFromCart(item.productId, item.color, item.size)}
                            className="text-rose-400 hover:text-rose-600 p-1"
                            title="Remove"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Footer & Checkout */}
              {cart.length > 0 && (
                <div className="border-t border-[#F2C6D8]/40 p-6 bg-white space-y-4">
                  {/* Promo code */}
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Tag className="absolute left-3 top-2.5 w-4 h-4 text-[#85808A]" />
                      <input
                        type="text"
                        placeholder="Promo code (e.g. KILNIE10)"
                        value={discountCode}
                        onChange={(e) => setDiscountCode(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 bg-[#FFFCF7] border border-[#F2C6D8]/60 rounded-xl text-xs uppercase focus:outline-none focus:border-[#34313A]"
                      />
                    </div>
                    <button
                      onClick={() => applyDiscount(discountCode)}
                      className="px-4 py-2 bg-[#F2C6D8]/40 text-[#34313A] rounded-xl text-xs font-medium hover:bg-[#F2C6D8] transition-colors"
                    >
                      Apply
                    </button>
                  </div>

                  {appliedDiscount && (
                    <div className="flex items-center justify-between text-xs text-emerald-600 bg-emerald-50 px-3 py-1.5 rounded-lg">
                      <span>Code: {appliedDiscount}</span>
                      <button onClick={() => setAppliedDiscount('')} className="underline font-medium">Remove</button>
                    </div>
                  )}

                  {/* Summary lines */}
                  <div className="space-y-1.5 text-sm text-[#85808A]">
                    <div className="flex justify-between">
                      <span>{t('cart_subtotal')}</span>
                      <span className="font-medium text-[#34313A]">{formatPrice(calc.subtotalUSD || 0)}</span>
                    </div>
                    {calc.discountUSD > 0 && (
                      <div className="flex justify-between text-emerald-600">
                        <span>{t('cart_discount')}</span>
                        <span>-{formatPrice(calc.discountUSD)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>{t('cart_shipping')}</span>
                      <span className="font-medium text-[#34313A]">
                        {calc.shippingEstimated
                          ? (calc.shippingUSD === 0 ? t('cart_shipping_free') : formatPrice(calc.shippingUSD))
                          : t('cart_shipping_calc')}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-stone-100 text-base font-medium text-[#34313A]">
                      <span>{t('cart_total')}</span>
                      <span className="font-serif text-xl">{formatPrice(calc.totalUSD || calc.subtotalUSD)}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <button
                      onClick={() => {
                        setIsCartOpen(false);
                        navigate('cart');
                      }}
                      className="w-full py-3 border border-[#34313A] text-[#34313A] rounded-full text-sm font-medium hover:bg-[#FFFCF7] transition-colors text-center"
                    >
                      {t('cart_view_bag')}
                    </button>
                    <button
                      onClick={() => {
                        setIsCartOpen(false);
                        navigate('checkout');
                      }}
                      className="w-full py-3 bg-[#F7DDE8] text-[#34313A] hover:bg-[#F2C6D8] rounded-full text-sm font-medium transition-colors text-center shadow-xs flex items-center justify-center gap-2"
                    >
                      {t('cart_checkout')} <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
};
