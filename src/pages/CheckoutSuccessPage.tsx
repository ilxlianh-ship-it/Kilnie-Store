import React, { useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { CheckCircle2, Truck, Clock, XCircle, RefreshCw } from 'lucide-react';

export const CheckoutSuccessPage: React.FC = () => {
  const { navigate, clearCart, language } = useStore();
  const [order, setOrder] = useState<any>(null);
  const [sessionInfo, setSessionInfo] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [rechecking, setRechecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const verifyPaymentSession = async (params: {
    orderId: string | null;
    sessionId: string | null;
    reference: string | null;
    paymentId: string | null;
  }) => {
    try {
      const res = await fetch('/api/payments/saspay/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params)
      });
      const data = await res.json();

      if (!res.ok && !data.session && !data.order) {
        throw new Error(data.error || 'Unable to verify payment status.');
      }

      if (data.status === 'failed' || data.status === 'cancelled') {
        const reasonParam = data.status === 'cancelled' ? 'cancelled' : 'failed';
        const sidParam = params.sessionId ? `sessionId=${encodeURIComponent(params.sessionId)}&` : '';
        const oidParam = params.orderId ? `orderId=${encodeURIComponent(params.orderId)}&` : '';
        navigate(`checkout-failed?${oidParam}${sidParam}reason=${reasonParam}`);
        return;
      }

      setSessionInfo(data.session || null);
      setOrder(data.order || null);
      if (data.verified && data.order?.paymentStatus === 'paid') {
        clearCart();
      }
      setLoading(false);
      setRechecking(false);
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to verify payment status');
      setLoading(false);
      setRechecking(false);
    }
  };

  const getUrlLookupParams = () => {
    const params = new URLSearchParams(window.location.search);
    return {
      orderId: params.get('orderId'),
      sessionId: params.get('sessionId'),
      reference: params.get('reference'),
      paymentId: params.get('payment_id') || params.get('transaction_id') || params.get('paymentId')
    };
  };

  useEffect(() => {
    const lookup = getUrlLookupParams();
    if (!lookup.orderId && !lookup.sessionId && !lookup.reference && !lookup.paymentId) {
      navigate('home');
      return;
    }
    verifyPaymentSession(lookup);
  }, []);

  const handleManualRecheck = () => {
    setRechecking(true);
    verifyPaymentSession(getUrlLookupParams());
  };

  if (loading) {
    return (
      <div className="max-w-xl mx-auto py-32 text-center space-y-4">
        <div className="w-12 h-12 border-4 border-[#F7DDE8] border-t-[#34313A] rounded-full animate-spin mx-auto" />
        <h2 className="font-serif text-2xl">
          {language === 'fr' ? 'Vérification sécurisée SasPay...' : 'Verifying your SasPay payment securely...'}
        </h2>
      </div>
    );
  }

  if (errorMsg || (!order && !sessionInfo)) {
    return (
      <div className="max-w-xl mx-auto py-24 text-center space-y-4">
        <XCircle className="w-12 h-12 text-rose-500 mx-auto" />
        <h2 className="font-serif text-2xl">{errorMsg || 'Order not found'}</h2>
        <button
          onClick={() => navigate('shop')}
          className="px-6 py-3 bg-[#34313A] text-white rounded-full text-sm font-medium"
        >
          {language === 'fr' ? 'Retour à la boutique' : 'Return to Shop'}
        </button>
      </div>
    );
  }

  const isPaid = order?.paymentStatus === 'paid';

  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-8">
      <div className="bg-white p-8 sm:p-12 rounded-3xl border border-[#F2C6D8]/40 shadow-xl text-center space-y-6">
        <div className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto shadow-inner ${
          isPaid ? 'bg-emerald-100 text-emerald-600' : 'bg-amber-100 text-amber-600'
        }`}>
          {isPaid ? <CheckCircle2 className="w-10 h-10" /> : <Clock className="w-10 h-10" />}
        </div>

        <div className="space-y-2">
          <span className={`inline-block text-xs uppercase tracking-widest font-semibold px-3 py-1 rounded-full ${
            isPaid ? 'text-emerald-700 bg-emerald-50' : 'text-amber-700 bg-amber-50'
          }`}>
            {isPaid
              ? (language === 'fr' ? 'Paiement SasPay vérifié & confirmé' : 'SasPay Payment Verified & Confirmed')
              : (language === 'fr' ? 'Confirmation en attente' : 'Awaiting SasPay Confirmation')}
          </span>
          <h1 className="font-serif text-3xl sm:text-4xl font-normal">
            {isPaid
              ? (language === 'fr' ? 'Merci pour votre commande !' : 'Thank You For Your Order!')
              : (language === 'fr' ? 'Vérification du paiement en cours' : 'Confirming Your Payment')}
          </h1>
          <p className="text-sm text-[#85808A] max-w-md mx-auto">
            {isPaid
              ? (language === 'fr'
                  ? 'Votre paiement a été vérifié auprès de SasPay. Votre commande KILNIE est confirmée et transmise à Printful.'
                  : 'Your payment has been verified server-side with SasPay. Your KILNIE order is confirmed and dispatched to Printful.')
              : (language === 'fr'
                  ? 'Votre commande sera transmise à Printful automatiquement dès que SasPay confirmera la transaction.'
                  : 'Your order will be dispatched to Printful automatically as soon as SasPay confirms the transaction.')}
          </p>
        </div>

        <div className="bg-[#FFFCF7] p-6 rounded-2xl border border-[#F2C6D8]/60 text-left space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-2 text-xs text-[#85808A] border-b border-stone-200 pb-3">
            {order?.orderId ? (
              <span>Order ID: <b className="text-[#34313A]">{order.orderId}</b></span>
            ) : (
              <span>Checkout Session: <b className="text-[#34313A]">{sessionInfo?.sessionId}</b></span>
            )}
            {sessionInfo?.paymentReference && (
              <span>Reference: <b className="text-[#34313A]">{sessionInfo.paymentReference}</b></span>
            )}
            {order?.printfulOrderId && (
              <span>Printful ID: <b className="text-[#34313A]">{order.printfulOrderId}</b></span>
            )}
          </div>

          {order?.shippingAddress && (
            <div className="space-y-1 text-xs text-[#85808A]">
              <h4 className="font-semibold text-sm text-[#34313A]">Destination</h4>
              <p>{order.shippingAddress.city}, {order.shippingAddress.country}</p>
            </div>
          )}

          {order?.trackingNumber && (
            <div className="flex items-center gap-3 pt-3 border-t border-stone-200">
              <Truck className="w-5 h-5 text-rose-400" />
              <p className="text-xs font-semibold">Tracking Number: {order.trackingNumber}</p>
            </div>
          )}
        </div>

        {!isPaid && (
          <div className="pt-2">
            <button
              onClick={handleManualRecheck}
              disabled={rechecking}
              className="inline-flex items-center gap-2 px-6 py-3 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${rechecking ? 'animate-spin' : ''}`} />
              {language === 'fr' ? 'Actualiser le statut' : 'Re-check Payment Status'}
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row justify-center gap-4 pt-4">
          {isPaid && (
            <button
              onClick={() => navigate('track-order')}
              className="px-8 py-3.5 bg-[#34313A] text-white rounded-full text-sm font-medium hover:bg-black transition-colors"
            >
              {language === 'fr' ? 'Suivre ma commande' : 'Track My Order'}
            </button>
          )}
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
