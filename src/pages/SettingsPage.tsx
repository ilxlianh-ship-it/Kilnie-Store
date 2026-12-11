import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { Settings as SettingsIcon, Shield, Globe, Bell, User, Trash2 } from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const { currentUser, updateProfile, logoutUser, currency, setCurrency, language, setLanguage, showToast } = useStore();

  const [firstName, setFirstName] = useState(currentUser?.firstName || '');
  const [lastName, setLastName] = useState(currentUser?.lastName || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [country, setCountry] = useState(currentUser?.country || 'France');
  const [newsletter, setNewsletter] = useState(currentUser?.newsletterSubscribed ?? true);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile({
      firstName,
      lastName,
      email,
      country,
      newsletterSubscribed: newsletter
    });
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="flex items-center gap-3 border-b border-[#F2C6D8]/40 pb-6">
        <div className="w-12 h-12 rounded-full bg-[#F7DDE8] flex items-center justify-center text-[#34313A]">
          <SettingsIcon className="w-6 h-6" />
        </div>
        <div>
          <h1 className="font-serif text-3xl font-medium">Customer Settings</h1>
          <p className="text-xs text-[#85808A]">Manage your profile preferences, currency, and privacy.</p>
        </div>
      </div>

      <form onSubmit={handleSave} className="bg-white p-8 sm:p-10 rounded-3xl border border-[#F2C6D8]/40 shadow-xl space-y-8">
        <div className="space-y-4">
          <h3 className="font-serif text-xl font-medium">Personal Details</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">First Name</label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Last Name</label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Country</label>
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

        <div className="space-y-4 pt-6 border-t border-stone-100">
          <h3 className="font-serif text-xl font-medium">Regional Preferences</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Preferred Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as any)}
                className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
              >
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="XOF">XOF (CFA)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as any)}
                className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
              >
                <option value="en">English</option>
                <option value="fr">Français</option>
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-4 pt-6 border-t border-stone-100">
          <h3 className="font-serif text-xl font-medium">Notifications & Privacy</h3>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={newsletter}
              onChange={(e) => setNewsletter(e.target.checked)}
              className="w-4 h-4 text-[#34313A] rounded border-[#F2C6D8]"
            />
            <span className="text-sm text-[#34313A]">Receive coquette drop announcements and promotional emails</span>
          </label>
        </div>

        <div className="flex items-center justify-between pt-6 border-t border-stone-100">
          <button
            type="button"
            onClick={() => {
              if (confirm('Are you sure you want to request account deletion?')) {
                showToast('Account deletion request submitted.', 'info');
                logoutUser();
              }
            }}
            className="text-rose-500 hover:underline text-xs font-medium flex items-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" /> Delete Account
          </button>

          <button
            type="submit"
            className="px-8 py-3.5 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full text-sm font-semibold shadow-md transition-colors"
          >
            Save Changes
          </button>
        </div>
      </form>
    </div>
  );
};
