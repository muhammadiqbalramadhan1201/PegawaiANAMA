import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getGoogleDriveEmbedInfo, normalizeSafeDocUrl } from '../lib/utils';

export interface DokumentasiPreviewItem {
  url: string;
  title?: string;
  hideDownload?: boolean;
  lockPrintLayout?: boolean;
}

interface DokumentasiModalProps {
  doc: DokumentasiPreviewItem | null;
  onClose: () => void;
}

const A4_STAGE_WIDTH = 816;
const A4_STAGE_HEIGHT = 1154;

function getGoogleDrivePreviewUrl(rawUrl: string): string | null {
  return getGoogleDriveEmbedInfo(rawUrl).embedUrl;
}

function getGoogleDocsPdfViewerUrl(rawUrl: string): string | null {
  const safe = normalizeSafeDocUrl(rawUrl);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    if (!parsed.hostname.toLowerCase().includes('docs.google.com')) return null;
    const match = parsed.pathname.match(/\/document\/d\/([a-zA-Z0-9_-]+)/);
    if (!match?.[1]) return null;
    const exportPdfUrl = `https://docs.google.com/document/d/${encodeURIComponent(match[1])}/export?format=pdf`;
    return `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(exportPdfUrl)}`;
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
  const [actualSize, setActualSize] = useState(false);
  const [usePdfFallback, setUsePdfFallback] = useState(false);
  const [stageWidth, setStageWidth] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setExtImgFailed(false);
    setCopied(false);
    setActualSize(false);
    setUsePdfFallback(false);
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

  useEffect(() => {
    const el = stageRef.current;
    if (!doc?.lockPrintLayout || !el) return;

    const updateWidth = () => {
      setStageWidth(el.clientWidth);
    };
    updateWidth();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }

    const observer = new ResizeObserver(() => {
      updateWidth();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [doc, loading, blobUrl, extImgFailed]);

  if (!doc) return null;

  const title = doc.title?.trim() || 'Lampiran Dokumentasi';
  const lockPrint = Boolean(doc.lockPrintLayout);
  const drivePreviewUrl = !isInternalFile && safeUrl ? getGoogleDrivePreviewUrl(safeUrl) : null;
  const googleDocsPdfUrl =
    lockPrint && !isInternalFile && safeUrl ? getGoogleDocsPdfViewerUrl(safeUrl) : null;
  const effectiveIframeUrl =
    usePdfFallback && googleDocsPdfUrl ? googleDocsPdfUrl : drivePreviewUrl;
  const externalIsImage = !isInternalFile && safeUrl && isLikelyImageUrl(safeUrl) && !extImgFailed;
  const downloadHref = isInternalFile ? blobUrl || safeUrl : safeUrl;

  const isIframePreview =
    (isInternalFile && Boolean(blobUrl) && mimeType.includes('pdf')) ||
    (!isInternalFile && Boolean(effectiveIframeUrl));

  const fitScale =
    stageWidth > 0
      ? Math.min(1, Math.max(0.28, (stageWidth - 8) / A4_STAGE_WIDTH))
      : 1;
  const activeScale = actualSize ? 1 : fitScale;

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

  const renderLockedPaperIframe = (src: string, helperNode?: React.ReactNode) => (
    <div className="space-y-2.5">
      <div
        ref={stageRef}
        className={`w-full rounded-xl bg-slate-200/80 border border-slate-300 p-2 sm:p-3 ${
          actualSize ? 'overflow-auto max-h-[65dvh]' : 'overflow-x-hidden overflow-y-auto max-h-[68dvh]'
        }`}
      >
        <div
          className="relative mx-auto bg-white border border-slate-300 shadow-[0_8px_28px_rgba(15,23,42,0.18)] overflow-hidden"
          style={{
            width: Math.round(A4_STAGE_WIDTH * activeScale),
            height: Math.round(A4_STAGE_HEIGHT * activeScale),
          }}
        >
          <div
            style={{
              width: A4_STAGE_WIDTH,
              height: A4_STAGE_HEIGHT,
              transform: `scale(${activeScale})`,
              transformOrigin: 'top left',
            }}
          >
            <iframe
              src={src}
              title={title}
              allow="autoplay"
              className="w-full h-full border-0 bg-white"
            />
          </div>
        </div>
      </div>
      {helperNode}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-3 sm:p-4 short-landscape:p-2 overflow-y-auto print:static print:bg-white print:p-0"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`bg-white rounded-2xl shadow-2xl border border-slate-200 w-full ${
          lockPrint ? 'max-w-4xl' : 'max-w-3xl'
        } max-h-[92dvh] flex flex-col overflow-hidden text-xs print:max-w-none print:max-h-none print:border-none print:shadow-none print:rounded-none`}
      >
        {/* Header */}
        <div className="print:hidden bg-gradient-to-r from-[#093275] to-[#062152] text-white px-4 sm:px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-4 h-4 shrink-0 text-blue-200" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="font-bold text-sm truncate">{title}</h3>
                {lockPrint && (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-400/20 border border-emerald-300/40 text-emerald-100 text-[10px] font-bold shrink-0">
                    <Lock className="w-2.5 h-2.5" />
                    Tata Letak Cetak
                  </span>
                )}
              </div>
              <p className="text-[11px] text-blue-100 truncate">
                {lockPrint
                  ? 'Pratinjau Terkunci pada Tata Letak Cetak (A4 Potret)'
                  : 'Pratinjau Lampiran Dokumentasi'}
              </p>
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

        {/* Locked Print Layout Toolbar */}
        {lockPrint && safeUrl && !errorText && !loading && (
          <div className="print:hidden px-4 sm:px-5 py-2 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#093275]">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Tata Letak Cetak Terkunci (A4 Potret)</span>
            </div>
            <div className="flex items-center gap-1.5">
              {googleDocsPdfUrl && (
                <button
                  type="button"
                  onClick={() => setUsePdfFallback((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#1F2937] text-[11px] font-semibold transition-colors"
                >
                  {usePdfFallback ? 'Pratinjau Standar' : 'Mode Cetak PDF'}
                </button>
              )}
              {isIframePreview && (
                <button
                  type="button"
                  onClick={() => setActualSize((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#1F2937] text-[11px] font-semibold transition-colors"
                >
                  {actualSize ? (
                    <>
                      <ZoomOut className="w-3.5 h-3.5 text-[#093275]" />
                      Sesuai Layar
                    </>
                  ) : (
                    <>
                      <ZoomIn className="w-3.5 h-3.5 text-[#093275]" />
                      Ukuran Asli 100%
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Body */}
        <div className="p-4 sm:p-5 short-landscape:p-3 overflow-y-auto flex-1 space-y-4 bg-slate-50/70 print:p-0 print:bg-white print:overflow-visible">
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
              lockPrint ? (
                <div className="rounded-xl bg-slate-200/80 border border-slate-300 p-3 sm:p-4 flex justify-center print:border-none print:bg-white print:p-0">
                  <div className="w-full max-w-[794px] aspect-[210/297] bg-white border border-slate-300 shadow-[0_8px_28px_rgba(15,23,42,0.18)] p-4 sm:p-6 flex items-center justify-center print:border-none print:shadow-none print:p-0">
                    <img
                      src={blobUrl}
                      alt={title}
                      className="w-full h-full object-contain"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <img
                    src={blobUrl}
                    alt={title}
                    className="max-h-[62vh] w-auto max-w-full rounded-xl border border-slate-200 bg-white object-contain shadow-sm"
                  />
                </div>
              )
            ) : blobUrl && mimeType.includes('pdf') ? (
              lockPrint ? (
                renderLockedPaperIframe(
                  doc.hideDownload
                    ? `${blobUrl}#toolbar=0&navpanes=0&view=FitH`
                    : `${blobUrl}#view=FitH`,
                  !doc.hideDownload ? (
                    <p className="text-[11px] text-[#6B7280] text-center">
                      Tampilan dikunci pada lembar cetak A4. Jika pratinjau PDF tidak tampil pada browser HP Anda, gunakan tombol{' '}
                      <strong>Unduh Berkas</strong> di bawah.
                    </p>
                  ) : null
                )
              ) : (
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
              )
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
              {effectiveIframeUrl ? (
                lockPrint ? (
                  renderLockedPaperIframe(
                    effectiveIframeUrl,
                    <p className="text-[11px] text-[#6B7280] text-center">
                      Tata letak dokumen dikunci pada rasio halaman cetak A4 agar tidak berubah saat dibuka di HP atau tablet. Pastikan izin berbagi berkas sudah dibuka.
                    </p>
                  )
                ) : (
                  <div className="space-y-2">
                    <iframe
                      src={effectiveIframeUrl}
                      title={title}
                      allow="autoplay"
                      className="w-full h-[58vh] rounded-xl border border-slate-200 bg-white"
                    />
                    <p className="text-[11px] text-[#6B7280] text-center">
                      Pastikan izin berbagi Google Drive sudah dibuka agar pratinjau tampil, atau gunakan tombol{' '}
                      <strong>Buka Tautan</strong> di bawah.
                    </p>
                  </div>
                )
              ) : externalIsImage ? (
                lockPrint ? (
                  <div className="rounded-xl bg-slate-200/80 border border-slate-300 p-3 sm:p-4 flex justify-center print:border-none print:bg-white print:p-0">
                    <div className="w-full max-w-[794px] aspect-[210/297] bg-white border border-slate-300 shadow-[0_8px_28px_rgba(15,23,42,0.18)] p-4 sm:p-6 flex items-center justify-center print:border-none print:shadow-none print:p-0">
                      <img
                        src={safeUrl}
                        alt={title}
                        onError={() => setExtImgFailed(true)}
                        className="w-full h-full object-contain"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <img
                      src={safeUrl}
                      alt={title}
                      onError={() => setExtImgFailed(true)}
                      className="max-h-[60vh] w-auto max-w-full rounded-xl border border-slate-200 bg-white object-contain shadow-sm"
                    />
                  </div>
                )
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
        <div className="print:hidden px-4 sm:px-5 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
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
