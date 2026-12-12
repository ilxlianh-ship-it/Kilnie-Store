import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { EDITORIAL_ASSETS } from '../lib/editorialAssets';
import { BoutiqueImage } from '../components/BoutiqueImage';
import { Send, CheckCircle2 } from 'lucide-react';

export const AboutPage: React.FC = () => {
  const { language } = useStore();
  return (
    <div className="max-w-4xl mx-auto px-4 py-16 space-y-12">
      <div className="text-center space-y-4">
        <span className="text-xs uppercase tracking-[0.25em] text-[#85808A] font-medium">
          {language === 'fr' ? 'Notre Histoire' : 'Our Story'}
        </span>
        <h1 className="font-serif text-4xl sm:text-5xl font-normal">
          {language === 'fr' ? 'À propos de KILNIE' : 'About KILNIE'}
        </h1>
        <p className="text-sm sm:text-base text-[#85808A] max-w-2xl mx-auto leading-relaxed">
          {language === 'fr'
            ? 'Guidée par une esthétique douce, moderne et romantique, KILNIE imagine des essentiels intemporels pensés pour exprimer votre côté le plus tendre — Wear your little dream.'
            : 'Guided by soft luxury, coquette aesthetics, and effortless minimalism, KILNIE designs timeless everyday garments made to express your softest side — Wear your little dream.'}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
        <BoutiqueImage
          src={EDITORIAL_ASSETS.whiteOversizedTee}
          alt="About KILNIE"
          className="rounded-3xl shadow-xl w-full h-[400px] object-cover"
          placeholderClassName="rounded-3xl shadow-xl w-full h-[400px]"
        />
        <div className="space-y-4">
          <h3 className="font-serif text-2xl font-medium">
            {language === 'fr' ? 'Une confection à la demande' : 'Made to Order Perfection'}
          </h3>
          <p className="text-sm text-[#85808A] leading-relaxed">
            {language === 'fr'
              ? 'Nous collaborons avec Printful pour confectionner chaque pièce uniquement après validation de votre commande, évitant tout surplus textile tout en assurant une qualité irréprochable.'
              : 'We partner with Printful to produce each garment exclusively upon order confirmation. This print-on-demand approach eliminates excess stock and textile waste while delivering durable, soft comfort.'}
          </p>
          <p className="text-sm text-[#85808A] leading-relaxed">
            {language === 'fr'
              ? 'Expédié à travers le monde en USD, EUR, GBP et XOF, l’univers KILNIE accompagne chaque quotidien avec délicatesse.'
              : 'Available internationally with USD, EUR, GBP, and XOF pricing, KILNIE brings soft pastel luxury straight to your wardrobe.'}
          </p>
        </div>
      </div>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const { showToast, language } = useStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !message) {
      showToast(language === 'fr' ? 'Veuillez remplir tous les champs.' : 'Please fill in all fields.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, message })
      });
      const data = await res.json();
      setSubmitting(false);
      if (!res.ok) {
        showToast(data.error || 'Failed to send message.', 'error');
        return;
      }
      setSubmitted(true);
      setName('');
      setEmail('');
      setMessage('');
      showToast(language === 'fr' ? 'Votre message a bien été envoyé !' : 'Your message has been sent successfully!', 'success');
    } catch {
      setSubmitting(false);
      showToast('Unable to send message right now.', 'error');
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-8">
      <div className="text-center space-y-3">
        <span className="text-xs uppercase tracking-[0.25em] text-[#85808A] font-medium">
          {language === 'fr' ? 'Nous Contacter' : 'Get In Touch'}
        </span>
        <h1 className="font-serif text-4xl font-normal">
          {language === 'fr' ? 'Contacter notre Conciergerie' : 'Contact Our Concierge'}
        </h1>
        <p className="text-sm text-[#85808A]">
          {language === 'fr'
            ? 'Nous sommes à votre écoute pour toute question sur les tailles, commandes ou expéditions.'
            : 'We would love to assist you with sizing, orders, or international shipping questions.'}
        </p>
      </div>

      {submitted ? (
        <div className="bg-white p-12 rounded-3xl border border-[#F2C6D8]/40 text-center space-y-4 shadow-lg">
          <CheckCircle2 className="w-16 h-16 text-emerald-500 mx-auto" />
          <h3 className="font-serif text-2xl">{language === 'fr' ? 'Message reçu' : 'Message Received'}</h3>
          <p className="text-sm text-[#85808A]">
            {language === 'fr'
              ? 'Merci pour votre message. Notre équipe vous répondra sous 24 à 48h.'
              : 'Thank you for reaching out. Our concierge team will respond within 24–48 hours.'}
          </p>
          <button
            onClick={() => setSubmitted(false)}
            className="px-6 py-2.5 bg-[#34313A] text-white rounded-full text-xs font-medium"
          >
            {language === 'fr' ? 'Envoyer un autre message' : 'Send Another Message'}
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="bg-white p-8 sm:p-10 rounded-3xl border border-[#F2C6D8]/40 shadow-xl space-y-6">
          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">
              {language === 'fr' ? 'Votre nom' : 'Your Name'}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Message</label>
            <textarea
              required
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-4 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] font-semibold rounded-full shadow-md transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {language === 'fr' ? 'Envoyer le message' : 'Send Message'} <Send className="w-4 h-4" />
          </button>
        </form>
      )}
    </div>
  );
};

