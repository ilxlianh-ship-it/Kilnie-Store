import React, { createContext, useContext, useState, useEffect } from 'react';
import { Product, CartItem, Currency, Language, UserProfile, ShippingAddress, StoreSettings, OrderRecord } from '../types';
import { supabase } from '../lib/supabase';
import { TRANSLATIONS } from '../i18n/translations';

interface Toast {
  id: string;
  message: string;
  type?: 'success' | 'info' | 'error';
}

interface StoreContextType {
  cart: CartItem[];
  addToCart: (product: Product, color: string, size: string, quantity?: number) => void;
  removeFromCart: (productId: string, color: string, size: string) => void;
  updateQuantity: (productId: string, color: string, size: string, quantity: number) => void;
  clearCart: () => void;
  cartTotalItems: number;

  wishlist: string[];
  toggleWishlist: (productId: string) => void;
  isInWishlist: (productId: string) => boolean;

  currency: Currency;
  setCurrency: (c: Currency) => void;
  fxRates: Record<Currency, number>;
  fxSource: 'live' | 'fallback';
  formatPrice: (amountUSD: number) => string;

  language: Language;
  setLanguage: (l: Language) => void;
  t: (key: string) => string;

  storeSettings: StoreSettings;
  refreshStoreSettings: () => void;

  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;

  isAuthOpen: boolean;
  setIsAuthOpen: (open: boolean) => void;

  currentUser: UserProfile | null;
  signInWithEmail: (email: string, password: string) => Promise<{ error?: string }>;
  signUpWithEmail: (email: string, password: string, firstName: string, lastName: string) => Promise<{ error?: string; message?: string }>;
  requestPasswordReset: (email: string) => Promise<{ error?: string; message?: string }>;
  updatePassword: (newPassword: string) => Promise<{ error?: string; message?: string }>;
  requestAccountDeletion: () => Promise<{ error?: string; message?: string }>;
  getCustomerOrders: () => Promise<OrderRecord[]>;
  logoutUser: () => Promise<void>;
  updateProfile: (updates: Partial<UserProfile>) => Promise<void>;
  saveShippingAddress: (address: Omit<ShippingAddress, 'id'>) => Promise<{ error?: string }>;
  deleteShippingAddress: (addressId: string) => Promise<{ error?: string }>;

  currentRoute: string;
  navigate: (route: string) => void;
  selectedProductId: string | null;
  viewProductDetail: (productId: string) => void;

  toasts: Toast[];
  showToast: (message: string, type?: 'success' | 'info' | 'error') => void;

  discountCode: string;
  setDiscountCode: (code: string) => void;
  appliedDiscount: string;
  setAppliedDiscount: (code: string) => void;
  applyDiscount: (code: string) => boolean;
}

const DEFAULT_FX_RATES: Record<Currency, number> = {
  USD: 1.0,
  EUR: 0.92,
  GBP: 0.79,
  XOF: 605.0
};

