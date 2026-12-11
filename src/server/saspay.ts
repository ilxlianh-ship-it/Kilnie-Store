import crypto from 'crypto';

function getSasPayConfig() {
  return {
    apiKey: (process.env.SASPAY_API_KEY || '').trim(),
    webhookSecret: (process.env.SASPAY_WEBHOOK_SECRET || '').trim(),
    baseUrl: ((process.env.SASPAY_API_BASE_URL || '').trim() || 'https://api.saspay.io/v1').replace(/\/$/, '')
  };
}

export function isSasPayConfigured(): boolean {
  return Boolean(getSasPayConfig().apiKey);
}

export interface SasPayInitParams {
  orderId: string;
  amount: number;
  currency: string;
  customerEmail: string;
  customerName: string;
  callbackUrl: string;
  cancelUrl: string;
  metadata?: Record<string, any>;
}

export async function initializeSasPayPayment(params: SasPayInitParams): Promise<{
  ok: boolean;
  paymentReference?: string;
  checkoutUrl?: string;
  raw?: any;
  error?: string;
}> {
  const { apiKey, baseUrl } = getSasPayConfig();
  if (!apiKey) {
    return {
      ok: false,
      error: 'SASPAY_API_KEY is not configured. Live payment gateway initialization is disabled.'
    };
  }

  try {
    const res = await fetch(`${baseUrl}/payments/initialize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        reference: params.orderId,
        amount: params.amount,
        currency: params.currency,
        customer_email: params.customerEmail,
        customer_name: params.customerName,
        callback_url: params.callbackUrl,
        cancel_url: params.cancelUrl,
        metadata: params.metadata || { orderId: params.orderId }
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        raw: data,
        error: data?.message || data?.error || `SasPay initialization failed (${res.status})`
      };
    }

    const checkoutUrl =
      data?.data?.checkout_url ||
      data?.data?.authorization_url ||
      data?.checkout_url ||
      data?.payment_url;
    const paymentReference =
      data?.data?.reference ||
      data?.reference ||
      data?.payment_reference ||
      params.orderId;

    if (!checkoutUrl) {
      return {
        ok: false,
        raw: data,
        error: 'SasPay did not return a payment checkout URL.'
      };
    }

    return {
      ok: true,
      paymentReference: String(paymentReference),
      checkoutUrl: String(checkoutUrl),
      raw: data
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Unable to connect to SasPay gateway.'
    };
  }
}

export async function verifySasPayPayment(reference: string): Promise<{
  verified: boolean;
  status: 'paid' | 'pending' | 'failed' | 'cancelled';
  amount?: number;
  currency?: string;
  raw?: any;
  error?: string;
}> {
  const { apiKey, baseUrl } = getSasPayConfig();
  if (!apiKey) {
    return {
      verified: false,
      status: 'pending',
      error: 'SASPAY_API_KEY is not configured.'
    };
  }

  try {
    const res = await fetch(`${baseUrl}/payments/verify/${encodeURIComponent(reference)}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        verified: false,
        status: 'pending',
        raw: data,
        error: data?.message || `SasPay verify returned ${res.status}`
      };
    }

    const rawStatus = String(
      data?.data?.status || data?.status || ''
    ).toLowerCase();

    if (['paid', 'success', 'succeeded', 'completed'].includes(rawStatus)) {
      return {
        verified: true,
        status: 'paid',
        amount: Number(data?.data?.amount ?? data?.amount),
        currency: data?.data?.currency || data?.currency,
        raw: data
      };
    }

    if (['cancelled', 'canceled'].includes(rawStatus)) {
      return { verified: false, status: 'cancelled', raw: data };
    }

    if (['failed', 'declined', 'error', 'expired'].includes(rawStatus)) {
      return { verified: false, status: 'failed', raw: data };
    }

    return { verified: false, status: 'pending', raw: data };
  } catch (err: any) {
    return {
      verified: false,
      status: 'pending',
      error: err?.message || 'Failed to verify payment with SasPay.'
    };
  }
}

export function verifySasPayWebhookSignature(rawBody: string, signatureHeader: string | undefined): boolean {
  const { webhookSecret } = getSasPayConfig();
  if (!webhookSecret || !signatureHeader) return false;

  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  const cleanedHeader = signatureHeader.replace(/^sha256=/i, '').trim();
  const a = Buffer.from(cleanedHeader, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
