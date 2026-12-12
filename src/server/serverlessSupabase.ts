import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Product, ProductVariant, OrderRecord, StoreSettings, CheckoutSessionRecord } from '../types.js';
import type { SyncedProductInput } from './supabaseAdmin.js';

export interface ServerlessSupabaseEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

const DEFAULT_STORE_SETTINGS: StoreSettings = {
  storeName: 'KILNIE',
  tagline: 'Wear your little dream.',
  announcementEn: 'Complimentary worldwide shipping on orders over $75 | Code KILNIE10 for 10% off',
  announcementFr: 'Livraison internationale offerte dès 75$ | Code KILNIE10 (-10%)',
  freeShippingThresholdUSD: 75,
  supportEmail: ''
};

function readSupabaseEnv(key: keyof ServerlessSupabaseEnv, env?: ServerlessSupabaseEnv): string {
  if (env && typeof env[key] === 'string') {
    return String(env[key]).trim();
  }
  if (typeof process !== 'undefined' && process.env && typeof process.env[key] === 'string') {
    return String(process.env[key]).trim();
  }
  return '';
}

export function sanitizeSupabaseUrl(raw: string): { url: string | null; error?: string } {
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
  if (!cleaned) return { url: null };
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { url: null, error: 'SUPABASE_URL must start with https:// (or http://).' };
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return { url: null, error: 'SUPABASE_URL does not contain a valid Supabase hostname.' };
    }
    if (parsed.pathname && parsed.pathname !== '/') {
      return {
        url: null,
        error: 'SUPABASE_URL should be your project API origin (https://<project-ref>.supabase.co) without a path.'
      };
    }
    return { url: parsed.origin };
  } catch {
    return { url: null, error: 'SUPABASE_URL is not a valid URL (expected https://<project-ref>.supabase.co).' };
  }
}

export function getServerlessSupabaseClient(env?: ServerlessSupabaseEnv): {
  client: SupabaseClient | null;
  configured: boolean;
  error?: string;
} {
  const rawUrl = readSupabaseEnv('SUPABASE_URL', env);
  const serviceKey = readSupabaseEnv('SUPABASE_SERVICE_ROLE_KEY', env).replace(/^["']|["']$/g, '');
  const { url, error } = sanitizeSupabaseUrl(rawUrl);

  if (!url || !serviceKey) {
    return {
      client: null,
      configured: Boolean(rawUrl && serviceKey),
      error: error || 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not configured.'
    };
  }

  const client = createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });

  return { client, configured: true };
}

function slugify(text: string, suffix: string | number): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return `${base || 'product'}-${suffix}`;
}

export function mapRowToProduct(row: any, includeCosts: boolean): Product {
  const images = Array.isArray(row.product_images)
    ? [...row.product_images]
        .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0))
        .map((img: any) => img.image_url)
    : [];

  const rawVariants = Array.isArray(row.product_variants) ? row.product_variants : [];
  const variants: ProductVariant[] = rawVariants.map((v: any) => {
    const costVal = Array.isArray(v.variant_costs)
      ? v.variant_costs[0]?.cost_price
      : v.variant_costs?.cost_price;

    const mapped: ProductVariant = {
      id: v.id,
      color: v.color,
      size: v.size,
      printfulVariantId: Number(v.printful_variant_id),
      printfulSyncVariantId: v.printful_sync_variant_id ? Number(v.printful_sync_variant_id) : undefined,
      price: v.price !== null && v.price !== undefined ? Number(v.price) : null,
      inStock: Boolean(v.in_stock),
      availabilityStatus: v.availability_status || 'active',
      sku: v.sku || null,
      previewImageUrl: v.preview_image_url || null
    };
    if (includeCosts) {
      mapped.costPrice = costVal !== null && costVal !== undefined ? Number(costVal) : null;
    }
    return mapped;
  });

  const availableVariants = includeCosts ? variants : variants.filter(v => v.inStock);
  const colors = Array.from(new Set(availableVariants.map(v => v.color).filter(Boolean)));
  const sizes = Array.from(new Set(availableVariants.map(v => v.size).filter(Boolean)));

  const prodCostVal = Array.isArray(row.product_costs)
    ? row.product_costs[0]?.cost_price
    : row.product_costs?.cost_price;

  const product: Product = {
    id: row.id,
    name: row.name,
    category: row.category_name || 'Apparel',
    collection: row.collection_name || 'Signature',
    price: Number(row.price || 0),
    compareAtPrice:
      row.compare_at_price !== null && row.compare_at_price !== undefined ? Number(row.compare_at_price) : null,
    description: row.description || '',
    materialInfo: row.material_info || '',
    careInstructions: row.care_instructions || '',
    images,
    colors,
    sizes,
    printfulProductId: Number(row.printful_product_id),
    isPublished: Boolean(row.is_published),
    isBestSeller: Boolean(row.is_best_seller),
    isNewArrival: Boolean(row.is_new_arrival),
    variants: availableVariants
  };

  if (includeCosts) {
    product.costPrice = prodCostVal !== null && prodCostVal !== undefined ? Number(prodCostVal) : null;
  }

  return product;
}

