import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { Settings as SettingsIcon, Trash2, Lock } from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const {
    currentUser,
    updateProfile,
    updatePassword,
    requestAccountDeletion,
    currency,
    setCurrency,
    language,
    setLanguage,
    showToast
  } = useStore();

  const [firstName, setFirstName] = useState(currentUser?.firstName || '');
  const [lastName, setLastName] = useState(currentUser?.lastName || '');
  const [avatarUrl, setAvatarUrl] = useState(currentUser?.avatarUrl || '');
  const [country, setCountry] = useState(currentUser?.country || 'France');
  const [newsletter, setNewsletter] = useState(currentUser?.newsletterSubscribed ?? true);
  const [newPassword, setNewPassword] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateProfile({
      firstName,
      lastName,
      avatarUrl: avatarUrl.trim() || undefined,
      country,
      currency,
      language,
      newsletterSubscribed: newsletter
    });
  };

  const handlePasswordChange = async () => {
    if (newPassword.length < 6) {
      showToast(language === 'fr' ? 'Minimum 6 caractères requis.' : 'Password must be at least 6 characters.', 'error');
      return;
    }
    const res = await updatePassword(newPassword);
    if (res.error) showToast(res.error, 'error');
    else {
      showToast(res.message || 'Password updated.', 'success');
      setNewPassword('');
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="flex items-center gap-3 border-b border-[#F2C6D8]/40 pb-6">
        <div className="w-12 h-12 rounded-full bg-[#F7DDE8] flex items-center justify-center text-[#34313A]">
          <SettingsIcon className="w-6 h-6" />
        </div>
        <div>
          <h1 className="font-serif text-3xl font-medium">
            {language === 'fr' ? 'Paramètres du compte' : 'Customer Settings'}
          </h1>
          <p className="text-xs text-[#85808A]">
            {language === 'fr'
              ? 'Gérez votre profil, devise, langue et confidentialité.'
              : 'Manage your profile preferences, currency, language, and privacy.'}
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="bg-white p-8 sm:p-10 rounded-3xl border border-[#F2C6D8]/40 shadow-xl space-y-8">
        <div className="space-y-4">
          <h3 className="font-serif text-xl font-medium">
            {language === 'fr' ? 'Informations personnelles' : 'Personal Details'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">
                {language === 'fr' ? 'Prénom' : 'First Name'}
              </label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">
                {language === 'fr' ? 'Nom' : 'Last Name'}
              </label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">
              {language === 'fr' ? 'Photo de profil (URL)' : 'Profile Picture URL'}
            </label>
            <input
              type="url"
              placeholder="https://..."
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">
              {language === 'fr' ? 'Pays' : 'Country'}
            </label>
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
              <option value="Senegal">Senegal</option>
              <option value="Ivory Coast">Ivory Coast</option>
            </select>
          </div>
        </div>

        <div className="space-y-4 pt-6 border-t border-stone-100">
          <h3 className="font-serif text-xl font-medium">
            {language === 'fr' ? 'Préférences régionales' : 'Regional Preferences'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">
                {language === 'fr' ? 'Devise préférée' : 'Preferred Currency'}
              </label>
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
              <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">
                {language === 'fr' ? 'Langue' : 'Language'}
              </label>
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
          <h3 className="font-serif text-xl font-medium">
            {language === 'fr' ? 'Sécurité du mot de passe' : 'Password Security'}
          </h3>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Lock className="absolute left-3.5 top-3.5 w-4 h-4 text-[#85808A]" />
              <input
                type="password"
                minLength={6}
                placeholder={language === 'fr' ? 'Nouveau mot de passe (min 6)' : 'New password (min 6 characters)'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full pl-10 pr-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
              />
            </div>
            <button
              type="button"
              onClick={handlePasswordChange}
              className="px-6 py-3 bg-white border border-[#F2C6D8] text-[#34313A] rounded-xl text-xs font-semibold hover:bg-[#FFFCF7]"
            >
              {language === 'fr' ? 'Mettre à jour' : 'Update Password'}
            </button>
          </div>
        </div>

        <div className="space-y-4 pt-6 border-t border-stone-100">
          <h3 className="font-serif text-xl font-medium">
            {language === 'fr' ? 'Notifications & Confidentialité' : 'Notifications & Privacy'}
          </h3>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={newsletter}
              onChange={(e) => setNewsletter(e.target.checked)}
              className="w-4 h-4 text-[#34313A] rounded border-[#F2C6D8]"
            />
            <span className="text-sm text-[#34313A]">
              {language === 'fr'
                ? 'Recevoir les nouveautés et lancements privés KILNIE'
                : 'Receive KILNIE seasonal drops and private collection updates'}
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-6 border-t border-stone-100">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="text-rose-500 hover:underline text-xs font-medium flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" /> {language === 'fr' ? 'Supprimer mon compte' : 'Delete Account'}
            </button>
          ) : (
            <div className="flex items-center gap-3 bg-rose-50 px-4 py-2 rounded-xl border border-rose-200">
              <span className="text-xs text-rose-700 font-medium">
                {language === 'fr' ? 'Confirmer la demande ?' : 'Confirm deletion request?'}
              </span>
              <button
                type="button"
                onClick={async () => {
                  const res = await requestAccountDeletion();
                  if (res.error) showToast(res.error, 'error');
                  else showToast(res.message || 'Request recorded.', 'info');
                  setConfirmDelete(false);
                }}
                className="px-3 py-1 bg-rose-600 text-white rounded-lg text-xs font-semibold"
              >
                {language === 'fr' ? 'Oui' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="text-xs text-[#85808A]"
              >
                {language === 'fr' ? 'Annuler' : 'Cancel'}
              </button>
            </div>
          )}

          <button
            type="submit"
            className="px-8 py-3.5 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full text-sm font-semibold shadow-md transition-colors"
          >
            {language === 'fr' ? 'Enregistrer' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
};
