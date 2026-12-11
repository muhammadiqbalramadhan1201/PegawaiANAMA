import fs from 'fs';
import path from 'path';
import PptxGenJS from 'pptxgenjs';

const pptx = new PptxGenJS();
pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in
pptx.author = 'APP PEGAWAI';
pptx.company = 'APP PEGAWAI (PegawaiMAN)';
pptx.subject = 'Presentasi Penggunaan & Keunggulan APP PEGAWAI';
pptx.title = 'Presentasi APP PEGAWAI — Sistem Kepegawaian Modern';

const C = {
  navyDark: '062152',
  navy: '093275',
  blue: '1E56A0',
  blueLight: 'E8F0FE',
  skySoft: 'F0F6FF',
  teal: '0F766E',
  emerald: '059669',
  emeraldSoft: 'ECFDF5',
  amber: 'D97706',
  amberSoft: 'FFFBEB',
  red: 'DC2626',
  redSoft: 'FEF2F2',
  slate900: '0F172A',
  slate700: '334155',
  slate600: '475569',
  slate400: '94A3B8',
  border: 'CBD5E1',
  bgLight: 'F8FAFC',
  white: 'FFFFFF',
};

const FONT = 'Calibri';
const TOTAL_SLIDES = 12;

function addHeader(
  slide: PptxGenJS.Slide,
  tag: string,
  title: string,
  subtitle: string,
  slideNum: number
) {
  slide.background = { color: C.bgLight };

  // Top navy accent bar
  slide.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.1,
    fill: { color: C.navy },
    line: { color: C.navy },
  });

  // Tag pill
  slide.addShape(pptx.ShapeType.roundRect, {
    x: 0.65,
    y: 0.3,
    w: Math.max(1.8, tag.length * 0.1 + 0.5),
    h: 0.3,
    rectRadius: 0.08,
    fill: { color: C.blueLight },
    line: { color: C.blueLight },
  });
  slide.addText(tag.toUpperCase(), {
    x: 0.65,
    y: 0.31,
    w: Math.max(1.8, tag.length * 0.1 + 0.5),
    h: 0.28,
    fontFace: FONT,
    fontSize: 9.5,
    bold: true,
    color: C.navy,
    align: 'center',
    valign: 'middle',
  });

  // Main slide title
  slide.addText(title, {
    x: 0.65,
    y: 0.64,
    w: 11.8,
    h: 0.45,
    fontFace: FONT,
    fontSize: 23,
    bold: true,
    color: C.slate900,
    margin: 0,
  });

  // Subtitle
  slide.addText(subtitle, {
    x: 0.65,
    y: 1.09,
    w: 11.8,
    h: 0.3,
    fontFace: FONT,
    fontSize: 12,
    color: C.slate600,
    margin: 0,
  });

  // Thin divider
  slide.addShape(pptx.ShapeType.line, {
    x: 0.65,
    y: 1.46,
    w: 12.03,
    h: 0,
    line: { color: C.border, width: 1 },
  });

  // Footer
  slide.addShape(pptx.ShapeType.line, {
    x: 0.65,
    y: 7.05,
    w: 12.03,
    h: 0,
    line: { color: 'E2E8F0', width: 0.75 },
  });
  slide.addText('APP PEGAWAI  |  Sistem Administrasi Kepegawaian, Absensi GPS, Penggajian & Kinerja', {
    x: 0.65,
    y: 7.1,
    w: 9.5,
    h: 0.28,
    fontFace: FONT,
    fontSize: 9.5,
    color: C.slate400,
  });
  slide.addText(`Slide ${slideNum} / ${TOTAL_SLIDES}`, {
    x: 11.1,
    y: 7.1,
    w: 1.58,
    h: 0.28,
    fontFace: FONT,
    fontSize: 9.5,
    bold: true,
    color: C.navy,
    align: 'right',
  });
}

function addCard(
  slide: PptxGenJS.Slide,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    fill?: string;
    borderColor?: string;
    accentTop?: string;
    accentLeft?: string;
  }
) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x: opts.x,
    y: opts.y,
    w: opts.w,
    h: opts.h,
    rectRadius: 0.08,
    fill: { color: opts.fill || C.white },
    line: { color: opts.borderColor || C.border, width: 1 },
  });
  if (opts.accentTop) {
    slide.addShape(pptx.ShapeType.rect, {
      x: opts.x + 0.04,
      y: opts.y,
      w: opts.w - 0.08,
      h: 0.07,
      fill: { color: opts.accentTop },
      line: { color: opts.accentTop },
    });
  }
  if (opts.accentLeft) {
    slide.addShape(pptx.ShapeType.rect, {
      x: opts.x,
      y: opts.y + 0.05,
      w: 0.08,
      h: opts.h - 0.1,
      fill: { color: opts.accentLeft },
      line: { color: opts.accentLeft },
    });
  }
}