export function mapOrderRow(data: any): OrderRecord {
  return {
    id: data.id,
    orderId: data.order_id,
    customerEmail: data.customer_email,
    shippingAddress: data.shipping_address,
    subtotalUSD: Number(data.subtotal_usd),
    discountUSD: Number(data.discount_usd),
    shippingUSD: Number(data.shipping_usd),
    taxUSD: Number(data.tax_usd),
    totalUSD: Number(data.total_usd),
    currency: data.currency,
    language: data.language || 'en',
    paymentStatus: data.payment_status,
    fulfillmentStatus: data.fulfillment_status,
    printfulOrderId: data.printful_order_id || null,
    trackingNumber: data.tracking_number || null,
    trackingUrl: data.tracking_url || null,
    items: data.order_items || [],
    createdAt: data.created_at
  };
}

export function mapCheckoutSessionRow(row: any): CheckoutSessionRecord {
  return {
    sessionId: row.session_id,
    idempotencyKey: row.idempotency_key,
    paymentReference: row.payment_reference || row.session_id,
    customerEmail: row.customer_email,
    shippingAddress: row.shipping_address,
    items: Array.isArray(row.items) ? row.items : [],
    subtotalUSD: Number(row.subtotal_usd),
    discountUSD: Number(row.discount_usd),
    shippingUSD: Number(row.shipping_usd),
    taxUSD: Number(row.tax_usd),
    totalUSD: Number(row.total_usd),
    displayCurrency: row.display_currency,
    payableDisplayAmount: Number(row.payable_display_amount),
    payableXOF: Number(row.payable_xof),
    chargeCurrency: row.charge_currency || 'USD',
    chargeAmount: Number(row.charge_amount ?? row.total_usd),
    language: row.language || 'en',
    paymentProvider: 'saspay',
    saspaySessionId: row.saspay_session_id || null,
    saspayPaymentId: row.saspay_payment_id || null,
    status: row.status,
    createdOrderId: row.created_order_id || null,
    createdAt: row.created_at
  };
}

export async function testServerlessSupabaseConnection(env?: ServerlessSupabaseEnv): Promise<{
  configured: boolean;
  connected: boolean;
  error?: string;
}> {
  const { client, configured, error } = getServerlessSupabaseClient(env);
  if (!client) {
    return { configured, connected: false, error };
  }
  try {
    const { error: qErr } = await client.from('products').select('id').limit(1);
    if (qErr) {
      return { configured: true, connected: false, error: qErr.message };
    }
    return { configured: true, connected: true };
  } catch (err: any) {
    return { configured: true, connected: false, error: err?.message || 'Supabase connection failed' };
  }
}

