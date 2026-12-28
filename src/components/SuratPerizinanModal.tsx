import React, { useState } from 'react';
import { ArrowLeft, Download, X } from 'lucide-react';
import { downloadSuratCutiPdf, downloadSuratIzinPdf } from '../lib/pdf';
import { formatTanggalID, getJakartaDateParts, sanitizeSafeUrl } from '../lib/utils';
import type {
  CutiRequest,
  IzinRequest,
  SchoolSettings,
  StaffDirectoryEntry,
  StaffProfile,
} from '../types/app';

export type SuratPerizinanTarget =
  | { kind: 'izin'; data: IzinRequest }
  | { kind: 'cuti'; data: CutiRequest };

interface SuratPerizinanModalProps {
  target: SuratPerizinanTarget | null;
  school: Pick<SchoolSettings, 'namaSekolah' | 'logoHeaderUrl' | 'logoLoginUrl'> | {
    namaSekolah: string;
    logoHeaderUrl?: string;
    logoLoginUrl?: string;
  };
  directory?: Array<StaffDirectoryEntry | StaffProfile>;
  currentStaff?: StaffProfile | StaffDirectoryEntry;
  canDownload?: boolean;
  onClose: () => void;
}

function formatJakartaDateTimeDisplay(raw?: unknown): string {
  if (!raw) return '-';
  const str = String(raw).trim();
  if (!str) return '-';
  if (/^\d{2}\/\d{2}\/\d{4}/.test(str)) return str;
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const parts = getJakartaDateParts(parsed);
    return `${parts.formattedDate} ${parts.hhmm}`;
  }
  return str;
}

function findPerson(
  directory: Array<StaffDirectoryEntry | StaffProfile> | undefined,
  criteria: { id?: string; usernameOrName?: string }
): (StaffDirectoryEntry | StaffProfile) | undefined {
  if (!directory || directory.length === 0) return undefined;
  if (criteria.id) {
    const byId = directory.find((d) => d.id === criteria.id || d.uid === criteria.id);
    if (byId) return byId;
  }
  const needle = String(criteria.usernameOrName || '').trim().toLowerCase();
  if (needle) {
    return directory.find(
      (d) =>
        d.username.trim().toLowerCase() === needle ||
        d.namaLengkap.trim().toLowerCase() === needle
    );
  }
  return undefined;
}

function getFormalStampClass(statusWord: string): string {
  if (statusWord === 'DITOLAK') {
    return 'border-red-600 text-red-700';
  }
  if (statusWord === 'MENUNGGU') {
    return 'border-amber-600 text-amber-700';
  }
  return 'border-emerald-600 text-emerald-700';
}

export interface SuratPerizinanSheetProps {
  target: SuratPerizinanTarget;
  school: Pick<SchoolSettings, 'namaSekolah' | 'logoHeaderUrl' | 'logoLoginUrl'> | {
    namaSekolah: string;
    logoHeaderUrl?: string;
    logoLoginUrl?: string;
  };
  directory?: Array<StaffDirectoryEntry | StaffProfile>;
  currentStaff?: StaffProfile | StaffDirectoryEntry;
}

