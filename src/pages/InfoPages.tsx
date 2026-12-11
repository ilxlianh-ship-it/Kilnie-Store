import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { Mail, Sparkles, Send, CheckCircle2 } from 'lucide-react';

export const AboutPage: React.FC = () => {
  return (
    <div className="max-w-4xl mx-auto px-4 py-16 space-y-12">
      <div className="text-center space-y-4">
        <span className="text-xs uppercase tracking-[0.25em] text-[#85808A] font-medium">Our Story</span>
        <h1 className="font-serif text-4xl sm:text-5xl font-normal">About Pastel Dream</h1>
        <p className="text-sm sm:text-base text-[#85808A] max-w-2xl mx-auto leading-relaxed">
          Born from a passion for soft luxury, coquette aesthetics, and sustainable fashion, Pastel Dream creates timeless aesthetic apparel designed to make you feel endlessly ethereal.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
        <img
          src="https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&q=80&w=800"
          alt="About Pastel Dream"
          className="rounded-3xl shadow-xl w-full h-[400px] object-cover"
        />
        <div className="space-y-4">
          <h3 className="font-serif text-2xl font-medium">Made to Order Perfection</h3>
          <p className="text-sm text-[#85808A] leading-relaxed">
            We partner with Printful to produce each garment exclusively upon order confirmation. This print-on-demand model eliminates textile waste and overproduction while ensuring premium organic cotton quality and intricate embroidery.
          </p>
          <p className="text-sm text-[#85808A] leading-relaxed">
            Whether you are lounging at home or strolling through the city in our signature bow hoodies, Pastel Dream brings your softest fashion fantasies to life.
          </p>
        </div>
      </div>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const { showToast } = useStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !message) {
      showToast('Please fill in all fields.', 'error');
      return;
    }
    setSubmitted(true);
    showToast('Your message has been sent successfully!', 'success');
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-8">
      <div className="text-center space-y-3">
        <span className="text-xs uppercase tracking-[0.25em] text-[#85808A] font-medium">Get In Touch</span>
        <h1 className="font-serif text-4xl font-normal">Contact Our Concierge</h1>
        <p className="text-sm text-[#85808A]">We would love to assist you with sizing, orders, or styling questions.</p>
      </div>

      {submitted ? (
        <div className="bg-white p-12 rounded-3xl border border-[#F2C6D8]/40 text-center space-y-4 shadow-lg">
          <CheckCircle2 className="w-16 h-16 text-emerald-500 mx-auto" />
          <h3 className="font-serif text-2xl">Message Received</h3>
          <p className="text-sm text-[#85808A]">Thank you for reaching out. Our support concierge will reply within 24 hours.</p>
          <button
            onClick={() => setSubmitted(false)}
            className="px-6 py-2.5 bg-[#34313A] text-white rounded-full text-xs font-medium"
          >
            Send Another Message
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="bg-white p-8 sm:p-10 rounded-3xl border border-[#F2C6D8]/40 shadow-xl space-y-6">
          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Your Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Email Address</label>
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
            className="w-full py-4 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] font-semibold rounded-full shadow-md transition-colors flex items-center justify-center gap-2"
          >
            Send Message <Send className="w-4 h-4" />
          </button>
        </form>
      )}
    </div>
  );
};

export const ShippingInfoPage: React.FC = () => {
  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-6">
      <h1 className="font-serif text-3xl font-normal">Shipping Information</h1>
      <p className="text-sm text-[#85808A] leading-relaxed">
        Because every Pastel Dream item is custom printed on demand, fulfillment takes approximately 2–5 business days before dispatch.
      </p>
      <h3 className="font-serif text-xl font-medium pt-4">Estimated Delivery Times</h3>
      <ul className="list-disc pl-5 text-sm text-[#85808A] space-y-2">
        <li><b>United States & Canada:</b> 3–6 business days</li>
        <li><b>European Union & UK:</b> 4–8 business days</li>
        <li><b>International & Africa (XOF region):</b> 7–14 business days</li>
      </ul>
      <p className="text-sm text-[#85808A] pt-4">Complimentary worldwide shipping is automatically applied on all orders exceeding $75.</p>
    </div>
  );
};

export const ReturnsPage: React.FC = () => {
  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-6">
      <h1 className="font-serif text-3xl font-normal">Returns & Refunds</h1>
      <p className="text-sm text-[#85808A] leading-relaxed">
        We want you to adore your Pastel Dream pieces. If you receive an item with a manufacturing defect or incorrect size, we offer a hassle-free 30-day return and exchange policy.
      </p>
      <p className="text-sm text-[#85808A] leading-relaxed">
        Because items are custom printed on demand, exchanges for sizing are handled on a case-by-case basis. Please contact our concierge team to initiate a return.
      </p>
    </div>
  );
};

export const FAQPage: React.FC = () => {
  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-8">
      <h1 className="font-serif text-3xl font-normal">Frequently Asked Questions</h1>
      <div className="space-y-6">
        <div className="bg-white p-6 rounded-2xl border border-[#F2C6D8]/40 shadow-xs space-y-2">
          <h3 className="font-serif text-lg font-medium">Are your products made to order?</h3>
          <p className="text-xs text-[#85808A]">Yes! To maintain sustainable practices with zero waste, each garment is custom printed via Printful upon order confirmation.</p>
        </div>
        <div className="bg-white p-6 rounded-2xl border border-[#F2C6D8]/40 shadow-xs space-y-2">
          <h3 className="font-serif text-lg font-medium">What payment methods do you accept?</h3>
          <p className="text-xs text-[#85808A]">We accept secure global payments processed via SasPay and major international credit cards.</p>
        </div>
        <div className="bg-white p-6 rounded-2xl border border-[#F2C6D8]/40 shadow-xs space-y-2">
          <h3 className="font-serif text-lg font-medium">How do I track my order?</h3>
          <p className="text-xs text-[#85808A]">Once your order is fulfilled by Printful, you will receive an automatic email containing your real-time tracking number.</p>
        </div>
      </div>
    </div>
  );
};

export const PrivacyPage: React.FC = () => {
  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-6">
      <h1 className="font-serif text-3xl font-normal">Privacy Policy</h1>
      <p className="text-sm text-[#85808A] leading-relaxed">
        Your privacy is paramount. We safeguard your personal and shipping data with state-of-the-art encryption. We never sell your data to third parties.
      </p>
    </div>
  );
};

export const TermsPage: React.FC = () => {
  return (
    <div className="max-w-3xl mx-auto px-4 py-16 space-y-6">
      <h1 className="font-serif text-3xl font-normal">Terms of Service</h1>
      <p className="text-sm text-[#85808A] leading-relaxed">
        By accessing Pastel Dream, you agree to our terms of service regarding order processing, intellectual property, and international shipping conditions.
      </p>
    </div>
  );
};
