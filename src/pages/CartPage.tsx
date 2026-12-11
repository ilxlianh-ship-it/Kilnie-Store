import React, { useState, useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import { BoutiqueImage } from '../components/BoutiqueImage';
import { Trash2, Plus, Minus, ArrowRight, ShoppingBag, Tag } from 'lucide-react';

export const CartPage: React.FC = () => {
  const {
    cart,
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
    fetch('/api/cart/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: cart, currency, discountCode: appliedDiscount })
    })
      .then(res => res.json())
      .then(data => setCalc(data))
      .catch(err => console.error(err));
  }, [cart, currency, appliedDiscount]);

  if (cart.length === 0) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-24 text-center space-y-6">
        <div className="w-20 h-20 mx-auto bg-[#F7DDE8] rounded-full flex items-center justify-center text-[#34313A]">
          <ShoppingBag className="w-10 h-10" />
        </div>
        <h1 className="font-serif text-3xl font-normal">{t('cart_empty')}</h1>
        <p className="text-sm text-[#85808A] max-w-md mx-auto">
          {t('cart_empty_desc')}
        </p>
        <button
          onClick={() => navigate('shop')}
          className="px-8 py-3.5 bg-[#34313A] text-white rounded-full text-sm font-medium hover:bg-black transition-colors"
        >
          {t('cart_start_shopping')}
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <h1 className="font-serif text-3xl sm:text-4xl font-normal">
        {t('cart_title')} ({cart.reduce((s, i) => s + i.quantity, 0)})
      </h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
        <div className="lg:col-span-8 space-y-4">
          {cart.map((item, idx) => (
            <div
              key={`${item.productId}-${item.color}-${item.size}-${idx}`}
              className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-6 bg-white rounded-3xl border border-[#F2C6D8]/30 shadow-xs"
            >
              <div className="flex items-center gap-4">
                <BoutiqueImage
                  src={item.product.images[0]}
                  alt={item.product.name}
                  fallbackLabel="KILNIE"
                  compact
                  className="w-24 h-28 object-cover rounded-2xl bg-[#FFFCF7] shrink-0"
                  placeholderClassName="w-24 h-28 rounded-2xl border border-[#F2C6D8]/30 shrink-0"
                />
                <div>
                  <h3 className="font-serif font-medium text-lg">{item.product.name}</h3>
                  <p className="text-xs text-[#85808A] mt-1">
                    {t('product_color')}: <span className="font-medium text-[#34313A]">{item.color}</span> | {t('product_size')}: <span className="font-medium text-[#34313A]">{item.size}</span>
                  </p>
                  <p className="font-semibold text-base mt-2">{formatPrice(item.product.price)}</p>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-6 pt-4 sm:pt-0 border-t sm:border-t-0 border-stone-100">
                <div className="flex items-center gap-2 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl px-3 py-1.5">
                  <button
                    onClick={() => updateQuantity(item.productId, item.color, item.size, item.quantity - 1)}
                    className="text-[#85808A] hover:text-[#34313A]"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-6 text-center font-semibold text-sm">{item.quantity}</span>
                  <button
                    onClick={() => updateQuantity(item.productId, item.color, item.size, item.quantity + 1)}
                    className="text-[#85808A] hover:text-[#34313A]"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <button
                  onClick={() => removeFromCart(item.productId, item.color, item.size)}
                  className="text-rose-400 hover:text-rose-600 p-2"
                  title="Remove item"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-4">
          <div className="bg-white p-8 rounded-3xl border border-[#F2C6D8]/40 shadow-lg space-y-6 sticky top-28">
            <h3 className="font-serif text-xl font-medium">Order Summary</h3>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Tag className="absolute left-3.5 top-3 w-4 h-4 text-[#85808A]" />
                <input
                  type="text"
                  placeholder="Promo code (KILNIE10)"
                  value={discountCode}
                  onChange={(e) => setDiscountCode(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-xs uppercase focus:outline-none focus:border-[#34313A]"
                />
              </div>
              <button
                onClick={() => applyDiscount(discountCode)}
                className="px-4 py-2.5 bg-[#F7DDE8] text-[#34313A] rounded-xl text-xs font-semibold hover:bg-[#F2C6D8] transition-colors"
              >
                Apply
              </button>
            </div>

            {appliedDiscount && (
              <div className="flex items-center justify-between text-xs text-emerald-600 bg-emerald-50 px-3 py-2 rounded-xl">
                <span>Promo code: <b>{appliedDiscount}</b></span>
                <button onClick={() => setAppliedDiscount('')} className="underline">Remove</button>
              </div>
            )}

            <div className="space-y-3 text-sm text-[#85808A] border-t border-stone-100 pt-4">
              <div className="flex justify-between">
                <span>{t('cart_subtotal')}</span>
                <span className="font-medium text-[#34313A]">{formatPrice(calc.subtotalUSD || 0)}</span>
              </div>
              {calc.discountUSD > 0 && (
                <div className="flex justify-between text-emerald-600 font-medium">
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
              <div className="flex justify-between pt-4 border-t border-stone-100 text-lg font-medium text-[#34313A]">
                <span>{t('cart_total')}</span>
                <span className="font-serif text-2xl font-normal">{formatPrice(calc.totalUSD || calc.subtotalUSD)}</span>
              </div>
            </div>

            <button
              onClick={() => navigate('checkout')}
              className="w-full py-4 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] font-semibold rounded-full shadow-md transition-colors flex items-center justify-center gap-2"
            >
              {t('cart_checkout')} <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
