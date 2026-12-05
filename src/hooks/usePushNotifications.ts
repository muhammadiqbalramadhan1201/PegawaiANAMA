import { useCallback, useEffect, useState } from 'react';
import {
  getPushSubscriptionStatus,
  getVapidPublicKey,
  sendTestPushNotification,
  subscribePushNotification,
  unsubscribePushNotification,
} from '../lib/apiService';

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

async function resolvePushServiceWorkerRegistration(isInIframe: boolean): Promise<ServiceWorkerRegistration> {
  let reg = await navigator.serviceWorker.getRegistration('/').catch(() => undefined);
  if (!reg) {
    reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  }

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
  }

  if (reg.active) {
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

export function usePushNotifications(staffId?: string) {
  const isBrowser = typeof window !== 'undefined';
  const isInIframe =
    isBrowser &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();
  const isIOS =
    isBrowser && /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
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

  const syncStatus = useCallback(async () => {
    if (!supported || !staffId) return;
    setPermission(Notification.permission);
    try {
      const reg =
        (await navigator.serviceWorker.getRegistration('/').catch(() => undefined)) ||
        (await navigator.serviceWorker.getRegistration().catch(() => undefined));
      const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
      if (sub && Notification.permission === 'granted') {
        const json = sub.toJSON();
        if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
          await subscribePushNotification({
            endpoint: json.endpoint,
            keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
            userAgent: navigator.userAgent,
          }).catch(() => {});
        }
      }
      const status = await getPushSubscriptionStatus(sub?.endpoint).catch(() => null);
      if (status) {
        setDeviceCount(status.subscribedCount);
        setIsSubscribed(Boolean(sub && Notification.permission === 'granted' && status.hasCurrentEndpoint));
      } else {
        setIsSubscribed(Boolean(sub && Notification.permission === 'granted'));
      }
    } catch {
      setIsSubscribed(false);
    }
  }, [supported, staffId]);

  useEffect(() => {
    void syncStatus();
  }, [syncStatus]);

  const enablePush = useCallback(async (): Promise<boolean> => {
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
      const perm = await withTimeout(
        Notification.requestPermission(),
        15000,
        isInIframe
          ? 'Permintaan izin notifikasi diblokir pada pratinjau tersemat. Buka aplikasi langsung di tab browser HP Anda.'
          : 'Permintaan izin notifikasi tidak mendapat respons. Periksa pengaturan izin situs di browser Anda.'
      );
      setPermission(perm);
      if (perm !== 'granted') {
        setError(
          perm === 'denied'
            ? isInIframe
              ? 'Izin notifikasi ditolak di jendela pratinjau tersemat. Buka URL aplikasi langsung di tab browser baru atau pasang ke Layar Utama.'
              : 'Izin notifikasi diblokir oleh browser/HP. Aktifkan izin notifikasi pada pengaturan situs di browser Anda.'
            : 'Izin notifikasi belum diberikan. Ketuk "Izinkan" saat dialog muncul.'
        );
        return false;
      }

      const [reg, vapidRes] = await Promise.all([
        resolvePushServiceWorkerRegistration(isInIframe),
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
      if (sub) {
        const existingKeyBuf = sub.options?.applicationServerKey;
        if (existingKeyBuf) {
          const existingKeyBytes = new Uint8Array(existingKeyBuf);
          if (!uint8ArraysEqual(existingKeyBytes, appServerKey)) {
            await sub.unsubscribe().catch(() => {});
            sub = null;
          }
        }
      }

      if (!sub) {
        sub = await withTimeout(
          reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey as unknown as BufferSource,
          }),
          15000,
          'Browser tidak merespons pendaftaran layanan push (FCM/APNs). Pastikan koneksi stabil dan tidak memakai mode penyamaran.'
        );
      }

      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error('Data langganan push dari browser tidak lengkap.');
      }

      await withTimeout(
        subscribePushNotification({
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
          userAgent: navigator.userAgent,
        }),
        10000,
        'Gagal menyimpan pendaftaran notifikasi ke server.'
      );

      setIsSubscribed(true);
      await syncStatus();

      // Trigger immediate verification notification so user sees proof right away
      const testRes = await sendTestPushNotification().catch(() => null);
      if (!testRes || !testRes.ok) {
        await reg
          .showNotification('Notifikasi HP PegawaiMAN Aktif!', {
            body: 'Perangkat ini siap menerima pemberitahuan gaji, cuti, izin, kegiatan, dan kinerja.',
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: 'pegawaiman-push-ready',
          })
          .catch(() => {});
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
  }, [supported, requiresIOSInstall, isInIframe, syncStatus]);

  const disablePush = useCallback(async () => {
    setError('');
    setBusy(true);
    try {
      if (supported) {
        const reg =
          (await navigator.serviceWorker.getRegistration('/').catch(() => undefined)) ||
          (await navigator.serviceWorker.getRegistration().catch(() => undefined));
        const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
        if (sub) {
          await unsubscribePushNotification(sub.endpoint).catch(() => {});
          await sub.unsubscribe().catch(() => {});
        } else {
          await unsubscribePushNotification().catch(() => {});
        }
      }
      setIsSubscribed(false);
      await syncStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menonaktifkan notifikasi.');
    } finally {
      setBusy(false);
    }
  }, [supported, syncStatus]);

  const sendTestPush = useCallback(async () => {
    setError('');
    setBusy(true);
    try {
      const res = await sendTestPushNotification();
      if (!res.ok) {
        setError(
          res.lastError ||
            'Belum ada perangkat aktif yang menerima tes notifikasi. Coba nonaktifkan lalu aktifkan ulang notifikasi.'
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
  }, []);

  return {
    supported,
    requiresIOSInstall,
    permission,
    isSubscribed,
    deviceCount,
    busy,
    error,
    enablePush,
    disablePush,
    sendTestPush,
    refreshStatus: syncStatus,
  };
}
