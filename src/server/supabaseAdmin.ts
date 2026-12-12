import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Product, ProductVariant, OrderRecord, StoreSettings, CheckoutSessionRecord } from '../types.js';

function sanitizeAndValidateSupabaseUrl(raw: string): { url: string | null; error?: string } {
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

const RAW_SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const { url: SUPABASE_URL, error: SUPABASE_URL_ERROR } = sanitizeAndValidateSupabaseUrl(RAW_SUPABASE_URL);
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim().replace(/^["']|["']$/g, '');

let supabaseAdminClient: SupabaseClient | null = null;

if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
  supabaseAdminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}

// Clean in-memory fallback store (strictly empty until synced with Printful; no demo data!)
let memoryProducts: Product[] = [];
let memoryOrders: OrderRecord[] = [];
let memoryCheckoutSessions: CheckoutSessionRecord[] = [];
let memoryPayments: any[] = [];
let memorySubscribers: string[] = [];
let memoryContacts: any[] = [];
let memoryStoreSettings: StoreSettings = {
  storeName: 'KILNIE',
  tagline: 'Wear your little dream.',
  announcementEn: 'Complimentary worldwide shipping on orders over $75 | Code KILNIE10 for 10% off',
  announcementFr: 'Livraison internationale offerte dès 75$ | Code KILNIE10 (-10%)',
  freeShippingThresholdUSD: 75,
  supportEmail: ''
};

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseAdminClient);
}

export function getSupabaseAdmin(): SupabaseClient | null {
  return supabaseAdminClient;
}

export async function verifySupabaseCustomerToken(token: string): Promise<{ userId: string; email: string } | null> {
  if (!supabaseAdminClient || !token) return null;
  try {
    const { data, error } = await supabaseAdminClient.auth.getUser(token);
    if (error || !data?.user?.email) return null;
    return {
      userId: data.user.id,
      email: data.user.email.toLowerCase()
    };
  } catch {
    return null;
  }
}

export async function testSupabaseConnection(): Promise<{ configured: boolean; connected: boolean; error?: string }> {
  if (!supabaseAdminClient) {
    return {
      configured: Boolean(RAW_SUPABASE_URL.trim() && SUPABASE_SERVICE_ROLE_KEY),
      connected: false,
      error: SUPABASE_URL_ERROR || 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not configured.'
    };
  }
  try {
    const { error } = await supabaseAdminClient.from('products').select('id').limit(1);
    if (error) {
      return { configured: true, connected: false, error: error.message };
    }
    return { configured: true, connected: true };
  } catch (err: any) {
    return { configured: true, connected: false, error: err.message || 'Supabase connection failed' };
  }
}

export async function getStoredAdminHash(): Promise<string | null> {
  if (!supabaseAdminClient) return null;
  try {
    const { data, error } = await supabaseAdminClient
      .from('admin_config')
      .select('password_hash')
      .eq('id', 'primary')
      .maybeSingle();
    if (error || !data) return null;
    return data.password_hash || null;
  } catch {
    return null;
  }
}

