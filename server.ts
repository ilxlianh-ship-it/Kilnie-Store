import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  getEnvAdminPasscode,
  hashPassword,
  verifyPassword,
  verifyEnvPasscode,
  getMemoryAdminHash,
  setMemoryAdminHash,
  signAdminToken,
  verifyAdminToken,
  requireAdmin
} from './src/server/adminAuth';
import {
  isSupabaseConfigured,
  verifySupabaseCustomerToken,
  testSupabaseConnection,
  getStoredAdminHash,
  saveStoredAdminHash,
  getStoreSettingsFromDb,
  updateStoreSettingsInDb,
  getAllProductsFromDb,
  getProductByIdFromDb,
  upsertSyncedProducts,
  updateAdminProductInDb,
  createOrderInDb,
  getOrderByOrderId,
  getOrderByPrintfulOrderId,
  listOrdersForAdmin,
  listOrdersByCustomerEmail,
  updateOrderStatusInDb,
  recordPaymentAttempt,
  addNewsletterSubscriber,
  saveContactMessage,
  markCustomerDeletionRequested
} from './src/server/supabaseAdmin';
import {
  isPrintfulConfigured,
  testPrintfulConnection,
  fetchPrintfulSyncProducts,
  calculatePrintfulShippingRates,
  createPrintfulOrder,
  fetchPrintfulOrderStatus,
  verifyPrintfulWebhookSignature
} from './src/server/printful';
import { getExchangeRates, SupportedCurrency } from './src/server/fxRates';
import {
  isSasPayConfigured,
  initializeSasPayPayment,
  verifySasPayPayment,
  verifySasPayWebhookSignature
} from './src/server/saspay';
import { isEmailConfigured, sendTransactionalEmail } from './src/server/emails';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({
  verify: (req: any, _res, buf) => {
    req.rawBody = buf.toString('utf8');
  }
}));

const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const COUNTRY_NAME_TO_ISO: Record<string, string> = {
  'united states': 'US',
  'usa': 'US',
  'us': 'US',
  'france': 'FR',
  'fr': 'FR',
  'united kingdom': 'GB',
  'uk': 'GB',
  'gb': 'GB',
  'canada': 'CA',
  'ca': 'CA',
  'senegal': 'SN',
  'sn': 'SN',
  'ivory coast': 'CI',
  "cote d'ivoire": 'CI',
  'ci': 'CI',
  'germany': 'DE',
  'de': 'DE',
  'belgium': 'BE',
  'be': 'BE',
  'switzerland': 'CH',
  'ch': 'CH'
};

function resolveCountryCode(country: string): string {
  const clean = String(country || '').trim().toLowerCase();
  if (clean.length === 2) return clean.toUpperCase();
  return COUNTRY_NAME_TO_ISO[clean] || 'US';
}

async function getActiveAdminHash(): Promise<string | null> {
  const dbHash = await getStoredAdminHash();
  if (dbHash) return dbHash;
  return getMemoryAdminHash();
}

async function fulfillPaidOrderWithPrintful(orderId: string): Promise<{
  triggered: boolean;
  printfulOrderId?: string;
  error?: string;
}> {
  const order = await getOrderByOrderId(orderId);
  if (!order) return { triggered: false, error: 'Order not found' };
  if (order.paymentStatus !== 'paid') return { triggered: false, error: 'Payment not verified yet' };
  if (order.printfulOrderId) return { triggered: true, printfulOrderId: order.printfulOrderId };

  if (!isPrintfulConfigured()) {
    await updateOrderStatusInDb(orderId, { fulfillmentStatus: 'pending_config' });
    return { triggered: false, error: 'PRINTFUL_API_KEY not configured' };
  }

  const addr = order.shippingAddress || ({} as any);
  const pfResult = await createPrintfulOrder({
    externalId: order.orderId,
    recipient: {
      name: addr.fullName || 'KILNIE Customer',
      address1: addr.addressLine || '',
      city: addr.city || '',
      country_code: resolveCountryCode(addr.country || 'US'),
      zip: addr.postalCode || '',
      email: order.customerEmail,
      phone: addr.phone || ''
    },
    items: order.items.map((it: any) => ({
      sync_variant_id: it.printful_sync_variant_id || it.printfulSyncVariantId || undefined,
      variant_id: it.printful_variant_id || it.printfulVariantId,
      quantity: Number(it.quantity) || 1
    })),
    confirm: true
  });

  if (pfResult.ok && pfResult.printfulOrderId) {
    await updateOrderStatusInDb(orderId, {
      fulfillmentStatus: 'processing',
      printfulOrderId: pfResult.printfulOrderId
    });
    return { triggered: true, printfulOrderId: pfResult.printfulOrderId };
  }

  await updateOrderStatusInDb(orderId, { fulfillmentStatus: 'pending_config' });
  return { triggered: false, error: pfResult.error };
}