// ============================================================
// SLIDE 1: COVER
// ============================================================
{
  const s = pptx.addSlide();
  s.background = { color: C.navyDark };

  // Decorative background shapes
  s.addShape(pptx.ShapeType.rect, {
    x: 8.8,
    y: 0,
    w: 4.533,
    h: 7.5,
    fill: { color: C.navy },
    line: { color: C.navy },
  });
  s.addShape(pptx.ShapeType.ellipse, {
    x: 9.6,
    y: -1.1,
    w: 5.0,
    h: 5.0,
    fill: { color: C.blue, transparency: 55 },
    line: { color: C.blue, transparency: 100 },
  });
  s.addShape(pptx.ShapeType.ellipse, {
    x: 8.2,
    y: 4.4,
    w: 4.2,
    h: 4.2,
    fill: { color: C.teal, transparency: 65 },
    line: { color: C.teal, transparency: 100 },
  });

  // Top badge
  s.addShape(pptx.ShapeType.roundRect, {
    x: 0.85,
    y: 0.95,
    w: 3.4,
    h: 0.38,
    rectRadius: 0.12,
    fill: { color: C.blue },
    line: { color: '3B82F6', width: 1 },
  });
  s.addText('PRESENTASI SISTEM KEPEGAWAIAN', {
    x: 0.85,
    y: 0.96,
    w: 3.4,
    h: 0.36,
    fontFace: FONT,
    fontSize: 10.5,
    bold: true,
    color: C.white,
    align: 'center',
    valign: 'middle',
  });

  // Title
  s.addText('APP PEGAWAI', {
    x: 0.85,
    y: 1.6,
    w: 7.6,
    h: 0.85,
    fontFace: FONT,
    fontSize: 44,
    bold: true,
    color: C.white,
    margin: 0,
  });
  s.addText('Transformasi Layanan Kepegawaian Terpadu:\nAbsensi GPS, Perizinan, Penggajian, Kegiatan & Kinerja', {
    x: 0.85,
    y: 2.55,
    w: 7.6,
    h: 0.95,
    fontFace: FONT,
    fontSize: 18,
    color: 'DBEAFE',
    margin: 0,
  });

  // Accent bar
  s.addShape(pptx.ShapeType.rect, {
    x: 0.85,
    y: 3.72,
    w: 1.8,
    h: 0.08,
    fill: { color: 'F59E0B' },
    line: { color: 'F59E0B' },
  });

  s.addText(
    'Panduan penggunaan aplikasi sekaligus perbandingan keunggulan dibanding sistem sebelumnya yang berbasis Google Apps Script.',
    {
      x: 0.85,
      y: 4.02,
      w: 7.3,
      h: 0.7,
      fontFace: FONT,
      fontSize: 13,
      color: 'BFDBFE',
      margin: 0,
    }
  );

  // 4 highlight pills on bottom left
  const coverChips = [
    'Web & PWA Mobile-First',
    'Database SQL Cepat',
    'GPS Geofence & TTD Digital',
    'Notifikasi WA Fonnte & Push',
  ];
  coverChips.forEach((label, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = 0.85 + col * 3.55;
    const cy = 5.05 + row * 0.56;
    s.addShape(pptx.ShapeType.roundRect, {
      x: cx,
      y: cy,
      w: 3.35,
      h: 0.42,
      rectRadius: 0.08,
      fill: { color: '0D3B86' },
      line: { color: '3B82F6', width: 0.75 },
    });
    s.addText(`✓  ${label}`, {
      x: cx + 0.14,
      y: cy,
      w: 3.1,
      h: 0.42,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.white,
      valign: 'middle',
    });
  });

  // Right preview card with logo
  addCard(s, {
    x: 9.2,
    y: 1.45,
    w: 3.35,
    h: 4.6,
    fill: C.white,
    borderColor: '93C5FD',
  });
  const logoPath = path.resolve(process.cwd(), 'public/pwa-192x192.png');
  if (fs.existsSync(logoPath)) {
    s.addImage({ path: logoPath, x: 10.12, y: 1.8, w: 1.5, h: 1.5 });
  }
  s.addText('PegawaiMAN', {
    x: 9.4,
    y: 3.45,
    w: 2.95,
    h: 0.4,
    fontFace: FONT,
    fontSize: 18,
    bold: true,
    color: C.navy,
    align: 'center',
  });
  s.addText('Satu Platform untuk Seluruh Aktivitas Kepegawaian', {
    x: 9.45,
    y: 3.85,
    w: 2.85,
    h: 0.48,
    fontFace: FONT,
    fontSize: 10.5,
    color: C.slate600,
    align: 'center',
  });
  const statsCover = [
    '3 Peran: Pegawai, Kepala Unit, Admin',
    '10+ Modul Terintegrasi',
    'Ekspor PDF Siap Cetak',
  ];
  statsCover.forEach((item, i) => {
    const sy = 4.48 + i * 0.46;
    s.addShape(pptx.ShapeType.roundRect, {
      x: 9.45,
      y: sy,
      w: 2.85,
      h: 0.36,
      rectRadius: 0.06,
      fill: { color: C.skySoft },
      line: { color: 'BFDBFE', width: 0.75 },
    });
    s.addText(item, {
      x: 9.52,
      y: sy,
      w: 2.71,
      h: 0.36,
      fontFace: FONT,
      fontSize: 10,
      bold: true,
      color: C.navy,
      align: 'center',
      valign: 'middle',
    });
  });

  s.addText('pegawaiman.web.id  •  Presentasi Aplikasi Kepegawaian', {
    x: 0.85,
    y: 6.9,
    w: 11.6,
    h: 0.3,
    fontFace: FONT,
    fontSize: 10,
    color: '93C5FD',
  });

  s.addNotes(
    'Pembukaan: Sampaikan tujuan presentasi yaitu memperkenalkan APP PEGAWAI (PegawaiMAN) sebagai sistem administrasi kepegawaian terpadu yang menggantikan aplikasi lama berbasis Google Apps Script, lengkap dengan cara penggunaan dan keunggulannya.'
  );
}

// ============================================================
// SLIDE 2: LATAR BELAKANG MIGRASI DARI APPS SCRIPT
// ============================================================
{
  const s = pptx.addSlide();
  addHeader(
    s,
    'Latar Belakang',
    'Mengapa Beralih dari Google Apps Script?',
    'Berbagai kendala operasional pada aplikasi berbasis Spreadsheet & Apps Script mendorong perlunya sistem yang lebih cepat, aman, dan terstruktur.',
    2
  );

  const problems = [
    {
      num: '01',
      title: 'Loading Lambat Saat Data Bertambah',
      desc: 'Apps Script membaca dan menulis baris Google Sheets satu per satu. Semakin banyak riwayat absensi, gaji, dan jurnal, waktu muat dan simpan semakin lama.',
      color: C.red,
      soft: C.redSoft,
    },
    {
      num: '02',
      title: 'Limit Kuota & Rawan Bentrok Jam Sibuk',
      desc: 'Google Apps Script memiliki batas waktu eksekusi, kuota harian, dan antrean akses bersamaan ketika puluhan pegawai melakukan Check In/Check Out di jam yang sama.',
      color: C.amber,
      soft: C.amberSoft,
    },
    {
      num: '03',
      title: 'Kurang Nyaman di Perangkat Mobile',
      desc: 'Tampilan web Apps Script dibungkus iframe Google dengan banner peringatan di atas layar, kurang responsif di HP, dan tidak bisa diinstal sebagai aplikasi (PWA).',
      color: C.blue,
      soft: C.blueLight,
    },
    {
      num: '04',
      title: 'Kontrol Keamanan & Alur Persetujuan Terbatas',
      desc: 'Ketergantungan pada akses Google Sheets berisiko terhadap kerahasiaan data gaji/akun serta sulit mengatur notifikasi otomatis berjenjang ke banyak pihak.',
      color: C.navy,
      soft: C.skySoft,
    },
  ];

  problems.forEach((p, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 0.65 + col * 6.15;
    const y = 1.72 + row * 2.18;
    addCard(s, { x, y, w: 5.88, h: 1.95, accentLeft: p.color });

    s.addShape(pptx.ShapeType.roundRect, {
      x: x + 0.25,
      y: y + 0.22,
      w: 0.62,
      h: 0.38,
      rectRadius: 0.08,
      fill: { color: p.soft },
      line: { color: p.color, width: 0.75 },
    });
    s.addText(p.num, {
      x: x + 0.25,
      y: y + 0.22,
      w: 0.62,
      h: 0.38,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: p.color,
      align: 'center',
      valign: 'middle',
    });

    s.addText(p.title, {
      x: x + 1.0,
      y: y + 0.22,
      w: 4.65,
      h: 0.38,
      fontFace: FONT,
      fontSize: 14.5,
      bold: true,
      color: C.slate900,
      valign: 'middle',
    });

    s.addText(p.desc, {
      x: x + 0.25,
      y: y + 0.72,
      w: 5.38,
      h: 1.05,
      fontFace: FONT,
      fontSize: 11.5,
      color: C.slate600,
      valign: 'top',
    });
  });

  // Bottom solution callout
  addCard(s, {
    x: 0.65,
    y: 6.15,
    w: 12.03,
    h: 0.68,
    fill: C.navy,
    borderColor: C.navy,
  });
  s.addText(
    'SOLUSI: APP PEGAWAI hadir dengan arsitektur web modern + database SQL terstruktur untuk kinerja cepat, stabil, aman, dan nyaman dipakai dari HP maupun laptop.',
    {
      x: 0.9,
      y: 6.18,
      w: 11.55,
      h: 0.62,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: C.white,
      valign: 'middle',
    }
  );

  s.addNotes(
    'Jelaskan bahwa sistem Google Apps Script sudah berjasa di tahap awal, namun ketika data absensi, gaji, kegiatan, dan kinerja makin besar, muncul kendala kecepatan, limit kuota, dan tampilan mobile sehingga dibutuhkan migrasi ke APP PEGAWAI.'
  );
}