export async function saveStoredAdminHash(hash: string): Promise<boolean> {
  if (!supabaseAdminClient) return false;
  try {
    const { error } = await supabaseAdminClient
      .from('admin_config')
      .upsert({
        id: 'primary',
        password_hash: hash,
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' });
    return !error;
  } catch {
    return false;
  }
}

export async function getStoreSettingsFromDb(): Promise<StoreSettings> {
  if (!supabaseAdminClient) {
    return memoryStoreSettings;
  }
  try {
    const { data, error } = await supabaseAdminClient
      .from('store_settings')
      .select('*')
      .eq('id', 'primary')
      .maybeSingle();
    if (error || !data) return memoryStoreSettings;
    return {
      storeName: data.store_name || 'KILNIE',
      tagline: data.tagline || 'Wear your little dream.',
      announcementEn: data.announcement_en || memoryStoreSettings.announcementEn,
      announcementFr: data.announcement_fr || memoryStoreSettings.announcementFr,
      freeShippingThresholdUSD: Number(data.free_shipping_threshold_usd ?? 75),
      supportEmail: data.support_email || ''
    };
  } catch {
    return memoryStoreSettings;
  }
}

export async function updateStoreSettingsInDb(updates: Partial<StoreSettings>): Promise<StoreSettings> {
  const next: StoreSettings = {
    storeName: updates.storeName ?? memoryStoreSettings.storeName,
    tagline: updates.tagline ?? memoryStoreSettings.tagline,
    announcementEn: updates.announcementEn ?? memoryStoreSettings.announcementEn,
    announcementFr: updates.announcementFr ?? memoryStoreSettings.announcementFr,
    freeShippingThresholdUSD: typeof updates.freeShippingThresholdUSD === 'number'
      ? updates.freeShippingThresholdUSD
      : memoryStoreSettings.freeShippingThresholdUSD,
    supportEmail: updates.supportEmail ?? memoryStoreSettings.supportEmail
  };

  memoryStoreSettings = next;

  if (!supabaseAdminClient) {
    return next;
  }

  const { error } = await supabaseAdminClient
    .from('store_settings')
    .upsert({
      id: 'primary',
      store_name: next.storeName,
      tagline: next.tagline,
      announcement_en: next.announcementEn,
      announcement_fr: next.announcementFr,
      free_shipping_threshold_usd: next.freeShippingThresholdUSD,
      support_email: next.supportEmail,
      updated_at: new Date().toISOString()
    }, { onConflict: 'id' });

  if (error) {
    throw new Error(`Failed to save store settings: ${error.message}`);
  }

  return getStoreSettingsFromDb();
}

function slugify(text: string, suffix: string | number): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return `${base || 'product'}-${suffix}`;
}

function mapRowToProduct(row: any, includeCosts: boolean): Product {
  const images = Array.isArray(row.product_images)
    ? [...row.product_images]
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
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
    compareAtPrice: row.compare_at_price !== null && row.compare_at_price !== undefined ? Number(row.compare_at_price) : null,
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

export async function getAllProductsFromDb(includeCosts: boolean, publishedOnly: boolean): Promise<Product[]> {
  if (!supabaseAdminClient) {
    const list = publishedOnly
      ? memoryProducts.filter(p => p.isPublished && p.price > 0)
      : memoryProducts;
    return list.map(p => sanitizeProduct(p, includeCosts));
  }

  const selectQuery = includeCosts
    ? `*, product_images(*), product_variants(*, variant_costs(*)), product_costs(*)`
    : `*, product_images(*), product_variants(*)`;

  let query = supabaseAdminClient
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

export async function getProductByIdFromDb(id: string, includeCosts: boolean, publishedOnly: boolean): Promise<Product | null> {
  if (!supabaseAdminClient) {
    const found = memoryProducts.find(p => p.id === id);
    if (!found) return null;
    if (publishedOnly && (!found.isPublished || found.price <= 0)) return null;
    return sanitizeProduct(found, includeCosts);
  }

  const selectQuery = includeCosts
    ? `*, product_images(*), product_variants(*, variant_costs(*)), product_costs(*)`
    : `*, product_images(*), product_variants(*)`;

  let query = supabaseAdminClient
    .from('products')
    .select(selectQuery)
    .eq('id', id);

  if (publishedOnly) {
    query = query.eq('is_published', true).gt('price', 0);
  }

  const { data, error } = await query.maybeSingle();
  if (error || !data) return null;

  const mapped = mapRowToProduct(data, includeCosts);

  const { data: reviewsData } = await supabaseAdminClient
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
    mapped.rating = Number((reviewsData.reduce((s: number, r: any) => s + Number(r.rating), 0) / reviewsData.length).toFixed(1));
  }

  return mapped;
}

function sanitizeProduct(p: Product, includeCosts: boolean): Product {
  const variants = (includeCosts ? p.variants : p.variants.filter(v => v.inStock)).map(v => {
    const copy = { ...v };
    if (!includeCosts) delete copy.costPrice;
    return copy;
  });
  const colors = Array.from(new Set(variants.map(v => v.color).filter(Boolean)));
  const sizes = Array.from(new Set(variants.map(v => v.size).filter(Boolean)));
  const copy: Product = {
    ...p,
    colors,
    sizes,
    variants
  };
  if (!includeCosts) {
    delete copy.costPrice;
  }
  return copy;
}

export interface SyncedProductInput {
  printfulProductId: number;
  name: string;
  category: string;
  collection?: string;
  description: string;
  images: string[];
  suggestedRetailPrice: number;
  costPrice: number | null;
  variants: {
    printfulVariantId: number;
    printfulSyncVariantId: number;
    sku: string | null;
    color: string;
    size: string;
    retailPrice: number | null;
    costPrice: number | null;
    inStock: boolean;
    availabilityStatus: string;
    previewImageUrl: string | null;
  }[];
}

export async function upsertSyncedProducts(syncedItems: SyncedProductInput[]): Promise<{ syncedCount: number; products: Product[] }> {
  if (!supabaseAdminClient) {
    for (const item of syncedItems) {
      const existingIdx = memoryProducts.findIndex(p => p.printfulProductId === item.printfulProductId);
      const existing = existingIdx > -1 ? memoryProducts[existingIdx] : null;

      const variants: ProductVariant[] = item.variants.map(v => {
        const existingVar = existing?.variants.find(
          ev => ev.printfulSyncVariantId === v.printfulSyncVariantId || ev.printfulVariantId === v.printfulVariantId
        );
        return {
          id: existingVar?.id || `var_${v.printfulSyncVariantId}`,
          color: v.color,
          size: v.size,
          printfulVariantId: v.printfulVariantId,
          printfulSyncVariantId: v.printfulSyncVariantId,
          sku: v.sku,
          price: existingVar?.price ?? v.retailPrice,
          costPrice: v.costPrice,
          inStock: v.inStock,
          availabilityStatus: v.availabilityStatus,
          previewImageUrl: v.previewImageUrl
        };
      });

      const availableVariants = variants.filter(v => v.inStock);
      const colors = Array.from(new Set(availableVariants.map(v => v.color).filter(Boolean)));
      const sizes = Array.from(new Set(availableVariants.map(v => v.size).filter(Boolean)));

      const resolvedPrice = existing ? existing.price : item.suggestedRetailPrice;

      const updatedProduct: Product = {
        id: existing?.id || `prod_${item.printfulProductId}`,
        name: existing?.name || item.name,
        category: existing?.category || item.category,
        collection: existing?.collection || item.collection || 'Signature',
        price: resolvedPrice,
        compareAtPrice: existing?.compareAtPrice ?? null,
        costPrice: item.costPrice,
        description: existing?.description || item.description,
        materialInfo: existing?.materialInfo || '',
        careInstructions: existing?.careInstructions || '',
        images: item.images.length > 0 ? item.images : (existing?.images || []),
        colors,
        sizes,
        printfulProductId: item.printfulProductId,
        isPublished: existing ? (existing.isPublished ?? true) : true,
        isBestSeller: existing ? existing.isBestSeller : false,
        isNewArrival: existing ? existing.isNewArrival : true,
        variants
      };

      if (existingIdx > -1) {
        memoryProducts[existingIdx] = updatedProduct;
      } else {
        memoryProducts.push(updatedProduct);
      }
    }

    return { syncedCount: syncedItems.length, products: memoryProducts };
  }

  for (const item of syncedItems) {
    const { data: existingProd } = await supabaseAdminClient
      .from('products')
      .select('id, name, category_name, collection_name, price, description, is_published, is_best_seller, is_new_arrival')
      .eq('printful_product_id', item.printfulProductId)
      .maybeSingle();

    let productId: string;

    if (existingProd) {
      productId = existingProd.id;
      await supabaseAdminClient
        .from('products')
        .update({
          name: item.name,
          category_name: item.category,
          price: item.suggestedRetailPrice > 0 ? item.suggestedRetailPrice : (existingProd.price > 0 ? existingProd.price : 29.00),
          is_published: true,
          updated_at: new Date().toISOString()
        })
        .eq('id', productId);
    } else {
      await supabaseAdminClient
        .from('categories')
        .upsert({
          name: item.category,
          slug: slugify(item.category, 'cat')
        }, { onConflict: 'name' });

      const { data: catRow } = await supabaseAdminClient
        .from('categories')
        .select('id')
        .eq('name', item.category)
        .maybeSingle();

      const { data: insertedProd, error: insertErr } = await supabaseAdminClient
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
      await supabaseAdminClient
        .from('product_costs')
        .upsert({
          product_id: productId,
          cost_price: item.costPrice,
          updated_at: new Date().toISOString()
        }, { onConflict: 'product_id' });
    }

    if (item.images.length > 0) {
      await supabaseAdminClient.from('product_images').delete().eq('product_id', productId);
      const imageRows = item.images.map((url, idx) => ({
        product_id: productId,
        image_url: url,
        position: idx
      }));
      await supabaseAdminClient.from('product_images').insert(imageRows);
    }

    for (const v of item.variants) {
      const { data: existingVar } = await supabaseAdminClient
        .from('product_variants')
        .select('id, price')
        .eq('printful_sync_variant_id', v.printfulSyncVariantId)
        .maybeSingle();

      let variantId: string;

      if (existingVar) {
        variantId = existingVar.id;
        await supabaseAdminClient
          .from('product_variants')
          .update({
            printful_variant_id: v.printfulVariantId,
            sku: v.sku,
            color: v.color,
            size: v.size,
            in_stock: v.inStock,
            availability_status: v.availabilityStatus,
            preview_image_url: v.previewImageUrl,
            updated_at: new Date().toISOString()
          })
          .eq('id', variantId);
      } else {
        const { data: insertedVar, error: varErr } = await supabaseAdminClient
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
        await supabaseAdminClient
          .from('variant_costs')
          .upsert({
            variant_id: variantId,
            cost_price: v.costPrice,
            updated_at: new Date().toISOString()
          }, { onConflict: 'variant_id' });
      }
    }
  }

  const updated = await getAllProductsFromDb(true, false);
  return { syncedCount: syncedItems.length, products: updated };
}

export async function updateAdminProductInDb(id: string, updates: Partial<Product>): Promise<Product | null> {
  if (!supabaseAdminClient) {
    const idx = memoryProducts.findIndex(p => p.id === id);
    if (idx === -1) return null;

    const current = memoryProducts[idx];
    const next: Product = {
      ...current,
      name: typeof updates.name === 'string' ? updates.name : current.name,
      category: typeof updates.category === 'string' ? updates.category : current.category,
      collection: typeof updates.collection === 'string' ? updates.collection : current.collection,
      price: typeof updates.price === 'number' && updates.price >= 0 ? updates.price : current.price,
      compareAtPrice: updates.compareAtPrice !== undefined ? updates.compareAtPrice : current.compareAtPrice,
      description: typeof updates.description === 'string' ? updates.description : current.description,
      materialInfo: typeof updates.materialInfo === 'string' ? updates.materialInfo : current.materialInfo,
      careInstructions: typeof updates.careInstructions === 'string' ? updates.careInstructions : current.careInstructions,
      images: Array.isArray(updates.images) ? updates.images.filter(Boolean) : current.images,
      isPublished: typeof updates.isPublished === 'boolean' ? updates.isPublished : current.isPublished,
      isBestSeller: typeof updates.isBestSeller === 'boolean' ? updates.isBestSeller : current.isBestSeller,
      isNewArrival: typeof updates.isNewArrival === 'boolean' ? updates.isNewArrival : current.isNewArrival,
      variants: Array.isArray(updates.variants) ? updates.variants : current.variants
    };
    memoryProducts[idx] = next;
    return next;
  }

  const dbUpdates: Record<string, any> = { updated_at: new Date().toISOString() };
  if (typeof updates.name === 'string') dbUpdates.name = updates.name;
  if (typeof updates.category === 'string') dbUpdates.category_name = updates.category;
  if (typeof updates.collection === 'string') dbUpdates.collection_name = updates.collection;
  if (typeof updates.price === 'number' && updates.price >= 0) dbUpdates.price = updates.price;
  if (updates.compareAtPrice !== undefined) dbUpdates.compare_at_price = updates.compareAtPrice;
  if (typeof updates.description === 'string') dbUpdates.description = updates.description;
  if (typeof updates.materialInfo === 'string') dbUpdates.material_info = updates.materialInfo;
  if (typeof updates.careInstructions === 'string') dbUpdates.care_instructions = updates.careInstructions;
  if (typeof updates.isPublished === 'boolean') dbUpdates.is_published = updates.isPublished;
  if (typeof updates.isBestSeller === 'boolean') dbUpdates.is_best_seller = updates.isBestSeller;
  if (typeof updates.isNewArrival === 'boolean') dbUpdates.is_new_arrival = updates.isNewArrival;

  const { error } = await supabaseAdminClient
    .from('products')
    .update(dbUpdates)
    .eq('id', id);

  if (error) {
    throw new Error(`Failed to update product: ${error.message}`);
  }

  if (Array.isArray(updates.images)) {
    const cleanUrls = Array.from(new Set(updates.images.map(u => String(u).trim()).filter(Boolean)));
    await supabaseAdminClient.from('product_images').delete().eq('product_id', id);
    if (cleanUrls.length > 0) {
      await supabaseAdminClient.from('product_images').insert(
        cleanUrls.map((url, idx) => ({
          product_id: id,
          image_url: url,
          position: idx
        }))
      );
    }
  }

  if (Array.isArray(updates.variants)) {
    for (const v of updates.variants) {
      await supabaseAdminClient
        .from('product_variants')
        .update({
          in_stock: Boolean(v.inStock),
          price: v.price !== undefined ? v.price : null,
          updated_at: new Date().toISOString()
        })
        .eq('id', v.id)
        .eq('product_id', id);
    }
  }

  return getProductByIdFromDb(id, true, false);
}

export async function deleteProductByPrintfulId(printfulProductId: number): Promise<void> {
  if (supabaseAdminClient) {
    await supabaseAdminClient.from('products').delete().eq('printful_product_id', printfulProductId);
    return;
  }
  for (let i = memoryProducts.length - 1; i >= 0; i--) {
    if (memoryProducts[i].printfulProductId === printfulProductId) {
      memoryProducts.splice(i, 1);
    }
  }
}

function mapOrderRow(data: any): OrderRecord {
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

export async function createOrderInDb(orderData: {
  orderId: string;
  idempotencyKey: string;
  customerEmail: string;
  shippingAddress: any;
  subtotalUSD: number;
  discountUSD: number;
  shippingUSD: number;
  taxUSD: number;
  totalUSD: number;
  currency: string;
  language?: 'en' | 'fr';
  paymentStatus: OrderRecord['paymentStatus'];
  fulfillmentStatus: OrderRecord['fulfillmentStatus'];
  items: any[];
}): Promise<OrderRecord> {
  if (!supabaseAdminClient) {
    const memOrder: OrderRecord = {
      orderId: orderData.orderId,
      customerEmail: orderData.customerEmail,
      shippingAddress: orderData.shippingAddress,
      subtotalUSD: orderData.subtotalUSD,
      discountUSD: orderData.discountUSD,
      shippingUSD: orderData.shippingUSD,
      taxUSD: orderData.taxUSD,
      totalUSD: orderData.totalUSD,
      currency: orderData.currency,
      language: orderData.language || 'en',
      paymentStatus: orderData.paymentStatus,
      fulfillmentStatus: orderData.fulfillmentStatus,
      items: orderData.items,
      createdAt: new Date().toISOString()
    };
    memoryOrders.unshift(memOrder);
    return memOrder;
  }

  // Link to existing profile if found by email
  const { data: profileRow } = await supabaseAdminClient
    .from('profiles')
    .select('id')
    .eq('email', orderData.customerEmail.toLowerCase())
    .maybeSingle();

  const { data: insertedOrder, error } = await supabaseAdminClient
    .from('orders')
    .insert({
      order_id: orderData.orderId,
      idempotency_key: orderData.idempotencyKey,
      profile_id: profileRow?.id || null,
      customer_email: orderData.customerEmail.toLowerCase(),
      shipping_address: orderData.shippingAddress,
      subtotal_usd: orderData.subtotalUSD,
      discount_usd: orderData.discountUSD,
      shipping_usd: orderData.shippingUSD,
      tax_usd: orderData.taxUSD,
      total_usd: orderData.totalUSD,
      currency: orderData.currency,
      language: orderData.language || 'en',
      payment_status: orderData.paymentStatus,
      fulfillment_status: orderData.fulfillmentStatus
    })
    .select('*')
    .single();

  if (error || !insertedOrder) {
    throw new Error(`Failed to create order: ${error?.message}`);
  }

  if (Array.isArray(orderData.items) && orderData.items.length > 0) {
    await supabaseAdminClient.from('order_items').insert(
      orderData.items.map((item: any) => ({
        order_id: insertedOrder.id,
        product_id: item.productId,
        printful_variant_id: item.printfulVariantId,
        printful_sync_variant_id: item.printfulSyncVariantId || null,
        product_name: item.name,
        color: item.color,
        size: item.size,
        quantity: item.quantity,
        price: item.price
      }))
    );
  }

  return (await getOrderByOrderId(orderData.orderId))!;
}

export async function getOrderByOrderId(orderId: string): Promise<OrderRecord | null> {
  if (!supabaseAdminClient) {
    return memoryOrders.find(o => o.orderId === orderId) || null;
  }

  const { data, error } = await supabaseAdminClient
    .from('orders')
    .select('*, order_items(*)')
    .eq('order_id', orderId)
    .maybeSingle();

  if (error || !data) return null;
  return mapOrderRow(data);
}

export async function getOrderByIdempotencyKey(idempotencyKey: string): Promise<OrderRecord | null> {
  if (!supabaseAdminClient) {
    return memoryOrders.find((o: any) => o.idempotencyKey === idempotencyKey) || null;
  }

  const { data, error } = await supabaseAdminClient
    .from('orders')
    .select('*, order_items(*)')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  if (error || !data) return null;
  return mapOrderRow(data);
}

export async function getOrderByPrintfulOrderId(printfulOrderId: string): Promise<OrderRecord | null> {
  if (!supabaseAdminClient) {
    return memoryOrders.find(o => o.printfulOrderId === printfulOrderId) || null;
  }

  const { data, error } = await supabaseAdminClient
    .from('orders')
    .select('*, order_items(*)')
    .eq('printful_order_id', printfulOrderId)
    .maybeSingle();

  if (error || !data) return null;
  return mapOrderRow(data);
}

export async function listOrdersForAdmin(): Promise<OrderRecord[]> {
  if (!supabaseAdminClient) {
    return memoryOrders;
  }

  const { data, error } = await supabaseAdminClient
    .from('orders')
    .select('*, order_items(*)')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    throw new Error(`Failed to fetch orders: ${error.message}`);
  }

  return (data || []).map(mapOrderRow);
}

export async function listOrdersByCustomerEmail(email: string): Promise<OrderRecord[]> {
  const cleanEmail = email.trim().toLowerCase();
  if (!supabaseAdminClient) {
    return memoryOrders.filter(o => o.customerEmail.toLowerCase() === cleanEmail);
  }

  const { data, error } = await supabaseAdminClient
    .from('orders')
    .select('*, order_items(*)')
    .eq('customer_email', cleanEmail)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to fetch customer orders: ${error.message}`);
  }

  return (data || []).map(mapOrderRow);
}

export async function updateOrderStatusInDb(
  orderId: string,
  updates: {
    paymentStatus?: OrderRecord['paymentStatus'];
    fulfillmentStatus?: OrderRecord['fulfillmentStatus'];
    printfulOrderId?: string | null;
    trackingNumber?: string | null;
    trackingUrl?: string | null;
  }
): Promise<OrderRecord | null> {
  if (!supabaseAdminClient) {
    const idx = memoryOrders.findIndex(o => o.orderId === orderId);
    if (idx === -1) return null;
    const current = memoryOrders[idx];
    const next: OrderRecord = {
      ...current,
      paymentStatus: updates.paymentStatus ?? current.paymentStatus,
      fulfillmentStatus: updates.fulfillmentStatus ?? current.fulfillmentStatus,
      printfulOrderId: updates.printfulOrderId !== undefined ? updates.printfulOrderId : current.printfulOrderId,
      trackingNumber: updates.trackingNumber !== undefined ? updates.trackingNumber : current.trackingNumber,
      trackingUrl: updates.trackingUrl !== undefined ? updates.trackingUrl : current.trackingUrl
    };
    memoryOrders[idx] = next;
    return next;
  }

  const dbUpdates: Record<string, any> = { updated_at: new Date().toISOString() };
  if (updates.paymentStatus !== undefined) dbUpdates.payment_status = updates.paymentStatus;
  if (updates.fulfillmentStatus !== undefined) dbUpdates.fulfillment_status = updates.fulfillmentStatus;
  if (updates.printfulOrderId !== undefined) dbUpdates.printful_order_id = updates.printfulOrderId;
  if (updates.trackingNumber !== undefined) dbUpdates.tracking_number = updates.trackingNumber;
  if (updates.trackingUrl !== undefined) dbUpdates.tracking_url = updates.trackingUrl;

  const { error } = await supabaseAdminClient
    .from('orders')
    .update(dbUpdates)
    .eq('order_id', orderId);

  if (error) {
    throw new Error(`Failed to update order status: ${error.message}`);
  }

  return getOrderByOrderId(orderId);
}

const memoryProcessedWebhooks = new Set<string>();

function mapCheckoutSessionRow(row: any): CheckoutSessionRecord {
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

export async function createCheckoutSessionInDb(session: Omit<CheckoutSessionRecord, 'createdAt'>): Promise<CheckoutSessionRecord> {
  const fullSession: CheckoutSessionRecord = {
    ...session,
    createdAt: new Date().toISOString()
  };

  memoryCheckoutSessions.unshift(fullSession);

  if (!supabaseAdminClient) {
    return fullSession;
  }

  try {
    const { data, error } = await supabaseAdminClient
      .from('checkout_sessions')
      .insert({
        session_id: fullSession.sessionId,
        idempotency_key: fullSession.idempotencyKey,
        payment_reference: fullSession.paymentReference,
        customer_email: fullSession.customerEmail.toLowerCase(),
        shipping_address: fullSession.shippingAddress,
        items: fullSession.items,
        subtotal_usd: fullSession.subtotalUSD,
        discount_usd: fullSession.discountUSD,
        shipping_usd: fullSession.shippingUSD,
        tax_usd: fullSession.taxUSD,
        total_usd: fullSession.totalUSD,
        display_currency: fullSession.displayCurrency,
        payable_display_amount: fullSession.payableDisplayAmount,
        payable_xof: fullSession.payableXOF,
        charge_currency: fullSession.chargeCurrency,
        charge_amount: fullSession.chargeAmount,
        language: fullSession.language,
        payment_provider: fullSession.paymentProvider,
        saspay_session_id: fullSession.saspaySessionId || null,
        saspay_payment_id: fullSession.saspayPaymentId || null,
        status: fullSession.status,
        created_order_id: fullSession.createdOrderId || null
      })
      .select('*')
      .single();

    if (!error && data) {
      return mapCheckoutSessionRow(data);
    }
  } catch {
    // Graceful fallback to in-memory session if checkout_sessions table is not migrated yet
  }

  return fullSession;
}

export async function getCheckoutSessionById(sessionId: string): Promise<CheckoutSessionRecord | null> {
  if (supabaseAdminClient) {
    try {
      const { data, error } = await supabaseAdminClient
        .from('checkout_sessions')
        .select('*')
        .eq('session_id', sessionId)
        .maybeSingle();
      if (!error && data) {
        return mapCheckoutSessionRow(data);
      }
    } catch {
      // Fallback to in-memory
    }
  }
  return memoryCheckoutSessions.find(s => s.sessionId === sessionId) || null;
}

export async function getCheckoutSessionByOrderId(orderId: string): Promise<CheckoutSessionRecord | null> {
  if (supabaseAdminClient) {
    try {
      const { data, error } = await supabaseAdminClient
        .from('checkout_sessions')
        .select('*')
        .eq('created_order_id', orderId)
        .maybeSingle();
      if (!error && data) {
        return mapCheckoutSessionRow(data);
      }
    } catch {
      // Fallback to in-memory
    }
  }
  return memoryCheckoutSessions.find(s => s.createdOrderId === orderId) || null;
}

export async function getCheckoutSessionByReference(paymentReference: string): Promise<CheckoutSessionRecord | null> {
  if (supabaseAdminClient) {
    try {
      const { data, error } = await supabaseAdminClient
        .from('checkout_sessions')
        .select('*')
        .eq('payment_reference', paymentReference)
        .maybeSingle();
      if (!error && data) {
        return mapCheckoutSessionRow(data);
      }
    } catch {
      // Fallback to in-memory
    }
  }
  return memoryCheckoutSessions.find(s => s.paymentReference === paymentReference) || null;
}

export async function getCheckoutSessionBySasPaySessionId(saspaySessionId: string): Promise<CheckoutSessionRecord | null> {
  if (supabaseAdminClient) {
    try {
      const { data, error } = await supabaseAdminClient
        .from('checkout_sessions')
        .select('*')
        .eq('saspay_session_id', saspaySessionId)
        .maybeSingle();
      if (!error && data) {
        return mapCheckoutSessionRow(data);
      }
    } catch {
      // Fallback to in-memory
    }
  }
  return memoryCheckoutSessions.find(s => s.saspaySessionId === saspaySessionId) || null;
}

export async function getCheckoutSessionBySasPayPaymentId(saspayPaymentId: string): Promise<CheckoutSessionRecord | null> {
  if (supabaseAdminClient) {
    try {
      const { data, error } = await supabaseAdminClient
        .from('checkout_sessions')
        .select('*')
        .eq('saspay_payment_id', saspayPaymentId)
        .maybeSingle();
      if (!error && data) {
        return mapCheckoutSessionRow(data);
      }
    } catch {
      // Fallback to in-memory
    }
  }
  return memoryCheckoutSessions.find(s => s.saspayPaymentId === saspayPaymentId) || null;
}

export async function updateCheckoutSessionInDb(
  sessionId: string,
  updates: {
    saspaySessionId?: string | null;
    saspayPaymentId?: string | null;
    status?: CheckoutSessionRecord['status'];
    createdOrderId?: string | null;
  }
): Promise<CheckoutSessionRecord | null> {
  const idx = memoryCheckoutSessions.findIndex(s => s.sessionId === sessionId);
  if (idx !== -1) {
    memoryCheckoutSessions[idx] = {
      ...memoryCheckoutSessions[idx],
      saspaySessionId: updates.saspaySessionId !== undefined ? updates.saspaySessionId : memoryCheckoutSessions[idx].saspaySessionId,
      saspayPaymentId: updates.saspayPaymentId !== undefined ? updates.saspayPaymentId : memoryCheckoutSessions[idx].saspayPaymentId,
      status: updates.status ?? memoryCheckoutSessions[idx].status,
      createdOrderId: updates.createdOrderId !== undefined ? updates.createdOrderId : memoryCheckoutSessions[idx].createdOrderId
    };
  }

  if (supabaseAdminClient) {
    try {
      const dbUpdates: Record<string, any> = { updated_at: new Date().toISOString() };
      if (updates.saspaySessionId !== undefined) dbUpdates.saspay_session_id = updates.saspaySessionId;
      if (updates.saspayPaymentId !== undefined) dbUpdates.saspay_payment_id = updates.saspayPaymentId;
      if (updates.status !== undefined) dbUpdates.status = updates.status;
      if (updates.createdOrderId !== undefined) dbUpdates.created_order_id = updates.createdOrderId;

      const { data, error } = await supabaseAdminClient
        .from('checkout_sessions')
        .update(dbUpdates)
        .eq('session_id', sessionId)
        .select('*')
        .maybeSingle();
      if (!error && data) {
        return mapCheckoutSessionRow(data);
      }
    } catch {
      // Fallback to in-memory
    }
  }

  return idx !== -1 ? memoryCheckoutSessions[idx] : null;
}

export async function recordPaymentAttempt(params: {
  orderDbId?: string;
  orderId: string;
  provider: 'saspay';
  paymentReference: string;
  saspaySessionId?: string | null;
  saspayPaymentId?: string | null;
  amountUSD: number;
  currency: string;
  status: string;
  rawPayload?: any;
}): Promise<void> {
  if (!supabaseAdminClient) {
    const existingIdx = memoryPayments.findIndex(p => p.paymentReference === params.paymentReference);
    const entry = { ...params, updatedAt: new Date().toISOString() };
    if (existingIdx !== -1) {
      memoryPayments[existingIdx] = { ...memoryPayments[existingIdx], ...entry };
    } else {
      memoryPayments.push({ ...entry, createdAt: new Date().toISOString() });
    }
    return;
  }

  let orderUuid = params.orderDbId;
  if (!orderUuid) {
    const { data: ord } = await supabaseAdminClient
      .from('orders')
      .select('id')
      .eq('order_id', params.orderId)
      .maybeSingle();
    orderUuid = ord?.id;
  }
  if (!orderUuid) return;

  await supabaseAdminClient
    .from('payments')
    .upsert({
      order_id: orderUuid,
      provider: params.provider,
      payment_reference: params.paymentReference,
      saspay_session_id: params.saspaySessionId || null,
      saspay_payment_id: params.saspayPaymentId || null,
      amount_usd: params.amountUSD,
      currency: params.currency,
      status: params.status,
      raw_payload: params.rawPayload || null,
      updated_at: new Date().toISOString()
    }, { onConflict: 'payment_reference' });
}

export async function claimWebhookEventOnce(
  eventKey: string,
  eventType: string,
  paymentId?: string | null,
  provider: 'saspay' | 'printful' = 'saspay'
): Promise<boolean> {
  if (memoryProcessedWebhooks.has(eventKey)) {
    return false;
  }

  if (supabaseAdminClient) {
    try {
      const { error } = await supabaseAdminClient
        .from('processed_webhooks')
        .insert({
          event_key: eventKey,
          provider,
          event_type: eventType,
          payment_id: paymentId || null
        });
      if (error) {
        if (error.code === '23505') {
          memoryProcessedWebhooks.add(eventKey);
          return false;
        }
      } else {
        memoryProcessedWebhooks.add(eventKey);
        return true;
      }
    } catch {
      // Fallback to in-memory deduplication if processed_webhooks table is not migrated yet
    }
  }

  memoryProcessedWebhooks.add(eventKey);
  return true;
}

export async function addNewsletterSubscriber(email: string): Promise<void> {
  if (!supabaseAdminClient) {
    if (!memorySubscribers.includes(email)) {
      memorySubscribers.push(email);
    }
    return;
  }

  await supabaseAdminClient
    .from('newsletter_subscribers')
    .upsert({ email }, { onConflict: 'email' });
}

export async function saveContactMessage(params: { name: string; email: string; message: string }): Promise<void> {
  if (!supabaseAdminClient) {
    memoryContacts.push({ ...params, createdAt: new Date().toISOString() });
    return;
  }

  const { error } = await supabaseAdminClient
    .from('contact_messages')
    .insert({
      name: params.name,
      email: params.email,
      message: params.message
    });

  if (error) {
    throw new Error(`Failed to store contact message: ${error.message}`);
  }
}

export async function markCustomerDeletionRequested(userId: string): Promise<void> {
  if (!supabaseAdminClient) return;
  await supabaseAdminClient
    .from('profiles')
    .update({
      deletion_requested_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
    .eq('user_id', userId);
}

export async function resolveDiscountPercent(rawCode?: string | null): Promise<number> {
  const cleanCode = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
  if (!cleanCode) return 0;

  if (supabaseAdminClient) {
    try {
      const { data } = await supabaseAdminClient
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
      // Fallback to built-in promotional codes if table is unavailable
    }
  }

  if (cleanCode === 'KILNIE10') return 0.1;
  if (cleanCode === 'WELCOME20') return 0.2;
  return 0;
}

export async function claimOrderForPrintful(orderId: string): Promise<boolean> {
  if (!supabaseAdminClient) {
    const idx = memoryOrders.findIndex(
      o =>
        o.orderId === orderId &&
        o.paymentStatus === 'paid' &&
        !o.printfulOrderId &&
        (o.fulfillmentStatus === 'unfulfilled' || o.fulfillmentStatus === 'pending_config')
    );
    if (idx === -1) return false;
    memoryOrders[idx] = { ...memoryOrders[idx], fulfillmentStatus: 'processing' };
    return true;
  }

  const { data } = await supabaseAdminClient
    .from('orders')
    .update({ fulfillment_status: 'processing', updated_at: new Date().toISOString() })
    .eq('order_id', orderId)
    .eq('payment_status', 'paid')
    .is('printful_order_id', null)
    .in('fulfillment_status', ['unfulfilled', 'pending_config'])
    .select('order_id')
    .maybeSingle();

  return Boolean(data);
}

export async function listCustomersForAdmin(): Promise<any[]> {
  if (!supabaseAdminClient) return [];

  const [profilesRes, ordersRes] = await Promise.all([
    supabaseAdminClient
      .from('profiles')
      .select('id, first_name, last_name, email, country, currency, language, newsletter_subscribed, deletion_requested_at, created_at')
      .order('created_at', { ascending: false })
      .limit(200),
    supabaseAdminClient
      .from('orders')
      .select('customer_email, total_usd, payment_status')
  ]);

  if (profilesRes.error) {
    throw new Error(`Failed to fetch customers: ${profilesRes.error.message}`);
  }

  const orderStats = new Map<string, { count: number; totalSpentUSD: number }>();
  for (const o of ordersRes.data || []) {
    const em = String(o.customer_email || '').toLowerCase();
    if (!em) continue;
    const curr = orderStats.get(em) || { count: 0, totalSpentUSD: 0 };
    curr.count += 1;
    if (o.payment_status === 'paid') {
      curr.totalSpentUSD += Number(o.total_usd || 0);
    }
    orderStats.set(em, curr);
  }

  return (profilesRes.data || []).map((p: any) => {
    const em = String(p.email || '').toLowerCase();
    const stats = orderStats.get(em) || { count: 0, totalSpentUSD: 0 };
    return {
      id: p.id,
      firstName: p.first_name || '',
      lastName: p.last_name || '',
      email: p.email,
      country: p.country || '',
      currency: p.currency || 'USD',
      language: p.language || 'en',
      newsletterSubscribed: Boolean(p.newsletter_subscribed),
      deletionRequestedAt: p.deletion_requested_at || null,
      createdAt: p.created_at,
      orderCount: stats.count,
      totalSpentUSD: Number(stats.totalSpentUSD.toFixed(2))
    };
  });
}
