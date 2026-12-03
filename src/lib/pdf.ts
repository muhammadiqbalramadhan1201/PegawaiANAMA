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
  StaffProfile,
} from '../types/app';
import { formatRupiah, formatTanggalID, NAMA_BULAN } from './utils';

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

export function downloadSuratIzinPdf(schoolName: string, izin: IzinRequest) {
  if (izin.status !== 'DISETUJUI') {
    throw new Error('PDF izin hanya dapat diunduh setelah disetujui administrator.');
  }
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  addHeader(doc, schoolName, 'SURAT KETERANGAN IZIN TIDAK MASUK', 'Status: DISETUJUI');

  let y = 36;
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('DETAIL PENGAJUAN IZIN', 14, y);
  y += 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const rows = [
    ['Nama Pegawai', izin.nama],
    ['Email', izin.email || '-'],
    ['Nomor WhatsApp', izin.noWa || '-'],
    ['Tanggal Izin', formatTanggalID(izin.tanggal)],
    ['Jenis Izin', izin.jenisIzin],
    ['Alasan / Keterangan', izin.alasan],
    ['Pegawai Pengganti', izin.penggantiNama],
    ['Tugas yang Dilimpahkan', izin.tugasDilimpahkan],
    ['Status Persetujuan', izin.status],
    ['Disetujui Oleh', izin.reviewedBy || 'Administrator'],
    ['Catatan Admin', izin.catatanAdmin || '-'],
  ];

  autoTable(doc, {
    startY: y,
    body: rows,
    theme: 'grid',
    styles: { fontSize: 9.5, cellPadding: 3 },
    columnStyles: { 0: { cellWidth: 55, fontStyle: 'bold' } },
  });

  doc.save(`Surat_Izin_${izin.nama.replace(/\s+/g, '_')}_${izin.tanggal}.pdf`);
}

export function downloadSuratCutiPdf(schoolName: string, cuti: CutiRequest) {
  if (cuti.statusAkhir !== 'DISETUJUI' || cuti.statusAdmin !== 'DISETUJUI' || cuti.statusKepalaUnit !== 'DISETUJUI') {
    throw new Error('PDF cuti hanya dapat diunduh setelah persetujuan Administrator dan Kepala Unit lengkap.');
  }
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  addHeader(doc, schoolName, 'SURAT PERSETUJUAN CUTI PEGAWAI', 'Persetujuan Lengkap');

  autoTable(doc, {
    startY: 34,
    body: [
      ['Nama Pegawai', cuti.nama],
      ['Jenis Cuti', cuti.jenisCuti],
      ['Periode Cuti', `${formatTanggalID(cuti.tanggalMulai)} s/d ${formatTanggalID(cuti.tanggalBerakhir)}`],
      ['Jumlah Hari Kerja', `${cuti.jumlahHari} hari`],
      ['Alasan Cuti', cuti.alasan],
      ['Pegawai Pengganti', `${cuti.penggantiNama} (NIY: ${cuti.penggantiNiy || '-'} / ${cuti.penggantiJabatan || '-'})`],
      ['Tugas Dilimpahkan', cuti.tugasDilimpahkan],
      ['Tahap 1 — Administrator', `${cuti.statusAdmin} (${cuti.adminReviewedBy || 'Admin'})`],
      ['Tahap 2 — Kepala Unit', `${cuti.statusKepalaUnit} (${cuti.kepalaUnitNama})`],
      ['Status Akhir', cuti.statusAkhir],
    ],
    theme: 'grid',
    styles: { fontSize: 9.5, cellPadding: 3 },
    columnStyles: { 0: { cellWidth: 60, fontStyle: 'bold' } },
  });

  doc.save(`Surat_Cuti_${cuti.nama.replace(/\s+/g, '_')}_${cuti.tanggalMulai}.pdf`);
}

