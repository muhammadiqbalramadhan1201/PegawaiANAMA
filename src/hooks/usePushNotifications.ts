import { useCallback, useEffect, useState } from 'react';
import {
  getPushSubscriptionStatus,
  getVapidPublicKey,
  sendTestPushNotification,
  subscribePushNotification,
  unsubscribePushNotification,
} from '../lib/apiService';

const PUSH_STATE_EVENT = 'pegawaiman:push-state';

interface PushSyncDetail {
  staffId: string;
  permission: NotificationPermission | 'unsupported';
  isSubscribed: boolean;
  deviceCount: number;
}

function broadcastPushState(detail: PushSyncDetail) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<PushSyncDetail>(PUSH_STATE_EVENT, { detail }));
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function extractSubscriptionData(sub: PushSubscription): {
  endpoint: string;
  p256dh: string;
  auth: string;
} | null {
  const json = typeof sub.toJSON === 'function' ? sub.toJSON() : {};
  const endpoint = String(json.endpoint || sub.endpoint || '').trim();
  const p256dh = String(json.keys?.p256dh || arrayBufferToBase64Url(sub.getKey('p256dh')) || '').trim();
  const auth = String(json.keys?.auth || arrayBufferToBase64Url(sub.getKey('auth')) || '').trim();
  if (!endpoint || !p256dh || !auth) return null;
  return { endpoint, p256dh, auth };
}

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function requestNotificationPermissionCompat(): Promise<NotificationPermission> {
  if (Notification.permission === 'granted') return 'granted';
  return new Promise<NotificationPermission>((resolve, reject) => {
    let settled = false;
    const finish = (perm: NotificationPermission) => {
      if (settled) return;
      settled = true;
      resolve(perm);
    };
    try {
      const maybePromise = Notification.requestPermission((cbPerm) => {
        finish(cbPerm);
      });
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(finish, reject);
      }
    } catch (err) {
      reject(err);
    }
  });
}

async function getCurrentSwRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  return (
    (await navigator.serviceWorker.getRegistration('/').catch(() => undefined)) ||
    (await navigator.serviceWorker.getRegistration().catch(() => undefined))
  );
}

async function resolvePushServiceWorkerRegistration(
  isInIframe: boolean,
  forceUpdate = false
): Promise<ServiceWorkerRegistration> {
  let reg = await getCurrentSwRegistration();

  if (!reg) {
    const swUrl = import.meta.env.DEV ? '/dev-sw.js?dev-sw' : '/sw.js';
    try {
      reg = await withTimeout(
        navigator.serviceWorker.register(swUrl, { scope: '/' }),
        10000,
        isInIframe
          ? 'Browser membatasi Service Worker di pratinjau tersemat. Buka aplikasi langsung di tab browser baru atau dari ikon Layar Utama.'
          : 'Pendaftaran Service Worker terlalu lama. Muat ulang halaman lalu coba kembali.'
      );
    } catch (err) {
      throw new Error(
        err instanceof Error
          ? err.message
          : 'Service Worker gagal didaftarkan. Muat ulang halaman lalu coba aktifkan kembali.'
      );
    }
  } else if (forceUpdate || !reg.active) {
    await reg.update().catch(() => {});
  }

  if (reg.waiting) {
    reg.waiting.postMessage({ type: 'SKIP_WAITING' });
  }

  if (reg.active && !reg.waiting && !reg.installing) {
    return reg;
  }

  const readyReg = await withTimeout(
    navigator.serviceWorker.ready,
    10000,
    isInIframe
      ? 'Notifikasi tidak dapat diaktifkan di dalam pratinjau tersemat. Buka aplikasi langsung di tab browser HP atau dari Layar Utama.'
      : 'Service Worker belum aktif. Muat ulang halaman lalu ketuk Aktifkan Notifikasi HP kembali.'
  );
  return readyReg;
}

