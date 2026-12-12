import type { SyncedProductInput } from './supabaseAdmin.js';

export interface PrintfulEnv {
  PRINTFUL_API_KEY?: string;
  PRINTFUL_STORE_ID?: string;
  PRINTFUL_WEBHOOK_SECRET?: string;
}

function readPrintfulEnv(key: keyof PrintfulEnv, env?: PrintfulEnv): string {
  if (env && typeof env[key] === 'string') {
    return String(env[key]).trim();
  }
  if (typeof process !== 'undefined' && process.env && typeof process.env[key] === 'string') {
    return String(process.env[key]).trim();
  }
  return '';
}

function getPrintfulConfig(env?: PrintfulEnv) {
  return {
    apiKey: readPrintfulEnv('PRINTFUL_API_KEY', env),
    storeId: readPrintfulEnv('PRINTFUL_STORE_ID', env),
    webhookSecret: readPrintfulEnv('PRINTFUL_WEBHOOK_SECRET', env)
  };
}

function buildPrintfulHeaders(env?: PrintfulEnv): Record<string, string> {
  const { apiKey, storeId } = getPrintfulConfig(env);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json'
  };
  if (storeId) {
    headers['X-PF-Store-Id'] = storeId;
  }
  return headers;
}

export function isPrintfulConfigured(env?: PrintfulEnv): boolean {
  return Boolean(getPrintfulConfig(env).apiKey);
}

export interface PrintfulConnectionStatus {
  apiKeyConfigured: boolean;
  connected: boolean;
  storeName?: string;
  storeId?: number | string;
  configuredStoreId?: string;
  storeIdMatches?: boolean;
  availableStores?: { id: number | string; name: string }[];
  hasSyncProductsPermission?: boolean;
  syncProductsError?: string;
  hasWebhooksPermission?: boolean;
  webhooksError?: string;
  webhookRegistered?: boolean;
  webhookUrl?: string;
  webhookEvents?: string[];
  totalProductsCount?: number;
  error?: string;
}

export async function testPrintfulConnection(env?: PrintfulEnv): Promise<PrintfulConnectionStatus> {
  const { apiKey, storeId: configuredStoreId } = getPrintfulConfig(env);
  if (!apiKey) {
    return {
      apiKeyConfigured: false,
      connected: false,
      error: 'PRINTFUL_API_KEY is not configured.'
    };
  }

  let headers = buildPrintfulHeaders(env);
  let resolvedStoreId: number | string | undefined;
  let resolvedStoreName: string | undefined;
  let availableStores: { id: number | string; name: string }[] = [];
  let isConnected = false;
  let generalError: string | undefined;

  try {
    const res = await fetch('https://api.printful.com/store', { headers });
    const data = await res.json().catch(() => ({}));

    if (res.ok && data?.result) {
      resolvedStoreName = data.result.name;
      resolvedStoreId = data.result.id;
      isConnected = true;
    }

    const storesRes = await fetch('https://api.printful.com/stores', { headers });
    const storesData = await storesRes.json().catch(() => ({}));
    if (storesRes.ok && Array.isArray(storesData?.result)) {
      availableStores = storesData.result.map((s: any) => ({
        id: s.id,
        name: s.name
      }));
      if (!resolvedStoreId && availableStores.length > 0) {
        resolvedStoreId = availableStores[0].id;
        resolvedStoreName = availableStores[0].name;
        isConnected = true;
      }
    }

    if (!isConnected) {
      generalError = data?.error?.message || data?.result || `Printful API responded with status ${res.status}`;
    }
  } catch (err: any) {
    return {
      apiKeyConfigured: true,
      connected: false,
      error: err.message || 'Unable to reach Printful API.'
    };
  }

  if (!isConnected) {
    return {
      apiKeyConfigured: true,
      connected: false,
      error: generalError || 'Failed to authenticate with Printful API.'
    };
  }

  // Check store ID matching
  let storeIdMatches = true;
  if (configuredStoreId && availableStores.length > 0) {
    storeIdMatches = availableStores.some(s => String(s.id) === String(configuredStoreId));
  }

  // Ensure headers has the store ID
  if (resolvedStoreId && !configuredStoreId) {
    headers = { ...headers, 'X-PF-Store-Id': String(resolvedStoreId) };
  }

  // Test sync_products permission & get product count
  let hasSyncProductsPermission = false;
  let syncProductsError: string | undefined;
  let totalProductsCount = 0;

  try {
    const prodRes = await fetch('https://api.printful.com/store/products?limit=1', { headers });
    const prodJson = await prodRes.json().catch(() => ({}));
    if (prodRes.ok) {
      hasSyncProductsPermission = true;
      totalProductsCount = Number(prodJson.paging?.total || (Array.isArray(prodJson.result) ? prodJson.result.length : 0));
    } else {
      hasSyncProductsPermission = false;
      syncProductsError = prodJson?.error?.message || `HTTP ${prodRes.status} on /store/products`;
    }
  } catch (pErr: any) {
    hasSyncProductsPermission = false;
    syncProductsError = pErr.message;
  }

  // Test webhooks permission & registration status
  let hasWebhooksPermission = false;
  let webhooksError: string | undefined;
  let webhookRegistered = false;
  let webhookUrl: string | undefined;
  let webhookEvents: string[] = [];

  try {
    const whRes = await fetch('https://api.printful.com/webhooks', { headers });
    const whJson = await whRes.json().catch(() => ({}));
    if (whRes.ok) {
      hasWebhooksPermission = true;
      if (whJson?.result?.url) {
        webhookUrl = whJson.result.url;
        webhookEvents = Array.isArray(whJson.result.types) ? whJson.result.types : [];
        webhookRegistered = Boolean(webhookUrl && webhookEvents.includes('product_synced'));
      }
    } else {
      hasWebhooksPermission = false;
      webhooksError = whJson?.error?.message || `HTTP ${whRes.status} on /webhooks`;
    }
  } catch (wErr: any) {
    hasWebhooksPermission = false;
    webhooksError = wErr.message;
  }

  return {
    apiKeyConfigured: true,
    connected: true,
    storeName: resolvedStoreName,
    storeId: resolvedStoreId,
    configuredStoreId: configuredStoreId || undefined,
    storeIdMatches,
    availableStores,
    hasSyncProductsPermission,
    syncProductsError,
    hasWebhooksPermission,
    webhooksError,
    webhookRegistered,
    webhookUrl,
    webhookEvents,
    totalProductsCount,
    error: (!hasSyncProductsPermission && syncProductsError) ? `sync_products permission: ${syncProductsError}` : undefined
  };
}

