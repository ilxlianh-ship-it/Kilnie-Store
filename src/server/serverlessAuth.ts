import crypto from 'node:crypto';

export interface ServerlessAuthEnv {
  ADMIN_PASSCODE?: string;
  ADMIN_SESSION_SECRET?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SASPAY_API_KEY?: string;
}

const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const PBKDF2_ITERATIONS = 100_000;

function readAuthEnv(key: keyof ServerlessAuthEnv, env?: ServerlessAuthEnv): string {
  if (env && typeof env[key] === 'string') {
    return String(env[key]).trim();
  }
  if (typeof process !== 'undefined' && process.env && typeof process.env[key] === 'string') {
    return String(process.env[key]).trim();
  }
  return '';
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[a-f0-9]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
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

export function getEnvAdminPasscodeWeb(env?: ServerlessAuthEnv): string {
  return readAuthEnv('ADMIN_PASSCODE', env);
}

export function verifyEnvPasscodeWeb(candidate: string, env?: ServerlessAuthEnv): boolean {
  const expected = getEnvAdminPasscodeWeb(env);
  if (!expected || !candidate) return false;
  return timingSafeEqualStrings(candidate, expected);
}

export async function hashPasswordWeb(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const encoder = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    baseKey,
    256
  );
  return `pbkdf2_sha256:${PBKDF2_ITERATIONS}:${bytesToHex(salt)}:${bytesToHex(new Uint8Array(derived))}`;
}

export async function verifyPasswordWeb(password: string, storedHash: string): Promise<boolean> {
  if (storedHash.startsWith('pbkdf2_sha256:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    const salt = hexToBytes(parts[2]);
    const expectedHex = parts[3];
    if (!Number.isInteger(iterations) || iterations < 10_000 || !salt || !expectedHex) {
      return false;
    }

    const encoder = new TextEncoder();
    const baseKey = await globalThis.crypto.subtle.importKey(
      'raw',
      encoder.encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const derived = await globalThis.crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt as BufferSource,
        iterations,
        hash: 'SHA-256'
      },
      baseKey,
      (expectedHex.length / 2) * 8
    );
    const derivedHex = bytesToHex(new Uint8Array(derived));
    return timingSafeEqualStrings(derivedHex, expectedHex.toLowerCase());
  }

  // Legacy Node scrypt hash compatibility (`<salt>:<hex>`) for Netlify Functions Node runtime
  const parts = storedHash.split(':');
  if (parts.length === 2 && typeof crypto.scryptSync === 'function') {
    try {
      const [salt, expectedHex] = parts;
      const expectedBuf = Buffer.from(expectedHex, 'hex');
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

async function resolveSigningKey(env?: ServerlessAuthEnv): Promise<CryptoKey | null> {
  const explicit = readAuthEnv('ADMIN_SESSION_SECRET', env);
  const fallbackSource =
    readAuthEnv('ADMIN_PASSCODE', env) ||
    readAuthEnv('SUPABASE_SERVICE_ROLE_KEY', env) ||
    readAuthEnv('SASPAY_API_KEY', env);

  if (!explicit && !fallbackSource) {
    return null;
  }

  const encoder = new TextEncoder();
  const rawMaterial = explicit
    ? encoder.encode(explicit)
    : new Uint8Array(
        await globalThis.crypto.subtle.digest(
          'SHA-256',
          encoder.encode(`kilnie-admin-session-v1:${fallbackSource}`)
        )
      );

  return globalThis.crypto.subtle.importKey(
    'raw',
    rawMaterial,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

export async function signAdminTokenWeb(env?: ServerlessAuthEnv): Promise<string | null> {
  const key = await resolveSigningKey(env);
  if (!key) return null;

  const encoder = new TextEncoder();
  const payload = JSON.stringify({
    role: 'store_owner',
    exp: Date.now() + TOKEN_TTL_MS
  });
  const encoded = bytesToBase64Url(encoder.encode(payload));
  const sigBuf = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(encoded));
  const sig = bytesToBase64Url(new Uint8Array(sigBuf));
  return `${encoded}.${sig}`;
}

export async function verifyAdminTokenWeb(token: string, env?: ServerlessAuthEnv): Promise<boolean> {
  try {
    const key = await resolveSigningKey(env);
    if (!key) return false;

    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [encoded, sig] = parts;

    const encoder = new TextEncoder();
    const expectedSigBuf = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(encoded));
    const expectedSig = bytesToBase64Url(new Uint8Array(expectedSigBuf));
    if (!timingSafeEqualStrings(sig, expectedSig)) return false;

    const decodedJson = new TextDecoder().decode(base64UrlToBytes(encoded));
    const payload = JSON.parse(decodedJson);
    if (payload?.role !== 'store_owner') return false;
    if (typeof payload?.exp !== 'number' || Date.now() > payload.exp) return false;
    return true;
  } catch {
    return false;
  }
}