export async function getServerlessStoreSettings(supabase: SupabaseClient | null): Promise<StoreSettings> {
  if (!supabase) return { ...DEFAULT_STORE_SETTINGS };
  try {
    const { data, error } = await supabase
      .from('store_settings')
      .select('*')
      .eq('id', 'primary')
      .maybeSingle();
    if (error || !data) return { ...DEFAULT_STORE_SETTINGS };
    return {
      storeName: data.store_name || DEFAULT_STORE_SETTINGS.storeName,
      tagline: data.tagline || DEFAULT_STORE_SETTINGS.tagline,
      announcementEn: data.announcement_en || DEFAULT_STORE_SETTINGS.announcementEn,
      announcementFr: data.announcement_fr || DEFAULT_STORE_SETTINGS.announcementFr,
      freeShippingThresholdUSD: Number(data.free_shipping_threshold_usd ?? 75),
      supportEmail: data.support_email || ''
    };
  } catch {
    return { ...DEFAULT_STORE_SETTINGS };
  }
}

export async function resolveServerlessDiscountPercent(
  supabase: SupabaseClient | null,
  rawCode?: string | null
): Promise<number> {
  const cleanCode = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
  if (!cleanCode) return 0;

  if (supabase) {
    try {
      const { data } = await supabase
        .from('discount_codes')
        .select('discount_percent, active, expires_at')
        .eq('code', cleanCode)
        .maybeSingle();
      if (data && data.active) {
        if (!data.expires_at || new Date(data.expires_at).getTime() > Date.now()) {
          const pct = Number(data.discount_percent);
          if (Number.isFinite(pct) && pct > 0 && pct <= 100) {
            return pct / 100;
          }
        }
      }
    } catch {
      // Fallback to built-in promotional codes if table is absent
    }
  }

  if (cleanCode === 'KILNIE10') return 0.1;
  if (cleanCode === 'WELCOME20') return 0.2;
  return 0;
}