// --- Public Store Configuration & FX Rates ---

app.get('/api/exchange-rates', async (_req, res) => {
  try {
    const snapshot = await getExchangeRates();
    res.json(snapshot);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load exchange rates' });
  }
});

app.get('/api/settings', async (_req, res) => {
  try {
    const settings = await getStoreSettingsFromDb();
    res.json(settings);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load store settings' });
  }
});

// --- Private Store Management Auth Routes ---

app.get('/api/admin/auth/status', async (req, res) => {
  try {
    const envConfigured = Boolean(getEnvAdminPasscode());
    const storedHash = await getActiveAdminHash();
    const needsSetup = !envConfigured && !storedHash;

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const authenticated = token ? verifyAdminToken(token) : false;

    res.json({ envConfigured, needsSetup, authenticated });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to check auth status' });
  }
});

app.post('/api/admin/auth/setup', async (req, res) => {
  try {
    const envConfigured = Boolean(getEnvAdminPasscode());
    const existingHash = await getActiveAdminHash();
    if (envConfigured || existingHash) {
      return res.status(409).json({ error: 'Store management credentials are already configured.' });
    }

    const { password } = req.body || {};
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const hash = hashPassword(password);
    const savedToDb = await saveStoredAdminHash(hash);
    if (!savedToDb) {
      setMemoryAdminHash(hash);
    }

    const token = signAdminToken();
    res.json({ success: true, token });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to initialize admin credentials' });
  }
});

app.post('/api/admin/auth/login', async (req, res) => {
  try {
    const { password } = req.body || {};
    if (typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Passcode is required.' });
    }

    const envConfigured = Boolean(getEnvAdminPasscode());
    let valid = false;

    if (envConfigured) {
      valid = verifyEnvPasscode(password);
    } else {
      const storedHash = await getActiveAdminHash();
      if (!storedHash) {
        return res.status(400).json({ error: 'No admin passcode configured yet. Complete initial setup first.' });
      }
      valid = verifyPassword(password, storedHash);
    }

    if (!valid) {
      return res.status(401).json({ error: 'Invalid store owner passcode.' });
    }

    const token = signAdminToken();
    res.json({ success: true, token });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Login failed' });
  }
});

// --- Public Storefront Catalog Routes (Published only, no production costs) ---

app.get('/api/products', async (req, res) => {
  try {
    const { category, collection, search, sort, isBestSeller, isNewArrival } = req.query;
    let result = await getAllProductsFromDb(false, true);

    if (category && category !== 'All') {
      result = result.filter(p => p.category.toLowerCase() === String(category).toLowerCase());
    }

    if (collection && collection !== 'All') {
      result = result.filter(p => (p.collection || 'Signature').toLowerCase() === String(collection).toLowerCase());
    }

    if (isBestSeller === 'true') {
      result = result.filter(p => p.isBestSeller);
    }

    if (isNewArrival === 'true') {
      result = result.filter(p => p.isNewArrival);
    }

    if (search) {
      const q = String(search).toLowerCase();
      result = result.filter(p =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (p.collection || '').toLowerCase().includes(q)
      );
    }

    if (sort === 'price-asc') {
      result.sort((a, b) => a.price - b.price);
    } else if (sort === 'price-desc') {
      result.sort((a, b) => b.price - a.price);
    } else if (sort === 'newest') {
      result.sort((a, b) => (b.isNewArrival ? 1 : 0) - (a.isNewArrival ? 1 : 0));
    } else if (sort === 'popularity') {
      result.sort((a, b) => (b.isBestSeller ? 1 : 0) - (a.isBestSeller ? 1 : 0));
    }

    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load products' });
  }
});

app.get('/api/products/:id', async (req, res) => {
  try {
    const prod = await getProductByIdFromDb(req.params.id, false, true);
    if (!prod) {
      return res.status(404).json({ error: 'Product not found' });
    }
    res.json(prod);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load product' });
  }
});

