import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Eraser, X } from 'lucide-react';

interface SignaturePadModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  statement?: string;
  noteLabel?: string;
  notePlaceholder?: string;
  noteValue?: string;
  onNoteChange?: (val: string) => void;
  noteMaxLength?: number;
  onClose: () => void;
  onConfirm: (dataUrl: string) => Promise<void> | void;
  submitting?: boolean;
}

export const SignaturePadModal: React.FC<SignaturePadModalProps> = ({
  open,
  title,
  subtitle,
  statement,
  noteLabel,
  notePlaceholder,
  noteValue = '',
  onNoteChange,
  noteMaxLength = 600,
  onClose,
  onConfirm,
  submitting = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const [hasStroke, setHasStroke] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const initCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#093275';
    ctx.fillStyle = '#093275';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, []);

  useEffect(() => {
    if (!open) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    setHasStroke(false);
    setLocalError(null);
    const raf = requestAnimationFrame(() => initCanvas());
    const timer = setTimeout(() => initCanvas(), 60);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [open, initCanvas]);

  if (!open) return null;

  const getPointFromClient = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const w = rect.width || canvas.width;
    const h = rect.height || canvas.height;
    return {
      x: ((clientX - rect.left) / w) * canvas.width,
      y: ((clientY - rect.top) / h) * canvas.height,
    };
  };

  const beginStroke = (x: number, y: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = '#093275';
    ctx.fillStyle = '#093275';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
    drawingRef.current = true;
    lastPointRef.current = { x, y };
    setHasStroke(true);
    setLocalError(null);
  };

  const continueStroke = (x: number, y: number) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = '#093275';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const prev = lastPointRef.current;
    ctx.beginPath();
    if (prev) {
      ctx.moveTo(prev.x, prev.y);
    } else {
      ctx.moveTo(x, y);
    }
    ctx.lineTo(x, y);
    ctx.stroke();
    lastPointRef.current = { x, y };
  };

  const endStroke = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore on synthetic or unsupported events
      }
    }
    const { x, y } = getPointFromClient(e.clientX, e.clientY);
    beginStroke(x, y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    const { x, y } = getPointFromClient(e.clientX, e.clientY);
    continueStroke(x, y);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    }
    endStroke();
  };

  const handleClear = () => {
    initCanvas();
    drawingRef.current = false;
    lastPointRef.current = null;
    setHasStroke(false);
    setLocalError(null);
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStroke) {
      setLocalError('Silakan goreskan tanda tangan Anda terlebih dahulu di kotak putih.');
      return;
    }
    setLocalError(null);
    let dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length > 180000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    }
    try {
      await onConfirm(dataUrl);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Gagal menyimpan tanda tangan.');
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 short-landscape:p-2 overflow-y-auto">
      <div className="bg-white rounded-[24px] shadow-xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 short-landscape:py-2.5 flex items-center justify-between shrink-0">
          <div>
            <h3 className="font-bold text-base">{title}</h3>
            {subtitle && <p className="text-xs text-blue-100 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 short-landscape:p-4 space-y-4 short-landscape:space-y-3 overflow-y-auto">
          {statement && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-slate-700 leading-relaxed">
              {statement}
            </div>
          )}

          {onNoteChange && (
            <div>
              <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                {noteLabel || 'Catatan / Saran (Opsional)'}
              </label>
              <textarea
                rows={2}
                maxLength={noteMaxLength}
                value={noteValue}
                onChange={(e) => onNoteChange(e.target.value)}
                placeholder={notePlaceholder || 'Tulis saran atau masukan untuk kegiatan ini (opsional)...'}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#093275]/25 focus:border-[#093275]"
              />
            </div>
          )}

          {localError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{localError}</span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-[#1F2937]">
                Area Tanda Tangan (Gores dengan jari / mouse)
              </span>
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#6B7280] hover:text-red-600"
              >
                <Eraser className="w-3.5 h-3.5" />
                Hapus
              </button>
            </div>
            <canvas
              ref={canvasRef}
              width={420}
              height={190}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{ touchAction: 'none' }}
              className="w-full h-44 short-landscape:h-28 border-2 border-dashed border-slate-300 rounded-xl bg-white select-none cursor-crosshair"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={!hasStroke || submitting}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#093275] text-white text-sm font-semibold hover:bg-[#062152] disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Menyimpan...' : 'Simpan Tanda Tangan'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
