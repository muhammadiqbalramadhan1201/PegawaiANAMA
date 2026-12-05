import type { DbAdapter } from './db';

export interface PushSubscriptionRecord {
  id: string;
  staffId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  tag?: string;
  menu?: string;
  url?: string;
}

export interface VapidEnv {
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

interface StoredVapidKeys {
  publicKey: string;
  privateKeyJwk: JsonWebKey;
}

const ALLOWED_PUSH_HOST_SUFFIXES = [
  '.googleapis.com',
  'fcm.googleapis.com',
  'android.googleapis.com',
  '.push.services.mozilla.com',
  'updates.push.services.mozilla.com',
  '.push.apple.com',
  'web.push.apple.com',
  '.notify.windows.com',
  'push.samsungosp.com',
  '.push.samsungosp.com',
  '.samsungosp.com',
  '.push.samsung.com',
  '.push.huawei.com',
  '.push.bravesoftware.com',
  'updates.push.bravesoftware.com',
];

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const clean = b64url.trim();
  const b64 = clean.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((clean.length + 3) % 4);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

export function isAllowedPushEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
      host.includes(':')
    ) {
      return false;
    }
    return ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) =>
      suffix.startsWith('.') ? host.endsWith(suffix) : host === suffix
    );
  } catch {
    return false;
  }
}

async function resolveVapidKeys(db: DbAdapter, env: VapidEnv): Promise<StoredVapidKeys> {
  const envPub = (env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = (env.VAPID_PRIVATE_KEY || '').trim();
  if (envPub && envPriv) {
    try {
      const parsedJwk = envPriv.startsWith('{')
        ? (JSON.parse(envPriv) as JsonWebKey)
        : (() => {
            const pubBytes = base64UrlToBytes(envPub);
            if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
              throw new Error('Invalid VAPID public key');
            }
            return {
              kty: 'EC',
              crv: 'P-256',
              x: bytesToBase64Url(pubBytes.slice(1, 33)),
              y: bytesToBase64Url(pubBytes.slice(33, 65)),
              d: envPriv,
              ext: true,
            } as JsonWebKey;
          })();
      return { publicKey: envPub, privateKeyJwk: parsedJwk };
    } catch {
      // Fallback to DB-persisted VAPID keys if env key is malformed
    }
  }

  const existing = await db
    .prepare('SELECT dataJson FROM settings WHERE id = ? LIMIT 1')
    .bind('_vapid_keys')
    .first<{ dataJson: string }>();
  if (existing?.dataJson) {
    try {
      const parsed = JSON.parse(existing.dataJson) as StoredVapidKeys;
      if (parsed.publicKey && parsed.privateKeyJwk) {
        return parsed;
      }
    } catch {
      // regenerate below
    }
  }

  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  const privateKeyJwk = (await crypto.subtle.exportKey('jwk', keyPair.privateKey)) as JsonWebKey;
  const generated: StoredVapidKeys = {
    publicKey: bytesToBase64Url(rawPub),
    privateKeyJwk,
  };

  await db
    .prepare('INSERT OR IGNORE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)')
    .bind('_vapid_keys', JSON.stringify(generated), new Date().toISOString(), 'system')
    .run();

  const confirmed = await db
    .prepare('SELECT dataJson FROM settings WHERE id = ? LIMIT 1')
    .bind('_vapid_keys')
    .first<{ dataJson: string }>();
  if (confirmed?.dataJson) {
    try {
      const parsed = JSON.parse(confirmed.dataJson) as StoredVapidKeys;
      if (parsed.publicKey && parsed.privateKeyJwk) {
        return parsed;
      }
    } catch {
      // ignore
    }
  }
  return generated;
}

export async function getVapidPublicKey(db: DbAdapter, env: VapidEnv): Promise<string> {
  const keys = await resolveVapidKeys(db, env);
  return keys.publicKey;
}

async function createVapidAuthHeader(
  endpoint: string,
  keys: StoredVapidKeys,
  subject: string
): Promise<string> {
  const origin = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const enc = new TextEncoder();
  const headerB64 = bytesToBase64Url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payloadB64 = bytesToBase64Url(
    enc.encode(JSON.stringify({ aud: origin, exp, sub: subject }))
  );
  const unsigned = `${headerB64}.${payloadB64}`;

  const signingKey = await crypto.subtle.importKey(
    'jwk',
    keys.privateKeyJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey,
    enc.encode(unsigned)
  );
  const jwt = `${unsigned}.${bytesToBase64Url(new Uint8Array(sigBuf))}`;
  return `vapid t=${jwt}, k=${keys.publicKey}`;
}

