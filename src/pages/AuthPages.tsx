import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { isClientSupabaseConfigured } from '../lib/supabase';
import { Sparkles, Mail, Lock, ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const { signInWithEmail, requestPasswordReset, navigate, showToast, language } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [forgotMode, setForgotMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);

    if (forgotMode) {
      const res = await requestPasswordReset(email);
      setSubmitting(false);
      if (res.error) setErrorMsg(res.error);
      else if (res.message) {
        showToast(res.message, 'success');
        setForgotMode(false);
      }
      return;
    }

    const res = await signInWithEmail(email, password);
    setSubmitting(false);
    if (res.error) setErrorMsg(res.error);
    else navigate('account');
  };

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="bg-white rounded-3xl p-8 sm:p-10 border border-[#F2C6D8]/40 shadow-xl space-y-6">
        <div className="text-center space-y-2">
          <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest font-semibold bg-[#F7DDE8] px-3 py-1 rounded-full">
            <Sparkles className="w-3.5 h-3.5" /> KILNIE
          </span>
          <h1 className="font-serif text-3xl font-normal">
            {forgotMode
              ? (language === 'fr' ? 'Réinitialiser le mot de passe' : 'Reset Password')
              : (language === 'fr' ? 'Connexion Client' : 'Customer Sign In')}
          </h1>
          <p className="text-xs text-[#85808A]">
            {language === 'fr'
              ? 'Accédez à vos commandes, favoris et préférences KILNIE.'
              : 'Access your KILNIE orders, saved wishlist, and shipping addresses.'}
          </p>
        </div>

        {!isClientSupabaseConfigured && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>Supabase Auth requires VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.</span>
          </div>
        )}

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">
              {language === 'fr' ? 'E-mail' : 'Email Address'}
            </label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-3 w-4 h-4 text-[#85808A]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-10 pr-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
              />
            </div>
          </div>

          {!forgotMode && (
            <div>
              <div className="flex justify-between mb-1">
                <label className="block text-xs font-semibold uppercase text-[#85808A]">
                  {language === 'fr' ? 'Mot de passe' : 'Password'}
                </label>
                <button
                  type="button"
                  onClick={() => { setForgotMode(true); setErrorMsg(''); }}
                  className="text-xs text-[#85808A] hover:text-[#34313A] underline"
                >
                  {language === 'fr' ? 'Mot de passe oublié ?' : 'Forgot password?'}
                </button>
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 w-4 h-4 text-[#85808A]" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full text-sm font-semibold shadow-md transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {forgotMode
              ? (language === 'fr' ? 'Envoyer le lien' : 'Send Reset Link')
              : (language === 'fr' ? 'Se connecter' : 'Sign In')}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="text-center text-xs text-[#85808A] space-y-2 pt-2">
          {forgotMode ? (
            <button onClick={() => setForgotMode(false)} className="underline hover:text-[#34313A]">
              {language === 'fr' ? 'Retour à la connexion' : 'Back to Sign In'}
            </button>
          ) : (
            <button onClick={() => navigate('register')} className="underline hover:text-[#34313A]">
              {language === 'fr' ? 'Nouvelle cliente ? Créer un compte' : 'New to KILNIE? Create an account'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const { signUpWithEmail, navigate, showToast, language } = useStore();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    const res = await signUpWithEmail(email, password, firstName, lastName);
    setSubmitting(false);
    if (res.error) setErrorMsg(res.error);
    else {
      if (res.message) showToast(res.message, 'success');
      navigate('account');
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="bg-white rounded-3xl p-8 sm:p-10 border border-[#F2C6D8]/40 shadow-xl space-y-6">
        <div className="text-center space-y-2">
          <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest font-semibold bg-[#F7DDE8] px-3 py-1 rounded-full">
            <Sparkles className="w-3.5 h-3.5" /> KILNIE
          </span>
          <h1 className="font-serif text-3xl font-normal">
            {language === 'fr' ? 'Créer un compte' : 'Create Your Account'}
          </h1>
          <p className="text-xs text-[#85808A]">
            {language === 'fr'
              ? 'Rejoignez KILNIE pour un passage en caisse rapide et le suivi de vos colis.'
              : 'Join KILNIE for faster international checkout and live order tracking.'}
          </p>
        </div>

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">
                {language === 'fr' ? 'Prénom' : 'First Name'}
              </label>
              <input
                type="text"
                required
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
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">
              {language === 'fr' ? 'E-mail' : 'Email Address'}
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#85808A] mb-1">
              {language === 'fr' ? 'Mot de passe' : 'Password'}
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm focus:outline-none focus:border-[#34313A]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full text-sm font-semibold shadow-md transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {language === 'fr' ? 'Créer mon compte' : 'Create Account'} <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="text-center text-xs text-[#85808A] pt-2">
          <button onClick={() => navigate('login')} className="underline hover:text-[#34313A]">
            {language === 'fr' ? 'Déjà inscrite ? Se connecter' : 'Already have an account? Sign in'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const ResetPasswordPage: React.FC = () => {
  const { updatePassword, navigate, showToast, language } = useStore();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [done, setDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (newPassword.length < 6 || newPassword !== confirmPassword) {
      setErrorMsg(language === 'fr' ? 'Les mots de passe doivent correspondre (6+ caractères).' : 'Passwords must match and be at least 6 characters.');
      return;
    }
    const res = await updatePassword(newPassword);
    if (res.error) setErrorMsg(res.error);
    else {
      showToast(res.message || 'Password updated.', 'success');
      setDone(true);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="bg-white rounded-3xl p-8 border border-[#F2C6D8]/40 shadow-xl space-y-6">
        <h1 className="font-serif text-2xl font-normal text-center">
          {language === 'fr' ? 'Nouveau mot de passe' : 'Choose a New Password'}
        </h1>
        {done ? (
          <div className="text-center space-y-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
            <p className="text-sm text-[#85808A]">
              {language === 'fr' ? 'Votre mot de passe a bien été mis à jour.' : 'Your password has been updated.'}
            </p>
            <button
              onClick={() => navigate('account')}
              className="px-6 py-3 bg-[#34313A] text-white rounded-full text-xs font-semibold"
            >
              {language === 'fr' ? 'Mon compte' : 'Go to Account'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && <div className="bg-rose-50 text-rose-700 text-xs p-3 rounded-xl">{errorMsg}</div>}
            <input
              type="password"
              required
              minLength={6}
              placeholder={language === 'fr' ? 'Nouveau mot de passe' : 'New password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder={language === 'fr' ? 'Confirmer le mot de passe' : 'Confirm password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-4 py-3 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-sm"
            />
            <button
              type="submit"
              className="w-full py-3.5 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full text-sm font-semibold"
            >
              {language === 'fr' ? 'Enregistrer' : 'Save Password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