// ============================================================
// SLIDE 3: EKOSISTEM & PERAN PENGGUNA APP PEGAWAI
// ============================================================
{
  const s = pptx.addSlide();
  addHeader(
    s,
    'Mengenal Sistem',
    'Ekosistem & Peran Pengguna di APP PEGAWAI',
    'Satu aplikasi terpadu dengan pemisahan hak akses yang jelas bagi Pegawai, Kepala Unit / Penilai KPI, dan Admin Kepegawaian.',
    3
  );

  const roles = [
    {
      title: '1. Pegawai / Guru',
      badge: 'Akses Harian & Kinerja',
      color: C.blue,
      items: [
        'Check In & Check Out berbasis GPS Geofence',
        'Pantau status kehadiran rekan & riwayat periode',
        'Ajukan Izin & Cuti + pilih pegawai pengganti',
        'Tanda tangan digital Slip Gaji & Berita Acara',
        'Konfirmasi / izin Kegiatan & isi Jurnal Mengajar',
        'Isi Kontrol Kerja, KPI, Proker, LPJ & cek Rapot',
      ],
    },
    {
      title: '2. Kepala Unit & Penilai KPI',
      badge: 'Verifikasi Tahap 1 & Supervisi',
      color: C.teal,
      items: [
        'Meninjau & ACC / Tolak pengajuan Cuti Tahap 1',
        'Menerima notif WhatsApp otomatis saat cuti masuk',
        'Verifikasi & penilaian KPI pegawai binaan',
        'Mode Pelihat Data untuk memantau modul kinerja',
        'Tetap memiliki seluruh akses dasbor sebagai pegawai',
        'Terintegrasi dengan alur persetujuan akhir Admin',
      ],
    },
    {
      title: '3. Admin Kepegawaian',
      badge: 'Kontrol Penuh & Rekapitulasi',
      color: C.navy,
      items: [
        'Pantau Status Harian & ACC final Izin/Cuti',
        'Rekap & Resume Absensi per periode tgl 26–25',
        'Kelola data Pegawai, jadwal kerja & kuota cuti',
        'Terbitkan Slip Gaji & pantau TTD Gaji pegawai',
        'Kelola Kegiatan, Tanggal Penting & PDF Laporan',
        'Atur periode Kinerja, Kontrol Notif & Master Data',
      ],
    },
  ];

  roles.forEach((r, idx) => {
    const x = 0.65 + idx * 4.1;
    addCard(s, { x, y: 1.68, w: 3.84, h: 4.1, accentTop: r.color });
    s.addText(r.title, {
      x: x + 0.22,
      y: 1.88,
      w: 3.4,
      h: 0.35,
      fontFace: FONT,
      fontSize: 15,
      bold: true,
      color: C.slate900,
    });
    s.addShape(pptx.ShapeType.roundRect, {
      x: x + 0.22,
      y: 2.26,
      w: 2.55,
      h: 0.28,
      rectRadius: 0.06,
      fill: { color: C.skySoft },
      line: { color: r.color, width: 0.6 },
    });
    s.addText(r.badge, {
      x: x + 0.22,
      y: 2.26,
      w: 2.55,
      h: 0.28,
      fontFace: FONT,
      fontSize: 9.5,
      bold: true,
      color: r.color,
      align: 'center',
      valign: 'middle',
    });

    const bullets = r.items.map((it) => ({
      text: it,
      options: { bullet: { code: '2022' }, breakLine: true, paraSpaceAfter: 6 },
    }));
    s.addText(bullets, {
      x: x + 0.2,
      y: 2.7,
      w: 3.44,
      h: 2.9,
      fontFace: FONT,
      fontSize: 11,
      color: C.slate700,
      valign: 'top',
    });
  });

  // 4 bottom pillars
  const pillars = [
    { t: 'PWA Siap Instal', d: 'Bisa diinstal di layar utama HP & Desktop tanpa App Store' },
    { t: 'Database Terpusat', d: 'Data tersimpan rapi, konsisten, dan cepat diakses' },
    { t: 'Notifikasi Real-Time', d: 'Terhubung WhatsApp Fonnte & Web Push Notification' },
    { t: 'Dokumen PDF Instan', d: 'Slip gaji, surat izin/cuti, kegiatan & rapot siap cetak' },
  ];
  pillars.forEach((pl, i) => {
    const px = 0.65 + i * 3.05;
    addCard(s, { x: px, y: 5.95, w: 2.88, h: 0.92, fill: C.skySoft, borderColor: 'BFDBFE' });
    s.addText(pl.t, {
      x: px + 0.14,
      y: 6.02,
      w: 2.6,
      h: 0.26,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.navy,
    });
    s.addText(pl.d, {
      x: px + 0.14,
      y: 6.3,
      w: 2.6,
      h: 0.48,
      fontFace: FONT,
      fontSize: 9.5,
      color: C.slate600,
    });
  });

  s.addNotes(
    'Tekankan bahwa setiap peran melihat tampilan yang sesuai tugasnya. Tidak ada lagi risiko pegawai salah buka sheet atau melihat data rahasia pegawai lain.'
  );
}

