export interface ProductVariant {
  id: string;
  color: string;
  size: string;
  printfulVariantId: number;
  printfulSyncVariantId?: number;
  price?: number | null;
  costPrice?: number | null;
  inStock: boolean;
  availabilityStatus?: string;
  sku?: string | null;
  previewImageUrl?: string | null;
}

export interface ProductReview {
  id: string;
  authorName: string;
  rating: number;
  comment: string;
  verifiedPurchase: boolean;
  createdAt: string;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  collection: string;
  price: number;
  compareAtPrice: number | null;
  costPrice?: number | null;
  description: string;
  materialInfo?: string;
  careInstructions?: string;
  images: string[];
  colors: string[];
  sizes: string[];
  printfulProductId: number;
  isPublished: boolean;
  isBestSeller: boolean;
  isNewArrival: boolean;
  rating?: number | null;
  reviewsCount?: number;
  reviews?: ProductReview[];
  variants: ProductVariant[];
}

export interface CartItem {
  productId: string;
  product: Product;
  quantity: number;
  color: string;
  size: string;
  printfulVariantId: number;
  printfulSyncVariantId?: number;
}

export type Currency = 'USD' | 'EUR' | 'GBP' | 'XOF';
export type Language = 'en' | 'fr';

export interface UserProfile {
  id?: string;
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

export interface OrderRecord {
  id?: string;
  orderId: string;
  customerEmail: string;
  shippingAddress: ShippingAddress;
  subtotalUSD: number;
  discountUSD: number;
  shippingUSD: number;
  taxUSD: number;
  totalUSD: number;
  currency: string;
  language?: Language;
  paymentStatus: 'pending' | 'paid' | 'failed' | 'cancelled' | 'refunded';
  fulfillmentStatus: 'unfulfilled' | 'pending_config' | 'processing' | 'fulfilled' | 'cancelled';
  printfulOrderId?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  items: any[];
  createdAt: string;
}

export interface StoreSettings {
  storeName: string;
  tagline: string;
  announcementEn: string;
  announcementFr: string;
  freeShippingThresholdUSD: number;
  supportEmail: string;
}

export interface PaymentCapabilities {
  provider: 'saspay';
  configured: boolean;
  environment: 'sandbox' | 'live';
  apiBaseUrl: string;
  webhookConfigured: boolean;
  supportedDisplayCurrencies: Currency[];
  supportedMethods: string[];
  ready: boolean;
  configurationWarning?: string | null;
  statusMessage: string;
}

export interface CheckoutSessionRecord {
  sessionId: string;
  idempotencyKey: string;
  paymentReference: string;
  customerEmail: string;
  shippingAddress: ShippingAddress;
  items: any[];
  subtotalUSD: number;
  discountUSD: number;
  shippingUSD: number;
  taxUSD: number;
  totalUSD: number;
  displayCurrency: Currency;
  payableDisplayAmount: number;
  payableXOF: number;
  chargeCurrency: string;
  chargeAmount: number;
  language: Language;
  paymentProvider: 'saspay';
  saspaySessionId?: string | null;
  saspayPaymentId?: string | null;
  status: 'pending' | 'completed' | 'failed' | 'cancelled';
  createdOrderId?: string | null;
  createdAt: string;
}
