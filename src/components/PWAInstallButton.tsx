import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { useRegisterBackOverlay } from '../hooks/useDashboardBackNavigation';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { sanitizeSafeUrl } from '../lib/utils';

interface PWAInstallButtonProps {
  variant?: 'header' | 'banner';
  apkDownloadUrl?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  apkDownloadUrl,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  useRegisterBackOverlay(showIOSGuide, () => setShowIOSGuide(false));

  const safeApkUrl = sanitizeSafeUrl(apkDownloadUrl);
  const showPwaButton = !isInstalled && (isInstallable || isIOS);

  if (!showPwaButton && !safeApkUrl) {
    return null;
  }

  const handleAction = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'banner' ? (
        <div className="space-y-2">
          {safeApkUrl && !isIOS && (
            <a
              href={safeApkUrl}
              target="_blank"
              rel="noopener noreferrer"
              download
              className="w-full py-2.5 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-sm"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>Download Aplikasi Android (.APK)</span>
              <Download className="w-3.5 h-3.5 shrink-0" />
            </a>
          )}

          {showPwaButton && (
            <button
              type="button"
              onClick={handleAction}
              className="w-full py-2.5 px-3.5 rounded-xl border border-[#093275]/25 bg-blue-50/80 hover:bg-blue-100/80 text-[#093275] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <img
                src="/pwa-192x192.png"
                alt="PegawaiMAN"
                className="w-5 h-5 rounded-md object-contain shrink-0"
              />
              <span>{isIOS ? 'Pasang Aplikasi PegawaiMAN (iOS)' : 'Install Cepat via Browser (PWA)'}</span>
              <Download className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-1.5 shrink-0">
          {safeApkUrl && !isIOS && (
            <a
              href={safeApkUrl}
              target="_blank"
              rel="noopener noreferrer"
              download
              title="Download File APK Android"
              className="px-2.5 py-1.5 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-300/40 text-emerald-100 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">APK</span>
            </a>
          )}
          {showPwaButton && (
            <button
              type="button"
              onClick={handleAction}
              title="Install Aplikasi PegawaiMAN"
              className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Install App</span>
            </button>
          )}
        </div>
      )}

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 text-left">
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="PegawaiMAN"
                  className="w-7 h-7 rounded-lg object-contain bg-white/10"
                />
                <h3 className="font-bold text-sm">Pasang PegawaiMAN di iPhone/iPad</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Tutup panduan"
                className="p-1 rounded-lg hover:bg-white/15 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-[#374151]">
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-blue-50 text-[#093275] font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <p>
                  Ketuk ikon <strong className="inline-flex items-center gap-1 text-[#093275]">Bagikan <Share className="w-3.5 h-3.5 inline" /></strong> pada bilah browser Safari.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-blue-50 text-[#093275] font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <p>
                  Gulir ke bawah lalu pilih <strong className="inline-flex items-center gap-1 text-[#093275]">Tambah ke Layar Utama <Smartphone className="w-3.5 h-3.5 inline" /></strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-2 w-full rounded-xl bg-[#093275] hover:bg-[#062152] py-2.5 text-xs font-bold text-white transition-colors"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
