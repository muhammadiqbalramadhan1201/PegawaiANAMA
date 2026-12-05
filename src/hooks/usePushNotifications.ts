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

export function usePushNotifications(staffId?: string) {
  const isBrowser = typeof window !== 'undefined';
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
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub && Notification.permission === 'granted') {
        const json = sub.toJSON();
        if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
          // Ensure current logged-in staff has this subscription linked on the server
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
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== 'granted') {
        setError(
          perm === 'denied'
            ? 'Izin notifikasi diblokir oleh browser/HP. Aktifkan izin notifikasi pada pengaturan situs di browser Anda.'
            : 'Izin notifikasi belum diberikan.'
        );
        return false;
      }

      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await getVapidPublicKey();
      if (!publicKey) {
        throw new Error('Kunci notifikasi server belum tersedia.');
      }

      let sub = await reg.pushManager.getSubscription();
      const appServerKey = urlBase64ToUint8Array(publicKey);
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey as unknown as BufferSource,
        });
      }

      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error('Data langganan push dari browser tidak lengkap.');
      }

      await subscribePushNotification({
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        userAgent: navigator.userAgent,
      });

      setIsSubscribed(true);
      await syncStatus();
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
  }, [supported, requiresIOSInstall, syncStatus]);

  const disablePush = useCallback(async () => {
    setError('');
    setBusy(true);
    try {
      if (supported) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = reg ? await reg.pushManager.getSubscription() : null;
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
        setError('Belum ada perangkat aktif yang menerima tes notifikasi. Coba aktifkan ulang notifikasi.');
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