// ============================================================
// SLIDE 4: PENGGUNAAN — ABSENSI GPS & STATUS HARIAN
// ============================================================
{
  const s = pptx.addSlide();
  addHeader(
    s,
    'Cara Penggunaan • Modul 1',
    'Absensi Berbasis GPS (Geofencing) & Status Harian',
    'Proses presensi harian yang akurat berdasarkan radius lokasi sekolah/kantor dan jadwal kerja masing-masing pegawai.',
    4
  );

  const steps = [
    {
      step: 'LANGKAH 1',
      title: 'Buka Aplikasi & Cek Jadwal',
      desc: 'Login ke APP PEGAWAI. Halaman Awal langsung menampilkan jam masuk/pulang sesuai jadwal hari aktif serta status presensi hari ini.',
      color: C.navy,
    },
    {
      step: 'LANGKAH 2',
      title: 'Check In / Check Out GPS',
      desc: 'Tekan tombol Check In saat tiba (dan Check Out saat pulang). Sistem membaca koordinat GPS & memvalidasi jarak dengan radius geofence yang diizinkan.',
      color: C.blue,
    },
    {
      step: 'LANGKAH 3',
      title: 'Deteksi Status & Hari Libur',
      desc: 'Sistem otomatis mencatat Tepat Waktu atau Terlambat. Jika masuk di hari libur/jadwal libur, pegawai dapat menginput alasan masuk hari libur.',
      color: C.teal,
    },
    {
      step: 'LANGKAH 4',
      title: 'Pantau Rekan & Riwayat Periode',
      desc: 'Pegawai dapat melihat status kehadiran rekan kerja hari ini serta memantau ringkasan jam kerja & riwayat absensi periode gajian (tgl 26–25).',
      color: C.emerald,
    },
  ];

  steps.forEach((st, idx) => {
    const x = 0.65 + idx * 3.05;
    addCard(s, { x, y: 1.72, w: 2.86, h: 3.15, accentTop: st.color });
    s.addText(st.step, {
      x: x + 0.18,
      y: 1.9,
      w: 2.5,
      h: 0.25,
      fontFace: FONT,
      fontSize: 9.5,
      bold: true,
      color: st.color,
    });
    s.addText(st.title, {
      x: x + 0.18,
      y: 2.18,
      w: 2.5,
      h: 0.52,
      fontFace: FONT,
      fontSize: 13.5,
      bold: true,
      color: C.slate900,
    });
    s.addText(st.desc, {
      x: x + 0.18,
      y: 2.78,
      w: 2.5,
      h: 1.85,
      fontFace: FONT,
      fontSize: 10.8,
      color: C.slate600,
    });

    if (idx < 3) {
      s.addText('→', {
        x: x + 2.84,
        y: 3.0,
        w: 0.24,
        h: 0.4,
        fontFace: FONT,
        fontSize: 18,
        bold: true,
        color: C.slate400,
        align: 'center',
      });
    }
  });

  // Bottom 2 info boxes
  addCard(s, { x: 0.65, y: 5.1, w: 5.9, h: 1.72, fill: C.white, accentLeft: C.emerald });
  s.addText('Validasi Lokasi Multi-Titik (Geofence)', {
    x: 0.9,
    y: 5.22,
    w: 5.4,
    h: 0.3,
    fontFace: FONT,
    fontSize: 13,
    bold: true,
    color: C.slate900,
  });
  s.addText(
    '• Admin dapat mengatur satu atau lebih titik lokasi (gedung/kampus) lengkap dengan koordinat peta dan radius meter.\n• Mencegah absensi di luar area tugas serta menampilkan jarak aktual secara transparan.',
    {
      x: 0.9,
      y: 5.56,
      w: 5.4,
      h: 1.1,
      fontFace: FONT,
      fontSize: 10.8,
      color: C.slate600,
    }
  );

  addCard(s, { x: 6.78, y: 5.1, w: 5.9, h: 1.72, fill: C.white, accentLeft: C.amber });
  s.addText('Rekap Otomatis Periode Penggajian (26–25)', {
    x: 7.03,
    y: 5.22,
    w: 5.4,
    h: 0.3,
    fontFace: FONT,
    fontSize: 13,
    bold: true,
    color: C.slate900,
  });
  s.addText(
    '• Ringkasan Tepat Waktu, Terlambat, Izin/Cuti, Sisa Cuti Tahunan, dan Total Jam Kerja langsung terhitung otomatis.\n• Mendukung pengingat presensi via Push Notification sesuai jam yang diatur Admin.',
    {
      x: 7.03,
      y: 5.56,
      w: 5.4,
      h: 1.1,
      fontFace: FONT,
      fontSize: 10.8,
      color: C.slate600,
    }
  );

  s.addNotes(
    'Demonstrasikan alur absensi: pegawai cukup buka aplikasi dari HP, tekan Check In, GPS otomatis diverifikasi terhadap titik geofence, dan rekap periode tanggal 26–25 langsung terupdate.'
  );
}

// ============================================================
// SLIDE 5: PENGGUNAAN — IZIN, CUTI BERJENJANG & WA FONNTE
// ============================================================
{
  const s = pptx.addSlide();
  addHeader(
    s,
    'Cara Penggunaan • Modul 2',
    'Alur Perizinan, Cuti Berjenjang & Pelimpahan Tugas',
    'Setiap pengajuan Izin dan Cuti terhubung langsung dengan notifikasi WhatsApp Fonnte otomatis serta surat PDF resmi.',
    5
  );

  // Track 1: IZIN
  addCard(s, { x: 0.65, y: 1.7, w: 12.03, h: 2.35, accentLeft: C.blue });
  s.addText('ALUR 1: PERIZINAN TIDAK MASUK (Persetujuan Admin + Notif Pelimpahan Tugas)', {
    x: 0.9,
    y: 1.82,
    w: 11.5,
    h: 0.32,
    fontFace: FONT,
    fontSize: 13.5,
    bold: true,
    color: C.navy,
  });

  const izinBoxes = [
    { t: '1. Pegawai Ajukan Izin', d: 'Isi jenis izin, tanggal, alasan, lampiran opsional, serta pilih pegawai pengganti & tugas pelimpahan.' },
    { t: '2. Notif WA ke Admin', d: 'Fonnte mengirim pesan "PENGAJUAN PERIZINAN Tidak masuk" berisi nama, jabatan & tanggal pengajuan.' },
    { t: '3. Konfirmasi Admin', d: 'Admin memilih ACC atau Tolak di menu Status Harian pegawaiman.web.id.' },
    { t: '4. Notif Pemohon & Pengganti', d: 'Pemohon menerima WA Diterima/Ditolak + Surat Izin PDF. Jika ACC, pegawai pengganti otomatis dapat WA "INFORMASI TUGAS".' },
  ];
  izinBoxes.forEach((b, i) => {
    const bx = 0.9 + i * 2.95;
    addCard(s, { x: bx, y: 2.24, w: 2.75, h: 1.62, fill: C.skySoft, borderColor: 'BFDBFE' });
    s.addText(b.t, { x: bx + 0.12, y: 2.32, w: 2.5, h: 0.3, fontFace: FONT, fontSize: 10.5, bold: true, color: C.navy });
    s.addText(b.d, { x: bx + 0.12, y: 2.65, w: 2.5, h: 1.12, fontFace: FONT, fontSize: 9.8, color: C.slate700 });
    if (i < 3) {
      s.addText('→', { x: bx + 2.73, y: 2.82, w: 0.24, h: 0.35, fontFace: FONT, fontSize: 14, bold: true, color: C.blue, align: 'center' });
    }
  });

  // Track 2: CUTI
  addCard(s, { x: 0.65, y: 4.25, w: 12.03, h: 2.55, accentLeft: C.teal });
  s.addText('ALUR 2: PENGAJUAN CUTI BERJENJANG (Tahap 1 Kepala Unit → Tahap 2 Admin)', {
    x: 0.9,
    y: 4.37,
    w: 11.5,
    h: 0.32,
    fontFace: FONT,
    fontSize: 13.5,
    bold: true,
    color: C.teal,
  });

  const cutiBoxes = [
    { t: '1. Pegawai Ajukan Cuti', d: 'Pilih jenis cuti, rentang tanggal (cek sisa jatah cuti tahunan), pilih Kepala Unit & pegawai pengganti.' },
    { t: '2. WA ke Kepala Unit & Admin', d: 'Fonnte mengirim notifikasi "PENGAJUAN PERIZINAN CUTI" kepada Kepala Unit tujuan dan Admin.' },
    { t: '3. ACC Tahap 1 (Kepala Unit)', d: 'Jika Kepala Unit menyetujui, sistem mengirim notif ke Admin. Jika ditolak, status langsung selesai & info ke pemohon.' },
    { t: '4. ACC Final (Admin) & PDF', d: 'Admin memberi persetujuan akhir. WA Diterima dikirim ke pegawai, Surat Cuti PDF siap diunduh, dan WA Tugas dikirim ke pengganti.' },
  ];
  cutiBoxes.forEach((b, i) => {
    const bx = 0.9 + i * 2.95;
    addCard(s, { x: bx, y: 4.79, w: 2.75, h: 1.78, fill: C.emeraldSoft, borderColor: 'A7F3D0' });
    s.addText(b.t, { x: bx + 0.12, y: 4.87, w: 2.5, h: 0.3, fontFace: FONT, fontSize: 10.5, bold: true, color: C.teal });
    s.addText(b.d, { x: bx + 0.12, y: 5.2, w: 2.5, h: 1.28, fontFace: FONT, fontSize: 9.8, color: C.slate700 });
    if (i < 3) {
      s.addText('→', { x: bx + 2.73, y: 5.42, w: 0.24, h: 0.35, fontFace: FONT, fontSize: 14, bold: true, color: C.teal, align: 'center' });
    }
  });

  s.addNotes(
    'Jelaskan keunggulan alur perizinan & cuti ini: sangat tertib karena ada persetujuan berjenjang Kepala Unit lalu Admin, plus pegawai pengganti langsung mendapat informasi tugas pelimpahan melalui WhatsApp secara otomatis.'
  );
}

