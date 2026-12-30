import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, ExternalLink, FileText, LogIn } from 'lucide-react';
import { getPublicPermit } from '../lib/apiService';
import { downloadSuratCutiPdf, downloadSuratIzinPdf } from '../lib/pdf';
import { sanitizeSafeUrl } from '../lib/utils';
import type { PublicPermitResponse } from '../types/app';
import { SuratPerizinanSheet, type SuratPerizinanTarget } from './SuratPerizinanModal';
import { ThemeToggleButton } from './ThemeToggleButton';

interface PublicPermitViewProps {
  token: string;
  onExitToApp: () => void;
}

export const PublicPermitView: React.FC<PublicPermitViewProps> = ({ token, onExitToApp }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<PublicPermitResponse | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getPublicPermit(token)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Tautan berkas tidak valid atau belum disetujui.');
          setData(null);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleDownloadPdf = async () => {
    if (!data) return;
    setDownloading(true);
    try {
      const logoUrl =
        sanitizeSafeUrl(data.school.logoHeaderUrl) || sanitizeSafeUrl(data.school.logoLoginUrl) || undefined;
      if (data.kind === 'izin') {
        await downloadSuratIzinPdf(data.school.namaSekolah, data.permit, data.signers, undefined, {
          schoolLogoUrl: logoUrl,
        });
      } else {
        await downloadSuratCutiPdf(data.school.namaSekolah, data.permit, data.signers, undefined, {
          schoolLogoUrl: logoUrl,
        });
      }
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-dvh bg-app-pattern flex flex-col items-center justify-center p-6">
        <div className="w-8 h-8 rounded-full border-[3px] border-[#093275]/15 border-t-[#093275] dark:border-sky-300/20 dark:border-t-sky-300 animate-spin mb-3" />
        <p className="text-xs font-semibold text-[#093275] dark:text-slate-200">Memuat berkas perizinan resmi...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-dvh bg-app-pattern flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-md w-full p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-base font-extrabold text-[#111827]">Berkas Tidak Dapat Ditampilkan</h1>
            <p className="text-xs text-[#4B5563] leading-relaxed">
              {error || 'Tautan berkas izin/cuti tidak valid atau pengajuan belum disetujui.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onExitToApp}
            className="w-full py-2.5 px-4 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <LogIn className="w-4 h-4" />
            <span>Buka Halaman Utama / Login</span>
          </button>
        </div>
      </div>
    );
  }

  const sheetTarget: SuratPerizinanTarget =
    data.kind === 'izin' ? { kind: 'izin', data: data.permit } : { kind: 'cuti', data: data.permit };
  const safeAttachmentUrl = sanitizeSafeUrl(data.permit.lampiranUrl);
  const logoUrl =
    sanitizeSafeUrl(data.school.logoHeaderUrl) || sanitizeSafeUrl(data.school.logoLoginUrl) || '';

  return (
    <div className="min-h-dvh bg-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="bg-gradient-to-r from-[#093275] to-[#062152] text-white shadow-md sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={data.school.namaSekolah}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-lg bg-white p-1 object-contain shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                  Dokumen Resmi Terverifikasi
                </span>
              </div>
              <h1 className="text-sm sm:text-base font-extrabold truncate">
                {data.kind === 'izin' ? 'Berkas Izin Disetujui' : 'Berkas Cuti Disetujui'} ·{' '}
                {data.school.namaSekolah || "Ma'had An-Nama'"}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <ThemeToggleButton variant="icon" />
            {safeAttachmentUrl && (
              <a
                href={safeAttachmentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Lampiran</span>
              </a>
            )}
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#093275] hover:bg-blue-50 text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloading ? 'Menyiapkan...' : 'Unduh PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onExitToApp}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/30 text-white hover:bg-white/10 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Login Aplikasi</span>
            </button>
          </div>
        </div>
      </header>

      {/* Printable / Readable Paper Sheet */}
      <main className="flex-1 max-w-4xl w-full mx-auto p-3 sm:p-6 space-y-3">
        <SuratPerizinanSheet target={sheetTarget} school={data.school} directory={data.signers} />
        <p className="text-center text-[11px] text-[#6B7280] pb-4">
          Tautan berkas ini dapat diakses tanpa login untuk verifikasi internal Ma&apos;had An-Nama&apos;.
        </p>
      </main>
    </div>
  );
};
