import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';

function resolveNodeSessionSecret(): string {
  const explicit = (process.env.ADMIN_SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  const fallbackSource =
    (process.env.ADMIN_PASSCODE || '').trim() ||
    (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim() ||
    (process.env.SASPAY_API_KEY || '').trim();
  if (fallbackSource) {
    return crypto.createHash('sha256').update(`kilnie-admin-session-v1:${fallbackSource}`).digest('hex');
  }
  return crypto.randomBytes(32).toString('hex');
}

const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

// In-memory fallback hash if Supabase is not configured yet
let memoryAdminHash: string | null = null;

export function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

const PBKDF2_ITERATIONS = 100_000;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.pbkdf2Sync(password, Buffer.from(salt, 'hex'), PBKDF2_ITERATIONS, 32, 'sha256').toString('hex');
  return `pbkdf2_sha256:${PBKDF2_ITERATIONS}:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (storedHash.startsWith('pbkdf2_sha256:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    const saltHex = parts[2];
    const expectedHex = parts[3];
    if (!Number.isInteger(iterations) || iterations < 10_000 || !/^[a-f0-9]+$/i.test(saltHex)) {
      return false;
    }
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const derived = crypto.pbkdf2Sync(password, Buffer.from(saltHex, 'hex'), iterations, expectedBuf.length, 'sha256');
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  }

  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function verifyEnvPasscode(candidate: string): boolean {
  const envPass = getEnvAdminPasscode();
  if (!envPass) return false;
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(envPass, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function getMemoryAdminHash(): string | null {
  return memoryAdminHash;
}

export function setMemoryAdminHash(hash: string): void {
  memoryAdminHash = hash;
}

export function signAdminToken(): string {
  const secret = resolveNodeSessionSecret();
  const payload = JSON.stringify({
    role: 'store_owner',
    exp: Date.now() + TOKEN_TTL_MS
  });
  const encoded = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAdminToken(token: string): boolean {
  try {
    const secret = resolveNodeSessionSecret();
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (payload.role !== 'store_owner') return false;
    if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return false;
    return true;
  } catch {
    return false;
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Store owner authentication required.' });
  }
  const token = authHeader.slice(7).trim();
  if (!verifyAdminToken(token)) {
    return res.status(401).json({ error: 'Invalid or expired management session.' });
  }
  next();
}
