import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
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
  getOrderByIdempotencyKey,
  getOrderByPrintfulOrderId,
  listOrdersForAdmin,
  listOrdersByCustomerEmail,
  updateOrderStatusInDb,
  createCheckoutSessionInDb,
  getCheckoutSessionById,
  getCheckoutSessionByOrderId,
  getCheckoutSessionByReference,
  getCheckoutSessionBySasPaySessionId,
  getCheckoutSessionBySasPayPaymentId,
  updateCheckoutSessionInDb,
  recordPaymentAttempt,
  claimWebhookEventOnce,
  addNewsletterSubscriber,
  saveContactMessage,
  markCustomerDeletionRequested,
  resolveDiscountPercent,
  claimOrderForPrintful,
  listCustomersForAdmin,
  deleteProductByPrintfulId
} from './src/server/supabaseAdmin';
import {
  isPrintfulConfigured,
  testPrintfulConnection,
  fetchPrintfulSyncProducts,
  fetchPrintfulSingleSyncProduct,
  calculatePrintfulShippingRates,
  createPrintfulOrder,
  fetchPrintfulOrderStatus,
  verifyPrintfulWebhookSignature,
  registerPrintfulWebhook
} from './src/server/printful';

let serverLastPrintfulSyncLog = {
  timestamp: '',
  totalFound: 0,
  importedCount: 0,
  failedCount: 0,
  errors: [] as string[],
  status: 'idle' as 'idle' | 'success' | 'partial' | 'failed'
};
import { getExchangeRates, SupportedCurrency } from './src/server/fxRates';
import {
  redactSecretTokens,
  getSasPayConfig,
  isSasPayConfigured,
  getSasPayCapabilities,
  testSasPayConnection,
  createSasPayCheckoutSession,
  getSasPayCheckoutSessionStatus,
  verifySasPayPayment,
  verifySasPayWebhookSignature,
  formatSasPayAmount
} from './src/server/saspay';
import { isEmailConfigured, sendTransactionalEmail } from './src/server/emails';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({
  verify: (req: any, _res, buf) => {
    req.rawBody = buf.toString('utf8');
  }
}));
app.use(express.urlencoded({ extended: true }));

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

  const claimed = await claimOrderForPrintful(orderId);
  if (!claimed) {
    const latest = await getOrderByOrderId(orderId);
    return {
      triggered: Boolean(latest?.printfulOrderId),
      printfulOrderId: latest?.printfulOrderId || undefined
    };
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

function isAllowedProductImageUrl(rawUrl: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

// --- Public Store Configuration & FX Rates ---

app.get('/api/health', (_req, res) => {
  const caps = getSasPayCapabilities();
  res.json({
    ok: true,
    runtime: 'express',
    service: 'kilnie-api',
    supabaseConfigured: isSupabaseConfigured(),
    printfulConfigured: isPrintfulConfigured(),
    saspayConfigured: caps.configured,
    saspayWebhookConfigured: caps.webhookConfigured,
    emailConfigured: isEmailConfigured()
  });
});

app.get('/api/exchange-rates', async (_req, res) => {
  try {
    const snapshot = await getExchangeRates();
    res.json(snapshot);
  } catch (err: any) {
    res.status(500).json({ error: redactSecretTokens(err.message || 'Failed to load exchange rates') });
  }
});

app.get('/api/settings', async (_req, res) => {
  try {
    const settings = await getStoreSettingsFromDb();
    res.json(settings);
  } catch (err: any) {
    res.status(500).json({ error: redactSecretTokens(err.message || 'Failed to load store settings') });
  }
});

app.get('/api/payments/capabilities', (_req, res) => {
  res.json(getSasPayCapabilities());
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
    const [printful, supabase, saspayConn, fxSnapshot] = await Promise.all([
      testPrintfulConnection(),
      testSupabaseConnection(),
      testSasPayConnection(),
      getExchangeRates()
    ]);

    res.json({
      printful: {
        ...printful,
        lastSync: serverLastPrintfulSyncLog
      },
      supabase,
      saspay: {
        ...getSasPayCapabilities(),
        connected: saspayConn.connected,
        error: saspayConn.error
      },
      emailConfigured: isEmailConfigured(),
      fxSource: fxSnapshot.source,
      fxUpdatedAt: fxSnapshot.updatedAt
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to retrieve integration status' });
  }
});

app.post('/api/admin/saspay/verify-connection', requireAdmin, async (_req, res) => {
  try {
    const connection = await testSasPayConnection();
    res.json({
      ...connection,
      capabilities: getSasPayCapabilities()
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'SasPay connection check failed' });
  }
});

app.get('/api/admin/products', requireAdmin, async (_req, res) => {
  try {
    const all = await getAllProductsFromDb(true, false);
    res.json(all);
  } catch (err: any) {
    res.status(500).json({ error: redactSecretTokens(err.message || 'Failed to load admin catalog') });
  }
});

app.get('/api/admin/customers', requireAdmin, async (_req, res) => {
  try {
    const customers = await listCustomersForAdmin();
    res.json(customers);
  } catch (err: any) {
    res.status(500).json({ error: redactSecretTokens(err.message || 'Failed to load customers') });
  }
});

app.get('/api/admin/printful/products', requireAdmin, async (_req, res) => {
  if (!isPrintfulConfigured()) {
    return res.status(400).json({ error: 'PRINTFUL_API_KEY is not configured.' });
  }
  try {
    const syncResult = await fetchPrintfulSyncProducts();
    res.json({
      count: syncResult.products.length,
      totalFound: syncResult.totalFound,
      products: syncResult.products
    });
  } catch (err: any) {
    res.status(502).json({ error: redactSecretTokens(err.message || 'Failed to fetch Printful catalog') });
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
    if (Array.isArray(body.images)) {
      for (const rawUrl of body.images) {
        if (!isAllowedProductImageUrl(String(rawUrl))) {
          return res.status(400).json({ error: 'Product image URLs must use https://, http://, or /src/assets/ paths.' });
        }
      }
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
      images: Array.isArray(body.images) ? body.images.map((u: unknown) => String(u).trim()).filter(isAllowedProductImageUrl) : undefined,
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

app.post('/api/admin/printful/register-webhook', requireAdmin, async (req, res) => {
  if (!isPrintfulConfigured()) {
    return res.status(400).json({ error: 'PRINTFUL_API_KEY environment variable is not configured.' });
  }
  const explicitAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  const vercelProdUrl = (process.env.VERCEL_PROJECT_PRODUCTION_URL || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const reqOrigin = `${req.protocol}://${req.get('host')}`.replace(/\/+$/, '');
  const baseOrigin = explicitAppUrl || (vercelProdUrl ? `https://${vercelProdUrl}` : reqOrigin);
  const customWebhookUrl = typeof req.body?.webhookUrl === 'string' ? req.body.webhookUrl.trim() : '';
  const targetUrl = customWebhookUrl || `${baseOrigin}/api/webhooks/printful`;
  const reg = await registerPrintfulWebhook(targetUrl);
  if (reg.ok) {
    return res.json({
      success: true,
      webhookUrl: targetUrl,
      message: `Printful webhook successfully registered at ${targetUrl} for product_synced and order events.`,
      result: reg.result
    });
  }
  return res.status(400).json({ error: reg.error || 'Failed to register webhook with Printful.' });
});

app.post('/api/printful/sync', requireAdmin, async (_req, res) => {
  if (!isPrintfulConfigured()) {
    return res.status(400).json({
      error: 'PRINTFUL_API_KEY environment variable is not configured.'
    });
  }

  try {
    const syncResult = await fetchPrintfulSyncProducts();
    const { syncedCount, products } = await upsertSyncedProducts(syncResult.products);

    serverLastPrintfulSyncLog = {
      timestamp: new Date().toISOString(),
      totalFound: syncResult.totalFound,
      importedCount: syncedCount,
      failedCount: syncResult.failedCount,
      errors: syncResult.errors,
      status: syncResult.failedCount > 0 ? (syncedCount > 0 ? 'partial' : 'failed') : 'success'
    };

    res.json({
      success: true,
      message: syncResult.totalFound > 0
        ? `Successfully found ${syncResult.totalFound} product(s) in Printful and imported ${syncedCount} into KILNIE storefront.`
        : 'Connected to Printful, but 0 sync products were found in your store.',
      totalFound: syncResult.totalFound,
      syncedCount,
      failedCount: syncResult.failedCount,
      errors: syncResult.errors,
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
    const [published, fxSnapshot, settings, discountRatio] = await Promise.all([
      getAllProductsFromDb(false, true),
      getExchangeRates(),
      getStoreSettingsFromDb(),
      resolveDiscountPercent(discountCode)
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

    const discountUSD = subtotalUSD * discountRatio;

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

const inFlightFinalizations = new Map<
  string,
  Promise<{
    verified: boolean;
    status: 'paid' | 'pending' | 'failed' | 'cancelled';
    order?: any;
    session?: any;
    error?: string;
  }>
>();

async function finalizeSasPayOrderPayment(params: {
  orderId?: string | null;
  sessionId?: string | null;
  reference?: string | null;
  paymentId?: string | null;
  saspaySessionId?: string | null;
}): Promise<{
  verified: boolean;
  status: 'paid' | 'pending' | 'failed' | 'cancelled';
  order?: any;
  session?: any;
  error?: string;
}> {
  let session = params.sessionId ? await getCheckoutSessionById(params.sessionId) : null;
  if (!session && params.reference) {
    session = await getCheckoutSessionByReference(params.reference);
  }
  if (!session && params.orderId) {
    session = await getCheckoutSessionByOrderId(params.orderId);
  }
  if (!session && params.saspaySessionId) {
    session = await getCheckoutSessionBySasPaySessionId(params.saspaySessionId);
  }
  if (!session && params.paymentId) {
    session = await getCheckoutSessionBySasPayPaymentId(params.paymentId);
  }

  const orderIdToLookup = session?.createdOrderId || params.orderId || null;
  let order = orderIdToLookup ? await getOrderByOrderId(orderIdToLookup) : null;

  if (!session && !order) {
    return { verified: false, status: 'failed', error: 'Checkout session or order not found.' };
  }

  const lockKey = session?.sessionId || order?.orderId || params.paymentId || 'unknown';
  const existingFlight = inFlightFinalizations.get(lockKey);
  if (existingFlight) {
    return existingFlight;
  }

  const promise: Promise<{
    verified: boolean;
    status: 'paid' | 'pending' | 'failed' | 'cancelled';
    order?: any;
    session?: any;
    error?: string;
  }> = (async () => {
    try {
      // Idempotency: if order is already paid, never duplicate Printful or email dispatch
      if (order && order.paymentStatus === 'paid') {
        if (!order.printfulOrderId && order.fulfillmentStatus === 'unfulfilled') {
          await fulfillPaidOrderWithPrintful(order.orderId);
          order = (await getOrderByOrderId(order.orderId)) || order;
        }
        return {
          verified: true,
          status: 'paid',
          order,
          session
        };
      }

      const saspaySessionId = (params.saspaySessionId || session?.saspaySessionId || '').trim() || null;
      let resolvedPaymentId = (session?.saspayPaymentId || '').trim() || null;

      // Resolve SasPay transaction/payment UUID from checkout session status first
      if (!resolvedPaymentId && saspaySessionId) {
        const sessionStatus = await getSasPayCheckoutSessionStatus(saspaySessionId);
        if (sessionStatus.transactionId) {
          resolvedPaymentId = sessionStatus.transactionId;
        } else if (sessionStatus.sessionStatus === 'CANCELLED' || sessionStatus.sessionStatus === 'EXPIRED') {
          const nextState: 'cancelled' | 'failed' =
            sessionStatus.sessionStatus === 'CANCELLED' ? 'cancelled' : 'failed';
          if (session) {
            session = (await updateCheckoutSessionInDb(session.sessionId, { status: nextState })) || session;
          }
          if (order) {
            order = (await updateOrderStatusInDb(order.orderId, { paymentStatus: nextState })) || order;
            await recordPaymentAttempt({
              orderDbId: order.id,
              orderId: order.orderId,
              provider: 'saspay',
              paymentReference: session?.paymentReference || order.orderId,
              saspaySessionId,
              amountUSD: order.totalUSD,
              currency: session?.chargeCurrency || 'USD',
              status: nextState,
              rawPayload: sessionStatus.raw
            });
          }
          return {
            verified: false,
            status: nextState,
            order,
            session,
            error: `SasPay checkout session ${sessionStatus.sessionStatus.toLowerCase()}.`
          };
        }
      }

      if (!resolvedPaymentId && params.paymentId) {
        resolvedPaymentId = params.paymentId.trim() || null;
      }

      if (!resolvedPaymentId) {
        const fallbackStatus: 'cancelled' | 'failed' | 'pending' =
          session?.status === 'cancelled' || order?.paymentStatus === 'cancelled'
            ? 'cancelled'
            : session?.status === 'failed' || order?.paymentStatus === 'failed'
            ? 'failed'
            : 'pending';
        return {
          verified: false,
          status: fallbackStatus,
          order,
          session
        };
      }

      const existingSessionWithPayment = await getCheckoutSessionBySasPayPaymentId(resolvedPaymentId);
      if (existingSessionWithPayment && session && existingSessionWithPayment.sessionId !== session.sessionId) {
        return {
          verified: false,
          status: 'failed',
          order,
          session,
          error: 'Payment reference is already bound to another checkout session.'
        };
      }

      // Always verify payment status directly with GET /payments/{payment_id}/verify/
      const verification = await verifySasPayPayment(resolvedPaymentId);

      const metaOrderId = verification.metadata?.order_id ? String(verification.metadata.order_id).trim() : null;
      const metaSessionId = verification.metadata?.session_id ? String(verification.metadata.session_id).trim() : null;
      const metaRef = verification.metadata?.payment_reference
        ? String(verification.metadata.payment_reference).trim()
        : null;
      const extRef = verification.externalReference ? String(verification.externalReference).trim() : null;

      if (
        (metaOrderId && order && metaOrderId !== order.orderId) ||
        (metaSessionId && session && metaSessionId !== session.sessionId) ||
        (metaRef && session && metaRef !== session.paymentReference) ||
        (extRef && session && extRef !== session.paymentReference && (!order || extRef !== order.orderId))
      ) {
        return {
          verified: false,
          status: 'failed',
          order,
          session,
          error: 'Verified SasPay payment metadata does not match this order.'
        };
      }

      if (!verification.verified || verification.status !== 'paid') {
        if (verification.status === 'failed' || verification.status === 'cancelled') {
          if (session) {
            session =
              (await updateCheckoutSessionInDb(session.sessionId, {
                status: verification.status,
                saspayPaymentId: verification.paymentId
              })) || session;
          }
          if (order) {
            order =
              (await updateOrderStatusInDb(order.orderId, {
                paymentStatus: verification.status
              })) || order;
            await recordPaymentAttempt({
              orderDbId: order.id,
              orderId: order.orderId,
              provider: 'saspay',
              paymentReference: session?.paymentReference || order.orderId,
              saspaySessionId,
              saspayPaymentId: verification.paymentId,
              amountUSD: order.totalUSD,
              currency: verification.currency || session?.chargeCurrency || 'USD',
              status: verification.status,
              rawPayload: verification.raw
            });
          }
        }

        return {
          verified: false,
          status: verification.status,
          order,
          session,
          error: verification.error
        };
      }

      // Anti-tampering check: validate verified SasPay amount & currency against server-calculated charge
      const expectedCurrency = (session?.chargeCurrency || 'USD').toUpperCase();
      const expectedAmount = Number(session?.chargeAmount ?? order?.totalUSD ?? 0);
      const tolerance = expectedCurrency === 'XOF' ? 5 : 0.05;

      if (
        (verification.currency && verification.currency !== expectedCurrency) ||
        (typeof verification.amount === 'number' &&
          expectedAmount > 0 &&
          verification.amount + tolerance < expectedAmount)
      ) {
        if (session) {
          session = (await updateCheckoutSessionInDb(session.sessionId, { status: 'failed' })) || session;
        }
        if (order) {
          order = (await updateOrderStatusInDb(order.orderId, { paymentStatus: 'failed' })) || order;
        }
        return {
          verified: false,
          status: 'failed',
          order,
          session,
          error: 'Verified SasPay amount or currency does not match server order total.'
        };
      }

      if (!order && session) {
        const orderId = session.createdOrderId || 'KIL-' + crypto.randomBytes(3).toString('hex').toUpperCase();
        order = await createOrderInDb({
          orderId,
          idempotencyKey: session.idempotencyKey,
          customerEmail: session.customerEmail,
          shippingAddress: session.shippingAddress,
          subtotalUSD: session.subtotalUSD,
          discountUSD: session.discountUSD,
          shippingUSD: session.shippingUSD,
          taxUSD: session.taxUSD,
          totalUSD: session.totalUSD,
          currency: session.displayCurrency,
          language: session.language,
          paymentStatus: 'paid',
          fulfillmentStatus: 'unfulfilled',
          items: session.items
        });
      } else if (order) {
        order =
          (await updateOrderStatusInDb(order.orderId, {
            paymentStatus: 'paid'
          })) || order;
      }

      if (order) {
        await recordPaymentAttempt({
          orderDbId: order.id,
          orderId: order.orderId,
          provider: 'saspay',
          paymentReference: session?.paymentReference || order.orderId,
          saspaySessionId,
          saspayPaymentId: verification.paymentId,
          amountUSD: order.totalUSD,
          currency: verification.currency || session?.chargeCurrency || 'USD',
          status: 'paid',
          rawPayload: verification.raw
        });
      }

      if (session) {
        session =
          (await updateCheckoutSessionInDb(session.sessionId, {
            status: 'completed',
            saspayPaymentId: verification.paymentId,
            createdOrderId: order?.orderId || session.createdOrderId
          })) || session;
      }

      // Only submit order to Printful AFTER verified successful payment
      if (order) {
        await fulfillPaidOrderWithPrintful(order.orderId);
        const latestOrder = (await getOrderByOrderId(order.orderId)) || order;

        await sendTransactionalEmail({
          to: latestOrder.customerEmail,
          type: 'payment_confirmation',
          language: latestOrder.language,
          order: latestOrder
        });

        return {
          verified: true,
          status: 'paid',
          order: latestOrder,
          session
        };
      }

      return {
        verified: true,
        status: 'paid',
        order,
        session
      };
    } finally {
      inFlightFinalizations.delete(lockKey);
    }
  })();

  inFlightFinalizations.set(lockKey, promise);
  return promise;
}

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

    const rawIdempKey = String(req.headers['x-idempotency-key'] || '').trim();
    if (rawIdempKey) {
      const existingOrder = await getOrderByIdempotencyKey(rawIdempKey);
      if (existingOrder) {
        return res.status(409).json({
          error: `Checkout request already submitted (Order ${existingOrder.orderId}). Refresh or create a new session.`,
          orderId: existingOrder.orderId
        });
      }
    }

    const capabilities = getSasPayCapabilities();
    if (!isSasPayConfigured()) {
      return res.status(503).json({
        success: false,
        environment: capabilities.environment,
        capabilities,
        error: capabilities.statusMessage
      });
    }

    const [published, fxSnapshot, settings, discountRatio] = await Promise.all([
      getAllProductsFromDb(false, true),
      getExchangeRates(),
      getStoreSettingsFromDb(),
      resolveDiscountPercent(discountCode)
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

    const discountUSD = subtotalUSD * discountRatio;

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
    const totalUSD = Number(Math.max(0, subtotalUSD - discountUSD + shippingUSD + taxUSD).toFixed(2));
    if (totalUSD <= 0) {
      return res.status(400).json({ error: 'Order total must be greater than zero.' });
    }

    const origin = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const targetCurrency: SupportedCurrency = ['USD', 'EUR', 'GBP', 'XOF'].includes(currency) ? currency : 'USD';
    const displayRate = fxSnapshot.rates[targetCurrency] || 1.0;
    const xofRate = fxSnapshot.rates.XOF || 605.0;

    const payableDisplayAmount = targetCurrency === 'XOF'
      ? Math.round(totalUSD * displayRate)
      : Number((totalUSD * displayRate).toFixed(2));

    const payableXOF = Math.max(100, Math.round(totalUSD * xofRate));

    // Charge in XOF when XOF is chosen; otherwise USD (globally supported for Visa/Mastercard & Mobile Money conversion on SasPay)
    const chargeCurrency = targetCurrency === 'XOF' ? 'XOF' : 'USD';
    const chargeAmount = chargeCurrency === 'XOF' ? payableXOF : totalUSD;

    const orderId = 'KIL-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    const sessionId = 'CHK-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    const paymentReference = 'SAS-' + crypto.randomBytes(6).toString('hex').toUpperCase();
    const idempotencyKey = String(req.headers['x-idempotency-key'] || `ord_${Date.now()}_${paymentReference}`);

    // Create pending order + checkout session in Supabase before redirecting to SasPay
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

    await createCheckoutSessionInDb({
      sessionId,
      idempotencyKey,
      paymentReference,
      customerEmail: emailClean,
      shippingAddress,
      items: orderItems,
      subtotalUSD,
      discountUSD,
      shippingUSD,
      taxUSD,
      totalUSD,
      displayCurrency: targetCurrency,
      payableDisplayAmount,
      payableXOF,
      chargeCurrency,
      chargeAmount,
      language: language === 'fr' ? 'fr' : 'en',
      paymentProvider: 'saspay',
      status: 'pending',
      createdOrderId: createdOrder.orderId
    });

    const returnUrl = `${origin}/checkout/success?orderId=${encodeURIComponent(createdOrder.orderId)}&sessionId=${encodeURIComponent(sessionId)}&reference=${encodeURIComponent(paymentReference)}`;

    const saspayRes = await createSasPayCheckoutSession({
      amount: formatSasPayAmount(chargeAmount, chargeCurrency),
      currency: chargeCurrency,
      description: `KILNIE Order ${createdOrder.orderId} (${paymentReference})`,
      country: resolveCountryCode(shippingAddress.country),
      customerEmail: emailClean,
      customerName: String(shippingAddress.fullName || 'KILNIE Customer'),
      customerPhone: String(shippingAddress.phone || ''),
      returnUrl,
      metadata: {
        order_id: createdOrder.orderId,
        session_id: sessionId,
        payment_reference: paymentReference,
        customer_email: emailClean,
        display_currency: targetCurrency,
        display_amount: payableDisplayAmount,
        total_usd: totalUSD
      }
    });

    if (!saspayRes.ok || !saspayRes.checkoutUrl || !saspayRes.saspaySessionId) {
      await updateCheckoutSessionInDb(sessionId, { status: 'failed' });
      await updateOrderStatusInDb(createdOrder.orderId, { paymentStatus: 'failed' });
      await recordPaymentAttempt({
        orderDbId: createdOrder.id,
        orderId: createdOrder.orderId,
        provider: 'saspay',
        paymentReference,
        amountUSD: totalUSD,
        currency: chargeCurrency,
        status: 'failed',
        rawPayload: saspayRes.raw || { error: saspayRes.error }
      });
      return res.status(502).json({
        success: false,
        error: redactSecretTokens(saspayRes.error || 'Failed to initialize SasPay hosted checkout.')
      });
    }

    await updateCheckoutSessionInDb(sessionId, {
      saspaySessionId: saspayRes.saspaySessionId
    });

    await recordPaymentAttempt({
      orderDbId: createdOrder.id,
      orderId: createdOrder.orderId,
      provider: 'saspay',
      paymentReference,
      saspaySessionId: saspayRes.saspaySessionId,
      amountUSD: totalUSD,
      currency: chargeCurrency,
      status: 'pending',
      rawPayload: saspayRes.raw
    });

    await sendTransactionalEmail({
      to: emailClean,
      type: 'order_confirmation',
      language: language === 'fr' ? 'fr' : 'en',
      firstName: String(shippingAddress.fullName || '').split(' ')[0] || undefined,
      order: createdOrder
    }).catch(() => {});

    res.json({
      success: true,
      environment: capabilities.environment,
      orderId: createdOrder.orderId,
      sessionId,
      paymentReference,
      saspaySessionId: saspayRes.saspaySessionId,
      checkoutUrl: saspayRes.checkoutUrl,
      chargeCurrency,
      chargeAmount,
      displayCurrency: targetCurrency,
      displayAmount: payableDisplayAmount
    });
  } catch (err: any) {
    res.status(500).json({ error: redactSecretTokens(err.message || 'Checkout initiation failed') });
  }
});

app.get('/api/checkout/session/:sessionId', async (req, res) => {
  try {
    const param = req.params.sessionId;
    const session =
      (await getCheckoutSessionById(param)) ||
      (await getCheckoutSessionByReference(param)) ||
      (await getCheckoutSessionByOrderId(param));
    if (!session) {
      return res.status(404).json({ error: 'Checkout session not found' });
    }
    res.json({
      session: {
        sessionId: session.sessionId,
        paymentReference: session.paymentReference,
        status: session.status,
        displayCurrency: session.displayCurrency,
        payableDisplayAmount: session.payableDisplayAmount,
        payableXOF: session.payableXOF,
        chargeCurrency: session.chargeCurrency,
        chargeAmount: session.chargeAmount,
        createdOrderId: session.createdOrderId || null
      }
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load checkout session' });
  }
});

// Server-side SasPay verification + Supabase update + Printful fulfillment gating
app.post('/api/payments/saspay/verify', async (req, res) => {
  try {
    const { orderId, sessionId, reference, paymentId } = req.body || {};
    const cleanOrderId = orderId ? String(orderId).trim() : null;
    const cleanSessionId = sessionId ? String(sessionId).trim() : null;
    const cleanReference = reference ? String(reference).trim() : null;
    const cleanPaymentId = paymentId ? String(paymentId).trim() : null;

    if (!cleanOrderId && !cleanSessionId && !cleanReference && !cleanPaymentId) {
      return res.status(400).json({ error: 'Order ID, session ID, reference, or payment ID is required.' });
    }

    const result = await finalizeSasPayOrderPayment({
      orderId: cleanOrderId,
      sessionId: cleanSessionId,
      reference: cleanReference,
      paymentId: cleanPaymentId
    });

    if (!result.session && !result.order) {
      return res.status(404).json({ error: result.error || 'Order or checkout session not found.' });
    }

    res.json({
      verified: result.verified,
      status: result.status,
      order: result.order
        ? {
            orderId: result.order.orderId,
            paymentStatus: result.order.paymentStatus,
            fulfillmentStatus: result.order.fulfillmentStatus,
            printfulOrderId: result.order.printfulOrderId || null,
            trackingNumber: result.order.trackingNumber || null,
            trackingUrl: result.order.trackingUrl || null,
            shippingAddress: result.order.shippingAddress
              ? {
                  city: result.order.shippingAddress.city || '',
                  country: result.order.shippingAddress.country || ''
                }
              : undefined,
            totalUSD: result.order.totalUSD,
            currency: result.order.currency
          }
        : null,
      session: result.session
        ? {
            sessionId: result.session.sessionId,
            paymentReference: result.session.paymentReference,
            status: result.session.status,
            displayCurrency: result.session.displayCurrency,
            payableDisplayAmount: result.session.payableDisplayAmount,
            chargeCurrency: result.session.chargeCurrency,
            chargeAmount: result.session.chargeAmount,
            createdOrderId: result.session.createdOrderId || null
          }
        : null,
      error: result.error
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'SasPay payment verification failed' });
  }
});

// Secure SasPay Webhook (GET/HEAD/OPTIONS probes + HMAC-SHA256 POST verification)
app.options('/api/webhooks/saspay', (_req, res) => {
  res.set({
    Allow: 'GET, HEAD, POST, OPTIONS',
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Webhook-Signature, X-Webhook-Timestamp, X-Webhook-Event'
  });
  res.status(200).end();
});

app.get('/api/webhooks/saspay', (_req, res) => {
  const cfg = getSasPayConfig();
  res.status(200).json({
    ok: true,
    service: 'kilnie-saspay-webhook',
    status: 'ready',
    environment: cfg.environment,
    webhookConfigured: Boolean(cfg.webhookSecret)
  });
});

app.head('/api/webhooks/saspay', (_req, res) => {
  res.status(200).end();
});

app.post('/api/webhooks/saspay', async (req: any, res) => {
  try {
    const rawBody = typeof req.rawBody === 'string' ? req.rawBody : JSON.stringify(req.body || {});
    const eventType = String(req.headers['x-webhook-event'] || req.body?.event || req.body?.type || '').trim().toLowerCase();
    const isTestOrPing =
      !eventType ||
      eventType === 'webhook.test' ||
      eventType === 'ping' ||
      eventType === 'test' ||
      req.body?.test === true ||
      req.body?.ping === true;

    const sasPayCfg = getSasPayConfig();

    if (!sasPayCfg.webhookSecret || isTestOrPing) {
      return res.status(200).json({
        received: true,
        test: true,
        status: 'ok',
        message: 'SasPay webhook endpoint active and responding correctly.'
      });
    }

    const sigCheck = await verifySasPayWebhookSignature({
      rawBody,
      signatureHeader: req.headers['x-webhook-signature'] as string | undefined,
      timestampHeader: req.headers['x-webhook-timestamp'] as string | undefined
    });

    if (!sigCheck.valid) {
      return res.status(401).json({ error: sigCheck.reason || 'Invalid SasPay webhook signature.' });
    }

    const data = req.body?.data || {};

    if (eventType === 'webhook.test') {
      return res.status(200).json({ received: true, test: true });
    }

    const paymentId = data?.id ? String(data.id).trim() : '';
    const reference = data?.reference ? String(data.reference).trim() : '';
    const externalReference = data?.external_reference ? String(data.external_reference).trim() : '';
    const saspaySessionId = data?.checkout_session ? String(data.checkout_session).trim() : '';
    const metadata = data?.metadata && typeof data.metadata === 'object' ? data.metadata : {};

    // Deduplicate terminal webhook events to block replay & duplicate order processing
    if (paymentId && eventType) {
      const dedupKey = `saspay:${eventType}:${paymentId}`;
      const isNew = await claimWebhookEventOnce(dedupKey, eventType, paymentId, 'saspay');
      if (!isNew) {
        return res.status(200).json({ received: true, duplicate: true });
      }
    }

    if (
      eventType === 'transaction.success' ||
      eventType === 'transaction.failed' ||
      eventType === 'transaction.cancelled' ||
      eventType === 'transaction.created'
    ) {
      await finalizeSasPayOrderPayment({
        paymentId: paymentId || null,
        saspaySessionId: saspaySessionId || (metadata.saspay_session_id ? String(metadata.saspay_session_id) : null),
        reference:
          (metadata.payment_reference ? String(metadata.payment_reference) : null) ||
          externalReference ||
          reference ||
          null,
        orderId: metadata.order_id ? String(metadata.order_id) : null,
        sessionId: metadata.session_id ? String(metadata.session_id) : null
      });
    }

    res.status(200).json({ received: true });
  } catch (err: any) {
    res.status(500).json({ error: redactSecretTokens(err.message || 'SasPay webhook processing error') });
  }
});

// Printful Fulfillment & Tracking Webhook
app.options('/api/webhooks/printful', (_req, res) => {
  res.set({
    Allow: 'GET, HEAD, POST, OPTIONS',
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-PF-Webhook-Signature, X-Printful-Signature'
  });
  res.status(200).end();
});

app.get('/api/webhooks/printful', (_req, res) => {
  res.status(200).json({
    ok: true,
    service: 'kilnie-printful-webhook',
    status: 'ready',
    webhookConfigured: Boolean(process.env.PRINTFUL_WEBHOOK_SECRET)
  });
});

app.head('/api/webhooks/printful', (_req, res) => {
  res.status(200).end();
});

app.post('/api/webhooks/printful', async (req: any, res) => {
  try {
    const signature = (req.headers['x-pf-webhook-signature'] ||
      req.headers['x-printful-signature'] ||
      req.headers['x-pf-signature']) as string | undefined;
    if (!(await verifyPrintfulWebhookSignature(req.rawBody || '', signature))) {
      return res.status(401).json({ error: 'Invalid Printful webhook signature.' });
    }

    const eventType = String(req.body?.type || req.body?.event || '').trim().toLowerCase();
    const isTestPing =
      !eventType ||
      eventType === 'webhook.test' ||
      eventType === 'ping' ||
      eventType === 'test' ||
      req.body?.test === true ||
      req.body?.ping === true;

    if (isTestPing) {
      return res.status(200).json({ received: true, test: true, ok: true });
    }

    if (eventType === 'product_synced' || eventType === 'product_updated') {
      const syncProductId = req.body?.data?.sync_product?.id || req.body?.data?.id || req.body?.sync_product_id;
      const syncResult = syncProductId
        ? await fetchPrintfulSingleSyncProduct(syncProductId)
        : await fetchPrintfulSyncProducts();
      const { syncedCount } = await upsertSyncedProducts(syncResult.products);
      serverLastPrintfulSyncLog = {
        timestamp: new Date().toISOString(),
        totalFound: syncResult.totalFound,
        importedCount: syncedCount,
        failedCount: syncResult.failedCount,
        errors: syncResult.errors,
        status: syncResult.failedCount > 0 ? (syncedCount > 0 ? 'partial' : 'failed') : 'success'
      };
      return res.status(200).json({
        received: true,
        productSynced: true,
        syncProductId: syncProductId ? Number(syncProductId) : null,
        totalFound: syncResult.totalFound,
        syncedCount,
        failedCount: syncResult.failedCount
      });
    }

    if (eventType === 'product_deleted') {
      const syncProductId = req.body?.data?.sync_product?.id || req.body?.data?.id || req.body?.sync_product_id;
      if (syncProductId) {
        await deleteProductByPrintfulId(Number(syncProductId));
      }
      return res.status(200).json({ received: true, productDeleted: true });
    }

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

    const pfDedupKey = `printful:${eventType}:${pfOrderId || order.orderId}:${trackingNumber || nextFulfillment}`;
    const isNew = await claimWebhookEventOnce(pfDedupKey, eventType, pfOrderId || order.orderId, 'printful');
    if (!isNew) {
      return res.status(200).json({ received: true, duplicate: true });
    }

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
    res.status(500).json({ error: redactSecretTokens(err.message || 'Printful webhook error') });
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

app.post('/api/customer/welcome-email', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const user = await verifySupabaseCustomerToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const { firstName, language } = req.body || {};
    const emailRes = await sendTransactionalEmail({
      to: user.email,
      type: 'registration',
      language: language === 'fr' ? 'fr' : 'en',
      firstName: typeof firstName === 'string' ? firstName.trim() : undefined
    });
    res.json({ sent: emailRes.sent, reason: emailRes.reason });
  } catch (err: any) {
    res.status(500).json({ error: redactSecretTokens(err.message || 'Failed to send welcome email') });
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
    res.status(500).json({ error: redactSecretTokens(err.message || 'Failed to record deletion request') });
  }
});

// --- Newsletter & Contact Forms ---

const handleNewsletterSubscribe = async (req: express.Request, res: express.Response) => {
  try {
    const { email } = req.body || {};
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return res.status(400).json({ error: 'Invalid email address' });
    }
    await addNewsletterSubscriber(email.trim().toLowerCase());
    res.json({ success: true, message: 'Successfully subscribed to the KILNIE newsletter.' });
  } catch (err: any) {
    res.status(500).json({ error: redactSecretTokens(err.message || 'Failed to subscribe') });
  }
};

app.post('/api/newsletter/subscribe', handleNewsletterSubscribe);
app.post('/api/newsletter', handleNewsletterSubscribe);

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
    res.status(500).json({ error: redactSecretTokens(err.message || 'Failed to save inquiry') });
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
  const distPath = path.resolve(process.cwd(), 'dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.resolve(distPath, 'index.html'));
  });
}

app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`KILNIE server running on http://0.0.0.0:${PORT}`);
});
