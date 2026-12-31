import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Activity,
  ActivityAction,
  CutiRequest,
  IzinRequest,
  KontrolKerjaLog,
  KontrolKerjaTemplate,
  KpiRecord,
  PayrollRecord,
  PayrollSignature,
  RapotBundle,
  StaffDirectoryEntry,
  StaffProfile,
} from '../types/app';
import {
  compareKpiByNomor,
  formatKpiLabel,
  formatRibuan,
  formatRupiah,
  formatTanggalID,
  formatTanggalPanjangID,
  formatTanggalRentangHariID,
  formatTanggalRentangID,
  getDayShortLabelID,
  getJakartaDateParts,
  getPayrollCutoffPeriodLabel,
  NAMA_BULAN,
  parseLocationWithLink,
} from './utils';
import {
  formatColumnRuleSummary,
  formatTableCellSummary,
  getTemplateKpiIds,
  parseKontrolChecklistItem,
  parseKontrolTemplateChecklist,
  parseTableRowResponse,
} from './kontrolChecklist';
import { formatKontrolScheduleSummary } from './kontrolSchedule';

function addHeader(doc: jsPDF, schoolName: string, title: string, subtitle?: string) {
  doc.setFillColor(10, 58, 130);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(schoolName || 'APP PEGAWAI', 14, 10);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(title, 14, 17);
  if (subtitle) {
    doc.setFontSize(8.5);
    doc.text(subtitle, doc.internal.pageSize.getWidth() - 14, 17, { align: 'right' });
  }
  doc.setTextColor(31, 41, 55);
}

