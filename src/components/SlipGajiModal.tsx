import React, { useState } from 'react';
import { ArrowLeft, Download, X } from 'lucide-react';
import { downloadSlipGajiPdf } from '../lib/pdf';
import { formatRibuan, getPayrollCutoffPeriodLabel, sanitizeSafeUrl } from '../lib/utils';
import type { PayrollRecord, PayrollSignature, SchoolSettings } from '../types/app';

interface SlipGajiModalProps {
  payroll: PayrollRecord | null;
  school: SchoolSettings;
  signature?: PayrollSignature | null;
  employeeEmail?: string;
  employeePendidikan?: string;
  onClose: () => void;
}

interface DetailRowProps {
  label: string;
  formula?: string;
  amount?: number;
  isDeduction?: boolean;
}

const DetailRow: React.FC<DetailRowProps> = ({ label, formula, amount, isDeduction }) => {
  const num = Number(amount) || 0;
  return (
    <div className="py-2 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-[#374151]">{label}</p>
        {formula && (
          <p className="text-[11px] text-[#6B7280] font-mono-tabular mt-0.5">{formula}</p>
        )}
      </div>
      <div
        className={`text-xs sm:text-[13px] font-bold font-mono-tabular whitespace-nowrap shrink-0 text-right ${
          num > 0 ? (isDeduction ? 'text-red-600' : 'text-[#1F2937]') : 'text-slate-400'
        }`}
      >
        {num > 0 ? `${isDeduction ? '-' : ''}Rp ${formatRibuan(num)}` : '-'}
      </div>
    </div>
  );
};

