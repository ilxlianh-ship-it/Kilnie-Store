export interface ProductVariant {
  id: string;
  color: string;
  size: string;
  printfulVariantId: number;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  compareAtPrice: number | null;
  description: string;
  images: string[];
  colors: string[];
  sizes: string[];
  printfulProductId: number;
  rating: number;
  reviewsCount: number;
  isBestSeller: boolean;
  isNewArrival: boolean;
  variants: ProductVariant[];
}

export interface CartItem {
  productId: string;
  product: Product;
  quantity: number;
  color: string;
  size: string;
  printfulVariantId: number;
}

export type Currency = 'USD' | 'EUR' | 'GBP' | 'XOF';
export type Language = 'en' | 'fr';

export interface UserProfile {
  firstName: string;
  lastName: string;
  email: string;
  avatarUrl?: string;
  country: string;
  currency: Currency;
  language: Language;
  newsletterSubscribed: boolean;
  addresses: ShippingAddress[];
}

export interface ShippingAddress {
  id: string;
  fullName: string;
  addressLine: string;
  city: string;
  postalCode: string;
  country: string;
  phone: string;
}
