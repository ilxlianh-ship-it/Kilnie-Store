import React, { useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { XCircle, ArrowLeft, ShoppingBag, ShieldAlert } from 'lucide-react';

export const CheckoutFailedPage: React.FC = () => {
  const { navigate, language } = useStore();
  const [statusLabel, setStatusLabel] = useState<'cancelled' | 'failed'>('failed');
  const [detailMessage, setDetailMessage] = useState('');
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('sessionId');
    const orderId = params.get('orderId');
    const reason = params.get('reason');
    const errParam = params.get('error');

    if (reason === 'cancelled') {
      setStatusLabel('cancelled');
    }
    if (errParam) {
      setDetailMessage(errParam);
    }

    const lookupId = sessionId || orderId;
    if (!lookupId) {
      setChecking(false);
      return;
    }

    // Re-check session status server-side (in case payment completed concurrently via webhook)
    fetch(`/api/checkout/session/${encodeURIComponent(lookupId)}`)
      .then(async res => {
        if (!res.ok) return null;
        return res.json();
      })
      .then(data => {
        const s = data?.session;
        if (s?.status === 'completed') {
          const qs = orderId
            ? `orderId=${encodeURIComponent(orderId)}`
            : `sessionId=${encodeURIComponent(lookupId)}`;
          navigate(`checkout-success?${qs}`);
          return;
        }
        if (s?.status === 'cancelled') {
          setStatusLabel('cancelled');
        }
        setChecking(false);
      })
      .catch(() => setChecking(false));
  }, []);

  if (checking) {
    return (
      <div className="max-w-xl mx-auto py-32 text-center space-y-4">
        <div className="w-12 h-12 border-4 border-[#F7DDE8] border-t-[#34313A] rounded-full animate-spin mx-auto" />
        <h2 className="font-serif text-2xl">
          {language === 'fr' ? 'Vérification de votre session...' : 'Checking payment status...'}
        </h2>
      </div>
    );
  }

  const isCancelled = statusLabel === 'cancelled';

  return (
    <div className="max-w-2xl mx-auto px-4 py-16">
      <div className="bg-white p-8 sm:p-12 rounded-3xl border border-[#F2C6D8]/40 shadow-xl text-center space-y-6">
        <div className="w-20 h-20 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
          {isCancelled ? <ShieldAlert className="w-10 h-10" /> : <XCircle className="w-10 h-10" />}
        </div>

        <div className="space-y-2">
          <span className="inline-block text-xs uppercase tracking-widest font-semibold px-3 py-1 rounded-full bg-rose-50 text-rose-700">
            {isCancelled
              ? (language === 'fr' ? 'Paiement annulé' : 'Payment Cancelled')
              : (language === 'fr' ? 'Paiement échoué' : 'Payment Failed')}
          </span>
          <h1 className="font-serif text-3xl sm:text-4xl font-normal text-[#34313A]">
            {isCancelled
              ? (language === 'fr' ? 'Votre paiement a été annulé' : 'Your Payment Was Cancelled')
              : (language === 'fr' ? 'Le paiement n’a pas pu aboutir' : 'Payment Could Not Be Completed')}
          </h1>
          <p className="text-sm text-[#85808A] max-w-md mx-auto leading-relaxed">
            {detailMessage ||
              (isCancelled
                ? (language === 'fr'
                    ? 'Aucun montant n’a été débité et votre panier a été conservé. Aucune commande n’a été envoyée à Printful.'
                    : 'No charge was completed and your shopping bag items are safely saved. No fulfillment was submitted to Printful.')
                : (language === 'fr'
                    ? 'La transaction n’a pas été confirmée par SasPay. Aucune commande Printful n’a été envoyée.'
                    : 'Your transaction was not confirmed by SasPay. No Printful fulfillment was submitted.'))}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row justify-center gap-4 pt-4">
          <button
            onClick={() => navigate('checkout')}
            className="inline-flex items-center justify-center gap-2 px-8 py-3.5 bg-[#34313A] text-white rounded-full text-sm font-medium hover:bg-black transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            {language === 'fr' ? 'Réessayer le paiement' : 'Return to Checkout'}
          </button>
          <button
            onClick={() => navigate('cart')}
            className="inline-flex items-center justify-center gap-2 px-8 py-3.5 bg-white border border-[#F2C6D8] text-[#34313A] rounded-full text-sm font-medium hover:bg-[#FFFCF7] transition-colors"
          >
            <ShoppingBag className="w-4 h-4" />
            {language === 'fr' ? 'Voir mon panier' : 'View Shopping Bag'}
          </button>
        </div>
      </div>
    </div>
  );
};