export async function getAllServerlessProducts(
  supabase: SupabaseClient | null,
  includeCosts: boolean,
  publishedOnly: boolean
): Promise<Product[]> {
  if (!supabase) return [];

  const selectQuery = includeCosts
    ? `*, product_images(*), product_variants(*, variant_costs(*)), product_costs(*)`
    : `*, product_images(*), product_variants(*)`;

  let query = supabase
    .from('products')
    .select(selectQuery)
    .order('created_at', { ascending: false });

  if (publishedOnly) {
    query = query.eq('is_published', true).gt('price', 0);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Supabase products query failed: ${error.message}`);
  }

  return (data || []).map((row: any) => mapRowToProduct(row, includeCosts));
}

export async function getServerlessProductById(
  supabase: SupabaseClient | null,
  id: string,
  includeCosts: boolean,
  publishedOnly: boolean
): Promise<Product | null> {
  if (!supabase) return null;

  const selectQuery = includeCosts
    ? `*, product_images(*), product_variants(*, variant_costs(*)), product_costs(*)`
    : `*, product_images(*), product_variants(*)`;

  let query = supabase.from('products').select(selectQuery).eq('id', id);
  if (publishedOnly) {
    query = query.eq('is_published', true).gt('price', 0);
  }

  const { data, error } = await query.maybeSingle();
  if (error || !data) return null;

  const mapped = mapRowToProduct(data, includeCosts);
  const { data: reviewsData } = await supabase
    .from('product_reviews')
    .select('*')
    .eq('product_id', id)
    .order('created_at', { ascending: false });

  if (reviewsData && reviewsData.length > 0) {
    mapped.reviews = reviewsData.map((r: any) => ({
      id: r.id,
      authorName: r.author_name,
      rating: r.rating,
      comment: r.comment,
      verifiedPurchase: Boolean(r.verified_purchase),
      createdAt: r.created_at
    }));
    mapped.reviewsCount = reviewsData.length;
    mapped.rating = Number(
      (reviewsData.reduce((s: number, r: any) => s + Number(r.rating), 0) / reviewsData.length).toFixed(1)
    );
  }

  return mapped;
}

export async function upsertServerlessSyncedProducts(
  supabase: SupabaseClient,
  syncedItems: SyncedProductInput[]
): Promise<{ syncedCount: number; products: Product[] }> {
  for (const item of syncedItems) {
    const { data: existingProd } = await supabase
      .from('products')
      .select('id')
      .eq('printful_product_id', item.printfulProductId)
      .maybeSingle();

    let productId: string;

    if (existingProd) {
      productId = existingProd.id;
      await supabase
        .from('products')
        .update({
          name: item.name,
          category_name: item.category,
          price: item.suggestedRetailPrice > 0 ? item.suggestedRetailPrice : 29.00,
          is_published: true,
          updated_at: new Date().toISOString()
        })
        .eq('id', productId);
    } else {
      await supabase
        .from('categories')
        .upsert(
          {
            name: item.category,
            slug: slugify(item.category, 'cat')
          },
          { onConflict: 'name' }
        );

      const { data: catRow } = await supabase
        .from('categories')
        .select('id')
        .eq('name', item.category)
        .maybeSingle();

      const { data: insertedProd, error: insertErr } = await supabase
        .from('products')
        .insert({
          name: item.name,
          slug: slugify(item.name, item.printfulProductId),
          category_id: catRow?.id || null,
          category_name: item.category,
          collection_name: item.collection || 'Signature',
          price: item.suggestedRetailPrice > 0 ? item.suggestedRetailPrice : 29.00,
          printful_product_id: item.printfulProductId,
          description: item.description,
          is_published: true,
          is_best_seller: false,
          is_new_arrival: true
        })
        .select('id')
        .single();

      if (insertErr || !insertedProd) {
        throw new Error(`Failed to insert product ${item.name}: ${insertErr?.message}`);
      }
      productId = insertedProd.id;
    }

    if (item.costPrice !== null) {
      await supabase
        .from('product_costs')
        .upsert(
          {
            product_id: productId,
            cost_price: item.costPrice,
            updated_at: new Date().toISOString()
          },
          { onConflict: 'product_id' }
        );
    }

    if (item.images.length > 0) {
      await supabase.from('product_images').delete().eq('product_id', productId);
      const imageRows = item.images.map((url, idx) => ({
        product_id: productId,
        image_url: url,
        position: idx
      }));
      await supabase.from('product_images').insert(imageRows);
    }

    for (const v of item.variants) {
      const { data: existingVar } = await supabase
        .from('product_variants')
        .select('id, price')
        .eq('printful_sync_variant_id', v.printfulSyncVariantId)
        .maybeSingle();

      let variantId: string;

      if (existingVar) {
        variantId = existingVar.id;
        await supabase
          .from('product_variants')
          .update({
            printful_variant_id: v.printfulVariantId,
            sku: v.sku,
            color: v.color,
            size: v.size,
            price: existingVar.price ?? v.retailPrice,
            in_stock: v.inStock,
            availability_status: v.availabilityStatus,
            preview_image_url: v.previewImageUrl,
            updated_at: new Date().toISOString()
          })
          .eq('id', variantId);
      } else {
        const { data: insertedVar, error: varErr } = await supabase
          .from('product_variants')
          .insert({
            product_id: productId,
            printful_variant_id: v.printfulVariantId,
            printful_sync_variant_id: v.printfulSyncVariantId,
            sku: v.sku,
            color: v.color,
            size: v.size,
            price: v.retailPrice,
            in_stock: v.inStock,
            availability_status: v.availabilityStatus,
            preview_image_url: v.previewImageUrl
          })
          .select('id')
          .single();

        if (varErr || !insertedVar) {
          throw new Error(`Failed to upsert variant ${v.printfulSyncVariantId}: ${varErr?.message}`);
        }
        variantId = insertedVar.id;
      }

      if (v.costPrice !== null) {
        await supabase
          .from('variant_costs')
          .upsert(
            {
              variant_id: variantId,
              cost_price: v.costPrice,
              updated_at: new Date().toISOString()
            },
            { onConflict: 'variant_id' }
          );
      }
    }
  }

  const products = await getAllServerlessProducts(supabase, true, false);
  return { syncedCount: syncedItems.length, products };
}
