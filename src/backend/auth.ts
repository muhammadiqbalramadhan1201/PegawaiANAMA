import type { DbAdapter } from './db';

const PBKDF2_ITERATIONS = 100000;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

let fallbackRandomSecretBytes: Uint8Array | null = null;

function getFallbackSecretBytes(): Uint8Array {
  if (!fallbackRandomSecretBytes) {
    fallbackRandomSecretBytes = crypto.getRandomValues(new Uint8Array(32));
  }
  return fallbackRandomSecretBytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return new Uint8Array(derivedBits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToBase64Url(salt)}$${bytesToBase64Url(derived)}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash || !password) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 10000) return false;
  try {
    const salt = base64UrlToBytes(parts[2]);
    const expected = base64UrlToBytes(parts[3]);
    const actual = await derivePbkdf2(password, salt, iterations);
    return constantTimeEqual(actual, expected);
  } catch {
    return false;
  }
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return bytesToHex(new Uint8Array(digest));
}

async function hmacSign(payload: string, secret?: string): Promise<string> {
  const keyData = secret ? new TextEncoder().encode(secret) : getFallbackSecretBytes();
  const key = await crypto.subtle.importKey(
    'raw',
    keyData as unknown as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return bytesToBase64Url(new Uint8Array(sig));
}

export async function createSession(db: DbAdapter, staffId: string, sessionSecret?: string): Promise<string> {
  const raw = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const sig = await hmacSign(`${staffId}.${raw}`, sessionSecret);
  const token = `${raw}.${sig}`;
  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();
  const expiresAt = Date.now() + SESSION_TTL_MS;

  await db
    .prepare('INSERT INTO sessions (tokenHash, staffId, expiresAt, createdAt) VALUES (?, ?, ?, ?)')
    .bind(tokenHash, staffId, expiresAt, nowIso)
    .run();

  return token;
}

export async function resolveSessionStaffId(db: DbAdapter, authHeader: string | null): Promise<string | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || token.length < 20) return null;

  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare('SELECT staffId, expiresAt FROM sessions WHERE tokenHash = ? LIMIT 1')
    .bind(tokenHash)
    .first<{ staffId: string; expiresAt: number }>();

  if (!row) return null;
  if (Number(row.expiresAt) < Date.now()) {
    await db.prepare('DELETE FROM sessions WHERE tokenHash = ?').bind(tokenHash).run();
    return null;
  }
  return row.staffId;
}

export async function revokeSession(db: DbAdapter, authHeader: string | null): Promise<void> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return;
  const token = authHeader.slice(7).trim();
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  await db.prepare('DELETE FROM sessions WHERE tokenHash = ?').bind(tokenHash).run();
}

export async function revokeAllSessionsForStaff(db: DbAdapter, staffId: string): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE staffId = ?').bind(staffId).run();
}
