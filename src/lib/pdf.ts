import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Activity,
  ActivityAction,
  CutiRequest,
  IzinRequest,
  PayrollRecord,
  PayrollSignature,
  RapotBundle,
  StaffDirectoryEntry,
  StaffProfile,
} from '../types/app';
import { formatRibuan, formatRupiah, formatTanggalID, getJakartaDateParts, NAMA_BULAN } from './utils';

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

  const dayHeaders = params.dates.map((d) => d.slice(8, 10));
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
    styles: { fontSize: 6.5, cellPadding: 1.2, halign: 'center' },
    columnStyles: {
      0: { cellWidth: 7 },
      1: { cellWidth: 36, halign: 'left' },
    },
    headStyles: { fillColor: [10, 58, 130], textColor: 255 },
    margin: { left: 8, right: 8 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 180;
  doc.setFontSize(8);
  doc.text('Keterangan: H = Tepat Waktu | T = Terlambat | I = Izin | C = Cuti | A = Alpa | - = Libur', 10, finalY + 7);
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

function drawPengesahanColumn(
  doc: jsPDF,
  centerX: number,
  y: number,
  roleLabel: string,
  timestamp: string,
  personName: string,
  niy: string
) {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text(roleLabel, centerX, y, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(75, 85, 99);
  doc.text(timestamp || '-', centerX, y + 4.8, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(9, 50, 117);
  const safeName = personName || '-';
  doc.text(safeName, centerX, y + 10.5, { align: 'center' });
  const textW = Math.min(54, Math.max(24, doc.getTextWidth(safeName)));
  doc.setDrawColor(9, 50, 117);
  doc.setLineWidth(0.3);
  doc.line(centerX - textW / 2, y + 11.4, centerX + textW / 2, y + 11.4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(75, 85, 99);
  doc.text(`NIY : ${niy || '-'}`, centerX, y + 15.8, { align: 'center' });
}

export function downloadSuratIzinPdf(
  schoolName: string,
  izin: IzinRequest,
  directory?: Array<StaffDirectoryEntry | StaffProfile>,
  currentStaff?: StaffProfile
) {
  if (izin.status !== 'DISETUJUI') {
    throw new Error('PDF izin hanya dapat diunduh setelah disetujui administrator.');
  }
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentW = pageW - marginX * 2;

  addHeader(doc, schoolName, 'FORM PENGAJUAN IZIN', 'Dokumen resmi pengajuan izin pegawai');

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

  // ID Pengajuan box
  let y = 29;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, y, contentW, 9, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(9, 50, 117);
  doc.text('ID Pengajuan :', marginX + 3, y + 5.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(31, 41, 55);
  doc.text(izin.id, marginX + 52, y + 5.8);

  const sectionRows = new Set([0, 4]);
  const statusRowIndex = 11;

  autoTable(doc, {
    startY: y + 12,
    margin: { left: marginX, right: marginX },
    body: [
      [{ content: 'DATA PEGAWAI', colSpan: 2 }],
      ['Nama Pegawai :', applicantName],
      ['NIY :', applicantNiy],
      ['Jabatan :', applicantJabatan],
      [{ content: 'DATA IZIN', colSpan: 2 }],
      ['Jenis Izin :', izin.jenisIzin],
      ['Tanggal Izin :', formatTanggalID(izin.tanggal)],
      ['Keterangan / Alasan :', izin.alasan || '-'],
      ['Pelimpahan Tugas :', izin.penggantiNama || '-'],
      ['NIY :', penggantiNiy],
      ['Tugas Pelimpahan :', izin.tugasDilimpahkan || '-'],
      ['Status :', izin.status],
    ],
    theme: 'grid',
    styles: {
      fontSize: 9,
      cellPadding: 2.6,
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      textColor: [31, 41, 55],
    },
    columnStyles: {
      0: { cellWidth: 50, fontStyle: 'bold', textColor: [55, 65, 81] },
    },
    didParseCell: (data) => {
      if (sectionRows.has(data.row.index)) {
        data.cell.styles.fillColor = [239, 246, 255];
        data.cell.styles.textColor = [9, 50, 117];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fontSize = 9;
      }
      if (data.row.index === statusRowIndex && data.column.index === 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor = [5, 150, 105];
      }
    },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 140) + 5;
  if (y > 240) {
    doc.addPage();
    y = 20;
  }

  // Pernyataan box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, contentW, 14, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(9, 50, 117);
  doc.text('Pernyataan :', marginX + 3, y + 5.2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(31, 41, 55);
  doc.text('Saya mengisi form izin dengan jujur dan bertanggungjawab.', marginX + 3, y + 10.5);

  // Pengesahan
  y += 22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(9, 50, 117);
  doc.text('Pengesahan', marginX, y);

  y += 7;
  drawPengesahanColumn(
    doc,
    marginX + contentW * 0.25,
    y,
    'Diajukan',
    formatJakartaDateTime(izin.createdAt),
    applicantName,
    applicantNiy
  );
  drawPengesahanColumn(
    doc,
    marginX + contentW * 0.75,
    y,
    'Disetujui Admin / Kepegawaian',
    formatJakartaDateTime(izin.reviewedAt),
    adminName,
    adminNiy
  );

  doc.save(`Form_Izin_${applicantName.replace(/\s+/g, '_')}_${izin.tanggal}.pdf`);
}

export function downloadSuratCutiPdf(
  schoolName: string,
  cuti: CutiRequest,
  directory?: Array<StaffDirectoryEntry | StaffProfile>,
  currentStaff?: StaffProfile
) {
  if (cuti.statusAkhir !== 'DISETUJUI' || cuti.statusAdmin !== 'DISETUJUI' || cuti.statusKepalaUnit !== 'DISETUJUI') {
    throw new Error('PDF cuti hanya dapat diunduh setelah persetujuan Administrator dan Kepala Unit lengkap.');
  }
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentW = pageW - marginX * 2;

  addHeader(doc, schoolName, 'FORM PENGAJUAN CUTI', 'Dokumen resmi pengajuan cuti pegawai');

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

  // ID Pengajuan box
  let y = 29;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, y, contentW, 9, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(9, 50, 117);
  doc.text('ID Pengajuan :', marginX + 3, y + 5.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(31, 41, 55);
  doc.text(cuti.id, marginX + 52, y + 5.8);

  const sectionRows = new Set([0, 4]);
  const statusRowIndex = 13;

  autoTable(doc, {
    startY: y + 12,
    margin: { left: marginX, right: marginX },
    body: [
      [{ content: 'DATA PEGAWAI', colSpan: 2 }],
      ['Nama Pegawai :', applicantName],
      ['NIY :', applicantNiy],
      ['Jabatan :', applicantJabatan],
      [{ content: 'DATA CUTI', colSpan: 2 }],
      ['Jenis Cuti :', cuti.jenisCuti],
      ['Tanggal Mulai Cuti :', formatTanggalID(cuti.tanggalMulai)],
      ['Tanggal Berakhir Cuti :', formatTanggalID(cuti.tanggalBerakhir)],
      ['Lama Cuti :', `${cuti.jumlahHari} hari`],
      ['Keterangan / Alasan :', cuti.alasan || '-'],
      ['Pelimpahan Tugas :', cuti.penggantiNama || '-'],
      ['NIY :', penggantiNiy],
      ['Tugas Pelimpahan :', cuti.tugasDilimpahkan || '-'],
      ['Status :', cuti.statusAkhir],
    ],
    theme: 'grid',
    styles: {
      fontSize: 9,
      cellPadding: 2.6,
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      textColor: [31, 41, 55],
    },
    columnStyles: {
      0: { cellWidth: 50, fontStyle: 'bold', textColor: [55, 65, 81] },
    },
    didParseCell: (data) => {
      if (sectionRows.has(data.row.index)) {
        data.cell.styles.fillColor = [239, 246, 255];
        data.cell.styles.textColor = [9, 50, 117];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fontSize = 9;
      }
      if (data.row.index === statusRowIndex && data.column.index === 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor = [5, 150, 105];
      }
    },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 160) + 5;
  if (y > 240) {
    doc.addPage();
    y = 20;
  }

  // Pernyataan box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, contentW, 14, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(9, 50, 117);
  doc.text('Pernyataan :', marginX + 3, y + 5.2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(31, 41, 55);
  doc.text('Saya mengisi form cuti dengan jujur dan bertanggungjawab.', marginX + 3, y + 10.5);

  // Pengesahan (3 columns)
  y += 22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(9, 50, 117);
  doc.text('Pengesahan', marginX, y);

  y += 7;
  drawPengesahanColumn(
    doc,
    marginX + contentW * 0.165,
    y,
    'Diajukan',
    formatJakartaDateTime(cuti.createdAt),
    applicantName,
    applicantNiy
  );
  drawPengesahanColumn(
    doc,
    marginX + contentW * 0.5,
    y,
    'Disetujui Admin / Kepegawaian',
    formatJakartaDateTime(cuti.adminReviewedAt),
    adminName,
    adminNiy
  );
  drawPengesahanColumn(
    doc,
    marginX + contentW * 0.835,
    y,
    'Disetujui Kepala Unit',
    formatJakartaDateTime(cuti.kepalaUnitReviewedAt),
    kepalaUnitName,
    kepalaUnitNiy
  );

  doc.save(`Form_Cuti_${applicantName.replace(/\s+/g, '_')}_${cuti.tanggalMulai}.pdf`);
}

export function downloadPayrollRecapPdf(schoolName: string, bulan: number, tahun: number, rows: PayrollRecord[]) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const bulanNama = NAMA_BULAN[bulan - 1] || '';
  addHeader(doc, schoolName, `LAPORAN PENGGAJIAN — ${bulanNama.toUpperCase()} ${tahun}`, `Total ${rows.length} Pegawai`);

  autoTable(doc, {
    startY: 30,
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

export function downloadPayrollPembayaranPdf(schoolName: string, bulan: number, tahun: number, rows: PayrollRecord[]) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const bulanNama = NAMA_BULAN[bulan - 1] || '';
  addHeader(
    doc,
    schoolName,
    `DAFTAR PEMBAYARAN MUKAFAAH — ${bulanNama.toUpperCase()} ${tahun}`,
    `Total ${rows.length} Pegawai`
  );

  autoTable(doc, {
    startY: 30,
    head: [['Periode', 'Nama', 'Email', 'H', 'TW', 'Total gaji', 'Rekening']],
    body: rows.map((r) => {
      const periodeStr = r.periodeLabel.toLowerCase().startsWith('mukafaah')
        ? r.periodeLabel
        : `Mukafaah ${r.periodeLabel}`;
      const rekeningStr = `${r.namaBank || ''} ${r.noRekening || ''}`.trim() || '-';
      return [
        periodeStr,
        r.nama,
        r.email || '-',
        String(r.jumlahHadir ?? 0),
        String(r.jumlahTepatWaktu ?? 0),
        formatRupiah(r.totalMukafaah),
        rekeningStr,
      ];
    }),
    styles: { fontSize: 8.5, cellPadding: 2 },
    headStyles: { fillColor: [10, 58, 130], textColor: 255 },
    columnStyles: {
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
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

async function fetchImageAsDataUrl(url: string): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG' } | null> {
  if (!url) return null;
  if (url.startsWith('data:image/')) {
    const format = url.startsWith('data:image/jpeg') || url.startsWith('data:image/jpg') ? 'JPEG' : 'PNG';
    return { dataUrl: url, format };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(url, { signal: controller.signal });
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
      const pngUrl = await new Promise<string>((resolve) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.width || 120;
          canvas.height = img.height || 120;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve('');
            return;
          }
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = () => resolve('');
        img.src = dataUrl;
      });
      return pngUrl ? { dataUrl: pngUrl, format: 'PNG' } : null;
    }
    const format = mime.includes('jpeg') || mime.includes('jpg') ? 'JPEG' : 'PNG';
    return { dataUrl, format };
  } catch {
    return null;
  }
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

  doc.setTextColor(9, 50, 117);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('SLIP GAJI', pageW / 2, 19, { align: 'center' });

  doc.setTextColor(75, 85, 99);
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(11);
  doc.text(`Bulan ${payroll.periodeLabel}`, pageW / 2, 25.5, { align: 'center' });

  doc.setDrawColor(219, 234, 254);
  doc.setLineWidth(0.6);
  doc.line(marginX, 30, pageW - marginX, 30);

  // Box 1: Identitas & Kehadiran
  let y = 34;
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
  if (signature?.signatureDataUrl && signature.signatureDataUrl.startsWith('data:image/')) {
    const sigY = y + box3H + 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(107, 114, 128);
    doc.text('Tanda Tangan Penerima', marginX, sigY);
    try {
      doc.addImage(signature.signatureDataUrl, 'PNG', marginX, sigY + 2, 42, 16);
    } catch {
      // ignore invalid image
    }
    doc.setFontSize(7.5);
    doc.text(`${payroll.nama} · ${signature.signedAt}`, marginX, sigY + 21);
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

export function downloadActivityReportPdf(
  schoolName: string,
  activity: Activity,
  targetStaff: StaffProfile[],
  actions: ActivityAction[]
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  addHeader(
    doc,
    schoolName,
    `LAPORAN KEGIATAN: ${activity.namaKegiatan}`,
    `${formatTanggalID(activity.tanggal)} · ${activity.jamMulai}-${activity.jamSelesai}`
  );

  doc.setFontSize(9.5);
  doc.text(`Lokasi: ${activity.lokasi}   |   Tahun Ajaran: ${activity.tahunAjaran}`, 14, 31);

  const actionMap = new Map(actions.map((a) => [a.staffId, a]));

  autoTable(doc, {
    startY: 36,
    head: [['No', 'Nama Pegawai', 'Jenis Pegawai', 'Status', 'Keterangan / Waktu', 'Tanda Tangan']],
    body: targetStaff.map((s, i) => {
      const act = actionMap.get(s.id);
      const sigUrl =
        act?.tipeAksi === 'TTD' ? act.signatureDataUrl || act.signatureStoragePath || '' : '';
      return [
        String(i + 1),
        s.namaLengkap,
        s.jenisPegawai,
        act ? act.tipeAksi : 'BELUM',
        act ? (act.tipeAksi === 'IZIN' ? `${act.alasanIzin || '-'} (${act.actedAt})` : `TTD (${act.actedAt})`) : '-',
        sigUrl && sigUrl.startsWith('data:image/') ? '' : '-',
      ];
    }),
    styles: { fontSize: 8.5 },
    bodyStyles: { minCellHeight: 14, valign: 'middle' },
    columnStyles: {
      0: { cellWidth: 10 },
      5: { cellWidth: 34, halign: 'center' },
    },
    headStyles: { fillColor: [10, 58, 130], textColor: 255 },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 5) {
        const s = targetStaff[data.row.index];
        const act = s ? actionMap.get(s.id) : undefined;
        const sigUrl =
          act?.tipeAksi === 'TTD' ? act.signatureDataUrl || act.signatureStoragePath || '' : '';
        if (sigUrl && sigUrl.startsWith('data:image/')) {
          try {
            const format = sigUrl.includes('image/jpeg') ? 'JPEG' : 'PNG';
            const pad = 1.5;
            const maxW = Math.max(4, data.cell.width - pad * 2);
            const maxH = Math.max(4, data.cell.height - pad * 2);
            const imgW = Math.min(maxW, 28);
            const imgH = Math.min(maxH, 11);
            const x = data.cell.x + (data.cell.width - imgW) / 2;
            const y = data.cell.y + (data.cell.height - imgH) / 2;
            doc.addImage(sigUrl, format, x, y, imgW, imgH);
          } catch {
            // ignore invalid signature image
          }
        }
      }
    },
  });

  doc.save(`Laporan_Kegiatan_${activity.namaKegiatan.replace(/\s+/g, '_')}.pdf`);
}

function getPdfPredikatLabel(score: number): string {
  if (score >= 90) return 'A (Sangat Baik)';
  if (score >= 75) return 'B (Baik)';
  if (score >= 60) return 'C (Cukup)';
  return 'D (Perlu Pembinaan)';
}

export function downloadRapotKinerjaPdf(schoolName: string, bundle: RapotBundle) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const ev = bundle.evaluation;
  const predikatLabel = getPdfPredikatLabel(bundle.kpiNilaiAkhir);
  addHeader(
    doc,
    schoolName,
    `RAPOT EVALUASI KINERJA PEGAWAI — ${ev.periodeLabel.toUpperCase()}`,
    ev.isFinalized ? `FINAL · ${ev.finalizedAt}` : `DRAFT (${ev.statusEvaluasi})`
  );

  let y = 30;
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text('A. IDENTITAS PEGAWAI & PREDIKAT KINERJA', 14, y);
  autoTable(doc, {
    startY: y + 2,
    body: [
      ['Nama Pegawai', bundle.staff.namaLengkap, 'Jabatan', bundle.staff.jabatan],
      ['NIY / Unit Kerja', `${bundle.staff.niy || '-'} / ${bundle.staff.jenisPegawai}`, 'Periode Penilaian', `${ev.jenisPeriode} · ${ev.periodeLabel}`],
      [
        'Rentang Data',
        `${formatTanggalID(ev.startDate)} s/d ${formatTanggalID(ev.endDate)}`,
        'Nilai Akhir / Predikat',
        `${bundle.kpiNilaiAkhir} — ${predikatLabel}`,
      ],
      [
        'Evaluator',
        ev.evaluatorName || '-',
        'Status Rapot',
        ev.isFinalized ? `Final (${ev.finalizedBy})` : ev.statusEvaluasi,
      ],
    ],
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 34 }, 2: { fontStyle: 'bold', cellWidth: 38 } },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 65) + 6;
  doc.setFont('helvetica', 'bold');
  doc.text(`B. CAPAIAN INDIKATOR KINERJA UTAMA (KPI) — Bobot ${bundle.kpiTotalBobot}%`, 14, y);

  const kpiRows =
    bundle.kpis.length === 0
      ? [['-', 'Belum ada KPI ditetapkan', '-', '-', '-', '-', '-', '-']]
      : [
          ...bundle.kpis.map((k, idx) => [
            String(idx + 1),
            `${k.namaKpi}\n(${k.sasaran})`,
            `${k.targetNilai} ${k.satuanTarget}`,
            k.realisasi || '-',
            `${k.bobot}%`,
            k.skor !== null ? String(k.skor) : '-',
            String(k.nilaiTertimbang),
            `${k.statusPenilaian}${k.catatanPenilai ? ` — ${k.catatanPenilai}` : ''}`,
          ]),
          ['', 'TOTAL CAPAIAN KPI', '', '', `${bundle.kpiTotalBobot}%`, '-', String(bundle.kpiNilaiAkhir), predikatLabel],
        ];

  autoTable(doc, {
    startY: y + 2,
    head: [['No', 'Indikator Kinerja (KPI) & Sasaran', 'Target', 'Realisasi', 'Bobot', 'Skor', 'Nilai', 'Status & Catatan']],
    body: kpiRows,
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 1.8 },
    headStyles: { fillColor: [10, 58, 130], textColor: 255 },
    columnStyles: { 0: { cellWidth: 8, halign: 'center' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 120) + 6;
  if (y > 235) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.text('C. RINGKASAN ASPEK KINERJA PENDUKUNG', 14, y);
  const hadirPct =
    bundle.kehadiran.hariKerja > 0
      ? `${Math.round((bundle.kehadiran.hadir / bundle.kehadiran.hariKerja) * 100)}% Hadir`
      : `${bundle.kehadiran.hadir} Hadir`;
  autoTable(doc, {
    startY: y + 2,
    head: [['Aspek Kinerja', 'Capaian & Rincian', 'Ringkasan']],
    body: [
      [
        '1. Kontrol Kerja Rutin',
        `Selesai: ${bundle.kontrolKerja.selesai}/${bundle.kontrolKerja.totalTugas} · Belum: ${bundle.kontrolKerja.belumSelesai} · Terlambat: ${bundle.kontrolKerja.terlambat}x`,
        `${bundle.kontrolKerja.persentase}% Selesai`,
      ],
      [
        '2. Program Kerja',
        `Disetujui: ${bundle.programKerja.disetujui}/${bundle.programKerja.total} program · Belum LPJ: ${bundle.programKerja.belumTerlaksana}`,
        `${bundle.programKerja.disetujui}/${bundle.programKerja.total} Disetujui`,
      ],
      [
        '3. LPJ Kegiatan',
        `LPJ Disetujui: ${bundle.lpj.disetujui} dari ${bundle.lpj.total} laporan`,
        `${bundle.lpj.disetujui}/${bundle.lpj.total} Disetujui`,
      ],
      [
        '4. Pengajuan RAB',
        `${bundle.rab.totalPengajuan} item · Total Diajukan: ${formatRupiah(bundle.rab.totalBiayaDiajukan)}`,
        `Disetujui ${formatRupiah(bundle.rab.totalBiayaDisetujui)}`,
      ],
      [
        '5. Rekap Kehadiran',
        `Hari Kerja: ${bundle.kehadiran.hariKerja} · Hadir: ${bundle.kehadiran.hadir} (TW: ${bundle.kehadiran.tepatWaktu}, Telat: ${bundle.kehadiran.terlambat}) · I/S/C: ${bundle.kehadiran.izin}/${bundle.kehadiran.sakit}/${bundle.kehadiran.cuti} · Alpa: ${bundle.kehadiran.tanpaKeterangan}`,
        hadirPct,
      ],
    ],
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [241, 245, 249], textColor: [31, 41, 55] },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 42 }, 2: { fontStyle: 'bold', cellWidth: 34, halign: 'right' } },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 180) + 6;
  if (y > 225) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.text('D. CATATAN EVALUASI & REKOMENDASI TINDAK LANJUT', 14, y);
  autoTable(doc, {
    startY: y + 2,
    body: [
      ['Kelebihan / Capaian Pegawai', ev.kelebihan || '-'],
      ['Hal yang Perlu Ditingkatkan', ev.perluDitingkatkan || '-'],
      ['Catatan Evaluator', ev.catatanEvaluator || '-'],
      ['Rekomendasi Tindak Lanjut', ev.rekomendasi || '-'],
    ],
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 50 } },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 230) + 10;
  if (y > 258) {
    doc.addPage();
    y = 24;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Pegawai yang Dinilai,', 46, y, { align: 'center' });
  doc.text('Evaluator / Pimpinan,', 160, y, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text(bundle.staff.namaLengkap, 46, y + 20, { align: 'center' });
  doc.text(ev.evaluatorName || ev.finalizedBy || '________________________', 160, y + 20, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(bundle.staff.jabatan, 46, y + 24, { align: 'center' });
  doc.text(schoolName, 160, y + 24, { align: 'center' });

  doc.save(`Rapot_Kinerja_${bundle.staff.namaLengkap.replace(/\s+/g, '_')}_${ev.periodeKey}.pdf`);
}

