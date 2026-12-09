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
import { formatRibuan, formatRupiah, formatTanggalID, formatTanggalRentangID, getJakartaDateParts, NAMA_BULAN } from './utils';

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
    styles: { fontSize: 5.2, cellPadding: 0.8, halign: 'center', valign: 'top' },
    columnStyles: {
      0: { cellWidth: 6 },
      1: { cellWidth: 34, halign: 'left', fontSize: 6.5 },
    },
    headStyles: { fillColor: [10, 58, 130], textColor: 255, fontSize: 6.2 },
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
    `${formatTanggalRentangID(activity.tanggal, activity.tanggalSelesai)} · ${activity.jamMulai}-${activity.jamSelesai}`
  );

  doc.setFontSize(9.5);
  doc.text(`Lokasi: ${activity.lokasi}   |   Tahun Ajaran: ${activity.tahunAjaran}`, 14, 31);

  const actionMap = new Map(actions.map((a) => [a.staffId, a]));

  autoTable(doc, {
    startY: 36,
    head: [['No', 'Nama Pegawai', 'Jenis Pegawai', 'Status', 'Keterangan / Saran', 'Tanda Tangan']],
    body: targetStaff.map((s, i) => {
      const act = actionMap.get(s.id);
      const sigUrl =
        act?.tipeAksi === 'TTD' ? act.signatureDataUrl || act.signatureStoragePath || '' : '';
      const baseKet = act
        ? act.tipeAksi === 'IZIN'
          ? `${act.alasanIzin || '-'} (${act.actedAt})`
          : `TTD (${act.actedAt})`
        : '-';
      const ketWithSaran = act?.saran ? `${baseKet}\nSaran: ${act.saran}` : baseKet;
      return [
        String(i + 1),
        s.namaLengkap,
        s.jenisPegawai,
        act ? act.tipeAksi : 'BELUM',
        ketWithSaran,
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
      head: [['No', 'Indikator Kinerja (KPI) & Sasaran', 'Target', 'Realisasi', 'Bobot', 'Skor', 'Nilai', 'Status & Catatan']],
      body: bundle.kpis.map((k, idx) => [
        String(idx + 1),
        `${k.namaKpi}\n${k.sasaran}`,
        `${k.targetNilai} ${k.satuanTarget}`,
        k.realisasi || '-',
        `${k.bobot}%`,
        k.skor !== null ? String(k.skor) : '-',
        String(k.nilaiTertimbang),
        `${k.statusPenilaian}${k.catatanPenilai ? `\n${k.catatanPenilai}` : ''}`,
      ]),
      foot: [[
        { content: 'TOTAL CAPAIAN KPI', colSpan: 4, styles: { halign: 'right' } },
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
        0: { cellWidth: 8, halign: 'center' },
        1: { cellWidth: 46 },
        2: { cellWidth: 18 },
        3: { cellWidth: 26 },
        4: { cellWidth: 13, halign: 'right' },
        5: { cellWidth: 12, halign: 'right', fontStyle: 'bold' },
        6: { cellWidth: 14, halign: 'right', fontStyle: 'bold', textColor: [9, 50, 117] },
        7: { cellWidth: 45 },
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
        '4. Rencana Anggaran Biaya (RAB)',
        `${bundle.rab.totalPengajuan} item · Total Diajukan: ${formatRupiah(bundle.rab.totalBiayaDiajukan)}`,
        { content: `Disetujui ${formatRupiah(bundle.rab.totalBiayaDisetujui)}`, styles: { textColor: [4, 120, 87] } },
      ],
      [
        '5. Rekap Kehadiran (Absensi)',
        `Hari Kerja: ${bundle.kehadiran.hariKerja} · Hadir: ${bundle.kehadiran.hadir} (TW: ${bundle.kehadiran.tepatWaktu}, Telat: ${bundle.kehadiran.terlambat}) · Izin/Sakit/Cuti: ${bundle.kehadiran.izin}/${bundle.kehadiran.sakit}/${bundle.kehadiran.cuti} · Alpa: ${bundle.kehadiran.tanpaKeterangan}`,
        { content: hadirPct, styles: { textColor: [9, 50, 117] } },
      ],
      [
        '6. Keaktifan Mengikuti Kegiatan',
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

