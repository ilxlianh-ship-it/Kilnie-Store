export type SupportedCurrency = 'USD' | 'EUR' | 'GBP' | 'XOF';

export interface ExchangeRatesSnapshot {
  base: 'USD';
  rates: Record<SupportedCurrency, number>;
  source: 'live' | 'fallback';
  updatedAt: string;
}

const FALLBACK_RATES: Record<SupportedCurrency, number> = {
  USD: 1.0,
  EUR: 0.92,
  GBP: 0.79,
  XOF: 605.0
};

let cachedRates: ExchangeRatesSnapshot | null = null;
let lastFetchAttemptMs = 0;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export async function getExchangeRates(): Promise<ExchangeRatesSnapshot> {
  const now = Date.now();
  if (cachedRates && now - lastFetchAttemptMs < CACHE_TTL_MS && cachedRates.source === 'live') {
    return cachedRates;
  }

  lastFetchAttemptMs = now;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch('https://open.er-api.com/v6/latest/USD', {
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
          base: 'USD',
          rates: {
            USD: 1.0,
            EUR: eur,
            GBP: gbp,
            XOF: xof
          },
          source: 'live',
          updatedAt: json.time_last_update_utc || new Date().toISOString()
        };
        return cachedRates;
      }
    }
  } catch {
    // Fall through to cached or fallback snapshot
  }

  if (cachedRates) {
    return cachedRates;
  }

  return {
    base: 'USD',
    rates: { ...FALLBACK_RATES },
    source: 'fallback',
    updatedAt: new Date().toISOString()
  };
}