export async function registerPrintfulWebhook(
  webhookUrl: string,
  env?: PrintfulEnv
): Promise<{ ok: boolean; error?: string; result?: any }> {
  const { apiKey } = getPrintfulConfig(env);
  if (!apiKey) return { ok: false, error: 'PRINTFUL_API_KEY is not configured.' };

  const headers = buildPrintfulHeaders(env);
  try {
    const res = await fetch('https://api.printful.com/webhooks', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        url: webhookUrl,
        types: [
          'product_synced',
          'product_updated',
          'product_deleted',
          'package_shipped',
          'order_created',
          'order_canceled',
          'order_failed'
        ]
      })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.result) {
      return { ok: true, result: data.result };
    }
    return { ok: false, error: data?.error?.message || `Printful webhook setup failed (${res.status})` };
  } catch (err: any) {
    return { ok: false, error: err.message || 'Unable to register webhook with Printful.' };
  }
}

function inferCategory(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('hoodie') || lower.includes('zip')) return 'Hoodies';
  if (lower.includes('sweatshirt') || lower.includes('crewneck') || lower.includes('pullover')) return 'Sweatshirts';
  if (lower.includes('tee') || lower.includes('t-shirt') || lower.includes('shirt') || lower.includes('top')) return 'T-shirts';
  if (lower.includes('tote') || lower.includes('bag') || lower.includes('hat') || lower.includes('cap') || lower.includes('bow') || lower.includes('pin') || lower.includes('sticker')) return 'Accessories';
  if (lower.includes('mug') || lower.includes('pillow') || lower.includes('blanket') || lower.includes('poster') || lower.includes('candle')) return 'Lifestyle';
  return 'Apparel';
}

function parseColorAndSize(variantName: string, catalogVariant?: any): { color: string; size: string } {
  if (catalogVariant?.color || catalogVariant?.size) {
    return {
      color: catalogVariant.color || 'Default',
      size: catalogVariant.size || 'One Size'
    };
  }
  const parts = variantName.split('/').map(p => p.trim());
  if (parts.length >= 3) {
    return { color: parts[parts.length - 2], size: parts[parts.length - 1] };
  }
  if (parts.length === 2) {
    return { color: parts[0], size: parts[1] };
  }
  return { color: 'Default', size: 'One Size' };
}

