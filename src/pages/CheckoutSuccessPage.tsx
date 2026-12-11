import React, { useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { CheckCircle2, Truck, Clock, XCircle } from 'lucide-react';

export const CheckoutSuccessPage: React.FC = () => {
  const { navigate, clearCart, language } = useStore();
  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get('orderId');
    const reference = params.get('reference') || orderId;

    if (!orderId) {
      navigate('home');
      return;
    }

    // Verify server-side with SasPay before trusting return redirect
    fetch('/api/payments/saspay/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, reference })
    })
      .then(async res => {
        const data = await res.json();
        if (!res.ok && !data.order) {
          // Fallback to read-only order status lookup
          const ordRes = await fetch(`/api/orders/${encodeURIComponent(orderId)}`);
          const ordData = await ordRes.json();
          if (!ordRes.ok) throw new Error(ordData.error || 'Order not found');
          return ordData;
        }
        return data;
      })
      .then(data => {
        setOrder(data.order);
        if (data.order?.paymentStatus === 'paid') {
          clearCart();
        }
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setErrorMsg(err.message || 'Unable to verify order status');
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="max-w-xl mx-auto py-32 text-center space-y-4">
        <div className="w-12 h-12 border-4 border-[#F7DDE8] border-t-[#34313A] rounded-full animate-spin mx-auto" />
        <h2 className="font-serif text-2xl">
          {language === 'fr' ? 'Vérification sécurisée du paiement...' : 'Verifying your payment securely...'}
        </h2>
      </div>
    );
  }

  if (errorMsg || !order) {
    return (
      <div className="max-w-xl mx-auto py-24 text-center space-y-4">
        <h2 className="font-serif text-2xl">{errorMsg || 'Order not found'}</h2>
        <button
          onClick={() => navigate('shop')}
          className="px-6 py-3 bg-[#34313A] text-white rounded-full text-sm font-medium"
        >
          Return to Shop
        </button>
      </div>
    );
  }

  const isPaid = order.paymentStatus === 'paid';
  const isFailed = order.paymentStatus === 'failed' || order.paymentStatus === 'cancelled';

  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-8">
      <div className="bg-white p-8 sm:p-12 rounded-3xl border border-[#F2C6D8]/40 shadow-xl text-center space-y-6">
        <div className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto shadow-inner ${
          isPaid ? 'bg-emerald-100 text-emerald-600' : isFailed ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-600'
        }`}>
          {isPaid ? <CheckCircle2 className="w-10 h-10" /> : isFailed ? <XCircle className="w-10 h-10" /> : <Clock className="w-10 h-10" />}
        </div>

        <div className="space-y-2">
          <span className={`text-xs uppercase tracking-widest font-semibold px-3 py-1 rounded-full ${
            isPaid ? 'text-emerald-700 bg-emerald-50' : isFailed ? 'text-rose-700 bg-rose-50' : 'text-amber-700 bg-amber-50'
          }`}>
            {isPaid
              ? (language === 'fr' ? 'Paiement vérifié & commande confirmée' : 'Payment Verified & Order Confirmed')
              : `Status: ${order.paymentStatus}`}
          </span>
          <h1 className="font-serif text-3xl sm:text-4xl font-normal">
            {isPaid
              ? (language === 'fr' ? 'Merci pour votre commande !' : 'Thank You For Your Order!')
              : isFailed
              ? (language === 'fr' ? 'Paiement non finalisé' : 'Payment Not Completed')
              : (language === 'fr' ? 'Commande en attente de vérification' : 'Order Awaiting Payment Verification')}
          </h1>
          <p className="text-sm text-[#85808A] max-w-md mx-auto">
            {isPaid
              ? (language === 'fr'
                  ? 'Votre paiement est vérifié et vos articles KILNIE ont été transmis pour confection.'
                  : 'Your payment is verified and your KILNIE garments have been sent to Printful fulfillment.')
              : isFailed
              ? (language === 'fr'
                  ? 'Aucun débit n’a été validé. Vous pouvez retourner au panier pour réessayer.'
                  : 'No completed payment was detected. You may return to checkout to try again.')
              : (language === 'fr'
                  ? 'Votre commande sera transmise automatiquement dès confirmation par SasPay.'
                  : 'Your order will dispatch to Printful automatically once SasPay confirms payment.')}
          </p>
        </div>

        <div className="bg-[#FFFCF7] p-6 rounded-2xl border border-[#F2C6D8]/60 text-left space-y-4">
          <div className="flex justify-between items-center text-xs text-[#85808A] border-b border-stone-200 pb-3">
            <span>Order ID: <b className="text-[#34313A]">{order.orderId}</b></span>
            {order.printfulOrderId && (
              <span>Printful ID: <b className="text-[#34313A]">{order.printfulOrderId}</b></span>
            )}
          </div>

          {order.shippingAddress && (
            <div className="space-y-1 text-xs text-[#85808A]">
              <h4 className="font-semibold text-sm text-[#34313A]">Destination</h4>
              <p>{order.shippingAddress.city}, {order.shippingAddress.country}</p>
            </div>
          )}

          {order.trackingNumber && (
            <div className="flex items-center gap-3 pt-3 border-t border-stone-200">
              <Truck className="w-5 h-5 text-rose-400" />
              <p className="text-xs font-semibold">Tracking Number: {order.trackingNumber}</p>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row justify-center gap-4 pt-4">
          <button
            onClick={() => navigate('track-order')}
            className="px-8 py-3.5 bg-[#34313A] text-white rounded-full text-sm font-medium hover:bg-black transition-colors"
          >
            {language === 'fr' ? 'Suivre ma commande' : 'Track My Order'}
          </button>
          <button
            onClick={() => navigate('shop')}
            className="px-8 py-3.5 bg-white border border-[#F2C6D8] text-[#34313A] rounded-full text-sm font-medium hover:bg-[#FFFCF7] transition-colors"
          >
            {language === 'fr' ? 'Continuer mes achats' : 'Continue Shopping'}
          </button>
        </div>
      </div>
    </div>
  );
};