function resolveSuratComputed(
  target: SuratPerizinanTarget,
  school: SuratPerizinanSheetProps['school'],
  directory?: Array<StaffDirectoryEntry | StaffProfile>,
  currentStaff?: StaffProfile | StaffDirectoryEntry
) {
  const logoUrl =
    sanitizeSafeUrl(school.logoHeaderUrl) || sanitizeSafeUrl(school.logoLoginUrl) || '';

  const isIzin = target.kind === 'izin';
  const izin = isIzin ? target.data : null;
  const cuti = !isIzin ? target.data : null;

  const requestId = izin ? izin.id : cuti!.id;
  const statusAkhir = izin ? izin.status : cuti!.statusAkhir;
  const isPdfReady = izin
    ? izin.status === 'DISETUJUI'
    : Boolean(
        cuti &&
          cuti.statusAkhir === 'DISETUJUI' &&
          cuti.statusAdmin === 'DISETUJUI' &&
          cuti.statusKepalaUnit === 'DISETUJUI'
      );

  const staffId = izin ? izin.staffId : cuti!.staffId;
  const rawName = izin ? izin.nama : cuti!.nama;
  const penggantiId = izin ? izin.penggantiId : cuti!.penggantiId;
  const penggantiNama = izin ? izin.penggantiNama : cuti!.penggantiNama;

  const applicant =
    findPerson(directory, { id: staffId, usernameOrName: rawName }) ||
    (currentStaff && currentStaff.id === staffId ? currentStaff : undefined);
  const pengganti = findPerson(directory, { id: penggantiId, usernameOrName: penggantiNama });
  const adminPerson = findPerson(directory, {
    usernameOrName: izin ? izin.reviewedBy : cuti!.adminReviewedBy,
  });
  const kepalaUnitPerson = cuti
    ? findPerson(directory, {
        id: cuti.kepalaUnitId,
        usernameOrName: cuti.kepalaUnitReviewedBy || cuti.kepalaUnitNama,
      })
    : undefined;

  const applicantName = applicant?.namaLengkap || rawName;
  const applicantNiy = applicant?.niy || '-';
  const applicantJabatan = applicant?.jabatan || '-';
  const penggantiNiy = cuti?.penggantiNiy || pengganti?.niy || '-';
  const adminName = adminPerson?.namaLengkap || (izin ? izin.reviewedBy : cuti!.adminReviewedBy) || 'Administrator';
  const adminNiy = adminPerson?.niy || '-';
  const kepalaUnitName = cuti
    ? kepalaUnitPerson?.namaLengkap || cuti.kepalaUnitNama || cuti.kepalaUnitReviewedBy || '-'
    : '-';
  const kepalaUnitNiy = kepalaUnitPerson?.niy || '-';

  const dataRows: Array<{ label: string; value: string; highlightStatus?: boolean }> = izin
    ? [
        { label: 'Jenis Izin', value: izin.jenisIzin },
        { label: 'Tanggal Izin', value: formatTanggalID(izin.tanggal) },
        { label: 'Keterangan / Alasan', value: izin.alasan || '-' },
        { label: 'Pelimpahan Tugas', value: izin.penggantiNama || '-' },
        { label: 'NIY Pengganti', value: penggantiNiy },
        { label: 'Tugas Pelimpahan', value: izin.tugasDilimpahkan || '-' },
        { label: 'Status', value: izin.status, highlightStatus: true },
        ...(izin.catatanAdmin ? [{ label: 'Catatan Admin', value: izin.catatanAdmin }] : []),
      ]
    : [
        { label: 'Jenis Cuti', value: cuti!.jenisCuti },
        { label: 'Tanggal Mulai Cuti', value: formatTanggalID(cuti!.tanggalMulai) },
        { label: 'Tanggal Berakhir Cuti', value: formatTanggalID(cuti!.tanggalBerakhir) },
        { label: 'Lama Cuti', value: `${cuti!.jumlahHari} hari` },
        { label: 'Keterangan / Alasan', value: cuti!.alasan || '-' },
        { label: 'Pelimpahan Tugas', value: cuti!.penggantiNama || '-' },
        { label: 'NIY Pengganti', value: penggantiNiy },
        { label: 'Tugas Pelimpahan', value: cuti!.tugasDilimpahkan || '-' },
        { label: 'Status', value: cuti!.statusAkhir, highlightStatus: true },
        ...(cuti!.catatanKepalaUnit
          ? [{ label: 'Catatan Kepala Unit', value: cuti!.catatanKepalaUnit }]
          : []),
        ...(cuti!.catatanAdmin ? [{ label: 'Catatan Admin', value: cuti!.catatanAdmin }] : []),
      ];

  return {
    logoUrl,
    isIzin,
    izin,
    cuti,
    requestId,
    statusAkhir,
    isPdfReady,
    applicantName,
    applicantNiy,
    applicantJabatan,
    adminName,
    adminNiy,
    kepalaUnitName,
    kepalaUnitNiy,
    dataRows,
  };
}