export const ShippingInfoPage: React.FC = () => {
  const { language } = useStore();
  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-6">
      <h1 className="font-serif text-3xl font-normal">
        {language === 'fr' ? 'Livraison & Retours' : 'Shipping & Returns'}
      </h1>
      <p className="text-sm text-[#85808A] leading-relaxed">
        {language === 'fr'
          ? 'Chaque pièce KILNIE étant imprimée à la demande, la confection demande 2 à 5 jours ouvrés avant expédition via Printful.'
          : 'Because every KILNIE piece is crafted on demand upon order verification, production takes 2–5 business days before dispatch via Printful.'}
      </p>
      <h3 className="font-serif text-xl font-medium pt-4">
        {language === 'fr' ? 'Délais de livraison estimés' : 'Estimated Delivery Times'}
      </h3>
      <ul className="list-disc pl-5 text-sm text-[#85808A] space-y-2">
        <li><b>United States & Canada:</b> 3–6 business days</li>
        <li><b>European Union & UK:</b> 4–8 business days</li>
        <li><b>International & West Africa (XOF):</b> 7–14 business days</li>
      </ul>
      <h3 className="font-serif text-xl font-medium pt-4">
        {language === 'fr' ? 'Politique de retour' : 'Returns & Exchanges'}
      </h3>
      <p className="text-sm text-[#85808A] leading-relaxed">
        {language === 'fr'
          ? 'En cas de défaut de fabrication ou d’erreur sur l’article reçu, nous prenons en charge le remplacement ou remboursement sous 30 jours.'
          : 'If your garment arrives with a manufacturing defect or transit damage, we provide a replacement or refund within 30 days of delivery.'}
      </p>
    </div>
  );
};

export const ReturnsPage: React.FC = () => <ShippingInfoPage />;

export const FAQPage: React.FC = () => {
  const { language } = useStore();
  const items = language === 'fr'
    ? [
        { q: 'Les articles sont-ils fabriqués à la demande ?', a: 'Oui. Chaque commande est lancée en production après vérification du paiement pour éviter tout gaspillage.' },
        { q: 'Quels moyens de paiement acceptez-vous ?', a: 'Les paiements sont traités via la page hébergée sécurisée SasPay (cartes bancaires Visa/Mastercard et Mobile Money) avec affichage en USD, EUR, GBP et XOF.' },
        { q: 'Comment suivre ma commande ?', a: 'Utilisez la page Suivre ma commande avec votre numéro KILNIE et votre e-mail, ou consultez votre espace Mon Compte.' },
      ]
    : [
        { q: 'Are your pieces made to order?', a: 'Yes! Each garment enters Printful production once your payment is verified, avoiding textile waste.' },
        { q: 'Which payment methods and currencies are supported?', a: 'Payments are processed via SasPay secure hosted checkout (Visa, Mastercard, and Mobile Money) with transparent pricing in USD, EUR, GBP, and XOF.' },
        { q: 'How do I track my order?', a: 'Visit Track My Order with your KILNIE order number and email address, or check your Order History inside My Account.' },
      ];

  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-8">
      <h1 className="font-serif text-3xl font-normal">
        {language === 'fr' ? 'Questions Fréquentes' : 'Frequently Asked Questions'}
      </h1>
      <div className="space-y-6">
        {items.map((item, idx) => (
          <div key={idx} className="bg-white p-6 rounded-2xl border border-[#F2C6D8]/40 shadow-xs space-y-2">
            <h3 className="font-serif text-lg font-medium">{item.q}</h3>
            <p className="text-xs text-[#85808A] leading-relaxed">{item.a}</p>
          </div>
        ))}
      </div>
    </div>
  );
};

export const PrivacyPage: React.FC = () => {
  const { language } = useStore();
  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-6">
      <h1 className="font-serif text-3xl font-normal">
        {language === 'fr' ? 'Politique de Confidentialité' : 'Privacy Policy'}
      </h1>
      <p className="text-sm text-[#85808A] leading-relaxed">
        {language === 'fr'
          ? 'Vos données personnelles et adresses de livraison sont protégées par des politiques strictes de sécurité et de contrôle d’accès (RLS). Nous ne revendons jamais vos informations.'
          : 'Your personal profile, email, and shipping details are protected using encryption and row-level database access controls. We never sell customer data to third parties.'}
      </p>
    </div>
  );
};

export const TermsPage: React.FC = () => {
  const { language } = useStore();
  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-6">
      <h1 className="font-serif text-3xl font-normal">
        {language === 'fr' ? 'Conditions Générales' : 'Terms & Conditions'}
      </h1>
      <p className="text-sm text-[#85808A] leading-relaxed">
        {language === 'fr'
          ? 'En passant commande sur KILNIE, vous acceptez nos conditions de production à la demande, de tarification multi-devises et de livraison internationale.'
          : 'By placing an order on KILNIE, you agree to our made-to-order fulfillment terms, currency conversion disclosures, and international shipping policies.'}
      </p>
    </div>
  );
};