export function usePushNotifications(
  staffId?: string,
  onForegroundPush?: (payload: { title?: string; body?: string }) => void
) {
  const isBrowser = typeof window !== 'undefined';
  const ua = isBrowser ? window.navigator.userAgent || '' : '';
  const isSamsungInternet = isBrowser && /samsungbrowser/i.test(ua);
  const isInIframe =
    isBrowser &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();
  const isIOS = isBrowser && /iphone|ipad|ipod/i.test(ua);
  const isStandalone =
    isBrowser &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true);

  const supported =
    isBrowser &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  const requiresIOSInstall = isIOS && !isStandalone;

  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    supported ? Notification.permission : 'unsupported'
  );
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [deviceCount, setDeviceCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isBrowser || !staffId) return;
    const onPushState = (event: Event) => {
      const detail = (event as CustomEvent<PushSyncDetail>).detail;
      if (!detail || detail.staffId !== staffId) return;
      setPermission(detail.permission);
      setIsSubscribed(detail.isSubscribed);
      setDeviceCount(detail.deviceCount);
    };
    window.addEventListener(PUSH_STATE_EVENT, onPushState);
    return () => window.removeEventListener(PUSH_STATE_EVENT, onPushState);
  }, [isBrowser, staffId]);

  useEffect(() => {
    if (!isBrowser || !('serviceWorker' in navigator) || !onForegroundPush) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; payload?: { title?: string; body?: string } } | undefined;
      if (data?.type === 'PUSH_RECEIVED' && data.payload) {
        onForegroundPush(data.payload);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, [isBrowser, onForegroundPush]);

  const syncStatus = useCallback(async () => {
    if (!supported || !staffId) return;
    const currentPerm = Notification.permission;
    setPermission(currentPerm);
    try {
      const reg = await getCurrentSwRegistration();
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
      const subData = sub ? extractSubscriptionData(sub) : null;

      let subscribedCountFromSave: number | undefined;
      if (subData && currentPerm === 'granted') {
        const saved = await subscribePushNotification({
          endpoint: subData.endpoint,
          keys: { p256dh: subData.p256dh, auth: subData.auth },
          userAgent: navigator.userAgent,
        }).catch(() => null);
        subscribedCountFromSave = saved?.subscribedCount;
      }

      const status = await getPushSubscriptionStatus(subData?.endpoint).catch(() => null);
      if (status) {
        const nextCount = status.subscribedCount;
        const nextSub = Boolean(subData && currentPerm === 'granted' && status.hasCurrentEndpoint);
        setDeviceCount(nextCount);
        setIsSubscribed(nextSub);
        broadcastPushState({
          staffId,
          permission: currentPerm,
          isSubscribed: nextSub,
          deviceCount: nextCount,
        });
      } else {
        const nextSub = Boolean(subData && currentPerm === 'granted');
        setIsSubscribed(nextSub);
        if (typeof subscribedCountFromSave === 'number') {
          setDeviceCount(subscribedCountFromSave);
        }
      }
    } catch {
      setIsSubscribed(false);
    }
  }, [supported, staffId]);

  useEffect(() => {
    void syncStatus();
  }, [syncStatus]);

  const subscribeInternal = useCallback(
    async (forceFreshSubscription: boolean): Promise<boolean> => {
      setError('');
      if (!supported) {
        setError(
          requiresIOSInstall
            ? 'Di iPhone/iPad, pasang aplikasi ke Layar Utama terlebih dahulu agar notifikasi push dapat diaktifkan.'
            : 'Browser atau perangkat ini tidak mendukung notifikasi push.'
        );
        return false;
      }

      setBusy(true);
      try {
        let perm: NotificationPermission = Notification.permission;
        if (perm !== 'granted') {
          perm = await withTimeout(
            requestNotificationPermissionCompat(),
            15000,
            isInIframe
              ? 'Permintaan izin notifikasi diblokir pada pratinjau tersemat. Buka aplikasi langsung di tab browser HP Anda.'
              : 'Permintaan izin notifikasi tidak mendapat respons. Periksa pengaturan izin situs di browser Anda.'
          );
        }

        const effectivePerm: NotificationPermission =
          perm === 'granted' || Notification.permission === 'granted'
            ? 'granted'
            : perm === 'denied' || Notification.permission === 'denied'
            ? 'denied'
            : 'default';

        setPermission(effectivePerm);
        if (effectivePerm !== 'granted') {
          if (isSamsungInternet) {
            setError(
              effectivePerm === 'denied'
                ? `Izin notifikasi diblokir oleh Samsung Internet${isStandalone ? ' / aplikasi terinstal' : ''}. Buka Pengaturan Samsung Internet → Situs dan unduhan → Notifikasi → Izinkan, dan aktifkan Pemberitahuan di Setelan HP → Aplikasi → Samsung Internet${isStandalone ? ' & PegawaiMAN' : ''}.`
                : `Samsung Internet belum menyimpan izin notifikasi (status masih "default"). Ketuk ikon gembok di bilah alamat → Izin → Notifikasi → Izinkan, lalu muat ulang halaman. Jika tetap berulang di aplikasi terinstal Samsung Internet, buka lewat Google Chrome atau pasang versi APK.`
            );
          } else {
            setError(
              effectivePerm === 'denied'
                ? isInIframe
                  ? 'Izin notifikasi ditolak di jendela pratinjau tersemat. Buka URL aplikasi langsung di tab browser baru atau pasang ke Layar Utama.'
                  : 'Izin notifikasi diblokir oleh browser/HP. Aktifkan izin notifikasi pada pengaturan situs & aplikasi di HP Anda.'
                : 'Izin notifikasi belum diberikan. Ketuk "Izinkan" saat dialog muncul.'
            );
          }
          return false;
        }

        const [reg, vapidRes] = await Promise.all([
          resolvePushServiceWorkerRegistration(isInIframe, forceFreshSubscription),
          withTimeout(
            getVapidPublicKey(),
            10000,
            'Gagal mengambil kunci notifikasi dari server. Periksa koneksi internet Anda.'
          ),
        ]);

        const { publicKey } = vapidRes;
        if (!publicKey) {
          throw new Error('Kunci notifikasi server belum tersedia.');
        }

        const appServerKey = urlBase64ToUint8Array(publicKey);
        let sub = await reg.pushManager.getSubscription();

        if (sub && forceFreshSubscription) {
          await unsubscribePushNotification(sub.endpoint).catch(() => {});
          await sub.unsubscribe().catch(() => {});
          sub = null;
        } else if (sub) {
          const existingKeyBuf = sub.options?.applicationServerKey;
          if (existingKeyBuf) {
            const existingKeyBytes = new Uint8Array(existingKeyBuf);
            if (!uint8ArraysEqual(existingKeyBytes, appServerKey)) {
              await unsubscribePushNotification(sub.endpoint).catch(() => {});
              await sub.unsubscribe().catch(() => {});
              sub = null;
            }
          }
        }

        const createSubscription = () =>
          withTimeout(
            reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: appServerKey.slice().buffer,
            }),
            15000,
            isSamsungInternet
              ? 'Samsung Internet tidak merespons pendaftaran layanan push (FCM). Matikan sementara Pelacakan Cerdas / Pemblokir Iklan untuk situs ini, pastikan Layanan Google Play & notifikasi Samsung Internet aktif, atau gunakan Google Chrome / APK.'
              : 'Browser tidak merespons pendaftaran layanan push (FCM/APNs). Pastikan koneksi stabil dan izin Notifikasi aplikasi di Setelan HP aktif.'
          );

        if (!sub) {
          try {
            sub = await createSubscription();
          } catch (subErr) {
            const name = subErr instanceof DOMException ? subErr.name : '';
            if (name === 'InvalidStateError') {
              const stale = await reg.pushManager.getSubscription().catch(() => null);
              if (stale) {
                await stale.unsubscribe().catch(() => {});
              }
              sub = await createSubscription();
            } else if (isSamsungInternet) {
              const rawMsg = subErr instanceof Error ? subErr.message : '';
              throw new Error(
                `Pendaftaran push di Samsung Internet gagal (${rawMsg || name || 'dibatalkan'}). Pastikan Pengaturan Samsung Internet → Situs dan unduhan → Notifikasi aktif, cek Pelacakan Cerdas / Pemblokir Iklan, dan pastikan Setelan HP → Aplikasi → Samsung Internet${isStandalone ? ' & PegawaiMAN' : ''} → Pemberitahuan aktif.`
              );
            } else {
              throw subErr;
            }
          }
        }

        const subData = extractSubscriptionData(sub);
        if (!subData) {
          throw new Error('Data langganan push dari browser tidak lengkap.');
        }

        const saveRes = await withTimeout(
          subscribePushNotification({
            endpoint: subData.endpoint,
            keys: { p256dh: subData.p256dh, auth: subData.auth },
            userAgent: navigator.userAgent,
          }),
          10000,
          'Gagal menyimpan pendaftaran notifikasi ke server.'
        );

        const confirmedCount =
          typeof saveRes?.subscribedCount === 'number'
            ? saveRes.subscribedCount
            : Math.max(deviceCount, 1);

        setPermission('granted');
        setIsSubscribed(true);
        setDeviceCount(confirmedCount);
        if (staffId) {
          broadcastPushState({
            staffId,
            permission: 'granted',
            isSubscribed: true,
            deviceCount: confirmedCount,
          });
        }

        // Test THIS specific device/app endpoint directly
        const testRes = await sendTestPushNotification(subData.endpoint).catch(() => null);
        if (!testRes || !testRes.ok) {
          if (testRes?.removed && testRes.removed > 0) {
            setIsSubscribed(false);
            if (staffId) {
              broadcastPushState({
                staffId,
                permission: 'granted',
                isSubscribed: false,
                deviceCount: Math.max(0, confirmedCount - 1),
              });
            }
            setError(
              testRes.lastError ||
                'Langganan notifikasi langsung ditolak layanan push perangkat. Silakan ketuk "Aktifkan Notifikasi HP" kembali.'
            );
            return false;
          }
          if (testRes?.lastError) {
            setError(testRes.lastError);
          } else {
            await reg
              .showNotification('Notifikasi HP PegawaiMAN Aktif!', {
                body: 'Perangkat ini siap menerima pemberitahuan gaji, cuti, izin, kegiatan, dan kinerja.',
                icon: '/pwa-192x192.png',
                badge: '/assets/aistudio/1796442754168_f7a6bb75.png',
                tag: `pegawaiman-push-ready-${Date.now()}`,
              })
              .catch(() => {});
          }
        }

        return true;
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Gagal mengaktifkan notifikasi HP. Jika membuka lewat pratinjau tersemat, buka aplikasi langsung di tab browser.'
        );
        return false;
      } finally {
        setBusy(false);
      }
    },
    [supported, requiresIOSInstall, isInIframe, isSamsungInternet, isStandalone, deviceCount, staffId]
  );

  const enablePush = useCallback(() => subscribeInternal(false), [subscribeInternal]);
  const refreshSubscription = useCallback(() => subscribeInternal(true), [subscribeInternal]);

  const disablePush = useCallback(async () => {
    setError('');
    setBusy(true);
    try {
      if (supported) {
        const reg = await getCurrentSwRegistration();
        const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
        if (sub) {
          await unsubscribePushNotification(sub.endpoint).catch(() => {});
          await sub.unsubscribe().catch(() => {});
        } else {
          await unsubscribePushNotification().catch(() => {});
        }
      }
      setIsSubscribed(false);
      if (staffId) {
        broadcastPushState({
          staffId,
          permission: supported ? Notification.permission : 'unsupported',
          isSubscribed: false,
          deviceCount: Math.max(0, deviceCount - 1),
        });
      }
      await syncStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menonaktifkan notifikasi.');
    } finally {
      setBusy(false);
    }
  }, [supported, staffId, deviceCount, syncStatus]);

  const sendTestPush = useCallback(async () => {
    setError('');
    setBusy(true);
    try {
      const reg = await getCurrentSwRegistration();
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
      const res = await sendTestPushNotification(sub?.endpoint);
      if (!res.ok) {
        setError(
          res.lastError ||
            (isSamsungInternet
              ? 'Perangkat Samsung Internet ini belum menerima tes notifikasi. Ketuk "Daftar Ulang Perangkat", lalu pastikan izin Pemberitahuan di Setelan HP → Aplikasi → Samsung Internet & PegawaiMAN aktif dan Baterai Tidak dibatasi.'
              : 'Perangkat ini belum menerima tes notifikasi. Ketuk "Daftar Ulang Perangkat" lalu periksa izin Notifikasi aplikasi di Setelan HP.')
        );
      }
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengirim tes notifikasi.';
      setError(msg);
      return { ok: false, sent: 0, failed: 1, removed: 0 };
    } finally {
      setBusy(false);
    }
  }, [isSamsungInternet]);

  return {
    supported,
    requiresIOSInstall,
    isStandalone,
    isSamsungInternet,
    permission,
    isSubscribed,
    deviceCount,
    busy,
    error,
    enablePush,
    refreshSubscription,
    disablePush,
    sendTestPush,
    refreshStatus: syncStatus,
  };
}