export function downloadPayrollRecapPdf(schoolName: string, bulan: number, tahun: number, rows: PayrollRecord[]) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const bulanNama = NAMA_BULAN[bulan - 1] || '';
  addHeader(doc, schoolName, `LAPORAN PENGGAJIAN — ${bulanNama.toUpperCase()} ${tahun}`, `Total ${rows.length} Pegawai`);

  autoTable(doc, {
    startY: 30,
    head: [[
      'No', 'Nama', 'Jabatan', 'H', 'TW', 'Gaji Pokok',
      'T. Hadir', 'T. Pend', 'T. Jabatan', 'Freelance',
      'Kasbon', 'Lembur', 'Non Tunai', 'Total Mukafaah', 'Status'
    ]],
    body: rows.map((r, i) => [
      String(i + 1),
      r.nama,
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
    styles: { fontSize: 7, cellPadding: 1.5 },
    headStyles: { fillColor: [10, 58, 130], textColor: 255 },
    margin: { left: 8, right: 8 },
  });

  doc.save(`Laporan_Penggajian_${bulanNama}_${tahun}.pdf`);
}

export function downloadSlipGajiPdf(schoolName: string, payroll: PayrollRecord, signature?: PayrollSignature | null) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  addHeader(doc, schoolName, `SLIP MUKAFAAH PEGAWAI — ${payroll.periodeLabel}`, `TA ${payroll.tahunAjaran}`);

  autoTable(doc, {
    startY: 32,
    body: [
      ['Nama Pegawai', payroll.nama],
      ['Jabatan', payroll.jabatan || '-'],
      ['Periode', payroll.periodeLabel],
      ['Kehadiran / Tepat Waktu', `${payroll.jumlahHadir ?? 0} hari / ${payroll.jumlahTepatWaktu ?? 0} TW`],
      ['Gaji Pokok', formatRupiah(payroll.gajiPokok)],
      ['Tunjangan Kehadiran', formatRupiah(payroll.tunjanganKehadiran)],
      ['Tunjangan Pendidikan', formatRupiah(payroll.tunjanganPendidikan)],
      ['Tunjangan Jabatan', formatRupiah(payroll.tunjanganJabatan)],
      ['Pengajar Freelance', formatRupiah(payroll.pengajarFreelance)],
      ['Lembur', formatRupiah(payroll.lembur)],
      ['Potongan Kasbon', `-${formatRupiah(payroll.kasbon)}`],
      ['TOTAL MUKAFAAH DITERIMA', formatRupiah(payroll.totalMukafaah)],
      ['Fasilitas Non Tunai (Terpisah)', formatRupiah(payroll.fasilitasNonTunai)],
      ['Rekening Tujuan', `${payroll.namaBank || '-'} — ${payroll.noRekening || '-'}`],
      ['Status Tanda Tangan', payroll.isSigned ? `Sudah TTD (${payroll.signedAt || ''})` : 'Belum TTD'],
    ],
    theme: 'grid',
    styles: { fontSize: 9.5, cellPadding: 2.8 },
    columnStyles: { 0: { cellWidth: 65, fontStyle: 'bold' } },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 180;
  if (signature?.signatureDataUrl && signature.signatureDataUrl.startsWith('data:image/')) {
    doc.setFontSize(9);
    doc.text('Tanda Tangan Penerima:', 14, finalY + 10);
    doc.addImage(signature.signatureDataUrl, 'PNG', 14, finalY + 13, 55, 22);
    doc.setFontSize(8);
    doc.text(`${payroll.nama} · ${signature.signedAt}`, 14, finalY + 38);
  }

  doc.save(`Slip_Mukafaah_${payroll.nama.replace(/\s+/g, '_')}_${payroll.periodeLabel.replace(/\s+/g, '_')}.pdf`);
}

export function downloadTtdGajiRecapPdf(
  schoolName: string,
  tahunAjaran: string,
  rows: Array<{ payroll: PayrollRecord; signature?: PayrollSignature }>
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  addHeader(doc, schoolName, `REKAP TANDA TANGAN GAJI — TA ${tahunAjaran}`, `${rows.length} Data`);

  autoTable(doc, {
    startY: 30,
    head: [['No', 'Nama Pegawai', 'Periode', 'Total Mukafaah', 'Status TTD', 'Waktu TTD']],
    body: rows.map((r, i) => [
      String(i + 1),
      r.payroll.nama,
      r.payroll.periodeLabel,
      formatRupiah(r.payroll.totalMukafaah),
      r.payroll.isSigned ? 'Sudah TTD' : 'Belum TTD',
      r.signature?.signedAt || r.payroll.signedAt || '-',
    ]),
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [10, 58, 130], textColor: 255 },
  });

  doc.save(`Rekap_TTD_Gaji_${tahunAjaran.replace('/', '-')}.pdf`);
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
    head: [['No', 'Nama Pegawai', 'Jenis Pegawai', 'Status', 'Keterangan / Waktu']],
    body: targetStaff.map((s, i) => {
      const act = actionMap.get(s.id);
      return [
        String(i + 1),
        s.namaLengkap,
        s.jenisPegawai,
        act ? act.tipeAksi : 'BELUM',
        act ? (act.tipeAksi === 'IZIN' ? `${act.alasanIzin || '-'} (${act.actedAt})` : `TTD (${act.actedAt})`) : '-',
      ];
    }),
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [10, 58, 130], textColor: 255 },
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