// ============================================================
// SLIDE 6: PENGGUNAAN — PENGGAJIAN, TTD DIGITAL & BERITA ACARA
// ============================================================
{
  const s = pptx.addSlide();
  addHeader(
    s,
    'Cara Penggunaan • Modul 3',
    'Penggajian, Tanda Tangan Digital & Berita Acara',
    'Transparansi slip gaji bulanan dengan tanda tangan digital langsung dari perangkat pegawai dan rekap otomatis bagi Admin.',
    6
  );

  // 3 step cards
  const payrollSteps = [
    {
      num: '1',
      title: 'Admin Terbitkan Penggajian',
      color: C.navy,
      points: [
        'Admin menginput atau mengimpor data gaji bulanan pegawai (gaji pokok, tunjangan, potongan, total terima).',
        'Admin mengatur status publikasi slip gaji agar tampil di akun masing-masing pegawai.',
        'Notifikasi push/informasi otomatis muncul pada menu TTD pegawai.',
      ],
    },
    {
      num: '2',
      title: 'Pegawai TTD Digital di Menu TTD',
      color: C.blue,
      points: [
        'Pegawai membuka tab TTD untuk memeriksa rincian komponen gaji bulan berjalan.',
        'Menandatangani slip gaji langsung di layar menggunakan kanvas tanda tangan digital yang responsif.',
        'Juga tersedia tanda tangan digital untuk dokumen Berita Acara dari Admin.',
      ],
    },
    {
      num: '3',
      title: 'Unduh Slip PDF & Monitoring Admin',
      color: C.emerald,
      points: [
        'Setelah ditandatangani, Slip Gaji PDF resmi dapat diunduh pegawai kapan saja sebagai arsip pribadi.',
        'Admin memantau status siapa saja yang sudah dan belum tanda tangan pada menu TTD Gaji.',
        'Data aman karena setiap pegawai hanya bisa melihat slip miliknya sendiri.',
      ],
    },
  ];

  payrollSteps.forEach((ps, idx) => {
    const x = 0.65 + idx * 4.1;
    addCard(s, { x, y: 1.72, w: 3.84, h: 3.75, accentTop: ps.color });
    s.addShape(pptx.ShapeType.ellipse, {
      x: x + 0.22,
      y: 1.92,
      w: 0.44,
      h: 0.44,
      fill: { color: ps.color },
      line: { color: ps.color },
    });
    s.addText(ps.num, {
      x: x + 0.22,
      y: 1.92,
      w: 0.44,
      h: 0.44,
      fontFace: FONT,
      fontSize: 13,
      bold: true,
      color: C.white,
      align: 'center',
      valign: 'middle',
    });
    s.addText(ps.title, {
      x: x + 0.78,
      y: 1.9,
      w: 2.86,
      h: 0.48,
      fontFace: FONT,
      fontSize: 13.5,
      bold: true,
      color: C.slate900,
      valign: 'middle',
    });

    const bullets = ps.points.map((pt) => ({
      text: pt,
      options: { bullet: { code: '2022' }, breakLine: true, paraSpaceAfter: 8 },
    }));
    s.addText(bullets, {
      x: x + 0.22,
      y: 2.55,
      w: 3.4,
      h: 2.75,
      fontFace: FONT,
      fontSize: 11,
      color: C.slate700,
      valign: 'top',
    });
  });

  // Bottom highlight bar
  addCard(s, { x: 0.65, y: 5.68, w: 12.03, h: 1.15, fill: C.skySoft, borderColor: 'BFDBFE' });
  s.addText('Keunggulan Penggajian di APP PEGAWAI vs Spreadsheet:', {
    x: 0.9,
    y: 5.78,
    w: 11.5,
    h: 0.3,
    fontFace: FONT,
    fontSize: 12.5,
    bold: true,
    color: C.navy,
  });
  s.addText(
    '• Tidak ada risiko kebocoran data gaji antarpegawai seperti pada file spreadsheet bersama.\n• Tanda tangan digital terekam rapi dengan stempel waktu (timestamp) dan langsung menyatu ke Slip Gaji PDF.',
    {
      x: 0.9,
      y: 6.1,
      w: 11.5,
      h: 0.65,
      fontFace: FONT,
      fontSize: 11,
      color: C.slate700,
    }
  );

  s.addNotes(
    'Soroti aspek privasi dan efisiensi: pegawai tidak perlu antre tanda tangan kertas manual saat gajian, cukup cek rincian, tanda tangan di HP, dan slip PDF langsung tersedia.'
  );
}