app.get('/api/categories', async (_req, res) => {
  try {
    const published = await getAllProductsFromDb(false, true);
    const dynamicCategories = Array.from(new Set(published.map(p => p.category).filter(Boolean)));
    res.json(['All', ...dynamicCategories]);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load categories' });
  }
});

app.get('/api/collections', async (_req, res) => {
  try {
    const published = await getAllProductsFromDb(false, true);
    const map = new Map<string, { name: string; count: number; image: string | null }>();
    for (const p of published) {
      const colName = p.collection || 'Signature';
      const current = map.get(colName);
      if (!current) {
        map.set(colName, { name: colName, count: 1, image: p.images[0] || null });
      } else {
        current.count += 1;
        if (!current.image && p.images[0]) current.image = p.images[0];
      }
    }
    res.json(Array.from(map.values()));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load collections' });
  }
});

// --- Protected Store Owner Management & Printful Sync Routes ---

app.get('/api/admin/status', requireAdmin, async (_req, res) => {
  try {
    const [printful, supabase, fxSnapshot] = await Promise.all([
      testPrintfulConnection(),
      testSupabaseConnection(),
      getExchangeRates()
    ]);

    res.json({
      printful,
      supabase,
      sasPayConfigured: isSasPayConfigured(),
      emailConfigured: isEmailConfigured(),
      fxSource: fxSnapshot.source,
      fxUpdatedAt: fxSnapshot.updatedAt
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to retrieve integration status' });
  }
});

app.get('/api/admin/products', requireAdmin, async (_req, res) => {
  try {
    const all = await getAllProductsFromDb(true, false);
    res.json(all);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load admin catalog' });
  }
});

app.get('/api/admin/printful/products', requireAdmin, async (_req, res) => {
  if (!isPrintfulConfigured()) {
    return res.status(400).json({ error: 'PRINTFUL_API_KEY is not configured.' });
  }
  try {
    const products = await fetchPrintfulSyncProducts();
    res.json({ count: products.length, products });
  } catch (err: any) {
    res.status(502).json({ error: err.message || 'Failed to fetch Printful catalog' });
  }
});

app.put('/api/admin/products/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body || {};

    if (body.price !== undefined && (typeof body.price !== 'number' || body.price < 0)) {
      return res.status(400).json({ error: 'Retail price must be a non-negative number.' });
    }
    if (body.isPublished === true && typeof body.price === 'number' && body.price <= 0) {
      return res.status(400).json({ error: 'Set a retail price greater than $0.00 before publishing.' });
    }

    const updated = await updateAdminProductInDb(id, {
      name: typeof body.name === 'string' ? body.name.trim() : undefined,
      category: typeof body.category === 'string' ? body.category.trim() : undefined,
      collection: typeof body.collection === 'string' ? body.collection.trim() : undefined,
      price: typeof body.price === 'number' ? body.price : undefined,
      compareAtPrice: body.compareAtPrice === null || typeof body.compareAtPrice === 'number' ? body.compareAtPrice : undefined,
      description: typeof body.description === 'string' ? body.description.trim() : undefined,
      materialInfo: typeof body.materialInfo === 'string' ? body.materialInfo.trim() : undefined,
      careInstructions: typeof body.careInstructions === 'string' ? body.careInstructions.trim() : undefined,
      images: Array.isArray(body.images) ? body.images : undefined,
      isPublished: typeof body.isPublished === 'boolean' ? body.isPublished : undefined,
      isBestSeller: typeof body.isBestSeller === 'boolean' ? body.isBestSeller : undefined,
      isNewArrival: typeof body.isNewArrival === 'boolean' ? body.isNewArrival : undefined,
      variants: Array.isArray(body.variants) ? body.variants : undefined
    });

    if (!updated) {
      return res.status(404).json({ error: 'Product not found' });
    }

    res.json({ success: true, product: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to update product' });
  }
});

app.post('/api/printful/sync', requireAdmin, async (_req, res) => {
  if (!isPrintfulConfigured()) {
    return res.status(400).json({
      error: 'PRINTFUL_API_KEY environment variable is not configured.'
    });
  }

  try {
    const syncedInputs = await fetchPrintfulSyncProducts();
    const { syncedCount, products } = await upsertSyncedProducts(syncedInputs);

    res.json({
      success: true,
      message: syncedCount > 0
        ? `Synchronized ${syncedCount} product(s) from Printful.`
        : 'Connected to Printful, but your store currently has 0 active sync products.',
      syncedCount,
      persistedToSupabase: isSupabaseConfigured(),
      productsCount: products.length
    });
  } catch (err: any) {
    res.status(502).json({ error: err.message || 'Failed to synchronize with Printful API' });
  }
});

app.get('/api/admin/orders', requireAdmin, async (_req, res) => {
  try {
    const orders = await listOrdersForAdmin();
    res.json(orders);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to list orders' });
  }
});

app.post('/api/admin/orders/:orderId/sync-fulfillment', requireAdmin, async (req, res) => {
  try {
    const order = await getOrderByOrderId(req.params.orderId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (!order.printfulOrderId && order.paymentStatus === 'paid') {
      const dispatch = await fulfillPaidOrderWithPrintful(order.orderId);
      const updated = await getOrderByOrderId(order.orderId);
      return res.json({ success: dispatch.triggered, order: updated, error: dispatch.error });
    }

    if (!order.printfulOrderId) {
      return res.status(400).json({ error: 'Order has not been paid or submitted to Printful yet.' });
    }

    const pfStatus = await fetchPrintfulOrderStatus(order.printfulOrderId);
    if (!pfStatus.ok) {
      return res.status(502).json({ error: pfStatus.error || 'Failed to query Printful order status' });
    }

    const nextFulfillment =
      pfStatus.status === 'fulfilled' ? 'fulfilled' :
      pfStatus.status === 'canceled' ? 'cancelled' :
      'processing';

    const previousTracking = order.trackingNumber;
    const updated = await updateOrderStatusInDb(order.orderId, {
      fulfillmentStatus: nextFulfillment,
      trackingNumber: pfStatus.trackingNumber ?? order.trackingNumber,
      trackingUrl: pfStatus.trackingUrl ?? order.trackingUrl
    });

    if (updated && pfStatus.trackingNumber && pfStatus.trackingNumber !== previousTracking) {
      await sendTransactionalEmail({
        to: updated.customerEmail,
        type: nextFulfillment === 'fulfilled' ? 'shipping_confirmation' : 'tracking_update',
        language: updated.language,
        order: updated
      });
    }

    res.json({ success: true, order: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Fulfillment sync error' });
  }
});

app.put('/api/admin/settings', requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const saved = await updateStoreSettingsInDb({
      storeName: typeof body.storeName === 'string' ? body.storeName.trim() : undefined,
      tagline: typeof body.tagline === 'string' ? body.tagline.trim() : undefined,
      announcementEn: typeof body.announcementEn === 'string' ? body.announcementEn.trim() : undefined,
      announcementFr: typeof body.announcementFr === 'string' ? body.announcementFr.trim() : undefined,
      freeShippingThresholdUSD: typeof body.freeShippingThresholdUSD === 'number' && body.freeShippingThresholdUSD >= 0
        ? body.freeShippingThresholdUSD
        : undefined,
      supportEmail: typeof body.supportEmail === 'string' ? body.supportEmail.trim() : undefined
    });
    res.json({ success: true, settings: saved });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to update store settings' });
  }
});

// --- Trusted Server-Side Cart, Shipping & Checkout Routes ---

app.post('/api/shipping/rates', async (req, res) => {
  try {
    const { items, recipient } = req.body || {};
    if (!recipient?.country || !recipient?.addressLine || !recipient?.city || !recipient?.postalCode) {
      return res.status(400).json({ available: false, error: 'Complete shipping address is required for live rates.' });
    }
    if (!isPrintfulConfigured()) {
      return res.json({ available: false, reason: 'PRINTFUL_API_KEY not configured' });
    }

    const published = await getAllProductsFromDb(false, true);
    const shippingItems: { variant_id: number; quantity: number }[] = [];

    if (Array.isArray(items)) {
      for (const item of items) {
        const prod = published.find(p => p.id === item.productId);
        if (!prod) continue;
        const variant = prod.variants.find(v => v.color === item.color && v.size === item.size && v.inStock);
        if (!variant) continue;
        shippingItems.push({
          variant_id: variant.printfulVariantId,
          quantity: Math.max(1, Math.floor(Number(item.quantity) || 1))
        });
      }
    }

    if (shippingItems.length === 0) {
      return res.status(400).json({ available: false, error: 'No valid cart items.' });
    }

    const pfRate = await calculatePrintfulShippingRates(
      {
        address1: String(recipient.addressLine),
        city: String(recipient.city),
        country_code: resolveCountryCode(recipient.country),
        zip: String(recipient.postalCode)
      },
      shippingItems
    );

    res.json(pfRate);
  } catch (err: any) {
    res.status(500).json({ available: false, error: err.message || 'Failed to estimate shipping' });
  }
});

app.post('/api/cart/calculate', async (req, res) => {
  try {
    const { items, currency = 'USD', discountCode, shippingRecipient } = req.body || {};
    const [published, fxSnapshot, settings] = await Promise.all([
      getAllProductsFromDb(false, true),
      getExchangeRates(),
      getStoreSettingsFromDb()
    ]);

    let subtotalUSD = 0;
    const shippingItems: { variant_id: number; quantity: number }[] = [];

    if (Array.isArray(items)) {
      for (const item of items) {
        const prod = published.find(p => p.id === item.productId);
        if (!prod) continue;
        const variant = prod.variants.find(
          v => v.color === item.color && v.size === item.size && v.inStock
        );
        if (!variant) continue;

        const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
        const unitPrice = variant.price && variant.price > 0 ? variant.price : prod.price;
        subtotalUSD += unitPrice * qty;
        shippingItems.push({ variant_id: variant.printfulVariantId, quantity: qty });
      }
    }

    let discountUSD = 0;
    const cleanCode = typeof discountCode === 'string' ? discountCode.trim().toUpperCase() : '';
    if (cleanCode === 'KILNIE10') {
      discountUSD = subtotalUSD * 0.10;
    } else if (cleanCode === 'WELCOME20') {
      discountUSD = subtotalUSD * 0.20;
    }

    let shippingUSD = 0;
    let shippingEstimated = false;
    const threshold = settings.freeShippingThresholdUSD ?? 75;

    if (
      shippingItems.length > 0 &&
      shippingRecipient?.country &&
      shippingRecipient?.addressLine &&
      shippingRecipient?.city &&
      shippingRecipient?.postalCode &&
      isPrintfulConfigured()
    ) {
      const pfRate = await calculatePrintfulShippingRates(
        {
          address1: String(shippingRecipient.addressLine),
          city: String(shippingRecipient.city),
          country_code: resolveCountryCode(shippingRecipient.country),
          zip: String(shippingRecipient.postalCode)
        },
        shippingItems
      );
      if (pfRate.available && typeof pfRate.lowestRateUSD === 'number') {
        shippingUSD = subtotalUSD >= threshold ? 0 : pfRate.lowestRateUSD;
        shippingEstimated = true;
      }
    }

    const taxUSD = 0;
    const totalUSD = Math.max(0, subtotalUSD - discountUSD + shippingUSD + taxUSD);
    const rate = fxSnapshot.rates[(currency as SupportedCurrency)] || 1.0;

    res.json({
      subtotalUSD,
      discountUSD,
      shippingUSD,
      shippingEstimated,
      taxUSD,
      totalUSD,
      subtotal: subtotalUSD * rate,
      discount: discountUSD * rate,
      shipping: shippingUSD * rate,
      tax: taxUSD * rate,
      total: totalUSD * rate,
      currency,
      fxSource: fxSnapshot.source
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Cart calculation error' });
  }
});

app.post('/api/checkout/initiate', async (req, res) => {
  try {
    const { items, shippingAddress, customerEmail, currency = 'USD', language = 'en', discountCode } = req.body || {};

    if (!Array.isArray(items) || items.length === 0 || !customerEmail || !shippingAddress) {
      return res.status(400).json({ error: 'Missing required checkout information.' });
    }

    const emailClean = String(customerEmail).trim().toLowerCase();
    if (!emailClean.includes('@')) {
      return res.status(400).json({ error: 'A valid email address is required.' });
    }

    const [published, fxSnapshot, settings] = await Promise.all([
      getAllProductsFromDb(false, true),
      getExchangeRates(),
      getStoreSettingsFromDb()
    ]);

    let subtotalUSD = 0;
    const orderItems: any[] = [];
    const shippingItems: { variant_id: number; quantity: number }[] = [];

    for (const item of items) {
      const prod = published.find(p => p.id === item.productId);
      if (!prod) {
        return res.status(400).json({ error: `Product unavailable: ${item.productId}` });
      }
      const variant = prod.variants.find(
        v => v.color === item.color && v.size === item.size && v.inStock
      );
      if (!variant) {
        return res.status(400).json({ error: `Selected variant (${item.color} / ${item.size}) is currently unavailable.` });
      }

      const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
      const unitPrice = variant.price && variant.price > 0 ? variant.price : prod.price;
      subtotalUSD += unitPrice * qty;

      orderItems.push({
        productId: prod.id,
        name: prod.name,
        price: unitPrice,
        quantity: qty,
        color: variant.color,
        size: variant.size,
        printfulVariantId: variant.printfulVariantId,
        printfulSyncVariantId: variant.printfulSyncVariantId
      });
      shippingItems.push({ variant_id: variant.printfulVariantId, quantity: qty });
    }

    const cleanCode = typeof discountCode === 'string' ? discountCode.trim().toUpperCase() : '';
    let discountUSD = 0;
    if (cleanCode === 'KILNIE10') discountUSD = subtotalUSD * 0.10;
    else if (cleanCode === 'WELCOME20') discountUSD = subtotalUSD * 0.20;

    let shippingUSD = 0;
    const threshold = settings.freeShippingThresholdUSD ?? 75;
    if (isPrintfulConfigured() && shippingItems.length > 0 && shippingAddress.country && shippingAddress.postalCode) {
      const pfRate = await calculatePrintfulShippingRates(
        {
          address1: String(shippingAddress.addressLine || ''),
          city: String(shippingAddress.city || ''),
          country_code: resolveCountryCode(shippingAddress.country),
          zip: String(shippingAddress.postalCode || '')
        },
        shippingItems
      );
      if (pfRate.available && typeof pfRate.lowestRateUSD === 'number') {
        shippingUSD = subtotalUSD >= threshold ? 0 : pfRate.lowestRateUSD;
      }
    }

    const taxUSD = 0;
    const totalUSD = Math.max(0, subtotalUSD - discountUSD + shippingUSD + taxUSD);

    if (!isSasPayConfigured()) {
      return res.status(503).json({
        success: false,
        mode: 'unconfigured',
        error: 'SasPay payment gateway credentials (SASPAY_API_KEY) are not configured yet. Real payments cannot be processed until active credentials are set.'
      });
    }

    const orderId = 'KIL-' + Math.random().toString(36).substring(2, 8).toUpperCase();
    const idempotencyKey = String(req.headers['x-idempotency-key'] || `idemp_${Date.now()}`);
    const origin = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

    const targetCurrency: SupportedCurrency = ['USD', 'EUR', 'GBP', 'XOF'].includes(currency) ? currency : 'USD';
    const rate = fxSnapshot.rates[targetCurrency] || 1.0;
    const payableAmount = targetCurrency === 'XOF'
      ? Math.round(totalUSD * rate)
      : Number((totalUSD * rate).toFixed(2));

    const createdOrder = await createOrderInDb({
      orderId,
      idempotencyKey,
      customerEmail: emailClean,
      shippingAddress,
      subtotalUSD,
      discountUSD,
      shippingUSD,
      taxUSD,
      totalUSD,
      currency: targetCurrency,
      language: language === 'fr' ? 'fr' : 'en',
      paymentStatus: 'pending',
      fulfillmentStatus: 'unfulfilled',
      items: orderItems
    });

    const sasPayInit = await initializeSasPayPayment({
      orderId,
      amount: payableAmount,
      currency: targetCurrency,
      customerEmail: emailClean,
      customerName: String(shippingAddress.fullName || 'KILNIE Customer'),
      callbackUrl: `${origin}/checkout/success?orderId=${encodeURIComponent(orderId)}`,
      cancelUrl: `${origin}/checkout?cancelled=true&orderId=${encodeURIComponent(orderId)}`,
      metadata: { orderId, totalUSD }
    });

    if (!sasPayInit.ok || !sasPayInit.checkoutUrl) {
      await updateOrderStatusInDb(orderId, { paymentStatus: 'failed' });
      return res.status(502).json({
        success: false,
        error: sasPayInit.error || 'Failed to initialize SasPay payment session.'
      });
    }

    await recordPaymentAttempt({
      orderDbId: createdOrder.id,
      orderId,
      provider: 'saspay',
      paymentReference: sasPayInit.paymentReference || orderId,
      amountUSD: totalUSD,
      currency: targetCurrency,
      status: 'pending',
      rawPayload: sasPayInit.raw
    });

    await sendTransactionalEmail({
      to: emailClean,
      type: 'order_confirmation',
      language: language === 'fr' ? 'fr' : 'en',
      order: createdOrder
    });

    res.json({
      success: true,
      mode: 'live',
      orderId,
      checkoutUrl: sasPayInit.checkoutUrl
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Checkout initiation failed' });
  }
});

// Server-side SasPay verification (never marks paid on client redirect alone)
app.post('/api/payments/saspay/verify', async (req, res) => {
  try {
    const { orderId, reference } = req.body || {};
    const ref = String(reference || orderId || '').trim();
    if (!ref) {
      return res.status(400).json({ error: 'Order or payment reference is required.' });
    }

    const order = await getOrderByOrderId(String(orderId || ref));
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    if (order.paymentStatus === 'paid') {
      return res.json({ verified: true, order });
    }

    const result = await verifySasPayPayment(ref);
    await recordPaymentAttempt({
      orderDbId: order.id,
      orderId: order.orderId,
      provider: 'saspay',
      paymentReference: ref,
      amountUSD: order.totalUSD,
      currency: order.currency,
      status: result.status,
      rawPayload: result.raw
    });

    if (result.verified && result.status === 'paid') {
      await updateOrderStatusInDb(order.orderId, { paymentStatus: 'paid' });
      await fulfillPaidOrderWithPrintful(order.orderId);
      const updated = await getOrderByOrderId(order.orderId);
      if (updated) {
        await sendTransactionalEmail({
          to: updated.customerEmail,
          type: 'payment_confirmation',
          language: updated.language,
          order: updated
        });
      }
      return res.json({ verified: true, order: updated });
    }

    if (result.status === 'failed' || result.status === 'cancelled') {
      await updateOrderStatusInDb(order.orderId, { paymentStatus: result.status });
    }

    const latest = await getOrderByOrderId(order.orderId);
    res.json({ verified: false, status: result.status, order: latest, error: result.error });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Payment verification failed' });
  }
});

app.get('/api/payments/saspay/callback', async (req, res) => {
  const orderId = String(req.query.orderId || req.query.reference || '');
  if (!orderId) {
    return res.redirect('/checkout');
  }
  return res.redirect(`/checkout/success?orderId=${encodeURIComponent(orderId)}`);
});

// SasPay Webhook (HMAC-SHA256 signature required)
app.post('/api/webhooks/saspay', async (req: any, res) => {
  try {
    const signature = (req.headers['x-saspay-signature'] || req.headers['x-signature']) as string | undefined;
    if (!verifySasPayWebhookSignature(req.rawBody || '', signature)) {
      return res.status(401).json({ error: 'Invalid SasPay webhook signature.' });
    }

    const payload = req.body || {};
    const orderId = String(payload?.data?.reference || payload?.reference || payload?.metadata?.orderId || '');
    const status = String(payload?.data?.status || payload?.status || '').toLowerCase();

    if (!orderId) {
      return res.status(400).json({ error: 'Missing order reference in webhook payload.' });
    }

    const order = await getOrderByOrderId(orderId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    if (['paid', 'success', 'succeeded', 'completed'].includes(status)) {
      await updateOrderStatusInDb(order.orderId, { paymentStatus: 'paid' });
      await fulfillPaidOrderWithPrintful(order.orderId);
      await recordPaymentAttempt({
        orderDbId: order.id,
        orderId: order.orderId,
        provider: 'saspay',
        paymentReference: orderId,
        amountUSD: order.totalUSD,
        currency: order.currency,
        status: 'paid',
        rawPayload: payload
      });
      await sendTransactionalEmail({
        to: order.customerEmail,
        type: 'payment_confirmation',
        language: order.language,
        order
      });
    } else if (['failed', 'declined', 'cancelled', 'canceled'].includes(status)) {
      const normalized = status.startsWith('cancel') ? 'cancelled' : 'failed';
      await updateOrderStatusInDb(order.orderId, { paymentStatus: normalized });
    }

    res.json({ received: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Webhook processing error' });
  }
});

// Printful Fulfillment & Tracking Webhook
app.post('/api/webhooks/printful', async (req: any, res) => {
  try {
    const signature = (req.headers['x-pf-webhook-signature'] || req.headers['x-printful-signature']) as string | undefined;
    if (!verifyPrintfulWebhookSignature(req.rawBody || '', signature)) {
      return res.status(401).json({ error: 'Invalid Printful webhook signature.' });
    }

    const eventType = String(req.body?.type || '');
    const pfOrder = req.body?.data?.order || {};
    const shipment = req.body?.data?.shipment || {};

    const externalId = pfOrder?.external_id ? String(pfOrder.external_id) : '';
    const pfOrderId = pfOrder?.id ? String(pfOrder.id) : '';

    let order = externalId ? await getOrderByOrderId(externalId) : null;
    if (!order && pfOrderId) {
      order = await getOrderByPrintfulOrderId(pfOrderId);
    }

    if (!order) {
      return res.status(200).json({ received: true, ignored: true });
    }

    const trackingNumber = shipment?.tracking_number ? String(shipment.tracking_number) : order.trackingNumber;
    const trackingUrl = shipment?.tracking_url ? String(shipment.tracking_url) : order.trackingUrl;
    const nextFulfillment =
      eventType === 'package_shipped' || pfOrder?.status === 'fulfilled'
        ? 'fulfilled'
        : eventType === 'order_canceled' || pfOrder?.status === 'canceled'
        ? 'cancelled'
        : 'processing';

    const updated = await updateOrderStatusInDb(order.orderId, {
      fulfillmentStatus: nextFulfillment,
      printfulOrderId: pfOrderId || order.printfulOrderId,
      trackingNumber,
      trackingUrl
    });

    if (updated && eventType === 'package_shipped') {
      await sendTransactionalEmail({
        to: updated.customerEmail,
        type: 'shipping_confirmation',
        language: updated.language,
        order: updated
      });
    }

    res.json({ received: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Printful webhook error' });
  }
});

// --- Customer Order Retrieval & Tracking ---

app.get('/api/orders/track', async (req, res) => {
  try {
    const orderId = String(req.query.orderId || '').trim();
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!orderId || !email) {
      return res.status(400).json({ error: 'Order number and email address are required.' });
    }

    const order = await getOrderByOrderId(orderId);
    if (!order || order.customerEmail.toLowerCase() !== email) {
      return res.status(404).json({ error: 'No matching order found for that order number and email.' });
    }

    res.json({ order });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Order lookup failed' });
  }
});

app.get('/api/orders/:orderId', async (req, res) => {
  try {
    const order = await getOrderByOrderId(req.params.orderId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    res.json({
      order: {
        orderId: order.orderId,
        paymentStatus: order.paymentStatus,
        fulfillmentStatus: order.fulfillmentStatus,
        printfulOrderId: order.printfulOrderId,
        trackingNumber: order.trackingNumber,
        trackingUrl: order.trackingUrl,
        totalUSD: order.totalUSD,
        currency: order.currency,
        shippingAddress: order.shippingAddress
          ? {
              city: order.shippingAddress.city,
              country: order.shippingAddress.country
            }
          : undefined,
        createdAt: order.createdAt
      }
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to retrieve order' });
  }
});

app.get('/api/customer/orders', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const user = await verifySupabaseCustomerToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const orders = await listOrdersByCustomerEmail(user.email);
    res.json({ orders });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load your orders' });
  }
});

app.post('/api/customer/delete-request', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const user = await verifySupabaseCustomerToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    await markCustomerDeletionRequested(user.userId);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to record deletion request' });
  }
});

// --- Newsletter & Contact Forms ---

app.post('/api/newsletter/subscribe', async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return res.status(400).json({ error: 'Invalid email address' });
    }
    await addNewsletterSubscriber(email.trim().toLowerCase());
    res.json({ success: true, message: 'Successfully subscribed to the KILNIE newsletter.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to subscribe' });
  }
});

app.post('/api/contact', async (req, res) => {
  try {
    const { name, email, message } = req.body || {};
    if (
      typeof name !== 'string' || !name.trim() ||
      typeof email !== 'string' || !email.includes('@') ||
      typeof message !== 'string' || message.trim().length < 5
    ) {
      return res.status(400).json({ error: 'Please provide your name, a valid email, and a message.' });
    }

    await saveContactMessage({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      message: message.trim()
    });
    res.json({ success: true, message: 'Your inquiry has been saved.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to save inquiry' });
  }
});

// Vite middleware / static files
if (!isProduction) {
  const { createServer } = await import('vite');
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false }
  });
  app.use(vite.middlewares);
} else {
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.resolve(distPath, 'index.html'));
  });
}

app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`KILNIE server running on http://0.0.0.0:${PORT}`);
});
