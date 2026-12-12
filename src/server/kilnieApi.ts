import { SupabaseClient } from '@supabase/supabase-js';
import type { Product, OrderRecord } from '../types.js';
import { getExchangeRates, SupportedCurrency } from './fxRates.js';
import {
  SasPayEnv,
  redactSecretTokens,
  isSasPayConfigured,
  getSasPayConfig,
  getSasPayCapabilities,
  testSasPayConnection,
  createSasPayCheckoutSession,
  getSasPayCheckoutSessionStatus,
  verifySasPayPayment,
  verifySasPayWebhookSignature,
  formatSasPayAmount
} from './saspay.js';
import {
  PrintfulEnv,
  isPrintfulConfigured,
  testPrintfulConnection,
  fetchPrintfulSyncProducts,
  fetchPrintfulSingleSyncProduct,
  calculatePrintfulShippingRates,
  createPrintfulOrder,
  fetchPrintfulOrderStatus,
  verifyPrintfulWebhookSignature,
  registerPrintfulWebhook
} from './printful.js';
import { EmailEnv, isEmailConfigured, sendTransactionalEmail } from './emails.js';
import {
  ServerlessAuthEnv,
  getEnvAdminPasscodeWeb,
  verifyEnvPasscodeWeb,
  hashPasswordWeb,
  verifyPasswordWeb,
  signAdminTokenWeb,
  verifyAdminTokenWeb
} from './serverlessAuth.js';
import {
  ServerlessSupabaseEnv,
  getServerlessSupabaseClient,
  testServerlessSupabaseConnection,
  getServerlessStoreSettings,
  resolveServerlessDiscountPercent,
  getAllServerlessProducts,
  getServerlessProductById,
  upsertServerlessSyncedProducts,
  mapOrderRow,
  mapCheckoutSessionRow
} from './serverlessSupabase.js';

let lastPrintfulSyncLog = {
  timestamp: '',
  totalFound: 0,
  importedCount: 0,
  failedCount: 0,
  errors: [] as string[],
  status: 'idle' as 'idle' | 'success' | 'partial' | 'failed'
};

type PrintfulSyncLogRecord = typeof lastPrintfulSyncLog;

async function saveLastPrintfulSyncLog(
  supabase: SupabaseClient | null,
  entry: PrintfulSyncLogRecord
): Promise<void> {
  lastPrintfulSyncLog = entry;
  if (!supabase) return;
  try {
    await supabase.from('admin_config').upsert(
      {
        id: 'printful_last_sync',
        password_hash: JSON.stringify(entry),
        updated_at: new Date().toISOString()
      },
      { onConflict: 'id' }
    );
  } catch {
    // Non-fatal: in-memory log remains available for warm instances
  }
}

async function loadLastPrintfulSyncLog(
  supabase: SupabaseClient | null
): Promise<PrintfulSyncLogRecord> {
  if (!supabase) return lastPrintfulSyncLog;
  try {
    const { data } = await supabase
      .from('admin_config')
      .select('password_hash')
      .eq('id', 'printful_last_sync')
      .maybeSingle();
    if (data?.password_hash) {
      const parsed = JSON.parse(String(data.password_hash));
      if (parsed && typeof parsed === 'object' && typeof parsed.status === 'string') {
        lastPrintfulSyncLog = {
          timestamp: String(parsed.timestamp || ''),
          totalFound: Number(parsed.totalFound || 0),
          importedCount: Number(parsed.importedCount || 0),
          failedCount: Number(parsed.failedCount || 0),
          errors: Array.isArray(parsed.errors) ? parsed.errors.map(String) : [],
          status: parsed.status as PrintfulSyncLogRecord['status']
        };
      }
    }
  } catch {
    // Fallback to in-memory snapshot
  }
  return lastPrintfulSyncLog;
}

export interface KilnieEnv
  extends SasPayEnv,
    PrintfulEnv,
    EmailEnv,
    ServerlessAuthEnv,
    ServerlessSupabaseEnv {
  APP_URL?: string;
}

function readRuntimeEnvValue(key: keyof KilnieEnv): string | undefined {
  const netlifyGlobal = (globalThis as any)?.Netlify;
  const fromNetlify =
    netlifyGlobal && netlifyGlobal.env && typeof netlifyGlobal.env.get === 'function'
      ? netlifyGlobal.env.get(key)
      : undefined;
  if (typeof fromNetlify === 'string' && fromNetlify.length > 0) {
    return fromNetlify;
  }
  if (typeof process !== 'undefined' && process.env && typeof process.env[key] === 'string') {
    return process.env[key];
  }
  return undefined;
}