const DEFAULT_SETTINGS: StoreSettings = {
  storeName: 'KILNIE',
  tagline: 'Wear your little dream.',
  announcementEn: 'Complimentary worldwide shipping on orders over $75 | Code KILNIE10 for 10% off',
  announcementFr: 'Livraison internationale offerte dès 75$ | Code KILNIE10 (-10%)',
  freeShippingThresholdUSD: 75,
  supportEmail: ''
};

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [cart, setCart] = useState<CartItem[]>(() => {
    const saved = localStorage.getItem('kilnie_cart');
    return saved ? JSON.parse(saved) : [];
  });

  const [wishlist, setWishlist] = useState<string[]>(() => {
    const saved = localStorage.getItem('kilnie_wishlist');
    return saved ? JSON.parse(saved) : [];
  });

  const [currency, setCurrencyState] = useState<Currency>(() => {
    return (localStorage.getItem('kilnie_currency') as Currency) || 'USD';
  });

  const [language, setLanguageState] = useState<Language>(() => {
    return (localStorage.getItem('kilnie_language') as Language) || 'en';
  });

  const [fxRates, setFxRates] = useState<Record<Currency, number>>(DEFAULT_FX_RATES);
  const [fxSource, setFxSource] = useState<'live' | 'fallback'>('fallback');
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [currentRoute, setCurrentRoute] = useState('home');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [discountCode, setDiscountCode] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState('');

  const refreshStoreSettings = () => {
    fetch('/api/settings')
      .then(res => res.json())
      .then(data => {
        if (data?.storeName) setStoreSettings(data);
      })
      .catch(() => {});
  };

  useEffect(() => {
    fetch('/api/exchange-rates')
      .then(res => res.json())
      .then(data => {
        if (data?.rates) {
          setFxRates(data.rates);
          setFxSource(data.source === 'live' ? 'live' : 'fallback');
        }
      })
      .catch(() => {});

    refreshStoreSettings();
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) return;

    const loadProfile = async (userId: string, email: string, metadata: any) => {
      let { data: profile } = await client
        .from('profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (!profile && email) {
        const { data: upserted } = await client
          .from('profiles')
          .upsert(
            {
              user_id: userId,
              first_name: metadata?.first_name || 'Customer',
              last_name: metadata?.last_name || '',
              email: email.toLowerCase(),
              currency,
              language
            },
            { onConflict: 'user_id' }
          )
          .select('*')
          .maybeSingle();
        if (upserted) profile = upserted;
      }

      const { data: addresses } = profile
        ? await client.from('shipping_addresses').select('*').eq('profile_id', profile.id).order('created_at', { ascending: false })
        : { data: [] };

      if (profile) {
        const { data: wlRow } = await client
          .from('wishlists')
          .select('id, wishlist_items(product_id)')
          .eq('profile_id', profile.id)
          .maybeSingle();
        const dbIds: string[] = Array.isArray(wlRow?.wishlist_items)
          ? wlRow.wishlist_items.map((w: any) => String(w.product_id)).filter(Boolean)
          : [];
        if (dbIds.length > 0) {
          setWishlist(prev => Array.from(new Set([...dbIds, ...prev])));
        }
      }

      setCurrentUser({
        id: profile?.id,
        firstName: profile?.first_name || metadata?.first_name || 'Customer',
        lastName: profile?.last_name || metadata?.last_name || '',
        email: profile?.email || email,
        avatarUrl: profile?.avatar_url || undefined,
        country: profile?.country || 'United States',
        currency: (profile?.currency as Currency) || currency,
        language: (profile?.language as Language) || language,
        newsletterSubscribed: profile?.newsletter_subscribed ?? false,
        addresses: (addresses || []).map((a: any) => ({
          id: a.id,
          fullName: a.full_name,
          addressLine: a.address_line,
          city: a.city,
          postalCode: a.postal_code,
          country: a.country,
          phone: a.phone || ''
        }))
      });
    };

    client.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      if (user) {
        loadProfile(user.id, user.email || '', user.user_metadata);
      }
    });

    const { data: listener } = client.auth.onAuthStateChange((event, session) => {
      const user = session?.user;
      if (event === 'PASSWORD_RECOVERY') {
        setCurrentRoute('reset-password');
      }
      if (user) {
        loadProfile(user.id, user.email || '', user.user_metadata);
      } else {
        setCurrentUser(null);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    localStorage.setItem('kilnie_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('kilnie_wishlist', JSON.stringify(wishlist));
  }, [wishlist]);

  useEffect(() => {
    localStorage.setItem('kilnie_currency', currency);
  }, [currency]);

  useEffect(() => {
    localStorage.setItem('kilnie_language', language);
    document.documentElement.lang = language;
  }, [language]);

  const t = (key: string): string => {
    return TRANSLATIONS[language]?.[key] || TRANSLATIONS.en[key] || key;
  };

  const setCurrency = (c: Currency) => {
    setCurrencyState(c);
    showToast(language === 'fr' ? `Devise changée en ${c}` : `Currency changed to ${c}`, 'info');
  };

  const setLanguage = (l: Language) => {
    setLanguageState(l);
    showToast(l === 'fr' ? 'Langue changée en Français' : 'Language changed to English', 'info');
  };

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(item => item.id !== id));
    }, 4000);
  };

  const addToCart = (product: Product, color: string, size: string, quantity = 1) => {
    const variant = product.variants.find(
      v => v.color === color && v.size === size && v.inStock
    );
    if (!variant || !variant.printfulVariantId) {
      showToast(
        language === 'fr'
          ? 'Cette taille et couleur ne sont pas disponibles actuellement.'
          : 'This size and color combination is currently unavailable.',
        'error'
      );
      return;
    }

    setCart(prev => {
      const existingIndex = prev.findIndex(
        item => item.productId === product.id && item.color === color && item.size === size
      );
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex].quantity += quantity;
        return updated;
      }
      return [
        ...prev,
        {
          productId: product.id,
          product,
          quantity,
          color,
          size,
          printfulVariantId: variant.printfulVariantId,
          printfulSyncVariantId: variant.printfulSyncVariantId
        }
      ];
    });

    showToast(
      language === 'fr'
        ? `Ajouté : « ${product.name} » (${color}, ${size})`
        : `Added "${product.name}" (${color}, ${size}) to your shopping bag.`,
      'success'
    );
    setIsCartOpen(true);
  };

  const removeFromCart = (productId: string, color: string, size: string) => {
    setCart(prev => prev.filter(item => !(item.productId === productId && item.color === color && item.size === size)));
    showToast(language === 'fr' ? 'Article retiré du panier.' : 'Item removed from bag.', 'info');
  };

  const updateQuantity = (productId: string, color: string, size: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(productId, color, size);
      return;
    }
    setCart(prev => prev.map(item => {
      if (item.productId === productId && item.color === color && item.size === size) {
        return { ...item, quantity };
      }
      return item;
    }));
  };

  const clearCart = () => {
    setCart([]);
  };

  const cartTotalItems = cart.reduce((sum, item) => sum + item.quantity, 0);

  const toggleWishlist = (productId: string) => {
    const removing = wishlist.includes(productId);
    setWishlist(prev => {
      if (removing) {
        showToast(language === 'fr' ? 'Retiré de vos favoris.' : 'Removed from your wishlist.', 'info');
        return prev.filter(id => id !== productId);
      }
      showToast(language === 'fr' ? 'Ajouté à vos favoris.' : 'Added to your wishlist.', 'success');
      return [...prev, productId];
    });

    if (supabase && currentUser?.id) {
      (async () => {
        try {
          let { data: wl } = await supabase
            .from('wishlists')
            .select('id')
            .eq('profile_id', currentUser.id)
            .maybeSingle();
          if (!wl) {
            const { data: createdWl } = await supabase
              .from('wishlists')
              .upsert({ profile_id: currentUser.id }, { onConflict: 'profile_id' })
              .select('id')
              .maybeSingle();
            wl = createdWl;
          }
          if (!wl?.id) return;
          if (removing) {
            await supabase
              .from('wishlist_items')
              .delete()
              .eq('wishlist_id', wl.id)
              .eq('product_id', productId);
          } else {
            await supabase
              .from('wishlist_items')
              .upsert({ wishlist_id: wl.id, product_id: productId }, { onConflict: 'wishlist_id,product_id' });
          }
        } catch {
          // Non-blocking fallback to localStorage
        }
      })();
    }
  };

  const isInWishlist = (productId: string) => wishlist.includes(productId);

  const formatPrice = (amountUSD: number) => {
    const rate = fxRates[currency] || 1.0;
    const converted = amountUSD * rate;

    if (currency === 'XOF') {
      return `${Math.round(converted).toLocaleString()} CFA`;
    }
    if (currency === 'EUR') {
      return `${converted.toFixed(2)}€`;
    }
    if (currency === 'GBP') {
      return `£${converted.toFixed(2)}`;
    }
    return `$${converted.toFixed(2)}`;
  };

  const navigate = (route: string) => {
    setCurrentRoute(route);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const viewProductDetail = (productId: string) => {
    setSelectedProductId(productId);
    setCurrentRoute('product-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const signInWithEmail = async (email: string, password: string) => {
    if (!supabase) {
      return { error: 'Customer authentication requires VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' };
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    setIsAuthOpen(false);
    showToast(language === 'fr' ? 'Connexion réussie.' : 'Signed in successfully.', 'success');
    return {};
  };

  const signUpWithEmail = async (email: string, password: string, firstName: string, lastName: string) => {
    if (!supabase) {
      return { error: 'Customer authentication requires VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' };
    }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { first_name: firstName, last_name: lastName } }
    });
    if (error) return { error: error.message };
    if (data.user && data.session) {
      await supabase.from('profiles').upsert({
        user_id: data.user.id,
        first_name: firstName,
        last_name: lastName,
        email: email.toLowerCase(),
        currency,
        language
      }, { onConflict: 'user_id' });

      fetch('/api/customer/welcome-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.session.access_token}`
        },
        body: JSON.stringify({ firstName, language })
      }).catch(() => {});
    }
    setIsAuthOpen(false);
    return {
      message: language === 'fr'
        ? 'Compte créé. Vérifiez votre boîte e-mail si une confirmation est requise.'
        : 'Account created. Please check your email if verification is required.'
    };
  };

  const requestPasswordReset = async (email: string) => {
    if (!supabase) {
      return { error: 'Customer authentication requires VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' };
    }
    const redirectTo = `${window.location.origin}/reset-password`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) return { error: error.message };
    return {
      message: language === 'fr'
        ? 'E-mail de réinitialisation envoyé si un compte correspond à cette adresse.'
        : 'Password reset link sent if an account matches this email.'
    };
  };

  const updatePassword = async (newPassword: string) => {
    if (!supabase) {
      return { error: 'Supabase Auth is not configured.' };
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { error: error.message };
    return {
      message: language === 'fr' ? 'Mot de passe mis à jour.' : 'Password updated successfully.'
    };
  };

  const requestAccountDeletion = async () => {
    if (!supabase) {
      return { error: 'Supabase Auth is not configured.' };
    }
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      return { error: 'Not authenticated.' };
    }
    const res = await fetch('/api/customer/delete-request', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    const json = await res.json();
    if (!res.ok) return { error: json.error || 'Failed to submit deletion request.' };
    await logoutUser();
    return {
      message: language === 'fr'
        ? 'Votre demande de suppression de compte a été enregistrée.'
        : 'Your account deletion request has been recorded.'
    };
  };

  const getCustomerOrders = async (): Promise<OrderRecord[]> => {
    if (!supabase) return [];
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return [];
    const res = await fetch('/api/customer/orders', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json.orders) ? json.orders : [];
  };

  const logoutUser = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setCurrentUser(null);
    showToast(language === 'fr' ? 'Déconnexion réussie.' : 'Logged out successfully.', 'info');
    navigate('home');
  };

  const updateProfile = async (updates: Partial<UserProfile>) => {
    if (supabase && currentUser?.id) {
      await supabase
        .from('profiles')
        .update({
          first_name: updates.firstName ?? currentUser.firstName,
          last_name: updates.lastName ?? currentUser.lastName,
          avatar_url: updates.avatarUrl ?? currentUser.avatarUrl ?? null,
          country: updates.country ?? currentUser.country,
          currency: updates.currency ?? currency,
          language: updates.language ?? language,
          newsletter_subscribed: updates.newsletterSubscribed ?? currentUser.newsletterSubscribed,
          updated_at: new Date().toISOString()
        })
        .eq('id', currentUser.id);
    }
    setCurrentUser(prev => prev ? { ...prev, ...updates } : null);
    showToast(language === 'fr' ? 'Profil mis à jour.' : 'Profile updated successfully.', 'success');
  };

  const saveShippingAddress = async (address: Omit<ShippingAddress, 'id'>): Promise<{ error?: string }> => {
    if (!supabase || !currentUser?.id) {
      return { error: language === 'fr' ? 'Connexion requise pour enregistrer une adresse.' : 'Sign in required to save an address.' };
    }
    const { data, error } = await supabase
      .from('shipping_addresses')
      .insert({
        profile_id: currentUser.id,
        full_name: address.fullName.trim(),
        address_line: address.addressLine.trim(),
        city: address.city.trim(),
        postal_code: address.postalCode.trim(),
        country: address.country.trim(),
        phone: address.phone.trim() || null
      })
      .select('*')
      .single();
    if (error || !data) {
      return { error: error?.message || 'Failed to save shipping address.' };
    }
    const saved: ShippingAddress = {
      id: data.id,
      fullName: data.full_name,
      addressLine: data.address_line,
      city: data.city,
      postalCode: data.postal_code,
      country: data.country,
      phone: data.phone || ''
    };
    setCurrentUser(prev => prev ? { ...prev, addresses: [saved, ...prev.addresses] } : null);
    showToast(language === 'fr' ? 'Adresse enregistrée.' : 'Shipping address saved.', 'success');
    return {};
  };

  const deleteShippingAddress = async (addressId: string): Promise<{ error?: string }> => {
    if (!supabase || !currentUser?.id) {
      return { error: 'Not authenticated.' };
    }
    const { error } = await supabase
      .from('shipping_addresses')
      .delete()
      .eq('id', addressId)
      .eq('profile_id', currentUser.id);
    if (error) {
      return { error: error.message };
    }
    setCurrentUser(prev =>
      prev ? { ...prev, addresses: prev.addresses.filter(a => a.id !== addressId) } : null
    );
    showToast(language === 'fr' ? 'Adresse supprimée.' : 'Address removed.', 'info');
    return {};
  };

  const applyDiscount = (code: string) => {
    const clean = code.trim().toUpperCase();
    if (clean === 'KILNIE10' || clean === 'WELCOME20') {
      setAppliedDiscount(clean);
      showToast(
        language === 'fr' ? `Code promo « ${clean} » appliqué.` : `Promo code "${clean}" applied.`,
        'success'
      );
      return true;
    }
    showToast(language === 'fr' ? 'Code promo invalide.' : 'Invalid promo code.', 'error');
    return false;
  };

  return (
    <StoreContext.Provider value={{
      cart,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      cartTotalItems,
      wishlist,
      toggleWishlist,
      isInWishlist,
      currency,
      setCurrency,
      fxRates,
      fxSource,
      formatPrice,
      language,
      setLanguage,
      t,
      storeSettings,
      refreshStoreSettings,
      isCartOpen,
      setIsCartOpen,
      isAuthOpen,
      setIsAuthOpen,
      currentUser,
      signInWithEmail,
      signUpWithEmail,
      requestPasswordReset,
      updatePassword,
      requestAccountDeletion,
      getCustomerOrders,
      logoutUser,
      updateProfile,
      saveShippingAddress,
      deleteShippingAddress,
      currentRoute,
      navigate,
      selectedProductId,
      viewProductDetail,
      toasts,
      showToast,
      discountCode,
      setDiscountCode,
      appliedDiscount,
      setAppliedDiscount,
      applyDiscount
    }}>
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};
