import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { OrderRecord } from '../types';
import { Package, Search, Truck, CheckCircle2, Clock, AlertCircle, ExternalLink } from 'lucide-react';

export const TrackOrderPage: React.FC = () => {
  const { t, formatPrice, language } = useStore();
  const [orderId, setOrderId] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [order, setOrder] = useState<OrderRecord | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setOrder(null);
    setLoading(true);

    try {
      const res = await fetch(
        `/api/orders/track?orderId=${encodeURIComponent(orderId.trim())}&email=${encodeURIComponent(email.trim())}`
      );
      const data = await res.json();
      setLoading(false);
      if (!res.ok || !data.order) {
        setErrorMsg(data.error || 'Order not found.');
        return;
      }
      setOrder(data.order);
    } catch {
      setLoading(false);
      setErrorMsg('Unable to check order status right now.');
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-10">
      <div className="text-center space-y-3">
        <span className="text-xs uppercase tracking-[0.25em] text-[#85808A] font-medium">
          {t('track_eyebrow')}
        </span>
        <h1 className="font-serif text-4xl font-normal">{t('track_title')}</h1>
        <p className="text-sm text-[#85808A] max-w-lg mx-auto">
          {t('track_subtitle')}
        </p>
      </div>

      <form onSubmit={handleLookup} className="bg-white p-8 sm:p-10 rounded-3xl border border-[#F2C6D8]/40 shadow-xl space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">
              {t('track_order_id')}
            </label>
            <input
              type="text"
              required
              placeholder="e.g. KIL-8F2A1B"
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">
              {t('track_email')}
            </label>
            <input
              type="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3.5 bg-[#34313A] hover:bg-black text-white rounded-full text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Search className="w-4 h-4" /> {loading ? '...' : t('track_btn')}
        </button>

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-center gap-2.5 text-xs text-rose-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </form>

      {order && (
        <div className="bg-white p-8 rounded-3xl border border-[#F2C6D8]/40 shadow-lg space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-100 pb-4">
            <div>
              <span className="text-xs uppercase text-[#85808A]">{t('track_order_id')}</span>
              <h2 className="font-serif text-2xl font-medium">{order.orderId}</h2>
            </div>
            <div className="flex gap-2">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                order.paymentStatus === 'paid' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
              }`}>
                {order.paymentStatus === 'paid' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                {language === 'fr' ? 'Paiement' : 'Payment'}: {order.paymentStatus}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#F7DDE8] text-[#34313A]">
                <Package className="w-3.5 h-3.5" />
                {order.fulfillmentStatus}
              </span>
            </div>
          </div>

          {order.trackingNumber && (
            <div className="bg-[#FFFCF7] p-4 rounded-2xl border border-[#F2C6D8]/50 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Truck className="w-5 h-5 text-rose-400" />
                <div>
                  <p className="text-xs text-[#85808A]">{language === 'fr' ? 'Numéro de suivi' : 'Tracking Number'}</p>
                  <p className="font-semibold text-sm">{order.trackingNumber}</p>
                </div>
              </div>
              {(() => {
                try {
                  const u = order.trackingUrl ? new URL(order.trackingUrl) : null;
                  if (u && (u.protocol === 'https:' || u.protocol === 'http:')) {
                    return (
                      <a
                        href={u.toString()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#34313A] text-white rounded-full text-xs font-medium hover:bg-black"
                      >
                        {language === 'fr' ? 'Suivre le colis' : 'Track Carrier'} <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    );
                  }
                } catch {
                  return null;
                }
                return null;
              })()}
            </div>
          )}

          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase text-[#85808A]">
              {language === 'fr' ? 'Articles' : 'Items'}
            </h4>
            {order.items.map((item: any, idx: number) => (
              <div key={idx} className="flex justify-between items-center text-sm py-2 border-b border-stone-100 last:border-b-0">
                <div>
                  <p className="font-medium">{item.product_name || item.name}</p>
                  <p className="text-xs text-[#85808A]">{item.color} / {item.size} × {item.quantity}</p>
                </div>
                <span className="font-semibold">{formatPrice(Number(item.price) * Number(item.quantity))}</span>
              </div>
            ))}
          </div>

          <div className="flex justify-between pt-3 border-t border-stone-200 text-base font-medium">
            <span>{t('cart_total')}</span>
            <span className="font-serif text-xl">{formatPrice(order.totalUSD)}</span>
          </div>
        </div>
      )}
    </div>
  );
};
