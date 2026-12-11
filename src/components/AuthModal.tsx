import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { X, Mail, Lock, User, Sparkles, ArrowRight } from 'lucide-react';

export const AuthModal: React.FC = () => {
  const { isAuthOpen, setIsAuthOpen, loginUser } = useStore();
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');

  if (!isAuthOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loginUser(email, firstName || 'Sophie', lastName || 'Laurent');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#34313A]/50 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-md w-full p-8 shadow-2xl relative space-y-6">
        <button
          onClick={() => setIsAuthOpen(false)}
          className="absolute top-6 right-6 p-2 rounded-full hover:bg-stone-100 transition-colors"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center space-y-2">
          <span className="inline-flex items-center gap-1 text-xs uppercase tracking-widest font-semibold bg-[#F7DDE8] px-3 py-1 rounded-full text-[#34313A]">
            <Sparkles className="w-3.5 h-3.5" /> Pastel Dream Atelier
          </span>
          <h3 className="font-serif text-2xl font-medium">
            {isSignUp ? 'Create Your Account' : 'Welcome Back'}
          </h3>
          <p className="text-xs text-[#85808A]">
            {isSignUp ? 'Join our inner circle for exclusive coquette drops.' : 'Sign in to access your wishlist, orders, and saved addresses.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {isSignUp && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-[#85808A] mb-1">First Name</label>
                <input
                  type="text"
                  required
                  placeholder="Sophie"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-xs focus:outline-none focus:border-[#34313A]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-[#85808A] mb-1">Last Name</label>
                <input
                  type="text"
                  required
                  placeholder="Laurent"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-xs focus:outline-none focus:border-[#34313A]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[10px] font-semibold uppercase text-[#85808A] mb-1">Email Address</label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-3 w-4 h-4 text-[#85808A]" />
              <input
                type="email"
                required
                placeholder="sophie@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-xs focus:outline-none focus:border-[#34313A]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase text-[#85808A] mb-1">Password</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-3 w-4 h-4 text-[#85808A]" />
              <input
                type="password"
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-[#FFFCF7] border border-[#F2C6D8] rounded-xl text-xs focus:outline-none focus:border-[#34313A]"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-3.5 bg-[#F7DDE8] hover:bg-[#F2C6D8] text-[#34313A] rounded-full text-xs font-semibold shadow-md transition-colors flex items-center justify-center gap-2"
          >
            {isSignUp ? 'Create Account' : 'Sign In'} <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="text-center pt-2">
          <button
            type="button"
            onClick={() => setIsSignUp(!isSignUp)}
            className="text-xs text-[#85808A] hover:text-[#34313A] underline font-medium"
          >
            {isSignUp ? 'Already have an account? Sign in' : "Don't have an account? Sign up"}
          </button>
        </div>
      </div>
    </div>
  );
};