export function downloadRekapAbsensiPdf(params: {
  schoolName: string;
  bulan: number;
  tahun: number;
  dates: string[];
  rows: Array<{
    nama: string;
    jabatan: string;
    codes: string[];
    totalHadir: number;
  }>;
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const bulanNama = NAMA_BULAN[params.bulan - 1] || '';
  addHeader(
    doc,
    params.schoolName,
    `REKAP ABSENSI PEGAWAI — ${bulanNama.toUpperCase()} ${params.tahun}`,
    'Periode 26 s/d 25'
  );

  const dayHeaders = params.dates.map((d) => `${d.slice(8, 10)}\n${getDayShortLabelID(d)}`);
  const head = [['No', 'Nama Pegawai', ...dayHeaders, 'Total']];
  const body = params.rows.map((r, idx) => [
    String(idx + 1),
    r.nama,
    ...r.codes,
    String(r.totalHadir),
  ]);

  autoTable(doc, {
    startY: 28,
    head,
    body,
    styles: { fontSize: 5.2, cellPadding: 0.8, halign: 'center', valign: 'top' },
    columnStyles: {
      0: { cellWidth: 6 },
      1: { cellWidth: 34, halign: 'left', fontSize: 6.5 },
    },
    headStyles: { fillColor: [10, 58, 130], textColor: 255, fontSize: 5.4, valign: 'middle' },
    margin: { left: 6, right: 6 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 180;
  doc.setFontSize(8);
  doc.text('Keterangan: H = Tepat Waktu | T = Terlambat | HL = Masuk Hari Libur | I = Izin | C = Cuti | A = Alpa | - = Libur', 10, finalY + 7);
  doc.save(`Rekap_Absensi_${bulanNama}_${params.tahun}.pdf`);
}

export function downloadResumeAbsensiPdf(params: {
  schoolName: string;
  bulan: number;
  tahun: number;
  rows: Array<{
    nama: string;
    jabatan: string;
    totalHadir: number;
    tepatWaktu: number;
    terlambat: number;
    izin: number;
    cuti: number;
    alpa: number;
    hasCorrection: boolean;
  }>;
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const bulanNama = NAMA_BULAN[params.bulan - 1] || '';
  addHeader(
    doc,
    params.schoolName,
    `RESUME ABSENSI PEGAWAI — ${bulanNama.toUpperCase()} ${params.tahun}`,
    'Periode 26 s/d 25'
  );

  autoTable(doc, {
    startY: 30,
    head: [['No', 'Nama Pegawai', 'Jabatan', 'Hadir', 'TW', 'Terlambat', 'Izin', 'Cuti', 'Alpa', 'Koreksi']],
    body: params.rows.map((r, i) => [
      String(i + 1),
      r.nama,
      r.jabatan,
      String(r.totalHadir),
      String(r.tepatWaktu),
      String(r.terlambat),
      String(r.izin),
      String(r.cuti),
      String(r.alpa),
      r.hasCorrection ? 'Ya' : '-',
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [10, 58, 130], textColor: 255 },
  });

  doc.save(`Resume_Absensi_${bulanNama}_${params.tahun}.pdf`);
}

function formatJakartaDateTime(raw?: unknown): string {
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

function findDirectoryPerson(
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

async function createWatermarkedLogoDataUrl(
  asset: LoadedImageAsset,
  opacity = 0.085
): Promise<LoadedImageAsset | null> {
  if (typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const targetW = Math.min(720, Math.max(240, img.naturalWidth || img.width || 360));
      const aspect =
        (img.naturalWidth || img.width || 1) / Math.max(1, img.naturalHeight || img.height || 1);
      const targetH = Math.max(120, Math.round(targetW / aspect));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.globalAlpha = opacity;
      ctx.drawImage(img, 0, 0, targetW, targetH);
      resolve({
        dataUrl: canvas.toDataURL('image/png'),
        format: 'PNG',
        width: targetW,
        height: targetH,
      });
    };
    img.onerror = () => resolve(null);
    img.src = asset.dataUrl;
  });
}

function drawFormalSuratKopAndWatermark(
  doc: jsPDF,
  params: {
    schoolName: string;
    formTitle: string;
    requestId: string;
    statusLabel: string;
    logoData: LoadedImageAsset | null;
    watermarkData: LoadedImageAsset | null;
    marginX: number;
  }
): number {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const contentW = pageW - params.marginX * 2;

  // Background centered logo watermark (drawn first so transparent boxes/tables show it cleanly)
  if (params.watermarkData) {
    try {
      const wmSize = 104;
      drawFittedImage(
        doc,
        params.watermarkData,
        (pageW - wmSize) / 2,
        (pageH - wmSize) / 2 + 4,
        wmSize,
        wmSize
      );
    } catch {
      // skip invalid watermark image
    }
  }

  // Outer formal page frame
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.rect(params.marginX - 4, 10, contentW + 8, pageH - 20, 'S');

  // Kop Surat
  const topY = 15;
  if (params.logoData) {
    try {
      drawFittedImage(doc, params.logoData, params.marginX, topY, 17, 17);
    } catch {
      // skip invalid logo
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(9, 50, 117);
  doc.text((params.schoolName || 'LEMBAGA').toUpperCase(), pageW / 2, topY + 5.2, {
    align: 'center',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(17, 24, 39);
  doc.text(params.formTitle, pageW / 2, topY + 11.2, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(75, 85, 99);
  doc.text('Dokumen Resmi Kepegawaian · Sistem Informasi Pegawai', pageW / 2, topY + 16, {
    align: 'center',
  });

  // Formal double horizontal rule
  const ruleY = topY + 20.5;
  doc.setDrawColor(9, 50, 117);
  doc.setLineWidth(0.8);
  doc.line(params.marginX, ruleY, pageW - params.marginX, ruleY);
  doc.setLineWidth(0.25);
  doc.line(params.marginX, ruleY + 1.2, pageW - params.marginX, ruleY + 1.2);

  // Meta bar: ID Pengajuan & Status stamp
  const metaY = ruleY + 5.5;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.rect(params.marginX, metaY, contentW, 9.5, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(75, 85, 99);
  doc.text('ID Pengajuan :', params.marginX + 3, metaY + 6.1);
  doc.setFont('courier', 'bold');
  doc.setTextColor(17, 24, 39);
  doc.text(params.requestId, params.marginX + 30, metaY + 6.1);

  const badgeW = 30;
  const badgeX = pageW - params.marginX - badgeW - 2.5;
  const isApproved = params.statusLabel === 'DISETUJUI';
  const isRejected = params.statusLabel === 'DITOLAK';
  if (isApproved) {
    doc.setDrawColor(5, 150, 105);
    doc.setTextColor(4, 120, 87);
  } else if (isRejected) {
    doc.setDrawColor(220, 38, 38);
    doc.setTextColor(185, 28, 28);
  } else {
    doc.setDrawColor(217, 119, 6);
    doc.setTextColor(180, 83, 9);
  }
  doc.setLineWidth(0.45);
  doc.rect(badgeX, metaY + 1.8, badgeW, 5.9, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text(params.statusLabel, badgeX + badgeW / 2, metaY + 5.8, { align: 'center' });

  return metaY + 13.5;
}

function drawFormalPengesahanBox(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  roleLabel: string,
  statusWord: string,
  timestamp: string,
  personName: string,
  niy: string
) {
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.28);
  doc.rect(x, y, w, h, 'S');

  const cx = x + w / 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(55, 65, 81);
  doc.text(roleLabel, cx, y + 5.2, { align: 'center' });

  // Verification stamp
  const isRejected = statusWord === 'DITOLAK';
  const isPending = statusWord === 'MENUNGGU';
  if (isRejected) {
    doc.setDrawColor(220, 38, 38);
    doc.setTextColor(185, 28, 28);
  } else if (isPending) {
    doc.setDrawColor(217, 119, 6);
    doc.setTextColor(180, 83, 9);
  } else {
    doc.setDrawColor(5, 150, 105);
    doc.setTextColor(4, 120, 87);
  }
  const stampW = Math.min(w - 10, 30);
  doc.setLineWidth(0.35);
  doc.rect(cx - stampW / 2, y + 8, stampW, 5.5, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.text(statusWord, cx, y + 11.8, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(107, 114, 128);
  doc.text(timestamp || '-', cx, y + 17.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.3);
  doc.setTextColor(9, 50, 117);
  const safeName = personName || '-';
  doc.text(safeName, cx, y + h - 7.5, { align: 'center', maxWidth: w - 5 });
  const textW = Math.min(w - 8, Math.max(22, doc.getTextWidth(safeName)));
  doc.setDrawColor(9, 50, 117);
  doc.setLineWidth(0.28);
  doc.line(cx - textW / 2, y + h - 6.5, cx + textW / 2, y + h - 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(75, 85, 99);
  doc.text(`NIY : ${niy || '-'}`, cx, y + h - 2.6, { align: 'center' });
}

export interface SuratPdfOptions {
  schoolLogoUrl?: string;
}

export async function downloadSuratIzinPdf(
  schoolName: string,
  izin: IzinRequest,
  directory?: Array<StaffDirectoryEntry | StaffProfile>,
  currentStaff?: StaffProfile | StaffDirectoryEntry,
  options?: SuratPdfOptions
) {
  if (izin.status !== 'DISETUJUI') {
    throw new Error('PDF izin hanya dapat diunduh setelah disetujui administrator.');
  }
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentW = pageW - marginX * 2;

  const logoData = options?.schoolLogoUrl ? await fetchImageAsDataUrl(options.schoolLogoUrl) : null;
  const watermarkData = logoData ? await createWatermarkedLogoDataUrl(logoData, 0.085) : null;

  let y = drawFormalSuratKopAndWatermark(doc, {
    schoolName,
    formTitle: 'FORMULIR PENGAJUAN IZIN TIDAK MASUK',
    requestId: izin.id,
    statusLabel: izin.status,
    logoData,
    watermarkData,
    marginX,
  });

  const applicant =
    findDirectoryPerson(directory, { id: izin.staffId, usernameOrName: izin.nama }) ||
    (currentStaff && currentStaff.id === izin.staffId ? currentStaff : undefined);
  const pengganti = findDirectoryPerson(directory, { id: izin.penggantiId, usernameOrName: izin.penggantiNama });
  const adminPerson = findDirectoryPerson(directory, { usernameOrName: izin.reviewedBy });

  const applicantName = applicant?.namaLengkap || izin.nama;
  const applicantNiy = applicant?.niy || '-';
  const applicantJabatan = applicant?.jabatan || '-';
  const penggantiNiy = pengganti?.niy || '-';
  const adminName = adminPerson?.namaLengkap || izin.reviewedBy || 'Administrator';
  const adminNiy = adminPerson?.niy || '-';

  const sectionRows = new Set([0, 4]);
  const statusRowIndex = 11;
  const bodyRows: Array<Array<string | { content: string; colSpan: number }>> = [
    [{ content: 'I. DATA PEGAWAI', colSpan: 2 }],
    ['Nama Pegawai', `: ${applicantName}`],
    ['NIY', `: ${applicantNiy}`],
    ['Jabatan', `: ${applicantJabatan}`],
    [{ content: 'II. DATA IZIN', colSpan: 2 }],
    ['Jenis Izin', `: ${izin.jenisIzin}`],
    ['Tanggal Izin', `: ${formatTanggalID(izin.tanggal)}`],
    ['Keterangan / Alasan', `: ${izin.alasan || '-'}`],
    ['Pelimpahan Tugas', `: ${izin.penggantiNama || '-'}`],
    ['NIY Pengganti', `: ${penggantiNiy}`],
    ['Tugas Pelimpahan', `: ${izin.tugasDilimpahkan || '-'}`],
    ['Status', `: ${izin.status}`],
  ];
  if (izin.catatanAdmin) {
    bodyRows.push(['Catatan Admin', `: ${izin.catatanAdmin}`]);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    body: bodyRows,
    theme: 'grid',
    styles: {
      fontSize: 8.8,
      cellPadding: { top: 2.3, bottom: 2.3, left: 2.8, right: 2.8 },
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      textColor: [31, 41, 55],
      fillColor: false as unknown as [number, number, number],
    },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: 'bold', textColor: [55, 65, 81] },
    },
    didParseCell: (data) => {
      // Keep cell fills transparent so background logo watermark shows cleanly
      data.cell.styles.fillColor = false as unknown as [number, number, number];
      if (sectionRows.has(data.row.index)) {
        data.cell.styles.textColor = [9, 50, 117];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fontSize = 9;
      }
      if (data.row.index === statusRowIndex && data.column.index === 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor = [4, 120, 87];
      }
    },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 145) + 5;
  if (y > 230) {
    doc.addPage();
    y = 20;
  }

  // III. Pernyataan box (border only, transparent background)
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.rect(marginX, y, contentW, 16, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(9, 50, 117);
  doc.text('III. PERNYATAAN PEMOHON', marginX + 3, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text('Saya mengisi form izin ini dengan jujur dan bertanggungjawab.', marginX + 3, y + 11.4);

  // IV. Pengesahan
  y += 22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(9, 50, 117);
  doc.text('IV. PENGESAHAN', marginX, y);

  y += 3.5;
  const colGap = 6;
  const colW = (contentW - colGap) / 2;
  const boxH = 34;
  drawFormalPengesahanBox(
    doc,
    marginX,
    y,
    colW,
    boxH,
    'Diajukan Oleh',
    'DIAJUKAN',
    formatJakartaDateTime(izin.createdAt),
    applicantName,
    applicantNiy
  );
  drawFormalPengesahanBox(
    doc,
    marginX + colW + colGap,
    y,
    colW,
    boxH,
    'Disetujui Admin / Kepegawaian',
    izin.status,
    formatJakartaDateTime(izin.reviewedAt),
    adminName,
    adminNiy
  );

  // Footer
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(marginX, pageH - 18, pageW - marginX, pageH - 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(107, 114, 128);
  doc.text(
    `Dokumen resmi kepegawaian ${schoolName || 'APP PEGAWAI'} · Diverifikasi secara elektronik`,
    pageW / 2,
    pageH - 13.5,
    { align: 'center' }
  );

  doc.save(`Form_Izin_${applicantName.replace(/\s+/g, '_')}_${izin.tanggal}.pdf`);
}

export async function downloadSuratCutiPdf(
  schoolName: string,
  cuti: CutiRequest,
  directory?: Array<StaffDirectoryEntry | StaffProfile>,
  currentStaff?: StaffProfile | StaffDirectoryEntry,
  options?: SuratPdfOptions
) {
  if (cuti.statusAkhir !== 'DISETUJUI' || cuti.statusAdmin !== 'DISETUJUI' || cuti.statusKepalaUnit !== 'DISETUJUI') {
    throw new Error('PDF cuti hanya dapat diunduh setelah persetujuan Administrator dan Kepala Unit lengkap.');
  }
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentW = pageW - marginX * 2;

  const logoData = options?.schoolLogoUrl ? await fetchImageAsDataUrl(options.schoolLogoUrl) : null;
  const watermarkData = logoData ? await createWatermarkedLogoDataUrl(logoData, 0.085) : null;

  let y = drawFormalSuratKopAndWatermark(doc, {
    schoolName,
    formTitle: 'FORMULIR PENGAJUAN CUTI PEGAWAI',
    requestId: cuti.id,
    statusLabel: cuti.statusAkhir,
    logoData,
    watermarkData,
    marginX,
  });

  const applicant =
    findDirectoryPerson(directory, { id: cuti.staffId, usernameOrName: cuti.nama }) ||
    (currentStaff && currentStaff.id === cuti.staffId ? currentStaff : undefined);
  const pengganti = findDirectoryPerson(directory, { id: cuti.penggantiId, usernameOrName: cuti.penggantiNama });
  const adminPerson = findDirectoryPerson(directory, { usernameOrName: cuti.adminReviewedBy });
  const kepalaUnitPerson = findDirectoryPerson(directory, {
    id: cuti.kepalaUnitId,
    usernameOrName: cuti.kepalaUnitReviewedBy || cuti.kepalaUnitNama,
  });

  const applicantName = applicant?.namaLengkap || cuti.nama;
  const applicantNiy = applicant?.niy || '-';
  const applicantJabatan = applicant?.jabatan || '-';
  const penggantiNiy = cuti.penggantiNiy || pengganti?.niy || '-';
  const adminName = adminPerson?.namaLengkap || cuti.adminReviewedBy || 'Administrator';
  const adminNiy = adminPerson?.niy || '-';
  const kepalaUnitName = kepalaUnitPerson?.namaLengkap || cuti.kepalaUnitNama || cuti.kepalaUnitReviewedBy || '-';
  const kepalaUnitNiy = kepalaUnitPerson?.niy || '-';

  const sectionRows = new Set([0, 4]);
  const statusRowIndex = 13;
  const bodyRows: Array<Array<string | { content: string; colSpan: number }>> = [
    [{ content: 'I. DATA PEGAWAI', colSpan: 2 }],
    ['Nama Pegawai', `: ${applicantName}`],
    ['NIY', `: ${applicantNiy}`],
    ['Jabatan', `: ${applicantJabatan}`],
    [{ content: 'II. DATA CUTI', colSpan: 2 }],
    ['Jenis Cuti', `: ${cuti.jenisCuti}`],
    ['Tanggal Mulai Cuti', `: ${formatTanggalID(cuti.tanggalMulai)}`],
    ['Tanggal Berakhir Cuti', `: ${formatTanggalID(cuti.tanggalBerakhir)}`],
    ['Lama Cuti', `: ${cuti.jumlahHari} hari`],
    ['Keterangan / Alasan', `: ${cuti.alasan || '-'}`],
    ['Pelimpahan Tugas', `: ${cuti.penggantiNama || '-'}`],
    ['NIY Pengganti', `: ${penggantiNiy}`],
    ['Tugas Pelimpahan', `: ${cuti.tugasDilimpahkan || '-'}`],
    ['Status', `: ${cuti.statusAkhir}`],
  ];
  if (cuti.catatanKepalaUnit) {
    bodyRows.push(['Catatan Kepala Unit', `: ${cuti.catatanKepalaUnit}`]);
  }
  if (cuti.catatanAdmin) {
    bodyRows.push(['Catatan Admin', `: ${cuti.catatanAdmin}`]);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    body: bodyRows,
    theme: 'grid',
    styles: {
      fontSize: 8.8,
      cellPadding: { top: 2.2, bottom: 2.2, left: 2.8, right: 2.8 },
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      textColor: [31, 41, 55],
      fillColor: false as unknown as [number, number, number],
    },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: 'bold', textColor: [55, 65, 81] },
    },
    didParseCell: (data) => {
      data.cell.styles.fillColor = false as unknown as [number, number, number];
      if (sectionRows.has(data.row.index)) {
        data.cell.styles.textColor = [9, 50, 117];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fontSize = 9;
      }
      if (data.row.index === statusRowIndex && data.column.index === 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor = [4, 120, 87];
      }
    },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 160) + 5;
  if (y > 230) {
    doc.addPage();
    y = 20;
  }

  // III. Pernyataan box
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.rect(marginX, y, contentW, 16, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(9, 50, 117);
  doc.text('III. PERNYATAAN PEMOHON', marginX + 3, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text('Saya mengisi form cuti ini dengan jujur dan bertanggungjawab.', marginX + 3, y + 11.4);

  // IV. Pengesahan (3 columns)
  y += 22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(9, 50, 117);
  doc.text('IV. PENGESAHAN', marginX, y);

  y += 3.5;
  const colGap = 4;
  const colW = (contentW - colGap * 2) / 3;
  const boxH = 34;
  drawFormalPengesahanBox(
    doc,
    marginX,
    y,
    colW,
    boxH,
    'Diajukan Oleh',
    'DIAJUKAN',
    formatJakartaDateTime(cuti.createdAt),
    applicantName,
    applicantNiy
  );
  drawFormalPengesahanBox(
    doc,
    marginX + colW + colGap,
    y,
    colW,
    boxH,
    'Disetujui Kepala Unit',
    cuti.statusKepalaUnit,
    formatJakartaDateTime(cuti.kepalaUnitReviewedAt),
    kepalaUnitName,
    kepalaUnitNiy
  );
  drawFormalPengesahanBox(
    doc,
    marginX + (colW + colGap) * 2,
    y,
    colW,
    boxH,
    'Disetujui Admin / Kepegawaian',
    cuti.statusAdmin,
    formatJakartaDateTime(cuti.adminReviewedAt),
    adminName,
    adminNiy
  );

  // Footer
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(marginX, pageH - 18, pageW - marginX, pageH - 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(107, 114, 128);
  doc.text(
    `Dokumen resmi kepegawaian ${schoolName || 'APP PEGAWAI'} · Diverifikasi secara elektronik`,
    pageW / 2,
    pageH - 13.5,
    { align: 'center' }
  );

  doc.save(`Form_Cuti_${applicantName.replace(/\s+/g, '_')}_${cuti.tanggalMulai}.pdf`);
}

export interface PayrollPdfOptions {
  schoolLogoUrl?: string;
}

async function addPayrollHeaderWithLogo(
  doc: jsPDF,
  schoolName: string,
  title: string,
  totalEmployees: number,
  totalMukafaah: number,
  options?: PayrollPdfOptions
) {
  const pageW = doc.internal.pageSize.getWidth();
  const headerH = 28;
  doc.setFillColor(10, 58, 130);
  doc.rect(0, 0, pageW, headerH, 'F');

  let logoData: LoadedImageAsset | null = null;
  if (options?.schoolLogoUrl) {
    logoData = await fetchImageAsDataUrl(options.schoolLogoUrl);
  }
  if (!logoData) {
    logoData = await fetchImageAsDataUrl('/pwa-192x192.png');
  }

  let textX = 12;
  if (logoData) {
    try {
      const boxX = 10;
      const boxY = 4.5;
      const boxSize = 19;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(boxX, boxY, boxSize, boxSize, 2.5, 2.5, 'F');
      const pad = 1.6;
      const maxW = boxSize - pad * 2;
      const maxH = boxSize - pad * 2;
      const ratio = logoData.width > 0 && logoData.height > 0 ? logoData.width / logoData.height : 1;
      let drawW = maxW;
      let drawH = maxW / ratio;
      if (drawH > maxH) {
        drawH = maxH;
        drawW = maxH * ratio;
      }
      const imgX = boxX + (boxSize - drawW) / 2;
      const imgY = boxY + (boxSize - drawH) / 2;
      doc.addImage(logoData.dataUrl, logoData.format, imgX, imgY, drawW, drawH);
      textX = boxX + boxSize + 5;
    } catch {
      textX = 12;
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13.5);
  doc.setFont('helvetica', 'bold');
  doc.text(schoolName || 'PegawaiMAN', textX, 11);

  doc.setFontSize(9.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(219, 234, 254);
  doc.text(title, textX, 17.5);

  doc.setFontSize(8);
  doc.setTextColor(191, 219, 254);
  doc.text(`Total ${totalEmployees} Pegawai`, textX, 22.8);

  // Right-aligned Total Mukafaah summary box inside header
  const boxW = 66;
  const boxH = 17.5;
  const sumX = pageW - 10 - boxW;
  const sumY = 5.25;
  doc.setFillColor(16, 75, 160);
  doc.setDrawColor(96, 165, 250);
  doc.setLineWidth(0.3);
  doc.roundedRect(sumX, sumY, boxW, boxH, 2.2, 2.2, 'FD');

  doc.setTextColor(191, 219, 254);
  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'bold');
  doc.text('TOTAL MUKAFAAH', pageW - 14, sumY + 5.6, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12.2);
  doc.setFont('helvetica', 'bold');
  doc.text(formatRupiah(totalMukafaah), pageW - 14, sumY + 12.4, { align: 'right' });

  doc.setTextColor(31, 41, 55);
}

export async function downloadPayrollRecapPdf(
  schoolName: string,
  bulan: number,
  tahun: number,
  rows: PayrollRecord[],
  options?: PayrollPdfOptions
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const bulanNama = NAMA_BULAN[bulan - 1] || '';
  const totalMukafaah = rows.reduce((sum, r) => sum + (Number(r.totalMukafaah) || 0), 0);

  await addPayrollHeaderWithLogo(
    doc,
    schoolName,
    `LAPORAN PENGGAJIAN — ${bulanNama.toUpperCase()} ${tahun}`,
    rows.length,
    totalMukafaah,
    options
  );

  autoTable(doc, {
    startY: 34,
    head: [[
      'No', 'Nama', 'Pendidikan', 'Jabatan', 'H', 'TW', 'Gaji Pokok',
      'T. Hadir', 'T. Pend', 'T. Jabatan', 'Freelance',
      'Kasbon', 'Lembur', 'Non Tunai', 'Total Mukafaah', 'Status'
    ]],
    body: rows.map((r, i) => [
      String(i + 1),
      r.nama,
      r.pendidikan || '-',
      r.jabatan || '-',
      String(r.jumlahHadir ?? 0),
      String(r.jumlahTepatWaktu ?? 0),
      formatRupiah(r.gajiPokok),
      formatRupiah(r.tunjanganKehadiran),
      formatRupiah(r.tunjanganPendidikan),
      formatRupiah(r.tunjanganJabatan),
      formatRupiah(r.pengajarFreelance),
      formatRupiah(r.kasbon),
      formatRupiah(r.lembur),
      formatRupiah(r.fasilitasNonTunai),
      formatRupiah(r.totalMukafaah),
      r.statusPayroll,
    ]),
    styles: { fontSize: 6.8, cellPadding: 1.4 },
    headStyles: { fillColor: [10, 58, 130], textColor: 255 },
    margin: { left: 8, right: 8 },
  });

  doc.save(`Laporan_Penggajian_${bulanNama}_${tahun}.pdf`);
}

export async function downloadPayrollPembayaranPdf(
  schoolName: string,
  bulan: number,
  tahun: number,
  rows: PayrollRecord[],
  options?: PayrollPdfOptions
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const bulanNama = NAMA_BULAN[bulan - 1] || '';
  const totalMukafaah = rows.reduce((sum, r) => sum + (Number(r.totalMukafaah) || 0), 0);

  await addPayrollHeaderWithLogo(
    doc,
    schoolName,
    `DAFTAR PEMBAYARAN MUKAFAAH — ${bulanNama.toUpperCase()} ${tahun}`,
    rows.length,
    totalMukafaah,
    options
  );

  autoTable(doc, {
    startY: 34,
    head: [['Periode', 'Nama', 'Email', 'Total gaji', 'Rekening']],
    body: rows.map((r) => {
      const periodeStr = r.periodeLabel.toLowerCase().startsWith('mukafaah')
        ? r.periodeLabel
        : `Mukafaah ${r.periodeLabel}`;
      const rekeningStr = `${r.namaBank || ''} ${r.noRekening || ''}`.trim() || '-';
      return [
        periodeStr,
        r.nama,
        r.email || '-',
        formatRupiah(r.totalMukafaah),
        rekeningStr,
      ];
    }),
    styles: { fontSize: 8.5, cellPadding: 2 },
    headStyles: { fillColor: [10, 58, 130], textColor: 255 },
    columnStyles: {
      3: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: 10, right: 10 },
  });

  doc.save(`Pembayaran_Mukafaah_${bulanNama}_${tahun}.pdf`);
}

export interface SlipGajiPdfOptions {
  schoolLogoUrl?: string;
  employeeEmail?: string;
  employeePendidikan?: string;
}

interface LoadedImageAsset {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  width: number;
  height: number;
}

function measureImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || img.width || 0, height: img.naturalHeight || img.height || 0 });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = dataUrl;
  });
}

async function fetchImageAsDataUrl(url: string): Promise<LoadedImageAsset | null> {
  if (!url) return null;
  if (url.startsWith('data:image/')) {
    const format = url.startsWith('data:image/jpeg') || url.startsWith('data:image/jpg') ? 'JPEG' : 'PNG';
    const dims = await measureImageDimensions(url);
    return { dataUrl: url, format, width: dims.width, height: dims.height };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal, credentials: 'same-origin' });
    clearTimeout(timer);
    if (!res.ok) return null;
    const blob = await res.blob();
    const mime = blob.type.toLowerCase();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('read error'));
      reader.readAsDataURL(blob);
    });
    if (!dataUrl.startsWith('data:image/')) return null;
    if (mime.includes('webp')) {
      // Convert WebP to PNG via offscreen canvas so jsPDF supports it cleanly
      const converted = await new Promise<LoadedImageAsset | null>((resolve) => {
        const img = new Image();
        img.onload = () => {
          const w = img.naturalWidth || img.width || 120;
          const h = img.naturalHeight || img.height || 120;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0);
          resolve({ dataUrl: canvas.toDataURL('image/png'), format: 'PNG', width: w, height: h });
        };
        img.onerror = () => resolve(null);
        img.src = dataUrl;
      });
      return converted;
    }
    const format = mime.includes('jpeg') || mime.includes('jpg') ? 'JPEG' : 'PNG';
    const dims = await measureImageDimensions(dataUrl);
    return { dataUrl, format, width: dims.width, height: dims.height };
  } catch {
    return null;
  }
}

function drawFittedImage(
  doc: jsPDF,
  asset: LoadedImageAsset,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
) {
  const ratio =
    asset.width > 0 && asset.height > 0 ? asset.width / asset.height : boxW / Math.max(1, boxH);
  let drawW = boxW;
  let drawH = drawW / ratio;
  if (drawH > boxH) {
    drawH = boxH;
    drawW = drawH * ratio;
  }
  const drawX = boxX + (boxW - drawW) / 2;
  const drawY = boxY + (boxH - drawH) / 2;
  doc.addImage(asset.dataUrl, asset.format, drawX, drawY, drawW, drawH);
}

export async function downloadSlipGajiPdf(
  _schoolName: string,
  payroll: PayrollRecord,
  signature?: PayrollSignature | null,
  options?: SlipGajiPdfOptions
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const fmtCurrencyOrDash = (v?: number, isDeduction?: boolean) => {
    const num = Number(v) || 0;
    if (num <= 0) return '-';
    return `${isDeduction ? '-' : ''}Rp ${formatRibuan(num)}`;
  };

  const logoData = options?.schoolLogoUrl ? await fetchImageAsDataUrl(options.schoolLogoUrl) : null;

  // Kop: Logo left + Centered SLIP GAJI / Bulan ...
  if (logoData) {
    try {
      doc.addImage(logoData.dataUrl, logoData.format, marginX, 12, 20, 16);
    } catch {
      // skip invalid image
    }
  }

  const cutoffLabel = getPayrollCutoffPeriodLabel(payroll.bulan, payroll.tahun, payroll.periodeLabel);

  doc.setTextColor(9, 50, 117);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('SLIP GAJI', pageW / 2, 18.5, { align: 'center' });

  doc.setTextColor(75, 85, 99);
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(11);
  doc.text(`Bulan ${payroll.periodeLabel}`, pageW / 2, 24.5, { align: 'center' });

  if (cutoffLabel) {
    doc.setTextColor(107, 114, 128);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(cutoffLabel, pageW / 2, 29.2, { align: 'center' });
  }

  const headerLineY = cutoffLabel ? 33 : 30;
  doc.setDrawColor(219, 234, 254);
  doc.setLineWidth(0.6);
  doc.line(marginX, headerLineY, pageW - marginX, headerLineY);

  // Box 1: Identitas & Kehadiran
  let y = headerLineY + 4;
  const box1H = 33;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, y, contentW, box1H, 2.5, 2.5, 'FD');

  const resolvedPendidikan = payroll.pendidikan || options?.employeePendidikan || '-';
  const resolvedJabatan = payroll.jabatan || '-';
  const idRows: [string, string][] = [
    ['Nama', payroll.nama],
    ['Pendidikan', resolvedPendidikan],
    ['Jabatan', resolvedJabatan],
    ['Hadir Kerja', `${payroll.jumlahHadir ?? 0} Hari`],
    ['Tepat Waktu', `${payroll.jumlahTepatWaktu ?? 0} Hari`],
  ];
  let iy = y + 6.5;
  for (const [lbl, val] of idRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(107, 114, 128);
    doc.text(lbl, marginX + 4, iy);
    doc.text(':', marginX + 34, iy);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(31, 41, 55);
    doc.text(val, marginX + 38, iy);
    iy += 5.7;
  }

  // Box 2: Rincian Gaji, Tunjangan, Lain-lain
  y += box1H + 4;
  const box2H = 88;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, contentW, box2H, 2.5, 2.5, 'FD');

  // Gaji Pokok top strip
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginX, y, contentW, 10, 2.5, 2.5, 'F');
  doc.line(marginX, y + 10, marginX + contentW, y + 10);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(31, 41, 55);
  doc.text('Gaji Pokok', marginX + 4, y + 6.5);

  doc.setFontSize(11);
  doc.setTextColor(9, 50, 117);
  doc.text(fmtCurrencyOrDash(payroll.gajiPokok), pageW - marginX - 4, y + 6.5, { align: 'right' });

  const drawSectionBar = (barY: number, title: string) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(marginX + 0.2, barY, contentW - 0.4, 7, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, barY, marginX + contentW, barY);
    doc.line(marginX, barY + 7, marginX + contentW, barY + 7);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(9, 50, 117);
    doc.text(title.toUpperCase(), marginX + 4, barY + 4.8);
  };

  const drawCleanRow = (
    rowY: number,
    label: string,
    amount: number,
    opts?: { formula?: string; isDeduction?: boolean; divider?: boolean }
  ) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(55, 65, 81);
    doc.text(label, marginX + 4, rowY);

    if (opts?.formula) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(107, 114, 128);
      doc.text(opts.formula, marginX + 58, rowY);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    if (amount > 0) {
      if (opts?.isDeduction) {
        doc.setTextColor(220, 38, 38);
      } else {
        doc.setTextColor(31, 41, 55);
      }
    } else {
      doc.setTextColor(148, 163, 184);
    }
    doc.text(fmtCurrencyOrDash(amount, opts?.isDeduction), pageW - marginX - 4, rowY, { align: 'right' });

    if (opts?.divider) {
      doc.setDrawColor(241, 245, 249);
      doc.line(marginX + 4, rowY + 2.5, pageW - marginX - 4, rowY + 2.5);
    }
  };

  // Section: Tunjangan
  let ry = y + 10;
  drawSectionBar(ry, 'Tunjangan');
  ry += 12.5;
  drawCleanRow(ry, 'Kehadiran', payroll.tunjanganKehadiran, {
    formula:
      payroll.tarifKehadiran > 0
        ? `Rp ${formatRibuan(payroll.tarifKehadiran)} x ${payroll.jumlahTepatWaktu ?? 0} hari`
        : undefined,
    divider: true,
  });
  ry += 7.5;
  drawCleanRow(ry, 'Pendidikan', payroll.tunjanganPendidikan, {
    formula: resolvedPendidikan !== '-' ? resolvedPendidikan.slice(0, 42) : undefined,
    divider: true,
  });
  ry += 7.5;
  drawCleanRow(ry, 'Jabatan', payroll.tunjanganJabatan, {
    formula: resolvedJabatan !== '-' ? resolvedJabatan.slice(0, 42) : undefined,
  });

  // Section: Lain - lain
  ry += 4;
  drawSectionBar(ry, 'Lain - lain');
  ry += 12.5;
  drawCleanRow(ry, 'Pengajar Freelance', payroll.pengajarFreelance, {
    formula:
      payroll.tarifFreelance > 0 || payroll.jumlahFreelance > 0
        ? `Rp ${formatRibuan(payroll.tarifFreelance)} x ${payroll.jumlahFreelance || 0}`
        : undefined,
    divider: true,
  });
  ry += 7.5;
  drawCleanRow(ry, 'Kasbon', payroll.kasbon, { isDeduction: true, divider: true });
  ry += 7.5;
  drawCleanRow(ry, 'Fasilitas (Non Tunai)', payroll.fasilitasNonTunai, { divider: true });
  ry += 7.5;
  drawCleanRow(ry, 'Lembur', payroll.lembur, {
    formula:
      payroll.tarifLembur > 0 || payroll.jumlahLembur > 0
        ? `Rp ${formatRibuan(payroll.tarifLembur)} x ${payroll.jumlahLembur || 0}`
        : undefined,
  });

  // Box 3: Total
  y += box2H + 4;
  const box3H = 14;
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(191, 219, 254);
  doc.roundedRect(marginX, y, contentW, box3H, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(9, 50, 117);
  doc.text('Total', marginX + 4, y + 8.5);

  const totalBoxW = 74;
  const totalBoxX = pageW - marginX - totalBoxW - 3;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(147, 197, 253);
  doc.roundedRect(totalBoxX, y + 2.2, totalBoxW, 9.6, 1.8, 1.8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(9, 50, 117);
  doc.text('Rp', totalBoxX + 4, y + 8.6);
  doc.text(formatRibuan(payroll.totalMukafaah), totalBoxX + totalBoxW - 3.5, y + 8.6, { align: 'right' });

  // Optional employee signature on left
  let footerLineY = y + box3H + 8;
  const sigSource = signature?.signatureDataUrl || signature?.signatureStoragePath || '';
  if (sigSource) {
    const loadedSig = await fetchImageAsDataUrl(sigSource);
    const sigY = y + box3H + 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(107, 114, 128);
    doc.text('Tanda Tangan Penerima', marginX, sigY);
    if (loadedSig) {
      try {
        drawFittedImage(doc, loadedSig, marginX, sigY + 2, 42, 16);
      } catch {
        // ignore invalid image
      }
    }
    doc.setFontSize(7.5);
    doc.text(`${payroll.nama} · ${signature?.signedAt || payroll.signedAt || ''}`, marginX, sigY + 21);
    footerLineY = sigY + 26;
  }

  // Footer
  const resolvedRekening = payroll.namaBank
    ? `${payroll.namaBank} ${payroll.noRekening || ''}`.trim()
    : payroll.noRekening || '-';
  const resolvedEmail = payroll.email || options?.employeeEmail || '-';
  doc.setDrawColor(226, 232, 240);
  doc.line(marginX, footerLineY, pageW - marginX, footerLineY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(107, 114, 128);
  doc.text(
    `Periode kerja: ${payroll.periodeLabel}  ·  Rekening: ${resolvedRekening}  ·  Email: ${resolvedEmail}`,
    pageW / 2,
    footerLineY + 5,
    { align: 'center' }
  );

  doc.save(`Slip_Gaji_${payroll.nama.replace(/\s+/g, '_')}_${payroll.periodeLabel.replace(/\s+/g, '_')}.pdf`);
}

export async function downloadTtdGajiRecapPdf(
  schoolName: string,
  periodTitle: string,
  rows: Array<{ payroll: PayrollRecord; signature?: PayrollSignature }>
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  addHeader(doc, schoolName, `REKAP TANDA TANGAN GAJI — ${periodTitle.toUpperCase()}`, `${rows.length} Pegawai`);

  const resolvedSigs = await Promise.all(
    rows.map(async (r) => {
      if (!r.payroll.isSigned) return null;
      const rawUrl = r.signature?.signatureDataUrl || r.signature?.signatureStoragePath || '';
      if (!rawUrl) return null;
      return fetchImageAsDataUrl(rawUrl);
    })
  );

  autoTable(doc, {
    startY: 30,
    head: [['No', 'Nama Pegawai', 'Periode', 'Total Mukafaah', 'Status TTD', 'Tanda Tangan', 'Tgl & Waktu TTD']],
    body: rows.map((r, i) => [
      String(i + 1),
      r.payroll.nama,
      r.payroll.periodeLabel,
      formatRupiah(r.payroll.totalMukafaah),
      r.payroll.isSigned ? 'Sudah TTD' : 'Belum TTD',
      resolvedSigs[i] ? '' : '-',
      r.signature?.signedAt || r.payroll.signedAt || '-',
    ]),
    styles: { fontSize: 8 },
    bodyStyles: { minCellHeight: 14, valign: 'middle' },
    columnStyles: {
      0: { cellWidth: 9 },
      3: { halign: 'right' },
      5: { cellWidth: 32, halign: 'center' },
    },
    headStyles: { fillColor: [10, 58, 130], textColor: 255 },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 5) {
        const sig = resolvedSigs[data.row.index];
        if (sig) {
          try {
            const pad = 1.5;
            const maxW = Math.max(4, data.cell.width - pad * 2);
            const maxH = Math.max(4, data.cell.height - pad * 2);
            const imgW = Math.min(maxW, 26);
            const imgH = Math.min(maxH, 11);
            const x = data.cell.x + (data.cell.width - imgW) / 2;
            const y = data.cell.y + (data.cell.height - imgH) / 2;
            doc.addImage(sig.dataUrl, sig.format, x, y, imgW, imgH);
          } catch {
            // ignore invalid signature image
          }
        }
      }
    },
  });

  const safeSlug = periodTitle.replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`Rekap_TTD_Gaji_${safeSlug}.pdf`);
}

export async function downloadActivityReportPdf(
  schoolName: string,
  activity: Activity,
  targetStaff: StaffProfile[],
  actions: ActivityAction[]
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentW = pageW - marginX * 2; // 182mm
  const now = getJakartaDateParts();

  // Map actions by staffId & staffUid
  const actionByStaffId = new Map<string, ActivityAction>();
  for (const act of actions) {
    if (act.staffId) actionByStaffId.set(act.staffId, act);
    if (act.staffUid) actionByStaffId.set(act.staffUid, act);
  }
  const getStaffAction = (s: StaffProfile) =>
    actionByStaffId.get(s.id) || (s.uid ? actionByStaffId.get(s.uid) : undefined);

  // Load activity photo + participant signatures concurrently
  const [activityPhoto, resolvedSigs] = await Promise.all([
    activity.fotoUrl ? fetchImageAsDataUrl(activity.fotoUrl) : Promise.resolve(null),
    Promise.all(
      targetStaff.map(async (s) => {
        const act = getStaffAction(s);
        if (act?.tipeAksi !== 'TTD') return null;
        const rawUrl = act.signatureDataUrl || act.signatureStoragePath || '';
        if (!rawUrl) return null;
        return fetchImageAsDataUrl(rawUrl);
      })
    ),
  ]);

  // Top Header Banner
  doc.setFillColor(9, 50, 117);
  doc.rect(0, 0, pageW, 25, 'F');
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 25, pageW, 1.4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text((schoolName || 'APP PEGAWAI').toUpperCase(), marginX, 10.5);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text('LAPORAN PELAKSANAAN & DAFTAR HADIR KEGIATAN', marginX, 17.8);

  doc.setFontSize(8);
  doc.setTextColor(219, 234, 254);
  doc.text(`TA ${activity.tahunAjaran}`, pageW - marginX, 10.5, { align: 'right' });
  doc.text(`Dicetak: ${formatTanggalID(now.isoDate)} ${now.hhmm} WIB`, pageW - marginX, 17.8, {
    align: 'right',
  });

  // Hero Card: Foto Kegiatan + Info Lengkap
  let y = 31;
  const parsedLoc = parseLocationWithLink(activity.lokasi, activity.lokasiUrl);
  const dateRangeText = formatTanggalRentangHariID(activity.tanggal, activity.tanggalSelesai);
  const timeText = `${activity.jamMulai} – ${activity.jamSelesai} WIB`;
  const locText =
    parsedLoc.label && parsedLoc.label !== parsedLoc.url
      ? parsedLoc.label
      : parsedLoc.url || '-';
  const targetGroupLabel =
    activity.targetJenisPegawai && activity.targetJenisPegawai.length > 0
      ? activity.targetJenisPegawai.join(', ')
      : `${targetStaff.length} Pegawai Terpilih`;

  const hasPhoto = Boolean(activityPhoto);
  const photoBoxW = 48;
  const photoBoxH = 36;
  const innerPad = 4;
  const textColX = hasPhoto ? marginX + innerPad + photoBoxW + 5 : marginX + innerPad;
  const textColW = hasPhoto ? contentW - innerPad * 2 - photoBoxW - 5 : contentW - innerPad * 2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  const titleLines = doc.splitTextToSize(activity.namaKegiatan, textColW) as string[];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const labelOffset = 22;
  const valueMaxW = Math.max(40, textColW - labelOffset);
  const dateLines = doc.splitTextToSize(dateRangeText, valueMaxW) as string[];
  const locLines = doc.splitTextToSize(locText, valueMaxW) as string[];
  const targetLines = doc.splitTextToSize(targetGroupLabel, valueMaxW) as string[];
  const hasSeparateLocUrl = Boolean(parsedLoc.url && parsedLoc.url !== locText);
  const urlLines = hasSeparateLocUrl ? (doc.splitTextToSize(parsedLoc.url, valueMaxW) as string[]) : [];

  const lineStep = 4.3;
  const infoHeight =
    titleLines.length * 5.2 +
    3.5 +
    dateLines.length * lineStep +
    lineStep + // Waktu
    locLines.length * lineStep +
    (urlLines.length > 0 ? urlLines.length * 3.8 : 0) +
    targetLines.length * lineStep +
    2;

  const cardH = Math.max(hasPhoto ? photoBoxH + innerPad * 2 : 34, infoHeight + innerPad * 2);

  // Draw Hero Card Background
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, y, contentW, cardH, 2.5, 2.5, 'FD');

  // Left Accent Strip inside Hero Card
  doc.setFillColor(9, 50, 117);
  doc.roundedRect(marginX, y, 2, cardH, 1, 1, 'F');

  if (hasPhoto && activityPhoto) {
    const pX = marginX + innerPad + 1;
    const pY = y + (cardH - photoBoxH) / 2;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(pX, pY, photoBoxW, photoBoxH, 2, 2, 'FD');
    try {
      drawFittedImage(doc, activityPhoto, pX + 1, pY + 1, photoBoxW - 2, photoBoxH - 2);
    } catch {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text('Foto Kegiatan', pX + photoBoxW / 2, pY + photoBoxH / 2, { align: 'center' });
    }
  }

  let ty = y + innerPad + 4.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(9, 50, 117);
  doc.text(titleLines, textColX, ty);
  ty += titleLines.length * 5.2 + 2.2;

  // Divider below title
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(textColX, ty - 1.5, marginX + contentW - innerPad, ty - 1.5);
  ty += 2.5;

  const drawMetaRow = (lbl: string, lines: string[], isLink?: boolean) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(75, 85, 99);
    doc.text(lbl, textColX, ty);
    doc.text(':', textColX + labelOffset - 3, ty);

    doc.setFont('helvetica', isLink ? 'normal' : 'bold');
    if (isLink) {
      doc.setTextColor(29, 78, 216);
    } else {
      doc.setTextColor(31, 41, 55);
    }
    if (isLink && parsedLoc.url && lines.length === 1) {
      doc.textWithLink(lines[0], textColX + labelOffset, ty, { url: parsedLoc.url });
    } else {
      doc.text(lines, textColX + labelOffset, ty);
    }
    ty += lines.length * lineStep;
  };

  drawMetaRow('Tanggal', dateLines);
  drawMetaRow('Waktu', [timeText]);
  drawMetaRow('Lokasi', locLines, !hasSeparateLocUrl && Boolean(parsedLoc.url));
  if (urlLines.length > 0 && parsedLoc.url) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(29, 78, 216);
    if (urlLines.length === 1) {
      doc.textWithLink(urlLines[0], textColX + labelOffset, ty - 0.5, { url: parsedLoc.url });
    } else {
      doc.text(urlLines, textColX + labelOffset, ty - 0.5);
    }
    ty += urlLines.length * 3.8;
  }
  drawMetaRow('Sasaran', targetLines);

  // Statistics Summary Row (4 KPI tiles)
  y += cardH + 4.5;
  const totalPeserta = targetStaff.length;
  let ttdCount = 0;
  let izinCount = 0;
  for (const s of targetStaff) {
    const act = getStaffAction(s);
    if (act?.tipeAksi === 'TTD') ttdCount++;
    else if (act?.tipeAksi === 'IZIN') izinCount++;
  }
  const belumCount = Math.max(0, totalPeserta - ttdCount - izinCount);
  const ttdPct = totalPeserta > 0 ? Math.round((ttdCount / totalPeserta) * 100) : 0;

  const statGap = 3;
  const statW = (contentW - statGap * 3) / 4;
  const statH = 15;
  const stats = [
    {
      label: 'TOTAL PESERTA',
      value: `${totalPeserta} Org`,
      bg: [248, 250, 252] as [number, number, number],
      border: [203, 213, 225] as [number, number, number],
      text: [31, 41, 55] as [number, number, number],
    },
    {
      label: 'SUDAH TTD',
      value: `${ttdCount} (${ttdPct}%)`,
      bg: [236, 253, 245] as [number, number, number],
      border: [167, 243, 208] as [number, number, number],
      text: [4, 120, 87] as [number, number, number],
    },
    {
      label: 'IZIN',
      value: `${izinCount} Org`,
      bg: [239, 246, 255] as [number, number, number],
      border: [191, 219, 254] as [number, number, number],
      text: [9, 50, 117] as [number, number, number],
    },
    {
      label: 'BELUM RESPON',
      value: `${belumCount} Org`,
      bg: [254, 242, 242] as [number, number, number],
      border: [254, 202, 202] as [number, number, number],
      text: [185, 28, 28] as [number, number, number],
    },
  ];

  stats.forEach((st, idx) => {
    const sx = marginX + idx * (statW + statGap);
    doc.setFillColor(...st.bg);
    doc.setDrawColor(...st.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(sx, y, statW, statH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(st.label, sx + statW / 2, y + 5, { align: 'center' });

    doc.setFontSize(10.5);
    doc.setTextColor(...st.text);
    doc.text(st.value, sx + statW / 2, y + 11.4, { align: 'center' });
  });

  // Section Title: Daftar Peserta & TTD
  y += statH + 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(9, 50, 117);
  doc.text('DAFTAR PESERTA, STATUS KEHADIRAN & TANDA TANGAN', marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(107, 114, 128);
  doc.text(`Periode: ${formatTanggalRentangID(activity.tanggal, activity.tanggalSelesai)}`, pageW - marginX, y, {
    align: 'right',
  });

  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: marginX, right: marginX, bottom: 18 },
    head: [['No', 'Nama Pegawai & Jabatan', 'Status', 'Waktu, Keterangan & Saran', 'Tanda Tangan']],
    body: targetStaff.map((s, i) => {
      const act = getStaffAction(s);
      const statusLabel = act ? act.tipeAksi : 'BELUM';
      const detailParts: string[] = [];
      if (act?.tipeAksi === 'TTD') {
        detailParts.push(`Hadir & TTD: ${act.actedAt || '-'}`);
      } else if (act?.tipeAksi === 'IZIN') {
        detailParts.push(`Izin (${act.actedAt || '-'})`);
        detailParts.push(`Alasan: ${act.alasanIzin || '-'}`);
      } else {
        detailParts.push('Belum melakukan konfirmasi');
      }
      if (act?.saran && act.saran.trim()) {
        detailParts.push(`Saran: ${act.saran.trim()}`);
      }
      const subIdent = [s.jabatan || s.jenisPegawai, s.niy ? `NIY ${s.niy}` : '']
        .filter(Boolean)
        .join(' · ');
      return [
        String(i + 1),
        `${s.namaLengkap}\n${subIdent}`,
        statusLabel,
        detailParts.join('\n'),
        resolvedSigs[i] ? '' : statusLabel === 'IZIN' ? 'Izin' : 'Belum TTD',
      ];
    }),
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.4,
      textColor: [31, 41, 55],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      valign: 'middle',
    },
    bodyStyles: { minCellHeight: 16 },
    headStyles: {
      fillColor: [9, 50, 117],
      textColor: 255,
      fontStyle: 'bold',
      fontSize: 8.2,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 46 },
      2: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 71 },
      4: { cellWidth: 38, halign: 'center' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 2) {
        const val = String(data.cell.raw || '');
        if (val === 'TTD') {
          data.cell.styles.textColor = [4, 120, 87];
          data.cell.styles.fillColor = [236, 253, 245];
        } else if (val === 'IZIN') {
          data.cell.styles.textColor = [9, 50, 117];
          data.cell.styles.fillColor = [239, 246, 255];
        } else {
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fillColor = [254, 242, 242];
        }
      }
      if (data.section === 'body' && data.column.index === 4) {
        const val = String(data.cell.raw || '');
        if (val) {
          data.cell.styles.textColor = val === 'Izin' ? [9, 50, 117] : [148, 163, 184];
          data.cell.styles.fontSize = 7.5;
        }
      }
    },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 4) {
        const sigAsset = resolvedSigs[data.row.index];
        if (sigAsset) {
          try {
            const pad = 1.6;
            drawFittedImage(
              doc,
              sigAsset,
              data.cell.x + pad,
              data.cell.y + pad,
              Math.max(4, data.cell.width - pad * 2),
              Math.max(4, data.cell.height - pad * 2)
            );
          } catch {
            // ignore invalid signature image
          }
        }
      }
    },
  });

  // Pengesahan / Signature Block at bottom
  let finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 180) + 8;
  if (finalY > pageH - 46) {
    doc.addPage();
    finalY = 20;
  }

  const signCenterX = pageW - marginX - 32;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(75, 85, 99);
  doc.text(`Dicetak tanggal ${formatTanggalPanjangID(now.isoDate)}`, signCenterX, finalY, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(31, 41, 55);
  doc.text('Penanggung Jawab / Administrator,', signCenterX, finalY + 4.5, { align: 'center' });

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.25);
  doc.line(signCenterX - 28, finalY + 22, signCenterX + 28, finalY + 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(9, 50, 117);
  doc.text(schoolName || 'APP PEGAWAI', signCenterX, finalY + 26.5, { align: 'center' });

  // Page footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageH - 12, pageW - marginX, pageH - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(107, 114, 128);
    doc.text(
      `${schoolName || 'APP PEGAWAI'} · ${activity.namaKegiatan}`.slice(0, 75),
      marginX,
      pageH - 7.5
    );
    doc.text(`Halaman ${p} dari ${totalPages}`, pageW - marginX, pageH - 7.5, { align: 'right' });
  }

  const safeSlug = activity.namaKegiatan.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Kegiatan';
  doc.save(`Laporan_Kegiatan_${safeSlug}.pdf`);
}