function resolvePublicBaseUrl(requestUrl: URL, env: KilnieEnv): string {
  const runningOnVercel = typeof process !== 'undefined' && Boolean(process.env?.VERCEL);
  const explicitAppUrl = String(env.APP_URL || '').trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
  if (explicitAppUrl && !(runningOnVercel && explicitAppUrl.includes('netlify.app'))) {
    return explicitAppUrl;
  }

  if (requestUrl.protocol === 'https:' && !requestUrl.hostname.includes('localhost')) {
    return requestUrl.origin.replace(/\/+$/, '');
  }

  const vercelProdUrl =
    typeof process !== 'undefined' ? String(process.env?.VERCEL_PROJECT_PRODUCTION_URL || '').trim() : '';
  if (vercelProdUrl) {
    return `https://${vercelProdUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`;
  }

  const vercelUrl = typeof process !== 'undefined' ? String(process.env?.VERCEL_URL || '').trim() : '';
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`;
  }

  if (runningOnVercel) {
    return 'https://kilnie-store.vercel.app';
  }

  return requestUrl.origin.replace(/\/+$/, '');
}

export function resolveRuntimeKilnieEnv(overrides?: Partial<KilnieEnv>): KilnieEnv {
  return {
    APP_URL: overrides?.APP_URL ?? readRuntimeEnvValue('APP_URL'),
    SASPAY_API_KEY: overrides?.SASPAY_API_KEY ?? readRuntimeEnvValue('SASPAY_API_KEY'),
    SASPAY_API_BASE_URL: overrides?.SASPAY_API_BASE_URL ?? readRuntimeEnvValue('SASPAY_API_BASE_URL'),
    SASPAY_WEBHOOK_SECRET: overrides?.SASPAY_WEBHOOK_SECRET ?? readRuntimeEnvValue('SASPAY_WEBHOOK_SECRET'),
    SASPAY_ENVIRONMENT: overrides?.SASPAY_ENVIRONMENT ?? readRuntimeEnvValue('SASPAY_ENVIRONMENT'),
    PRINTFUL_API_KEY: overrides?.PRINTFUL_API_KEY ?? readRuntimeEnvValue('PRINTFUL_API_KEY'),
    PRINTFUL_STORE_ID: overrides?.PRINTFUL_STORE_ID ?? readRuntimeEnvValue('PRINTFUL_STORE_ID'),
    PRINTFUL_WEBHOOK_SECRET: overrides?.PRINTFUL_WEBHOOK_SECRET ?? readRuntimeEnvValue('PRINTFUL_WEBHOOK_SECRET'),
    RESEND_API_KEY: overrides?.RESEND_API_KEY ?? readRuntimeEnvValue('RESEND_API_KEY'),
    EMAIL_FROM: overrides?.EMAIL_FROM ?? readRuntimeEnvValue('EMAIL_FROM'),
    ADMIN_PASSCODE: overrides?.ADMIN_PASSCODE ?? readRuntimeEnvValue('ADMIN_PASSCODE'),
    ADMIN_SESSION_SECRET: overrides?.ADMIN_SESSION_SECRET ?? readRuntimeEnvValue('ADMIN_SESSION_SECRET'),
    SUPABASE_URL: overrides?.SUPABASE_URL ?? readRuntimeEnvValue('SUPABASE_URL'),
    SUPABASE_SERVICE_ROLE_KEY:
      overrides?.SUPABASE_SERVICE_ROLE_KEY ?? readRuntimeEnvValue('SUPABASE_SERVICE_ROLE_KEY')
  };
}

const COUNTRY_NAME_TO_ISO: Record<string, string> = {
  'united states': 'US',
  usa: 'US',
  us: 'US',
  france: 'FR',
  fr: 'FR',
  'united kingdom': 'GB',
  uk: 'GB',
  gb: 'GB',
  canada: 'CA',
  ca: 'CA',
  senegal: 'SN',
  sn: 'SN',
  'ivory coast': 'CI',
  "cote d'ivoire": 'CI',
  ci: 'CI',
  germany: 'DE',
  de: 'DE',
  belgium: 'BE',
  be: 'BE',
  switzerland: 'CH',
  ch: 'CH',
  benin: 'BJ',
  bj: 'BJ',
  togo: 'TG',
  tg: 'TG'
};

function resolveCountryCode(country: string): string {
  const clean = String(country || '').trim().toLowerCase();
  if (clean.length === 2) return clean.toUpperCase();
  return COUNTRY_NAME_TO_ISO[clean] || 'US';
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

export function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(extraHeaders || {})
    }
  });
}

function randomHexUpper(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

function extractBearerToken(request: Request): string {
  const authHeader = request.headers.get('authorization') || '';
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
}

function normalizeApiPathname(rawPathname: string): string {
  if (rawPathname === '/.netlify/functions/api' || rawPathname === '/.netlify/functions/api/') {
    return '/api';
  }
  if (rawPathname.startsWith('/.netlify/functions/api/')) {
    return '/api/' + rawPathname.slice('/.netlify/functions/api/'.length);
  }
  if (rawPathname === '/.netlify/functions/saspay-webhook' || rawPathname === '/.netlify/functions/saspay-webhook/') {
    return '/api/webhooks/saspay';
  }
  if (rawPathname === '/.netlify/functions/printful-webhook' || rawPathname === '/.netlify/functions/printful-webhook/') {
    return '/api/webhooks/printful';
  }
  return rawPathname;
}

async function requireAdminAuth(request: Request, env: KilnieEnv): Promise<Response | null> {
  const token = extractBearerToken(request);
  if (!token) {
    return jsonResponse({ error: 'Store owner authentication required.' }, 401);
  }
  const ok = await verifyAdminTokenWeb(token, env);
  if (!ok) {
    return jsonResponse({ error: 'Invalid or expired management session.' }, 401);
  }
  return null;
}

async function getStoredAdminHash(supabase: SupabaseClient | null): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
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

async function fetchOrderRecord(supabase: SupabaseClient, orderId: string): Promise<OrderRecord | null> {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .eq('order_id', orderId)
    .maybeSingle();
  if (error || !data) return null;
  return mapOrderRow(data);
}

async function fulfillPaidOrderWithPrintful(
  supabase: SupabaseClient,
  env: KilnieEnv,
  orderId: string
): Promise<{ triggered: boolean; printfulOrderId?: string; error?: string }> {
  const order = await fetchOrderRecord(supabase, orderId);
  if (!order) return { triggered: false, error: 'Order not found' };
  if (order.paymentStatus !== 'paid') return { triggered: false, error: 'Payment not verified yet' };
  if (order.printfulOrderId) return { triggered: true, printfulOrderId: order.printfulOrderId };

  if (!isPrintfulConfigured(env)) {
    await supabase
      .from('orders')
      .update({ fulfillment_status: 'pending_config', updated_at: new Date().toISOString() })
      .eq('order_id', orderId);
    return { triggered: false, error: 'PRINTFUL_API_KEY not configured' };
  }

  // Atomic claim so concurrent webhook + return-URL verification calls never double-submit to Printful
  const { data: claimed } = await supabase
    .from('orders')
    .update({ fulfillment_status: 'processing', updated_at: new Date().toISOString() })
    .eq('order_id', orderId)
    .eq('payment_status', 'paid')
    .is('printful_order_id', null)
    .in('fulfillment_status', ['unfulfilled', 'pending_config'])
    .select('order_id')
    .maybeSingle();

  if (!claimed) {
    const latest = await fetchOrderRecord(supabase, orderId);
    return {
      triggered: Boolean(latest?.printfulOrderId),
      printfulOrderId: latest?.printfulOrderId || undefined
    };
  }

  const addr = (order.shippingAddress || {}) as any;
  const pfResult = await createPrintfulOrder(
    {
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
    },
    env
  );

  if (pfResult.ok && pfResult.printfulOrderId) {
    await supabase
      .from('orders')
      .update({
        fulfillment_status: 'processing',
        printful_order_id: pfResult.printfulOrderId,
        updated_at: new Date().toISOString()
      })
      .eq('order_id', orderId);
    return { triggered: true, printfulOrderId: pfResult.printfulOrderId };
  }

  await supabase
    .from('orders')
    .update({ fulfillment_status: 'pending_config', updated_at: new Date().toISOString() })
    .eq('order_id', orderId);
  return { triggered: false, error: redactSecretTokens(pfResult.error || 'Printful order creation failed') };
}

async function recordPaymentAttempt(
  supabase: SupabaseClient,
  params: {
    orderDbId?: string;
    orderId: string;
    provider: 'saspay';
    paymentReference: string;
    saspaySessionId?: string | null;
    saspayPaymentId?: string | null;
    amountUSD: number;
    currency: string;
    status: string;
    rawPayload?: unknown;
  }
): Promise<void> {
  let orderUuid = params.orderDbId;
  if (!orderUuid) {
    const { data: ord } = await supabase
      .from('orders')
      .select('id')
      .eq('order_id', params.orderId)
      .maybeSingle();
    orderUuid = ord?.id;
  }
  if (!orderUuid) return;

  await supabase.from('payments').upsert(
    {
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
    },
    { onConflict: 'payment_reference' }
  );
}

async function verifyAndFinalizeSasPayOrder(
  supabase: SupabaseClient,
  env: KilnieEnv,
  lookup: {
    orderId?: string | null;
    sessionId?: string | null;
    reference?: string | null;
    paymentId?: string | null;
    saspaySessionId?: string | null;
  }
): Promise<{
  verified: boolean;
  status: 'paid' | 'pending' | 'failed' | 'cancelled';
  order?: OrderRecord | null;
  session?: ReturnType<typeof mapCheckoutSessionRow> | null;
  error?: string;
}> {
  let sessionRow: any = null;

  if (lookup.sessionId) {
    const { data } = await supabase
      .from('checkout_sessions')
      .select('*')
      .eq('session_id', lookup.sessionId)
      .maybeSingle();
    sessionRow = data;
  }
  if (!sessionRow && lookup.reference) {
    const { data } = await supabase
      .from('checkout_sessions')
      .select('*')
      .eq('payment_reference', lookup.reference)
      .maybeSingle();
    sessionRow = data;
  }
  if (!sessionRow && lookup.orderId) {
    const { data } = await supabase
      .from('checkout_sessions')
      .select('*')
      .eq('created_order_id', lookup.orderId)
      .maybeSingle();
    sessionRow = data;
  }
  if (!sessionRow && lookup.saspaySessionId) {
    const { data } = await supabase
      .from('checkout_sessions')
      .select('*')
      .eq('saspay_session_id', lookup.saspaySessionId)
      .maybeSingle();
    sessionRow = data;
  }
  if (!sessionRow && lookup.paymentId) {
    const { data } = await supabase
      .from('checkout_sessions')
      .select('*')
      .eq('saspay_payment_id', lookup.paymentId)
      .maybeSingle();
    sessionRow = data;
  }

  let session = sessionRow ? mapCheckoutSessionRow(sessionRow) : null;
  const orderIdToLookup = session?.createdOrderId || lookup.orderId || null;
  let order = orderIdToLookup ? await fetchOrderRecord(supabase, orderIdToLookup) : null;

  if (!session && !order) {
    return { verified: false, status: 'failed', error: 'Checkout session or order not found.' };
  }

  // Idempotency: already verified & paid
  if (order && order.paymentStatus === 'paid') {
    if (!order.printfulOrderId && order.fulfillmentStatus === 'unfulfilled') {
      await fulfillPaidOrderWithPrintful(supabase, env, order.orderId);
      order = (await fetchOrderRecord(supabase, order.orderId)) || order;
    }
    return { verified: true, status: 'paid', order, session };
  }

  // Prefer stored or session-resolved SasPay payment ID over caller-supplied paymentId
  const saspaySessionId = (lookup.saspaySessionId || session?.saspaySessionId || '').trim() || null;
  let resolvedPaymentId = (session?.saspayPaymentId || '').trim() || null;

  if (!resolvedPaymentId && saspaySessionId) {
    const st = await getSasPayCheckoutSessionStatus(saspaySessionId, env);
    if (st.transactionId) {
      resolvedPaymentId = st.transactionId;
    } else if (st.sessionStatus === 'CANCELLED' || st.sessionStatus === 'EXPIRED') {
      const nextState: 'cancelled' | 'failed' = st.sessionStatus === 'CANCELLED' ? 'cancelled' : 'failed';
      if (session) {
        const { data: updatedSess } = await supabase
          .from('checkout_sessions')
          .update({ status: nextState, updated_at: new Date().toISOString() })
          .eq('session_id', session.sessionId)
          .select('*')
          .maybeSingle();
        if (updatedSess) session = mapCheckoutSessionRow(updatedSess);
      }
      if (order) {
        await supabase
          .from('orders')
          .update({ payment_status: nextState, updated_at: new Date().toISOString() })
          .eq('order_id', order.orderId);
        await recordPaymentAttempt(supabase, {
          orderDbId: order.id,
          orderId: order.orderId,
          provider: 'saspay',
          paymentReference: session?.paymentReference || order.orderId,
          saspaySessionId,
          amountUSD: order.totalUSD,
          currency: session?.chargeCurrency || 'USD',
          status: nextState,
          rawPayload: st.raw
        });
        order = (await fetchOrderRecord(supabase, order.orderId)) || order;
      }
      return {
        verified: false,
        status: nextState,
        order,
        session,
        error: `SasPay checkout session ${st.sessionStatus.toLowerCase()}.`
      };
    }
  }

  if (!resolvedPaymentId && lookup.paymentId) {
    resolvedPaymentId = lookup.paymentId.trim() || null;
  }

  if (!resolvedPaymentId) {
    const fallbackStatus: 'cancelled' | 'failed' | 'pending' =
      session?.status === 'cancelled' || order?.paymentStatus === 'cancelled'
        ? 'cancelled'
        : session?.status === 'failed' || order?.paymentStatus === 'failed'
        ? 'failed'
        : 'pending';
    return { verified: false, status: fallbackStatus, order, session };
  }

  // Block cross-order payment substitution before touching database state
  const { data: conflictSess } = await supabase
    .from('checkout_sessions')
    .select('session_id')
    .eq('saspay_payment_id', resolvedPaymentId)
    .maybeSingle();
  if (conflictSess && session && conflictSess.session_id !== session.sessionId) {
    return {
      verified: false,
      status: 'failed',
      order,
      session,
      error: 'Payment reference is already bound to another checkout session.'
    };
  }

  const verification = await verifySasPayPayment(resolvedPaymentId, env);

  const metaOrderId = verification.metadata?.order_id ? String(verification.metadata.order_id).trim() : null;
  const metaSessionId = verification.metadata?.session_id ? String(verification.metadata.session_id).trim() : null;
  const metaRef = verification.metadata?.payment_reference
    ? String(verification.metadata.payment_reference).trim()
    : null;
  const extRef = verification.externalReference ? String(verification.externalReference).trim() : null;

  const metadataMismatch =
    (metaOrderId && order && metaOrderId !== order.orderId) ||
    (metaSessionId && session && metaSessionId !== session.sessionId) ||
    (metaRef && session && metaRef !== session.paymentReference) ||
    (extRef && session && extRef !== session.paymentReference && (!order || extRef !== order.orderId));

  if (metadataMismatch) {
    return {
      verified: false,
      status: 'failed',
      order,
      session,
      error: 'Verified SasPay payment metadata does not match this order.'
    };
  }

  if (order) {
    const { data: conflictPayment } = await supabase
      .from('payments')
      .select('order_id')
      .eq('saspay_payment_id', verification.paymentId)
      .maybeSingle();
    if (conflictPayment && conflictPayment.order_id !== order.id) {
      return {
        verified: false,
        status: 'failed',
        order,
        session,
        error: 'Payment transaction is already linked to another order.'
      };
    }
  }

  if (!verification.verified || verification.status !== 'paid') {
    if (verification.status === 'failed' || verification.status === 'cancelled') {
      if (session) {
        const { data: updatedSess } = await supabase
          .from('checkout_sessions')
          .update({
            status: verification.status,
            saspay_payment_id: verification.paymentId,
            updated_at: new Date().toISOString()
          })
          .eq('session_id', session.sessionId)
          .select('*')
          .maybeSingle();
        if (updatedSess) session = mapCheckoutSessionRow(updatedSess);
      }
      if (order) {
        await supabase
          .from('orders')
          .update({ payment_status: verification.status, updated_at: new Date().toISOString() })
          .eq('order_id', order.orderId);
        await recordPaymentAttempt(supabase, {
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
        order = (await fetchOrderRecord(supabase, order.orderId)) || order;
      }
    }
    return { verified: false, status: verification.status, order, session, error: verification.error };
  }

  const expectedCurrency = String(session?.chargeCurrency || 'USD').toUpperCase();
  const expectedAmount = Number(session?.chargeAmount ?? order?.totalUSD ?? 0);
  const tolerance = expectedCurrency === 'XOF' ? 5 : 0.05;

  if (
    (verification.currency && verification.currency !== expectedCurrency) ||
    (typeof verification.amount === 'number' &&
      expectedAmount > 0 &&
      verification.amount + tolerance < expectedAmount)
  ) {
    if (session) {
      await supabase
        .from('checkout_sessions')
        .update({ status: 'failed', updated_at: new Date().toISOString() })
        .eq('session_id', session.sessionId);
    }
    if (order) {
      await supabase
        .from('orders')
        .update({ payment_status: 'failed', updated_at: new Date().toISOString() })
        .eq('order_id', order.orderId);
    }
    return {
      verified: false,
      status: 'failed',
      order,
      session,
      error: 'Verified SasPay amount or currency does not match server order total.'
    };
  }

  if (order) {
    await supabase
      .from('orders')
      .update({ payment_status: 'paid', updated_at: new Date().toISOString() })
      .eq('order_id', order.orderId);

    await recordPaymentAttempt(supabase, {
      orderDbId: order.id,
      orderId: order.orderId,
      provider: 'saspay',
      paymentReference: session?.paymentReference || order.orderId,
      saspaySessionId,
      saspayPaymentId: verification.paymentId,
      amountUSD: order.totalUSD,
      currency: verification.currency || expectedCurrency,
      status: 'paid',
      rawPayload: verification.raw
    });
  }

  if (session) {
    const { data: completedSess } = await supabase
      .from('checkout_sessions')
      .update({
        status: 'completed',
        saspay_payment_id: verification.paymentId,
        created_order_id: order?.orderId || session.createdOrderId,
        updated_at: new Date().toISOString()
      })
      .eq('session_id', session.sessionId)
      .select('*')
      .maybeSingle();
    if (completedSess) session = mapCheckoutSessionRow(completedSess);
  }

  if (order) {
    await fulfillPaidOrderWithPrintful(supabase, env, order.orderId);
    const latestOrder = (await fetchOrderRecord(supabase, order.orderId)) || order;
    await sendTransactionalEmail(
      {
        to: latestOrder.customerEmail,
        type: 'payment_confirmation',
        language: latestOrder.language,
        order: latestOrder
      },
      env
    ).catch(() => {});
    return { verified: true, status: 'paid', order: latestOrder, session };
  }

  return { verified: true, status: 'paid', order, session };
}

const WEBHOOK_CORS_HEADERS: Record<string, string> = {
  Allow: 'GET, HEAD, POST, OPTIONS',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, X-Webhook-Signature, X-Webhook-Timestamp, X-Webhook-Event, X-PF-Webhook-Signature, X-Printful-Signature'
};

export async function handleSasPayWebhookRequest(request: Request, env: KilnieEnv): Promise<Response> {
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 200,
      headers: {
        ...WEBHOOK_CORS_HEADERS,
        'Cache-Control': 'no-store'
      }
    });
  }

  if (method === 'GET' || method === 'HEAD') {
    const cfg = getSasPayConfig(env);
    const body =
      method === 'HEAD'
        ? null
        : JSON.stringify({
            ok: true,
            service: 'kilnie-saspay-webhook',
            status: 'ready',
            environment: cfg.environment,
            webhookConfigured: Boolean(cfg.webhookSecret)
          });
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...WEBHOOK_CORS_HEADERS
      }
    });
  }

  if (method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, WEBHOOK_CORS_HEADERS);
  }

  try {
    const rawBody = await request.text();
    if (!rawBody) {
      return jsonResponse({ received: true, status: 'empty_ping_received' }, 200);
    }

    let payload: any = {};
    try {
      payload = JSON.parse(rawBody);
    } catch {
      payload = { raw: rawBody };
    }

    const eventType = String(request.headers.get('x-webhook-event') || payload?.event || payload?.type || '').trim().toLowerCase();
    const isTestOrPing =
      !eventType ||
      eventType === 'webhook.test' ||
      eventType === 'ping' ||
      eventType === 'test' ||
      payload?.test === true ||
      payload?.ping === true;

    const webhookSecret = getSasPayConfig(env).webhookSecret;

    // If webhook secret is not configured yet or it's a test/ping probe from SasPay dashboard, return 200 OK immediately
    if (!webhookSecret || isTestOrPing) {
      return jsonResponse({
        received: true,
        test: true,
        status: 'ok',
        message: 'SasPay webhook endpoint active and responding correctly.'
      }, 200, WEBHOOK_CORS_HEADERS);
    }

    // Fail closed for real events when secret is configured: verify HMAC signature + timestamp
    const sigCheck = await verifySasPayWebhookSignature(
      {
        rawBody,
        signatureHeader: request.headers.get('x-webhook-signature'),
        timestampHeader: request.headers.get('x-webhook-timestamp')
      },
      env
    );

    if (!sigCheck.valid) {
      return jsonResponse({ error: sigCheck.reason || 'Invalid SasPay webhook signature.' }, 401, WEBHOOK_CORS_HEADERS);
    }

    const data = payload?.data || {};

    if (eventType === 'webhook.test') {
      return jsonResponse({ received: true, test: true }, 200, WEBHOOK_CORS_HEADERS);
    }

    const { client: supabase } = getServerlessSupabaseClient(env);
    if (!supabase) return jsonResponse({ error: 'Database unavailable' }, 503, WEBHOOK_CORS_HEADERS);

    const paymentId = data?.id ? String(data.id).trim() : '';
    const reference = data?.reference ? String(data.reference).trim() : '';
    const externalReference = data?.external_reference ? String(data.external_reference).trim() : '';
    const saspaySessionId = data?.checkout_session ? String(data.checkout_session).trim() : '';
    const metadata = data?.metadata && typeof data.metadata === 'object' ? data.metadata : {};

    const dedupKey = paymentId && eventType ? `saspay:${eventType}:${paymentId}` : '';
    if (dedupKey) {
      const { data: existingEvent } = await supabase
        .from('processed_webhooks')
        .select('event_key')
        .eq('event_key', dedupKey)
        .maybeSingle();
      if (existingEvent) {
        return jsonResponse({ received: true, duplicate: true });
      }
    }

    let finalizationResult: Awaited<ReturnType<typeof verifyAndFinalizeSasPayOrder>> | null = null;
    if (
      eventType === 'transaction.success' ||
      eventType === 'transaction.failed' ||
      eventType === 'transaction.cancelled' ||
      eventType === 'transaction.created'
    ) {
      finalizationResult = await verifyAndFinalizeSasPayOrder(supabase, env, {
        paymentId: paymentId || null,
        saspaySessionId:
          saspaySessionId || (metadata.saspay_session_id ? String(metadata.saspay_session_id) : null),
        reference:
          (metadata.payment_reference ? String(metadata.payment_reference) : null) ||
          externalReference ||
          reference ||
          null,
        orderId: metadata.order_id ? String(metadata.order_id) : null,
        sessionId: metadata.session_id ? String(metadata.session_id) : null
      });
    }

    const isTransientPending =
      finalizationResult &&
      finalizationResult.status === 'pending' &&
      Boolean(finalizationResult.error);

    if (dedupKey && !isTransientPending) {
      await supabase.from('processed_webhooks').upsert(
        {
          event_key: dedupKey,
          provider: 'saspay',
          event_type: eventType,
          payment_id: paymentId
        },
        { onConflict: 'event_key' }
      );
    }

    return jsonResponse({ received: true });
  } catch (err: any) {
    return jsonResponse({ error: redactSecretTokens(err?.message || 'SasPay webhook error') }, 500);
  }
}

export async function handlePrintfulWebhookRequest(request: Request, env: KilnieEnv): Promise<Response> {
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 200,
      headers: {
        ...WEBHOOK_CORS_HEADERS,
        'Cache-Control': 'no-store'
      }
    });
  }

  if (method === 'GET' || method === 'HEAD') {
    const body =
      method === 'HEAD'
        ? null
        : JSON.stringify({
            ok: true,
            service: 'kilnie-printful-webhook',
            status: 'ready',
            webhookConfigured: Boolean(env.PRINTFUL_WEBHOOK_SECRET)
          });
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...WEBHOOK_CORS_HEADERS
      }
    });
  }

  if (method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, WEBHOOK_CORS_HEADERS);
  }

  try {
    const rawBody = await request.text();
    const signature =
      request.headers.get('x-pf-webhook-signature') ||
      request.headers.get('x-printful-signature') ||
      request.headers.get('x-pf-signature');
    if (!(await verifyPrintfulWebhookSignature(rawBody, signature, env))) {
      return jsonResponse({ error: 'Invalid Printful webhook signature.' }, 401);
    }

    let payload: any;
    try {
      payload = JSON.parse(rawBody || '{}');
    } catch {
      return jsonResponse({ error: 'Invalid Printful webhook JSON payload.' }, 400);
    }

    const eventType = String(payload?.type || payload?.event || '').trim().toLowerCase();
    const isTestPing =
      !eventType ||
      eventType === 'webhook.test' ||
      eventType === 'ping' ||
      eventType === 'test' ||
      payload?.test === true ||
      payload?.ping === true;

    if (isTestPing) {
      return jsonResponse({ received: true, test: true, ok: true });
    }

    const { client: supabase } = getServerlessSupabaseClient(env);
    if (!supabase) return jsonResponse({ error: 'Database unavailable' }, 503);

    if (eventType === 'product_synced' || eventType === 'product_updated') {
      try {
        const syncProductId = payload?.data?.sync_product?.id || payload?.data?.id || payload?.sync_product_id;
        const syncResult = syncProductId
          ? await fetchPrintfulSingleSyncProduct(syncProductId, env)
          : await fetchPrintfulSyncProducts(env);
        const { syncedCount } = await upsertServerlessSyncedProducts(supabase, syncResult.products);
        await saveLastPrintfulSyncLog(supabase, {
          timestamp: new Date().toISOString(),
          totalFound: syncResult.totalFound,
          importedCount: syncedCount,
          failedCount: syncResult.failedCount,
          errors: syncResult.errors,
          status: syncResult.failedCount > 0 ? (syncedCount > 0 ? 'partial' : 'failed') : 'success'
        });
        return jsonResponse({
          received: true,
          productSynced: true,
          syncProductId: syncProductId ? Number(syncProductId) : null,
          totalFound: syncResult.totalFound,
          syncedCount,
          failedCount: syncResult.failedCount
        });
      } catch (syncErr: any) {
        return jsonResponse({ error: redactSecretTokens(syncErr.message || 'Product sync failed') }, 500);
      }
    }

    if (eventType === 'product_deleted') {
      const syncProductId = payload?.data?.sync_product?.id || payload?.data?.id || payload?.sync_product_id;
      if (syncProductId) {
        await supabase.from('products').delete().eq('printful_product_id', Number(syncProductId));
      }
      return jsonResponse({ received: true, productDeleted: true });
    }

    const pfOrder = payload?.data?.order || {};
    const shipment = payload?.data?.shipment || {};

    const externalId = pfOrder?.external_id ? String(pfOrder.external_id) : '';
    const pfOrderId = pfOrder?.id ? String(pfOrder.id) : '';

    let order: OrderRecord | null = externalId ? await fetchOrderRecord(supabase, externalId) : null;
    if (!order && pfOrderId) {
      const { data: ordRow } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('printful_order_id', pfOrderId)
        .maybeSingle();
      if (ordRow) order = mapOrderRow(ordRow);
    }

    if (!order) {
      return jsonResponse({ received: true, ignored: true });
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
    const { error: pfDedupErr } = await supabase.from('processed_webhooks').insert({
      event_key: pfDedupKey,
      provider: 'printful',
      event_type: eventType,
      payment_id: pfOrderId || order.orderId
    });
    if (pfDedupErr && pfDedupErr.code === '23505') {
      return jsonResponse({ received: true, duplicate: true });
    }

    await supabase
      .from('orders')
      .update({
        fulfillment_status: nextFulfillment,
        printful_order_id: pfOrderId || order.printfulOrderId,
        tracking_number: trackingNumber,
        tracking_url: trackingUrl,
        updated_at: new Date().toISOString()
      })
      .eq('order_id', order.orderId);

    const updated = await fetchOrderRecord(supabase, order.orderId);
    if (updated && eventType === 'package_shipped') {
      await sendTransactionalEmail(
        {
          to: updated.customerEmail,
          type: 'shipping_confirmation',
          language: updated.language,
          order: updated
        },
        env
      ).catch(() => {});
    }

    return jsonResponse({ received: true });
  } catch (err: any) {
    return jsonResponse({ error: redactSecretTokens(err?.message || 'Printful webhook error') }, 500);
  }
}

export async function handleApiRequest(request: Request, env: KilnieEnv): Promise<Response> {
  const url = new URL(request.url);
  const rewrittenPath = url.searchParams.get('__kilnie_path');
  if (rewrittenPath) {
    url.searchParams.delete('__kilnie_path');
    url.pathname = rewrittenPath.startsWith('/') ? rewrittenPath : `/${rewrittenPath}`;
  }

  const pathname = normalizeApiPathname(url.pathname);
  const method = request.method.toUpperCase();

  // Delegate webhook paths if invoked via catch-all /api/* redirect
  if (pathname === '/api/webhooks/saspay') {
    return handleSasPayWebhookRequest(request, env);
  }
  if (pathname === '/api/webhooks/printful') {
    return handlePrintfulWebhookRequest(request, env);
  }

  const { client: supabase, configured: supabaseConfigured } = getServerlessSupabaseClient(env);

  try {
    // --- Health & Public Store Configuration ---
    if (
      (pathname === '/api/health' || pathname === '/api' || pathname === '/api/index') &&
      (method === 'GET' || method === 'HEAD')
    ) {
      const caps = getSasPayCapabilities(env);
      const payload = {
        ok: true,
        runtime: typeof process !== 'undefined' && process.env?.VERCEL ? 'vercel-serverless' : 'netlify-functions',
        service: 'kilnie-api',
        supabaseConfigured,
        printfulConfigured: isPrintfulConfigured(env),
        saspayConfigured: caps.configured,
        saspayWebhookConfigured: caps.webhookConfigured,
        emailConfigured: isEmailConfigured(env)
      };
      return method === 'HEAD'
        ? new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } })
        : jsonResponse(payload);
    }

    if (pathname === '/api/exchange-rates' && method === 'GET') {
      return jsonResponse(await getExchangeRates());
    }

    if (pathname === '/api/settings' && method === 'GET') {
      return jsonResponse(await getServerlessStoreSettings(supabase));
    }

    if (pathname === '/api/payments/capabilities' && method === 'GET') {
      return jsonResponse(getSasPayCapabilities(env));
    }

    // --- Private Store Management Auth Routes ---
    if (pathname === '/api/admin/auth/status' && method === 'GET') {
      const envConfigured = Boolean(getEnvAdminPasscodeWeb(env));
      const storedHash = await getStoredAdminHash(supabase);
      const needsSetup = !envConfigured && !storedHash;
      const token = extractBearerToken(request);
      const authenticated = token ? await verifyAdminTokenWeb(token, env) : false;
      return jsonResponse({ envConfigured, needsSetup, authenticated });
    }

    if (pathname === '/api/admin/auth/setup' && method === 'POST') {
      const envConfigured = Boolean(getEnvAdminPasscodeWeb(env));
      const existingHash = await getStoredAdminHash(supabase);
      if (envConfigured || existingHash) {
        return jsonResponse({ error: 'Store management credentials are already configured.' }, 409);
      }
      if (!supabase) {
        return jsonResponse(
          { error: 'Set ADMIN_PASSCODE or configure Supabase secrets in server environment variables before running setup.' },
          503
        );
      }

      const body: any = await request.json().catch(() => ({}));
      const password = body?.password;
      if (typeof password !== 'string' || password.length < 8) {
        return jsonResponse({ error: 'Password must be at least 8 characters long.' }, 400);
      }

      const hash = await hashPasswordWeb(password);
      const { error: saveErr } = await supabase.from('admin_config').upsert(
        {
          id: 'primary',
          password_hash: hash,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'id' }
      );
      if (saveErr) {
        return jsonResponse({ error: redactSecretTokens(`Failed to store admin credentials: ${saveErr.message}`) }, 500);
      }

      const token = await signAdminTokenWeb(env);
      if (!token) {
        return jsonResponse({ error: 'Configure ADMIN_SESSION_SECRET or SUPABASE_SERVICE_ROLE_KEY.' }, 503);
      }
      return jsonResponse({ success: true, token });
    }

    if (pathname === '/api/admin/auth/login' && method === 'POST') {
      const body: any = await request.json().catch(() => ({}));
      const password = body?.password;
      if (typeof password !== 'string' || !password) {
        return jsonResponse({ error: 'Passcode is required.' }, 400);
      }

      const envConfigured = Boolean(getEnvAdminPasscodeWeb(env));
      let valid = false;
      if (envConfigured) {
        valid = verifyEnvPasscodeWeb(password, env);
      } else {
        const storedHash = await getStoredAdminHash(supabase);
        if (!storedHash) {
          return jsonResponse({ error: 'No admin passcode configured yet. Complete initial setup first.' }, 400);
        }
        valid = await verifyPasswordWeb(password, storedHash);
      }

      if (!valid) {
        return jsonResponse({ error: 'Invalid store owner passcode.' }, 401);
      }

      const token = await signAdminTokenWeb(env);
      if (!token) {
        return jsonResponse({ error: 'Configure ADMIN_PASSCODE or ADMIN_SESSION_SECRET in server environment variables.' }, 503);
      }
      return jsonResponse({ success: true, token });
    }

    // --- Public Storefront Catalog Routes (Published only, no production costs) ---
    if (pathname === '/api/products' && method === 'GET') {
      let result = await getAllServerlessProducts(supabase, false, true);
      const category = url.searchParams.get('category');
      const collection = url.searchParams.get('collection');
      const search = url.searchParams.get('search');
      const sort = url.searchParams.get('sort');
      const isBestSeller = url.searchParams.get('isBestSeller');
      const isNewArrival = url.searchParams.get('isNewArrival');

      if (category && category !== 'All') {
        result = result.filter(p => p.category.toLowerCase() === category.toLowerCase());
      }
      if (collection && collection !== 'All') {
        result = result.filter(p => (p.collection || 'Signature').toLowerCase() === collection.toLowerCase());
      }
      if (isBestSeller === 'true') {
        result = result.filter(p => p.isBestSeller);
      }
      if (isNewArrival === 'true') {
        result = result.filter(p => p.isNewArrival);
      }
      if (search) {
        const q = search.toLowerCase();
        result = result.filter(
          p =>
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

      return jsonResponse(result);
    }

    if (pathname.startsWith('/api/products/') && method === 'GET') {
      const id = decodeURIComponent(pathname.slice('/api/products/'.length)).trim();
      const prod = await getServerlessProductById(supabase, id, false, true);
      if (!prod) return jsonResponse({ error: 'Product not found' }, 404);
      return jsonResponse(prod);
    }

    if (pathname === '/api/categories' && method === 'GET') {
      const published = await getAllServerlessProducts(supabase, false, true);
      const dynamicCategories = Array.from(new Set(published.map(p => p.category).filter(Boolean)));
      return jsonResponse(['All', ...dynamicCategories]);
    }

    if (pathname === '/api/collections' && method === 'GET') {
      const published = await getAllServerlessProducts(supabase, false, true);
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
      return jsonResponse(Array.from(map.values()));
    }

    // --- Protected Store Owner Management & Printful Sync Routes ---
    if (pathname === '/api/admin/status' && method === 'GET') {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;

      const [printful, supaStatus, saspayConn, fxSnapshot, persistedSyncLog] = await Promise.all([
        testPrintfulConnection(env),
        testServerlessSupabaseConnection(env),
        testSasPayConnection(env),
        getExchangeRates(),
        loadLastPrintfulSyncLog(supabase)
      ]);

      return jsonResponse({
        printful: {
          ...printful,
          lastSync: persistedSyncLog
        },
        supabase: supaStatus,
        saspay: {
          ...getSasPayCapabilities(env),
          connected: saspayConn.connected,
          error: saspayConn.error
        },
        emailConfigured: isEmailConfigured(env),
        fxSource: fxSnapshot.source,
        fxUpdatedAt: fxSnapshot.updatedAt
      });
    }

    if (pathname === '/api/admin/printful/register-webhook' && method === 'POST') {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!isPrintfulConfigured(env)) {
        return jsonResponse({ error: 'PRINTFUL_API_KEY environment variable is not configured.' }, 400);
      }
      const body: any = await request.json().catch(() => ({}));
      const customWebhookUrl = typeof body?.webhookUrl === 'string' ? body.webhookUrl.trim() : '';
      const targetUrl = customWebhookUrl || `${resolvePublicBaseUrl(url, env)}/api/webhooks/printful`;
      const reg = await registerPrintfulWebhook(targetUrl, env);
      if (reg.ok) {
        return jsonResponse({
          success: true,
          webhookUrl: targetUrl,
          message: `Printful webhook successfully registered at ${targetUrl} for product_synced and order events.`,
          result: reg.result
        });
      }
      return jsonResponse({ error: reg.error || 'Failed to register webhook with Printful.' }, 400);
    }

    if (pathname === '/api/admin/saspay/verify-connection' && method === 'POST') {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      const connection = await testSasPayConnection(env);
      return jsonResponse({
        ...connection,
        capabilities: getSasPayCapabilities(env)
      });
    }

    if (pathname === '/api/admin/products' && method === 'GET') {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      return jsonResponse(await getAllServerlessProducts(supabase, true, false));
    }

    if (pathname === '/api/admin/customers' && method === 'GET') {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!supabase) return jsonResponse([]);

      const [profilesRes, ordersRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, first_name, last_name, email, country, currency, language, newsletter_subscribed, deletion_requested_at, created_at')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('orders')
          .select('customer_email, total_usd, payment_status')
      ]);

      if (profilesRes.error) {
        return jsonResponse({ error: redactSecretTokens(profilesRes.error.message) }, 500);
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

      const customers = (profilesRes.data || []).map((p: any) => {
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

      return jsonResponse(customers);
    }

    if (pathname === '/api/admin/printful/products' && method === 'GET') {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!isPrintfulConfigured(env)) {
        return jsonResponse({ error: 'PRINTFUL_API_KEY is not configured.' }, 400);
      }
      const syncResult = await fetchPrintfulSyncProducts(env);
      return jsonResponse({
        count: syncResult.products.length,
        totalFound: syncResult.totalFound,
        products: syncResult.products
      });
    }

    if (pathname.startsWith('/api/admin/products/') && method === 'PUT') {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!supabase) return jsonResponse({ error: 'Supabase configuration required.' }, 503);

      const id = decodeURIComponent(pathname.slice('/api/admin/products/'.length)).trim();
      const body: any = await request.json().catch(() => ({}));

      if (body.price !== undefined && (typeof body.price !== 'number' || body.price < 0)) {
        return jsonResponse({ error: 'Retail price must be a non-negative number.' }, 400);
      }
      if (body.isPublished === true && typeof body.price === 'number' && body.price <= 0) {
        return jsonResponse({ error: 'Set a retail price greater than $0.00 before publishing.' }, 400);
      }

      if (Array.isArray(body.images)) {
        for (const rawUrl of body.images) {
          if (!isAllowedProductImageUrl(String(rawUrl))) {
            return jsonResponse({ error: 'Product image URLs must use https://, http://, or /src/assets/ paths.' }, 400);
          }
        }
      }

      const dbUpdates: Record<string, any> = { updated_at: new Date().toISOString() };
      if (typeof body.name === 'string') dbUpdates.name = body.name.trim();
      if (typeof body.category === 'string') dbUpdates.category_name = body.category.trim();
      if (typeof body.collection === 'string') dbUpdates.collection_name = body.collection.trim();
      if (typeof body.price === 'number') dbUpdates.price = body.price;
      if (body.compareAtPrice === null || typeof body.compareAtPrice === 'number') {
        dbUpdates.compare_at_price = body.compareAtPrice;
      }
      if (typeof body.description === 'string') dbUpdates.description = body.description.trim();
      if (typeof body.materialInfo === 'string') dbUpdates.material_info = body.materialInfo.trim();
      if (typeof body.careInstructions === 'string') dbUpdates.care_instructions = body.careInstructions.trim();
      if (typeof body.isPublished === 'boolean') dbUpdates.is_published = body.isPublished;
      if (typeof body.isBestSeller === 'boolean') dbUpdates.is_best_seller = body.isBestSeller;
      if (typeof body.isNewArrival === 'boolean') dbUpdates.is_new_arrival = body.isNewArrival;

      const { error: updErr } = await supabase.from('products').update(dbUpdates).eq('id', id);
      if (updErr) {
        return jsonResponse({ error: redactSecretTokens(`Failed to update product: ${updErr.message}`) }, 500);
      }

      if (Array.isArray(body.images)) {
        const cleanUrls: string[] = Array.from(
          new Set(body.images.map((u: unknown) => String(u).trim()).filter(isAllowedProductImageUrl))
        );
        await supabase.from('product_images').delete().eq('product_id', id);
        if (cleanUrls.length > 0) {
          await supabase.from('product_images').insert(
            cleanUrls.map((imageUrl, idx) => ({
              product_id: id,
              image_url: imageUrl,
              position: idx
            }))
          );
        }
      }

      if (Array.isArray(body.variants)) {
        for (const v of body.variants) {
          await supabase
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

      const updated = await getServerlessProductById(supabase, id, true, false);
      if (!updated) return jsonResponse({ error: 'Product not found' }, 404);
      return jsonResponse({ success: true, product: updated });
    }

    if (pathname === '/api/printful/sync' && method === 'POST') {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!isPrintfulConfigured(env)) {
        return jsonResponse({ error: 'PRINTFUL_API_KEY environment variable is not configured.' }, 400);
      }
      if (!supabase) {
        return jsonResponse({ error: 'Supabase must be configured to persist Printful catalog.' }, 503);
      }

      const syncResult = await fetchPrintfulSyncProducts(env);
      const { syncedCount, products } = await upsertServerlessSyncedProducts(supabase, syncResult.products);

      await saveLastPrintfulSyncLog(supabase, {
        timestamp: new Date().toISOString(),
        totalFound: syncResult.totalFound,
        importedCount: syncedCount,
        failedCount: syncResult.failedCount,
        errors: syncResult.errors,
        status: syncResult.failedCount > 0 ? (syncedCount > 0 ? 'partial' : 'failed') : 'success'
      });

      return jsonResponse({
        success: true,
        message:
          syncResult.totalFound > 0
            ? `Successfully found ${syncResult.totalFound} product(s) in Printful and imported ${syncedCount} into KILNIE storefront.`
            : 'Connected to Printful, but 0 sync products were found in your store.',
        totalFound: syncResult.totalFound,
        syncedCount,
        failedCount: syncResult.failedCount,
        errors: syncResult.errors,
        persistedToSupabase: true,
        productsCount: products.length
      });
    }

    if (pathname === '/api/admin/orders' && method === 'GET') {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!supabase) return jsonResponse([]);

      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) return jsonResponse({ error: redactSecretTokens(`Failed to fetch orders: ${error.message}`) }, 500);
      return jsonResponse((data || []).map(mapOrderRow));
    }

    if (
      pathname.startsWith('/api/admin/orders/') &&
      pathname.endsWith('/sync-fulfillment') &&
      method === 'POST'
    ) {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!supabase) return jsonResponse({ error: 'Database unavailable' }, 503);

      const orderId = decodeURIComponent(
        pathname.slice('/api/admin/orders/'.length, -'/sync-fulfillment'.length)
      ).trim();

      const order = await fetchOrderRecord(supabase, orderId);
      if (!order) return jsonResponse({ error: 'Order not found' }, 404);

      if (!order.printfulOrderId && order.paymentStatus === 'paid') {
        const dispatch = await fulfillPaidOrderWithPrintful(supabase, env, order.orderId);
        const updated = await fetchOrderRecord(supabase, order.orderId);
        return jsonResponse({ success: dispatch.triggered, order: updated, error: dispatch.error });
      }

      if (!order.printfulOrderId) {
        return jsonResponse({ error: 'Order has not been paid or submitted to Printful yet.' }, 400);
      }

      const pfStatus = await fetchPrintfulOrderStatus(order.printfulOrderId, env);
      if (!pfStatus.ok) {
        return jsonResponse({ error: redactSecretTokens(pfStatus.error || 'Failed to query Printful order status') }, 502);
      }

      const nextFulfillment =
        pfStatus.status === 'fulfilled'
          ? 'fulfilled'
          : pfStatus.status === 'canceled'
          ? 'cancelled'
          : 'processing';

      const previousTracking = order.trackingNumber;
      await supabase
        .from('orders')
        .update({
          fulfillment_status: nextFulfillment,
          tracking_number: pfStatus.trackingNumber ?? order.trackingNumber,
          tracking_url: pfStatus.trackingUrl ?? order.trackingUrl,
          updated_at: new Date().toISOString()
        })
        .eq('order_id', order.orderId);

      const updated = await fetchOrderRecord(supabase, order.orderId);
      if (updated && pfStatus.trackingNumber && pfStatus.trackingNumber !== previousTracking) {
        await sendTransactionalEmail(
          {
            to: updated.customerEmail,
            type: nextFulfillment === 'fulfilled' ? 'shipping_confirmation' : 'tracking_update',
            language: updated.language,
            order: updated
          },
          env
        ).catch(() => {});
      }

      return jsonResponse({ success: true, order: updated });
    }

    if (pathname === '/api/admin/settings' && method === 'PUT') {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!supabase) return jsonResponse({ error: 'Supabase configuration required.' }, 503);

      const current = await getServerlessStoreSettings(supabase);
      const body: any = await request.json().catch(() => ({}));
      const next = {
        storeName: typeof body.storeName === 'string' ? body.storeName.trim() : current.storeName,
        tagline: typeof body.tagline === 'string' ? body.tagline.trim() : current.tagline,
        announcementEn: typeof body.announcementEn === 'string' ? body.announcementEn.trim() : current.announcementEn,
        announcementFr: typeof body.announcementFr === 'string' ? body.announcementFr.trim() : current.announcementFr,
        freeShippingThresholdUSD:
          typeof body.freeShippingThresholdUSD === 'number' && body.freeShippingThresholdUSD >= 0
            ? body.freeShippingThresholdUSD
            : current.freeShippingThresholdUSD,
        supportEmail: typeof body.supportEmail === 'string' ? body.supportEmail.trim() : current.supportEmail
      };

      const { error } = await supabase.from('store_settings').upsert(
        {
          id: 'primary',
          store_name: next.storeName,
          tagline: next.tagline,
          announcement_en: next.announcementEn,
          announcement_fr: next.announcementFr,
          free_shipping_threshold_usd: next.freeShippingThresholdUSD,
          support_email: next.supportEmail,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'id' }
      );
      if (error) {
        return jsonResponse({ error: redactSecretTokens(`Failed to save store settings: ${error.message}`) }, 500);
      }
      return jsonResponse({ success: true, settings: await getServerlessStoreSettings(supabase) });
    }

    // --- Trusted Server-Side Shipping, Cart & Checkout Routes ---
    if (pathname === '/api/shipping/rates' && method === 'POST') {
      const body: any = await request.json().catch(() => ({}));
      const { items, recipient } = body || {};
      if (!recipient?.country || !recipient?.addressLine || !recipient?.city || !recipient?.postalCode) {
        return jsonResponse({ available: false, error: 'Complete shipping address is required for live rates.' }, 400);
      }
      if (!isPrintfulConfigured(env)) {
        return jsonResponse({ available: false, reason: 'PRINTFUL_API_KEY not configured' });
      }

      const published = await getAllServerlessProducts(supabase, false, true);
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
        return jsonResponse({ available: false, error: 'No valid cart items.' }, 400);
      }

      const pfRate = await calculatePrintfulShippingRates(
        {
          address1: String(recipient.addressLine),
          city: String(recipient.city),
          country_code: resolveCountryCode(recipient.country),
          zip: String(recipient.postalCode)
        },
        shippingItems,
        env
      );
      return jsonResponse(pfRate);
    }

    if (pathname === '/api/cart/calculate' && method === 'POST') {
      const body: any = await request.json().catch(() => ({}));
      const items = Array.isArray(body.items) ? body.items : [];
      const currency: SupportedCurrency = ['USD', 'EUR', 'GBP', 'XOF'].includes(body.currency)
        ? body.currency
        : 'USD';

      const [published, fxSnapshot, settings, discountRatio] = await Promise.all([
        getAllServerlessProducts(supabase, false, true),
        getExchangeRates(),
        getServerlessStoreSettings(supabase),
        resolveServerlessDiscountPercent(supabase, body.discountCode)
      ]);

      let subtotalUSD = 0;
      const shippingItems: { variant_id: number; quantity: number }[] = [];

      for (const item of items) {
        const prod = published.find((p: Product) => p.id === item.productId);
        if (!prod) continue;
        const variant = prod.variants.find(v => v.color === item.color && v.size === item.size && v.inStock);
        if (!variant) continue;
        const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
        const unitPrice = variant.price && variant.price > 0 ? variant.price : prod.price;
        subtotalUSD += unitPrice * qty;
        shippingItems.push({ variant_id: variant.printfulVariantId, quantity: qty });
      }

      const discountUSD = subtotalUSD * discountRatio;

      let shippingUSD = 0;
      let shippingEstimated = false;
      const threshold = settings.freeShippingThresholdUSD ?? 75;
      const recip = body.shippingRecipient;

      if (
        shippingItems.length > 0 &&
        recip?.country &&
        recip?.addressLine &&
        recip?.city &&
        recip?.postalCode &&
        isPrintfulConfigured(env)
      ) {
        const pfRate = await calculatePrintfulShippingRates(
          {
            address1: String(recip.addressLine),
            city: String(recip.city),
            country_code: resolveCountryCode(recip.country),
            zip: String(recip.postalCode)
          },
          shippingItems,
          env
        );
        if (pfRate.available && typeof pfRate.lowestRateUSD === 'number') {
          shippingUSD = subtotalUSD >= threshold ? 0 : pfRate.lowestRateUSD;
          shippingEstimated = true;
        }
      }

      const taxUSD = 0;
      const totalUSD = Math.max(0, subtotalUSD - discountUSD + shippingUSD + taxUSD);
      const rate = fxSnapshot.rates[currency] || 1;

      return jsonResponse({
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
    }

    if (pathname === '/api/checkout/initiate' && method === 'POST') {
      if (!supabase) {
        return jsonResponse({ error: 'Database configuration required for checkout.' }, 503);
      }

      const body: any = await request.json().catch(() => ({}));
      const { items, shippingAddress, customerEmail, currency = 'USD', language = 'en', discountCode } = body || {};

      if (!Array.isArray(items) || items.length === 0 || !customerEmail || !shippingAddress) {
        return jsonResponse({ error: 'Missing required checkout information.' }, 400);
      }

      if (
        !shippingAddress.fullName ||
        !shippingAddress.addressLine ||
        !shippingAddress.city ||
        !shippingAddress.postalCode ||
        !shippingAddress.country
      ) {
        return jsonResponse({ error: 'Complete shipping address is required for checkout.' }, 400);
      }

      const emailClean = String(customerEmail).trim().toLowerCase();
      if (!emailClean.includes('@')) {
        return jsonResponse({ error: 'A valid email address is required.' }, 400);
      }

      const rawIdempKey = (request.headers.get('x-idempotency-key') || '').trim();
      if (rawIdempKey) {
        const { data: existingOrder } = await supabase
          .from('orders')
          .select('order_id, payment_status')
          .eq('idempotency_key', rawIdempKey)
          .maybeSingle();
        if (existingOrder) {
          return jsonResponse(
            {
              error: `Checkout request already submitted (Order ${existingOrder.order_id}). Refresh or create a new session.`,
              orderId: existingOrder.order_id
            },
            409
          );
        }
      }

      const capabilities = getSasPayCapabilities(env);
      if (!isSasPayConfigured(env)) {
        return jsonResponse(
          {
            success: false,
            environment: capabilities.environment,
            capabilities,
            error: capabilities.statusMessage
          },
          503
        );
      }

      const [published, fxSnapshot, settings, discountRatio] = await Promise.all([
        getAllServerlessProducts(supabase, false, true),
        getExchangeRates(),
        getServerlessStoreSettings(supabase),
        resolveServerlessDiscountPercent(supabase, discountCode)
      ]);

      let subtotalUSD = 0;
      const orderItems: any[] = [];
      const shippingItems: { variant_id: number; quantity: number }[] = [];

      for (const item of items) {
        const prod = published.find(p => p.id === item.productId);
        if (!prod) {
          return jsonResponse({ error: `Product unavailable: ${item.productId}` }, 400);
        }
        const variant = prod.variants.find(v => v.color === item.color && v.size === item.size && v.inStock);
        if (!variant) {
          return jsonResponse(
            { error: `Selected variant (${item.color} / ${item.size}) is currently unavailable.` },
            400
          );
        }

        const rawQty = Number(item.quantity);
        if (!Number.isFinite(rawQty) || rawQty < 1 || rawQty > 100) {
          return jsonResponse({ error: 'Item quantity must be between 1 and 100.' }, 400);
        }
        const qty = Math.floor(rawQty);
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
      if (isPrintfulConfigured(env) && shippingItems.length > 0 && shippingAddress.country && shippingAddress.postalCode) {
        const pfRate = await calculatePrintfulShippingRates(
          {
            address1: String(shippingAddress.addressLine || ''),
            city: String(shippingAddress.city || ''),
            country_code: resolveCountryCode(shippingAddress.country),
            zip: String(shippingAddress.postalCode || '')
          },
          shippingItems,
          env
        );
        if (pfRate.available && typeof pfRate.lowestRateUSD === 'number') {
          shippingUSD = subtotalUSD >= threshold ? 0 : pfRate.lowestRateUSD;
        }
      }

      const taxUSD = 0;
      const totalUSD = Number(Math.max(0, subtotalUSD - discountUSD + shippingUSD + taxUSD).toFixed(2));
      if (totalUSD <= 0) {
        return jsonResponse({ error: 'Order total must be greater than zero.' }, 400);
      }

      const targetCurrency: SupportedCurrency = ['USD', 'EUR', 'GBP', 'XOF'].includes(currency) ? currency : 'USD';
      const displayRate = fxSnapshot.rates[targetCurrency] || 1;
      const xofRate = fxSnapshot.rates.XOF || 605;

      const payableDisplayAmount =
        targetCurrency === 'XOF'
          ? Math.round(totalUSD * displayRate)
          : Number((totalUSD * displayRate).toFixed(2));
      const payableXOF = Math.max(100, Math.round(totalUSD * xofRate));
      const chargeCurrency = targetCurrency === 'XOF' ? 'XOF' : 'USD';
      const chargeAmount = chargeCurrency === 'XOF' ? payableXOF : totalUSD;

      const orderId = 'KIL-' + randomHexUpper(3);
      const sessionId = 'CHK-' + randomHexUpper(4);
      const paymentReference = 'SAS-' + randomHexUpper(6);
      const idempotencyKey = rawIdempKey || `ord_${Date.now()}_${paymentReference}`;
      const origin = resolvePublicBaseUrl(url, env);

      const { data: profileRow } = await supabase
        .from('profiles')
        .select('id')
        .eq('email', emailClean)
        .maybeSingle();

      const { data: insertedOrder, error: orderErr } = await supabase
        .from('orders')
        .insert({
          order_id: orderId,
          idempotency_key: idempotencyKey,
          profile_id: profileRow?.id || null,
          customer_email: emailClean,
          shipping_address: shippingAddress,
          subtotal_usd: subtotalUSD,
          discount_usd: discountUSD,
          shipping_usd: shippingUSD,
          tax_usd: taxUSD,
          total_usd: totalUSD,
          currency: targetCurrency,
          language: language === 'fr' ? 'fr' : 'en',
          payment_status: 'pending',
          fulfillment_status: 'unfulfilled'
        })
        .select('*')
        .single();

      if (orderErr || !insertedOrder) {
        return jsonResponse({ error: redactSecretTokens(orderErr?.message || 'Failed to create order record.') }, 500);
      }

      if (orderItems.length > 0) {
        await supabase.from('order_items').insert(
          orderItems.map(it => ({
            order_id: insertedOrder.id,
            product_id: it.productId,
            printful_variant_id: it.printfulVariantId,
            printful_sync_variant_id: it.printfulSyncVariantId || null,
            product_name: it.name,
            color: it.color,
            size: it.size,
            quantity: it.quantity,
            price: it.price
          }))
        );
      }

      await supabase.from('checkout_sessions').insert({
        session_id: sessionId,
        idempotency_key: idempotencyKey,
        payment_reference: paymentReference,
        customer_email: emailClean,
        shipping_address: shippingAddress,
        items: orderItems,
        subtotal_usd: subtotalUSD,
        discount_usd: discountUSD,
        shipping_usd: shippingUSD,
        tax_usd: taxUSD,
        total_usd: totalUSD,
        display_currency: targetCurrency,
        payable_display_amount: payableDisplayAmount,
        payable_xof: payableXOF,
        charge_currency: chargeCurrency,
        charge_amount: chargeAmount,
        language: language === 'fr' ? 'fr' : 'en',
        payment_provider: 'saspay',
        status: 'pending',
        created_order_id: orderId
      });

      const returnUrl = `${origin}/checkout/success?orderId=${encodeURIComponent(orderId)}&sessionId=${encodeURIComponent(sessionId)}&reference=${encodeURIComponent(paymentReference)}`;
      const saspayRes = await createSasPayCheckoutSession(
        {
          amount: formatSasPayAmount(chargeAmount, chargeCurrency),
          currency: chargeCurrency,
          description: `KILNIE Order ${orderId} (${paymentReference})`,
          country: resolveCountryCode(shippingAddress.country),
          customerEmail: emailClean,
          customerName: String(shippingAddress.fullName || 'KILNIE Customer'),
          customerPhone: String(shippingAddress.phone || ''),
          returnUrl,
          metadata: {
            order_id: orderId,
            session_id: sessionId,
            payment_reference: paymentReference,
            customer_email: emailClean,
            display_currency: targetCurrency,
            display_amount: payableDisplayAmount,
            total_usd: totalUSD
          }
        },
        env
      );

      if (!saspayRes.ok || !saspayRes.checkoutUrl || !saspayRes.saspaySessionId) {
        await supabase.from('checkout_sessions').update({ status: 'failed' }).eq('session_id', sessionId);
        await supabase.from('orders').update({ payment_status: 'failed' }).eq('order_id', orderId);
        await recordPaymentAttempt(supabase, {
          orderDbId: insertedOrder.id,
          orderId,
          provider: 'saspay',
          paymentReference,
          amountUSD: totalUSD,
          currency: chargeCurrency,
          status: 'failed',
          rawPayload: saspayRes.raw || { error: saspayRes.error }
        });
        return jsonResponse(
          { success: false, error: redactSecretTokens(saspayRes.error || 'Failed to initialize SasPay hosted checkout.') },
          502
        );
      }

      await supabase
        .from('checkout_sessions')
        .update({ saspay_session_id: saspayRes.saspaySessionId, updated_at: new Date().toISOString() })
        .eq('session_id', sessionId);

      await recordPaymentAttempt(supabase, {
        orderDbId: insertedOrder.id,
        orderId,
        provider: 'saspay',
        paymentReference,
        saspaySessionId: saspayRes.saspaySessionId,
        amountUSD: totalUSD,
        currency: chargeCurrency,
        status: 'pending',
        rawPayload: saspayRes.raw
      });

      const createdOrderRecord = await fetchOrderRecord(supabase, orderId);
      if (createdOrderRecord) {
        await sendTransactionalEmail(
          {
            to: emailClean,
            type: 'order_confirmation',
            language: language === 'fr' ? 'fr' : 'en',
            firstName: String(shippingAddress.fullName || '').split(' ')[0] || undefined,
            order: createdOrderRecord
          },
          env
        ).catch(() => {});
      }

      return jsonResponse({
        success: true,
        environment: capabilities.environment,
        orderId,
        sessionId,
        paymentReference,
        saspaySessionId: saspayRes.saspaySessionId,
        checkoutUrl: saspayRes.checkoutUrl,
        chargeCurrency,
        chargeAmount,
        displayCurrency: targetCurrency,
        displayAmount: payableDisplayAmount
      });
    }

    if (pathname.startsWith('/api/checkout/session/') && method === 'GET') {
      if (!supabase) return jsonResponse({ error: 'Database unavailable' }, 503);
      const param = decodeURIComponent(pathname.slice('/api/checkout/session/'.length)).trim();

      let { data: session } = await supabase
        .from('checkout_sessions')
        .select('*')
        .eq('session_id', param)
        .maybeSingle();

      if (!session) {
        const res = await supabase
          .from('checkout_sessions')
          .select('*')
          .eq('payment_reference', param)
          .maybeSingle();
        session = res.data;
      }

      if (!session) {
        const res = await supabase
          .from('checkout_sessions')
          .select('*')
          .eq('created_order_id', param)
          .maybeSingle();
        session = res.data;
      }

      if (!session) return jsonResponse({ error: 'Checkout session not found' }, 404);
      return jsonResponse({
        session: {
          sessionId: session.session_id,
          paymentReference: session.payment_reference,
          status: session.status,
          displayCurrency: session.display_currency,
          payableDisplayAmount: Number(session.payable_display_amount),
          payableXOF: Number(session.payable_xof),
          chargeCurrency: session.charge_currency,
          chargeAmount: Number(session.charge_amount),
          createdOrderId: session.created_order_id || null
        }
      });
    }

    if (pathname === '/api/payments/saspay/verify' && method === 'POST') {
      if (!supabase) return jsonResponse({ error: 'Database unavailable' }, 503);
      const body: any = await request.json().catch(() => ({}));
      const cleanOrderId = body.orderId ? String(body.orderId).trim() : null;
      const cleanSessionId = body.sessionId ? String(body.sessionId).trim() : null;
      const cleanReference = body.reference ? String(body.reference).trim() : null;
      const cleanPaymentId = body.paymentId ? String(body.paymentId).trim() : null;

      if (!cleanOrderId && !cleanSessionId && !cleanReference && !cleanPaymentId) {
        return jsonResponse({ error: 'Order ID, session ID, reference, or payment ID is required.' }, 400);
      }

      const result = await verifyAndFinalizeSasPayOrder(supabase, env, {
        orderId: cleanOrderId,
        sessionId: cleanSessionId,
        reference: cleanReference,
        paymentId: cleanPaymentId
      });

      if (!result.session && !result.order) {
        return jsonResponse({ error: result.error || 'Order or checkout session not found.' }, 404);
      }

      return jsonResponse({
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
    }

    // --- Customer Order Retrieval, Tracking, Welcome Email & Privacy ---
    if (pathname === '/api/orders/track' && method === 'GET') {
      if (!supabase) return jsonResponse({ error: 'Order tracking unavailable' }, 503);
      const orderId = String(url.searchParams.get('orderId') || '').trim();
      const email = String(url.searchParams.get('email') || '').trim().toLowerCase();
      if (!orderId || !email) {
        return jsonResponse({ error: 'Order number and email address are required.' }, 400);
      }

      const order = await fetchOrderRecord(supabase, orderId);
      if (!order || order.customerEmail.toLowerCase() !== email) {
        return jsonResponse({ error: 'No matching order found for that order number and email.' }, 404);
      }
      return jsonResponse({ order });
    }

    if (pathname.startsWith('/api/orders/') && method === 'GET') {
      if (!supabase) return jsonResponse({ error: 'Order not found' }, 404);
      const orderId = decodeURIComponent(pathname.slice('/api/orders/'.length)).trim();
      const order = await fetchOrderRecord(supabase, orderId);
      if (!order) return jsonResponse({ error: 'Order not found' }, 404);
      return jsonResponse({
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
    }

    if (pathname === '/api/customer/orders' && method === 'GET') {
      if (!supabase) return jsonResponse({ error: 'Authentication required.' }, 401);
      const token = extractBearerToken(request);
      if (!token) return jsonResponse({ error: 'Authentication required.' }, 401);

      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data?.user?.email) {
        return jsonResponse({ error: 'Authentication required.' }, 401);
      }

      const { data: orderRows, error: ordErr } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('customer_email', data.user.email.toLowerCase())
        .order('created_at', { ascending: false });

      if (ordErr) {
        return jsonResponse({ error: redactSecretTokens(`Failed to load your orders: ${ordErr.message}`) }, 500);
      }
      return jsonResponse({ orders: (orderRows || []).map(mapOrderRow) });
    }

    if (pathname === '/api/customer/welcome-email' && method === 'POST') {
      if (!supabase) return jsonResponse({ error: 'Authentication required.' }, 401);
      const token = extractBearerToken(request);
      if (!token) return jsonResponse({ error: 'Authentication required.' }, 401);

      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data?.user?.email) {
        return jsonResponse({ error: 'Authentication required.' }, 401);
      }

      const body: any = await request.json().catch(() => ({}));
      const firstName =
        typeof body?.firstName === 'string' && body.firstName.trim()
          ? body.firstName.trim()
          : data.user.user_metadata?.first_name || '';
      const language = body?.language === 'fr' ? 'fr' : 'en';

      const emailRes = await sendTransactionalEmail(
        {
          to: data.user.email.toLowerCase(),
          type: 'registration',
          language,
          firstName
        },
        env
      );

      return jsonResponse({ sent: emailRes.sent, reason: emailRes.reason });
    }

    if (pathname === '/api/customer/delete-request' && method === 'POST') {
      if (!supabase) return jsonResponse({ error: 'Authentication required.' }, 401);
      const token = extractBearerToken(request);
      if (!token) return jsonResponse({ error: 'Authentication required.' }, 401);

      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data?.user?.id) {
        return jsonResponse({ error: 'Authentication required.' }, 401);
      }

      await supabase
        .from('profiles')
        .update({
          deletion_requested_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq('user_id', data.user.id);

      return jsonResponse({ success: true });
    }

    // --- Newsletter & Contact Forms ---
    if ((pathname === '/api/newsletter/subscribe' || pathname === '/api/newsletter') && method === 'POST') {
      const body: any = await request.json().catch(() => ({}));
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!email || !email.includes('@')) {
        return jsonResponse({ error: 'Invalid email address' }, 400);
      }
      if (supabase) {
        await supabase.from('newsletter_subscribers').upsert({ email }, { onConflict: 'email' });
      }
      return jsonResponse({ success: true, message: 'Successfully subscribed to the KILNIE newsletter.' });
    }

    if (pathname === '/api/contact' && method === 'POST') {
      const body: any = await request.json().catch(() => ({}));
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      const message = typeof body?.message === 'string' ? body.message.trim() : '';

      if (!name || !email.includes('@') || message.length < 5) {
        return jsonResponse({ error: 'Please provide your name, a valid email, and a message.' }, 400);
      }
      if (supabase) {
        const { error } = await supabase.from('contact_messages').insert({ name, email, message });
        if (error) {
          return jsonResponse({ error: redactSecretTokens(`Failed to store contact message: ${error.message}`) }, 500);
        }
      }
      return jsonResponse({ success: true, message: 'Your inquiry has been saved.' });
    }

    return jsonResponse({ error: 'API route not found' }, 404);
  } catch (err: any) {
    return jsonResponse({ error: redactSecretTokens(err?.message || 'Internal server error') }, 500);
  }
}