// ============================================================
// SLIDE 7: PENGGUNAAN — KEGIATAN, TANGGAL PENTING & LAPORAN PDF
// ============================================================
{
  const s = pptx.addSlide();
  addHeader(
    s,
    'Cara Penggunaan • Modul 4',
    'Manajemen Kegiatan, Tanggal Penting & Laporan PDF',
    'Pengelolaan agenda sekolah/lembaga dari undangan, konfirmasi kehadiran bertanda tangan digital, hingga laporan PDF lengkap.',
    7
  );

  // Left card: Pegawai Flow
  addCard(s, { x: 0.65, y: 1.72, w: 5.85, h: 5.08, accentTop: C.blue });
  s.addText('Penggunaan oleh Pegawai', {
    x: 0.9,
    y: 1.92,
    w: 5.35,
    h: 0.35,
    fontFace: FONT,
    fontSize: 16,
    bold: true,
    color: C.navy,
  });

  const pegKeg = [
    {
      h: '1. Lihat Agenda & Tanggal Penting',
      d: 'Agenda kegiatan dapat ditampilkan pada modal Tanggal Penting di halaman awal maupun tab Kegiatan lengkap dengan tanggal, jam, lokasi, tautan Google Maps, dan foto kegiatan.',
    },
    {
      h: '2. Konfirmasi Hadir + TTD Digital',
      d: 'Pegawai yang hadir menekan tombol konfirmasi kehadiran, mengisi saran/masukan bila ada, lalu membubuhkan tanda tangan digital langsung di layar.',
    },
    {
      h: '3. Ajukan Izin Kegiatan (Jika Berhalangan)',
      d: 'Jika berhalangan hadir, pegawai memilih opsi Izin disertai alasan jelas sehingga Admin langsung mengetahui status partisipasi tiap pegawai.',
    },
  ];
  pegKeg.forEach((item, i) => {
    const iy = 2.42 + i * 1.4;
    addCard(s, { x: 0.9, y: iy, w: 5.35, h: 1.24, fill: C.skySoft, borderColor: 'BFDBFE' });
    s.addText(item.h, { x: 1.08, y: iy + 0.1, w: 5.0, h: 0.28, fontFace: FONT, fontSize: 11.5, bold: true, color: C.navy });
    s.addText(item.d, { x: 1.08, y: iy + 0.4, w: 5.0, h: 0.75, fontFace: FONT, fontSize: 10.3, color: C.slate700 });
  });

  // Right card: Admin Flow & PDF Export
  addCard(s, { x: 6.83, y: 1.72, w: 5.85, h: 5.08, accentTop: C.amber });
  s.addText('Pengelolaan Admin & Laporan PDF', {
    x: 7.08,
    y: 1.92,
    w: 5.35,
    h: 0.35,
    fontFace: FONT,
    fontSize: 16,
    bold: true,
    color: C.amber,
  });

  const admKeg = [
    {
      h: '1. Buat Kegiatan & Target Peserta',
      d: 'Admin menentukan judul kegiatan, tanggal mulai–selesai, waktu, deskripsi, nama lokasi, link peta, foto dokumentasi/poster, serta daftar pegawai sasaran.',
    },
    {
      h: '2. Pantau Daftar Hadir & Izin Real-Time',
      d: 'Rekap jumlah peserta Hadir (TTD), Izin, dan Belum Mengonfirmasi tampil jelas beserta catatan/saran dari peserta.',
    },
    {
      h: '3. Download PDF Kegiatan Lengkap & Menarik',
      d: 'Sekali klik, laporan PDF kegiatan tergenerate rapi berisi kop lembaga, informasi waktu & lokasi lengkap, foto kegiatan, serta tabel tanda tangan digital seluruh peserta.',
    },
  ];
  admKeg.forEach((item, i) => {
    const iy = 2.42 + i * 1.4;
    addCard(s, { x: 7.08, y: iy, w: 5.35, h: 1.24, fill: C.amberSoft, borderColor: 'FDE68A' });
    s.addText(item.h, { x: 7.26, y: iy + 0.1, w: 5.0, h: 0.28, fontFace: FONT, fontSize: 11.5, bold: true, color: '92400E' });
    s.addText(item.d, { x: 7.26, y: iy + 0.4, w: 5.0, h: 0.75, fontFace: FONT, fontSize: 10.3, color: C.slate700 });
  });

  s.addNotes(
    'Jelaskan bahwa daftar hadir kegiatan kini tidak perlu kertas edaran lagi; peserta tinggal TTD di HP dan Admin langsung mendapat file PDF laporan kegiatan yang rapi lengkap dengan foto dan seluruh TTD peserta.'
  );
}

// ============================================================
// SLIDE 8: PENGGUNAAN — KINERJA & AKADEMIK TERINTEGRASI
// ============================================================
{
  const s = pptx.addSlide();
  addHeader(
    s,
    'Cara Penggunaan • Modul 5',
    'Manajemen Kinerja & Aktivitas Akademik',
    'Seluruh target kerja, tugas harian, jurnal mengajar, hingga evaluasi rapot kinerja terdokumentasi dalam satu alur terstruktur.',
    8
  );

  const kinerjaModules = [
    {
      title: 'Kontrol Kerja',
      tag: 'Checklist Tugas Rutin',
      desc: 'Checklist tugas harian, mingguan, atau bulanan yang ditetapkan Admin sesuai jadwal hari pelaksanaan. Progress kepatuhan langsung terukur.',
      color: C.blue,
    },
    {
      title: 'Jurnal Mengajar',
      tag: 'Khusus Pengajar / Guru',
      desc: 'Pencatatan kegiatan belajar mengajar (tanggal, kelas, mata pelajaran, jam, materi, jumlah siswa/catatan) yang terintegrasi dengan riwayat kerja.',
      color: C.teal,
    },
    {
      title: 'KPI Pegawai',
      tag: 'Penilaian & Verifikasi',
      desc: 'Pegawai mengisi capaian Key Performance Indicator (KPI) selama periode dibuka, lalu dinilai dan diverifikasi oleh Penilai / Kepala Unit atau Admin.',
      color: C.navy,
    },
    {
      title: 'Program Kerja',
      tag: 'Perencanaan Program',
      desc: 'Pengajuan rencana program kerja individu/unit beserta target waktu dan rincian kegiatan untuk ditinjau serta disetujui Admin.',
      color: C.emerald,
    },
    {
      title: 'LPJ (Laporan Pertanggungjawaban)',
      tag: 'Pelaporan Realisasi',
      desc: 'Pelaporan hasil pelaksanaan program kerja lengkap dengan dokumentasi/lampiran berkas agar proses evaluasi lebih akuntabel.',
      color: C.amber,
    },
    {
      title: 'Rapot Kinerja',
      tag: 'Evaluasi Berkala',
      desc: 'Ringkasan evaluasi kinerja resmi berisi kelebihan, hal yang perlu ditingkatkan, catatan evaluator, dan rekomendasi tindak lanjut dalam bentuk PDF.',
      color: '7C3AED',
    },
  ];

  kinerjaModules.forEach((m, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = 0.65 + col * 4.1;
    const y = 1.7 + row * 2.58;
    addCard(s, { x, y, w: 3.84, h: 2.36, accentTop: m.color });

    s.addText(m.title, {
      x: x + 0.22,
      y: y + 0.2,
      w: 3.4,
      h: 0.34,
      fontFace: FONT,
      fontSize: 14.5,
      bold: true,
      color: C.slate900,
    });

    s.addShape(pptx.ShapeType.roundRect, {
      x: x + 0.22,
      y: y + 0.58,
      w: 2.25,
      h: 0.26,
      rectRadius: 0.06,
      fill: { color: C.skySoft },
      line: { color: m.color, width: 0.6 },
    });
    s.addText(m.tag, {
      x: x + 0.22,
      y: y + 0.58,
      w: 2.25,
      h: 0.26,
      fontFace: FONT,
      fontSize: 9.2,
      bold: true,
      color: m.color,
      align: 'center',
      valign: 'middle',
    });

    s.addText(m.desc, {
      x: x + 0.22,
      y: y + 0.96,
      w: 3.4,
      h: 1.25,
      fontFace: FONT,
      fontSize: 10.8,
      color: C.slate600,
      valign: 'top',
    });
  });

  s.addNotes(
    'Jelaskan bahwa Admin dapat mengatur akses modul per pegawai (misalnya siapa yang aktif Jurnal Mengajar, siapa yang menjadi Verifikator KPI, dan kapan periode pengisian kinerja dibuka/ditutup).'
  );
}

