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

async function resolvePersistentSecretMaterial(db: DbAdapter, secret?: string): Promise<string> {
  let rawKeyMaterial = (secret || '').trim();
  if (!rawKeyMaterial) {
    const existing = await db
      .prepare('SELECT dataJson FROM settings WHERE id = ? LIMIT 1')
      .bind('_vault_secret')
      .first<{ dataJson: string }>();
    if (existing?.dataJson) {
      try {
        const parsed = JSON.parse(existing.dataJson) as { key?: string };
        if (parsed.key) rawKeyMaterial = parsed.key;
      } catch {
        // ignore corrupt entry and regenerate
      }
    }
    if (!rawKeyMaterial) {
      const generated = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
      await db
        .prepare('INSERT OR IGNORE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)')
        .bind('_vault_secret', JSON.stringify({ key: generated }), new Date().toISOString(), 'system')
        .run();
      const confirmed = await db
        .prepare('SELECT dataJson FROM settings WHERE id = ? LIMIT 1')
        .bind('_vault_secret')
        .first<{ dataJson: string }>();
      if (confirmed?.dataJson) {
        try {
          const parsed = JSON.parse(confirmed.dataJson) as { key?: string };
          rawKeyMaterial = parsed.key || generated;
        } catch {
          rawKeyMaterial = generated;
        }
      } else {
        rawKeyMaterial = generated;
      }
    }
  }
  return rawKeyMaterial;
}

async function resolveVaultAesKey(db: DbAdapter, secret?: string): Promise<CryptoKey> {
  const rawKeyMaterial = await resolvePersistentSecretMaterial(db, secret);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`staff-vault:${rawKeyMaterial}`));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function resolvePermitHmacKey(db: DbAdapter, secret?: string): Promise<CryptoKey> {
  const rawKeyMaterial = await resolvePersistentSecretMaterial(db, secret);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`permit-share-v1:${rawKeyMaterial}`));
  return crypto.subtle.importKey('raw', digest, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

export async function createPermitShareToken(
  db: DbAdapter,
  kind: 'izin' | 'cuti',
  id: string,
  secret?: string
): Promise<string> {
  const cleanId = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanId) return '';
  const key = await resolvePermitHmacKey(db, secret);
  const payload = `permit-share:v1:${kind}:${cleanId}`;
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  const sig = bytesToBase64Url(new Uint8Array(sigBuf));
  return `${kind}.${cleanId}.${sig}`;
}

export async function verifyPermitShareToken(
  db: DbAdapter,
  token: string,
  secret?: string
): Promise<{ kind: 'izin' | 'cuti'; id: string } | null> {
  const trimmed = String(token || '').trim();
  if (!trimmed || trimmed.length > 260) return null;
  const parts = trimmed.split('.');
  if (parts.length !== 3) return null;
  const [kindRaw, idRaw, sigRaw] = parts;
  if (kindRaw !== 'izin' && kindRaw !== 'cuti') return null;
  if (!/^[a-zA-Z0-9_-]{3,128}$/.test(idRaw)) return null;
  if (!/^[a-zA-Z0-9_-]{20,80}$/.test(sigRaw)) return null;
  try {
    const key = await resolvePermitHmacKey(db, secret);
    const payload = `permit-share:v1:${kindRaw}:${idRaw}`;
    const expectedSig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload)));
    const actualSig = base64UrlToBytes(sigRaw);
    if (!constantTimeEqual(actualSig, expectedSig)) return null;
    return { kind: kindRaw, id: idRaw };
  } catch {
    return null;
  }
}

export async function encryptStaffPassword(db: DbAdapter, password: string, secret?: string): Promise<string> {
  if (!password) return '';
  const key = await resolveVaultAesKey(db, secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(password)
  );
  return `enc_v1$${bytesToBase64Url(iv)}$${bytesToBase64Url(new Uint8Array(encrypted))}`;
}

export async function decryptStaffPassword(
  db: DbAdapter,
  storedEnc: string,
  secret?: string
): Promise<string | null> {
  if (!storedEnc) return null;
  const parts = storedEnc.split('$');
  if (parts.length !== 3 || parts[0] !== 'enc_v1') return null;
  try {
    const iv = base64UrlToBytes(parts[1]);
    const ciphertext = base64UrlToBytes(parts[2]);
    const key = await resolveVaultAesKey(db, secret);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      key,
      ciphertext as unknown as BufferSource
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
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

export const SESSION_COOKIE_NAME = 'app_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

export function isHttpsRequest(request: Request): boolean {
  try {
    const url = new URL(request.url);
    if (url.protocol === 'https:') return true;
  } catch {
    // ignore
  }
  return (request.headers.get('x-forwarded-proto') || '').toLowerCase() === 'https';
}

export function parseCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      const v = part.slice(idx + 1).trim();
      try {
        return decodeURIComponent(v);
      } catch {
        return v;
      }
    }
  }
  return null;
}

export function buildSessionCookie(token: string, isHttps: boolean): string {
  const encoded = encodeURIComponent(token);
  if (isHttps) {
    return `${SESSION_COOKIE_NAME}=${encoded}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=${SESSION_TTL_SECONDS}`;
  }
  return `${SESSION_COOKIE_NAME}=${encoded}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function buildClearSessionCookie(isHttps: boolean): string {
  if (isHttps) {
    return `${SESSION_COOKIE_NAME}=; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=0`;
  }
  return `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

export function extractSessionToken(request: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, viaCookie: false };
  }
  const cookieToken = parseCookie(request.headers.get('cookie'), SESSION_COOKIE_NAME);
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

export async function resolveSessionStaffId(
  db: DbAdapter,
  request: Request
): Promise<{ staffId: string; viaCookie: boolean } | null> {
  const { token, viaCookie } = extractSessionToken(request);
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
  return { staffId: row.staffId, viaCookie };
}

export async function revokeSession(db: DbAdapter, request: Request): Promise<void> {
  const tokens = new Set<string>();
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) tokens.add(t);
  }
  const cookieToken = parseCookie(request.headers.get('cookie'), SESSION_COOKIE_NAME);
  if (cookieToken) tokens.add(cookieToken);

  for (const token of tokens) {
    const tokenHash = await sha256Hex(token);
    await db.prepare('DELETE FROM sessions WHERE tokenHash = ?').bind(tokenHash).run();
  }
}

export async function revokeAllSessionsForStaff(db: DbAdapter, staffId: string): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE staffId = ?').bind(staffId).run();
}
