import React, { useState } from 'react';
import { ChevronRight, Download, Share, Smartphone, X } from 'lucide-react';
import { useRegisterBackOverlay } from '../hooks/useDashboardBackNavigation';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'banner' | 'settings-row';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  useRegisterBackOverlay(showIOSGuide, () => setShowIOSGuide(false));

  if (isInstalled || (!isInstallable && !isIOS)) {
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
      {variant === 'settings-row' ? (
        <button
          type="button"
          onClick={handleAction}
          className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer ${className}`}
        >
          <span className="w-10 h-10 rounded-2xl bg-blue-50 text-[#093275] border border-blue-200 flex items-center justify-center shrink-0">
            <Download className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[#111827]">
              {isIOS ? 'Pasang Aplikasi (iOS)' : 'Unduh / Pasang Aplikasi'}
            </p>
            <p className="text-xs text-[#6B7280] truncate">
              Simpan aplikasi ke layar utama HP
            </p>
          </div>
          <span className="px-2 py-0.5 rounded-lg bg-blue-50 border border-blue-200 text-[#093275] text-[10px] font-bold shrink-0">
            Unduh
          </span>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      ) : variant === 'banner' ? (
        <button
          type="button"
          onClick={handleAction}
          className={`w-full py-2.5 px-3.5 rounded-xl border border-[#093275]/25 bg-blue-50/80 hover:bg-blue-100/80 text-[#093275] text-xs font-bold flex items-center justify-center gap-2 transition-colors ${className}`}
        >
          <img
            src="/pwa-192x192.png"
            alt="PegawaiMAN"
            className="w-5 h-5 rounded-md object-contain shrink-0"
          />
          <span>{isIOS ? 'Pasang Aplikasi PegawaiMAN (iOS)' : 'Install Aplikasi di HP (PWA)'}</span>
          <Download className="w-3.5 h-3.5 shrink-0" />
        </button>
      ) : (
        <button
          type="button"
          onClick={handleAction}
          title="Unduh / Install Aplikasi PegawaiMAN (PWA)"
          className={`px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${className}`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Unduh</span>
        </button>
      )}

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 short-landscape:p-2 overflow-y-auto text-left">
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between gap-3 shrink-0">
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
            <div className="p-5 short-landscape:p-4 space-y-3 text-xs text-[#374151] overflow-y-auto">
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