async function encryptWebPushPayload(
  uaPublicB64: string,
  authSecretB64: string,
  plaintextJson: string
): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const uaPublicRaw = base64UrlToBytes(uaPublicB64);
  const authSecret = base64UrlToBytes(authSecretB64);

  if (uaPublicRaw.length !== 65 || uaPublicRaw[0] !== 0x04) {
    throw new Error('Invalid subscription p256dh key');
  }
  if (authSecret.length < 16) {
    throw new Error('Invalid subscription auth secret');
  }

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicRaw as unknown as BufferSource,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const asPublicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', asKeyPair.publicKey));

  const ecdhSecret = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: uaPublicKey },
    asKeyPair.privateKey,
    256
  );

  const keyInfo = concatBytes(enc.encode('WebPush: info\0'), uaPublicRaw, asPublicRaw);
  const ecdhHkdfKey = await crypto.subtle.importKey('raw', ecdhSecret, 'HKDF', false, ['deriveBits']);
  const ikmBits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: authSecret as unknown as BufferSource,
      info: keyInfo as unknown as BufferSource,
    },
    ecdhHkdfKey,
    256
  );

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const ikmHkdfKey = await crypto.subtle.importKey('raw', ikmBits, 'HKDF', false, ['deriveBits']);

  const cekBits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: salt as unknown as BufferSource,
      info: enc.encode('Content-Encoding: aes128gcm\0') as unknown as BufferSource,
    },
    ikmHkdfKey,
    128
  );

  const nonceBits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: salt as unknown as BufferSource,
      info: enc.encode('Content-Encoding: nonce\0') as unknown as BufferSource,
    },
    ikmHkdfKey,
    96
  );

  const cekKey = await crypto.subtle.importKey('raw', cekBits, { name: 'AES-GCM' }, false, ['encrypt']);
  const padded = concatBytes(enc.encode(plaintextJson), new Uint8Array([0x02]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonceBits as unknown as BufferSource },
      cekKey,
      padded as unknown as BufferSource
    )
  );

  const recordSize = new Uint8Array([0x00, 0x00, 0x10, 0x00]); // 4096 bytes
  const idLen = new Uint8Array([asPublicRaw.length]);
  return concatBytes(salt, recordSize, idLen, asPublicRaw, ciphertext);
}

export async function sendWebPushToSubscriptions(
  db: DbAdapter,
  env: VapidEnv,
  subs: PushSubscriptionRecord[],
  payload: PushNotificationPayload
): Promise<{ sent: number; failed: number; removed: number; lastError?: string }> {
  if (subs.length === 0) return { sent: 0, failed: 0, removed: 0 };

  const keys = await resolveVapidKeys(db, env);
  const subject = (env.VAPID_SUBJECT || '').trim() || 'mailto:admin@pegawaianama.workers.dev';
  const bodyJson = JSON.stringify({
    title: String(payload.title || 'PegawaiMAN').slice(0, 120),
    body: String(payload.body || '').slice(0, 280),
    tag: payload.tag || 'pegawaiman-notif',
    menu: payload.menu || '',
    url: payload.url || (payload.menu ? `/?menu=${encodeURIComponent(payload.menu)}` : '/'),
  });

  let sent = 0;
  let failed = 0;
  let removed = 0;
  let lastError: string | undefined;

  const batch = subs.slice(0, 200);
  await Promise.allSettled(
    batch.map(async (sub) => {
      if (!isAllowedPushEndpoint(sub.endpoint)) {
        failed++;
        lastError = 'Endpoint push tidak berada di daftar penyedia resmi.';
        return;
      }
      try {
        const encryptedBody = await encryptWebPushPayload(sub.p256dh, sub.auth, bodyJson);
        const authHeader = await createVapidAuthHeader(sub.endpoint, keys, subject);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        try {
          const res = await fetch(sub.endpoint, {
            method: 'POST',
            headers: {
              Authorization: authHeader,
              'Content-Encoding': 'aes128gcm',
              'Content-Type': 'application/octet-stream',
              TTL: '86400',
              Urgency: 'high',
            },
            body: encryptedBody as unknown as BodyInit,
            signal: controller.signal,
          });
          if (res.status >= 200 && res.status < 300) {
            sent++;
          } else if (res.status === 404 || res.status === 410) {
            removed++;
            await db.prepare('DELETE FROM pushSubscriptions WHERE id = ?').bind(sub.id).run();
            lastError = 'Langganan push perangkat sudah kedaluwarsa dan dibersihkan. Silakan aktifkan ulang.';
          } else {
            failed++;
            const errTxt = await res.text().catch(() => '');
            lastError = `Layanan push menolak pengiriman (HTTP ${res.status}${errTxt ? `: ${errTxt.slice(0, 120)}` : ''}).`;
          }
        } finally {
          clearTimeout(timeout);
        }
      } catch (err) {
        failed++;
        lastError = err instanceof Error ? err.message : 'Gagal menghubungi layanan push.';
      }
    })
  );

  return { sent, failed, removed, lastError };
}

export async function sendWebPushToStaffIds(
  db: DbAdapter,
  env: VapidEnv,
  staffIds: string[],
  payload: PushNotificationPayload
): Promise<{ sent: number; failed: number; removed: number; lastError?: string }> {
  const uniqueIds = Array.from(new Set(staffIds.map((id) => String(id || '').trim()).filter(Boolean)));
  if (uniqueIds.length === 0) return { sent: 0, failed: 0, removed: 0 };

  const allSubs: PushSubscriptionRecord[] = [];
  // Query in chunks of 40 to stay well within SQLite/D1 bind limits
  for (let i = 0; i < uniqueIds.length; i += 40) {
    const chunk = uniqueIds.slice(i, i + 40);
    const placeholders = chunk.map(() => '?').join(', ');
    const rows = await db
      .prepare(`SELECT id, staffId, endpoint, p256dh, auth FROM pushSubscriptions WHERE staffId IN (${placeholders})`)
      .bind(...chunk)
      .all<PushSubscriptionRecord>();
    allSubs.push(...rows.results);
  }

  return sendWebPushToSubscriptions(db, env, allSubs, payload);
}
