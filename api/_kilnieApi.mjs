// src/server/fxRates.ts
var FALLBACK_RATES = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  XOF: 605
};
var cachedRates = null;
var lastFetchAttemptMs = 0;
var CACHE_TTL_MS = 6 * 60 * 60 * 1e3;
async function getExchangeRates() {
  const now = Date.now();
  if (cachedRates && now - lastFetchAttemptMs < CACHE_TTL_MS && cachedRates.source === "live") {
    return cachedRates;
  }
  lastFetchAttemptMs = now;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5e3);
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: controller.signal
    });
    clearTimeout(timeout);
    if (res.ok) {
      const json = await res.json();
      const raw = json?.rates || {};
      const eur = Number(raw.EUR);
      const gbp = Number(raw.GBP);
      const xof = Number(raw.XOF);
      if (Number.isFinite(eur) && eur > 0 && Number.isFinite(gbp) && gbp > 0 && Number.isFinite(xof) && xof > 0) {
        cachedRates = {
          base: "USD",
          rates: {
            USD: 1,
            EUR: eur,
            GBP: gbp,
            XOF: xof
          },
          source: "live",
          updatedAt: json.time_last_update_utc || (/* @__PURE__ */ new Date()).toISOString()
        };
        return cachedRates;
      }
    }
  } catch {
  }
  if (cachedRates) {
    return cachedRates;
  }
  return {
    base: "USD",
    rates: { ...FALLBACK_RATES },
    source: "fallback",
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// src/server/saspay.ts
var DEFAULT_SANDBOX_BASE_URL = "https://sandbox-api.saspay.me/api/v1";
var DEFAULT_LIVE_BASE_URL = "https://api.saspay.me/api/v1";
var WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS = 300;
function readEnv(key, env) {
  let val = "";
  if (env && typeof env[key] === "string") {
    val = String(env[key]);
  } else if (typeof process !== "undefined" && process.env && typeof process.env[key] === "string") {
    val = String(process.env[key]);
  }
  return val.trim().replace(/^["']|["']$/g, "").trim();
}
function redactSecretTokens(input) {
  return String(input || "").replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]").replace(/\b(sk_(?:test|live)_[A-Za-z0-9_-]+)\b/g, "[REDACTED_KEY]").replace(/\b(whsec_[A-Za-z0-9_-]+)\b/g, "[REDACTED_SECRET]").replace(/\b(re_[A-Za-z0-9_-]{12,})\b/g, "[REDACTED_RESEND_KEY]").replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[REDACTED_JWT]");
}
function isAllowedSasPayApiBaseUrl(rawUrl) {
  try {
    const cleaned = String(rawUrl || "").trim().replace(/^["']|["']$/g, "").trim();
    const parsed = new URL(cleaned);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && (parsed.hostname === "api.saspay.me" || parsed.hostname === "sandbox-api.saspay.me" || parsed.hostname === "saspay.me" || parsed.hostname.endsWith(".saspay.me"));
  } catch {
    return false;
  }
}
function isAllowedSasPayCheckoutUrl(rawUrl) {
  try {
    const cleaned = String(rawUrl || "").trim().replace(/^["']|["']$/g, "").trim();
    const parsed = new URL(cleaned);
    return parsed.protocol === "https:" && (parsed.hostname === "pay.saspay.me" || parsed.hostname === "sandbox-checkout.saspay.me" || parsed.hostname.endsWith(".saspay.me"));
  } catch {
    return false;
  }
}
function getSasPayConfig(env) {
  const rawEnv = readEnv("SASPAY_ENVIRONMENT", env).toLowerCase();
  const apiKey = readEnv("SASPAY_API_KEY", env);
  const webhookSecret = readEnv("SASPAY_WEBHOOK_SECRET", env);
  const rawBaseUrl = readEnv("SASPAY_API_BASE_URL", env).replace(/\/+$/, "");
  const isExplicitLive = rawEnv === "live" || rawEnv === "production";
  const environment = isExplicitLive ? "live" : "sandbox";
  const defaultBaseUrl = environment === "live" ? DEFAULT_LIVE_BASE_URL : DEFAULT_SANDBOX_BASE_URL;
  let candidateBaseUrl = rawBaseUrl || defaultBaseUrl;
  if (candidateBaseUrl && !candidateBaseUrl.includes("/v1") && isAllowedSasPayApiBaseUrl(candidateBaseUrl)) {
    candidateBaseUrl = `${candidateBaseUrl}/api/v1`;
  }
  const validBaseUrl = isAllowedSasPayApiBaseUrl(candidateBaseUrl);
  const apiBaseUrl = validBaseUrl ? candidateBaseUrl : defaultBaseUrl;
  let configurationWarning = null;
  if (!validBaseUrl && rawBaseUrl) {
    configurationWarning = "SASPAY_API_BASE_URL must point to https://sandbox-api.saspay.me/api/v1 or https://api.saspay.me/api/v1.";
  } else if (apiKey.startsWith("sk_test_") && apiBaseUrl.includes("://api.saspay.me")) {
    configurationWarning = "Sandbox API key (sk_test_...) is paired with the live SasPay URL. Use https://sandbox-api.saspay.me/api/v1 for sandbox testing.";
  } else if (apiKey.startsWith("sk_live_") && apiBaseUrl.includes("sandbox-api.saspay.me")) {
    configurationWarning = "Live API key (sk_live_...) is paired with the sandbox SasPay URL.";
  } else if (environment === "sandbox" && apiBaseUrl.includes("://api.saspay.me")) {
    configurationWarning = "SASPAY_ENVIRONMENT is sandbox, but SASPAY_API_BASE_URL points to the live SasPay API. Update SASPAY_API_BASE_URL to https://sandbox-api.saspay.me/api/v1.";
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
function isSasPayConfigured(env) {
  const cfg = getSasPayConfig(env);
  return Boolean(cfg.apiKey && cfg.validBaseUrl && !cfg.configurationWarning);
}
function getSasPayCapabilities(env) {
  const cfg = getSasPayConfig(env);
  const configured = Boolean(cfg.apiKey);
  const webhookConfigured = Boolean(cfg.webhookSecret);
  const ready = isSasPayConfigured(env);
  let statusMessage = "";
  if (!configured) {
    statusMessage = "SASPAY_API_KEY is not configured on the server yet.";
  } else if (cfg.configurationWarning) {
    statusMessage = cfg.configurationWarning;
  } else {
    statusMessage = cfg.environment === "sandbox" ? "SasPay Sandbox hosted checkout is active for testing (no real money charged)." : "SasPay Live hosted checkout is active for international cards and Mobile Money.";
  }
  return {
    provider: "saspay",
    configured,
    environment: cfg.environment,
    apiBaseUrl: cfg.apiBaseUrl,
    webhookConfigured,
    supportedDisplayCurrencies: ["USD", "EUR", "GBP", "XOF"],
    supportedMethods: ["Visa", "Mastercard", "Mobile Money"],
    ready,
    configurationWarning: cfg.configurationWarning,
    statusMessage
  };
}
function buildSasPayHeaders(apiKey) {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    Accept: "application/json"
  };
}
function extractErrorMessage(json, fallback) {
  if (!json || typeof json !== "object") return redactSecretTokens(fallback);
  if (typeof json.error?.message === "string") return redactSecretTokens(json.error.message);
  if (typeof json.message === "string") return redactSecretTokens(json.message);
  if (typeof json.detail === "string") return redactSecretTokens(json.detail);
  if (json.error && typeof json.error === "object") {
    const firstKey = Object.keys(json.error)[0];
    const firstVal = firstKey ? json.error[firstKey] : null;
    if (Array.isArray(firstVal) && firstVal[0]) {
      return redactSecretTokens(`${firstKey}: ${String(firstVal[0])}`);
    }
  }
  return redactSecretTokens(fallback);
}
async function testSasPayConnection(env) {
  const cfg = getSasPayConfig(env);
  if (!cfg.apiKey) {
    return {
      configured: false,
      connected: false,
      environment: cfg.environment,
      apiBaseUrl: cfg.apiBaseUrl,
      webhookConfigured: Boolean(cfg.webhookSecret),
      error: "SASPAY_API_KEY is not configured."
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
      method: "GET",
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
  } catch (err) {
    return {
      configured: true,
      connected: false,
      environment: cfg.environment,
      apiBaseUrl: cfg.apiBaseUrl,
      webhookConfigured: Boolean(cfg.webhookSecret),
      error: err?.message || "Unable to connect to SasPay API."
    };
  }
}
async function createSasPayCheckoutSession(params, env) {
  const cfg = getSasPayConfig(env);
  if (!cfg.apiKey) {
    return { ok: false, error: "SASPAY_API_KEY is not configured." };
  }
  if (cfg.configurationWarning) {
    return { ok: false, error: cfg.configurationWarning };
  }
  const body = {
    amount: params.amount,
    currency: params.currency,
    description: params.description,
    customer_email: params.customerEmail,
    customer_name: params.customerName || "KILNIE Customer",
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
      method: "POST",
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
    const saspaySessionId = payload?.id ? String(payload.id).trim() : "";
    const checkoutUrl = payload?.checkout_url ? String(payload.checkout_url).trim() : "";
    if (!saspaySessionId || !checkoutUrl || !isAllowedSasPayCheckoutUrl(checkoutUrl)) {
      return {
        ok: false,
        raw: json,
        error: "SasPay returned an invalid or missing checkout_url."
      };
    }
    return {
      ok: true,
      saspaySessionId,
      checkoutUrl,
      slug: payload?.slug ? String(payload.slug) : void 0,
      status: payload?.status ? String(payload.status) : "PENDING",
      raw: json
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Unable to connect to SasPay checkout service."
    };
  }
}
function formatSasPayAmount(amount, currency) {
  const cleanCurrency = String(currency || "USD").trim().toUpperCase();
  if (cleanCurrency === "XOF") {
    return String(Math.round(amount));
  }
  return Number(amount).toFixed(2);
}
async function getSasPayCheckoutSessionStatus(saspaySessionId, env) {
  const cfg = getSasPayConfig(env);
  if (!cfg.apiKey) {
    return {
      ok: false,
      sessionStatus: "PENDING",
      transactionId: null,
      transactionStatus: null,
      transactionReference: null,
      error: "SASPAY_API_KEY is not configured."
    };
  }
  try {
    const res = await fetch(
      `${cfg.apiBaseUrl}/checkout-sessions/${encodeURIComponent(saspaySessionId)}/status/`,
      {
        method: "GET",
        headers: buildSasPayHeaders(cfg.apiKey)
      }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.success === false) {
      return {
        ok: false,
        sessionStatus: "PENDING",
        transactionId: null,
        transactionStatus: null,
        transactionReference: null,
        raw: json,
        error: extractErrorMessage(json, `SasPay session status failed (HTTP ${res.status})`)
      };
    }
    const payload = json?.data ?? json;
    let transactionId = payload?.transaction_id ? String(payload.transaction_id).trim() : typeof payload?.transaction === "string" ? payload.transaction.trim() : payload?.transaction?.id ? String(payload.transaction.id).trim() : null;
    let metadata = payload?.metadata && typeof payload.metadata === "object" ? payload.metadata : null;
    if (!transactionId) {
      const detailRes = await fetch(
        `${cfg.apiBaseUrl}/checkout-sessions/${encodeURIComponent(saspaySessionId)}/`,
        {
          method: "GET",
          headers: buildSasPayHeaders(cfg.apiKey)
        }
      );
      const detailJson = await detailRes.json().catch(() => null);
      const detailPayload = detailJson?.data ?? detailJson;
      if (detailPayload?.transaction) {
        transactionId = typeof detailPayload.transaction === "string" ? detailPayload.transaction : detailPayload.transaction?.id ? String(detailPayload.transaction.id) : null;
      }
      if (detailPayload?.metadata && typeof detailPayload.metadata === "object") {
        metadata = detailPayload.metadata;
      }
    }
    return {
      ok: true,
      sessionStatus: String(payload?.status || "PENDING").toUpperCase(),
      transactionId,
      transactionStatus: payload?.transaction_status ? String(payload.transaction_status).toUpperCase() : null,
      transactionReference: payload?.transaction_reference ? String(payload.transaction_reference) : null,
      metadata,
      raw: json
    };
  } catch (err) {
    return {
      ok: false,
      sessionStatus: "PENDING",
      transactionId: null,
      transactionStatus: null,
      transactionReference: null,
      error: err?.message || "Failed to check SasPay checkout session status."
    };
  }
}
async function verifySasPayPayment(paymentId, env) {
  const cfg = getSasPayConfig(env);
  if (!cfg.apiKey) {
    return {
      verified: false,
      status: "pending",
      rawStatus: "UNCONFIGURED",
      paymentId,
      error: "SASPAY_API_KEY is not configured."
    };
  }
  try {
    const res = await fetch(
      `${cfg.apiBaseUrl}/payments/${encodeURIComponent(paymentId)}/verify/`,
      {
        method: "GET",
        headers: buildSasPayHeaders(cfg.apiKey)
      }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.success === false) {
      return {
        verified: false,
        status: "pending",
        rawStatus: `HTTP_${res.status}`,
        paymentId,
        raw: json,
        error: extractErrorMessage(json, `SasPay payment verification failed (HTTP ${res.status})`)
      };
    }
    const payload = json?.data ?? json;
    const rawStatus = String(payload?.status || "PENDING").toUpperCase().trim();
    const amountCandidate = Number(payload?.requested_amount ?? payload?.net_amount ?? payload?.amount ?? 0);
    const currency = payload?.currency ? String(payload.currency).toUpperCase() : null;
    const status = rawStatus === "SUCCESS" || rawStatus === "PAID" || rawStatus === "SUCCEEDED" ? "paid" : rawStatus === "CANCELLED" || rawStatus === "CANCELED" ? "cancelled" : rawStatus === "FAILED" || rawStatus === "EXPIRED" ? "failed" : "pending";
    return {
      verified: status === "paid",
      status,
      rawStatus,
      paymentId: payload?.id ? String(payload.id) : paymentId,
      reference: payload?.reference ? String(payload.reference) : null,
      externalReference: payload?.external_reference ? String(payload.external_reference) : null,
      amount: Number.isFinite(amountCandidate) ? amountCandidate : void 0,
      currency,
      metadata: payload?.metadata && typeof payload.metadata === "object" ? payload.metadata : null,
      raw: json
    };
  } catch (err) {
    return {
      verified: false,
      status: "pending",
      rawStatus: "NETWORK_ERROR",
      paymentId,
      error: err?.message || "Unable to verify payment with SasPay."
    };
  }
}
function toHexLower(bytes) {
  return Array.from(new Uint8Array(bytes)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function timingSafeEqualAscii(a, b) {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
async function verifySasPayWebhookSignature(params, env) {
  const cfg = getSasPayConfig(env);
  let payload = {};
  try {
    payload = JSON.parse(params.rawBody);
  } catch {
    payload = { raw: params.rawBody };
  }
  const eventType = String(payload?.event || payload?.type || "").trim().toLowerCase();
  const isTestOrPing = !eventType || eventType === "webhook.test" || eventType === "ping" || eventType === "test" || payload?.test === true || payload?.ping === true;
  if (!cfg.webhookSecret || isTestOrPing) {
    return { valid: true };
  }
  const signature = String(params.signatureHeader || "").trim().toLowerCase();
  const timestampStr = String(params.timestampHeader || "").trim();
  if (!signature || !timestampStr) {
    return { valid: false, reason: "Missing X-Webhook-Signature or X-Webhook-Timestamp header." };
  }
  if (!/^[a-f0-9]{64}$/.test(signature)) {
    return { valid: false, reason: "Invalid webhook signature format." };
  }
  const timestamp = Number(timestampStr);
  if (!Number.isInteger(timestamp) || timestamp <= 0) {
    return { valid: false, reason: "Invalid X-Webhook-Timestamp value." };
  }
  const nowSeconds = Math.floor(Date.now() / 1e3);
  if (Math.abs(nowSeconds - timestamp) > WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS) {
    return { valid: false, reason: "Webhook timestamp outside 5-minute tolerance window." };
  }
  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    encoder.encode(cfg.webhookSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signedPayload = `${timestampStr}.${params.rawBody}`;
  const macBuffer = await globalThis.crypto.subtle.sign("HMAC", key, encoder.encode(signedPayload));
  const expectedHex = toHexLower(macBuffer);
  if (!timingSafeEqualAscii(signature, expectedHex)) {
    return { valid: false, reason: "Webhook HMAC signature mismatch." };
  }
  return { valid: true, timestamp };
}

// src/server/printful.ts
function readPrintfulEnv(key, env) {
  if (env && typeof env[key] === "string") {
    return String(env[key]).trim();
  }
  if (typeof process !== "undefined" && process.env && typeof process.env[key] === "string") {
    return String(process.env[key]).trim();
  }
  return "";
}
function getPrintfulConfig(env) {
  return {
    apiKey: readPrintfulEnv("PRINTFUL_API_KEY", env),
    storeId: readPrintfulEnv("PRINTFUL_STORE_ID", env),
    webhookSecret: readPrintfulEnv("PRINTFUL_WEBHOOK_SECRET", env)
  };
}
function buildPrintfulHeaders(env) {
  const { apiKey, storeId } = getPrintfulConfig(env);
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json"
  };
  if (storeId) {
    headers["X-PF-Store-Id"] = storeId;
  }
  return headers;
}
function isPrintfulConfigured(env) {
  return Boolean(getPrintfulConfig(env).apiKey);
}
async function testPrintfulConnection(env) {
  const { apiKey, storeId: configuredStoreId } = getPrintfulConfig(env);
  if (!apiKey) {
    return {
      apiKeyConfigured: false,
      connected: false,
      error: "PRINTFUL_API_KEY is not configured."
    };
  }
  let headers = buildPrintfulHeaders(env);
  let resolvedStoreId;
  let resolvedStoreName;
  let availableStores = [];
  let isConnected = false;
  let generalError;
  try {
    const res = await fetch("https://api.printful.com/store", { headers });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.result) {
      resolvedStoreName = data.result.name;
      resolvedStoreId = data.result.id;
      isConnected = true;
    }
    const storesRes = await fetch("https://api.printful.com/stores", { headers });
    const storesData = await storesRes.json().catch(() => ({}));
    if (storesRes.ok && Array.isArray(storesData?.result)) {
      availableStores = storesData.result.map((s) => ({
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
  } catch (err) {
    return {
      apiKeyConfigured: true,
      connected: false,
      error: err.message || "Unable to reach Printful API."
    };
  }
  if (!isConnected) {
    return {
      apiKeyConfigured: true,
      connected: false,
      error: generalError || "Failed to authenticate with Printful API."
    };
  }
  let storeIdMatches = true;
  if (configuredStoreId && availableStores.length > 0) {
    storeIdMatches = availableStores.some((s) => String(s.id) === String(configuredStoreId));
  }
  if (resolvedStoreId && !configuredStoreId) {
    headers = { ...headers, "X-PF-Store-Id": String(resolvedStoreId) };
  }
  let hasSyncProductsPermission = false;
  let syncProductsError;
  let totalProductsCount = 0;
  try {
    const prodRes = await fetch("https://api.printful.com/store/products?limit=1", { headers });
    const prodJson = await prodRes.json().catch(() => ({}));
    if (prodRes.ok) {
      hasSyncProductsPermission = true;
      totalProductsCount = Number(prodJson.paging?.total || (Array.isArray(prodJson.result) ? prodJson.result.length : 0));
    } else {
      hasSyncProductsPermission = false;
      syncProductsError = prodJson?.error?.message || `HTTP ${prodRes.status} on /store/products`;
    }
  } catch (pErr) {
    hasSyncProductsPermission = false;
    syncProductsError = pErr.message;
  }
  let hasWebhooksPermission = false;
  let webhooksError;
  let webhookRegistered = false;
  let webhookUrl;
  let webhookEvents = [];
  try {
    const whRes = await fetch("https://api.printful.com/webhooks", { headers });
    const whJson = await whRes.json().catch(() => ({}));
    if (whRes.ok) {
      hasWebhooksPermission = true;
      if (whJson?.result?.url) {
        webhookUrl = whJson.result.url;
        webhookEvents = Array.isArray(whJson.result.types) ? whJson.result.types : [];
        webhookRegistered = Boolean(webhookUrl && webhookEvents.includes("product_synced"));
      }
    } else {
      hasWebhooksPermission = false;
      webhooksError = whJson?.error?.message || `HTTP ${whRes.status} on /webhooks`;
    }
  } catch (wErr) {
    hasWebhooksPermission = false;
    webhooksError = wErr.message;
  }
  return {
    apiKeyConfigured: true,
    connected: true,
    storeName: resolvedStoreName,
    storeId: resolvedStoreId,
    configuredStoreId: configuredStoreId || void 0,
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
    error: !hasSyncProductsPermission && syncProductsError ? `sync_products permission: ${syncProductsError}` : void 0
  };
}
async function registerPrintfulWebhook(webhookUrl, env) {
  const { apiKey } = getPrintfulConfig(env);
  if (!apiKey) return { ok: false, error: "PRINTFUL_API_KEY is not configured." };
  const headers = buildPrintfulHeaders(env);
  try {
    const res = await fetch("https://api.printful.com/webhooks", {
      method: "POST",
      headers,
      body: JSON.stringify({
        url: webhookUrl,
        types: [
          "product_synced",
          "product_updated",
          "product_deleted",
          "package_shipped",
          "order_created",
          "order_canceled",
          "order_failed"
        ]
      })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.result) {
      return { ok: true, result: data.result };
    }
    return { ok: false, error: data?.error?.message || `Printful webhook setup failed (${res.status})` };
  } catch (err) {
    return { ok: false, error: err.message || "Unable to register webhook with Printful." };
  }
}
function inferCategory(name) {
  const lower = name.toLowerCase();
  if (lower.includes("hoodie") || lower.includes("zip")) return "Hoodies";
  if (lower.includes("sweatshirt") || lower.includes("crewneck") || lower.includes("pullover")) return "Sweatshirts";
  if (lower.includes("tee") || lower.includes("t-shirt") || lower.includes("shirt") || lower.includes("top")) return "T-shirts";
  if (lower.includes("tote") || lower.includes("bag") || lower.includes("hat") || lower.includes("cap") || lower.includes("bow") || lower.includes("pin") || lower.includes("sticker")) return "Accessories";
  if (lower.includes("mug") || lower.includes("pillow") || lower.includes("blanket") || lower.includes("poster") || lower.includes("candle")) return "Lifestyle";
  return "Apparel";
}
function parseColorAndSize(variantName, catalogVariant) {
  if (catalogVariant?.color || catalogVariant?.size) {
    return {
      color: catalogVariant.color || "Default",
      size: catalogVariant.size || "One Size"
    };
  }
  const parts = variantName.split("/").map((p) => p.trim());
  if (parts.length >= 3) {
    return { color: parts[parts.length - 2], size: parts[parts.length - 1] };
  }
  if (parts.length === 2) {
    return { color: parts[0], size: parts[1] };
  }
  return { color: "Default", size: "One Size" };
}
async function fetchPrintfulWithRetry(url, init, retries = 3) {
  let attempt = 0;
  while (true) {
    const res = await fetch(url, init);
    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      const retryAfterHeader = res.headers.get("retry-after") || res.headers.get("x-ratelimit-reset");
      const retrySeconds = retryAfterHeader ? Number(retryAfterHeader) : 0;
      const delayMs = retrySeconds > 0 && retrySeconds <= 15 ? retrySeconds * 1e3 : Math.min(4e3, 600 * Math.pow(2, attempt));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt++;
      continue;
    }
    return res;
  }
}
async function resolvePrintfulHeaders(env) {
  const { storeId } = getPrintfulConfig(env);
  let headers = buildPrintfulHeaders(env);
  if (!storeId) {
    const storesRes = await fetchPrintfulWithRetry("https://api.printful.com/stores", { headers });
    const storesJson = await storesRes.json().catch(() => ({}));
    const firstStoreId = Array.isArray(storesJson?.result) && storesJson.result[0]?.id ? String(storesJson.result[0].id) : "";
    if (firstStoreId) {
      headers = { ...headers, "X-PF-Store-Id": firstStoreId };
    }
  }
  return headers;
}
async function mapPrintfulDetailToSyncedProduct(syncProductId, headers, catalogVariantCache, summaryFallback) {
  const detailRes = await fetchPrintfulWithRetry(`https://api.printful.com/store/products/${syncProductId}`, { headers });
  const detailJson = await detailRes.json().catch(() => ({}));
  if (!detailRes.ok || !detailJson?.result) {
    throw new Error(detailJson?.error?.message || `Failed to fetch product details (${detailRes.status})`);
  }
  const syncProduct = detailJson.result.sync_product || summaryFallback;
  if (!syncProduct || syncProduct.is_ignored) return null;
  const syncVariants = Array.isArray(detailJson.result.sync_variants) ? detailJson.result.sync_variants : [];
  const imageSet = /* @__PURE__ */ new Set();
  if (syncProduct.thumbnail_url) {
    imageSet.add(syncProduct.thumbnail_url);
  }
  const mappedVariants = [];
  let minRetailPrice = null;
  let minCostPrice = null;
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
      }
    }
    let previewImageUrl = null;
    if (Array.isArray(sv.files)) {
      for (const f of sv.files) {
        if (f.type === "preview" && f.preview_url) {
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
    const availabilityStatus = sv.availability_status || catalogVariant?.availability_status || "active";
    const inStock = availabilityStatus !== "discontinued" && availabilityStatus !== "out_of_stock" && catalogVariant?.in_stock !== false;
    const { color, size } = parseColorAndSize(sv.name || "", catalogVariant);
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
  const finalRetailPrice = minRetailPrice && minRetailPrice > 0 ? minRetailPrice : 29;
  return {
    printfulProductId: Number(syncProduct.id),
    name: syncProduct.name || "Untitled KILNIE Piece",
    category: inferCategory(syncProduct.name || ""),
    description: `${syncProduct.name || "Garment"} \u2014 Made to order by KILNIE and fulfilled with care via Printful.`,
    images: Array.from(imageSet),
    suggestedRetailPrice: finalRetailPrice,
    costPrice: minCostPrice,
    variants: mappedVariants
  };
}
async function fetchPrintfulSingleSyncProduct(syncProductId, env) {
  const { apiKey } = getPrintfulConfig(env);
  if (!apiKey) {
    throw new Error("PRINTFUL_API_KEY is not configured.");
  }
  const headers = await resolvePrintfulHeaders(env);
  const catalogVariantCache = /* @__PURE__ */ new Map();
  const product = await mapPrintfulDetailToSyncedProduct(syncProductId, headers, catalogVariantCache);
  return {
    totalFound: product ? 1 : 0,
    importedCount: product ? 1 : 0,
    failedCount: 0,
    errors: [],
    products: product ? [product] : []
  };
}
async function fetchPrintfulSyncProducts(env) {
  const { apiKey } = getPrintfulConfig(env);
  if (!apiKey) {
    throw new Error("PRINTFUL_API_KEY is not configured.");
  }
  const headers = await resolvePrintfulHeaders(env);
  let offset = 0;
  const limit = 100;
  const allSummaries = [];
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
    totalFound = total || allSummaries.length + pageItems.length;
    allSummaries.push(...pageItems);
    offset += pageItems.length;
    if (pageItems.length === 0 || offset >= total) {
      hasMore = false;
    }
  }
  const catalogVariantCache = /* @__PURE__ */ new Map();
  const syncedProducts = [];
  const errors = [];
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
    } catch (pErr) {
      failedCount++;
      errors.push(`Product #${summary.id} ("${summary.name || "Unknown"}"): ${pErr.message}`);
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
async function calculatePrintfulShippingRates(recipient, items, env) {
  const { apiKey } = getPrintfulConfig(env);
  if (!apiKey) {
    return { available: false, error: "PRINTFUL_API_KEY not configured" };
  }
  try {
    const res = await fetch("https://api.printful.com/shipping/rates", {
      method: "POST",
      headers: buildPrintfulHeaders(env),
      body: JSON.stringify({ recipient, items })
    });
    const data = await res.json();
    if (!res.ok || !Array.isArray(data.result)) {
      return { available: false, error: data?.error?.message || "Unable to calculate shipping rates" };
    }
    const rates = data.result;
    const lowest = rates.reduce((min, r) => {
      const val = Number(r.rate);
      return Number.isFinite(val) && val < min ? val : min;
    }, Infinity);
    return {
      available: true,
      rates,
      lowestRateUSD: Number.isFinite(lowest) ? lowest : void 0
    };
  } catch (err) {
    return { available: false, error: err.message };
  }
}
async function createPrintfulOrder(params, env) {
  const { apiKey } = getPrintfulConfig(env);
  if (!apiKey) {
    return { ok: false, error: "PRINTFUL_API_KEY is not configured." };
  }
  try {
    const url = params.confirm ? "https://api.printful.com/orders?confirm=true" : "https://api.printful.com/orders";
    const res = await fetch(url, {
      method: "POST",
      headers: buildPrintfulHeaders(env),
      body: JSON.stringify({
        external_id: params.externalId,
        recipient: params.recipient,
        items: params.items.map(
          (it) => it.sync_variant_id ? { sync_variant_id: it.sync_variant_id, quantity: it.quantity } : { variant_id: it.variant_id, quantity: it.quantity }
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
      status: String(data.result.status || "draft"),
      raw: data.result
    };
  } catch (err) {
    return { ok: false, error: err?.message || "Unable to send order to Printful." };
  }
}
async function fetchPrintfulOrderStatus(printfulOrderId, env) {
  const { apiKey } = getPrintfulConfig(env);
  if (!apiKey) {
    return { ok: false, error: "PRINTFUL_API_KEY is not configured." };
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
    const shipments = Array.isArray(data.result.shipments) ? data.result.shipments : [];
    const firstShipment = shipments[0];
    return {
      ok: true,
      status: String(data.result.status || ""),
      trackingNumber: firstShipment?.tracking_number ? String(firstShipment.tracking_number) : null,
      trackingUrl: firstShipment?.tracking_url ? String(firstShipment.tracking_url) : null,
      raw: data.result
    };
  } catch (err) {
    return { ok: false, error: err?.message || "Printful order status fetch failed." };
  }
}
function toHexLower2(bytes) {
  return Array.from(new Uint8Array(bytes)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function timingSafeEqualAscii2(a, b) {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
async function verifyPrintfulWebhookSignature(rawBody, signatureHeader, env) {
  const secret = readPrintfulEnv("PRINTFUL_WEBHOOK_SECRET", env);
  let payload = {};
  try {
    payload = JSON.parse(rawBody);
  } catch {
    payload = { raw: rawBody };
  }
  const eventType = String(payload?.type || payload?.event || "").trim().toLowerCase();
  const isTestOrPing = !eventType || eventType === "webhook.test" || eventType === "ping" || eventType === "test" || payload?.test === true || payload?.ping === true;
  if (!secret || isTestOrPing) return true;
  if (!signatureHeader) return false;
  const cleaned = signatureHeader.replace(/^sha256=/i, "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleaned)) return false;
  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const macBuffer = await globalThis.crypto.subtle.sign("HMAC", key, encoder.encode(rawBody));
  const expected = toHexLower2(macBuffer);
  return timingSafeEqualAscii2(cleaned, expected);
}

// src/server/emails.ts
function readEmailEnv(key, env) {
  if (env && typeof env[key] === "string") {
    return String(env[key]).trim();
  }
  if (typeof process !== "undefined" && process.env && typeof process.env[key] === "string") {
    return String(process.env[key]).trim();
  }
  return "";
}
function isEmailConfigured(env) {
  return Boolean(readEmailEnv("RESEND_API_KEY", env) && readEmailEnv("EMAIL_FROM", env));
}
function escapeHtml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function wrapLayout(title, bodyHtml, lang) {
  const footerNote = lang === "fr" ? "KILNIE Atelier \u2014 \xAB Wear your little dream. \xBB \xB7 Fabriqu\xE9 \xE0 la demande avec soin." : 'KILNIE Atelier \u2014 "Wear your little dream." \xB7 Sustainably crafted on demand.';
  return `
    <div style="background-color:#FFFCF7;padding:32px 16px;font-family:'DM Sans',Arial,sans-serif;color:#34313A;">
      <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #F2C6D8;border-radius:24px;overflow:hidden;">
        <div style="background:#F7DDE8;padding:24px 32px;text-align:center;">
          <div style="font-family:'Playfair Display',Georgia,serif;font-size:28px;letter-spacing:0.08em;color:#34313A;">KILNIE</div>
          <div style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#85808A;margin-top:4px;">Wear your little dream.</div>
        </div>
        <div style="padding:32px;">
          <h1 style="font-family:'Playfair Display',Georgia,serif;font-size:22px;font-weight:500;margin:0 0 16px;color:#34313A;">${escapeHtml(title)}</h1>
          <div style="font-size:14px;line-height:1.6;color:#34313A;">
            ${bodyHtml}
          </div>
        </div>
        <div style="background:#FFFCF7;border-top:1px solid #F2C6D8;padding:18px 32px;text-align:center;font-size:11px;color:#85808A;">
          ${escapeHtml(footerNote)}
        </div>
      </div>
    </div>
  `;
}
function sanitizeSafeHttpUrl(raw) {
  if (!raw) return "";
  try {
    const parsed = new URL(String(raw).trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}
function buildTransactionalEmail(type, lang, data) {
  const name = escapeHtml(data.firstName || (lang === "fr" ? "Ch\xE8re cliente" : "Dear guest"));
  const orderId = escapeHtml(data.order?.orderId || "ORD-SAMPLE");
  const tracking = escapeHtml(data.order?.trackingNumber || "");
  const safeTrackingUrl = sanitizeSafeHttpUrl(data.order?.trackingUrl);
  const trackingUrl = escapeHtml(safeTrackingUrl);
  const safeResetUrl = sanitizeSafeHttpUrl(data.resetUrl);
  if (type === "registration") {
    const subject2 = lang === "fr" ? "Bienvenue chez KILNIE \u2014 Votre compte est pr\xEAt" : "Welcome to KILNIE \u2014 Your Account Is Ready";
    const html2 = wrapLayout(
      subject2,
      lang === "fr" ? `<p>Bonjour ${name},</p><p>Merci d'avoir rejoint l'univers KILNIE. Chaque pi\xE8ce de notre boutique est confectionn\xE9e \xE0 la demande avec douceur et pr\xE9cision.</p>` : `<p>Hello ${name},</p><p>Thank you for joining KILNIE. Every garment in our boutique is crafted on demand with care and timeless pastel elegance.</p>`,
      lang
    );
    const text2 = lang === "fr" ? `Bonjour ${data.firstName || ""}, bienvenue chez KILNIE.` : `Hello ${data.firstName || ""}, welcome to KILNIE.`;
    return { subject: subject2, html: html2, text: text2 };
  }
  if (type === "order_confirmation") {
    const subject2 = lang === "fr" ? `Confirmation de commande KILNIE (${orderId})` : `KILNIE Order Confirmation (${orderId})`;
    const totalLine = data.order ? `${data.order.totalUSD.toFixed(2)} USD (${data.order.currency})` : "";
    const html2 = wrapLayout(
      subject2,
      lang === "fr" ? `<p>Merci pour votre commande <strong>${orderId}</strong>.</p><p>Total : <strong>${escapeHtml(totalLine)}</strong></p><p>Votre commande entrera en production d\xE8s validation du paiement.</p>` : `<p>Thank you for your order <strong>${orderId}</strong>.</p><p>Total: <strong>${escapeHtml(totalLine)}</strong></p><p>Production begins automatically as soon as payment is verified.</p>`,
      lang
    );
    const text2 = lang === "fr" ? `Commande KILNIE ${orderId} enregistr\xE9e.` : `KILNIE order ${orderId} received.`;
    return { subject: subject2, html: html2, text: text2 };
  }
  if (type === "payment_confirmation") {
    const subject2 = lang === "fr" ? `Paiement confirm\xE9 \u2014 Commande ${orderId}` : `Payment Verified \u2014 Order ${orderId}`;
    const html2 = wrapLayout(
      subject2,
      lang === "fr" ? `<p>Votre paiement pour la commande <strong>${orderId}</strong> a \xE9t\xE9 confirm\xE9.</p><p>Votre pi\xE8ce KILNIE est maintenant transmise \xE0 notre atelier d'impression Printful.</p>` : `<p>Your payment for order <strong>${orderId}</strong> has been verified.</p><p>Your KILNIE piece is now queued for made-to-order fulfillment via Printful.</p>`,
      lang
    );
    const text2 = lang === "fr" ? `Paiement confirm\xE9 pour ${orderId}.` : `Payment verified for ${orderId}.`;
    return { subject: subject2, html: html2, text: text2 };
  }
  if (type === "shipping_confirmation") {
    const subject2 = lang === "fr" ? `Votre commande KILNIE ${orderId} est exp\xE9di\xE9e` : `Your KILNIE Order ${orderId} Has Shipped`;
    const html2 = wrapLayout(
      subject2,
      lang === "fr" ? `<p>Bonne nouvelle ! Votre commande <strong>${orderId}</strong> vient d'\xEAtre exp\xE9di\xE9e.</p>${tracking ? `<p>Num\xE9ro de suivi : <strong>${tracking}</strong></p>` : ""}${trackingUrl ? `<p><a href="${trackingUrl}" style="color:#34313A;">Suivre mon colis</a></p>` : ""}` : `<p>Wonderful news! Your order <strong>${orderId}</strong> is on its way to you.</p>${tracking ? `<p>Tracking number: <strong>${tracking}</strong></p>` : ""}${trackingUrl ? `<p><a href="${trackingUrl}" style="color:#34313A;">Track your shipment</a></p>` : ""}`,
      lang
    );
    const text2 = lang === "fr" ? `Commande ${orderId} exp\xE9di\xE9e. Suivi : ${data.order?.trackingNumber || "N/A"}` : `Order ${orderId} shipped. Tracking: ${data.order?.trackingNumber || "N/A"}`;
    return { subject: subject2, html: html2, text: text2 };
  }
  if (type === "tracking_update") {
    const subject2 = lang === "fr" ? `Mise \xE0 jour de suivi \u2014 Commande ${orderId}` : `Tracking Update \u2014 Order ${orderId}`;
    const html2 = wrapLayout(
      subject2,
      lang === "fr" ? `<p>Le suivi de votre commande <strong>${orderId}</strong> a \xE9t\xE9 mis \xE0 jour.</p>${tracking ? `<p>Num\xE9ro de suivi : <strong>${tracking}</strong></p>` : ""}${trackingUrl ? `<p><a href="${trackingUrl}" style="color:#34313A;">Suivre mon colis</a></p>` : ""}` : `<p>Your order <strong>${orderId}</strong> has a new tracking update.</p>${tracking ? `<p>Tracking number: <strong>${tracking}</strong></p>` : ""}${trackingUrl ? `<p><a href="${trackingUrl}" style="color:#34313A;">Track your shipment</a></p>` : ""}`,
      lang
    );
    const text2 = lang === "fr" ? `Mise \xE0 jour de suivi pour ${orderId} : ${data.order?.trackingNumber || ""}` : `Tracking update for ${orderId}: ${data.order?.trackingNumber || ""}`;
    return { subject: subject2, html: html2, text: text2 };
  }
  const subject = lang === "fr" ? "R\xE9initialisation de votre mot de passe KILNIE" : "Reset Your KILNIE Password";
  const html = wrapLayout(
    subject,
    lang === "fr" ? `<p>Vous avez demand\xE9 \xE0 r\xE9initialiser votre mot de passe KILNIE.</p>${safeResetUrl ? `<p><a href="${escapeHtml(safeResetUrl)}" style="color:#34313A;">Choisir un nouveau mot de passe</a></p>` : ""}` : `<p>You requested a password reset for your KILNIE account.</p>${safeResetUrl ? `<p><a href="${escapeHtml(safeResetUrl)}" style="color:#34313A;">Choose a new password</a></p>` : ""}`,
    lang
  );
  const text = lang === "fr" ? "R\xE9initialisez votre mot de passe KILNIE." : "Reset your KILNIE password.";
  return { subject, html, text };
}
async function sendTransactionalEmail(params, env) {
  const apiKey = readEmailEnv("RESEND_API_KEY", env);
  const from = readEmailEnv("EMAIL_FROM", env);
  if (!apiKey || !from) {
    return { sent: false, reason: "RESEND_API_KEY or EMAIL_FROM not configured." };
  }
  const lang = params.language === "fr" ? "fr" : "en";
  const { subject, html, text } = buildTransactionalEmail(params.type, lang, {
    firstName: params.firstName,
    order: params.order,
    resetUrl: params.resetUrl
  });
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject,
        html,
        text
      })
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { sent: false, reason: errData?.message || `Email provider returned ${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: err?.message || "Failed to send email" };
  }
}

// src/server/serverlessAuth.ts
import crypto from "node:crypto";
var TOKEN_TTL_MS = 1e3 * 60 * 60 * 12;
var PBKDF2_ITERATIONS = 1e5;
function readAuthEnv(key, env) {
  if (env && typeof env[key] === "string") {
    return String(env[key]).trim();
  }
  if (typeof process !== "undefined" && process.env && typeof process.env[key] === "string") {
    return String(process.env[key]).trim();
  }
  return "";
}
function bytesToHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function hexToBytes(hex) {
  if (!/^[a-f0-9]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}
function bytesToBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function base64UrlToBytes(b64url) {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64url.length + 3) % 4);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
function timingSafeEqualStrings(a, b) {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  if (aBytes.length !== bBytes.length || aBytes.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}
function getEnvAdminPasscodeWeb(env) {
  return readAuthEnv("ADMIN_PASSCODE", env);
}
function verifyEnvPasscodeWeb(candidate, env) {
  const expected = getEnvAdminPasscodeWeb(env);
  if (!expected || !candidate) return false;
  return timingSafeEqualStrings(candidate, expected);
}
async function hashPasswordWeb(password) {
  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const encoder = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derived = await globalThis.crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256"
    },
    baseKey,
    256
  );
  return `pbkdf2_sha256:${PBKDF2_ITERATIONS}:${bytesToHex(salt)}:${bytesToHex(new Uint8Array(derived))}`;
}
async function verifyPasswordWeb(password, storedHash) {
  if (storedHash.startsWith("pbkdf2_sha256:")) {
    const parts2 = storedHash.split(":");
    if (parts2.length !== 4) return false;
    const iterations = Number(parts2[1]);
    const salt = hexToBytes(parts2[2]);
    const expectedHex = parts2[3];
    if (!Number.isInteger(iterations) || iterations < 1e4 || !salt || !expectedHex) {
      return false;
    }
    const encoder = new TextEncoder();
    const baseKey = await globalThis.crypto.subtle.importKey(
      "raw",
      encoder.encode(password),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const derived = await globalThis.crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt,
        iterations,
        hash: "SHA-256"
      },
      baseKey,
      expectedHex.length / 2 * 8
    );
    const derivedHex = bytesToHex(new Uint8Array(derived));
    return timingSafeEqualStrings(derivedHex, expectedHex.toLowerCase());
  }
  const parts = storedHash.split(":");
  if (parts.length === 2 && typeof crypto.scryptSync === "function") {
    try {
      const [salt, expectedHex] = parts;
      const expectedBuf = Buffer.from(expectedHex, "hex");
      if (expectedBuf.length === 0) return false;
      const derived = crypto.scryptSync(password, salt, expectedBuf.length);
      if (derived.length !== expectedBuf.length) return false;
      return crypto.timingSafeEqual(derived, expectedBuf);
    } catch {
      return false;
    }
  }
  return false;
}
async function resolveSigningKey(env) {
  const explicit = readAuthEnv("ADMIN_SESSION_SECRET", env);
  const fallbackSource = readAuthEnv("ADMIN_PASSCODE", env) || readAuthEnv("SUPABASE_SERVICE_ROLE_KEY", env) || readAuthEnv("SASPAY_API_KEY", env);
  if (!explicit && !fallbackSource) {
    return null;
  }
  const encoder = new TextEncoder();
  const rawMaterial = explicit ? encoder.encode(explicit) : new Uint8Array(
    await globalThis.crypto.subtle.digest(
      "SHA-256",
      encoder.encode(`kilnie-admin-session-v1:${fallbackSource}`)
    )
  );
  return globalThis.crypto.subtle.importKey(
    "raw",
    rawMaterial,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}
async function signAdminTokenWeb(env) {
  const key = await resolveSigningKey(env);
  if (!key) return null;
  const encoder = new TextEncoder();
  const payload = JSON.stringify({
    role: "store_owner",
    exp: Date.now() + TOKEN_TTL_MS
  });
  const encoded = bytesToBase64Url(encoder.encode(payload));
  const sigBuf = await globalThis.crypto.subtle.sign("HMAC", key, encoder.encode(encoded));
  const sig = bytesToBase64Url(new Uint8Array(sigBuf));
  return `${encoded}.${sig}`;
}
async function verifyAdminTokenWeb(token, env) {
  try {
    const key = await resolveSigningKey(env);
    if (!key) return false;
    const parts = token.split(".");
    if (parts.length !== 2) return false;
    const [encoded, sig] = parts;
    const encoder = new TextEncoder();
    const expectedSigBuf = await globalThis.crypto.subtle.sign("HMAC", key, encoder.encode(encoded));
    const expectedSig = bytesToBase64Url(new Uint8Array(expectedSigBuf));
    if (!timingSafeEqualStrings(sig, expectedSig)) return false;
    const decodedJson = new TextDecoder().decode(base64UrlToBytes(encoded));
    const payload = JSON.parse(decodedJson);
    if (payload?.role !== "store_owner") return false;
    if (typeof payload?.exp !== "number" || Date.now() > payload.exp) return false;
    return true;
  } catch {
    return false;
  }
}

// src/server/serverlessSupabase.ts
import { createClient } from "@supabase/supabase-js";
var DEFAULT_STORE_SETTINGS = {
  storeName: "KILNIE",
  tagline: "Wear your little dream.",
  announcementEn: "Complimentary worldwide shipping on orders over $75 | Code KILNIE10 for 10% off",
  announcementFr: "Livraison internationale offerte d\xE8s 75$ | Code KILNIE10 (-10%)",
  freeShippingThresholdUSD: 75,
  supportEmail: ""
};
function readSupabaseEnv(key, env) {
  if (env && typeof env[key] === "string") {
    return String(env[key]).trim();
  }
  if (typeof process !== "undefined" && process.env && typeof process.env[key] === "string") {
    return String(process.env[key]).trim();
  }
  return "";
}
function sanitizeSupabaseUrl(raw) {
  const cleaned = raw.trim().replace(/^["']|["']$/g, "").replace(/\/+$/, "");
  if (!cleaned) return { url: null };
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { url: null, error: "SUPABASE_URL must start with https:// (or http://)." };
    }
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      return { url: null, error: "SUPABASE_URL does not contain a valid Supabase hostname." };
    }
    if (parsed.pathname && parsed.pathname !== "/") {
      return {
        url: null,
        error: "SUPABASE_URL should be your project API origin (https://<project-ref>.supabase.co) without a path."
      };
    }
    return { url: parsed.origin };
  } catch {
    return { url: null, error: "SUPABASE_URL is not a valid URL (expected https://<project-ref>.supabase.co)." };
  }
}
function getServerlessSupabaseClient(env) {
  const rawUrl = readSupabaseEnv("SUPABASE_URL", env);
  const serviceKey = readSupabaseEnv("SUPABASE_SERVICE_ROLE_KEY", env).replace(/^["']|["']$/g, "");
  const { url, error } = sanitizeSupabaseUrl(rawUrl);
  if (!url || !serviceKey) {
    return {
      client: null,
      configured: Boolean(rawUrl && serviceKey),
      error: error || "SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not configured."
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
function slugify(text, suffix) {
  const base = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  return `${base || "product"}-${suffix}`;
}
function mapRowToProduct(row, includeCosts) {
  const images = Array.isArray(row.product_images) ? [...row.product_images].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((img) => img.image_url) : [];
  const rawVariants = Array.isArray(row.product_variants) ? row.product_variants : [];
  const variants = rawVariants.map((v) => {
    const costVal = Array.isArray(v.variant_costs) ? v.variant_costs[0]?.cost_price : v.variant_costs?.cost_price;
    const mapped = {
      id: v.id,
      color: v.color,
      size: v.size,
      printfulVariantId: Number(v.printful_variant_id),
      printfulSyncVariantId: v.printful_sync_variant_id ? Number(v.printful_sync_variant_id) : void 0,
      price: v.price !== null && v.price !== void 0 ? Number(v.price) : null,
      inStock: Boolean(v.in_stock),
      availabilityStatus: v.availability_status || "active",
      sku: v.sku || null,
      previewImageUrl: v.preview_image_url || null
    };
    if (includeCosts) {
      mapped.costPrice = costVal !== null && costVal !== void 0 ? Number(costVal) : null;
    }
    return mapped;
  });
  const availableVariants = includeCosts ? variants : variants.filter((v) => v.inStock);
  const colors = Array.from(new Set(availableVariants.map((v) => v.color).filter(Boolean)));
  const sizes = Array.from(new Set(availableVariants.map((v) => v.size).filter(Boolean)));
  const prodCostVal = Array.isArray(row.product_costs) ? row.product_costs[0]?.cost_price : row.product_costs?.cost_price;
  const product = {
    id: row.id,
    name: row.name,
    category: row.category_name || "Apparel",
    collection: row.collection_name || "Signature",
    price: Number(row.price || 0),
    compareAtPrice: row.compare_at_price !== null && row.compare_at_price !== void 0 ? Number(row.compare_at_price) : null,
    description: row.description || "",
    materialInfo: row.material_info || "",
    careInstructions: row.care_instructions || "",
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
    product.costPrice = prodCostVal !== null && prodCostVal !== void 0 ? Number(prodCostVal) : null;
  }
  return product;
}
function mapOrderRow(data) {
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
    language: data.language || "en",
    paymentStatus: data.payment_status,
    fulfillmentStatus: data.fulfillment_status,
    printfulOrderId: data.printful_order_id || null,
    trackingNumber: data.tracking_number || null,
    trackingUrl: data.tracking_url || null,
    items: data.order_items || [],
    createdAt: data.created_at
  };
}
function mapCheckoutSessionRow(row) {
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
    chargeCurrency: row.charge_currency || "USD",
    chargeAmount: Number(row.charge_amount ?? row.total_usd),
    language: row.language || "en",
    paymentProvider: "saspay",
    saspaySessionId: row.saspay_session_id || null,
    saspayPaymentId: row.saspay_payment_id || null,
    status: row.status,
    createdOrderId: row.created_order_id || null,
    createdAt: row.created_at
  };
}
async function testServerlessSupabaseConnection(env) {
  const { client, configured, error } = getServerlessSupabaseClient(env);
  if (!client) {
    return { configured, connected: false, error };
  }
  try {
    const { error: qErr } = await client.from("products").select("id").limit(1);
    if (qErr) {
      return { configured: true, connected: false, error: qErr.message };
    }
    return { configured: true, connected: true };
  } catch (err) {
    return { configured: true, connected: false, error: err?.message || "Supabase connection failed" };
  }
}
async function getServerlessStoreSettings(supabase) {
  if (!supabase) return { ...DEFAULT_STORE_SETTINGS };
  try {
    const { data, error } = await supabase.from("store_settings").select("*").eq("id", "primary").maybeSingle();
    if (error || !data) return { ...DEFAULT_STORE_SETTINGS };
    return {
      storeName: data.store_name || DEFAULT_STORE_SETTINGS.storeName,
      tagline: data.tagline || DEFAULT_STORE_SETTINGS.tagline,
      announcementEn: data.announcement_en || DEFAULT_STORE_SETTINGS.announcementEn,
      announcementFr: data.announcement_fr || DEFAULT_STORE_SETTINGS.announcementFr,
      freeShippingThresholdUSD: Number(data.free_shipping_threshold_usd ?? 75),
      supportEmail: data.support_email || ""
    };
  } catch {
    return { ...DEFAULT_STORE_SETTINGS };
  }
}
async function resolveServerlessDiscountPercent(supabase, rawCode) {
  const cleanCode = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
  if (!cleanCode) return 0;
  if (supabase) {
    try {
      const { data } = await supabase.from("discount_codes").select("discount_percent, active, expires_at").eq("code", cleanCode).maybeSingle();
      if (data && data.active) {
        if (!data.expires_at || new Date(data.expires_at).getTime() > Date.now()) {
          const pct = Number(data.discount_percent);
          if (Number.isFinite(pct) && pct > 0 && pct <= 100) {
            return pct / 100;
          }
        }
      }
    } catch {
    }
  }
  if (cleanCode === "KILNIE10") return 0.1;
  if (cleanCode === "WELCOME20") return 0.2;
  return 0;
}
async function getAllServerlessProducts(supabase, includeCosts, publishedOnly) {
  if (!supabase) return [];
  const selectQuery = includeCosts ? `*, product_images(*), product_variants(*, variant_costs(*)), product_costs(*)` : `*, product_images(*), product_variants(*)`;
  let query = supabase.from("products").select(selectQuery).order("created_at", { ascending: false });
  if (publishedOnly) {
    query = query.eq("is_published", true).gt("price", 0);
  }
  const { data, error } = await query;
  if (error) {
    throw new Error(`Supabase products query failed: ${error.message}`);
  }
  return (data || []).map((row) => mapRowToProduct(row, includeCosts));
}
async function getServerlessProductById(supabase, id, includeCosts, publishedOnly) {
  if (!supabase) return null;
  const selectQuery = includeCosts ? `*, product_images(*), product_variants(*, variant_costs(*)), product_costs(*)` : `*, product_images(*), product_variants(*)`;
  let query = supabase.from("products").select(selectQuery).eq("id", id);
  if (publishedOnly) {
    query = query.eq("is_published", true).gt("price", 0);
  }
  const { data, error } = await query.maybeSingle();
  if (error || !data) return null;
  const mapped = mapRowToProduct(data, includeCosts);
  const { data: reviewsData } = await supabase.from("product_reviews").select("*").eq("product_id", id).order("created_at", { ascending: false });
  if (reviewsData && reviewsData.length > 0) {
    mapped.reviews = reviewsData.map((r) => ({
      id: r.id,
      authorName: r.author_name,
      rating: r.rating,
      comment: r.comment,
      verifiedPurchase: Boolean(r.verified_purchase),
      createdAt: r.created_at
    }));
    mapped.reviewsCount = reviewsData.length;
    mapped.rating = Number(
      (reviewsData.reduce((s, r) => s + Number(r.rating), 0) / reviewsData.length).toFixed(1)
    );
  }
  return mapped;
}
async function upsertServerlessSyncedProducts(supabase, syncedItems) {
  for (const item of syncedItems) {
    const { data: existingProd } = await supabase.from("products").select("id").eq("printful_product_id", item.printfulProductId).maybeSingle();
    let productId;
    if (existingProd) {
      productId = existingProd.id;
      await supabase.from("products").update({
        name: item.name,
        category_name: item.category,
        price: item.suggestedRetailPrice > 0 ? item.suggestedRetailPrice : 29,
        is_published: true,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      }).eq("id", productId);
    } else {
      await supabase.from("categories").upsert(
        {
          name: item.category,
          slug: slugify(item.category, "cat")
        },
        { onConflict: "name" }
      );
      const { data: catRow } = await supabase.from("categories").select("id").eq("name", item.category).maybeSingle();
      const { data: insertedProd, error: insertErr } = await supabase.from("products").insert({
        name: item.name,
        slug: slugify(item.name, item.printfulProductId),
        category_id: catRow?.id || null,
        category_name: item.category,
        collection_name: item.collection || "Signature",
        price: item.suggestedRetailPrice > 0 ? item.suggestedRetailPrice : 29,
        printful_product_id: item.printfulProductId,
        description: item.description,
        is_published: true,
        is_best_seller: false,
        is_new_arrival: true
      }).select("id").single();
      if (insertErr || !insertedProd) {
        throw new Error(`Failed to insert product ${item.name}: ${insertErr?.message}`);
      }
      productId = insertedProd.id;
    }
    if (item.costPrice !== null) {
      await supabase.from("product_costs").upsert(
        {
          product_id: productId,
          cost_price: item.costPrice,
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        },
        { onConflict: "product_id" }
      );
    }
    if (item.images.length > 0) {
      await supabase.from("product_images").delete().eq("product_id", productId);
      const imageRows = item.images.map((url, idx) => ({
        product_id: productId,
        image_url: url,
        position: idx
      }));
      await supabase.from("product_images").insert(imageRows);
    }
    for (const v of item.variants) {
      const { data: existingVar } = await supabase.from("product_variants").select("id, price").eq("printful_sync_variant_id", v.printfulSyncVariantId).maybeSingle();
      let variantId;
      if (existingVar) {
        variantId = existingVar.id;
        await supabase.from("product_variants").update({
          printful_variant_id: v.printfulVariantId,
          sku: v.sku,
          color: v.color,
          size: v.size,
          price: existingVar.price ?? v.retailPrice,
          in_stock: v.inStock,
          availability_status: v.availabilityStatus,
          preview_image_url: v.previewImageUrl,
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        }).eq("id", variantId);
      } else {
        const { data: insertedVar, error: varErr } = await supabase.from("product_variants").insert({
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
        }).select("id").single();
        if (varErr || !insertedVar) {
          throw new Error(`Failed to upsert variant ${v.printfulSyncVariantId}: ${varErr?.message}`);
        }
        variantId = insertedVar.id;
      }
      if (v.costPrice !== null) {
        await supabase.from("variant_costs").upsert(
          {
            variant_id: variantId,
            cost_price: v.costPrice,
            updated_at: (/* @__PURE__ */ new Date()).toISOString()
          },
          { onConflict: "variant_id" }
        );
      }
    }
  }
  const products = await getAllServerlessProducts(supabase, true, false);
  return { syncedCount: syncedItems.length, products };
}

// src/server/kilnieApi.ts
var lastPrintfulSyncLog = {
  timestamp: "",
  totalFound: 0,
  importedCount: 0,
  failedCount: 0,
  errors: [],
  status: "idle"
};
async function saveLastPrintfulSyncLog(supabase, entry) {
  lastPrintfulSyncLog = entry;
  if (!supabase) return;
  try {
    await supabase.from("admin_config").upsert(
      {
        id: "printful_last_sync",
        password_hash: JSON.stringify(entry),
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      },
      { onConflict: "id" }
    );
  } catch {
  }
}
async function loadLastPrintfulSyncLog(supabase) {
  if (!supabase) return lastPrintfulSyncLog;
  try {
    const { data } = await supabase.from("admin_config").select("password_hash").eq("id", "printful_last_sync").maybeSingle();
    if (data?.password_hash) {
      const parsed = JSON.parse(String(data.password_hash));
      if (parsed && typeof parsed === "object" && typeof parsed.status === "string") {
        lastPrintfulSyncLog = {
          timestamp: String(parsed.timestamp || ""),
          totalFound: Number(parsed.totalFound || 0),
          importedCount: Number(parsed.importedCount || 0),
          failedCount: Number(parsed.failedCount || 0),
          errors: Array.isArray(parsed.errors) ? parsed.errors.map(String) : [],
          status: parsed.status
        };
      }
    }
  } catch {
  }
  return lastPrintfulSyncLog;
}
function readRuntimeEnvValue(key) {
  const netlifyGlobal = globalThis?.Netlify;
  const fromNetlify = netlifyGlobal && netlifyGlobal.env && typeof netlifyGlobal.env.get === "function" ? netlifyGlobal.env.get(key) : void 0;
  if (typeof fromNetlify === "string" && fromNetlify.length > 0) {
    return fromNetlify;
  }
  if (typeof process !== "undefined" && process.env && typeof process.env[key] === "string") {
    return process.env[key];
  }
  return void 0;
}
function resolvePublicBaseUrl(requestUrl, env) {
  const runningOnVercel = typeof process !== "undefined" && Boolean(process.env?.VERCEL);
  const explicitAppUrl = String(env.APP_URL || "").trim().replace(/^["']|["']$/g, "").replace(/\/+$/, "");
  if (explicitAppUrl && !(runningOnVercel && explicitAppUrl.includes("netlify.app"))) {
    return explicitAppUrl;
  }
  if (requestUrl.protocol === "https:" && !requestUrl.hostname.includes("localhost")) {
    return requestUrl.origin.replace(/\/+$/, "");
  }
  const vercelProdUrl = typeof process !== "undefined" ? String(process.env?.VERCEL_PROJECT_PRODUCTION_URL || "").trim() : "";
  if (vercelProdUrl) {
    return `https://${vercelProdUrl.replace(/^https?:\/\//i, "").replace(/\/+$/, "")}`;
  }
  const vercelUrl = typeof process !== "undefined" ? String(process.env?.VERCEL_URL || "").trim() : "";
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//i, "").replace(/\/+$/, "")}`;
  }
  if (runningOnVercel) {
    return "https://kilnie-store.vercel.app";
  }
  return requestUrl.origin.replace(/\/+$/, "");
}
function resolveRuntimeKilnieEnv(overrides) {
  return {
    APP_URL: overrides?.APP_URL ?? readRuntimeEnvValue("APP_URL"),
    SASPAY_API_KEY: overrides?.SASPAY_API_KEY ?? readRuntimeEnvValue("SASPAY_API_KEY"),
    SASPAY_API_BASE_URL: overrides?.SASPAY_API_BASE_URL ?? readRuntimeEnvValue("SASPAY_API_BASE_URL"),
    SASPAY_WEBHOOK_SECRET: overrides?.SASPAY_WEBHOOK_SECRET ?? readRuntimeEnvValue("SASPAY_WEBHOOK_SECRET"),
    SASPAY_ENVIRONMENT: overrides?.SASPAY_ENVIRONMENT ?? readRuntimeEnvValue("SASPAY_ENVIRONMENT"),
    PRINTFUL_API_KEY: overrides?.PRINTFUL_API_KEY ?? readRuntimeEnvValue("PRINTFUL_API_KEY"),
    PRINTFUL_STORE_ID: overrides?.PRINTFUL_STORE_ID ?? readRuntimeEnvValue("PRINTFUL_STORE_ID"),
    PRINTFUL_WEBHOOK_SECRET: overrides?.PRINTFUL_WEBHOOK_SECRET ?? readRuntimeEnvValue("PRINTFUL_WEBHOOK_SECRET"),
    RESEND_API_KEY: overrides?.RESEND_API_KEY ?? readRuntimeEnvValue("RESEND_API_KEY"),
    EMAIL_FROM: overrides?.EMAIL_FROM ?? readRuntimeEnvValue("EMAIL_FROM"),
    ADMIN_PASSCODE: overrides?.ADMIN_PASSCODE ?? readRuntimeEnvValue("ADMIN_PASSCODE"),
    ADMIN_SESSION_SECRET: overrides?.ADMIN_SESSION_SECRET ?? readRuntimeEnvValue("ADMIN_SESSION_SECRET"),
    SUPABASE_URL: overrides?.SUPABASE_URL ?? readRuntimeEnvValue("SUPABASE_URL"),
    SUPABASE_SERVICE_ROLE_KEY: overrides?.SUPABASE_SERVICE_ROLE_KEY ?? readRuntimeEnvValue("SUPABASE_SERVICE_ROLE_KEY")
  };
}
var COUNTRY_NAME_TO_ISO = {
  "united states": "US",
  usa: "US",
  us: "US",
  france: "FR",
  fr: "FR",
  "united kingdom": "GB",
  uk: "GB",
  gb: "GB",
  canada: "CA",
  ca: "CA",
  senegal: "SN",
  sn: "SN",
  "ivory coast": "CI",
  "cote d'ivoire": "CI",
  ci: "CI",
  germany: "DE",
  de: "DE",
  belgium: "BE",
  be: "BE",
  switzerland: "CH",
  ch: "CH",
  benin: "BJ",
  bj: "BJ",
  togo: "TG",
  tg: "TG"
};
function resolveCountryCode(country) {
  const clean = String(country || "").trim().toLowerCase();
  if (clean.length === 2) return clean.toUpperCase();
  return COUNTRY_NAME_TO_ISO[clean] || "US";
}
function isAllowedProductImageUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/src/assets/")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
function jsonResponse(data, status = 200, extraHeaders) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders || {}
    }
  });
}
function randomHexUpper(byteCount) {
  const bytes = new Uint8Array(byteCount);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}
function extractBearerToken(request) {
  const authHeader = request.headers.get("authorization") || "";
  return authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
}
function normalizeApiPathname(rawPathname) {
  if (rawPathname === "/.netlify/functions/api" || rawPathname === "/.netlify/functions/api/") {
    return "/api";
  }
  if (rawPathname.startsWith("/.netlify/functions/api/")) {
    return "/api/" + rawPathname.slice("/.netlify/functions/api/".length);
  }
  if (rawPathname === "/.netlify/functions/saspay-webhook" || rawPathname === "/.netlify/functions/saspay-webhook/") {
    return "/api/webhooks/saspay";
  }
  if (rawPathname === "/.netlify/functions/printful-webhook" || rawPathname === "/.netlify/functions/printful-webhook/") {
    return "/api/webhooks/printful";
  }
  return rawPathname;
}
async function requireAdminAuth(request, env) {
  const token = extractBearerToken(request);
  if (!token) {
    return jsonResponse({ error: "Store owner authentication required." }, 401);
  }
  const ok = await verifyAdminTokenWeb(token, env);
  if (!ok) {
    return jsonResponse({ error: "Invalid or expired management session." }, 401);
  }
  return null;
}
async function getStoredAdminHash(supabase) {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.from("admin_config").select("password_hash").eq("id", "primary").maybeSingle();
    if (error || !data) return null;
    return data.password_hash || null;
  } catch {
    return null;
  }
}
async function fetchOrderRecord(supabase, orderId) {
  const { data, error } = await supabase.from("orders").select("*, order_items(*)").eq("order_id", orderId).maybeSingle();
  if (error || !data) return null;
  return mapOrderRow(data);
}
async function fulfillPaidOrderWithPrintful(supabase, env, orderId) {
  const order = await fetchOrderRecord(supabase, orderId);
  if (!order) return { triggered: false, error: "Order not found" };
  if (order.paymentStatus !== "paid") return { triggered: false, error: "Payment not verified yet" };
  if (order.printfulOrderId) return { triggered: true, printfulOrderId: order.printfulOrderId };
  if (!isPrintfulConfigured(env)) {
    await supabase.from("orders").update({ fulfillment_status: "pending_config", updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("order_id", orderId);
    return { triggered: false, error: "PRINTFUL_API_KEY not configured" };
  }
  const { data: claimed } = await supabase.from("orders").update({ fulfillment_status: "processing", updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("order_id", orderId).eq("payment_status", "paid").is("printful_order_id", null).in("fulfillment_status", ["unfulfilled", "pending_config"]).select("order_id").maybeSingle();
  if (!claimed) {
    const latest = await fetchOrderRecord(supabase, orderId);
    return {
      triggered: Boolean(latest?.printfulOrderId),
      printfulOrderId: latest?.printfulOrderId || void 0
    };
  }
  const addr = order.shippingAddress || {};
  const pfResult = await createPrintfulOrder(
    {
      externalId: order.orderId,
      recipient: {
        name: addr.fullName || "KILNIE Customer",
        address1: addr.addressLine || "",
        city: addr.city || "",
        country_code: resolveCountryCode(addr.country || "US"),
        zip: addr.postalCode || "",
        email: order.customerEmail,
        phone: addr.phone || ""
      },
      items: order.items.map((it) => ({
        sync_variant_id: it.printful_sync_variant_id || it.printfulSyncVariantId || void 0,
        variant_id: it.printful_variant_id || it.printfulVariantId,
        quantity: Number(it.quantity) || 1
      })),
      confirm: true
    },
    env
  );
  if (pfResult.ok && pfResult.printfulOrderId) {
    await supabase.from("orders").update({
      fulfillment_status: "processing",
      printful_order_id: pfResult.printfulOrderId,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    }).eq("order_id", orderId);
    return { triggered: true, printfulOrderId: pfResult.printfulOrderId };
  }
  await supabase.from("orders").update({ fulfillment_status: "pending_config", updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("order_id", orderId);
  return { triggered: false, error: redactSecretTokens(pfResult.error || "Printful order creation failed") };
}
async function recordPaymentAttempt(supabase, params) {
  let orderUuid = params.orderDbId;
  if (!orderUuid) {
    const { data: ord } = await supabase.from("orders").select("id").eq("order_id", params.orderId).maybeSingle();
    orderUuid = ord?.id;
  }
  if (!orderUuid) return;
  await supabase.from("payments").upsert(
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
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    },
    { onConflict: "payment_reference" }
  );
}
async function verifyAndFinalizeSasPayOrder(supabase, env, lookup) {
  let sessionRow = null;
  if (lookup.sessionId) {
    const { data } = await supabase.from("checkout_sessions").select("*").eq("session_id", lookup.sessionId).maybeSingle();
    sessionRow = data;
  }
  if (!sessionRow && lookup.reference) {
    const { data } = await supabase.from("checkout_sessions").select("*").eq("payment_reference", lookup.reference).maybeSingle();
    sessionRow = data;
  }
  if (!sessionRow && lookup.orderId) {
    const { data } = await supabase.from("checkout_sessions").select("*").eq("created_order_id", lookup.orderId).maybeSingle();
    sessionRow = data;
  }
  if (!sessionRow && lookup.saspaySessionId) {
    const { data } = await supabase.from("checkout_sessions").select("*").eq("saspay_session_id", lookup.saspaySessionId).maybeSingle();
    sessionRow = data;
  }
  if (!sessionRow && lookup.paymentId) {
    const { data } = await supabase.from("checkout_sessions").select("*").eq("saspay_payment_id", lookup.paymentId).maybeSingle();
    sessionRow = data;
  }
  let session = sessionRow ? mapCheckoutSessionRow(sessionRow) : null;
  const orderIdToLookup = session?.createdOrderId || lookup.orderId || null;
  let order = orderIdToLookup ? await fetchOrderRecord(supabase, orderIdToLookup) : null;
  if (!session && !order) {
    return { verified: false, status: "failed", error: "Checkout session or order not found." };
  }
  if (order && order.paymentStatus === "paid") {
    if (!order.printfulOrderId && order.fulfillmentStatus === "unfulfilled") {
      await fulfillPaidOrderWithPrintful(supabase, env, order.orderId);
      order = await fetchOrderRecord(supabase, order.orderId) || order;
    }
    return { verified: true, status: "paid", order, session };
  }
  const saspaySessionId = (lookup.saspaySessionId || session?.saspaySessionId || "").trim() || null;
  let resolvedPaymentId = (session?.saspayPaymentId || "").trim() || null;
  if (!resolvedPaymentId && saspaySessionId) {
    const st = await getSasPayCheckoutSessionStatus(saspaySessionId, env);
    if (st.transactionId) {
      resolvedPaymentId = st.transactionId;
    } else if (st.sessionStatus === "CANCELLED" || st.sessionStatus === "EXPIRED") {
      const nextState = st.sessionStatus === "CANCELLED" ? "cancelled" : "failed";
      if (session) {
        const { data: updatedSess } = await supabase.from("checkout_sessions").update({ status: nextState, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("session_id", session.sessionId).select("*").maybeSingle();
        if (updatedSess) session = mapCheckoutSessionRow(updatedSess);
      }
      if (order) {
        await supabase.from("orders").update({ payment_status: nextState, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("order_id", order.orderId);
        await recordPaymentAttempt(supabase, {
          orderDbId: order.id,
          orderId: order.orderId,
          provider: "saspay",
          paymentReference: session?.paymentReference || order.orderId,
          saspaySessionId,
          amountUSD: order.totalUSD,
          currency: session?.chargeCurrency || "USD",
          status: nextState,
          rawPayload: st.raw
        });
        order = await fetchOrderRecord(supabase, order.orderId) || order;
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
    const fallbackStatus = session?.status === "cancelled" || order?.paymentStatus === "cancelled" ? "cancelled" : session?.status === "failed" || order?.paymentStatus === "failed" ? "failed" : "pending";
    return { verified: false, status: fallbackStatus, order, session };
  }
  const { data: conflictSess } = await supabase.from("checkout_sessions").select("session_id").eq("saspay_payment_id", resolvedPaymentId).maybeSingle();
  if (conflictSess && session && conflictSess.session_id !== session.sessionId) {
    return {
      verified: false,
      status: "failed",
      order,
      session,
      error: "Payment reference is already bound to another checkout session."
    };
  }
  const verification = await verifySasPayPayment(resolvedPaymentId, env);
  const metaOrderId = verification.metadata?.order_id ? String(verification.metadata.order_id).trim() : null;
  const metaSessionId = verification.metadata?.session_id ? String(verification.metadata.session_id).trim() : null;
  const metaRef = verification.metadata?.payment_reference ? String(verification.metadata.payment_reference).trim() : null;
  const extRef = verification.externalReference ? String(verification.externalReference).trim() : null;
  const metadataMismatch = metaOrderId && order && metaOrderId !== order.orderId || metaSessionId && session && metaSessionId !== session.sessionId || metaRef && session && metaRef !== session.paymentReference || extRef && session && extRef !== session.paymentReference && (!order || extRef !== order.orderId);
  if (metadataMismatch) {
    return {
      verified: false,
      status: "failed",
      order,
      session,
      error: "Verified SasPay payment metadata does not match this order."
    };
  }
  if (order) {
    const { data: conflictPayment } = await supabase.from("payments").select("order_id").eq("saspay_payment_id", verification.paymentId).maybeSingle();
    if (conflictPayment && conflictPayment.order_id !== order.id) {
      return {
        verified: false,
        status: "failed",
        order,
        session,
        error: "Payment transaction is already linked to another order."
      };
    }
  }
  if (!verification.verified || verification.status !== "paid") {
    if (verification.status === "failed" || verification.status === "cancelled") {
      if (session) {
        const { data: updatedSess } = await supabase.from("checkout_sessions").update({
          status: verification.status,
          saspay_payment_id: verification.paymentId,
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        }).eq("session_id", session.sessionId).select("*").maybeSingle();
        if (updatedSess) session = mapCheckoutSessionRow(updatedSess);
      }
      if (order) {
        await supabase.from("orders").update({ payment_status: verification.status, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("order_id", order.orderId);
        await recordPaymentAttempt(supabase, {
          orderDbId: order.id,
          orderId: order.orderId,
          provider: "saspay",
          paymentReference: session?.paymentReference || order.orderId,
          saspaySessionId,
          saspayPaymentId: verification.paymentId,
          amountUSD: order.totalUSD,
          currency: verification.currency || session?.chargeCurrency || "USD",
          status: verification.status,
          rawPayload: verification.raw
        });
        order = await fetchOrderRecord(supabase, order.orderId) || order;
      }
    }
    return { verified: false, status: verification.status, order, session, error: verification.error };
  }
  const expectedCurrency = String(session?.chargeCurrency || "USD").toUpperCase();
  const expectedAmount = Number(session?.chargeAmount ?? order?.totalUSD ?? 0);
  const tolerance = expectedCurrency === "XOF" ? 5 : 0.05;
  if (verification.currency && verification.currency !== expectedCurrency || typeof verification.amount === "number" && expectedAmount > 0 && verification.amount + tolerance < expectedAmount) {
    if (session) {
      await supabase.from("checkout_sessions").update({ status: "failed", updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("session_id", session.sessionId);
    }
    if (order) {
      await supabase.from("orders").update({ payment_status: "failed", updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("order_id", order.orderId);
    }
    return {
      verified: false,
      status: "failed",
      order,
      session,
      error: "Verified SasPay amount or currency does not match server order total."
    };
  }
  if (order) {
    await supabase.from("orders").update({ payment_status: "paid", updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("order_id", order.orderId);
    await recordPaymentAttempt(supabase, {
      orderDbId: order.id,
      orderId: order.orderId,
      provider: "saspay",
      paymentReference: session?.paymentReference || order.orderId,
      saspaySessionId,
      saspayPaymentId: verification.paymentId,
      amountUSD: order.totalUSD,
      currency: verification.currency || expectedCurrency,
      status: "paid",
      rawPayload: verification.raw
    });
  }
  if (session) {
    const { data: completedSess } = await supabase.from("checkout_sessions").update({
      status: "completed",
      saspay_payment_id: verification.paymentId,
      created_order_id: order?.orderId || session.createdOrderId,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    }).eq("session_id", session.sessionId).select("*").maybeSingle();
    if (completedSess) session = mapCheckoutSessionRow(completedSess);
  }
  if (order) {
    await fulfillPaidOrderWithPrintful(supabase, env, order.orderId);
    const latestOrder = await fetchOrderRecord(supabase, order.orderId) || order;
    await sendTransactionalEmail(
      {
        to: latestOrder.customerEmail,
        type: "payment_confirmation",
        language: latestOrder.language,
        order: latestOrder
      },
      env
    ).catch(() => {
    });
    return { verified: true, status: "paid", order: latestOrder, session };
  }
  return { verified: true, status: "paid", order, session };
}
var WEBHOOK_CORS_HEADERS = {
  Allow: "GET, HEAD, POST, OPTIONS",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Webhook-Signature, X-Webhook-Timestamp, X-Webhook-Event, X-PF-Webhook-Signature, X-Printful-Signature"
};
async function handleSasPayWebhookRequest(request, env) {
  const method = request.method.toUpperCase();
  if (method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: {
        ...WEBHOOK_CORS_HEADERS,
        "Cache-Control": "no-store"
      }
    });
  }
  if (method === "GET" || method === "HEAD") {
    const cfg = getSasPayConfig(env);
    const body = method === "HEAD" ? null : JSON.stringify({
      ok: true,
      service: "kilnie-saspay-webhook",
      status: "ready",
      environment: cfg.environment,
      webhookConfigured: Boolean(cfg.webhookSecret)
    });
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        ...WEBHOOK_CORS_HEADERS
      }
    });
  }
  if (method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405, WEBHOOK_CORS_HEADERS);
  }
  try {
    const rawBody = await request.text();
    if (!rawBody) {
      return jsonResponse({ received: true, status: "empty_ping_received" }, 200);
    }
    let payload = {};
    try {
      payload = JSON.parse(rawBody);
    } catch {
      payload = { raw: rawBody };
    }
    const eventType = String(request.headers.get("x-webhook-event") || payload?.event || payload?.type || "").trim().toLowerCase();
    const isTestOrPing = !eventType || eventType === "webhook.test" || eventType === "ping" || eventType === "test" || payload?.test === true || payload?.ping === true;
    const webhookSecret = getSasPayConfig(env).webhookSecret;
    if (!webhookSecret || isTestOrPing) {
      return jsonResponse({
        received: true,
        test: true,
        status: "ok",
        message: "SasPay webhook endpoint active and responding correctly."
      }, 200, WEBHOOK_CORS_HEADERS);
    }
    const sigCheck = await verifySasPayWebhookSignature(
      {
        rawBody,
        signatureHeader: request.headers.get("x-webhook-signature"),
        timestampHeader: request.headers.get("x-webhook-timestamp")
      },
      env
    );
    if (!sigCheck.valid) {
      return jsonResponse({ error: sigCheck.reason || "Invalid SasPay webhook signature." }, 401, WEBHOOK_CORS_HEADERS);
    }
    const data = payload?.data || {};
    if (eventType === "webhook.test") {
      return jsonResponse({ received: true, test: true }, 200, WEBHOOK_CORS_HEADERS);
    }
    const { client: supabase } = getServerlessSupabaseClient(env);
    if (!supabase) return jsonResponse({ error: "Database unavailable" }, 503, WEBHOOK_CORS_HEADERS);
    const paymentId = data?.id ? String(data.id).trim() : "";
    const reference = data?.reference ? String(data.reference).trim() : "";
    const externalReference = data?.external_reference ? String(data.external_reference).trim() : "";
    const saspaySessionId = data?.checkout_session ? String(data.checkout_session).trim() : "";
    const metadata = data?.metadata && typeof data.metadata === "object" ? data.metadata : {};
    const dedupKey = paymentId && eventType ? `saspay:${eventType}:${paymentId}` : "";
    if (dedupKey) {
      const { data: existingEvent } = await supabase.from("processed_webhooks").select("event_key").eq("event_key", dedupKey).maybeSingle();
      if (existingEvent) {
        return jsonResponse({ received: true, duplicate: true });
      }
    }
    let finalizationResult = null;
    if (eventType === "transaction.success" || eventType === "transaction.failed" || eventType === "transaction.cancelled" || eventType === "transaction.created") {
      finalizationResult = await verifyAndFinalizeSasPayOrder(supabase, env, {
        paymentId: paymentId || null,
        saspaySessionId: saspaySessionId || (metadata.saspay_session_id ? String(metadata.saspay_session_id) : null),
        reference: (metadata.payment_reference ? String(metadata.payment_reference) : null) || externalReference || reference || null,
        orderId: metadata.order_id ? String(metadata.order_id) : null,
        sessionId: metadata.session_id ? String(metadata.session_id) : null
      });
    }
    const isTransientPending = finalizationResult && finalizationResult.status === "pending" && Boolean(finalizationResult.error);
    if (dedupKey && !isTransientPending) {
      await supabase.from("processed_webhooks").upsert(
        {
          event_key: dedupKey,
          provider: "saspay",
          event_type: eventType,
          payment_id: paymentId
        },
        { onConflict: "event_key" }
      );
    }
    return jsonResponse({ received: true });
  } catch (err) {
    return jsonResponse({ error: redactSecretTokens(err?.message || "SasPay webhook error") }, 500);
  }
}
async function handlePrintfulWebhookRequest(request, env) {
  const method = request.method.toUpperCase();
  if (method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: {
        ...WEBHOOK_CORS_HEADERS,
        "Cache-Control": "no-store"
      }
    });
  }
  if (method === "GET" || method === "HEAD") {
    const body = method === "HEAD" ? null : JSON.stringify({
      ok: true,
      service: "kilnie-printful-webhook",
      status: "ready",
      webhookConfigured: Boolean(env.PRINTFUL_WEBHOOK_SECRET)
    });
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        ...WEBHOOK_CORS_HEADERS
      }
    });
  }
  if (method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405, WEBHOOK_CORS_HEADERS);
  }
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-pf-webhook-signature") || request.headers.get("x-printful-signature") || request.headers.get("x-pf-signature");
    if (!await verifyPrintfulWebhookSignature(rawBody, signature, env)) {
      return jsonResponse({ error: "Invalid Printful webhook signature." }, 401);
    }
    let payload;
    try {
      payload = JSON.parse(rawBody || "{}");
    } catch {
      return jsonResponse({ error: "Invalid Printful webhook JSON payload." }, 400);
    }
    const eventType = String(payload?.type || payload?.event || "").trim().toLowerCase();
    const isTestPing = !eventType || eventType === "webhook.test" || eventType === "ping" || eventType === "test" || payload?.test === true || payload?.ping === true;
    if (isTestPing) {
      return jsonResponse({ received: true, test: true, ok: true });
    }
    const { client: supabase } = getServerlessSupabaseClient(env);
    if (!supabase) return jsonResponse({ error: "Database unavailable" }, 503);
    if (eventType === "product_synced" || eventType === "product_updated") {
      try {
        const syncProductId = payload?.data?.sync_product?.id || payload?.data?.id || payload?.sync_product_id;
        const syncResult = syncProductId ? await fetchPrintfulSingleSyncProduct(syncProductId, env) : await fetchPrintfulSyncProducts(env);
        const { syncedCount } = await upsertServerlessSyncedProducts(supabase, syncResult.products);
        await saveLastPrintfulSyncLog(supabase, {
          timestamp: (/* @__PURE__ */ new Date()).toISOString(),
          totalFound: syncResult.totalFound,
          importedCount: syncedCount,
          failedCount: syncResult.failedCount,
          errors: syncResult.errors,
          status: syncResult.failedCount > 0 ? syncedCount > 0 ? "partial" : "failed" : "success"
        });
        return jsonResponse({
          received: true,
          productSynced: true,
          syncProductId: syncProductId ? Number(syncProductId) : null,
          totalFound: syncResult.totalFound,
          syncedCount,
          failedCount: syncResult.failedCount
        });
      } catch (syncErr) {
        return jsonResponse({ error: redactSecretTokens(syncErr.message || "Product sync failed") }, 500);
      }
    }
    if (eventType === "product_deleted") {
      const syncProductId = payload?.data?.sync_product?.id || payload?.data?.id || payload?.sync_product_id;
      if (syncProductId) {
        await supabase.from("products").delete().eq("printful_product_id", Number(syncProductId));
      }
      return jsonResponse({ received: true, productDeleted: true });
    }
    const pfOrder = payload?.data?.order || {};
    const shipment = payload?.data?.shipment || {};
    const externalId = pfOrder?.external_id ? String(pfOrder.external_id) : "";
    const pfOrderId = pfOrder?.id ? String(pfOrder.id) : "";
    let order = externalId ? await fetchOrderRecord(supabase, externalId) : null;
    if (!order && pfOrderId) {
      const { data: ordRow } = await supabase.from("orders").select("*, order_items(*)").eq("printful_order_id", pfOrderId).maybeSingle();
      if (ordRow) order = mapOrderRow(ordRow);
    }
    if (!order) {
      return jsonResponse({ received: true, ignored: true });
    }
    const trackingNumber = shipment?.tracking_number ? String(shipment.tracking_number) : order.trackingNumber;
    const trackingUrl = shipment?.tracking_url ? String(shipment.tracking_url) : order.trackingUrl;
    const nextFulfillment = eventType === "package_shipped" || pfOrder?.status === "fulfilled" ? "fulfilled" : eventType === "order_canceled" || pfOrder?.status === "canceled" ? "cancelled" : "processing";
    const pfDedupKey = `printful:${eventType}:${pfOrderId || order.orderId}:${trackingNumber || nextFulfillment}`;
    const { error: pfDedupErr } = await supabase.from("processed_webhooks").insert({
      event_key: pfDedupKey,
      provider: "printful",
      event_type: eventType,
      payment_id: pfOrderId || order.orderId
    });
    if (pfDedupErr && pfDedupErr.code === "23505") {
      return jsonResponse({ received: true, duplicate: true });
    }
    await supabase.from("orders").update({
      fulfillment_status: nextFulfillment,
      printful_order_id: pfOrderId || order.printfulOrderId,
      tracking_number: trackingNumber,
      tracking_url: trackingUrl,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    }).eq("order_id", order.orderId);
    const updated = await fetchOrderRecord(supabase, order.orderId);
    if (updated && eventType === "package_shipped") {
      await sendTransactionalEmail(
        {
          to: updated.customerEmail,
          type: "shipping_confirmation",
          language: updated.language,
          order: updated
        },
        env
      ).catch(() => {
      });
    }
    return jsonResponse({ received: true });
  } catch (err) {
    return jsonResponse({ error: redactSecretTokens(err?.message || "Printful webhook error") }, 500);
  }
}
async function handleApiRequest(request, env) {
  const url = new URL(request.url);
  const rewrittenPath = url.searchParams.get("__kilnie_path");
  if (rewrittenPath) {
    url.searchParams.delete("__kilnie_path");
    url.pathname = rewrittenPath.startsWith("/") ? rewrittenPath : `/${rewrittenPath}`;
  }
  const pathname = normalizeApiPathname(url.pathname);
  const method = request.method.toUpperCase();
  if (pathname === "/api/webhooks/saspay") {
    return handleSasPayWebhookRequest(request, env);
  }
  if (pathname === "/api/webhooks/printful") {
    return handlePrintfulWebhookRequest(request, env);
  }
  const { client: supabase, configured: supabaseConfigured } = getServerlessSupabaseClient(env);
  try {
    if ((pathname === "/api/health" || pathname === "/api" || pathname === "/api/index") && (method === "GET" || method === "HEAD")) {
      const caps = getSasPayCapabilities(env);
      const payload = {
        ok: true,
        runtime: typeof process !== "undefined" && process.env?.VERCEL ? "vercel-serverless" : "netlify-functions",
        service: "kilnie-api",
        supabaseConfigured,
        printfulConfigured: isPrintfulConfigured(env),
        saspayConfigured: caps.configured,
        saspayWebhookConfigured: caps.webhookConfigured,
        emailConfigured: isEmailConfigured(env)
      };
      return method === "HEAD" ? new Response(null, { status: 200, headers: { "Cache-Control": "no-store" } }) : jsonResponse(payload);
    }
    if (pathname === "/api/exchange-rates" && method === "GET") {
      return jsonResponse(await getExchangeRates());
    }
    if (pathname === "/api/settings" && method === "GET") {
      return jsonResponse(await getServerlessStoreSettings(supabase));
    }
    if (pathname === "/api/payments/capabilities" && method === "GET") {
      return jsonResponse(getSasPayCapabilities(env));
    }
    if (pathname === "/api/admin/auth/status" && method === "GET") {
      const envConfigured = Boolean(getEnvAdminPasscodeWeb(env));
      const storedHash = await getStoredAdminHash(supabase);
      const needsSetup = !envConfigured && !storedHash;
      const token = extractBearerToken(request);
      const authenticated = token ? await verifyAdminTokenWeb(token, env) : false;
      return jsonResponse({ envConfigured, needsSetup, authenticated });
    }
    if (pathname === "/api/admin/auth/setup" && method === "POST") {
      const envConfigured = Boolean(getEnvAdminPasscodeWeb(env));
      const existingHash = await getStoredAdminHash(supabase);
      if (envConfigured || existingHash) {
        return jsonResponse({ error: "Store management credentials are already configured." }, 409);
      }
      if (!supabase) {
        return jsonResponse(
          { error: "Set ADMIN_PASSCODE or configure Supabase secrets in server environment variables before running setup." },
          503
        );
      }
      const body = await request.json().catch(() => ({}));
      const password = body?.password;
      if (typeof password !== "string" || password.length < 8) {
        return jsonResponse({ error: "Password must be at least 8 characters long." }, 400);
      }
      const hash = await hashPasswordWeb(password);
      const { error: saveErr } = await supabase.from("admin_config").upsert(
        {
          id: "primary",
          password_hash: hash,
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        },
        { onConflict: "id" }
      );
      if (saveErr) {
        return jsonResponse({ error: redactSecretTokens(`Failed to store admin credentials: ${saveErr.message}`) }, 500);
      }
      const token = await signAdminTokenWeb(env);
      if (!token) {
        return jsonResponse({ error: "Configure ADMIN_SESSION_SECRET or SUPABASE_SERVICE_ROLE_KEY." }, 503);
      }
      return jsonResponse({ success: true, token });
    }
    if (pathname === "/api/admin/auth/login" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const password = body?.password;
      if (typeof password !== "string" || !password) {
        return jsonResponse({ error: "Passcode is required." }, 400);
      }
      const envConfigured = Boolean(getEnvAdminPasscodeWeb(env));
      let valid = false;
      if (envConfigured) {
        valid = verifyEnvPasscodeWeb(password, env);
      } else {
        const storedHash = await getStoredAdminHash(supabase);
        if (!storedHash) {
          return jsonResponse({ error: "No admin passcode configured yet. Complete initial setup first." }, 400);
        }
        valid = await verifyPasswordWeb(password, storedHash);
      }
      if (!valid) {
        return jsonResponse({ error: "Invalid store owner passcode." }, 401);
      }
      const token = await signAdminTokenWeb(env);
      if (!token) {
        return jsonResponse({ error: "Configure ADMIN_PASSCODE or ADMIN_SESSION_SECRET in server environment variables." }, 503);
      }
      return jsonResponse({ success: true, token });
    }
    if (pathname === "/api/products" && method === "GET") {
      let result = await getAllServerlessProducts(supabase, false, true);
      const category = url.searchParams.get("category");
      const collection = url.searchParams.get("collection");
      const search = url.searchParams.get("search");
      const sort = url.searchParams.get("sort");
      const isBestSeller = url.searchParams.get("isBestSeller");
      const isNewArrival = url.searchParams.get("isNewArrival");
      if (category && category !== "All") {
        result = result.filter((p) => p.category.toLowerCase() === category.toLowerCase());
      }
      if (collection && collection !== "All") {
        result = result.filter((p) => (p.collection || "Signature").toLowerCase() === collection.toLowerCase());
      }
      if (isBestSeller === "true") {
        result = result.filter((p) => p.isBestSeller);
      }
      if (isNewArrival === "true") {
        result = result.filter((p) => p.isNewArrival);
      }
      if (search) {
        const q = search.toLowerCase();
        result = result.filter(
          (p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) || (p.collection || "").toLowerCase().includes(q)
        );
      }
      if (sort === "price-asc") {
        result.sort((a, b) => a.price - b.price);
      } else if (sort === "price-desc") {
        result.sort((a, b) => b.price - a.price);
      } else if (sort === "newest") {
        result.sort((a, b) => (b.isNewArrival ? 1 : 0) - (a.isNewArrival ? 1 : 0));
      } else if (sort === "popularity") {
        result.sort((a, b) => (b.isBestSeller ? 1 : 0) - (a.isBestSeller ? 1 : 0));
      }
      return jsonResponse(result);
    }
    if (pathname.startsWith("/api/products/") && method === "GET") {
      const id = decodeURIComponent(pathname.slice("/api/products/".length)).trim();
      const prod = await getServerlessProductById(supabase, id, false, true);
      if (!prod) return jsonResponse({ error: "Product not found" }, 404);
      return jsonResponse(prod);
    }
    if (pathname === "/api/categories" && method === "GET") {
      const published = await getAllServerlessProducts(supabase, false, true);
      const dynamicCategories = Array.from(new Set(published.map((p) => p.category).filter(Boolean)));
      return jsonResponse(["All", ...dynamicCategories]);
    }
    if (pathname === "/api/collections" && method === "GET") {
      const published = await getAllServerlessProducts(supabase, false, true);
      const map = /* @__PURE__ */ new Map();
      for (const p of published) {
        const colName = p.collection || "Signature";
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
    if (pathname === "/api/admin/status" && method === "GET") {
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
    if (pathname === "/api/admin/printful/register-webhook" && method === "POST") {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!isPrintfulConfigured(env)) {
        return jsonResponse({ error: "PRINTFUL_API_KEY environment variable is not configured." }, 400);
      }
      const body = await request.json().catch(() => ({}));
      const customWebhookUrl = typeof body?.webhookUrl === "string" ? body.webhookUrl.trim() : "";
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
      return jsonResponse({ error: reg.error || "Failed to register webhook with Printful." }, 400);
    }
    if (pathname === "/api/admin/saspay/verify-connection" && method === "POST") {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      const connection = await testSasPayConnection(env);
      return jsonResponse({
        ...connection,
        capabilities: getSasPayCapabilities(env)
      });
    }
    if (pathname === "/api/admin/products" && method === "GET") {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      return jsonResponse(await getAllServerlessProducts(supabase, true, false));
    }
    if (pathname === "/api/admin/customers" && method === "GET") {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!supabase) return jsonResponse([]);
      const [profilesRes, ordersRes] = await Promise.all([
        supabase.from("profiles").select("id, first_name, last_name, email, country, currency, language, newsletter_subscribed, deletion_requested_at, created_at").order("created_at", { ascending: false }).limit(200),
        supabase.from("orders").select("customer_email, total_usd, payment_status")
      ]);
      if (profilesRes.error) {
        return jsonResponse({ error: redactSecretTokens(profilesRes.error.message) }, 500);
      }
      const orderStats = /* @__PURE__ */ new Map();
      for (const o of ordersRes.data || []) {
        const em = String(o.customer_email || "").toLowerCase();
        if (!em) continue;
        const curr = orderStats.get(em) || { count: 0, totalSpentUSD: 0 };
        curr.count += 1;
        if (o.payment_status === "paid") {
          curr.totalSpentUSD += Number(o.total_usd || 0);
        }
        orderStats.set(em, curr);
      }
      const customers = (profilesRes.data || []).map((p) => {
        const em = String(p.email || "").toLowerCase();
        const stats = orderStats.get(em) || { count: 0, totalSpentUSD: 0 };
        return {
          id: p.id,
          firstName: p.first_name || "",
          lastName: p.last_name || "",
          email: p.email,
          country: p.country || "",
          currency: p.currency || "USD",
          language: p.language || "en",
          newsletterSubscribed: Boolean(p.newsletter_subscribed),
          deletionRequestedAt: p.deletion_requested_at || null,
          createdAt: p.created_at,
          orderCount: stats.count,
          totalSpentUSD: Number(stats.totalSpentUSD.toFixed(2))
        };
      });
      return jsonResponse(customers);
    }
    if (pathname === "/api/admin/printful/products" && method === "GET") {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!isPrintfulConfigured(env)) {
        return jsonResponse({ error: "PRINTFUL_API_KEY is not configured." }, 400);
      }
      const syncResult = await fetchPrintfulSyncProducts(env);
      return jsonResponse({
        count: syncResult.products.length,
        totalFound: syncResult.totalFound,
        products: syncResult.products
      });
    }
    if (pathname.startsWith("/api/admin/products/") && method === "PUT") {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!supabase) return jsonResponse({ error: "Supabase configuration required." }, 503);
      const id = decodeURIComponent(pathname.slice("/api/admin/products/".length)).trim();
      const body = await request.json().catch(() => ({}));
      if (body.price !== void 0 && (typeof body.price !== "number" || body.price < 0)) {
        return jsonResponse({ error: "Retail price must be a non-negative number." }, 400);
      }
      if (body.isPublished === true && typeof body.price === "number" && body.price <= 0) {
        return jsonResponse({ error: "Set a retail price greater than $0.00 before publishing." }, 400);
      }
      if (Array.isArray(body.images)) {
        for (const rawUrl of body.images) {
          if (!isAllowedProductImageUrl(String(rawUrl))) {
            return jsonResponse({ error: "Product image URLs must use https://, http://, or /src/assets/ paths." }, 400);
          }
        }
      }
      const dbUpdates = { updated_at: (/* @__PURE__ */ new Date()).toISOString() };
      if (typeof body.name === "string") dbUpdates.name = body.name.trim();
      if (typeof body.category === "string") dbUpdates.category_name = body.category.trim();
      if (typeof body.collection === "string") dbUpdates.collection_name = body.collection.trim();
      if (typeof body.price === "number") dbUpdates.price = body.price;
      if (body.compareAtPrice === null || typeof body.compareAtPrice === "number") {
        dbUpdates.compare_at_price = body.compareAtPrice;
      }
      if (typeof body.description === "string") dbUpdates.description = body.description.trim();
      if (typeof body.materialInfo === "string") dbUpdates.material_info = body.materialInfo.trim();
      if (typeof body.careInstructions === "string") dbUpdates.care_instructions = body.careInstructions.trim();
      if (typeof body.isPublished === "boolean") dbUpdates.is_published = body.isPublished;
      if (typeof body.isBestSeller === "boolean") dbUpdates.is_best_seller = body.isBestSeller;
      if (typeof body.isNewArrival === "boolean") dbUpdates.is_new_arrival = body.isNewArrival;
      const { error: updErr } = await supabase.from("products").update(dbUpdates).eq("id", id);
      if (updErr) {
        return jsonResponse({ error: redactSecretTokens(`Failed to update product: ${updErr.message}`) }, 500);
      }
      if (Array.isArray(body.images)) {
        const cleanUrls = Array.from(
          new Set(body.images.map((u) => String(u).trim()).filter(isAllowedProductImageUrl))
        );
        await supabase.from("product_images").delete().eq("product_id", id);
        if (cleanUrls.length > 0) {
          await supabase.from("product_images").insert(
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
          await supabase.from("product_variants").update({
            in_stock: Boolean(v.inStock),
            price: v.price !== void 0 ? v.price : null,
            updated_at: (/* @__PURE__ */ new Date()).toISOString()
          }).eq("id", v.id).eq("product_id", id);
        }
      }
      const updated = await getServerlessProductById(supabase, id, true, false);
      if (!updated) return jsonResponse({ error: "Product not found" }, 404);
      return jsonResponse({ success: true, product: updated });
    }
    if (pathname === "/api/printful/sync" && method === "POST") {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!isPrintfulConfigured(env)) {
        return jsonResponse({ error: "PRINTFUL_API_KEY environment variable is not configured." }, 400);
      }
      if (!supabase) {
        return jsonResponse({ error: "Supabase must be configured to persist Printful catalog." }, 503);
      }
      const syncResult = await fetchPrintfulSyncProducts(env);
      const { syncedCount, products } = await upsertServerlessSyncedProducts(supabase, syncResult.products);
      await saveLastPrintfulSyncLog(supabase, {
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        totalFound: syncResult.totalFound,
        importedCount: syncedCount,
        failedCount: syncResult.failedCount,
        errors: syncResult.errors,
        status: syncResult.failedCount > 0 ? syncedCount > 0 ? "partial" : "failed" : "success"
      });
      return jsonResponse({
        success: true,
        message: syncResult.totalFound > 0 ? `Successfully found ${syncResult.totalFound} product(s) in Printful and imported ${syncedCount} into KILNIE storefront.` : "Connected to Printful, but 0 sync products were found in your store.",
        totalFound: syncResult.totalFound,
        syncedCount,
        failedCount: syncResult.failedCount,
        errors: syncResult.errors,
        persistedToSupabase: true,
        productsCount: products.length
      });
    }
    if (pathname === "/api/admin/orders" && method === "GET") {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!supabase) return jsonResponse([]);
      const { data, error } = await supabase.from("orders").select("*, order_items(*)").order("created_at", { ascending: false }).limit(100);
      if (error) return jsonResponse({ error: redactSecretTokens(`Failed to fetch orders: ${error.message}`) }, 500);
      return jsonResponse((data || []).map(mapOrderRow));
    }
    if (pathname.startsWith("/api/admin/orders/") && pathname.endsWith("/sync-fulfillment") && method === "POST") {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!supabase) return jsonResponse({ error: "Database unavailable" }, 503);
      const orderId = decodeURIComponent(
        pathname.slice("/api/admin/orders/".length, -"/sync-fulfillment".length)
      ).trim();
      const order = await fetchOrderRecord(supabase, orderId);
      if (!order) return jsonResponse({ error: "Order not found" }, 404);
      if (!order.printfulOrderId && order.paymentStatus === "paid") {
        const dispatch = await fulfillPaidOrderWithPrintful(supabase, env, order.orderId);
        const updated2 = await fetchOrderRecord(supabase, order.orderId);
        return jsonResponse({ success: dispatch.triggered, order: updated2, error: dispatch.error });
      }
      if (!order.printfulOrderId) {
        return jsonResponse({ error: "Order has not been paid or submitted to Printful yet." }, 400);
      }
      const pfStatus = await fetchPrintfulOrderStatus(order.printfulOrderId, env);
      if (!pfStatus.ok) {
        return jsonResponse({ error: redactSecretTokens(pfStatus.error || "Failed to query Printful order status") }, 502);
      }
      const nextFulfillment = pfStatus.status === "fulfilled" ? "fulfilled" : pfStatus.status === "canceled" ? "cancelled" : "processing";
      const previousTracking = order.trackingNumber;
      await supabase.from("orders").update({
        fulfillment_status: nextFulfillment,
        tracking_number: pfStatus.trackingNumber ?? order.trackingNumber,
        tracking_url: pfStatus.trackingUrl ?? order.trackingUrl,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      }).eq("order_id", order.orderId);
      const updated = await fetchOrderRecord(supabase, order.orderId);
      if (updated && pfStatus.trackingNumber && pfStatus.trackingNumber !== previousTracking) {
        await sendTransactionalEmail(
          {
            to: updated.customerEmail,
            type: nextFulfillment === "fulfilled" ? "shipping_confirmation" : "tracking_update",
            language: updated.language,
            order: updated
          },
          env
        ).catch(() => {
        });
      }
      return jsonResponse({ success: true, order: updated });
    }
    if (pathname === "/api/admin/settings" && method === "PUT") {
      const denied = await requireAdminAuth(request, env);
      if (denied) return denied;
      if (!supabase) return jsonResponse({ error: "Supabase configuration required." }, 503);
      const current = await getServerlessStoreSettings(supabase);
      const body = await request.json().catch(() => ({}));
      const next = {
        storeName: typeof body.storeName === "string" ? body.storeName.trim() : current.storeName,
        tagline: typeof body.tagline === "string" ? body.tagline.trim() : current.tagline,
        announcementEn: typeof body.announcementEn === "string" ? body.announcementEn.trim() : current.announcementEn,
        announcementFr: typeof body.announcementFr === "string" ? body.announcementFr.trim() : current.announcementFr,
        freeShippingThresholdUSD: typeof body.freeShippingThresholdUSD === "number" && body.freeShippingThresholdUSD >= 0 ? body.freeShippingThresholdUSD : current.freeShippingThresholdUSD,
        supportEmail: typeof body.supportEmail === "string" ? body.supportEmail.trim() : current.supportEmail
      };
      const { error } = await supabase.from("store_settings").upsert(
        {
          id: "primary",
          store_name: next.storeName,
          tagline: next.tagline,
          announcement_en: next.announcementEn,
          announcement_fr: next.announcementFr,
          free_shipping_threshold_usd: next.freeShippingThresholdUSD,
          support_email: next.supportEmail,
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        },
        { onConflict: "id" }
      );
      if (error) {
        return jsonResponse({ error: redactSecretTokens(`Failed to save store settings: ${error.message}`) }, 500);
      }
      return jsonResponse({ success: true, settings: await getServerlessStoreSettings(supabase) });
    }
    if (pathname === "/api/shipping/rates" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const { items, recipient } = body || {};
      if (!recipient?.country || !recipient?.addressLine || !recipient?.city || !recipient?.postalCode) {
        return jsonResponse({ available: false, error: "Complete shipping address is required for live rates." }, 400);
      }
      if (!isPrintfulConfigured(env)) {
        return jsonResponse({ available: false, reason: "PRINTFUL_API_KEY not configured" });
      }
      const published = await getAllServerlessProducts(supabase, false, true);
      const shippingItems = [];
      if (Array.isArray(items)) {
        for (const item of items) {
          const prod = published.find((p) => p.id === item.productId);
          if (!prod) continue;
          const variant = prod.variants.find((v) => v.color === item.color && v.size === item.size && v.inStock);
          if (!variant) continue;
          shippingItems.push({
            variant_id: variant.printfulVariantId,
            quantity: Math.max(1, Math.floor(Number(item.quantity) || 1))
          });
        }
      }
      if (shippingItems.length === 0) {
        return jsonResponse({ available: false, error: "No valid cart items." }, 400);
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
    if (pathname === "/api/cart/calculate" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const items = Array.isArray(body.items) ? body.items : [];
      const currency = ["USD", "EUR", "GBP", "XOF"].includes(body.currency) ? body.currency : "USD";
      const [published, fxSnapshot, settings, discountRatio] = await Promise.all([
        getAllServerlessProducts(supabase, false, true),
        getExchangeRates(),
        getServerlessStoreSettings(supabase),
        resolveServerlessDiscountPercent(supabase, body.discountCode)
      ]);
      let subtotalUSD = 0;
      const shippingItems = [];
      for (const item of items) {
        const prod = published.find((p) => p.id === item.productId);
        if (!prod) continue;
        const variant = prod.variants.find((v) => v.color === item.color && v.size === item.size && v.inStock);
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
      if (shippingItems.length > 0 && recip?.country && recip?.addressLine && recip?.city && recip?.postalCode && isPrintfulConfigured(env)) {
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
        if (pfRate.available && typeof pfRate.lowestRateUSD === "number") {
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
    if (pathname === "/api/checkout/initiate" && method === "POST") {
      if (!supabase) {
        return jsonResponse({ error: "Database configuration required for checkout." }, 503);
      }
      const body = await request.json().catch(() => ({}));
      const { items, shippingAddress, customerEmail, currency = "USD", language = "en", discountCode } = body || {};
      if (!Array.isArray(items) || items.length === 0 || !customerEmail || !shippingAddress) {
        return jsonResponse({ error: "Missing required checkout information." }, 400);
      }
      if (!shippingAddress.fullName || !shippingAddress.addressLine || !shippingAddress.city || !shippingAddress.postalCode || !shippingAddress.country) {
        return jsonResponse({ error: "Complete shipping address is required for checkout." }, 400);
      }
      const emailClean = String(customerEmail).trim().toLowerCase();
      if (!emailClean.includes("@")) {
        return jsonResponse({ error: "A valid email address is required." }, 400);
      }
      const rawIdempKey = (request.headers.get("x-idempotency-key") || "").trim();
      if (rawIdempKey) {
        const { data: existingOrder } = await supabase.from("orders").select("order_id, payment_status").eq("idempotency_key", rawIdempKey).maybeSingle();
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
      const orderItems = [];
      const shippingItems = [];
      for (const item of items) {
        const prod = published.find((p) => p.id === item.productId);
        if (!prod) {
          return jsonResponse({ error: `Product unavailable: ${item.productId}` }, 400);
        }
        const variant = prod.variants.find((v) => v.color === item.color && v.size === item.size && v.inStock);
        if (!variant) {
          return jsonResponse(
            { error: `Selected variant (${item.color} / ${item.size}) is currently unavailable.` },
            400
          );
        }
        const rawQty = Number(item.quantity);
        if (!Number.isFinite(rawQty) || rawQty < 1 || rawQty > 100) {
          return jsonResponse({ error: "Item quantity must be between 1 and 100." }, 400);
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
            address1: String(shippingAddress.addressLine || ""),
            city: String(shippingAddress.city || ""),
            country_code: resolveCountryCode(shippingAddress.country),
            zip: String(shippingAddress.postalCode || "")
          },
          shippingItems,
          env
        );
        if (pfRate.available && typeof pfRate.lowestRateUSD === "number") {
          shippingUSD = subtotalUSD >= threshold ? 0 : pfRate.lowestRateUSD;
        }
      }
      const taxUSD = 0;
      const totalUSD = Number(Math.max(0, subtotalUSD - discountUSD + shippingUSD + taxUSD).toFixed(2));
      if (totalUSD <= 0) {
        return jsonResponse({ error: "Order total must be greater than zero." }, 400);
      }
      const targetCurrency = ["USD", "EUR", "GBP", "XOF"].includes(currency) ? currency : "USD";
      const displayRate = fxSnapshot.rates[targetCurrency] || 1;
      const xofRate = fxSnapshot.rates.XOF || 605;
      const payableDisplayAmount = targetCurrency === "XOF" ? Math.round(totalUSD * displayRate) : Number((totalUSD * displayRate).toFixed(2));
      const payableXOF = Math.max(100, Math.round(totalUSD * xofRate));
      const chargeCurrency = targetCurrency === "XOF" ? "XOF" : "USD";
      const chargeAmount = chargeCurrency === "XOF" ? payableXOF : totalUSD;
      const orderId = "KIL-" + randomHexUpper(3);
      const sessionId = "CHK-" + randomHexUpper(4);
      const paymentReference = "SAS-" + randomHexUpper(6);
      const idempotencyKey = rawIdempKey || `ord_${Date.now()}_${paymentReference}`;
      const origin = resolvePublicBaseUrl(url, env);
      const { data: profileRow } = await supabase.from("profiles").select("id").eq("email", emailClean).maybeSingle();
      const { data: insertedOrder, error: orderErr } = await supabase.from("orders").insert({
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
        language: language === "fr" ? "fr" : "en",
        payment_status: "pending",
        fulfillment_status: "unfulfilled"
      }).select("*").single();
      if (orderErr || !insertedOrder) {
        return jsonResponse({ error: redactSecretTokens(orderErr?.message || "Failed to create order record.") }, 500);
      }
      if (orderItems.length > 0) {
        await supabase.from("order_items").insert(
          orderItems.map((it) => ({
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
      await supabase.from("checkout_sessions").insert({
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
        language: language === "fr" ? "fr" : "en",
        payment_provider: "saspay",
        status: "pending",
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
          customerName: String(shippingAddress.fullName || "KILNIE Customer"),
          customerPhone: String(shippingAddress.phone || ""),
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
        await supabase.from("checkout_sessions").update({ status: "failed" }).eq("session_id", sessionId);
        await supabase.from("orders").update({ payment_status: "failed" }).eq("order_id", orderId);
        await recordPaymentAttempt(supabase, {
          orderDbId: insertedOrder.id,
          orderId,
          provider: "saspay",
          paymentReference,
          amountUSD: totalUSD,
          currency: chargeCurrency,
          status: "failed",
          rawPayload: saspayRes.raw || { error: saspayRes.error }
        });
        return jsonResponse(
          { success: false, error: redactSecretTokens(saspayRes.error || "Failed to initialize SasPay hosted checkout.") },
          502
        );
      }
      await supabase.from("checkout_sessions").update({ saspay_session_id: saspayRes.saspaySessionId, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("session_id", sessionId);
      await recordPaymentAttempt(supabase, {
        orderDbId: insertedOrder.id,
        orderId,
        provider: "saspay",
        paymentReference,
        saspaySessionId: saspayRes.saspaySessionId,
        amountUSD: totalUSD,
        currency: chargeCurrency,
        status: "pending",
        rawPayload: saspayRes.raw
      });
      const createdOrderRecord = await fetchOrderRecord(supabase, orderId);
      if (createdOrderRecord) {
        await sendTransactionalEmail(
          {
            to: emailClean,
            type: "order_confirmation",
            language: language === "fr" ? "fr" : "en",
            firstName: String(shippingAddress.fullName || "").split(" ")[0] || void 0,
            order: createdOrderRecord
          },
          env
        ).catch(() => {
        });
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
    if (pathname.startsWith("/api/checkout/session/") && method === "GET") {
      if (!supabase) return jsonResponse({ error: "Database unavailable" }, 503);
      const param = decodeURIComponent(pathname.slice("/api/checkout/session/".length)).trim();
      let { data: session } = await supabase.from("checkout_sessions").select("*").eq("session_id", param).maybeSingle();
      if (!session) {
        const res = await supabase.from("checkout_sessions").select("*").eq("payment_reference", param).maybeSingle();
        session = res.data;
      }
      if (!session) {
        const res = await supabase.from("checkout_sessions").select("*").eq("created_order_id", param).maybeSingle();
        session = res.data;
      }
      if (!session) return jsonResponse({ error: "Checkout session not found" }, 404);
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
    if (pathname === "/api/payments/saspay/verify" && method === "POST") {
      if (!supabase) return jsonResponse({ error: "Database unavailable" }, 503);
      const body = await request.json().catch(() => ({}));
      const cleanOrderId = body.orderId ? String(body.orderId).trim() : null;
      const cleanSessionId = body.sessionId ? String(body.sessionId).trim() : null;
      const cleanReference = body.reference ? String(body.reference).trim() : null;
      const cleanPaymentId = body.paymentId ? String(body.paymentId).trim() : null;
      if (!cleanOrderId && !cleanSessionId && !cleanReference && !cleanPaymentId) {
        return jsonResponse({ error: "Order ID, session ID, reference, or payment ID is required." }, 400);
      }
      const result = await verifyAndFinalizeSasPayOrder(supabase, env, {
        orderId: cleanOrderId,
        sessionId: cleanSessionId,
        reference: cleanReference,
        paymentId: cleanPaymentId
      });
      if (!result.session && !result.order) {
        return jsonResponse({ error: result.error || "Order or checkout session not found." }, 404);
      }
      return jsonResponse({
        verified: result.verified,
        status: result.status,
        order: result.order ? {
          orderId: result.order.orderId,
          paymentStatus: result.order.paymentStatus,
          fulfillmentStatus: result.order.fulfillmentStatus,
          printfulOrderId: result.order.printfulOrderId || null,
          trackingNumber: result.order.trackingNumber || null,
          trackingUrl: result.order.trackingUrl || null,
          shippingAddress: result.order.shippingAddress ? {
            city: result.order.shippingAddress.city || "",
            country: result.order.shippingAddress.country || ""
          } : void 0,
          totalUSD: result.order.totalUSD,
          currency: result.order.currency
        } : null,
        session: result.session ? {
          sessionId: result.session.sessionId,
          paymentReference: result.session.paymentReference,
          status: result.session.status,
          displayCurrency: result.session.displayCurrency,
          payableDisplayAmount: result.session.payableDisplayAmount,
          chargeCurrency: result.session.chargeCurrency,
          chargeAmount: result.session.chargeAmount,
          createdOrderId: result.session.createdOrderId || null
        } : null,
        error: result.error
      });
    }
    if (pathname === "/api/orders/track" && method === "GET") {
      if (!supabase) return jsonResponse({ error: "Order tracking unavailable" }, 503);
      const orderId = String(url.searchParams.get("orderId") || "").trim();
      const email = String(url.searchParams.get("email") || "").trim().toLowerCase();
      if (!orderId || !email) {
        return jsonResponse({ error: "Order number and email address are required." }, 400);
      }
      const order = await fetchOrderRecord(supabase, orderId);
      if (!order || order.customerEmail.toLowerCase() !== email) {
        return jsonResponse({ error: "No matching order found for that order number and email." }, 404);
      }
      return jsonResponse({ order });
    }
    if (pathname.startsWith("/api/orders/") && method === "GET") {
      if (!supabase) return jsonResponse({ error: "Order not found" }, 404);
      const orderId = decodeURIComponent(pathname.slice("/api/orders/".length)).trim();
      const order = await fetchOrderRecord(supabase, orderId);
      if (!order) return jsonResponse({ error: "Order not found" }, 404);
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
          shippingAddress: order.shippingAddress ? {
            city: order.shippingAddress.city,
            country: order.shippingAddress.country
          } : void 0,
          createdAt: order.createdAt
        }
      });
    }
    if (pathname === "/api/customer/orders" && method === "GET") {
      if (!supabase) return jsonResponse({ error: "Authentication required." }, 401);
      const token = extractBearerToken(request);
      if (!token) return jsonResponse({ error: "Authentication required." }, 401);
      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data?.user?.email) {
        return jsonResponse({ error: "Authentication required." }, 401);
      }
      const { data: orderRows, error: ordErr } = await supabase.from("orders").select("*, order_items(*)").eq("customer_email", data.user.email.toLowerCase()).order("created_at", { ascending: false });
      if (ordErr) {
        return jsonResponse({ error: redactSecretTokens(`Failed to load your orders: ${ordErr.message}`) }, 500);
      }
      return jsonResponse({ orders: (orderRows || []).map(mapOrderRow) });
    }
    if (pathname === "/api/customer/welcome-email" && method === "POST") {
      if (!supabase) return jsonResponse({ error: "Authentication required." }, 401);
      const token = extractBearerToken(request);
      if (!token) return jsonResponse({ error: "Authentication required." }, 401);
      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data?.user?.email) {
        return jsonResponse({ error: "Authentication required." }, 401);
      }
      const body = await request.json().catch(() => ({}));
      const firstName = typeof body?.firstName === "string" && body.firstName.trim() ? body.firstName.trim() : data.user.user_metadata?.first_name || "";
      const language = body?.language === "fr" ? "fr" : "en";
      const emailRes = await sendTransactionalEmail(
        {
          to: data.user.email.toLowerCase(),
          type: "registration",
          language,
          firstName
        },
        env
      );
      return jsonResponse({ sent: emailRes.sent, reason: emailRes.reason });
    }
    if (pathname === "/api/customer/delete-request" && method === "POST") {
      if (!supabase) return jsonResponse({ error: "Authentication required." }, 401);
      const token = extractBearerToken(request);
      if (!token) return jsonResponse({ error: "Authentication required." }, 401);
      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data?.user?.id) {
        return jsonResponse({ error: "Authentication required." }, 401);
      }
      await supabase.from("profiles").update({
        deletion_requested_at: (/* @__PURE__ */ new Date()).toISOString(),
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      }).eq("user_id", data.user.id);
      return jsonResponse({ success: true });
    }
    if ((pathname === "/api/newsletter/subscribe" || pathname === "/api/newsletter") && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!email || !email.includes("@")) {
        return jsonResponse({ error: "Invalid email address" }, 400);
      }
      if (supabase) {
        await supabase.from("newsletter_subscribers").upsert({ email }, { onConflict: "email" });
      }
      return jsonResponse({ success: true, message: "Successfully subscribed to the KILNIE newsletter." });
    }
    if (pathname === "/api/contact" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const name = typeof body?.name === "string" ? body.name.trim() : "";
      const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
      const message = typeof body?.message === "string" ? body.message.trim() : "";
      if (!name || !email.includes("@") || message.length < 5) {
        return jsonResponse({ error: "Please provide your name, a valid email, and a message." }, 400);
      }
      if (supabase) {
        const { error } = await supabase.from("contact_messages").insert({ name, email, message });
        if (error) {
          return jsonResponse({ error: redactSecretTokens(`Failed to store contact message: ${error.message}`) }, 500);
        }
      }
      return jsonResponse({ success: true, message: "Your inquiry has been saved." });
    }
    return jsonResponse({ error: "API route not found" }, 404);
  } catch (err) {
    return jsonResponse({ error: redactSecretTokens(err?.message || "Internal server error") }, 500);
  }
}
export {
  handleApiRequest,
  handlePrintfulWebhookRequest,
  handleSasPayWebhookRequest,
  jsonResponse,
  resolveRuntimeKilnieEnv
};
