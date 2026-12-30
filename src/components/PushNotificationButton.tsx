import React, { useCallback, useState } from 'react';
import { Bell, BellOff, BellRing, CheckCircle2, ChevronRight, RefreshCw, Send, Share, Smartphone, X } from 'lucide-react';
import { useRegisterBackOverlay } from '../hooks/useDashboardBackNavigation';
import { usePushNotifications } from '../hooks/usePushNotifications';

interface PushNotificationButtonProps {
  staffId: string;
  variant?: 'header' | 'banner' | 'settings-row';
  className?: string;
  onFeedback?: (type: 'ok' | 'err', text: string) => void;
}

export const PushNotificationButton: React.FC<PushNotificationButtonProps> = ({
  staffId,
  variant = 'header',
  className = '',
  onFeedback,
}) => {
  const handleForegroundPush = useCallback(
    (payload: { title?: string; body?: string }) => {
      if (variant === 'banner') return;
      const msg = payload.body
        ? `${payload.title || 'PegawaiMAN'}: ${payload.body}`
        : payload.title || 'Ada pemberitahuan baru.';
      onFeedback?.('ok', msg);
    },
    [variant, onFeedback]
  );

  const {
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
  } = usePushNotifications(staffId, handleForegroundPush);

  const [showModal, setShowModal] = useState(false);
  const [dismissedBanner, setDismissedBanner] = useState(false);

  useRegisterBackOverlay(showModal, () => setShowModal(false));

  const handleEnable = async () => {
    const ok = await enablePush();
    if (ok) {
      onFeedback?.('ok', 'Notifikasi HP berhasil diaktifkan! Pemberitahuan akan masuk meski aplikasi ditutup.');
    }
  };

  const handleRefresh = async () => {
    const ok = await refreshSubscription();
    if (ok) {
      onFeedback?.('ok', 'Pendaftaran notifikasi perangkat berhasil diperbarui dan dites.');
    }
  };

  const handleTest = async () => {
    const res = await sendTestPush();
    if (res.ok) {
      onFeedback?.('ok', 'Tes notifikasi terkirim ke perangkat ini.');
    }
  };

  const handleDisable = async () => {
    await disablePush();
    onFeedback?.('ok', 'Notifikasi HP pada perangkat ini telah dinonaktifkan.');
  };

  if (variant === 'banner') {
    if (isSubscribed || dismissedBanner) return null;
    return (
      <div className="print:hidden bg-white rounded-[22px] shadow-sm border border-blue-200 p-3.5 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#093275] flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4" />
            </div>
            <div className="text-xs text-[#1F2937]">
              <p className="font-bold text-[#093275]">Aktifkan Notifikasi Langsung di HP</p>
              <p className="text-[#6B7280] mt-0.5">
                {requiresIOSInstall
                  ? 'Untuk iPhone/iPad: pasang ke Layar Utama terlebih dahulu agar notifikasi gaji, izin, dan kegiatan masuk ke HP.'
                  : permission === 'denied'
                  ? 'Izin notifikasi terblokir di browser. Buka Pengaturan Situs (ikon gembok di bilah alamat), izinkan Notifikasi, lalu muat ulang.'
                  : 'Terima notifikasi slip gaji, pengajuan/persetujuan cuti & izin, kegiatan, dan periode kinerja langsung di HP meski aplikasi ditutup.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={() => (requiresIOSInstall || permission === 'denied' ? setShowModal(true) : void handleEnable())}
              className="px-3.5 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <BellRing className="w-3.5 h-3.5" />
              {busy
                ? 'Mengaktifkan...'
                : requiresIOSInstall
                ? 'Lihat Cara di iOS'
                : permission === 'denied'
                ? 'Cara Buka Blokir'
                : 'Aktifkan Notifikasi'}
            </button>
            <button
              type="button"
              onClick={() => setDismissedBanner(true)}
              className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Tutup ajakan notifikasi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        {error && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-medium space-y-1">
            <p>{error}</p>
            {isSamsungInternet && (
              <p className="text-[11px] text-[#093275]">
                Pengguna Samsung Internet: ketuk tombol <strong>Notif HP</strong> di pojok kanan atas untuk melihat panduan pengaturan Samsung Internet &amp; PWA.
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      {variant === 'settings-row' ? (
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer ${className}`.trim()}
        >
          <span
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
              isSubscribed
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : permission === 'denied'
                ? 'bg-red-50 text-red-600 border border-red-200'
                : 'bg-amber-50 text-amber-700 border border-amber-200'
            }`}
          >
            {isSubscribed ? (
              <Bell className="w-5 h-5" />
            ) : permission === 'denied' ? (
              <BellOff className="w-5 h-5" />
            ) : (
              <BellRing className="w-5 h-5" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[#111827]">Notifikasi HP</p>
            <p className="text-xs text-[#6B7280] truncate">
              {isSubscribed
                ? `Aktif${deviceCount > 0 ? ` · ${deviceCount} perangkat` : ' di perangkat ini'}`
                : permission === 'denied'
                ? 'Izin diblokir browser — ketuk untuk panduan'
                : requiresIOSInstall
                ? 'Pasang ke Layar Utama untuk aktifkan (iOS)'
                : 'Belum aktif — ketuk untuk mengatur & tes'}
            </p>
          </div>
          <span
            className={`px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0 ${
              isSubscribed
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : permission === 'denied'
                ? 'bg-red-50 text-red-700 border border-red-200'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            {isSubscribed ? 'Aktif' : permission === 'denied' ? 'Blokir' : 'Atur'}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setShowModal(true)}
          title={isSubscribed ? 'Notifikasi HP Aktif — Ketuk untuk kelola / tes' : 'Aktifkan Notifikasi HP'}
          className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
            isSubscribed
              ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-300/40 text-emerald-100'
              : 'bg-amber-400/20 hover:bg-amber-400/30 border-amber-300/45 text-amber-100'
          } ${className}`.trim()}
        >
          {isSubscribed ? (
            <Bell className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <BellRing className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{isSubscribed ? 'Notif Aktif' : 'Notif HP'}</span>
        </button>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 short-landscape:p-2 overflow-y-auto text-left">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <BellRing className="w-5 h-5" />
                <div>
                  <h3 className="font-bold text-sm">Notifikasi Langsung ke HP</h3>
                  <p className="text-[11px] text-blue-100">
                    Untuk hasil optimal, gunakan browser Google Chrome
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg hover:bg-white/15 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 short-landscape:p-4 space-y-4 text-xs text-[#1F2937] flex-1 overflow-y-auto">
              <div
                className={`p-3 rounded-xl border flex items-start gap-2.5 ${
                  isSubscribed
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : permission === 'denied'
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-blue-50 border-blue-200 text-[#093275]'
                }`}
              >
                {isSubscribed ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : permission === 'denied' ? (
                  <BellOff className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <BellRing className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <p className="font-bold">
                    {isSubscribed
                      ? 'Notifikasi HP Aktif di Perangkat Ini'
                      : permission === 'denied'
                      ? 'Izin Notifikasi Diblokir Browser'
                      : 'Notifikasi HP Belum Diaktifkan'}
                  </p>
                  <p className="text-[11px] leading-relaxed">
                    {isSubscribed
                      ? `Aplikasi ini terdaftar menerima notifikasi slip gaji, pengajuan/persetujuan cuti & izin, kegiatan, pengumuman, dan periode kinerja (${deviceCount} perangkat terdaftar).`
                      : permission === 'denied'
                      ? 'Buka pengaturan situs pada browser HP (ikon gembok di bilah alamat), ubah Izin Notifikasi menjadi "Izinkan", lalu muat ulang halaman.'
                      : 'Aktifkan notifikasi agar pemberitahuan tetap masuk ke layar HP meskipun aplikasi sedang ditutup.'}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-[#093275] flex items-start gap-2">
                <Smartphone className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="text-[11px] leading-relaxed">
                  <strong>Rekomendasi Browser:</strong> Untuk hasil notifikasi yang paling optimal dan stabil, gunakan browser <strong>Google Chrome</strong> (atau pasang aplikasi melalui Google Chrome).
                </p>
              </div>

              {isSamsungInternet && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1.5">
                  <p className="font-bold text-[11px] flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5" /> Khusus Pengguna Samsung Internet / PWA
                  </p>
                  <p className="text-[11px] leading-relaxed">
                    Jika setelah mengetuk <strong>Izinkan</strong> tombol tetap kembali ke <em>Aktifkan Notifikasi HP</em> atau notifikasi tidak muncul:
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                    <li>
                      Buka <strong>Pengaturan Samsung Internet → Situs dan unduhan → Notifikasi</strong>, pastikan situs ini diizinkan.
                    </li>
                    <li>
                      Buka <strong>Setelan HP → Aplikasi → Samsung Internet</strong> (dan <strong>PegawaiMAN</strong> jika terinstal), aktifkan <strong>Pemberitahuan</strong> dan ubah <strong>Baterai</strong> menjadi <em>Tidak dibatasi</em>.
                    </li>
                    <li>
                      Jika masih terblokir di Samsung Internet, instal aplikasi PWA melalui <strong>Google Chrome</strong> untuk dukungan notifikasi yang lebih stabil.
                    </li>
                  </ul>
                </div>
              )}

              {isStandalone && !requiresIOSInstall && !isSamsungInternet && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 space-y-1">
                  <p className="font-bold text-[11px] text-[#093275] flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5" /> Tips Aplikasi Terinstal di Android
                  </p>
                  <p className="text-[11px] leading-relaxed">
                    Jika notifikasi masuk di browser web tetapi tidak muncul di aplikasi terinstal, ketuk{' '}
                    <strong>Daftar Ulang Perangkat</strong> di bawah. Pastikan juga di{' '}
                    <strong>Setelan HP → Aplikasi → PegawaiMAN</strong> izin <strong>Notifikasi</strong> aktif dan{' '}
                    <strong>Baterai</strong> disetel ke <em>Tidak dibatasi</em>.
                  </p>
                </div>
              )}

              {requiresIOSInstall && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1.5">
                  <p className="font-bold flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4" /> Khusus Pengguna iPhone / iPad
                  </p>
                  <p className="text-[11px]">
                    1. Ketuk tombol <strong>Bagikan</strong> <Share className="w-3 h-3 inline" /> di Safari.
                  </p>
                  <p className="text-[11px]">
                    2. Pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>, lalu buka aplikasi dari ikon tersebut dan aktifkan notifikasi.
                  </p>
                </div>
              )}

              {!supported && !requiresIOSInstall && (
                <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-[11px]">
                  Browser ini belum mendukung Web Push Notification. Gunakan Chrome, Edge, Firefox, atau Safari iOS versi terbaru.
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px] font-medium">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                {!isSubscribed ? (
                  <button
                    type="button"
                    disabled={busy || (!supported && !requiresIOSInstall)}
                    onClick={() => void handleEnable()}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <BellRing className="w-4 h-4" />
                    {busy ? 'Mengaktifkan...' : 'Aktifkan Notifikasi HP'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDisable()}
                      className="px-3 py-2.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <BellOff className="w-3.5 h-3.5" /> Nonaktifkan
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRefresh()}
                      className="px-3 py-2.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#093275] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Daftar Ulang Perangkat
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTest()}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {busy ? 'Mengirim...' : 'Tes Notifikasi HP'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
