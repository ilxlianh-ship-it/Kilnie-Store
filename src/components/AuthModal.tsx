import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useStore } from '../context/StoreContext';
import { isClientSupabaseConfigured } from '../lib/supabase';
import { X, Mail, Lock, Sparkles, ArrowRight, AlertCircle } from 'lucide-react';

export const AuthModal: React.FC = () => {
  const { isAuthOpen, setIsAuthOpen, signInWithEmail, signUpWithEmail, requestPasswordReset, showToast, language } = useStore();
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);

    if (mode === 'forgot') {
      const res = await requestPasswordReset(email);
      setSubmitting(false);
      if (res.error) setErrorMsg(res.error);
      else if (res.message) {
        showToast(res.message, 'success');
        setMode('login');
      }
      return;
    }

    if (mode === 'signup') {
      const res = await signUpWithEmail(email, password, firstName, lastName);
      setSubmitting(false);
      if (res.error) setErrorMsg(res.error);
      else if (res.message) showToast(res.message, 'success');
    } else {
      const res = await signInWithEmail(email, password);
      setSubmitting(false);
      if (res.error) setErrorMsg(res.error);
    }
  };

  return (
    <AnimatePresence>
      {isAuthOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#34313A]/50 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            className="bg-white rounded-3xl max-w-md w-full p-8 shadow-2xl relative space-y-6"
          >
            <button
              onClick={() => setIsAuthOpen(false)}
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-stone-100 transition-colors"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center space-y-2">
              <span className="inline-flex items-center gap-1 text-xs uppercase tracking-widest font-semibold bg-[#F7DDE8] px-3 py-1 rounded-full text-[#34313A]">
                <Sparkles className="w-3.5 h-3.5" /> KILNIE
              </span>
              <h3 className="font-serif text-2xl font-medium">
                {mode === 'signup'
                  ? (language === 'fr' ? 'Créer votre compte' : 'Create Your Account')
                  : mode === 'forgot'
                  ? (language === 'fr' ? 'Mot de passe oublié' : 'Reset Password')
                  : (language === 'fr' ? 'Bon retour chez KILNIE' : 'Welcome Back')}
              </h3>
              <p className="text-xs text-[#85808A]">
                {mode === 'signup'
                  ? (language === 'fr' ? 'Rejoignez notre univers pour suivre vos commandes et favoris.' : 'Join KILNIE to manage orders, addresses, and saved pieces.')
                  : mode === 'forgot'
                  ? (language === 'fr' ? 'Recevez un lien de réinitialisation sécurisé par e-mail.' : 'Receive a secure password reset link by email.')
                  : (language === 'fr' ? 'Connectez-vous pour accéder à vos commandes et favoris.' : 'Sign in to access your wishlist, orders, and saved addresses.')}
              </p>
            </div>

            {!isClientSupabaseConfigured && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Supabase Auth requires <b>VITE_SUPABASE_URL</b> and <b>VITE_SUPABASE_ANON_KEY</b>.
                </span>
              </div>
            )}

            {errorMsg && (
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 text-xs text-rose-700">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-[#85808A] mb-1">
                      {language === 'fr' ? 'Prénom' : 'First Name'}
                    </label>
                    <input
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full px-4 py-2.5 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-xs focus:outline-none focus:border-[#34313A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-[#85808A] mb-1">
                      {language === 'fr' ? 'Nom' : 'Last Name'}
                    </label>
                    <input
                      type="text"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full px-4 py-2.5 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-xs focus:outline-none focus:border-[#34313A]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-semibold uppercase text-[#85808A] mb-1">
                  {language === 'fr' ? 'E-mail' : 'Email Address'}
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-3 w-4 h-4 text-[#85808A]" />
                  <input
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-xs focus:outline-none focus:border-[#34313A]"
                  />
                </div>
              </div>

              {mode !== 'forgot' && (
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-[10px] font-semibold uppercase text-[#85808A]">
                      {language === 'fr' ? 'Mot de passe' : 'Password'}
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => { setMode('forgot'); setErrorMsg(''); }}
                        className="text-[10px] text-[#85808A] hover:text-[#34313A] underline"
                      >
                        {language === 'fr' ? 'Mot de passe oublié ?' : 'Forgot password?'}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-3 w-4 h-4 text-[#85808A]" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-xs focus:outline-none focus:border-[#34313A]"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full text-xs font-semibold shadow-md transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {submitting
                  ? '...'
                  : mode === 'signup'
                  ? (language === 'fr' ? 'Créer le compte' : 'Create Account')
                  : mode === 'forgot'
                  ? (language === 'fr' ? 'Envoyer le lien' : 'Send Reset Link')
                  : (language === 'fr' ? 'Se connecter' : 'Sign In')}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="text-center pt-2 space-x-3">
              <button
                type="button"
                onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setErrorMsg(''); }}
                className="text-xs text-[#85808A] hover:text-[#34313A] underline font-medium"
              >
                {mode === 'signup'
                  ? (language === 'fr' ? 'Déjà un compte ? Connexion' : 'Already have an account? Sign in')
                  : (language === 'fr' ? 'Pas encore de compte ? S’inscrire' : "Don't have an account? Sign up")}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
