import React, { useState, useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import { ShieldCheck, Lock, ArrowRight, CreditCard } from 'lucide-react';

export const CheckoutPage: React.FC = () => {
  const { cart, currency, formatPrice, navigate, appliedDiscount, currentUser, showToast } = useStore();

  const [email, setEmail] = useState(currentUser?.email || '');
  const [firstName, setFirstName] = useState(currentUser?.firstName || '');
  const [lastName, setLastName] = useState(currentUser?.lastName || '');
  const [addressLine, setAddressLine] = useState(currentUser?.addresses[0]?.addressLine || '');
  const [city, setCity] = useState(currentUser?.addresses[0]?.city || '');
  const [postalCode, setPostalCode] = useState(currentUser?.addresses[0]?.postalCode || '');
  const [country, setCountry] = useState(currentUser?.country || 'France');
  const [phone, setPhone] = useState(currentUser?.addresses[0]?.phone || '');

  const [calc, setCalc] = useState<{
    subtotal: number;
    discount: number;
    shipping: number;
    tax: number;
    total: number;
  }>({ subtotal: 0, discount: 0, shipping: 0, tax: 0, total: 0 });

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (cart.length === 0) {
      navigate('shop');
      return;
    }

    fetch('/api/cart/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: cart, currency, discountCode: appliedDiscount })
    })
      .then(res => res.json())
      .then(data => setCalc(data))
      .catch(err => console.error(err));
  }, [cart, currency, appliedDiscount]);

  const handleSubmitCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !firstName || !lastName || !addressLine || !city || !postalCode || !country) {
      showToast('Please fill in all required shipping and contact fields.', 'error');
      return;
    }

    setLoading(true);

    const shippingAddress = {
      fullName: `${firstName} ${lastName}`,
      addressLine,
      city,
      postalCode,
      country,
      phone
    };

    fetch('/api/checkout/initiate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': 'idemp_' + Date.now()
      },
      body: JSON.stringify({
        items: cart,
        shippingAddress,
        customerEmail: email,
        currency,
        discountCode: appliedDiscount
      })
    })
      .then(res => res.json())
      .then(data => {
        setLoading(false);
        if (data.success) {
          // Redirect to checkout success / payment verification
          window.location.href = data.checkoutUrl;
        } else {
          showToast(data.error || 'Checkout initiation failed.', 'error');
        }
      })
      .catch(err => {
        setLoading(false);
        console.error(err);
        showToast('An error occurred during checkout.', 'error');
      });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="max-w-3xl mx-auto space-y-8">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">
            <Lock className="w-3.5 h-3.5" /> 256-Bit Encrypted Secure Checkout
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-normal">Complete Your Order</h1>
        </div>

        <form onSubmit={handleSubmitCheckout} className="space-y-8 bg-white p-8 sm:p-10 rounded-3xl border border-[#F2C6D8]/40 shadow-xl">
          {/* Contact Information */}
          <div className="space-y-4">
            <h3 className="font-serif text-xl font-medium border-b border-stone-100 pb-3">1. Contact Information</h3>
            <div>
              <label className="block text-xs font-semibold text-[#85808A] uppercase mb-1">Email Address</label>
              <input
                type="email"
                required
                placeholder="sophie.laurent@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
              />
            </div>
          </div>

          {/* Shipping Address */}
          <div className="space-y-4">
            <h3 className="font-serif text-xl font-medium border-b border-stone-100 pb-3">2. Shipping Address</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#85808A] uppercase mb-1">First Name</label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#85808A] uppercase mb-1">Last Name</label>
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#85808A] uppercase mb-1">Street Address</label>
              <input
                type="text"
                required
                placeholder="14 Rue de la Paix"
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#85808A] uppercase mb-1">City</label>
                <input
                  type="text"
                  required
                  placeholder="Paris"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#85808A] uppercase mb-1">Postal Code</label>
                <input
                  type="text"
                  required
                  placeholder="75001"
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#85808A] uppercase mb-1">Country</label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
                >
                  <option value="France">France</option>
                  <option value="United States">United States</option>
                  <option value="United Kingdom">United Kingdom</option>
                  <option value="Canada">Canada</option>
                  <option value="Senegal">Senegal</option>
                  <option value="Ivory Coast">Ivory Coast</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#85808A] uppercase mb-1">Phone Number (For Shipping Updates)</label>
              <input
                type="tel"
                placeholder="+33 6 12 34 56 78"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
              />
            </div>
          </div>

          {/* Order Summary Box */}
          <div className="bg-[#FFFCF7] p-6 rounded-2xl border border-[#F2C6D8]/50 space-y-3">
            <h4 className="font-serif text-lg font-medium">Order Total Summary</h4>
            <div className="space-y-2 text-sm text-[#85808A]">
              <div className="flex justify-between">
                <span>Items Subtotal ({cart.reduce((s, i) => s + i.quantity, 0)})</span>
                <span className="font-medium text-[#34313A]">{formatPrice(calc.subtotal || 0)}</span>
              </div>
              {calc.discount > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>Discount</span>
                  <span>-{formatPrice(calc.discount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Shipping</span>
                <span className="font-medium text-[#34313A]">{calc.shipping === 0 ? 'Free' : formatPrice(calc.shipping || 5.99)}</span>
              </div>
              <div className="flex justify-between pt-3 border-t border-stone-200 text-base font-semibold text-[#34313A]">
                <span>Total Payable</span>
                <span className="font-serif text-2xl">{formatPrice(calc.total || calc.subtotal)}</span>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-4 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] font-semibold rounded-full shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? 'Processing Secure Payment...' : 'Proceed to SasPay & Pay'} <CreditCard className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
};
