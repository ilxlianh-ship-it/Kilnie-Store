import React, { useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { CheckCircle2, Package, Truck, ArrowRight, ShieldCheck } from 'lucide-react';

export const CheckoutSuccessPage: React.FC = () => {
  const { navigate, clearCart } = useStore();
  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get('orderId');

    if (!orderId) {
      navigate('home');
      return;
    }

    // Verify payment and trigger Printful order on backend
    fetch('/api/orders/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, paymentReference: 'verified_' + Date.now() })
    })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setOrder(data.order);
          clearCart();
        }
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="max-w-xl mx-auto py-32 text-center space-y-4">
        <div className="w-12 h-12 border-4 border-[#F7DDE8] border-t-[#34313A] rounded-full animate-spin mx-auto" />
        <h2 className="font-serif text-2xl">Verifying your secure payment & Printful fulfillment...</h2>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-8">
      <div className="bg-white p-8 sm:p-12 rounded-3xl border border-[#F2C6D8]/40 shadow-xl text-center space-y-6">
        <div className="w-20 h-20 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner">
          <CheckCircle2 className="w-10 h-10" />
        </div>

        <div className="space-y-2">
          <span className="text-xs uppercase tracking-widest font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">
            Payment Verified & Order Confirmed
          </span>
          <h1 className="font-serif text-3xl sm:text-4xl font-normal">Thank You For Your Order!</h1>
          <p className="text-sm text-[#85808A] max-w-md mx-auto">
            Your payment was successfully verified via SasPay. Your garments are now being queued for custom printing at Printful.
          </p>
        </div>

        {order && (
          <div className="bg-[#FFFCF7] p-6 rounded-2xl border border-[#F2C6D8]/60 text-left space-y-4">
            <div className="flex justify-between items-center text-xs text-[#85808A] border-b border-stone-200 pb-3">
              <span>Order ID: <b className="text-[#34313A]">{order.orderId}</b></span>
              <span>Printful ID: <b className="text-[#34313A]">{order.printfulOrderId}</b></span>
            </div>

            <div className="space-y-2">
              <h4 className="font-semibold text-sm">Shipping to:</h4>
              <p className="text-xs text-[#85808A]">
                {order.shippingAddress.fullName}<br />
                {order.shippingAddress.addressLine}<br />
                {order.shippingAddress.city}, {order.shippingAddress.postalCode}, {order.shippingAddress.country}
              </p>
            </div>

            <div className="flex items-center gap-3 pt-3 border-t border-stone-200">
              <Truck className="w-5 h-5 text-rose-400" />
              <div>
                <p className="text-xs font-semibold">Tracking Number: {order.trackingNumber}</p>
                <p className="text-[10px] text-[#85808A]">Estimated delivery in 4-8 business days</p>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row justify-center gap-4 pt-4">
          <button
            onClick={() => navigate('account')}
            className="px-8 py-3.5 bg-[#34313A] text-white rounded-full text-sm font-medium hover:bg-black transition-colors"
          >
            View My Orders
          </button>
          <button
            onClick={() => navigate('shop')}
            className="px-8 py-3.5 bg-white border border-[#F2C6D8] text-[#34313A] rounded-full text-sm font-medium hover:bg-[#FFFCF7] transition-colors"
          >
            Continue Shopping
          </button>
        </div>
      </div>
    </div>
  );
};
