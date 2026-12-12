import React, { useState, useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import type { PaymentCapabilities } from '../types';
import { Lock, CreditCard, AlertCircle, Truck, ShieldCheck } from 'lucide-react';

export const CheckoutPage: React.FC = () => {
  const { cart, currency, setCurrency, language, formatPrice, navigate, appliedDiscount, currentUser, showToast, t } = useStore();

  const [email, setEmail] = useState(currentUser?.email || '');
  const [firstName, setFirstName] = useState(currentUser?.firstName || '');
  const [lastName, setLastName] = useState(currentUser?.lastName || '');
  const [addressLine, setAddressLine] = useState(currentUser?.addresses[0]?.addressLine || '');
  const [city, setCity] = useState(currentUser?.addresses[0]?.city || '');
  const [postalCode, setPostalCode] = useState(currentUser?.addresses[0]?.postalCode || '');
  const [country, setCountry] = useState(currentUser?.country || 'France');
  const [phone, setPhone] = useState(currentUser?.addresses[0]?.phone || '');

  const [calc, setCalc] = useState<{
    subtotalUSD: number;
    discountUSD: number;
    shippingUSD: number;
    shippingEstimated?: boolean;
    taxUSD: number;
    totalUSD: number;
  }>({ subtotalUSD: 0, discountUSD: 0, shippingUSD: 0, taxUSD: 0, totalUSD: 0 });

  const [fxRates, setFxRates] = useState<{ USD: number; EUR: number; GBP: number; XOF: number }>({
    USD: 1,
    EUR: 0.92,
    GBP: 0.79,
    XOF: 605
  });

  const [capabilities, setCapabilities] = useState<PaymentCapabilities | null>(null);
  const [loading, setLoading] = useState(false);
  const [estimatingShipping, setEstimatingShipping] = useState(false);
  const [gatewayNotice, setGatewayNotice] = useState('');

  const recalculateTotals = (includeRecipient = false) => {
    const bodyPayload: any = {
      items: cart,
      currency,
      discountCode: appliedDiscount
    };
    if (includeRecipient && addressLine && city && postalCode && country) {
      bodyPayload.shippingRecipient = { addressLine, city, postalCode, country };
    }
    if (includeRecipient) setEstimatingShipping(true);

    fetch('/api/cart/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload)
    })
      .then(res => res.json())
      .then(data => {
        setCalc(data);
        setEstimatingShipping(false);
      })
      .catch(err => {
        console.error(err);
        setEstimatingShipping(false);
      });
  };

  useEffect(() => {
    fetch('/api/payments/capabilities')
      .then(res => res.json())
      .then((data: PaymentCapabilities) => setCapabilities(data))
      .catch(err => console.error('Failed to load payment capabilities:', err));

    fetch('/api/exchange-rates')
      .then(res => res.json())
      .then(data => {
        if (data?.rates) setFxRates(data.rates);
      })
      .catch(err => console.error('Failed to load exchange rates:', err));
  }, []);

  useEffect(() => {
    if (cart.length === 0) {
      navigate('shop');
      return;
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get('cancelled') === 'true') {
      setGatewayNotice(
        language === 'fr'
          ? 'Le paiement a été annulé. Vous pouvez vérifier vos informations et réessayer.'
          : 'Your payment session was cancelled. You may review your details and try again.'
      );
    }
    recalculateTotals(false);
  }, [cart, currency, appliedDiscount]);

  const handleSubmitCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!capabilities?.ready) {
      showToast(
        capabilities?.statusMessage ||
          (language === 'fr'
            ? 'La passerelle de paiement SasPay n’est pas encore configurée.'
            : 'SasPay hosted checkout is not configured yet.'),
        'error'
      );
      return;
    }

    if (!email || !firstName || !lastName || !addressLine || !city || !postalCode || !country) {
      showToast(
        language === 'fr'
          ? 'Veuillez remplir tous les champs requis.'
          : 'Please fill in all required shipping and contact fields.',
        'error'
      );
      return;
    }

    setLoading(true);
    setGatewayNotice('');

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
        language,
        discountCode: appliedDiscount
      })
    })
      .then(res => res.json())
      .then(data => {
        setLoading(false);
        if (data.success && data.checkoutUrl) {
          try {
            const parsedUrl = new URL(data.checkoutUrl);
            if (
              parsedUrl.protocol === 'https:' &&
              (parsedUrl.hostname === 'pay.saspay.me' ||
                parsedUrl.hostname === 'sandbox-checkout.saspay.me' ||
                parsedUrl.hostname.endsWith('.saspay.me'))
            ) {
              window.location.assign(parsedUrl.toString());
              return;
            }
          } catch {
            // Invalid URL
          }
          const msg = 'Invalid SasPay checkout URL received.';
          setGatewayNotice(msg);
          showToast(msg, 'error');
        } else {
          const msg = data.error || 'Checkout initiation failed.';
          setGatewayNotice(msg);
          showToast(msg, 'error');
        }
      })
      .catch(err => {
        setLoading(false);
        console.error(err);
        showToast('An error occurred during checkout.', 'error');
      });
  };

  const totalUSD = calc.totalUSD || calc.subtotalUSD || 0;
  const totalEUR = totalUSD * (fxRates.EUR || 0.92);
  const totalXOF = Math.max(100, Math.round(totalUSD * (fxRates.XOF || 605)));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="max-w-3xl mx-auto space-y-8">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">
            <Lock className="w-3.5 h-3.5" /> {t('checkout_badge')}
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-normal">{t('checkout_title')}</h1>
        </div>

        {gatewayNotice && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-sm text-amber-900">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Checkout Notice</p>
              <p className="text-xs mt-1">{gatewayNotice}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmitCheckout} className="space-y-8 bg-white p-8 sm:p-10 rounded-3xl border border-[#F2C6D8]/40 shadow-xl">
          {/* Contact Information */}
          <div className="space-y-4">
            <h3 className="font-serif text-xl font-medium border-b border-stone-100 pb-3">{t('checkout_contact')}</h3>
            <div>
              <label className="block text-xs font-semibold text-[#85808A] uppercase mb-1">Email</label>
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

          {/* Shipping Address */}
          <div className="space-y-4">
            <h3 className="font-serif text-xl font-medium border-b border-stone-100 pb-3">{t('checkout_shipping')}</h3>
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
                placeholder="Street address"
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
                  placeholder="City"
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
                  placeholder="Postal code"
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
                  <option value="Belgium">Belgium</option>
                  <option value="Switzerland">Switzerland</option>
                  <option value="Germany">Germany</option>
                  <option value="Senegal">Senegal</option>
                  <option value="Ivory Coast">Ivory Coast</option>
                  <option value="Benin">Benin</option>
                  <option value="Togo">Togo</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 items-end">
              <div className="flex-1 w-full">
                <label className="block text-xs font-semibold text-[#85808A] uppercase mb-1">Phone Number</label>
                <input
                  type="tel"
                  placeholder="+1 555 000 0000"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
                />
              </div>
              <button
                type="button"
                disabled={estimatingShipping || !addressLine || !city || !postalCode}
                onClick={() => recalculateTotals(true)}
                className="inline-flex items-center gap-2 px-5 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-xs font-semibold hover:bg-[#F7DDE8]/40 disabled:opacity-50"
              >
                <Truck className="w-4 h-4" />
                {estimatingShipping ? '...' : t('checkout_estimate_shipping')}
              </button>
            </div>
          </div>

          {/* Order Summary Box with Currency Selector */}
          <div className="bg-[#FFFCF7] p-6 rounded-2xl border border-[#F2C6D8]/50 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-serif text-lg font-medium">
                {language === 'fr' ? 'Récapitulatif & Devise' : 'Order Total Summary'}
              </h4>
              <div className="flex items-center gap-1.5 text-xs">
                {(['USD', 'EUR', 'XOF'] as const).map(cur => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setCurrency(cur)}
                    className={`px-3 py-1 rounded-full font-semibold transition-colors ${
                      currency === cur
                        ? 'bg-[#34313A] text-white'
                        : 'bg-white border border-[#F2C6D8] text-[#34313A] hover:bg-[#F7DDE8]/40'
                    }`}
                  >
                    {cur}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 text-sm text-[#85808A]">
              <div className="flex justify-between">
                <span>{t('cart_subtotal')} ({cart.reduce((s, i) => s + i.quantity, 0)})</span>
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
              <div className="flex justify-between pt-3 border-t border-stone-200 text-base font-semibold text-[#34313A]">
                <span>{t('cart_total')}</span>
                <div className="text-right">
                  <span className="font-serif text-2xl block">{formatPrice(totalUSD)}</span>
                  <span className="text-[11px] font-normal text-[#85808A]">
                    ${totalUSD.toFixed(2)} USD · €{totalEUR.toFixed(2)} EUR · {totalXOF.toLocaleString()} XOF
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* SasPay Hosted Checkout Status */}
          <div className="p-6 rounded-2xl border border-[#F2C6D8]/50 bg-[#FFFCF7] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#34313A]" />
                <h4 className="font-serif text-lg font-medium">
                  {language === 'fr' ? 'Paiement hébergé sécurisé SasPay' : 'SasPay Hosted Checkout'}
                </h4>
              </div>
              {capabilities?.ready && (
                <div className="flex items-center gap-2 text-[11px] font-semibold text-[#34313A]">
                  {capabilities.environment === 'sandbox' && (
                    <span className="px-2.5 py-1 rounded-md bg-[#FFF0B8] text-[#34313A]">Sandbox Test Mode</span>
                  )}
                  <span className="px-2.5 py-1 rounded-md bg-white border border-[#F2C6D8]">Visa / Mastercard</span>
                  <span className="px-2.5 py-1 rounded-md bg-white border border-[#F2C6D8]">Mobile Money</span>
                </div>
              )}
            </div>

            {capabilities === null ? (
              <p className="text-xs text-[#85808A]">
                {language === 'fr' ? 'Vérification de la passerelle SasPay...' : 'Checking SasPay payment gateway availability...'}
              </p>
            ) : capabilities.ready ? (
              <div className="space-y-1.5 text-xs text-[#85808A]">
                <p>
                  {language === 'fr'
                    ? 'Vous allez être redirigé vers la page de paiement hébergée et sécurisée SasPay pour régler par carte bancaire (Visa, Mastercard) ou Mobile Money.'
                    : 'You will be redirected to SasPay’s encrypted hosted checkout page to pay via Visa, Mastercard, or Mobile Money.'}
                </p>
                <p className="text-[#34313A] font-medium">
                  {language === 'fr'
                    ? `Montant facturé via SasPay : ${currency === 'XOF' ? `${totalXOF.toLocaleString()} XOF` : `$${totalUSD.toFixed(2)} USD`}. La confection Printful démarre uniquement après vérification serveur du paiement.`
                    : `SasPay checkout charge: ${currency === 'XOF' ? `${totalXOF.toLocaleString()} XOF` : `$${totalUSD.toFixed(2)} USD`}. Your order is only sent to Printful after server-side payment verification.`}
                </p>
              </div>
            ) : (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 space-y-1">
                <p className="font-semibold">
                  {language === 'fr'
                    ? 'Passerelle SasPay en attente de configuration'
                    : 'SasPay Payment Gateway Configuration Required'}
                </p>
                <p>{capabilities.statusMessage}</p>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || !capabilities?.ready}
            className="w-full py-4 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] font-semibold rounded-full shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? t('checkout_processing') : t('checkout_pay_btn')} <CreditCard className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
};