// ============================================================
// SLIDE 9: RINGKASAN FITUR PANEL ADMIN & KONTROL NOTIFIKASI
// ============================================================
{
  const s = pptx.addSlide();
  addHeader(
    s,
    'Panel Administrator',
    'Pusat Kendali Admin Kepegawaian',
    'Sepuluh menu utama Admin dirancang untuk mempercepat monitoring harian, rekapitulasi bulanan, dan konfigurasi sistem tanpa menyentuh database mentah.',
    9
  );

  const adminMenus = [
    { t: 'Status Harian', d: 'Pantau kehadiran real-time, ACC Izin & Cuti Tahap 2, serta status pegawai hari ini.' },
    { t: 'Rekap & Resume Absensi', d: 'Filter absensi harian/rentang tanggal, resume periode 26–25, dan ekspor laporan.' },
    { t: 'Manajemen Pegawai', d: 'Tambah/edit data pegawai, jabatan, hak Kepala Unit, jadwal kerja harian & jatah cuti.' },
    { t: 'Penggajian & TTD Gaji', d: 'Kelola data gaji bulanan, publikasi slip, serta pantau progres tanda tangan digital.' },
    { t: 'Kegiatan & Tanggal Penting', d: 'Buat agenda kegiatan, sinkron ke kalender tanggal penting, dan unduh PDF peserta.' },
    { t: 'Manajemen Kinerja', d: 'Atur periode pengisian, akses modul, template Kontrol Kerja, KPI, Proker, LPJ & Rapot.' },
    { t: 'Kontrol Notifikasi', d: 'Atur kategori notif, jam aktif, pengingat Check In/Out otomatis, dan jadwal Push.' },
    { t: 'Master Data', d: 'Atur profil sekolah, titik GPS geofence, token WhatsApp Fonnte, dan pengaturan global.' },
  ];

  adminMenus.forEach((am, idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const x = 0.65 + col * 3.05;
    const y = 1.75 + row * 2.08;
    addCard(s, { x, y, w: 2.88, h: 1.88, accentLeft: row === 0 ? C.navy : C.teal });
    s.addText(am.t, {
      x: x + 0.22,
      y: y + 0.18,
      w: 2.5,
      h: 0.42,
      fontFace: FONT,
      fontSize: 12.5,
      bold: true,
      color: C.slate900,
    });
    s.addText(am.d, {
      x: x + 0.22,
      y: y + 0.66,
      w: 2.5,
      h: 1.05,
      fontFace: FONT,
      fontSize: 10.2,
      color: C.slate600,
    });
  });

  // Extra Admin convenience bar
  addCard(s, { x: 0.65, y: 5.95, w: 12.03, h: 0.85, fill: C.navyDark, borderColor: C.navyDark });
  s.addText(
    'Fitur Tambahan Admin:  Mode "Lihat sebagai Pegawai" untuk simulasi tampilan pengguna langsung dari panel Admin tanpa perlu keluar akun.',
    {
      x: 0.9,
      y: 6.02,
      w: 11.5,
      h: 0.7,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: C.white,
      valign: 'middle',
    }
  );

  s.addNotes(
    'Tekankan bahwa Admin kini memiliki kontrol penuh langsung lewat UI aplikasi yang rapi—mulai dari menambah titik GPS geofence, mengatur jam pengingat absen, hingga mengganti pesan WhatsApp Fonnte—tanpa harus membuka editor skrip Google.'
  );
}

// ============================================================
// SLIDE 10: TABEL PERBANDINGAN HEAD-TO-HEAD
// ============================================================
{
  const s = pptx.addSlide();
  addHeader(
    s,
    'Analisis Perbandingan',
    'Google Apps Script vs APP PEGAWAI',
    'Perbandingan langsung berbagai aspek teknis dan operasional antara sistem lama dan sistem baru.',
    10
  );

  const tableRows: PptxGenJS.TableRow[] = [
    [
      { text: 'Aspek Penilaian', options: { bold: true, color: C.white, fill: { color: C.navyDark } } },
      { text: 'Aplikasi Lama (Google Apps Script)', options: { bold: true, color: C.white, fill: { color: '64748B' } } },
      { text: 'Aplikasi Baru (APP PEGAWAI)', options: { bold: true, color: C.white, fill: { color: C.emerald } } },
    ],
  ];

  const compData = [
    ['Penyimpanan Data', 'Google Sheets (baca/tulis baris per baris, melambat saat data ribuan)', 'Database SQL terstruktur (kueri cepat, rapi, & relasional)'],
    ['Kecepatan & Jam Sibuk', 'Sering delay/antre & terkena limit kuota eksekusi Apps Script', 'Responsif real-time & stabil walau banyak pegawai absen bersamaan'],
    ['Tampilan Mobile & Instalasi', 'Terbatas iframe Google + bar peringatan; tidak bisa diinstal', 'Desain Mobile-First & PWA (bisa diinstal di layar HP/Desktop)'],
    ['Keamanan & Hak Akses', 'Bergantung login Google; risiko sheet sumber terlihat/teredit', 'Akun terenkripsi terpisah, pemisahan peran Pegawai, Kepala Unit & Admin'],
    ['Absensi GPS & TTD Digital', 'Validasi lewat round-trip server script yang terasa lambat', 'Validasi geofence & kanvas tanda tangan mulus langsung di browser'],
    ['Alur Cuti & Pelimpahan', 'Notifikasi sederhana; pelimpahan tugas sering koordinasi manual', 'ACC Cuti 2 tahap + WA Fonnte otomatis ke Kepala Unit, Admin & Pengganti'],
    ['Notifikasi & Pengingat', 'Terbatas trigger waktu Apps Script & email/WA dasar', 'Web Push Notification + Kontrol Notif terjadwal + WA Fonnte lengkap'],
    ['Laporan & Dokumen PDF', 'Ekspor dari template Docs/Sheet lambat & format sering bergeser', 'Generate PDF instan & presisi (Slip Gaji, Surat Izin/Cuti, Kegiatan, Rapot)'],
  ];

  compData.forEach((row, i) => {
    const rowBg = i % 2 === 0 ? C.white : C.skySoft;
    tableRows.push([
      { text: row[0], options: { bold: true, color: C.slate900, fill: { color: rowBg } } },
      { text: row[1], options: { color: C.slate600, fill: { color: rowBg } } },
      { text: row[2], options: { bold: true, color: '065F46', fill: { color: i % 2 === 0 ? C.emeraldSoft : 'D1FAE5' } } },
    ]);
  });

  s.addTable(tableRows, {
    x: 0.65,
    y: 1.65,
    w: 12.03,
    colW: [2.55, 4.55, 4.93],
    rowH: [0.46, 0.56, 0.56, 0.56, 0.56, 0.56, 0.56, 0.56, 0.56],
    fontFace: FONT,
    fontSize: 10.5,
    valign: 'middle',
    border: { type: 'solid', color: C.border, pt: 0.75 },
    margin: [0.06, 0.1, 0.06, 0.1],
  });

  s.addNotes(
    'Slide ini adalah inti perbandingan. Tekankan 3 poin yang paling dirasakan pengguna sehari-hari: jauh lebih cepat di HP, notifikasi WA otomatis termasuk ke pegawai pengganti, dan PDF langsung rapi.'
  );
}