export interface PrintfulSyncResult {
  totalFound: number;
  importedCount: number;
  failedCount: number;
  errors: string[];
  products: SyncedProductInput[];
}

async function fetchPrintfulWithRetry(url: string, init: RequestInit, retries = 3): Promise<Response> {
  let attempt = 0;
  while (true) {
    const res = await fetch(url, init);
    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      const retryAfterHeader = res.headers.get('retry-after') || res.headers.get('x-ratelimit-reset');
      const retrySeconds = retryAfterHeader ? Number(retryAfterHeader) : 0;
      const delayMs =
        retrySeconds > 0 && retrySeconds <= 15
          ? retrySeconds * 1000
          : Math.min(4000, 600 * Math.pow(2, attempt));
      await new Promise(resolve => setTimeout(resolve, delayMs));
      attempt++;
      continue;
    }
    return res;
  }
}

async function resolvePrintfulHeaders(env?: PrintfulEnv): Promise<Record<string, string>> {
  const { storeId } = getPrintfulConfig(env);
  let headers = buildPrintfulHeaders(env);

  if (!storeId) {
    const storesRes = await fetchPrintfulWithRetry('https://api.printful.com/stores', { headers });
    const storesJson = await storesRes.json().catch(() => ({}));
    const firstStoreId = Array.isArray(storesJson?.result) && storesJson.result[0]?.id ? String(storesJson.result[0].id) : '';
    if (firstStoreId) {
      headers = { ...headers, 'X-PF-Store-Id': firstStoreId };
    }
  }
  return headers;
}

async function mapPrintfulDetailToSyncedProduct(
  syncProductId: number | string,
  headers: Record<string, string>,
  catalogVariantCache: Map<number, any>,
  summaryFallback?: any
): Promise<SyncedProductInput | null> {
  const detailRes = await fetchPrintfulWithRetry(`https://api.printful.com/store/products/${syncProductId}`, { headers });
  const detailJson = await detailRes.json().catch(() => ({}));
  if (!detailRes.ok || !detailJson?.result) {
    throw new Error(detailJson?.error?.message || `Failed to fetch product details (${detailRes.status})`);
  }

  const syncProduct = detailJson.result.sync_product || summaryFallback;
  if (!syncProduct || syncProduct.is_ignored) return null;

  const syncVariants: any[] = Array.isArray(detailJson.result.sync_variants)
    ? detailJson.result.sync_variants
    : [];

  const imageSet = new Set<string>();
  if (syncProduct.thumbnail_url) {
    imageSet.add(syncProduct.thumbnail_url);
  }

  const mappedVariants: SyncedProductInput['variants'] = [];
  let minRetailPrice: number | null = null;
  let minCostPrice: number | null = null;

  for (const sv of syncVariants) {
    if (sv.is_ignored) continue;

    const catalogVariantId = Number(sv.variant_id || sv.product?.variant_id || 0);
    if (!catalogVariantId) continue;

    let catalogVariant = catalogVariantCache.get(catalogVariantId);
    if (!catalogVariant) {
      try {
        const catRes = await fetchPrintfulWithRetry(`https://api.printful.com/products/variant/${catalogVariantId}`, { headers });
        const catJson = await catRes.json().catch(() => ({}));
        if (catRes.ok && catJson?.result?.variant) {
          catalogVariant = catJson.result.variant;
          catalogVariantCache.set(catalogVariantId, catalogVariant);
        }
      } catch {
        // Proceed with sync variant metadata if catalog lookup fails
      }
    }

    let previewImageUrl: string | null = null;
    if (Array.isArray(sv.files)) {
      for (const f of sv.files) {
        if (f.type === 'preview' && f.preview_url) {
          imageSet.add(f.preview_url);
          if (!previewImageUrl) previewImageUrl = f.preview_url;
        } else if (f.preview_url && !previewImageUrl) {
          previewImageUrl = f.preview_url;
        }
      }
    }
    if (!previewImageUrl && sv.product?.image) {
      previewImageUrl = sv.product.image;
      imageSet.add(sv.product.image);
    }

    const retailPrice = sv.retail_price ? Number(sv.retail_price) : null;
    if (retailPrice !== null && retailPrice > 0) {
      minRetailPrice = minRetailPrice === null ? retailPrice : Math.min(minRetailPrice, retailPrice);
    }

    const costPrice = catalogVariant?.price ? Number(catalogVariant.price) : null;
    if (costPrice !== null && costPrice >= 0) {
      minCostPrice = minCostPrice === null ? costPrice : Math.min(minCostPrice, costPrice);
    }

    const availabilityStatus = sv.availability_status || catalogVariant?.availability_status || 'active';
    const inStock = availabilityStatus !== 'discontinued' &&
      availabilityStatus !== 'out_of_stock' &&
      (catalogVariant?.in_stock !== false);

    const { color, size } = parseColorAndSize(sv.name || '', catalogVariant);

    mappedVariants.push({
      printfulVariantId: catalogVariantId,
      printfulSyncVariantId: Number(sv.id),
      sku: sv.sku || null,
      color,
      size,
      retailPrice,
      costPrice,
      inStock,
      availabilityStatus,
      previewImageUrl
    });
  }

  if (mappedVariants.length === 0) return null;

  const finalRetailPrice = minRetailPrice && minRetailPrice > 0 ? minRetailPrice : 29.00;

  return {
    printfulProductId: Number(syncProduct.id),
    name: syncProduct.name || 'Untitled KILNIE Piece',
    category: inferCategory(syncProduct.name || ''),
    description: `${syncProduct.name || 'Garment'} — Made to order by KILNIE and fulfilled with care via Printful.`,
    images: Array.from(imageSet),
    suggestedRetailPrice: finalRetailPrice,
    costPrice: minCostPrice,
    variants: mappedVariants
  };
}

