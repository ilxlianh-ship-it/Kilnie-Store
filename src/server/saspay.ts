export type SasPayEnvironment = 'sandbox' | 'live';

export interface SasPayEnv {
  SASPAY_API_KEY?: string;
  SASPAY_API_BASE_URL?: string;
  SASPAY_WEBHOOK_SECRET?: string;
  SASPAY_ENVIRONMENT?: string;
}

const DEFAULT_SANDBOX_BASE_URL = 'https://sandbox-api.saspay.me/api/v1';
const DEFAULT_LIVE_BASE_URL = 'https://api.saspay.me/api/v1';
const WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS = 300; // 5 minutes per SasPay docs

function readEnv(key: keyof SasPayEnv, env?: SasPayEnv): string {
  let val = '';
  if (env && typeof env[key] === 'string') {
    val = String(env[key]);
  } else if (typeof process !== 'undefined' && process.env && typeof process.env[key] === 'string') {
    val = String(process.env[key]);
  }
  return val.trim().replace(/^["']|["']$/g, '').trim();
}

export function redactSecretTokens(input: string): string {
  return String(input || '')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/\b(sk_(?:test|live)_[A-Za-z0-9_-]+)\b/g, '[REDACTED_KEY]')
    .replace(/\b(whsec_[A-Za-z0-9_-]+)\b/g, '[REDACTED_SECRET]')
    .replace(/\b(re_[A-Za-z0-9_-]{12,})\b/g, '[REDACTED_RESEND_KEY]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_JWT]');
}

function isAllowedSasPayApiBaseUrl(rawUrl: string): boolean {
  try {
    const cleaned = String(rawUrl || '').trim().replace(/^["']|["']$/g, '').trim();
    const parsed = new URL(cleaned);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      (parsed.hostname === 'api.saspay.me' ||
        parsed.hostname === 'sandbox-api.saspay.me' ||
        parsed.hostname === 'saspay.me' ||
        parsed.hostname.endsWith('.saspay.me'))
    );
  } catch {
    return false;
  }
}

export function isAllowedSasPayCheckoutUrl(rawUrl: string): boolean {
  try {
    const cleaned = String(rawUrl || '').trim().replace(/^["']|["']$/g, '').trim();
    const parsed = new URL(cleaned);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'pay.saspay.me' ||
        parsed.hostname === 'sandbox-checkout.saspay.me' ||
        parsed.hostname.endsWith('.saspay.me'))
    );
  } catch {
    return false;
  }
}

export function getSasPayConfig(env?: SasPayEnv) {
  const rawEnv = readEnv('SASPAY_ENVIRONMENT', env).toLowerCase();
  const apiKey = readEnv('SASPAY_API_KEY', env);
  const webhookSecret = readEnv('SASPAY_WEBHOOK_SECRET', env);
  const rawBaseUrl = readEnv('SASPAY_API_BASE_URL', env).replace(/\/+$/, '');

  const isExplicitLive = rawEnv === 'live' || rawEnv === 'production';
  const environment: SasPayEnvironment = isExplicitLive ? 'live' : 'sandbox';

  const defaultBaseUrl = environment === 'live' ? DEFAULT_LIVE_BASE_URL : DEFAULT_SANDBOX_BASE_URL;
  let candidateBaseUrl = rawBaseUrl || defaultBaseUrl;
  if (candidateBaseUrl && !candidateBaseUrl.includes('/v1') && isAllowedSasPayApiBaseUrl(candidateBaseUrl)) {
    candidateBaseUrl = `${candidateBaseUrl}/api/v1`;
  }
  const validBaseUrl = isAllowedSasPayApiBaseUrl(candidateBaseUrl);
  const apiBaseUrl = validBaseUrl ? candidateBaseUrl : defaultBaseUrl;

  let configurationWarning: string | null = null;
  if (!validBaseUrl && rawBaseUrl) {
    configurationWarning = 'SASPAY_API_BASE_URL must point to https://sandbox-api.saspay.me/api/v1 or https://api.saspay.me/api/v1.';
  } else if (apiKey.startsWith('sk_test_') && apiBaseUrl.includes('://api.saspay.me')) {
    configurationWarning = 'Sandbox API key (sk_test_...) is paired with the live SasPay URL. Use https://sandbox-api.saspay.me/api/v1 for sandbox testing.';
  } else if (apiKey.startsWith('sk_live_') && apiBaseUrl.includes('sandbox-api.saspay.me')) {
    configurationWarning = 'Live API key (sk_live_...) is paired with the sandbox SasPay URL.';
  } else if (environment === 'sandbox' && apiBaseUrl.includes('://api.saspay.me')) {
    configurationWarning = 'SASPAY_ENVIRONMENT is sandbox, but SASPAY_API_BASE_URL points to the live SasPay API. Update SASPAY_API_BASE_URL to https://sandbox-api.saspay.me/api/v1.';
  }

  return {
    environment,
    apiKey,
    webhookSecret,
    apiBaseUrl,
    validBaseUrl,
    configurationWarning
  };
}

export function isSasPayConfigured(env?: SasPayEnv): boolean {
  const cfg = getSasPayConfig(env);
  return Boolean(cfg.apiKey && cfg.validBaseUrl && !cfg.configurationWarning);
}

export function getSasPayCapabilities(env?: SasPayEnv) {
  const cfg = getSasPayConfig(env);
  const configured = Boolean(cfg.apiKey);
  const webhookConfigured = Boolean(cfg.webhookSecret);
  const ready = isSasPayConfigured(env);

  let statusMessage = '';
  if (!configured) {
    statusMessage = 'SASPAY_API_KEY is not configured on the server yet.';
  } else if (cfg.configurationWarning) {
    statusMessage = cfg.configurationWarning;
  } else {
    statusMessage =
      cfg.environment === 'sandbox'
        ? 'SasPay Sandbox hosted checkout is active for testing (no real money charged).'
        : 'SasPay Live hosted checkout is active for international cards and Mobile Money.';
  }

  return {
    provider: 'saspay' as const,
    configured,
    environment: cfg.environment,
    apiBaseUrl: cfg.apiBaseUrl,
    webhookConfigured,
    supportedDisplayCurrencies: ['USD', 'EUR', 'GBP', 'XOF'] as ('USD' | 'EUR' | 'GBP' | 'XOF')[],
    supportedMethods: ['Visa', 'Mastercard', 'Mobile Money'],
    ready,
    configurationWarning: cfg.configurationWarning,
    statusMessage
  };
}

function buildSasPayHeaders(apiKey: string): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json'
  };
}