export const SlipGajiModal: React.FC<SlipGajiModalProps> = ({
  payroll,
  school,
  signature,
  employeeEmail,
  employeePendidikan,
  onClose,
}) => {
  const [downloading, setDownloading] = useState(false);

  if (!payroll) return null;

  const logoUrl = sanitizeSafeUrl(school.logoHeaderUrl) || sanitizeSafeUrl(school.logoLoginUrl);
  const resolvedEmail = payroll.email || employeeEmail || '-';
  const resolvedPendidikan = payroll.pendidikan || employeePendidikan || '-';
  const resolvedJabatan = payroll.jabatan || '-';
  const resolvedRekening = payroll.namaBank
    ? `${payroll.namaBank} ${payroll.noRekening || ''}`.trim()
    : payroll.noRekening || '-';
  const cutoffLabel = getPayrollCutoffPeriodLabel(payroll.bulan, payroll.tahun, payroll.periodeLabel);

  const kehadiranFormula =
    payroll.tarifKehadiran > 0
      ? `Rp ${formatRibuan(payroll.tarifKehadiran)} × ${payroll.jumlahTepatWaktu ?? 0} hari`
      : undefined;

  const freelanceFormula =
    payroll.tarifFreelance > 0 || payroll.jumlahFreelance > 0
      ? `Rp ${formatRibuan(payroll.tarifFreelance)} × ${payroll.jumlahFreelance || 0}`
      : undefined;

  const lemburFormula =
    payroll.tarifLembur > 0 || payroll.jumlahLembur > 0
      ? `Rp ${formatRibuan(payroll.tarifLembur)} × ${payroll.jumlahLembur || 0}`
      : undefined;

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadSlipGajiPdf(school.namaSekolah, payroll, signature, {
        schoolLogoUrl: logoUrl || undefined,
        employeeEmail: resolvedEmail,
        employeePendidikan: resolvedPendidikan !== '-' ? resolvedPendidikan : undefined,
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* App-native Navy Gradient Modal Header */}
        <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              title="Kembali"
              className="p-1.5 rounded-lg hover:bg-white/15 transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h3 className="font-bold text-base leading-tight">Slip Gaji</h3>
              <p className="text-[11px] text-blue-100/90 truncate">Bulan {payroll.periodeLabel}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownload()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#093275] hover:bg-blue-50 text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {downloading ? 'Menyiapkan...' : 'Download PDF'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Slip Gaji"
              className="p-1.5 rounded-lg text-white/90 hover:text-white hover:bg-white/15 transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Document Sheet */}
        <div className="p-3 sm:p-5 overflow-y-auto bg-slate-50/70">
          <div className="keep-light bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-4 text-[#1F2937]">
            {/* Kop: Logo left + Centered SLIP GAJI / Bulan ... */}
            <div className="flex items-center justify-between gap-3 border-b-2 border-[#093275]/15 pb-3.5">
              <div className="w-12 sm:w-16 h-12 sm:h-14 flex items-center justify-start shrink-0">
                {logoUrl && (
                  <img
                    src={logoUrl}
                    alt={school.namaSekolah}
                    referrerPolicy="no-referrer"
                    className="max-w-full max-h-full object-contain"
                  />
                )}
              </div>
              <div className="text-center flex-1 min-w-0">
                <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight text-[#093275] leading-tight">
                  SLIP GAJI
                </h2>
                <p className="text-xs sm:text-sm font-semibold italic text-[#4B5563] mt-0.5 truncate">
                  Bulan {payroll.periodeLabel}
                </p>
                {cutoffLabel && (
                  <p className="text-[11px] sm:text-xs font-medium text-[#6B7280] mt-0.5">
                    {cutoffLabel}
                  </p>
                )}
              </div>
              <div className="w-12 sm:w-16 shrink-0 hidden sm:block" aria-hidden="true" />
            </div>

            {/* Box 1: Identitas & Kehadiran */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs sm:text-[13px]">
              <div className="grid grid-cols-[92px_10px_1fr] sm:grid-cols-[120px_12px_1fr] items-baseline gap-y-1.5">
                <span className="font-semibold text-[#6B7280]">Nama</span>
                <span className="font-semibold text-[#6B7280]">:</span>
                <span className="font-bold text-[#1F2937]">{payroll.nama}</span>

                <span className="font-semibold text-[#6B7280]">Pendidikan</span>
                <span className="font-semibold text-[#6B7280]">:</span>
                <span className="font-semibold text-[#1F2937]">{resolvedPendidikan}</span>

                <span className="font-semibold text-[#6B7280]">Jabatan</span>
                <span className="font-semibold text-[#6B7280]">:</span>
                <span className="font-semibold text-[#1F2937]">{resolvedJabatan}</span>

                <span className="font-semibold text-[#6B7280]">Hadir Kerja</span>
                <span className="font-semibold text-[#6B7280]">:</span>
                <span className="font-bold text-[#1F2937] font-mono-tabular">
                  {payroll.jumlahHadir ?? 0} Hari
                </span>

                <span className="font-semibold text-[#6B7280]">Tepat Waktu</span>
                <span className="font-semibold text-[#6B7280]">:</span>
                <span className="font-bold text-[#1F2937] font-mono-tabular">
                  {payroll.jumlahTepatWaktu ?? 0} Hari
                </span>
              </div>
            </div>

            {/* Box 2: Rincian Gaji Pokok, Tunjangan & Lain - lain */}
            <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
              {/* Gaji Pokok */}
              <div className="bg-slate-50/70 border-b border-slate-200 px-4 py-2.5 flex items-center justify-between gap-3">
                <span className="text-xs sm:text-[13px] font-bold text-[#1F2937]">Gaji Pokok</span>
                <span
                  className={`text-sm sm:text-base font-extrabold font-mono-tabular whitespace-nowrap ${
                    payroll.gajiPokok > 0 ? 'text-[#093275]' : 'text-slate-400'
                  }`}
                >
                  {payroll.gajiPokok > 0 ? `Rp ${formatRibuan(payroll.gajiPokok)}` : '-'}
                </span>
              </div>

              {/* Section: Tunjangan */}
              <div className="px-4 py-1.5 bg-slate-50 border-b border-slate-100 text-[11px] font-extrabold uppercase tracking-wider text-[#093275]">
                Tunjangan
              </div>
              <div className="px-4 divide-y divide-slate-100">
                <DetailRow
                  label="Kehadiran"
                  formula={kehadiranFormula}
                  amount={payroll.tunjanganKehadiran}
                />
                <DetailRow
                  label="Pendidikan"
                  formula={resolvedPendidikan !== '-' ? resolvedPendidikan : undefined}
                  amount={payroll.tunjanganPendidikan}
                />
                <DetailRow
                  label="Jabatan"
                  formula={resolvedJabatan !== '-' ? resolvedJabatan : undefined}
                  amount={payroll.tunjanganJabatan}
                />
              </div>

              {/* Section: Lain - lain */}
              <div className="px-4 py-1.5 bg-slate-50 border-y border-slate-100 text-[11px] font-extrabold uppercase tracking-wider text-[#093275]">
                Lain - lain
              </div>
              <div className="px-4 divide-y divide-slate-100">
                <DetailRow
                  label="Pengajar Freelance"
                  formula={freelanceFormula}
                  amount={payroll.pengajarFreelance}
                />
                <DetailRow label="Kasbon" amount={payroll.kasbon} isDeduction />
                <DetailRow label="Fasilitas (Non Tunai)" amount={payroll.fasilitasNonTunai} />
                <DetailRow label="Lembur" formula={lemburFormula} amount={payroll.lembur} />
              </div>
            </div>

            {/* Box 3: Total */}
            <div className="rounded-xl border border-[#093275]/25 bg-blue-50/70 px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-xs sm:text-sm font-bold text-[#093275]">Total</span>
              <div className="bg-white border border-[#093275]/30 rounded-lg px-3.5 py-1.5 min-w-[155px] sm:min-w-[220px] flex items-center justify-between gap-4 font-extrabold text-sm sm:text-lg text-[#093275] font-mono-tabular shadow-xs">
                <span>Rp</span>
                <span>{formatRibuan(payroll.totalMukafaah)}</span>
              </div>
            </div>

            {/* Tanda Tangan Penerima (jika sudah TTD) */}
            {signature?.signatureDataUrl && (
              <div className="pt-2 flex items-start justify-start text-xs text-[#1F2937]">
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold text-[#6B7280]">Tanda Tangan Penerima</p>
                  <div className="inline-block rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-1.5">
                    <img
                      src={signature.signatureDataUrl}
                      alt={`TTD ${payroll.nama}`}
                      className="h-11 object-contain"
                    />
                  </div>
                  <p className="text-[10px] text-[#6B7280]">
                    {payroll.nama} · {signature.signedAt}
                  </p>
                </div>
              </div>
            )}

            {/* Footer Metadata */}
            <div className="border-t border-slate-200 pt-2.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] text-[#6B7280]">
              <span>Periode kerja: {payroll.periodeLabel}</span>
              <span aria-hidden="true">·</span>
              <span>Rekening: {resolvedRekening}</span>
              <span aria-hidden="true">·</span>
              <span>Email: {resolvedEmail}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