export async function fetchPrintfulSingleSyncProduct(
  syncProductId: number | string,
  env?: PrintfulEnv
): Promise<PrintfulSyncResult> {
  const { apiKey } = getPrintfulConfig(env);
  if (!apiKey) {
    throw new Error('PRINTFUL_API_KEY is not configured.');
  }

  const headers = await resolvePrintfulHeaders(env);
  const catalogVariantCache = new Map<number, any>();
  const product = await mapPrintfulDetailToSyncedProduct(syncProductId, headers, catalogVariantCache);

  return {
    totalFound: product ? 1 : 0,
    importedCount: product ? 1 : 0,
    failedCount: 0,
    errors: [],
    products: product ? [product] : []
  };
}

export async function fetchPrintfulSyncProducts(env?: PrintfulEnv): Promise<PrintfulSyncResult> {
  const { apiKey } = getPrintfulConfig(env);
  if (!apiKey) {
    throw new Error('PRINTFUL_API_KEY is not configured.');
  }

  const headers = await resolvePrintfulHeaders(env);

  // 1. Paginated retrieval of ALL products from Printful
  let offset = 0;
  const limit = 100;
  const allSummaries: any[] = [];
  let totalFound = 0;
  let hasMore = true;

  while (hasMore) {
    const listRes = await fetchPrintfulWithRetry(`https://api.printful.com/store/products?offset=${offset}&limit=${limit}&status=all`, { headers });
    const listJson = await listRes.json().catch(() => ({}));

    if (!listRes.ok) {
      throw new Error(listJson?.error?.message || listJson?.result || `Printful API error (${listRes.status})`);
    }

    const pageItems = Array.isArray(listJson.result) ? listJson.result : [];
    const total = Number(listJson.paging?.total || 0);
    totalFound = total || (allSummaries.length + pageItems.length);
    allSummaries.push(...pageItems);

    offset += pageItems.length;
    if (pageItems.length === 0 || offset >= total) {
      hasMore = false;
    }
  }

  const catalogVariantCache = new Map<number, any>();
  const syncedProducts: SyncedProductInput[] = [];
  const errors: string[] = [];
  let importedCount = 0;
  let failedCount = 0;

  for (const summary of allSummaries) {
    if (summary.is_ignored) continue;

    try {
      const mapped = await mapPrintfulDetailToSyncedProduct(summary.id, headers, catalogVariantCache, summary);
      if (mapped) {
        syncedProducts.push(mapped);
        importedCount++;
      }
    } catch (pErr: any) {
      failedCount++;
      errors.push(`Product #${summary.id} ("${summary.name || 'Unknown'}"): ${pErr.message}`);
    }
  }

  return {
    totalFound,
    importedCount,
    failedCount,
    errors,
    products: syncedProducts
  };
}