function extractErrorMessage(json: any, fallback: string): string {
  if (!json || typeof json !== 'object') return redactSecretTokens(fallback);
  if (typeof json.error?.message === 'string') return redactSecretTokens(json.error.message);
  if (typeof json.message === 'string') return redactSecretTokens(json.message);
  if (typeof json.detail === 'string') return redactSecretTokens(json.detail);
  if (json.error && typeof json.error === 'object') {
    const firstKey = Object.keys(json.error)[0];
    const firstVal = firstKey ? json.error[firstKey] : null;
    if (Array.isArray(firstVal) && firstVal[0]) {
      return redactSecretTokens(`${firstKey}: ${String(firstVal[0])}`);
    }
  }
  return redactSecretTokens(fallback);
}

export async function testSasPayConnection(env?: SasPayEnv): Promise<{
  configured: boolean;
  connected: boolean;
  environment: SasPayEnvironment;
  apiBaseUrl: string;
  webhookConfigured: boolean;
  error?: string;
}> {
  const cfg = getSasPayConfig(env);
  if (!cfg.apiKey) {
    return {
      configured: false,
      connected: false,
      environment: cfg.environment,
      apiBaseUrl: cfg.apiBaseUrl,
      webhookConfigured: Boolean(cfg.webhookSecret),
      error: 'SASPAY_API_KEY is not configured.'
    };
  }
  if (cfg.configurationWarning) {
    return {
      configured: true,
      connected: false,
      environment: cfg.environment,
      apiBaseUrl: cfg.apiBaseUrl,
      webhookConfigured: Boolean(cfg.webhookSecret),
      error: cfg.configurationWarning
    };
  }

  try {
    const res = await fetch(`${cfg.apiBaseUrl}/checkout-sessions/?limit=1`, {
      method: 'GET',
      headers: buildSasPayHeaders(cfg.apiKey)
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      return {
        configured: true,
        connected: true,
        environment: cfg.environment,
        apiBaseUrl: cfg.apiBaseUrl,
        webhookConfigured: Boolean(cfg.webhookSecret)
      };
    }
    return {
      configured: true,
      connected: false,
      environment: cfg.environment,
      apiBaseUrl: cfg.apiBaseUrl,
      webhookConfigured: Boolean(cfg.webhookSecret),
      error: extractErrorMessage(json, `SasPay API returned HTTP ${res.status}`)
    };
  } catch (err: any) {
    return {
      configured: true,
      connected: false,
      environment: cfg.environment,
      apiBaseUrl: cfg.apiBaseUrl,
      webhookConfigured: Boolean(cfg.webhookSecret),
      error: err?.message || 'Unable to connect to SasPay API.'
    };
  }
}

export interface SasPayCreateCheckoutParams {
  amount: string;
  currency: string;
  description: string;
  country?: string;
  customerEmail: string;
  customerName: string;
  customerPhone?: string;
  returnUrl: string;
  metadata?: Record<string, any>;
}

export async function createSasPayCheckoutSession(
  params: SasPayCreateCheckoutParams,
  env?: SasPayEnv
): Promise<{
  ok: boolean;
  saspaySessionId?: string;
  checkoutUrl?: string;
  slug?: string;
  status?: string;
  raw?: any;
  error?: string;
}> {
  const cfg = getSasPayConfig(env);
  if (!cfg.apiKey) {
    return { ok: false, error: 'SASPAY_API_KEY is not configured.' };
  }
  if (cfg.configurationWarning) {
    return { ok: false, error: cfg.configurationWarning };
  }

  const body: Record<string, any> = {
    amount: params.amount,
    currency: params.currency,
    description: params.description,
    customer_email: params.customerEmail,
    customer_name: params.customerName || 'KILNIE Customer',
    return_url: params.returnUrl
  };

  if (params.country && params.country.length === 2) {
    body.country = params.country.toUpperCase();
  }
  if (params.customerPhone) {
    body.customer_phone = params.customerPhone;
  }
  if (params.metadata) {
    body.metadata = params.metadata;
  }

  try {
    const res = await fetch(`${cfg.apiBaseUrl}/checkout-sessions/`, {
      method: 'POST',
      headers: buildSasPayHeaders(cfg.apiKey),
      body: JSON.stringify(body)
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.success === false) {
      return {
        ok: false,
        raw: json,
        error: extractErrorMessage(json, `SasPay checkout creation failed (HTTP ${res.status})`)
      };
    }

    const payload = json?.data ?? json;
    const saspaySessionId = payload?.id ? String(payload.id).trim() : '';
    const checkoutUrl = payload?.checkout_url ? String(payload.checkout_url).trim() : '';

    if (!saspaySessionId || !checkoutUrl || !isAllowedSasPayCheckoutUrl(checkoutUrl)) {
      return {
        ok: false,
        raw: json,
        error: 'SasPay returned an invalid or missing checkout_url.'
      };
    }

    return {
      ok: true,
      saspaySessionId,
      checkoutUrl,
      slug: payload?.slug ? String(payload.slug) : undefined,
      status: payload?.status ? String(payload.status) : 'PENDING',
      raw: json
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Unable to connect to SasPay checkout service.'
    };
  }
}

export function formatSasPayAmount(amount: number, currency: string): string {
  const cleanCurrency = String(currency || 'USD').trim().toUpperCase();
  if (cleanCurrency === 'XOF') {
    return String(Math.round(amount));
  }
  return Number(amount).toFixed(2);
}

export async function getSasPayCheckoutSessionStatus(
  saspaySessionId: string,
  env?: SasPayEnv
): Promise<{
  ok: boolean;
  sessionStatus: 'PENDING' | 'PAID' | 'CANCELLED' | 'EXPIRED' | string;
  transactionId: string | null;
  transactionStatus: string | null;
  transactionReference: string | null;
  metadata?: Record<string, any> | null;
  raw?: any;
  error?: string;
}> {
  const cfg = getSasPayConfig(env);
  if (!cfg.apiKey) {
    return {
      ok: false,
      sessionStatus: 'PENDING',
      transactionId: null,
      transactionStatus: null,
      transactionReference: null,
      error: 'SASPAY_API_KEY is not configured.'
    };
  }

  try {
    const res = await fetch(
      `${cfg.apiBaseUrl}/checkout-sessions/${encodeURIComponent(saspaySessionId)}/status/`,
      {
        method: 'GET',
        headers: buildSasPayHeaders(cfg.apiKey)
      }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.success === false) {
      return {
        ok: false,
        sessionStatus: 'PENDING',
        transactionId: null,
        transactionStatus: null,
        transactionReference: null,
        raw: json,
        error: extractErrorMessage(json, `SasPay session status failed (HTTP ${res.status})`)
      };
    }

    const payload = json?.data ?? json;
    let transactionId = payload?.transaction_id
      ? String(payload.transaction_id).trim()
      : typeof payload?.transaction === 'string'
      ? payload.transaction.trim()
      : payload?.transaction?.id
      ? String(payload.transaction.id).trim()
      : null;
    let metadata: Record<string, any> | null =
      payload?.metadata && typeof payload.metadata === 'object' ? payload.metadata : null;

    // If session detail is needed to resolve transaction UUID when status is terminal or missing transaction_id
    if (!transactionId) {
      const detailRes = await fetch(
        `${cfg.apiBaseUrl}/checkout-sessions/${encodeURIComponent(saspaySessionId)}/`,
        {
          method: 'GET',
          headers: buildSasPayHeaders(cfg.apiKey)
        }
      );
      const detailJson = await detailRes.json().catch(() => null);
      const detailPayload = detailJson?.data ?? detailJson;
      if (detailPayload?.transaction) {
        transactionId =
          typeof detailPayload.transaction === 'string'
            ? detailPayload.transaction
            : detailPayload.transaction?.id
            ? String(detailPayload.transaction.id)
            : null;
      }
      if (detailPayload?.metadata && typeof detailPayload.metadata === 'object') {
        metadata = detailPayload.metadata;
      }
    }

    return {
      ok: true,
      sessionStatus: String(payload?.status || 'PENDING').toUpperCase(),
      transactionId,
      transactionStatus: payload?.transaction_status ? String(payload.transaction_status).toUpperCase() : null,
      transactionReference: payload?.transaction_reference ? String(payload.transaction_reference) : null,
      metadata,
      raw: json
    };
  } catch (err: any) {
    return {
      ok: false,
      sessionStatus: 'PENDING',
      transactionId: null,
      transactionStatus: null,
      transactionReference: null,
      error: err?.message || 'Failed to check SasPay checkout session status.'
    };
  }
}

export async function verifySasPayPayment(
  paymentId: string,
  env?: SasPayEnv
): Promise<{
  verified: boolean;
  status: 'paid' | 'pending' | 'failed' | 'cancelled';
  rawStatus: string;
  paymentId: string;
  reference?: string | null;
  externalReference?: string | null;
  amount?: number;
  currency?: string | null;
  metadata?: Record<string, any> | null;
  raw?: any;
  error?: string;
}> {
  const cfg = getSasPayConfig(env);
  if (!cfg.apiKey) {
    return {
      verified: false,
      status: 'pending',
      rawStatus: 'UNCONFIGURED',
      paymentId,
      error: 'SASPAY_API_KEY is not configured.'
    };
  }

  try {
    const res = await fetch(
      `${cfg.apiBaseUrl}/payments/${encodeURIComponent(paymentId)}/verify/`,
      {
        method: 'GET',
        headers: buildSasPayHeaders(cfg.apiKey)
      }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.success === false) {
      return {
        verified: false,
        status: 'pending',
        rawStatus: `HTTP_${res.status}`,
        paymentId,
        raw: json,
        error: extractErrorMessage(json, `SasPay payment verification failed (HTTP ${res.status})`)
      };
    }

    const payload = json?.data ?? json;
    const rawStatus = String(payload?.status || 'PENDING').toUpperCase().trim();
    const amountCandidate = Number(payload?.requested_amount ?? payload?.net_amount ?? payload?.amount ?? 0);
    const currency = payload?.currency ? String(payload.currency).toUpperCase() : null;

    const status: 'paid' | 'pending' | 'failed' | 'cancelled' =
      rawStatus === 'SUCCESS' || rawStatus === 'PAID' || rawStatus === 'SUCCEEDED'
        ? 'paid'
        : rawStatus === 'CANCELLED' || rawStatus === 'CANCELED'
        ? 'cancelled'
        : rawStatus === 'FAILED' || rawStatus === 'EXPIRED'
        ? 'failed'
        : 'pending';

    return {
      verified: status === 'paid',
      status,
      rawStatus,
      paymentId: payload?.id ? String(payload.id) : paymentId,
      reference: payload?.reference ? String(payload.reference) : null,
      externalReference: payload?.external_reference ? String(payload.external_reference) : null,
      amount: Number.isFinite(amountCandidate) ? amountCandidate : undefined,
      currency,
      metadata: payload?.metadata && typeof payload.metadata === 'object' ? payload.metadata : null,
      raw: json
    };
  } catch (err: any) {
    return {
      verified: false,
      status: 'pending',
      rawStatus: 'NETWORK_ERROR',
      paymentId,
      error: err?.message || 'Unable to verify payment with SasPay.'
    };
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

/**
 * Verifies SasPay Webhook HMAC-SHA256 signature & 5-minute timestamp window
 * per official SasPay documentation: signedPayload = `${timestamp}.${rawBody}`
 * Uses Web Crypto API (`crypto.subtle`) for Node 20+ & Cloudflare Workers compatibility.
 */
export async function verifySasPayWebhookSignature(
  params: {
    rawBody: string;
    signatureHeader?: string | null;
    timestampHeader?: string | null;
  },
  env?: SasPayEnv
): Promise<{ valid: boolean; reason?: string; timestamp?: number }> {
  const cfg = getSasPayConfig(env);

  let payload: any = {};
  try {
    payload = JSON.parse(params.rawBody);
  } catch {
    payload = { raw: params.rawBody };
  }

  const eventType = String(payload?.event || payload?.type || '').trim().toLowerCase();
  const isTestOrPing =
    !eventType ||
    eventType === 'webhook.test' ||
    eventType === 'ping' ||
    eventType === 'test' ||
    payload?.test === true ||
    payload?.ping === true;

  if (!cfg.webhookSecret || isTestOrPing) {
    return { valid: true };
  }

  const signature = String(params.signatureHeader || '').trim().toLowerCase();
  const timestampStr = String(params.timestampHeader || '').trim();

  if (!signature || !timestampStr) {
    return { valid: false, reason: 'Missing X-Webhook-Signature or X-Webhook-Timestamp header.' };
  }

  if (!/^[a-f0-9]{64}$/.test(signature)) {
    return { valid: false, reason: 'Invalid webhook signature format.' };
  }

  const timestamp = Number(timestampStr);
  if (!Number.isInteger(timestamp) || timestamp <= 0) {
    return { valid: false, reason: 'Invalid X-Webhook-Timestamp value.' };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestamp) > WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS) {
    return { valid: false, reason: 'Webhook timestamp outside 5-minute tolerance window.' };
  }

  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(cfg.webhookSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signedPayload = `${timestampStr}.${params.rawBody}`;
  const macBuffer = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(signedPayload));
  const expectedHex = toHexLower(macBuffer);

  if (!timingSafeEqualAscii(signature, expectedHex)) {
    return { valid: false, reason: 'Webhook HMAC signature mismatch.' };
  }

  return { valid: true, timestamp };
}
