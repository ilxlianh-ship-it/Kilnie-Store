import React, { createContext, useContext, useState, useEffect } from 'react';
import { Product, CartItem, Currency, Language, UserProfile, ShippingAddress } from '../types';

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
  
  wishlist: string[]; // product IDs
  toggleWishlist: (productId: string) => void;
  isInWishlist: (productId: string) => boolean;

  currency: Currency;
  setCurrency: (c: Currency) => void;
  formatPrice: (amountUSD: number) => string;

  language: Language;
  setLanguage: (l: Language) => void;

  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;

  isAuthOpen: boolean;
  setIsAuthOpen: (open: boolean) => void;

  currentUser: UserProfile | null;
  loginUser: (email: string, firstName: string, lastName: string) => void;
  logoutUser: () => void;
  updateProfile: (updates: Partial<UserProfile>) => void;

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

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [cart, setCart] = useState<CartItem[]>(() => {
    const saved = localStorage.getItem('pastel_cart');
    return saved ? JSON.parse(saved) : [];
  });

  const [wishlist, setWishlist] = useState<string[]>(() => {
    const saved = localStorage.getItem('pastel_wishlist');
    return saved ? JSON.parse(saved) : [];
  });

  const [currency, setCurrencyState] = useState<Currency>(() => {
    return (localStorage.getItem('pastel_currency') as Currency) || 'USD';
  });

  const [language, setLanguageState] = useState<Language>(() => {
    return (localStorage.getItem('pastel_language') as Language) || 'en';
  });

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem('pastel_user');
    return saved ? JSON.parse(saved) : {
      firstName: 'Sophie',
      lastName: 'Laurent',
      email: 'sophie.laurent@example.com',
      country: 'France',
      currency: 'EUR',
      language: 'en',
      newsletterSubscribed: true,
      addresses: [
        {
          id: 'addr_1',
          fullName: 'Sophie Laurent',
          addressLine: '14 Rue de la Paix',
          city: 'Paris',
          postalCode: '75001',
          country: 'France',
          phone: '+33 6 12 34 56 78'
        }
      ]
    };
  });

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [currentRoute, setCurrentRoute] = useState('home');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [discountCode, setDiscountCode] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState('');

  useEffect(() => {
    localStorage.setItem('pastel_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('pastel_wishlist', JSON.stringify(wishlist));
  }, [wishlist]);

  useEffect(() => {
    localStorage.setItem('pastel_currency', currency);
  }, [currency]);

  useEffect(() => {
    localStorage.setItem('pastel_language', language);
  }, [language]);

  useEffect(() => {
    if (currentUser) {
      localStorage.setItem('pastel_user', JSON.stringify(currentUser));
    } else {
      localStorage.removeItem('pastel_user');
    }
  }, [currentUser]);

  const setCurrency = (c: Currency) => {
    setCurrencyState(c);
    showToast(`Currency changed to ${c}`, 'info');
  };

  const setLanguage = (l: Language) => {
    setLanguageState(l);
    showToast(l === 'fr' ? 'Langue changée en Français' : 'Language changed to English', 'info');
  };

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  };

  const addToCart = (product: Product, color: string, size: string, quantity = 1) => {
    const variant = product.variants.find(v => v.color === color && v.size === size) || product.variants[0];
    const printfulVariantId = variant ? variant.printfulVariantId : 7712341;

    setCart(prev => {
      const existingIndex = prev.findIndex(
        item => item.productId === product.id && item.color === color && item.size === size
      );
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex].quantity += quantity;
        return updated;
      } else {
        return [...prev, { productId: product.id, product, quantity, color, size, printfulVariantId }];
      }
    });

    showToast(`Added "${product.name}" (${color}, ${size}) to your shopping bag!`, 'success');
    setIsCartOpen(true);
  };

  const removeFromCart = (productId: string, color: string, size: string) => {
    setCart(prev => prev.filter(item => !(item.productId === productId && item.color === color && item.size === size)));
    showToast('Item removed from bag.', 'info');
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
    setWishlist(prev => {
      if (prev.includes(productId)) {
        showToast('Removed from your wishlist.', 'info');
        return prev.filter(id => id !== productId);
      } else {
        showToast('Added to your wishlist.', 'success');
        return [...prev, productId];
      }
    });
  };

  const isInWishlist = (productId: string) => wishlist.includes(productId);

  const formatPrice = (amountUSD: number) => {
    const rates: Record<Currency, { rate: number; symbol: string; position: 'pre' | 'post' }> = {
      USD: { rate: 1.0, symbol: '$', position: 'pre' },
      EUR: { rate: 0.92, symbol: '€', position: 'post' },
      GBP: { rate: 0.79, symbol: '£', position: 'pre' },
      XOF: { rate: 615.5, symbol: ' CFA', position: 'post' }
    };

    const cfg = rates[currency] || rates.USD;
    const converted = amountUSD * cfg.rate;

    if (currency === 'XOF') {
      return `${Math.round(converted).toLocaleString()} CFA`;
    }
    if (cfg.position === 'pre') {
      return `${cfg.symbol}${converted.toFixed(2)}`;
    }
    return `${converted.toFixed(2)}${cfg.symbol}`;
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

  const loginUser = (email: string, firstName: string, lastName: string) => {
    setCurrentUser({
      firstName,
      lastName,
      email,
      country: 'United States',
      currency: 'USD',
      language: 'en',
      newsletterSubscribed: true,
      addresses: []
    });
    setIsAuthOpen(false);
    showToast(`Welcome back, ${firstName}!`, 'success');
  };

  const logoutUser = () => {
    setCurrentUser(null);
    showToast('Logged out successfully.', 'info');
    navigate('home');
  };

  const updateProfile = (updates: Partial<UserProfile>) => {
    setCurrentUser(prev => prev ? { ...prev, ...updates } : null);
    showToast('Profile updated successfully.', 'success');
  };

  const applyDiscount = (code: string) => {
    const clean = code.trim().toUpperCase();
    if (clean === 'PASTEL10' || clean === 'DREAM10' || clean === 'WELCOME20') {
      setAppliedDiscount(clean);
      showToast(`Promo code "${clean}" applied successfully!`, 'success');
      return true;
    } else {
      showToast('Invalid promo code. Try PASTEL10', 'error');
      return false;
    }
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
      formatPrice,
      language,
      setLanguage,
      isCartOpen,
      setIsCartOpen,
      isAuthOpen,
      setIsAuthOpen,
      currentUser,
      loginUser,
      logoutUser,
      updateProfile,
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