function getPdfPredikatInfo(score: number): {
  huruf: string;
  label: string;
  bg: [number, number, number];
  border: [number, number, number];
  text: [number, number, number];
} {
  if (score >= 90) {
    return {
      huruf: 'A',
      label: 'Sangat Baik',
      bg: [236, 253, 245],
      border: [167, 243, 208],
      text: [6, 95, 70],
    };
  }
  if (score >= 75) {
    return {
      huruf: 'B',
      label: 'Baik',
      bg: [239, 246, 255],
      border: [191, 219, 254],
      text: [9, 50, 117],
    };
  }
  if (score >= 60) {
    return {
      huruf: 'C',
      label: 'Cukup',
      bg: [255, 251, 235],
      border: [253, 230, 138],
      text: [146, 64, 14],
    };
  }
  return {
    huruf: 'D',
    label: 'Perlu Pembinaan',
    bg: [254, 242, 242],
    border: [254, 202, 202],
    text: [153, 27, 27],
  };
}

export async function downloadRapotKinerjaPdf(
  schoolName: string,
  bundle: RapotBundle,
  evalOverride?: {
    kelebihan: string;
    perluDitingkatkan: string;
    catatanEvaluator: string;
    rekomendasi: string;
  }
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentW = pageW - marginX * 2; // 182mm
  const ev = bundle.evaluation;
  const effectiveEval = evalOverride || {
    kelebihan: ev.kelebihan || '',
    perluDitingkatkan: ev.perluDitingkatkan || '',
    catatanEvaluator: ev.catatanEvaluator || '',
    rekomendasi: ev.rekomendasi || '',
  };
  const predikat = getPdfPredikatInfo(bundle.kpiNilaiAkhir);
  const now = getJakartaDateParts();

  // Header Kop Resmi Rapot (matching app UI)
  let y = 13;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(9, 50, 117);
  doc.text((schoolName || 'APP PEGAWAI').toUpperCase(), marginX, y);

  y += 5.5;
  doc.setFontSize(13.5);
  doc.setTextColor(17, 24, 39);
  doc.text('RAPOT EVALUASI KINERJA PEGAWAI', marginX, y);

  y += 4.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(75, 85, 99);
  doc.text(
    `Periode ${ev.jenisPeriode}: ${ev.periodeLabel} (${formatTanggalID(ev.startDate)} – ${formatTanggalID(ev.endDate)})`,
    marginX,
    y
  );

  // Status Badge on right side of Kop
  const statusText = ev.isFinalized
    ? `FINAL · ${ev.finalizedAt}`
    : `STATUS: ${ev.statusEvaluasi.toUpperCase()}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  const badgeW = Math.min(64, doc.getTextWidth(statusText) + 7);
  const badgeX = pageW - marginX - badgeW;
  const badgeY = 14;
  if (ev.isFinalized) {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.setTextColor(4, 120, 87);
  } else {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setTextColor(51, 65, 85);
  }
  doc.roundedRect(badgeX, badgeY, badgeW, 6.5, 1.5, 1.5, 'FD');
  doc.text(statusText, badgeX + badgeW / 2, badgeY + 4.3, { align: 'center' });

  y += 3.5;
  doc.setDrawColor(9, 50, 117);
  doc.setLineWidth(0.7);
  doc.line(marginX, y, pageW - marginX, y);
  doc.setLineWidth(0.2);

  // A. Identitas Pegawai & Predikat Kinerja
  y += 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(9, 50, 117);
  doc.text('A. IDENTITAS PEGAWAI & PREDIKAT KINERJA', marginX, y);

  y += 2.5;
  const leftCardW = 124;
  const photoW = 21;
  const tableStartX = marginX + photoW;
  const gapW = 4;
  const rightCardX = marginX + leftCardW + gapW;
  const rightCardW = contentW - leftCardW - gapW; // 54mm

  autoTable(doc, {
    startY: y,
    margin: { left: tableStartX },
    tableWidth: leftCardW - photoW,
    body: [
      ['Nama Pegawai', bundle.staff.namaLengkap, 'NIY', bundle.staff.niy || '-'],
      ['Jabatan', bundle.staff.jabatan, 'Unit / Jenis', bundle.staff.jenisPegawai],
      ['Periode', ev.periodeLabel, 'Verifikator / Penilai', ev.evaluatorName || '-'],
    ],
    theme: 'grid',
    styles: {
      fontSize: 7.4,
      cellPadding: 2,
      textColor: [17, 24, 39],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'middle',
    },
    columnStyles: {
      0: { fillColor: [248, 250, 252], fontStyle: 'bold', textColor: [75, 85, 99], cellWidth: 23 },
      1: { fontStyle: 'bold', cellWidth: 32 },
      2: { fillColor: [248, 250, 252], fontStyle: 'bold', textColor: [75, 85, 99], cellWidth: 24 },
      3: { cellWidth: 24 },
    },
  });

  const tableEndY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 24;
  const cardH = Math.max(22, tableEndY - y);

  // Photo box on far left matching left identity card height
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(marginX, y, photoW, cardH, 'FD');

  const photoAsset = bundle.staff.fotoProfilUrl ? await fetchImageAsDataUrl(bundle.staff.fotoProfilUrl) : null;
  if (photoAsset) {
    try {
      const pad = 1;
      doc.addImage(photoAsset.dataUrl, photoAsset.format, marginX + pad, y + pad, photoW - pad * 2, cardH - pad * 2);
    } catch {
      const initials = bundle.staff.namaLengkap
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(148, 163, 184);
      doc.text(initials || '-', marginX + photoW / 2, y + cardH / 2 + 1.5, { align: 'center' });
    }
  } else {
    const initials = bundle.staff.namaLengkap
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(148, 163, 184);
    doc.text(initials || '-', marginX + photoW / 2, y + cardH / 2 + 1.5, { align: 'center' });
  }

  // Right Predikat Kinerja Box
  doc.setFillColor(...predikat.bg);
  doc.setDrawColor(...predikat.border);
  doc.roundedRect(rightCardX, y, rightCardW, cardH, 2, 2, 'FD');
  doc.setTextColor(...predikat.text);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.text('NILAI AKHIR KPI & PREDIKAT', rightCardX + rightCardW / 2, y + 5, { align: 'center' });

  doc.setFontSize(16);
  doc.text(`${bundle.kpiNilaiAkhir}  (${predikat.huruf})`, rightCardX + rightCardW / 2, y + 12.8, { align: 'center' });

  doc.setFontSize(8);
  doc.text(predikat.label, rightCardX + rightCardW / 2, y + 17.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(`Total Bobot KPI: ${bundle.kpiTotalBobot}%`, rightCardX + rightCardW / 2, y + cardH - 2.3, { align: 'center' });

  // B. Capaian Indikator Kinerja Utama (KPI)
  y = tableEndY + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(9, 50, 117);
  doc.text('B. CAPAIAN INDIKATOR KINERJA UTAMA (KPI)', marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(107, 114, 128);
  doc.text('Rumus: Nilai Tertimbang = Skor × Bobot / 100', pageW - marginX, y, { align: 'right' });

  if (bundle.kpis.length === 0) {
    y += 3;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, y, contentW, 11, 1.5, 1.5, 'FD');
    doc.setFontSize(8);
    doc.setTextColor(107, 114, 128);
    doc.text('Belum ada KPI aktif yang ditetapkan untuk pegawai ini.', pageW / 2, y + 6.8, { align: 'center' });
    y += 11;
  } else {
    autoTable(doc, {
      startY: y + 2.5,
      margin: { left: marginX, right: marginX },
      head: [['Indikator Kinerja (KPI) & Sasaran', 'Target', 'Realisasi', 'Bobot', 'Skor', 'Nilai', 'Status & Catatan']],
      body: [...bundle.kpis].sort(compareKpiByNomor).map((k, idx) => [
        `${formatKpiLabel(k.namaKpi, k.nomorKpi || idx + 1)}\n${k.sasaran}`,
        `${k.targetNilai} ${k.satuanTarget}`,
        k.realisasi || '-',
        `${k.bobot}%`,
        k.skor !== null ? String(k.skor) : '-',
        String(k.nilaiTertimbang),
        `${k.statusPenilaian}${k.catatanPenilai ? `\n${k.catatanPenilai}` : ''}`,
      ]),
      foot: [[
        { content: 'TOTAL CAPAIAN KPI', colSpan: 3, styles: { halign: 'right' } },
        `${bundle.kpiTotalBobot}%`,
        '-',
        { content: String(bundle.kpiNilaiAkhir), styles: { textColor: [9, 50, 117] } },
        { content: `${predikat.huruf} (${predikat.label})`, styles: { textColor: [9, 50, 117] } },
      ]],
      showFoot: 'lastPage',
      theme: 'grid',
      styles: {
        fontSize: 7.4,
        cellPadding: 2,
        textColor: [17, 24, 39],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        valign: 'top',
      },
      headStyles: {
        fillColor: [10, 58, 130],
        textColor: 255,
        fontStyle: 'bold',
      },
      footStyles: {
        fillColor: [248, 250, 252],
        textColor: [17, 24, 39],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 54 },
        1: { cellWidth: 18 },
        2: { cellWidth: 26 },
        3: { cellWidth: 13, halign: 'right' },
        4: { cellWidth: 12, halign: 'right', fontStyle: 'bold' },
        5: { cellWidth: 14, halign: 'right', fontStyle: 'bold', textColor: [9, 50, 117] },
        6: { cellWidth: 45 },
      },
    });
    y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 30;
  }

  // C. Ringkasan Aspek Kinerja Pendukung
  y += 7;
  if (y > 232) {
    doc.addPage();
    y = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(9, 50, 117);
  doc.text('C. RINGKASAN ASPEK KINERJA PENDUKUNG', marginX, y);

  const hadirPct =
    bundle.kehadiran.hariKerja > 0
      ? `${Math.round((bundle.kehadiran.hadir / bundle.kehadiran.hariKerja) * 100)}% Hadir`
      : `${bundle.kehadiran.hadir} Hadir`;

  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: marginX, right: marginX },
    head: [['Aspek Kinerja', 'Capaian & Rincian', 'Ringkasan / Status']],
    body: [
      [
        '1. Kontrol Kerja Rutin',
        `Selesai: ${bundle.kontrolKerja.selesai} dari ${bundle.kontrolKerja.totalTugas} tugas · Belum: ${bundle.kontrolKerja.belumSelesai} · Terlambat: ${bundle.kontrolKerja.terlambat} kali`,
        { content: `${bundle.kontrolKerja.persentase}% Selesai`, styles: { textColor: [9, 50, 117] } },
      ],
      [
        '2. Program Kerja',
        `Disetujui: ${bundle.programKerja.disetujui} dari ${bundle.programKerja.total} program · Belum LPJ: ${bundle.programKerja.belumTerlaksana}`,
        { content: `${bundle.programKerja.disetujui}/${bundle.programKerja.total} Disetujui`, styles: { textColor: [9, 50, 117] } },
      ],
      [
        '3. Laporan Pertanggungjawaban (LPJ)',
        `LPJ Disetujui: ${bundle.lpj.disetujui} dari ${bundle.lpj.total} laporan`,
        { content: `${bundle.lpj.disetujui}/${bundle.lpj.total} Disetujui`, styles: { textColor: [4, 120, 87] } },
      ],
      [
        '4. Rekap Kehadiran (Absensi)',
        `Hari Kerja: ${bundle.kehadiran.hariKerja} · Hadir: ${bundle.kehadiran.hadir} (TW: ${bundle.kehadiran.tepatWaktu}, Telat: ${bundle.kehadiran.terlambat}) · Izin/Sakit/Cuti: ${bundle.kehadiran.izin}/${bundle.kehadiran.sakit}/${bundle.kehadiran.cuti} · Alpa: ${bundle.kehadiran.tanpaKeterangan}`,
        { content: hadirPct, styles: { textColor: [9, 50, 117] } },
      ],
      [
        '5. Keaktifan Mengikuti Kegiatan',
        `Hadir (TTD): ${bundle.kegiatan?.hadir ?? 0} dari ${bundle.kegiatan?.total ?? 0} kegiatan · Izin: ${bundle.kegiatan?.izin ?? 0} · Belum Respon: ${bundle.kegiatan?.belumRespon ?? 0}`,
        {
          content:
            (bundle.kegiatan?.total ?? 0) > 0
              ? `${bundle.kegiatan?.persentase ?? 0}% (${bundle.kegiatan?.hadir ?? 0}/${bundle.kegiatan?.total ?? 0})`
              : '0 Kegiatan',
          styles: { textColor: [9, 50, 117] },
        },
      ],
    ],
    theme: 'grid',
    styles: {
      fontSize: 7.6,
      cellPadding: 2.1,
      textColor: [55, 65, 81],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: { fillColor: [241, 245, 249], textColor: [31, 41, 55], fontStyle: 'bold' },
    columnStyles: {
      0: { fontStyle: 'bold', textColor: [17, 24, 39], cellWidth: 46 },
      1: { cellWidth: 100 },
      2: { fontStyle: 'bold', cellWidth: 36, halign: 'right' },
    },
  });

  // D. Catatan Evaluasi & Rekomendasi Tindak Lanjut
  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 180) + 7;
  if (y > 225) {
    doc.addPage();
    y = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(9, 50, 117);
  doc.text('D. CATATAN EVALUASI & REKOMENDASI TINDAK LANJUT', marginX, y);

  if (ev.evaluatorName) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(75, 85, 99);
    doc.text(`Verifikator / Penilai: ${ev.evaluatorName}`, pageW - marginX, y, { align: 'right' });
  }

  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: marginX, right: marginX },
    body: [
      ['Kelebihan / Capaian', effectiveEval.kelebihan || '-'],
      ['Hal Perlu Ditingkatkan', effectiveEval.perluDitingkatkan || '-'],
      ['Catatan Evaluator', effectiveEval.catatanEvaluator || '-'],
      ['Rekomendasi Tindak Lanjut', effectiveEval.rekomendasi || '-'],
    ],
    theme: 'grid',
    styles: {
      fontSize: 7.8,
      cellPadding: 2.2,
      textColor: [17, 24, 39],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'top',
    },
    columnStyles: {
      0: { fillColor: [248, 250, 252], fontStyle: 'bold', textColor: [75, 85, 99], cellWidth: 46 },
      1: { cellWidth: contentW - 46 },
    },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 225) + 4;
  if (ev.isFinalized) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(4, 120, 87);
    doc.text(`Rapot ini telah difinalisasi oleh ${ev.finalizedBy} pada ${ev.finalizedAt}.`, marginX, y + 2);
    y += 7;
  }

  // E. Pengesahan / Kolom Tanda Tangan
  y += 5;
  if (y > 252) {
    doc.addPage();
    y = 20;
  }
  doc.setDrawColor(226, 232, 240);
  doc.line(marginX, y, pageW - marginX, y);
  y += 6;

  const leftColX = 56;
  const rightColX = 154;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(75, 85, 99);
  doc.text('Pegawai yang Dinilai,', leftColX, y, { align: 'center' });
  doc.text(`Dicetak tanggal ${formatTanggalID(now.isoDate)}`, rightColX, y - 0.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(17, 24, 39);
  doc.text('Verifikator / Penilai (Khusus KPI),', rightColX, y + 4.2, { align: 'center' });

  const sigNameY = y + 22;
  const leftName = bundle.staff.namaLengkap;
  const rightName = ev.evaluatorName || ev.finalizedBy || '________________________';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(17, 24, 39);
  doc.text(leftName, leftColX, sigNameY, { align: 'center' });
  doc.text(rightName, rightColX, sigNameY, { align: 'center' });

  // Underline matching underline-offset-4 in UI
  doc.setDrawColor(17, 24, 39);
  doc.setLineWidth(0.25);
  const leftW = doc.getTextWidth(leftName);
  const rightW = doc.getTextWidth(rightName);
  doc.line(leftColX - leftW / 2, sigNameY + 1, leftColX + leftW / 2, sigNameY + 1);
  doc.line(rightColX - rightW / 2, sigNameY + 1, rightColX + rightW / 2, sigNameY + 1);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(107, 114, 128);
  doc.text(bundle.staff.jabatan, leftColX, sigNameY + 4.8, { align: 'center' });
  doc.text(schoolName, rightColX, sigNameY + 4.8, { align: 'center' });

  doc.save(`Rapot_Kinerja_${bundle.staff.namaLengkap.replace(/\s+/g, '_')}_${ev.periodeKey}.pdf`);
}

function addPdfPageFooters(doc: jsPDF, leftLabel: string) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageH - 12, pageW - marginX, pageH - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(107, 114, 128);
    doc.text(leftLabel.slice(0, 82), marginX, pageH - 7.5);
    doc.text(`Halaman ${p} dari ${totalPages}`, pageW - marginX, pageH - 7.5, { align: 'right' });
  }
}

export async function downloadKpiPegawaiPdf(params: {
  schoolName: string;
  staff: {
    namaLengkap: string;
    jabatan?: string;
    jenisPegawai?: string;
    niy?: string;
    fotoProfilUrl?: string;
  };
  periodeLabel?: string;
  kpis: KpiRecord[];
  kontrolTemplates?: KontrolKerjaTemplate[];
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const now = getJakartaDateParts();
  const sortedKpis = [...params.kpis].sort(compareKpiByNomor);

  // Header Banner
  doc.setFillColor(9, 50, 117);
  doc.rect(0, 0, pageW, 25, 'F');
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 25, pageW, 1.4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text((params.schoolName || 'APP PEGAWAI').toUpperCase(), marginX, 10.2);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text('DAFTAR KEY PERFORMANCE INDICATOR (KPI) PEGAWAI', marginX, 17.5);

  doc.setFontSize(8);
  doc.setTextColor(219, 234, 254);
  doc.text(params.periodeLabel || 'Semua Periode', pageW - marginX, 10.2, { align: 'right' });
  doc.text(`Dicetak: ${formatTanggalID(now.isoDate)} ${now.hhmm} WIB`, pageW - marginX, 17.5, { align: 'right' });

  // Staff Identity Table
  let y = 31;
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    body: [
      ['Nama Pegawai', params.staff.namaLengkap || '-', 'NIY', params.staff.niy || '-'],
      ['Jabatan', params.staff.jabatan || '-', 'Unit / Jenis', params.staff.jenisPegawai || '-'],
    ],
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.2,
      textColor: [17, 24, 39],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { fillColor: [248, 250, 252], fontStyle: 'bold', textColor: [75, 85, 99], cellWidth: 28 },
      1: { fontStyle: 'bold', cellWidth: 66 },
      2: { fillColor: [248, 250, 252], fontStyle: 'bold', textColor: [75, 85, 99], cellWidth: 26 },
      3: { cellWidth: contentW - 120 },
    },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 16) + 4;
  const totalBobot = sortedKpis.reduce((sum, k) => sum + (Number(k.bobot) || 0), 0);
  const totalNilai = Number(sortedKpis.reduce((sum, k) => sum + (Number(k.nilaiTertimbang) || 0), 0).toFixed(2));
  const dinilaiCount = sortedKpis.filter((k) => k.statusPenilaian !== 'Belum dinilai' && k.statusPenilaian !== 'Perlu revisi').length;

  // 3 Summary Cards
  const gap = 3;
  const cardW = (contentW - gap * 2) / 3;
  const cardH = 14;
  const summaryCards: Array<{
    label: string;
    value: string;
    bg: [number, number, number];
    border: [number, number, number];
    text: [number, number, number];
  }> = [
    { label: 'JUMLAH KPI', value: `${sortedKpis.length} KPI (${dinilaiCount} Dinilai)`, bg: [248, 250, 252], border: [203, 213, 225], text: [31, 41, 55] },
    { label: 'TOTAL BOBOT KPI', value: `${totalBobot}%`, bg: totalBobot === 100 ? [236, 253, 245] : [255, 251, 235], border: totalBobot === 100 ? [167, 243, 208] : [253, 230, 138], text: totalBobot === 100 ? [4, 120, 87] : [146, 64, 14] },
    { label: 'TOTAL NILAI AKHIR KPI', value: String(totalNilai), bg: [239, 246, 255], border: [191, 219, 254], text: [9, 50, 117] },
  ];

  summaryCards.forEach((card, i) => {
    const cx = marginX + i * (cardW + gap);
    doc.setFillColor(...card.bg);
    doc.setDrawColor(...card.border);
    doc.roundedRect(cx, y, cardW, cardH, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, cx + cardW / 2, y + 4.8, { align: 'center' });
    doc.setFontSize(10.5);
    doc.setTextColor(...card.text);
    doc.text(card.value, cx + cardW / 2, y + 10.8, { align: 'center' });
  });

  y += cardH + 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(9, 50, 117);
  doc.text('RINCIAN DAFTAR KPI PEGAWAI', marginX, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(107, 114, 128);
  doc.text('Rumus: Nilai Tertimbang = Skor × Bobot / 100', pageW - marginX, y, { align: 'right' });

  if (sortedKpis.length === 0) {
    y += 4;
    doc.setFontSize(8.5);
    doc.text('Belum ada KPI yang ditetapkan untuk pegawai ini.', pageW / 2, y + 8, { align: 'center' });
  } else {
    const tplsByKpiId = new Map<string, string[]>();
    for (const tpl of params.kontrolTemplates || []) {
      const kpiIds = getTemplateKpiIds(tpl);
      for (const kid of kpiIds) {
        const arr = tplsByKpiId.get(kid) || [];
        if (!arr.includes(tpl.nama)) arr.push(tpl.nama);
        tplsByKpiId.set(kid, arr);
      }
    }

    autoTable(doc, {
      startY: y + 2.5,
      margin: { left: marginX, right: marginX, bottom: 18 },
      head: [['KPI (No & Nama), Sasaran & Indikator', 'Periode', 'Target', 'Bobot', 'Realisasi & Catatan', 'Penilai, Status & Skor']],
      body: sortedKpis.map((k, idx) => {
        const kpiTitle = formatKpiLabel(k.namaKpi, k.nomorKpi || idx + 1);
        const linkedTpls = tplsByKpiId.get(k.id) || [];
        const kpiDetails = [
          kpiTitle,
          `Sasaran: ${k.sasaran}`,
          `Indikator: ${k.indikator}`,
          k.petunjukPengisian ? `Catatan: ${k.petunjukPengisian}` : '',
          linkedTpls.length > 0 ? `Kontrol Kerja Terhubung: ${linkedTpls.join(', ')}` : '',
        ]
          .filter(Boolean)
          .join('\n');

        const realisasiParts = [
          k.realisasi || '-',
          k.catatanPegawai ? `Catatan: ${k.catatanPegawai}` : '',
          k.submittedAt ? `Submit: ${k.submittedAt}` : '',
          k.dokumentasiUrl ? `Bukti: ${k.dokumentasiUrl}` : '',
        ]
          .filter(Boolean)
          .join('\n');

        const evalParts = [
          `Penilai: ${k.penilaiNama || 'Administrator'}`,
          `Status: ${k.statusPenilaian}`,
          k.skor !== null ? `Skor: ${k.skor} | Tertimbang: ${k.nilaiTertimbang}` : `Tertimbang: ${k.nilaiTertimbang}`,
          k.catatanPenilai ? `Catatan Penilai: ${k.catatanPenilai}` : '',
        ]
          .filter(Boolean)
          .join('\n');

        return [
          kpiDetails,
          k.periodePenilaian || '-',
          `${k.targetNilai} ${k.satuanTarget}`,
          `${k.bobot}%`,
          realisasiParts,
          evalParts,
        ];
      }),
      foot: [[
        { content: 'TOTAL BOBOT & NILAI AKHIR KPI', colSpan: 3, styles: { halign: 'right' } },
        `${totalBobot}%`,
        '',
        { content: `Total Nilai Tertimbang: ${totalNilai}`, styles: { textColor: [9, 50, 117] } },
      ]],
      showFoot: 'lastPage',
      theme: 'grid',
      styles: {
        fontSize: 7.4,
        cellPadding: 2.2,
        textColor: [17, 24, 39],
        lineColor: [203, 213, 225],
        lineWidth: 0.22,
        valign: 'top',
      },
      headStyles: {
        fillColor: [9, 50, 117],
        textColor: 255,
        fontStyle: 'bold',
        fontSize: 7.6,
      },
      footStyles: {
        fillColor: [248, 250, 252],
        textColor: [17, 24, 39],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: 56 },
        1: { cellWidth: 20 },
        2: { cellWidth: 18 },
        3: { cellWidth: 13, halign: 'right', fontStyle: 'bold' },
        4: { cellWidth: 36 },
        5: { cellWidth: 39 },
      },
    });
  }

  let finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 180) + 8;
  if (finalY > pageH - 42) {
    doc.addPage();
    finalY = 20;
  }
  const signX = pageW - marginX - 32;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(75, 85, 99);
  doc.text(`Dicetak tanggal ${formatTanggalPanjangID(now.isoDate)}`, signX, finalY, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(31, 41, 55);
  doc.text('Penanggung Jawab / Administrator,', signX, finalY + 4.5, { align: 'center' });
  doc.setDrawColor(148, 163, 184);
  doc.line(signX - 28, finalY + 21, signX + 28, finalY + 21);
  doc.setTextColor(9, 50, 117);
  doc.text(params.schoolName || 'APP PEGAWAI', signX, finalY + 25.5, { align: 'center' });

  addPdfPageFooters(doc, `${params.schoolName || 'APP PEGAWAI'} · Daftar KPI — ${params.staff.namaLengkap}`);
  const safeName = (params.staff.namaLengkap || 'Pegawai').replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`Daftar_KPI_${safeName}.pdf`);
}

function formatChecklistModeText(raw: string): {
  title: string;
  subLines: string[];
  ruleText: string;
} {
  const parsed = parseKontrolChecklistItem(raw);
  const subLines = parsed.subItems.map((s) => s.label);
  const ruleText =
    parsed.mode === 'quantity'
      ? `Kuantitas: 0 s/d ${parsed.maxQuantity}${parsed.satuan ? ` ${parsed.satuan}` : ''}`
      : `${parsed.positifLabel} | ${parsed.negatifLabel}`;
  return { title: parsed.kegiatan, subLines, ruleText };
}

function formatChecklistResultForLog(raw: string, log: KontrolKerjaLog, idx: number): {
  titleAndSubs: string;
  resultText: string;
  noteText: string;
} {
  const parsed = parseKontrolChecklistItem(raw);
  const subParts = parsed.subItems.map((sub, sIdx) => {
    const subOk = Boolean(log.subItemChecks?.[idx]?.[sIdx]);
    return `  ${subOk ? '[v]' : '[ ]'} ${sub.label}`;
  });
  const titleAndSubs = [parsed.kegiatan, ...subParts].join('\n');

  let resultText = '';
  if (parsed.mode === 'quantity') {
    const qRaw = log.itemValues?.[idx];
    const qVal =
      qRaw !== null && qRaw !== undefined
        ? Number(qRaw)
        : log.checkedItems[idx]
        ? parsed.maxQuantity
        : 0;
    resultText = `${qVal} / ${parsed.maxQuantity}${parsed.satuan ? ` ${parsed.satuan}` : ''}`;
  } else {
    const checked = Boolean(log.checkedItems[idx]);
    resultText = checked ? parsed.positifLabel : parsed.negatifLabel;
  }
  const noteText = String(log.itemNotes?.[idx] || '').trim() || '-';
  return { titleAndSubs, resultText, noteText };
}

export async function downloadKontrolKerjaDetailPdf(params: {
  schoolName: string;
  template: KontrolKerjaTemplate;
  staffList?: Array<{ id: string; namaLengkap: string; jabatan?: string; niy?: string }>;
  linkedKpi?: KpiRecord | null;
  linkedKpis?: KpiRecord[];
  log?: KontrolKerjaLog | null;
  logsInMonth?: KontrolKerjaLog[];
  monthLabel?: string;
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const now = getJakartaDateParts();
  const tpl = params.template;
  const log = params.log || null;

  const extraKpis = params.linkedKpis || [];
  const logMatchedKpi = log?.staffId
    ? extraKpis.find((k) => k.staffId === log.staffId) ||
      (params.linkedKpi?.staffId === log.staffId ? params.linkedKpi : null)
    : null;
  const logMatchedMeta = log?.staffId
    ? (tpl.kpiMetaList || []).find((m) => m.staffId === log.staffId)
    : undefined;

  let kpiFieldValue = 'Belum terhubung dengan KPI';
  if (log) {
    const kpiName = logMatchedKpi?.namaKpi || logMatchedMeta?.namaKpi || params.linkedKpi?.namaKpi || tpl.kpiNama || '';
    const kpiNomor = logMatchedKpi?.nomorKpi ?? logMatchedMeta?.nomorKpi ?? params.linkedKpi?.nomorKpi ?? tpl.kpiNomor;
    const kpiLabel = kpiName ? formatKpiLabel(kpiName, kpiNomor) : '';
    const kpiPeriode = logMatchedKpi?.periodePenilaian || logMatchedMeta?.periodePenilaian || params.linkedKpi?.periodePenilaian || tpl.kpiPeriode;
    const kpiTarget = logMatchedKpi ? logMatchedKpi.targetNilai : logMatchedMeta ? logMatchedMeta.targetNilai : params.linkedKpi ? params.linkedKpi.targetNilai : tpl.kpiTarget;
    const kpiSatuan = logMatchedKpi?.satuanTarget || logMatchedMeta?.satuanTarget || params.linkedKpi?.satuanTarget || tpl.kpiSatuanTarget || '';
    const kpiStaffNama = logMatchedKpi?.staffNama || logMatchedMeta?.staffNama || params.linkedKpi?.staffNama || tpl.kpiStaffNama;
    const kpiMetaParts = [
      kpiPeriode ? `Periode ${kpiPeriode}` : '',
      kpiTarget !== undefined ? `Target ${kpiTarget} ${kpiSatuan}`.trim() : '',
      kpiStaffNama ? `KPI Pegawai: ${kpiStaffNama}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (kpiLabel) {
      kpiFieldValue = kpiMetaParts ? `${kpiLabel}\n(${kpiMetaParts})` : kpiLabel;
    }
  } else {
    const kpiIds = getTemplateKpiIds(tpl);
    const lines = kpiIds
      .map((kid) => {
        const live = extraKpis.find((k) => k.id === kid) || (params.linkedKpi?.id === kid ? params.linkedKpi : undefined);
        const meta = (tpl.kpiMetaList || []).find((m) => m.id === kid);
        const name = live?.namaKpi || meta?.namaKpi || (kid === tpl.kpiId ? tpl.kpiNama : '') || '';
        if (!name) return '';
        const nomor = live?.nomorKpi ?? meta?.nomorKpi ?? (kid === tpl.kpiId ? tpl.kpiNomor : undefined);
        const lbl = formatKpiLabel(name, nomor);
        const parts = [
          live?.periodePenilaian || meta?.periodePenilaian || (kid === tpl.kpiId ? tpl.kpiPeriode : '')
            ? `Periode ${live?.periodePenilaian || meta?.periodePenilaian || tpl.kpiPeriode}`
            : '',
          (live?.targetNilai ?? meta?.targetNilai ?? (kid === tpl.kpiId ? tpl.kpiTarget : undefined)) !== undefined
            ? `Target ${live ? live.targetNilai : meta ? meta.targetNilai : tpl.kpiTarget} ${live?.satuanTarget || meta?.satuanTarget || tpl.kpiSatuanTarget || ''}`.trim()
            : '',
          live?.staffNama || meta?.staffNama || (kid === tpl.kpiId ? tpl.kpiStaffNama : '')
            ? `KPI Pegawai: ${live?.staffNama || meta?.staffNama || tpl.kpiStaffNama}`
            : '',
        ]
          .filter(Boolean)
          .join(' · ');
        return parts ? `${lbl} (${parts})` : lbl;
      })
      .filter(Boolean);
    if (lines.length > 0) {
      kpiFieldValue = lines.join('\n');
    } else if (params.linkedKpi?.namaKpi || tpl.kpiNama) {
      const kpiLabel = formatKpiLabel(params.linkedKpi?.namaKpi || tpl.kpiNama || '', params.linkedKpi?.nomorKpi ?? tpl.kpiNomor);
      kpiFieldValue = kpiLabel;
    }
  }

  // Top Header Banner
  doc.setFillColor(9, 50, 117);
  doc.rect(0, 0, pageW, 25, 'F');
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 25, pageW, 1.4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text((params.schoolName || 'APP PEGAWAI').toUpperCase(), marginX, 10.2);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(log ? 'LAPORAN PELAKSANAAN KONTROL KERJA' : 'DETAIL PENGATURAN KONTROL KERJA RUTIN', marginX, 17.5);

  doc.setFontSize(8);
  doc.setTextColor(219, 234, 254);
  doc.text(log ? `Periode ${log.periodKey}` : tpl.statusAktif, pageW - marginX, 10.2, { align: 'right' });
  doc.text(`Dicetak: ${formatTanggalID(now.isoDate)} ${now.hhmm} WIB`, pageW - marginX, 17.5, { align: 'right' });

  // Metadata Table
  let y = 31;
  const metaBody: string[][] = [
    ['Nama Kontrol Kerja', tpl.nama],
    ['Jadwal & Jam', `${formatKontrolScheduleSummary(tpl)} · Pukul ${tpl.jamMulai}–${tpl.jamAkhir} WIB`],
    ['Terhubung dengan KPI', kpiFieldValue],
    [
      'Ketentuan Form',
      `Status: ${tpl.statusAktif} · ${tpl.wajibCatatan ? 'Wajib Catatan' : 'Catatan Opsional'} · ${tpl.wajibDokumentasi ? 'Wajib Dokumentasi' : 'Dokumentasi Opsional'}`,
    ],
  ];
  if (tpl.deskripsi) {
    metaBody.push(['Deskripsi / Petunjuk', tpl.deskripsi]);
  }
  if (log) {
    metaBody.push(
      ['Pegawai Pelaksana', log.staffNama || '-'],
      ['Tanggal & Submit', `${formatTanggalID(log.tanggal)} · Submit: ${log.submittedAt || '-'}${log.isTerlambat ? ' (Terlambat)' : ' (Tepat Waktu)'}`],
      ['Capaian & Status', `${log.completedItems}/${log.totalItems} item (${log.persentase}%) · Status: ${log.status}`],
      ['Catatan Umum', log.catatan || '-'],
    );
    if (log.dokumentasiUrl) {
      metaBody.push(['Tautan Dokumentasi', log.dokumentasiUrl]);
    }
  }

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    body: metaBody,
    theme: 'grid',
    styles: {
      fontSize: 7.9,
      cellPadding: 2.2,
      textColor: [17, 24, 39],
      lineColor: [203, 213, 225],
      lineWidth: 0.22,
      valign: 'top',
    },
    columnStyles: {
      0: { fillColor: [248, 250, 252], fontStyle: 'bold', textColor: [75, 85, 99], cellWidth: 42 },
      1: { cellWidth: contentW - 42 },
    },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 35) + 6;
  const parsedDetailTpl = parseKontrolTemplateChecklist(tpl.checklist);
  const isTableTpl = parsedDetailTpl.templateMode === 'table' && Boolean(parsedDetailTpl.table);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(9, 50, 117);
  doc.text(
    isTableTpl
      ? log
        ? `TABEL KONTROL KERJA & HASIL PENGISIAN (${tpl.checklist.length} BARIS)`
        : `DESAIN TABEL KONTROL KERJA (${parsedDetailTpl.table!.columns.length} KOLOM · ${tpl.checklist.length} BARIS)`
      : log
      ? `DAFTAR KEGIATAN, HASIL CHECKLIST & CATATAN (${tpl.checklist.length} ITEM)`
      : `DAFTAR LENGKAP KEGIATAN, SUB-RINCIAN & CHECKLIST (${tpl.checklist.length} ITEM)`,
    marginX,
    y
  );

  if (isTableTpl && parsedDetailTpl.table) {
    const tbl = parsedDetailTpl.table;
    if (log) {
      autoTable(doc, {
        startY: y + 2.5,
        margin: { left: marginX, right: marginX, bottom: 18 },
        head: [['No', ...tbl.columns.map((c) => c.label)]],
        body: tbl.rows.map((r, rIdx) => {
          const rowRes = parseTableRowResponse(log.itemNotes?.[rIdx]);
          return [
            String(rIdx + 1),
            ...tbl.columns.map((c) => formatTableCellSummary(c, rowRes[c.id], r.cells[c.id])),
          ];
        }),
        theme: 'grid',
        styles: {
          fontSize: 7.4,
          cellPadding: 2,
          textColor: [17, 24, 39],
          lineColor: [203, 213, 225],
          lineWidth: 0.22,
          valign: 'top',
        },
        headStyles: { fillColor: [9, 50, 117], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: { 0: { cellWidth: 10, halign: 'center' } },
      });
    } else {
      autoTable(doc, {
        startY: y + 2.5,
        margin: { left: marginX, right: marginX, bottom: 18 },
        head: [['No', ...tbl.columns.map((c) => `${c.label}\n(${formatColumnRuleSummary(c)})`)]],
        body: tbl.rows.map((r, rIdx) => [
          String(rIdx + 1),
          ...tbl.columns.map((c) =>
            c.type === 'label' ? r.cells[c.id] || '-' : `[${formatColumnRuleSummary(c)}]`
          ),
        ]),
        theme: 'grid',
        styles: {
          fontSize: 7.4,
          cellPadding: 2,
          textColor: [17, 24, 39],
          lineColor: [203, 213, 225],
          lineWidth: 0.22,
          valign: 'top',
        },
        headStyles: { fillColor: [9, 50, 117], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: { 0: { cellWidth: 10, halign: 'center' } },
      });
    }
  } else if (log) {
    autoTable(doc, {
      startY: y + 2.5,
      margin: { left: marginX, right: marginX, bottom: 18 },
      head: [['No', 'Kegiatan & Sub-Rincian', 'Hasil Checklist', 'Catatan']],
      body: tpl.checklist.map((raw, idx) => {
        const row = formatChecklistResultForLog(raw, log, idx);
        return [String(idx + 1), row.titleAndSubs, row.resultText, row.noteText];
      }),
      theme: 'grid',
      styles: {
        fontSize: 7.6,
        cellPadding: 2.2,
        textColor: [17, 24, 39],
        lineColor: [203, 213, 225],
        lineWidth: 0.22,
        valign: 'top',
      },
      headStyles: { fillColor: [9, 50, 117], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 88 },
        2: { cellWidth: 36, halign: 'center', fontStyle: 'bold' },
        3: { cellWidth: contentW - 134 },
      },
    });
  } else {
    autoTable(doc, {
      startY: y + 2.5,
      margin: { left: marginX, right: marginX, bottom: 18 },
      head: [['No', 'Kegiatan & Sub-Rincian', 'Ketentuan Checklist']],
      body: tpl.checklist.map((raw, idx) => {
        const info = formatChecklistModeText(raw);
        const text = [info.title, ...info.subLines.map((s) => `  • ${s}`)].join('\n');
        return [String(idx + 1), text, info.ruleText];
      }),
      theme: 'grid',
      styles: {
        fontSize: 7.7,
        cellPadding: 2.2,
        textColor: [17, 24, 39],
        lineColor: [203, 213, 225],
        lineWidth: 0.22,
        valign: 'top',
      },
      headStyles: { fillColor: [9, 50, 117], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 118 },
        2: { cellWidth: contentW - 128 },
      },
    });
  }

  if (!log) {

    // Assigned Staff List
    const staffById = new Map((params.staffList || []).map((s) => [s.id, s]));
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 20) + 6;
    if (y > doc.internal.pageSize.getHeight() - 35) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(9, 50, 117);
    doc.text(`PEGAWAI PENANGGUNG JAWAB (${tpl.assignedStaffIds.length} ORANG)`, marginX, y);

    autoTable(doc, {
      startY: y + 2.5,
      margin: { left: marginX, right: marginX, bottom: 18 },
      head: [['No', 'Nama Pegawai', 'Jabatan', 'NIY']],
      body:
        tpl.assignedStaffIds.length === 0
          ? [['-', 'Belum ada pegawai ditugaskan', '-', '-']]
          : tpl.assignedStaffIds.map((sid, idx) => {
              const st = staffById.get(sid);
              return [String(idx + 1), st?.namaLengkap || sid, st?.jabatan || '-', st?.niy || '-'];
            }),
      theme: 'grid',
      styles: {
        fontSize: 7.7,
        cellPadding: 2,
        textColor: [17, 24, 39],
        lineColor: [203, 213, 225],
        lineWidth: 0.22,
      },
      headStyles: { fillColor: [9, 50, 117], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 74, fontStyle: 'bold' },
        2: { cellWidth: 64 },
        3: { cellWidth: contentW - 148 },
      },
    });

    // Recent monthly logs for this template if provided
    if (params.logsInMonth && params.logsInMonth.length > 0) {
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 20) + 6;
      if (y > doc.internal.pageSize.getHeight() - 35) {
        doc.addPage();
        y = 18;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(9, 50, 117);
      doc.text(
        `RIWAYAT PENGISIAN ${params.monthLabel ? `(${params.monthLabel.toUpperCase()})` : ''} — ${params.logsInMonth.length} PENGISIAN`,
        marginX,
        y
      );

      autoTable(doc, {
        startY: y + 2.5,
        margin: { left: marginX, right: marginX, bottom: 18 },
        head: [['No', 'Tanggal', 'Nama Pegawai', 'Submit & Status', 'Capaian', 'Catatan Umum']],
        body: params.logsInMonth.map((ml, idx) => [
          String(idx + 1),
          formatTanggalID(ml.tanggal),
          ml.staffNama || '-',
          `${ml.submittedAt || '-'}\n${ml.status}${ml.isTerlambat ? ' (Terlambat)' : ''}`,
          `${ml.completedItems}/${ml.totalItems} (${ml.persentase}%)`,
          ml.catatan || '-',
        ]),
        theme: 'grid',
        styles: {
          fontSize: 7.4,
          cellPadding: 2,
          textColor: [17, 24, 39],
          lineColor: [203, 213, 225],
          lineWidth: 0.22,
          valign: 'top',
        },
        headStyles: { fillColor: [9, 50, 117], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: {
          0: { cellWidth: 9, halign: 'center' },
          1: { cellWidth: 22 },
          2: { cellWidth: 42, fontStyle: 'bold' },
          3: { cellWidth: 34 },
          4: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
          5: { cellWidth: contentW - 131 },
        },
      });
    }
  }

  addPdfPageFooters(doc, `${params.schoolName || 'APP PEGAWAI'} · Kontrol Kerja: ${tpl.nama}`);
  const safeSlug = (tpl.nama || 'Kontrol_Kerja').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const suffix = log ? `_${(log.staffNama || 'Pegawai').replace(/[^a-zA-Z0-9_-]+/g, '_')}_${log.tanggal}` : '';
  doc.save(`Kontrol_Kerja_${safeSlug}${suffix}.pdf`);
}