// ============================================================
// SLIDE 11: DAMPAK & MANFAAT NYATA BAGI SEMUA PIHAK
// ============================================================
{
  const s = pptx.addSlide();
  addHeader(
    s,
    'Nilai Tambah',
    'Manfaat Nyata bagi Lembaga, Pimpinan & Pegawai',
    'Digitalisasi kepegawaian yang langsung memangkas proses manual dan meningkatkan akurasi data operasional.',
    11
  );

  const benefits = [
    {
      role: 'Bagi Pimpinan & Kepala Unit',
      sub: 'Keputusan Cepat & Berbasis Data',
      color: C.navy,
      fill: C.skySoft,
      points: [
        'Memantau kedisiplinan dan status kehadiran harian seluruh unit secara real-time.',
        'Persetujuan cuti Tahap 1 cukup dari HP melalui notifikasi WhatsApp & dasbor.',
        'Evaluasi kinerja pegawai lebih objektif lewat data KPI, LPJ, dan Rapot Kinerja.',
        'Dokumentasi kegiatan lengkap dengan bukti foto, lokasi, dan tanda tangan peserta.',
      ],
    },
    {
      role: 'Bagi Admin Kepegawaian',
      sub: 'Kerja Administrasi Lebih Ringkas',
      color: C.teal,
      fill: C.emeraldSoft,
      points: [
        'Tidak perlu rekap manual presensi dan keterlambatan setiap akhir periode (26–25).',
        'Distribusi slip gaji & pemantauan tanda tangan penerimaan jauh lebih cepat.',
        'Arsip surat izin, cuti, jurnal mengajar, dan laporan kegiatan otomatis rapi dalam PDF.',
        'Pengaturan jadwal kerja, lokasi GPS, dan pengingat absensi cukup dari menu aplikasi.',
      ],
    },
    {
      role: 'Bagi Seluruh Pegawai',
      sub: 'Mudah, Transparan & Nyaman',
      color: C.amber,
      fill: C.amberSoft,
      points: [
        'Check In & Check Out lebih cepat melalui aplikasi web / PWA langsung dari HP.',
        'Transparansi riwayat kehadiran, jam kerja, sisa cuti tahunan, dan rincian slip gaji.',
        'Kepastian status izin/cuti lebih cepat berkat notifikasi WhatsApp otomatis.',
        'Pelimpahan tugas saat rekan izin/cuti tersampaikan jelas agar operasional tetap lancar.',
      ],
    },
  ];

  benefits.forEach((b, idx) => {
    const x = 0.65 + idx * 4.1;
    addCard(s, { x, y: 1.72, w: 3.84, h: 5.05, accentTop: b.color });

    addCard(s, { x: x + 0.2, y: 1.94, w: 3.44, h: 0.78, fill: b.fill, borderColor: b.color });
    s.addText(b.role, {
      x: x + 0.3,
      y: 2.0,
      w: 3.24,
      h: 0.32,
      fontFace: FONT,
      fontSize: 13.5,
      bold: true,
      color: b.color,
    });
    s.addText(b.sub, {
      x: x + 0.3,
      y: 2.34,
      w: 3.24,
      h: 0.28,
      fontFace: FONT,
      fontSize: 10,
      bold: true,
      color: C.slate700,
    });

    const bullets = b.points.map((pt) => ({
      text: pt,
      options: { bullet: { code: '2713' }, breakLine: true, paraSpaceAfter: 10 },
    }));
    s.addText(bullets, {
      x: x + 0.22,
      y: 2.9,
      w: 3.4,
      h: 3.65,
      fontFace: FONT,
      fontSize: 11.2,
      color: C.slate700,
      valign: 'top',
    });
  });

  s.addNotes(
    'Ajak audiens melihat manfaat dari sudut pandang masing-masing: pimpinan mendapat visibilitas data, admin hemat waktu rekapitulasi, dan pegawai merasakan kemudahan serta transparansi.'
  );
}

// ============================================================
// SLIDE 12: PENUTUP & LANGKAH IMPLEMENTASI
// ============================================================
{
  const s = pptx.addSlide();
  s.background = { color: C.navyDark };

  s.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.12,
    fill: { color: 'F59E0B' },
    line: { color: 'F59E0B' },
  });

  s.addText('LANGKAH MULAI PENGGUNAAN', {
    x: 0.85,
    y: 0.65,
    w: 11.6,
    h: 0.35,
    fontFace: FONT,
    fontSize: 11,
    bold: true,
    color: 'FCD34D',
  });
  s.addText('Siap Beralih ke APP PEGAWAI Hari Ini', {
    x: 0.85,
    y: 1.0,
    w: 11.6,
    h: 0.6,
    fontFace: FONT,
    fontSize: 30,
    bold: true,
    color: C.white,
  });
  s.addText(
    'Empat langkah praktis bagi seluruh pegawai dan pimpinan untuk mulai menggunakan sistem baru:',
    {
      x: 0.85,
      y: 1.65,
      w: 11.6,
      h: 0.35,
      fontFace: FONT,
      fontSize: 13,
      color: 'DBEAFE',
    }
  );

  const rollout = [
    {
      n: '01',
      t: 'Login & Ganti Password',
      d: 'Buka pegawaiman.web.id, masuk menggunakan akun masing-masing, lalu perbarui password demi keamanan.',
    },
    {
      n: '02',
      t: 'Instal PWA & Aktifkan Notif',
      d: 'Klik tombol Pasang Aplikasi (Install) agar muncul di layar utama HP dan aktifkan izin Push Notification.',
    },
    {
      n: '03',
      t: 'Cek Profil & Jadwal Kerja',
      d: 'Pastikan nomor WhatsApp aktif (untuk notif Fonnte), foto profil, jabatan, serta jadwal kerja sudah sesuai.',
    },
    {
      n: '04',
      t: 'Mulai Operasional Penuh',
      d: 'Gunakan Check In/Out GPS, pengajuan Izin/Cuti, TTD Slip Gaji, Kegiatan & pengisian Kinerja secara rutin.',
    },
  ];

  rollout.forEach((r, idx) => {
    const x = 0.85 + idx * 2.95;
    addCard(s, { x, y: 2.28, w: 2.75, h: 2.75, fill: '0D3B86', borderColor: '3B82F6' });
    s.addShape(pptx.ShapeType.roundRect, {
      x: x + 0.2,
      y: 2.5,
      w: 0.64,
      h: 0.38,
      rectRadius: 0.08,
      fill: { color: 'F59E0B' },
      line: { color: 'F59E0B' },
    });
    s.addText(r.n, {
      x: x + 0.2,
      y: 2.5,
      w: 0.64,
      h: 0.38,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: C.navyDark,
      align: 'center',
      valign: 'middle',
    });
    s.addText(r.t, {
      x: x + 0.2,
      y: 3.04,
      w: 2.35,
      h: 0.45,
      fontFace: FONT,
      fontSize: 13.5,
      bold: true,
      color: C.white,
    });
    s.addText(r.d, {
      x: x + 0.2,
      y: 3.56,
      w: 2.35,
      h: 1.25,
      fontFace: FONT,
      fontSize: 10.8,
      color: 'DBEAFE',
    });
  });

  // Thank you banner
  addCard(s, { x: 0.85, y: 5.38, w: 11.63, h: 1.32, fill: C.white, borderColor: '93C5FD' });
  s.addText('Terima Kasih — Mari Tingkatkan Kedisiplinan & Tata Kelola Kepegawaian Bersama APP PEGAWAI', {
    x: 1.1,
    y: 5.52,
    w: 11.1,
    h: 0.48,
    fontFace: FONT,
    fontSize: 17,
    bold: true,
    color: C.navy,
    align: 'center',
  });
  s.addText('Sesi Tanya Jawab & Demo Langsung Aplikasi  •  pegawaiman.web.id', {
    x: 1.1,
    y: 6.06,
    w: 11.1,
    h: 0.38,
    fontFace: FONT,
    fontSize: 12,
    bold: true,
    color: C.teal,
    align: 'center',
  });

  s.addNotes(
    'Tutup presentasi dengan mengajak seluruh peserta mencoba login langsung, memasang PWA di HP masing-masing, dan membuka sesi tanya jawab atau demo langsung.'
  );
}

const outPath = path.resolve(process.cwd(), 'public/Presentasi_APP_PEGAWAI.pptx');
await pptx.writeFile({ fileName: outPath });
console.log(`Generated PPTX at ${outPath}`);
