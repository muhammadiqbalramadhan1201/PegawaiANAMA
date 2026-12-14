import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  X,
} from 'lucide-react';
import { normalizeSafeDocUrl } from '../lib/utils';

export interface DokumentasiPreviewItem {
  url: string;
  title?: string;
  hideDownload?: boolean;
}

interface DokumentasiModalProps {
  doc: DokumentasiPreviewItem | null;
  onClose: () => void;
}

function getGoogleDrivePreviewUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.hostname.toLowerCase().includes('drive.google.com')) return null;
    const matchPath = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    const id = matchPath?.[1] || parsed.searchParams.get('id');
    if (!id) return null;
    return `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`;
  } catch {
    return null;
  }
}

function isLikelyImageUrl(rawUrl: string): boolean {
  try {
    const clean = rawUrl.split('?')[0].split('#')[0].toLowerCase();
    return /\.(png|jpe?g|webp|gif|bmp|svg)$/.test(clean);
  } catch {
    return false;
  }
}

export const DokumentasiModal: React.FC<DokumentasiModalProps> = ({ doc, onClose }) => {
  const safeUrl = useMemo(() => (doc ? normalizeSafeDocUrl(doc.url) : ''), [doc]);
  const isInternalFile = Boolean(
    safeUrl && (safeUrl.startsWith('/api/files/') || safeUrl.startsWith('/downloads/'))
  );

  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [blobUrl, setBlobUrl] = useState('');
  const [mimeType, setMimeType] = useState('');
  const [extImgFailed, setExtImgFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setExtImgFailed(false);
    setCopied(false);
    setErrorText('');
    setBlobUrl('');
    setMimeType('');

    if (!doc || !safeUrl || !isInternalFile) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    let createdUrl = '';

    const fetchInternal = async () => {
      setLoading(true);
      try {
        const res = await fetch(safeUrl, {
          credentials: 'same-origin',
          signal: controller.signal,
        });
        if (!res.ok) {
          let errMsg = `Berkas tidak dapat dimuat (HTTP ${res.status}).`;
          try {
            const payload = (await res.json()) as { error?: string };
            if (payload?.error) errMsg = payload.error;
          } catch {
            // ignore non-json error response
          }
          throw new Error(errMsg);
        }
        const blob = await res.blob();
        if (controller.signal.aborted) return;
        const type = (blob.type || res.headers.get('content-type') || '').toLowerCase();
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
        setMimeType(type);
      } catch (err) {
        if (!controller.signal.aborted) {
          setErrorText(
            err instanceof Error ? err.message : 'Gagal memuat lampiran dokumentasi.'
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void fetchInternal();

    return () => {
      controller.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [doc, safeUrl, isInternalFile]);

  if (!doc) return null;

  const title = doc.title?.trim() || 'Lampiran Dokumentasi';
  const drivePreviewUrl = !isInternalFile && safeUrl ? getGoogleDrivePreviewUrl(safeUrl) : null;
  const externalIsImage = !isInternalFile && safeUrl && isLikelyImageUrl(safeUrl) && !extImgFailed;
  const downloadHref = isInternalFile ? blobUrl || safeUrl : safeUrl;

  const handleCopyUrl = async () => {
    if (!safeUrl) return;
    try {
      const fullUrl = safeUrl.startsWith('/') ? `${window.location.origin}${safeUrl}` : safeUrl;
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors in restricted browsers
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden text-xs"
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-4 h-4 shrink-0 text-blue-200" />
            <div className="min-w-0">
              <h3 className="font-bold text-sm truncate">{title}</h3>
              <p className="text-[11px] text-blue-100 truncate">Pratinjau Lampiran Dokumentasi</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau"
            className="p-1.5 rounded-lg hover:bg-white/15 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4 bg-slate-50/70">
          {!safeUrl ? (
            <div className="p-6 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">Tautan Dokumentasi Tidak Valid</p>
                <p className="text-[11px] opacity-90">
                  Alamat dokumentasi tidak menggunakan format tautan yang aman atau berkas tidak ditemukan.
                </p>
              </div>
            </div>
          ) : isInternalFile ? (
            loading ? (
              <div className="py-16 flex flex-col items-center justify-center gap-2 text-[#4B5563]">
                <Loader2 className="w-7 h-7 animate-spin text-[#093275]" />
                <p className="font-semibold">Memuat berkas dokumentasi...</p>
              </div>
            ) : errorText ? (
              <div className="p-6 rounded-xl bg-red-50 border border-red-200 text-red-900 flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold">Gagal Membuka Dokumentasi</p>
                  <p className="text-[11px]">{errorText}</p>
                </div>
              </div>
            ) : blobUrl && mimeType.startsWith('image/') ? (
              <div className="flex flex-col items-center gap-2">
                <img
                  src={blobUrl}
                  alt={title}
                  className="max-h-[62vh] w-auto max-w-full rounded-xl border border-slate-200 bg-white object-contain shadow-sm"
                />
              </div>
            ) : blobUrl && mimeType.includes('pdf') ? (
              <div className="space-y-2">
                <iframe
                  src={doc.hideDownload ? `${blobUrl}#toolbar=0&navpanes=0` : blobUrl}
                  title={title}
                  className="w-full h-[60vh] rounded-xl border border-slate-200 bg-white"
                />
                {!doc.hideDownload && (
                  <p className="text-[11px] text-[#6B7280] text-center">
                    Jika pratinjau PDF tidak tampil pada perangkat mobile Anda, gunakan tombol{' '}
                    <strong>Unduh Berkas</strong> di bawah.
                  </p>
                )}
              </div>
            ) : blobUrl ? (
              <div className="p-6 rounded-xl bg-white border border-slate-200 text-center space-y-2">
                <FileText className="w-8 h-8 text-[#093275] mx-auto" />
                <p className="font-bold text-[#1F2937]">
                  {doc.hideDownload ? 'Pratinjau Tidak Tersedia' : 'Berkas Siap Diunduh'}
                </p>
                <p className="text-[11px] text-[#6B7280]">
                  {doc.hideDownload
                    ? `Tipe berkas (${mimeType || 'dokumen'}) tidak mendukung pratinjau langsung di layar.`
                    : `Tipe berkas (${mimeType || 'dokumen'}) tidak dapat dipratinjau langsung. Silakan unduh berkas di bawah ini.`}
                </p>
              </div>
            ) : null
          ) : (
            <div className="space-y-3">
              {drivePreviewUrl ? (
                <div className="space-y-2">
                  <iframe
                    src={drivePreviewUrl}
                    title={title}
                    allow="autoplay"
                    className="w-full h-[58vh] rounded-xl border border-slate-200 bg-white"
                  />
                  <p className="text-[11px] text-[#6B7280] text-center">
                    Pastikan izin berbagi Google Drive sudah dibuka agar pratinjau tampil, atau gunakan tombol{' '}
                    <strong>Buka Tautan</strong> di bawah.
                  </p>
                </div>
              ) : externalIsImage ? (
                <div className="flex flex-col items-center gap-2">
                  <img
                    src={safeUrl}
                    alt={title}
                    onError={() => setExtImgFailed(true)}
                    className="max-h-[60vh] w-auto max-w-full rounded-xl border border-slate-200 bg-white object-contain shadow-sm"
                  />
                </div>
              ) : (
                <div className="p-5 rounded-xl bg-white border border-slate-200 space-y-2">
                  <div className="flex items-center gap-2 text-[#093275] font-bold">
                    <ImageIcon className="w-4 h-4 shrink-0" />
                    <span>Tautan Dokumentasi Eksternal</span>
                  </div>
                  <p className="text-[11px] text-[#4B5563] break-all bg-slate-50 border border-slate-200 rounded-lg p-2.5 font-mono">
                    {safeUrl}
                  </p>
                  <p className="text-[11px] text-[#6B7280]">
                    Klik tombol <strong>Buka Tautan</strong> untuk membuka dokumentasi pada peramban perangkat Anda, atau salin tautan jika diperlukan.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {!doc.hideDownload && safeUrl && isInternalFile && downloadHref && !errorText && (
              <a
                href={downloadHref}
                download={title.replace(/[^\w\s.-]+/g, '_')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh Berkas
              </a>
            )}
            {!doc.hideDownload && safeUrl && !isInternalFile && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Buka Tautan
              </a>
            )}
            {!doc.hideDownload && safeUrl && (
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#1F2937] font-semibold transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Tautan Disalin' : 'Salin Tautan'}
              </button>
            )}
            {doc.hideDownload && (
              <span className="text-[11px] font-semibold text-[#6B7280]">
                Mode lihat saja (tanpa unduh)
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-[#374151] hover:bg-slate-50"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