export async function downloadKontrolKerjaRekapPdf(params: {
  schoolName: string;
  staff: { id?: string; namaLengkap: string; jabatan?: string; jenisPegawai?: string; niy?: string };
  periodLabel: string;
  templates: KontrolKerjaTemplate[];
  logs: KontrolKerjaLog[];
  kpis?: KpiRecord[];
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const now = getJakartaDateParts();

  const kpiById = new Map((params.kpis || []).map((k) => [k.id, k]));
  const tplById = new Map(params.templates.map((t) => [t.id, t]));
  const getTplKpiLabel = (tpl?: KontrolKerjaTemplate) => {
    const kpiIds = getTemplateKpiIds(tpl);
    if (kpiIds.length === 0) return 'Belum terhubung KPI';
    const linked =
      kpiIds
        .map((kid) => kpiById.get(kid))
        .find((k) => k && (!params.staff.id || k.staffId === params.staff.id)) ||
      kpiIds.map((kid) => kpiById.get(kid)).find(Boolean);
    const meta = params.staff.id
      ? (tpl?.kpiMetaList || []).find((m) => m.staffId === params.staff.id)
      : undefined;
    const name = linked?.namaKpi || meta?.namaKpi || tpl?.kpiNama || '';
    const num = linked?.nomorKpi ?? meta?.nomorKpi ?? tpl?.kpiNomor;
    return name ? formatKpiLabel(name, num) : 'Belum terhubung KPI';
  };

  // Top Header Banner
  doc.setFillColor(9, 50, 117);
  doc.rect(0, 0, pageW, 25, 'F');
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 25, pageW, 1.4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text((params.schoolName || 'APP PEGAWAI').toUpperCase(), marginX, 10.2);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text('REKAP LENGKAP PELAKSANAAN KONTROL KERJA PEGAWAI', marginX, 17.5);

  doc.setFontSize(8);
  doc.setTextColor(219, 234, 254);
  doc.text(params.periodLabel, pageW - marginX, 10.2, { align: 'right' });
  doc.text(`Dicetak: ${formatTanggalID(now.isoDate)} ${now.hhmm} WIB`, pageW - marginX, 17.5, { align: 'right' });

  let y = 31;
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    body: [
      ['Nama Pegawai', params.staff.namaLengkap || '-', 'NIY', params.staff.niy || '-'],
      ['Jabatan', params.staff.jabatan || '-', 'Unit / Jenis', params.staff.jenisPegawai || '-'],
    ],
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.2,
      textColor: [17, 24, 39],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { fillColor: [248, 250, 252], fontStyle: 'bold', textColor: [75, 85, 99], cellWidth: 28 },
      1: { fontStyle: 'bold', cellWidth: 66 },
      2: { fillColor: [248, 250, 252], fontStyle: 'bold', textColor: [75, 85, 99], cellWidth: 26 },
      3: { cellWidth: contentW - 120 },
    },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 16) + 4;
  const submittedLogs = params.logs.filter((l) => l.status !== 'Draft');
  const completedCount = submittedLogs.filter((l) => l.status === 'Selesai' || l.status === 'Sudah Diisi').length;
  const avgPct =
    submittedLogs.length > 0
      ? Math.round(submittedLogs.reduce((acc, l) => acc + (Number(l.persentase) || 0), 0) / submittedLogs.length)
      : 0;

  const gap = 3;
  const cardW = (contentW - gap * 2) / 3;
  const cardH = 14;
  const stats: Array<{
    label: string;
    value: string;
    bg: [number, number, number];
    border: [number, number, number];
    text: [number, number, number];
  }> = [
    { label: 'JUMLAH TUGAS KONTROL', value: `${params.templates.length} Form`, bg: [248, 250, 252], border: [203, 213, 225], text: [31, 41, 55] },
    { label: 'TOTAL PENGISIAN', value: `${submittedLogs.length} Kali (${completedCount} Selesai)`, bg: [236, 253, 245], border: [167, 243, 208], text: [4, 120, 87] },
    { label: 'RATA-RATA KETERCAPAIAN', value: `${avgPct}%`, bg: [239, 246, 255], border: [191, 219, 254], text: [9, 50, 117] },
  ];

  stats.forEach((st, idx) => {
    const sx = marginX + idx * (cardW + gap);
    doc.setFillColor(...st.bg);
    doc.setDrawColor(...st.border);
    doc.roundedRect(sx, y, cardW, cardH, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(st.label, sx + cardW / 2, y + 4.8, { align: 'center' });
    doc.setFontSize(10.5);
    doc.setTextColor(...st.text);
    doc.text(st.value, sx + cardW / 2, y + 10.8, { align: 'center' });
  });

  y += cardH + 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(9, 50, 117);
  doc.text('A. DAFTAR TUGAS KONTROL KERJA YANG DITUGASKAN', marginX, y);

  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: marginX, right: marginX, bottom: 18 },
    head: [['No', 'Nama Kontrol Kerja', 'Jadwal & Jam', 'Terhubung KPI', 'Pengisian']],
    body:
      params.templates.length === 0
        ? [['-', 'Tidak ada template kontrol kerja', '-', '-', '-']]
        : params.templates.map((t, idx) => {
            const count = params.logs.filter((l) => l.templateId === t.id).length;
            return [
              String(idx + 1),
              t.nama,
              `${formatKontrolScheduleSummary(t)}\n${t.jamMulai}–${t.jamAkhir} WIB`,
              getTplKpiLabel(t),
              `${count} kali`,
            ];
          }),
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: [17, 24, 39],
      lineColor: [203, 213, 225],
      lineWidth: 0.22,
      valign: 'top',
    },
    headStyles: { fillColor: [9, 50, 117], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 50, fontStyle: 'bold' },
      2: { cellWidth: 38 },
      3: { cellWidth: 63 },
      4: { cellWidth: contentW - 160, halign: 'center', fontStyle: 'bold' },
    },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 25) + 6;
  if (y > pageH - 35) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(9, 50, 117);
  doc.text(`B. RINCIAN LENGKAP PELAKSANAAN KONTROL KERJA (${params.logs.length} PENGISIAN)`, marginX, y);

  if (params.logs.length === 0) {
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(107, 114, 128);
    doc.text('Belum ada pengisian kontrol kerja pada periode ini.', marginX, y);
  } else {
    y += 3.5;
    for (let li = 0; li < params.logs.length; li++) {
      const l = params.logs[li];
      const tpl = tplById.get(l.templateId);
      if (y > pageH - 48) {
        doc.addPage();
        y = 18;
      }

      const logHeaderTitle = `${li + 1}. ${tpl?.nama || l.templateId} — ${formatTanggalID(l.tanggal)} (${l.periodKey})`;
      const logMeta = [
        `Status: ${l.status}${l.isTerlambat ? ' (Terlambat)' : ' (Tepat Waktu)'}`,
        `Submit: ${l.submittedAt || '-'}`,
        `Capaian: ${l.completedItems}/${l.totalItems} (${l.persentase}%)`,
        `KPI: ${getTplKpiLabel(tpl)}`,
      ].join(' · ');

      doc.setFillColor(239, 246, 255);
      doc.setDrawColor(191, 219, 254);
      doc.roundedRect(marginX, y, contentW, 12.5, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(9, 50, 117);
      doc.text(logHeaderTitle, marginX + 3, y + 4.8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(55, 65, 81);
      doc.text(doc.splitTextToSize(logMeta, contentW - 6)[0] || logMeta, marginX + 3, y + 9.5);

      const checklistSource = tpl?.checklist || l.checkedItems.map((_, idx) => `Kegiatan ${idx + 1}`);
      const parsedLogTpl = parseKontrolTemplateChecklist(checklistSource);
      if (parsedLogTpl.templateMode === 'table' && parsedLogTpl.table) {
        const tbl = parsedLogTpl.table;
        autoTable(doc, {
          startY: y + 13.5,
          margin: { left: marginX, right: marginX, bottom: 18 },
          head: [['No', ...tbl.columns.map((c) => c.label)]],
          body: tbl.rows.map((r, rIdx) => {
            const rowRes = parseTableRowResponse(l.itemNotes?.[rIdx]);
            return [
              String(rIdx + 1),
              ...tbl.columns.map((c) => formatTableCellSummary(c, rowRes[c.id], r.cells[c.id])),
            ];
          }),
          foot: [
            [
              {
                content: `Catatan Umum: ${l.catatan || '-'}${l.dokumentasiUrl ? `\nDokumentasi: ${l.dokumentasiUrl}` : ''}`,
                colSpan: tbl.columns.length + 1,
                styles: { fontStyle: 'normal', textColor: [31, 41, 55] },
              },
            ],
          ],
          showFoot: 'lastPage',
          theme: 'grid',
          styles: {
            fontSize: 7.2,
            cellPadding: 1.8,
            textColor: [17, 24, 39],
            lineColor: [203, 213, 225],
            lineWidth: 0.2,
            valign: 'top',
          },
          headStyles: { fillColor: [30, 75, 148], textColor: 255, fontStyle: 'bold' },
          footStyles: { fillColor: [248, 250, 252] },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          columnStyles: { 0: { cellWidth: 9, halign: 'center' } },
        });
      } else {
        autoTable(doc, {
          startY: y + 13.5,
          margin: { left: marginX, right: marginX, bottom: 18 },
          head: [['No', 'Kegiatan & Sub-Rincian', 'Hasil Checklist', 'Catatan Item']],
          body: checklistSource.map((raw, idx) => {
            const row = formatChecklistResultForLog(raw, l, idx);
            return [String(idx + 1), row.titleAndSubs, row.resultText, row.noteText];
          }),
          foot: [
            [
              {
                content: `Catatan Umum: ${l.catatan || '-'}${l.dokumentasiUrl ? `\nDokumentasi: ${l.dokumentasiUrl}` : ''}`,
                colSpan: 4,
                styles: { fontStyle: 'normal', textColor: [31, 41, 55] },
              },
            ],
          ],
          showFoot: 'lastPage',
          theme: 'grid',
          styles: {
            fontSize: 7.2,
            cellPadding: 1.8,
            textColor: [17, 24, 39],
            lineColor: [203, 213, 225],
            lineWidth: 0.2,
            valign: 'top',
          },
          headStyles: { fillColor: [30, 75, 148], textColor: 255, fontStyle: 'bold' },
          footStyles: { fillColor: [248, 250, 252] },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          columnStyles: {
            0: { cellWidth: 9, halign: 'center' },
            1: { cellWidth: 88 },
            2: { cellWidth: 34, halign: 'center', fontStyle: 'bold' },
            3: { cellWidth: contentW - 131 },
          },
        });
      }

      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 30) + 5;
    }
  }

  addPdfPageFooters(doc, `${params.schoolName || 'APP PEGAWAI'} · Rekap Kontrol Kerja — ${params.staff.namaLengkap}`);
  const safeName = (params.staff.namaLengkap || 'Pegawai').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safePeriod = params.periodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`Rekap_Kontrol_Kerja_${safeName}_${safePeriod}.pdf`);
}