export async function calculatePrintfulShippingRates(
  recipient: { address1: string; city: string; country_code: string; zip: string },
  items: { variant_id: number; quantity: number }[],
  env?: PrintfulEnv
): Promise<{ available: boolean; rates?: any[]; lowestRateUSD?: number; error?: string }> {
  const { apiKey } = getPrintfulConfig(env);
  if (!apiKey) {
    return { available: false, error: 'PRINTFUL_API_KEY not configured' };
  }

  try {
    const res = await fetch('https://api.printful.com/shipping/rates', {
      method: 'POST',
      headers: buildPrintfulHeaders(env),
      body: JSON.stringify({ recipient, items })
    });
    const data = await res.json();
    if (!res.ok || !Array.isArray(data.result)) {
      return { available: false, error: data?.error?.message || 'Unable to calculate shipping rates' };
    }
    const rates = data.result;
    const lowest = rates.reduce((min: number, r: any) => {
      const val = Number(r.rate);
      return Number.isFinite(val) && val < min ? val : min;
    }, Infinity);
    return {
      available: true,
      rates,
      lowestRateUSD: Number.isFinite(lowest) ? lowest : undefined
    };
  } catch (err: any) {
    return { available: false, error: err.message };
  }
}

export async function createPrintfulOrder(
  params: {
    externalId: string;
    recipient: {
      name: string;
      address1: string;
      city: string;
      country_code: string;
      zip: string;
      email: string;
      phone?: string;
    };
    items: { sync_variant_id?: number; variant_id?: number; quantity: number }[];
    confirm?: boolean;
  },
  env?: PrintfulEnv
): Promise<{
  ok: boolean;
  printfulOrderId?: string;
  status?: string;
  raw?: any;
  error?: string;
}> {
  const { apiKey } = getPrintfulConfig(env);
  if (!apiKey) {
    return { ok: false, error: 'PRINTFUL_API_KEY is not configured.' };
  }

  try {
    const url = params.confirm
      ? 'https://api.printful.com/orders?confirm=true'
      : 'https://api.printful.com/orders';

    const res = await fetch(url, {
      method: 'POST',
      headers: buildPrintfulHeaders(env),
      body: JSON.stringify({
        external_id: params.externalId,
        recipient: params.recipient,
        items: params.items.map(it =>
          it.sync_variant_id
            ? { sync_variant_id: it.sync_variant_id, quantity: it.quantity }
            : { variant_id: it.variant_id, quantity: it.quantity }
        )
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.result) {
      return {
        ok: false,
        raw: data,
        error: data?.error?.message || data?.result || `Printful order creation error (${res.status})`
      };
    }

    return {
      ok: true,
      printfulOrderId: String(data.result.id),
      status: String(data.result.status || 'draft'),
      raw: data.result
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Unable to send order to Printful.' };
  }
}

export async function fetchPrintfulOrderStatus(
  printfulOrderId: string,
  env?: PrintfulEnv
): Promise<{
  ok: boolean;
  status?: string;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  raw?: any;
  error?: string;
}> {
  const { apiKey } = getPrintfulConfig(env);
  if (!apiKey) {
    return { ok: false, error: 'PRINTFUL_API_KEY is not configured.' };
  }

  try {
    const res = await fetch(`https://api.printful.com/orders/${encodeURIComponent(printfulOrderId)}`, {
      headers: buildPrintfulHeaders(env)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.result) {
      return {
        ok: false,
        error: data?.error?.message || `Printful order lookup failed (${res.status})`
      };
    }

    const shipments: any[] = Array.isArray(data.result.shipments) ? data.result.shipments : [];
    const firstShipment = shipments[0];

    return {
      ok: true,
      status: String(data.result.status || ''),
      trackingNumber: firstShipment?.tracking_number ? String(firstShipment.tracking_number) : null,
      trackingUrl: firstShipment?.tracking_url ? String(firstShipment.tracking_url) : null,
      raw: data.result
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Printful order status fetch failed.' };
  }
}

function toHexLower(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualAscii(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyPrintfulWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined | null,
  env?: PrintfulEnv
): Promise<boolean> {
  const secret = readPrintfulEnv('PRINTFUL_WEBHOOK_SECRET', env);
  
  let payload: any = {};
  try {
    payload = JSON.parse(rawBody);
  } catch {
    payload = { raw: rawBody };
  }

  const eventType = String(payload?.type || payload?.event || '').trim().toLowerCase();
  const isTestOrPing =
    !eventType ||
    eventType === 'webhook.test' ||
    eventType === 'ping' ||
    eventType === 'test' ||
    payload?.test === true ||
    payload?.ping === true;

  if (!secret || isTestOrPing) return true;
  if (!signatureHeader) return false;

  const cleaned = signatureHeader.replace(/^sha256=/i, '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleaned)) return false;

  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const macBuffer = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(rawBody));
  const expected = toHexLower(macBuffer);
  return timingSafeEqualAscii(cleaned, expected);
}
