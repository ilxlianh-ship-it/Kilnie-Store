import crypto from 'crypto';
import type { SyncedProductInput } from './supabaseAdmin';

function getPrintfulConfig() {
  return {
    apiKey: (process.env.PRINTFUL_API_KEY || '').trim(),
    storeId: (process.env.PRINTFUL_STORE_ID || '').trim()
  };
}

function buildPrintfulHeaders(): Record<string, string> {
  const { apiKey, storeId } = getPrintfulConfig();
  const headers: Record<string, string> = {
    'Authorization': `Bearer ${apiKey}`,
    'Content-Type': 'application/json'
  };
  if (storeId) {
    headers['X-PF-Store-Id'] = storeId;
  }
  return headers;
}

export function isPrintfulConfigured(): boolean {
  return Boolean(getPrintfulConfig().apiKey);
}

export async function testPrintfulConnection(): Promise<{
  apiKeyConfigured: boolean;
  connected: boolean;
  storeName?: string;
  storeId?: number | string;
  error?: string;
}> {
  const { apiKey } = getPrintfulConfig();
  if (!apiKey) {
    return {
      apiKeyConfigured: false,
      connected: false,
      error: 'PRINTFUL_API_KEY is not configured.'
    };
  }

  try {
    // Check /store first (works for store-scoped tokens or when X-PF-Store-Id is set)
    const res = await fetch('https://api.printful.com/store', {
      headers: buildPrintfulHeaders()
    });
    const data = await res.json();

    if (res.ok && data?.result) {
      return {
        apiKeyConfigured: true,
        connected: true,
        storeName: data.result.name,
        storeId: data.result.id
      };
    }

    // Fallback to /stores for account-level OAuth tokens without X-PF-Store-Id
    const storesRes = await fetch('https://api.printful.com/stores', {
      headers: buildPrintfulHeaders()
    });
    const storesData = await storesRes.json();
    if (storesRes.ok && Array.isArray(storesData?.result) && storesData.result.length > 0) {
      const firstStore = storesData.result[0];
      return {
        apiKeyConfigured: true,
        connected: true,
        storeName: firstStore.name,
        storeId: firstStore.id
      };
    }

    return {
      apiKeyConfigured: true,
      connected: false,
      error: data?.error?.message || data?.result || `Printful API responded with status ${res.status}`
    };
  } catch (err: any) {
    return {
      apiKeyConfigured: true,
      connected: false,
      error: err.message || 'Unable to reach Printful API.'
    };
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

export async function fetchPrintfulSyncProducts(): Promise<SyncedProductInput[]> {
  const { apiKey } = getPrintfulConfig();
  if (!apiKey) {
    throw new Error('PRINTFUL_API_KEY is not configured.');
  }

  const headers = buildPrintfulHeaders();
  const listRes = await fetch('https://api.printful.com/store/products?limit=100', { headers });
  const listJson = await listRes.json();

  if (!listRes.ok) {
    throw new Error(listJson?.error?.message || listJson?.result || `Printful API error (${listRes.status})`);
  }

  const syncSummaries: any[] = Array.isArray(listJson.result) ? listJson.result : [];
  const catalogVariantCache = new Map<number, any>();
  const syncedProducts: SyncedProductInput[] = [];

  for (const summary of syncSummaries) {
    if (summary.is_ignored) continue;

    const detailRes = await fetch(`https://api.printful.com/store/products/${summary.id}`, { headers });
    const detailJson = await detailRes.json();
    if (!detailRes.ok || !detailJson?.result) {
      continue;
    }

    const syncProduct = detailJson.result.sync_product || summary;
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

      // Fetch real catalog variant cost & availability (cached)
      let catalogVariant = catalogVariantCache.get(catalogVariantId);
      if (!catalogVariant) {
        try {
          const catRes = await fetch(`https://api.printful.com/products/variant/${catalogVariantId}`, { headers });
          const catJson = await catRes.json();
          if (catRes.ok && catJson?.result?.variant) {
            catalogVariant = catJson.result.variant;
            catalogVariantCache.set(catalogVariantId, catalogVariant);
          }
        } catch {
          // Proceed with sync variant metadata if catalog lookup transiently fails
        }
      }

      // Collect genuine mockup preview URLs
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

    if (mappedVariants.length === 0) continue;

    syncedProducts.push({
      printfulProductId: Number(syncProduct.id),
      name: syncProduct.name || 'Untitled KILNIE Piece',
      category: inferCategory(syncProduct.name || ''),
      description: `${syncProduct.name || 'Garment'} — Made to order by KILNIE and fulfilled with care via Printful.`,
      images: Array.from(imageSet),
      suggestedRetailPrice: minRetailPrice ?? 0,
      costPrice: minCostPrice,
      variants: mappedVariants
    });
  }

  return syncedProducts;
}

export async function calculatePrintfulShippingRates(
  recipient: { address1: string; city: string; country_code: string; zip: string },
  items: { variant_id: number; quantity: number }[]
): Promise<{ available: boolean; rates?: any[]; lowestRateUSD?: number; error?: string }> {
  const { apiKey } = getPrintfulConfig();
  if (!apiKey) {
    return { available: false, error: 'PRINTFUL_API_KEY not configured' };
  }

  try {
    const res = await fetch('https://api.printful.com/shipping/rates', {
      method: 'POST',
      headers: buildPrintfulHeaders(),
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

export async function createPrintfulOrder(params: {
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
}): Promise<{
  ok: boolean;
  printfulOrderId?: string;
  status?: string;
  raw?: any;
  error?: string;
}> {
  const { apiKey } = getPrintfulConfig();
  if (!apiKey) {
    return { ok: false, error: 'PRINTFUL_API_KEY is not configured.' };
  }

  try {
    const url = params.confirm
      ? 'https://api.printful.com/orders?confirm=true'
      : 'https://api.printful.com/orders';

    const res = await fetch(url, {
      method: 'POST',
      headers: buildPrintfulHeaders(),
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

export async function fetchPrintfulOrderStatus(printfulOrderId: string): Promise<{
  ok: boolean;
  status?: string;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  raw?: any;
  error?: string;
}> {
  const { apiKey } = getPrintfulConfig();
  if (!apiKey) {
    return { ok: false, error: 'PRINTFUL_API_KEY is not configured.' };
  }

  try {
    const res = await fetch(`https://api.printful.com/orders/${encodeURIComponent(printfulOrderId)}`, {
      headers: buildPrintfulHeaders()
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

export function verifyPrintfulWebhookSignature(rawBody: string, signatureHeader: string | undefined): boolean {
  const secret = (process.env.PRINTFUL_WEBHOOK_SECRET || '').trim();
  if (!secret || !signatureHeader) return false;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  const cleaned = signatureHeader.replace(/^sha256=/i, '').trim();
  const a = Buffer.from(cleaned, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