export const SuratPerizinanSheet: React.FC<SuratPerizinanSheetProps> = ({
  target,
  school,
  directory,
  currentStaff,
}) => {
  const {
    logoUrl,
    isIzin,
    izin,
    cuti,
    requestId,
    statusAkhir,
    applicantName,
    applicantNiy,
    applicantJabatan,
    adminName,
    adminNiy,
    kepalaUnitName,
    kepalaUnitNiy,
    dataRows,
  } = resolveSuratComputed(target, school, directory, currentStaff);

  return (
    <div className="keep-light relative bg-white border border-slate-300 shadow-sm p-4 sm:p-7 text-[#1F2937] overflow-hidden">
            {/* Background Logo Watermark matching PDF */}
            {logoUrl && (
              <div
                aria-hidden="true"
                className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0"
              >
                <img
                  src={logoUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-60 sm:w-80 max-w-[68%] max-h-[68%] object-contain opacity-[0.085]"
                />
              </div>
            )}

            <div className="relative z-10 space-y-4">
              {/* Kop Surat Resmi */}
              <div className="pb-3 border-b-[3px] border-double border-[#093275]">
                <div className="flex items-center justify-between gap-3">
                  <div className="w-12 sm:w-16 h-12 sm:h-16 flex items-center justify-start shrink-0">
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
                    <p className="text-sm sm:text-base font-extrabold tracking-wide text-[#093275] uppercase leading-tight">
                      {school.namaSekolah || 'LEMBAGA'}
                    </p>
                    <h2 className="text-xs sm:text-sm font-extrabold tracking-wider text-[#111827] uppercase mt-0.5">
                      {isIzin ? 'FORMULIR PENGAJUAN IZIN TIDAK MASUK' : 'FORMULIR PENGAJUAN CUTI PEGAWAI'}
                    </h2>
                    <p className="text-[10px] sm:text-[11px] text-[#4B5563] mt-0.5">
                      Dokumen Resmi Kepegawaian · Sistem Informasi Pegawai
                    </p>
                  </div>
                  <div className="w-12 sm:w-16 shrink-0 hidden sm:block" aria-hidden="true" />
                </div>
              </div>

              {/* Meta Bar: ID Pengajuan & Status Stamp */}
              <div className="border border-slate-300 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-[#4B5563]">ID Pengajuan :</span>
                  <span className="font-mono font-bold text-[#111827] truncate">{requestId}</span>
                </div>
                <span
                  className={`px-2.5 py-0.5 border font-extrabold text-[11px] tracking-wide uppercase ${getFormalStampClass(
                    statusAkhir
                  )}`}
                >
                  {statusAkhir}
                </span>
              </div>

              {/* Section I & II Formal Grid Table (transparent cells over watermark) */}
              <div className="border border-slate-300 overflow-hidden text-xs">
                <table className="w-full border-collapse text-left">
                  <tbody>
                    <tr className="border-b border-slate-300">
                      <th
                        colSpan={2}
                        className="px-3 py-2 font-extrabold text-[#093275] text-xs tracking-wide"
                      >
                        I. DATA PEGAWAI
                      </th>
                    </tr>
                    <tr className="border-b border-slate-300 align-top">
                      <td className="px-3 py-2 font-bold text-[#374151] w-[38%] sm:w-[34%] border-r border-slate-300">
                        Nama Pegawai
                      </td>
                      <td className="px-3 py-2 text-[#1F2937] font-semibold">: {applicantName}</td>
                    </tr>
                    <tr className="border-b border-slate-300 align-top">
                      <td className="px-3 py-2 font-bold text-[#374151] border-r border-slate-300">
                        NIY
                      </td>
                      <td className="px-3 py-2 text-[#1F2937] font-mono-tabular">: {applicantNiy}</td>
                    </tr>
                    <tr className="border-b border-slate-300 align-top">
                      <td className="px-3 py-2 font-bold text-[#374151] border-r border-slate-300">
                        Jabatan
                      </td>
                      <td className="px-3 py-2 text-[#1F2937]">: {applicantJabatan}</td>
                    </tr>

                    <tr className="border-b border-slate-300">
                      <th
                        colSpan={2}
                        className="px-3 py-2 font-extrabold text-[#093275] text-xs tracking-wide"
                      >
                        {isIzin ? 'II. DATA IZIN' : 'II. DATA CUTI'}
                      </th>
                    </tr>
                    {dataRows.map((row, idx) => (
                      <tr
                        key={row.label}
                        className={`${idx < dataRows.length - 1 ? 'border-b border-slate-300' : ''} align-top`}
                      >
                        <td className="px-3 py-2 font-bold text-[#374151] border-r border-slate-300">
                          {row.label}
                        </td>
                        <td
                          className={`px-3 py-2 whitespace-pre-wrap ${
                            row.highlightStatus
                              ? `font-extrabold ${
                                  statusAkhir === 'DISETUJUI'
                                    ? 'text-emerald-700'
                                    : statusAkhir === 'DITOLAK'
                                    ? 'text-red-700'
                                    : 'text-amber-700'
                                }`
                              : 'text-[#1F2937]'
                          }`}
                        >
                          : {row.value}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* III. Pernyataan Pemohon */}
              <div className="border border-slate-300 px-3.5 py-2.5 text-xs space-y-1">
                <p className="font-extrabold text-[#093275]">III. PERNYATAAN PEMOHON</p>
                <p className="text-[#1F2937] leading-relaxed">
                  {isIzin
                    ? 'Saya mengisi form izin ini dengan jujur dan bertanggungjawab.'
                    : 'Saya mengisi form cuti ini dengan jujur dan bertanggungjawab.'}
                </p>
              </div>

              {/* IV. Pengesahan */}
              <div className="space-y-2 pt-1">
                <p className="text-xs font-extrabold text-[#093275]">IV. PENGESAHAN</p>
                <div
                  className={`grid grid-cols-1 ${
                    isIzin ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
                  } gap-3`}
                >
                  {/* Kolom Pemohon */}
                  <div className="border border-slate-300 px-3 py-3 text-center flex flex-col justify-between min-h-[126px]">
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold text-[#374151]">Diajukan Oleh</p>
                      <span className="inline-block border border-emerald-600 text-emerald-700 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide">
                        DIAJUKAN
                      </span>
                      <p className="text-[11px] text-[#6B7280] font-mono-tabular">
                        {formatJakartaDateTimeDisplay(izin ? izin.createdAt : cuti!.createdAt)}
                      </p>
                    </div>
                    <div className="pt-3">
                      <p className="text-xs font-bold text-[#093275] underline decoration-[#093275] underline-offset-4">
                        {applicantName}
                      </p>
                      <p className="text-[11px] text-[#4B5563] mt-1 font-mono-tabular">
                        NIY : {applicantNiy}
                      </p>
                    </div>
                  </div>

                  {/* Kolom Kepala Unit (khusus Cuti) */}
                  {cuti && (
                    <div className="border border-slate-300 px-3 py-3 text-center flex flex-col justify-between min-h-[126px]">
                      <div className="space-y-2">
                        <p className="text-[11px] font-bold text-[#374151]">Disetujui Kepala Unit</p>
                        <span
                          className={`inline-block border px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide ${getFormalStampClass(
                            cuti.statusKepalaUnit
                          )}`}
                        >
                          {cuti.statusKepalaUnit}
                        </span>
                        <p className="text-[11px] text-[#6B7280] font-mono-tabular">
                          {formatJakartaDateTimeDisplay(cuti.kepalaUnitReviewedAt)}
                        </p>
                      </div>
                      <div className="pt-3">
                        <p className="text-xs font-bold text-[#093275] underline decoration-[#093275] underline-offset-4">
                          {kepalaUnitName}
                        </p>
                        <p className="text-[11px] text-[#4B5563] mt-1 font-mono-tabular">
                          NIY : {kepalaUnitNiy}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Kolom Admin / Kepegawaian */}
                  <div className="border border-slate-300 px-3 py-3 text-center flex flex-col justify-between min-h-[126px]">
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold text-[#374151]">
                        Disetujui Admin / Kepegawaian
                      </p>
                      <span
                        className={`inline-block border px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide ${getFormalStampClass(
                          izin ? izin.status : cuti!.statusAdmin
                        )}`}
                      >
                        {izin ? izin.status : cuti!.statusAdmin}
                      </span>
                      <p className="text-[11px] text-[#6B7280] font-mono-tabular">
                        {formatJakartaDateTimeDisplay(izin ? izin.reviewedAt : cuti!.adminReviewedAt)}
                      </p>
                    </div>
                    <div className="pt-3">
                      <p className="text-xs font-bold text-[#093275] underline decoration-[#093275] underline-offset-4">
                        {adminName}
                      </p>
                      <p className="text-[11px] text-[#4B5563] mt-1 font-mono-tabular">
                        NIY : {adminNiy}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="border-t border-slate-200 pt-2.5 text-center text-[10px] sm:text-[11px] text-[#6B7280]">
                Dokumen resmi kepegawaian {school.namaSekolah || 'APP PEGAWAI'} · Diverifikasi secara elektronik
              </div>
            </div>
          </div>
  );
};

export const SuratPerizinanModal: React.FC<SuratPerizinanModalProps> = ({
  target,
  school,
  directory,
  currentStaff,
  canDownload = true,
  onClose,
}) => {
  const [downloading, setDownloading] = useState(false);

  if (!target) return null;

  const {
    logoUrl,
    isIzin,
    izin,
    cuti,
    requestId,
    isPdfReady,
    applicantName,
  } = resolveSuratComputed(target, school, directory, currentStaff);

  const handleDownload = async () => {
    if (!canDownload || !isPdfReady) return;
    setDownloading(true);
    try {
      if (izin) {
        await downloadSuratIzinPdf(school.namaSekolah, izin, directory, currentStaff, {
          schoolLogoUrl: logoUrl || undefined,
        });
      } else if (cuti) {
        await downloadSuratCutiPdf(school.namaSekolah, cuti, directory, currentStaff, {
          schoolLogoUrl: logoUrl || undefined,
        });
      }
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* App-native Navy Gradient Modal Header */}
        <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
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
              <h3 className="font-bold text-sm sm:text-base leading-tight truncate">
                {isIzin ? 'Formulir Pengajuan Izin' : 'Formulir Pengajuan Cuti'}
              </h3>
              <p className="text-[11px] text-blue-100/90 truncate">
                {applicantName} · {requestId}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canDownload && isPdfReady && (
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownload()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#093275] hover:bg-blue-50 text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                {downloading ? 'Menyiapkan...' : isIzin ? 'Unduh PDF Izin' : 'Unduh PDF Cuti'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Formulir"
              className="p-1.5 rounded-lg text-white/90 hover:text-white hover:bg-white/15 transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Formal Paper Sheet */}
        <div className="p-3 sm:p-5 overflow-y-auto bg-slate-100/90">
          <SuratPerizinanSheet
            target={target}
            school={school}
            directory={directory}
            currentStaff={currentStaff}
          />

          {canDownload && !isPdfReady && (
            <p className="text-center text-[11px] text-[#6B7280] mt-3">
              Tombol unduh PDF akan tersedia setelah pengajuan disetujui lengkap.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
