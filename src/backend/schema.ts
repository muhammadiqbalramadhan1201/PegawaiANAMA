import type { DbAdapter } from './db';
import { ensureInitialPayrollSeed } from './seedPayroll';
import { ensureInitialKegiatanSeed } from './seedKegiatan';
import { ensureInitialJurnalSeed } from './seedJurnal';
import { ensureInitialAbsensiSeed } from './seedAbsensi';
import { ensureInitialIzinCutiSeed } from './seedIzinCuti';

export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS staff (
    id TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    passwordHash TEXT NOT NULL DEFAULT '',
    passwordEnc TEXT NOT NULL DEFAULT '',
    namaLengkap TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    noWa TEXT NOT NULL DEFAULT '',
    niy TEXT NOT NULL DEFAULT '',
    tempatLahir TEXT NOT NULL DEFAULT '',
    tanggalLahir TEXT NOT NULL DEFAULT '',
    alamatRumah TEXT NOT NULL DEFAULT '',
    pendidikanTerakhir TEXT NOT NULL DEFAULT 'S1',
    jabatan TEXT NOT NULL,
    jenisPegawai TEXT NOT NULL,
    statusPegawai TEXT NOT NULL DEFAULT 'Aktif',
    statusAkun TEXT NOT NULL DEFAULT 'Aktif',
    role TEXT NOT NULL DEFAULT 'Pegawai',
    isKepalaUnit INTEGER NOT NULL DEFAULT 0,
    mustChangePassword INTEGER NOT NULL DEFAULT 1,
    tanggalMulaiBekerja TEXT NOT NULL DEFAULT '',
    tanggalAkhirKontrak TEXT NOT NULL DEFAULT '',
    statusKontrak TEXT NOT NULL DEFAULT '',
    dokumenSpkUrl TEXT NOT NULL DEFAULT '',
    dokumenPedomanUrl TEXT NOT NULL DEFAULT '',
    dokumenPendukungUrl TEXT NOT NULL DEFAULT '',
    fotoProfilUrl TEXT NOT NULL DEFAULT '',
    jadwalKerjaJson TEXT NOT NULL DEFAULT '{}',
    noRekening TEXT NOT NULL DEFAULT '',
    namaBank TEXT NOT NULL DEFAULT '',
    catatanProfil TEXT NOT NULL DEFAULT '',
    cutiJatahTahunan INTEGER NOT NULL DEFAULT 12,
    gajiPokokDefault REAL NOT NULL DEFAULT 0,
    tunjanganPendidikanDefault REAL NOT NULL DEFAULT 0,
    tunjanganJabatanDefault REAL NOT NULL DEFAULT 0,
    tarifKehadiranDefault REAL NOT NULL DEFAULT 0,
    tarifFreelanceDefault REAL NOT NULL DEFAULT 0,
    tarifLemburDefault REAL NOT NULL DEFAULT 0,
    fasilitasNonTunaiDefault REAL NOT NULL DEFAULT 0,
    allowedGeofenceIdsJson TEXT NOT NULL DEFAULT '[]',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    createdBy TEXT NOT NULL DEFAULT '',
    updatedBy TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    tokenHash TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    expiresAt INTEGER NOT NULL,
    createdAt TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS geofences (
    id TEXT PRIMARY KEY,
    namaLokasi TEXT NOT NULL,
    alamat TEXT NOT NULL DEFAULT '',
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    radiusMeter REAL NOT NULL DEFAULT 100,
    status TEXT NOT NULL DEFAULT 'Aktif',
    cakupan TEXT NOT NULL DEFAULT 'SEMUA',
    allowedStaffIdsJson TEXT NOT NULL DEFAULT '[]',
    usageCount INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    createdBy TEXT NOT NULL DEFAULT '',
    updatedBy TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS attendance (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    staffUid TEXT NOT NULL,
    staffNama TEXT NOT NULL,
    tanggal TEXT NOT NULL,
    jadwalMasuk TEXT NOT NULL DEFAULT '',
    jadwalPulang TEXT NOT NULL DEFAULT '',
    jamCheckIn TEXT NOT NULL,
    jamCheckOut TEXT NOT NULL DEFAULT '',
    statusMasuk TEXT NOT NULL,
    statusPulang TEXT NOT NULL DEFAULT '',
    statusHari TEXT NOT NULL,
    lokasiMasukId TEXT NOT NULL,
    lokasiMasukNama TEXT NOT NULL,
    jarakMasukMeter REAL NOT NULL DEFAULT 0,
    akurasiMasukMeter REAL,
    latMasuk REAL,
    lngMasuk REAL,
    lokasiPulangId TEXT NOT NULL DEFAULT '',
    lokasiPulangNama TEXT NOT NULL DEFAULT '',
    jarakPulangMeter REAL,
    akurasiPulangMeter REAL,
    latPulang REAL,
    lngPulang REAL,
    materiPengajaran TEXT NOT NULL DEFAULT '',
    alasanMasukLibur TEXT NOT NULL DEFAULT '',
    alasanTerlambat TEXT NOT NULL DEFAULT '',
    alasanPulangCepat TEXT NOT NULL DEFAULT '',
    deviceInfo TEXT NOT NULL DEFAULT '',
    suspiciousFlag INTEGER NOT NULL DEFAULT 0,
    suspiciousReason TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_attendance_staff_date ON attendance(staffId, tanggal)`,
  `CREATE INDEX IF NOT EXISTS idx_attendance_tanggal ON attendance(tanggal)`,
  `CREATE TABLE IF NOT EXISTS izinRequests (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    staffUid TEXT NOT NULL,
    nama TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    noWa TEXT NOT NULL DEFAULT '',
    tanggal TEXT NOT NULL,
    jenisIzin TEXT NOT NULL,
    alasan TEXT NOT NULL,
    penggantiId TEXT NOT NULL,
    penggantiNama TEXT NOT NULL,
    tugasDilimpahkan TEXT NOT NULL,
    pernyataanDisetujui INTEGER NOT NULL DEFAULT 1,
    lampiranUrl TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'MENUNGGU',
    catatanAdmin TEXT NOT NULL DEFAULT '',
    reviewedBy TEXT NOT NULL DEFAULT '',
    reviewedAt TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_izin_staff ON izinRequests(staffId)`,
  `CREATE TABLE IF NOT EXISTS passwordResetTokens (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    codeHash TEXT NOT NULL,
    expiresAt INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    usedAt TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pwd_reset_staff ON passwordResetTokens(staffId, createdAt)`,
  `CREATE TABLE IF NOT EXISTS cutiRequests (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    staffUid TEXT NOT NULL,
    nama TEXT NOT NULL,
    tanggalMulai TEXT NOT NULL,
    tanggalBerakhir TEXT NOT NULL,
    jumlahHari INTEGER NOT NULL,
    jenisCuti TEXT NOT NULL,
    alasan TEXT NOT NULL,
    kepalaUnitId TEXT NOT NULL,
    kepalaUnitUid TEXT NOT NULL,
    kepalaUnitNama TEXT NOT NULL,
    penggantiId TEXT NOT NULL,
    penggantiNama TEXT NOT NULL,
    penggantiNiy TEXT NOT NULL DEFAULT '',
    penggantiJabatan TEXT NOT NULL DEFAULT '',
    tugasDilimpahkan TEXT NOT NULL,
    pernyataanDisetujui INTEGER NOT NULL DEFAULT 1,
    lampiranUrl TEXT NOT NULL DEFAULT '',
    statusAdmin TEXT NOT NULL DEFAULT 'MENUNGGU',
    catatanAdmin TEXT NOT NULL DEFAULT '',
    adminReviewedBy TEXT NOT NULL DEFAULT '',
    adminReviewedAt TEXT NOT NULL DEFAULT '',
    statusKepalaUnit TEXT NOT NULL DEFAULT 'MENUNGGU',
    catatanKepalaUnit TEXT NOT NULL DEFAULT '',
    kepalaUnitReviewedBy TEXT NOT NULL DEFAULT '',
    kepalaUnitReviewedAt TEXT NOT NULL DEFAULT '',
    statusAkhir TEXT NOT NULL DEFAULT 'MENUNGGU',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cuti_staff ON cutiRequests(staffId)`,
  `CREATE INDEX IF NOT EXISTS idx_cuti_ku ON cutiRequests(kepalaUnitId)`,
  `CREATE TABLE IF NOT EXISTS payroll (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    staffUid TEXT NOT NULL,
    nama TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    pendidikan TEXT NOT NULL DEFAULT '',
    jabatan TEXT NOT NULL DEFAULT '',
    bulan INTEGER NOT NULL,
    tahun INTEGER NOT NULL,
    tahunAjaran TEXT NOT NULL,
    periodeLabel TEXT NOT NULL,
    waktuKerja TEXT NOT NULL DEFAULT '',
    jumlahHadir INTEGER NOT NULL DEFAULT 0,
    jumlahTepatWaktu INTEGER NOT NULL DEFAULT 0,
    gajiPokok REAL NOT NULL DEFAULT 0,
    tarifKehadiran REAL NOT NULL DEFAULT 0,
    tunjanganKehadiran REAL NOT NULL DEFAULT 0,
    tunjanganPendidikan REAL NOT NULL DEFAULT 0,
    tunjanganJabatan REAL NOT NULL DEFAULT 0,
    tarifFreelance REAL NOT NULL DEFAULT 0,
    jumlahFreelance INTEGER NOT NULL DEFAULT 0,
    pengajarFreelance REAL NOT NULL DEFAULT 0,
    kasbon REAL NOT NULL DEFAULT 0,
    fasilitasNonTunai REAL NOT NULL DEFAULT 0,
    tarifLembur REAL NOT NULL DEFAULT 0,
    jumlahLembur INTEGER NOT NULL DEFAULT 0,
    lembur REAL NOT NULL DEFAULT 0,
    totalMukafaah REAL NOT NULL DEFAULT 0,
    noRekening TEXT NOT NULL DEFAULT '',
    namaBank TEXT NOT NULL DEFAULT '',
    statusPayroll TEXT NOT NULL DEFAULT 'DRAFT',
    publishedAt TEXT NOT NULL DEFAULT '',
    isSigned INTEGER NOT NULL DEFAULT 0,
    signedAt TEXT NOT NULL DEFAULT '',
    signatureId TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    createdBy TEXT NOT NULL DEFAULT '',
    updatedBy TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS idx_payroll_staff ON payroll(staffId)`,
  `CREATE TABLE IF NOT EXISTS payrollSignatures (
    id TEXT PRIMARY KEY,
    payrollId TEXT NOT NULL,
    staffId TEXT NOT NULL,
    staffUid TEXT NOT NULL,
    nama TEXT NOT NULL,
    periodeLabel TEXT NOT NULL,
    tahunAjaran TEXT NOT NULL,
    totalMukafaah REAL NOT NULL DEFAULT 0,
    signatureDataUrl TEXT NOT NULL,
    signatureStoragePath TEXT NOT NULL DEFAULT '',
    pernyataan TEXT NOT NULL,
    signedAt TEXT NOT NULL,
    createdAt TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS activities (
    id TEXT PRIMARY KEY,
    namaKegiatan TEXT NOT NULL,
    lokasi TEXT NOT NULL,
    tanggal TEXT NOT NULL,
    tanggalSelesai TEXT NOT NULL DEFAULT '',
    bulan INTEGER NOT NULL,
    tahun INTEGER NOT NULL,
    jamMulai TEXT NOT NULL,
    jamSelesai TEXT NOT NULL,
    tahunAjaran TEXT NOT NULL,
    targetJenisPegawaiJson TEXT NOT NULL DEFAULT '[]',
    targetStaffIdsJson TEXT NOT NULL DEFAULT '[]',
    targetStaffUidsJson TEXT NOT NULL DEFAULT '[]',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    createdBy TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS activityActions (
    id TEXT PRIMARY KEY,
    activityId TEXT NOT NULL,
    staffId TEXT NOT NULL,
    staffUid TEXT NOT NULL,
    nama TEXT NOT NULL,
    tipeAksi TEXT NOT NULL,
    alasanIzin TEXT NOT NULL DEFAULT '',
    saran TEXT NOT NULL DEFAULT '',
    signatureDataUrl TEXT NOT NULL DEFAULT '',
    signatureStoragePath TEXT NOT NULL DEFAULT '',
    actedAt TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS teachingJournals (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    staffUid TEXT NOT NULL,
    namaPengajar TEXT NOT NULL,
    tanggalMengajar TEXT NOT NULL,
    mataPelajaran TEXT NOT NULL,
    materiPelajaran TEXT NOT NULL,
    santriKelas TEXT NOT NULL DEFAULT '',
    santriAbsen TEXT NOT NULL DEFAULT '',
    jamMulai TEXT NOT NULL,
    jamSelesai TEXT NOT NULL,
    tahunAjaran TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS santri (
    id TEXT PRIMARY KEY,
    noUrut INTEGER NOT NULL,
    namaSantri TEXT NOT NULL,
    kelas TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Aktif',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS freelanceStudentAttendance (
    id TEXT PRIMARY KEY,
    attendanceId TEXT NOT NULL,
    tanggal TEXT NOT NULL,
    jamCheckIn TEXT NOT NULL,
    staffId TEXT NOT NULL,
    staffUid TEXT NOT NULL,
    namaPengajar TEXT NOT NULL,
    emailPengajar TEXT NOT NULL DEFAULT '',
    materiPengajaran TEXT NOT NULL,
    santriId TEXT NOT NULL,
    namaSantri TEXT NOT NULL,
    kelas TEXT NOT NULL,
    kehadiranSantri TEXT NOT NULL,
    waktuDicatat TEXT NOT NULL,
    createdAt TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS resumeCorrections (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    bulan INTEGER NOT NULL,
    tahun INTEGER NOT NULL,
    hadirDelta INTEGER NOT NULL DEFAULT 0,
    hDelta INTEGER NOT NULL DEFAULT 0,
    tDelta INTEGER NOT NULL DEFAULT 0,
    iDelta INTEGER NOT NULL DEFAULT 0,
    cDelta INTEGER NOT NULL DEFAULT 0,
    aDelta INTEGER NOT NULL DEFAULT 0,
    alasan TEXT NOT NULL,
    updatedBy TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    id TEXT PRIMARY KEY,
    dataJson TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    updatedBy TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS appReleases (
    id TEXT PRIMARY KEY,
    versi TEXT NOT NULL,
    tanggal TEXT NOT NULL,
    perubahanJson TEXT NOT NULL DEFAULT '[]',
    createdBy TEXT NOT NULL,
    createdAt TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS auditLogs (
    id TEXT PRIMARY KEY,
    actorUid TEXT NOT NULL,
    actorEmail TEXT NOT NULL,
    actorRole TEXT NOT NULL,
    action TEXT NOT NULL,
    targetCollection TEXT NOT NULL,
    targetId TEXT NOT NULL,
    summary TEXT NOT NULL,
    createdAt TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS uploadedFiles (
    id TEXT PRIMARY KEY,
    mimeType TEXT NOT NULL,
    fileName TEXT NOT NULL,
    dataBase64 TEXT NOT NULL,
    createdBy TEXT NOT NULL,
    createdAt TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS kinerjaAccess (
    staffId TEXT PRIMARY KEY,
    jurnalMengajar INTEGER NOT NULL DEFAULT 1,
    kontrolKerja INTEGER NOT NULL DEFAULT 1,
    kpi INTEGER NOT NULL DEFAULT 1,
    programKerja INTEGER NOT NULL DEFAULT 1,
    lpj INTEGER NOT NULL DEFAULT 1,
    rab INTEGER NOT NULL DEFAULT 1,
    rapotKinerja INTEGER NOT NULL DEFAULT 1,
    verifikatorId TEXT NOT NULL DEFAULT '',
    pelihatJurnal INTEGER NOT NULL DEFAULT 0,
    pelihatKontrol INTEGER NOT NULL DEFAULT 0,
    pelihatKpi INTEGER NOT NULL DEFAULT 0,
    pelihatProker INTEGER NOT NULL DEFAULT 0,
    pelihatLpj INTEGER NOT NULL DEFAULT 0,
    pelihatRab INTEGER NOT NULL DEFAULT 0,
    pelihatTargetStaffIdsJson TEXT NOT NULL DEFAULT '[]',
    izinKeluar INTEGER NOT NULL DEFAULT 0,
    statusAktif INTEGER NOT NULL DEFAULT 1,
    catatanAdmin TEXT NOT NULL DEFAULT '',
    updatedAt TEXT NOT NULL,
    updatedBy TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS kinerjaModuleConfig (
    modul TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    isActive INTEGER NOT NULL DEFAULT 1,
    periodeDefault TEXT NOT NULL DEFAULT '',
    batasWaktuDefault TEXT NOT NULL DEFAULT '',
    verifikatorDefaultId TEXT NOT NULL DEFAULT '',
    updatedAt TEXT NOT NULL,
    updatedBy TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS kinerjaPeriods (
    id TEXT PRIMARY KEY,
    namaPeriode TEXT NOT NULL,
    modulJson TEXT NOT NULL DEFAULT '[]',
    targetStaffIdsJson TEXT NOT NULL DEFAULT '[]',
    tanggalMulai TEXT NOT NULL,
    jamMulai TEXT NOT NULL DEFAULT '00:00',
    tanggalAkhir TEXT NOT NULL,
    batasWaktuJam TEXT NOT NULL DEFAULT '23:59',
    statusOverride TEXT NOT NULL DEFAULT 'AUTO',
    reopenedStaffIdsJson TEXT NOT NULL DEFAULT '[]',
    keterangan TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    createdBy TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS kontrolKerjaTemplates (
    id TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    deskripsi TEXT NOT NULL DEFAULT '',
    checklistJson TEXT NOT NULL DEFAULT '[]',
    assignedStaffIdsJson TEXT NOT NULL DEFAULT '[]',
    frekuensi TEXT NOT NULL DEFAULT 'Harian',
    hariPelaksanaanJson TEXT NOT NULL DEFAULT '[]',
    tanggalKhususMulai TEXT NOT NULL DEFAULT '',
    tanggalKhususAkhir TEXT NOT NULL DEFAULT '',
    jamMulai TEXT NOT NULL DEFAULT '07:00',
    jamAkhir TEXT NOT NULL DEFAULT '21:00',
    wajibCatatan INTEGER NOT NULL DEFAULT 0,
    wajibDokumentasi INTEGER NOT NULL DEFAULT 0,
    kpiId TEXT NOT NULL DEFAULT '',
    programKerjaId TEXT NOT NULL DEFAULT '',
    statusAktif TEXT NOT NULL DEFAULT 'Aktif',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    createdBy TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS kontrolKerjaLogs (
    id TEXT PRIMARY KEY,
    templateId TEXT NOT NULL,
    staffId TEXT NOT NULL,
    staffNama TEXT NOT NULL,
    tanggal TEXT NOT NULL,
    periodKey TEXT NOT NULL,
    checkedItemsJson TEXT NOT NULL DEFAULT '[]',
    itemValuesJson TEXT NOT NULL DEFAULT '[]',
    itemNotesJson TEXT NOT NULL DEFAULT '[]',
    subItemChecksJson TEXT NOT NULL DEFAULT '[]',
    totalItems INTEGER NOT NULL DEFAULT 0,
    completedItems INTEGER NOT NULL DEFAULT 0,
    persentase REAL NOT NULL DEFAULT 0,
    catatan TEXT NOT NULL DEFAULT '',
    dokumentasiUrl TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Belum Selesai',
    isTerlambat INTEGER NOT NULL DEFAULT 0,
    submittedAt TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_kk_logs_staff ON kontrolKerjaLogs(staffId, tanggal)`,
  `CREATE INDEX IF NOT EXISTS idx_kk_logs_tpl ON kontrolKerjaLogs(templateId, periodKey)`,
  `CREATE TABLE IF NOT EXISTS kpis (
    id TEXT PRIMARY KEY,
    nomorKpi INTEGER NOT NULL DEFAULT 0,
    namaKpi TEXT NOT NULL,
    sasaran TEXT NOT NULL,
    indikator TEXT NOT NULL,
    targetNilai TEXT NOT NULL,
    satuanTarget TEXT NOT NULL DEFAULT '%',
    bobot REAL NOT NULL DEFAULT 0,
    periodePenilaian TEXT NOT NULL,
    periodId TEXT NOT NULL DEFAULT '',
    staffId TEXT NOT NULL,
    staffNama TEXT NOT NULL,
    penilaiId TEXT NOT NULL DEFAULT '',
    penilaiNama TEXT NOT NULL DEFAULT '',
    petunjukPengisian TEXT NOT NULL DEFAULT '',
    statusAktif TEXT NOT NULL DEFAULT 'Aktif',
    realisasi TEXT NOT NULL DEFAULT '',
    catatanPegawai TEXT NOT NULL DEFAULT '',
    dokumentasiUrl TEXT NOT NULL DEFAULT '',
    submittedAt TEXT NOT NULL DEFAULT '',
    statusPenilaian TEXT NOT NULL DEFAULT 'Belum dinilai',
    skor REAL,
    nilaiTertimbang REAL NOT NULL DEFAULT 0,
    catatanPenilai TEXT NOT NULL DEFAULT '',
    evaluatedAt TEXT NOT NULL DEFAULT '',
    evaluatedById TEXT NOT NULL DEFAULT '',
    evaluatedByName TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    createdBy TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS idx_kpis_staff ON kpis(staffId)`,
  `CREATE INDEX IF NOT EXISTS idx_kpis_penilai ON kpis(penilaiId)`,
  `CREATE TABLE IF NOT EXISTS programKerja (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    staffNama TEXT NOT NULL,
    staffJabatan TEXT NOT NULL DEFAULT '',
    periodId TEXT NOT NULL DEFAULT '',
    periodeLabel TEXT NOT NULL DEFAULT '',
    namaProgram TEXT NOT NULL,
    kpiId TEXT NOT NULL DEFAULT '',
    kpiNama TEXT NOT NULL DEFAULT '',
    tujuanProgram TEXT NOT NULL,
    waktuPelaksanaan TEXT NOT NULL,
    targetProgram TEXT NOT NULL,
    sasaranProgram TEXT NOT NULL DEFAULT '',
    keteranganTambahan TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Draft',
    catatanAdmin TEXT NOT NULL DEFAULT '',
    submittedAt TEXT NOT NULL DEFAULT '',
    reviewedBy TEXT NOT NULL DEFAULT '',
    reviewedAt TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_prog_staff ON programKerja(staffId)`,
  `CREATE TABLE IF NOT EXISTS lpjRecords (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    staffNama TEXT NOT NULL,
    staffJabatan TEXT NOT NULL DEFAULT '',
    periodId TEXT NOT NULL DEFAULT '',
    periodeLabel TEXT NOT NULL DEFAULT '',
    jenisLpj TEXT NOT NULL DEFAULT 'MANDIRI',
    programKerjaId TEXT NOT NULL DEFAULT '',
    programKerjaNama TEXT NOT NULL DEFAULT '',
    programKerjaTujuan TEXT NOT NULL DEFAULT '',
    programKerjaWaktu TEXT NOT NULL DEFAULT '',
    targetDirencanakan TEXT NOT NULL DEFAULT '',
    namaKegiatan TEXT NOT NULL,
    ringkasanPelaksanaan TEXT NOT NULL,
    realisasiTarget TEXT NOT NULL,
    waktuPelaksanaan TEXT NOT NULL,
    kendala TEXT NOT NULL DEFAULT '',
    solusi TEXT NOT NULL DEFAULT '',
    dokumentasiUrl TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Draft',
    catatanAdmin TEXT NOT NULL DEFAULT '',
    submittedAt TEXT NOT NULL DEFAULT '',
    reviewedBy TEXT NOT NULL DEFAULT '',
    reviewedAt TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_lpj_staff ON lpjRecords(staffId)`,
  `CREATE TABLE IF NOT EXISTS rabAccounts (
    id TEXT PRIMARY KEY,
    nomorAkun TEXT NOT NULL UNIQUE,
    namaAkun TEXT NOT NULL,
    keterangan TEXT NOT NULL DEFAULT '',
    statusAktif TEXT NOT NULL DEFAULT 'Aktif',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    createdBy TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS rabRecords (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    staffNama TEXT NOT NULL,
    staffJabatan TEXT NOT NULL DEFAULT '',
    periodId TEXT NOT NULL DEFAULT '',
    periodeLabel TEXT NOT NULL DEFAULT '',
    accountId TEXT NOT NULL,
    nomorAkun TEXT NOT NULL,
    namaAkun TEXT NOT NULL,
    namaBarang TEXT NOT NULL,
    volume REAL NOT NULL DEFAULT 1,
    satuan TEXT NOT NULL DEFAULT 'Unit',
    biayaSatuan REAL NOT NULL DEFAULT 0,
    totalBiaya REAL NOT NULL DEFAULT 0,
    programKerjaId TEXT NOT NULL DEFAULT '',
    programKerjaNama TEXT NOT NULL DEFAULT '',
    keterangan TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Draft',
    catatanAdmin TEXT NOT NULL DEFAULT '',
    submittedAt TEXT NOT NULL DEFAULT '',
    reviewedBy TEXT NOT NULL DEFAULT '',
    reviewedAt TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_rab_staff ON rabRecords(staffId)`,
  `CREATE TABLE IF NOT EXISTS rapotEvaluations (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    staffNama TEXT NOT NULL,
    staffJabatan TEXT NOT NULL DEFAULT '',
    staffUnitKerja TEXT NOT NULL DEFAULT '',
    jenisPeriode TEXT NOT NULL DEFAULT 'Bulanan',
    periodeKey TEXT NOT NULL,
    periodeLabel TEXT NOT NULL,
    startDate TEXT NOT NULL,
    endDate TEXT NOT NULL,
    kelebihan TEXT NOT NULL DEFAULT '',
    perluDitingkatkan TEXT NOT NULL DEFAULT '',
    catatanEvaluator TEXT NOT NULL DEFAULT '',
    rekomendasi TEXT NOT NULL DEFAULT '',
    statusEvaluasi TEXT NOT NULL DEFAULT 'Draft',
    isFinalized INTEGER NOT NULL DEFAULT 0,
    finalizedAt TEXT NOT NULL DEFAULT '',
    finalizedBy TEXT NOT NULL DEFAULT '',
    evaluatorId TEXT NOT NULL DEFAULT '',
    evaluatorName TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS tanggalPenting (
    id TEXT PRIMARY KEY,
    namaKegiatan TEXT NOT NULL,
    tanggalMulai TEXT NOT NULL,
    tanggalSelesai TEXT NOT NULL,
    keterangan TEXT NOT NULL DEFAULT '',
    targetStaffIdsJson TEXT NOT NULL DEFAULT '[]',
    isLibur INTEGER NOT NULL DEFAULT 0,
    statusAktif TEXT NOT NULL DEFAULT 'Aktif',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    createdBy TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS pengumuman (
    id TEXT PRIMARY KEY,
    judul TEXT NOT NULL,
    isi TEXT NOT NULL,
    targetStaffIdsJson TEXT NOT NULL DEFAULT '[]',
    statusAktif TEXT NOT NULL DEFAULT 'Aktif',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    createdBy TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS kinerjaHistory (
    id TEXT PRIMARY KEY,
    entityType TEXT NOT NULL,
    entityId TEXT NOT NULL,
    staffId TEXT NOT NULL,
    actorId TEXT NOT NULL,
    actorName TEXT NOT NULL,
    action TEXT NOT NULL,
    fromStatus TEXT NOT NULL DEFAULT '',
    toStatus TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_kh_staff ON kinerjaHistory(staffId)`,
  `CREATE TABLE IF NOT EXISTS kinerjaNotifications (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'INFO',
    targetMenu TEXT NOT NULL DEFAULT 'kinerja',
    isRead INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_kn_staff ON kinerjaNotifications(staffId, isRead)`,
  `CREATE TABLE IF NOT EXISTS izinKeluarLogs (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    staffNama TEXT NOT NULL,
    staffJabatan TEXT NOT NULL DEFAULT '',
    tanggal TEXT NOT NULL,
    keperluan TEXT NOT NULL,
    jamMulai TEXT NOT NULL,
    jamSelesai TEXT NOT NULL,
    durasiMenit INTEGER NOT NULL DEFAULT 0,
    pelimpahanTugas TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_izin_keluar_staff_tgl ON izinKeluarLogs(staffId, tanggal DESC)`,
  `CREATE TABLE IF NOT EXISTS pushSubscriptions (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    userAgent TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_push_staff ON pushSubscriptions(staffId)`,
  `CREATE TABLE IF NOT EXISTS beritaAcara (
    id TEXT PRIMARY KEY,
    staffId TEXT NOT NULL,
    staffNama TEXT NOT NULL,
    staffJabatan TEXT NOT NULL DEFAULT '',
    tanggal TEXT NOT NULL,
    kegiatan TEXT NOT NULL,
    keterangan TEXT NOT NULL DEFAULT '',
    berkasUrl TEXT NOT NULL DEFAULT '',
    isSigned INTEGER NOT NULL DEFAULT 0,
    signedAt TEXT NOT NULL DEFAULT '',
    signatureDataUrl TEXT NOT NULL DEFAULT '',
    createdBy TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ba_staff ON beritaAcara(staffId)`,
  `CREATE TABLE IF NOT EXISTS scheduledNotifications (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    targetMenu TEXT NOT NULL DEFAULT 'dashboard',
    targetStaffIdsJson TEXT NOT NULL DEFAULT '[]',
    scheduledDate TEXT NOT NULL,
    scheduledTime TEXT NOT NULL DEFAULT '07:00',
    scheduledAtUtc TEXT NOT NULL,
    sendPush INTEGER NOT NULL DEFAULT 1,
    showInApp INTEGER NOT NULL DEFAULT 1,
    sourceTag TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'PENDING',
    sentAt TEXT NOT NULL DEFAULT '',
    createdBy TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sched_notif_status ON scheduledNotifications(status, scheduledAtUtc)`,
];

let schemaBootstrapped = false;

export async function ensureSchema(db: DbAdapter): Promise<void> {
  if (schemaBootstrapped) return;
  await db.batch(SCHEMA_STATEMENTS.map((sql) => db.prepare(sql)));
  try {
    const cols = await db.prepare('PRAGMA table_info(staff)').all<{ name: string }>();
    const hasFoto = cols.results.some((c) => c.name === 'fotoProfilUrl');
    if (!hasFoto) {
      await db.prepare("ALTER TABLE staff ADD COLUMN fotoProfilUrl TEXT NOT NULL DEFAULT ''").run();
    }
    if (!cols.results.some((c) => c.name === 'passwordEnc')) {
      await db.prepare("ALTER TABLE staff ADD COLUMN passwordEnc TEXT NOT NULL DEFAULT ''").run();
    }
    const payrollCols = await db.prepare('PRAGMA table_info(payroll)').all<{ name: string }>();
    const hasPendidikan = payrollCols.results.some((c) => c.name === 'pendidikan');
    if (!hasPendidikan) {
      await db.prepare("ALTER TABLE payroll ADD COLUMN pendidikan TEXT NOT NULL DEFAULT ''").run();
    }
    const accessCols = await db.prepare('PRAGMA table_info(kinerjaAccess)').all<{ name: string }>();
    const accessColSet = new Set(accessCols.results.map((c) => c.name));
    for (const colName of ['pelihatJurnal', 'pelihatKontrol', 'pelihatKpi', 'pelihatProker', 'pelihatLpj', 'pelihatRab', 'izinKeluar']) {
      if (!accessColSet.has(colName)) {
        await db.prepare(`ALTER TABLE kinerjaAccess ADD COLUMN ${colName} INTEGER NOT NULL DEFAULT 0`).run();
      }
    }
    if (!accessColSet.has('pelihatTargetStaffIdsJson')) {
      await db.prepare("ALTER TABLE kinerjaAccess ADD COLUMN pelihatTargetStaffIdsJson TEXT NOT NULL DEFAULT '[]'").run();
    }
    const periodCols = await db.prepare('PRAGMA table_info(kinerjaPeriods)').all<{ name: string }>();
    if (!periodCols.results.some((c) => c.name === 'jamMulai')) {
      await db.prepare("ALTER TABLE kinerjaPeriods ADD COLUMN jamMulai TEXT NOT NULL DEFAULT '00:00'").run();
    }
    const attCols = await db.prepare('PRAGMA table_info(attendance)').all<{ name: string }>();
    if (!attCols.results.some((c) => c.name === 'alasanMasukLibur')) {
      await db.prepare("ALTER TABLE attendance ADD COLUMN alasanMasukLibur TEXT NOT NULL DEFAULT ''").run();
    }
    if (!attCols.results.some((c) => c.name === 'alasanTerlambat')) {
      await db.prepare("ALTER TABLE attendance ADD COLUMN alasanTerlambat TEXT NOT NULL DEFAULT ''").run();
    }
    if (!attCols.results.some((c) => c.name === 'alasanPulangCepat')) {
      await db.prepare("ALTER TABLE attendance ADD COLUMN alasanPulangCepat TEXT NOT NULL DEFAULT ''").run();
    }
    const corrCols = await db.prepare('PRAGMA table_info(resumeCorrections)').all<{ name: string }>();
    if (!corrCols.results.some((c) => c.name === 'hadirDelta')) {
      await db.prepare('ALTER TABLE resumeCorrections ADD COLUMN hadirDelta INTEGER NOT NULL DEFAULT 0').run();
    }
    const baCols = await db.prepare('PRAGMA table_info(beritaAcara)').all<{ name: string }>();
    const baColSet = new Set(baCols.results.map((c) => c.name));
    if (!baColSet.has('isSigned')) {
      await db.prepare('ALTER TABLE beritaAcara ADD COLUMN isSigned INTEGER NOT NULL DEFAULT 0').run();
    }
    if (!baColSet.has('signedAt')) {
      await db.prepare("ALTER TABLE beritaAcara ADD COLUMN signedAt TEXT NOT NULL DEFAULT ''").run();
    }
    if (!baColSet.has('signatureDataUrl')) {
      await db.prepare("ALTER TABLE beritaAcara ADD COLUMN signatureDataUrl TEXT NOT NULL DEFAULT ''").run();
    }
    const kkLogCols = await db.prepare('PRAGMA table_info(kontrolKerjaLogs)').all<{ name: string }>();
    const kkLogColSet = new Set(kkLogCols.results.map((c) => c.name));
    if (!kkLogColSet.has('itemValuesJson')) {
      await db.prepare("ALTER TABLE kontrolKerjaLogs ADD COLUMN itemValuesJson TEXT NOT NULL DEFAULT '[]'").run();
    }
    if (!kkLogColSet.has('itemNotesJson')) {
      await db.prepare("ALTER TABLE kontrolKerjaLogs ADD COLUMN itemNotesJson TEXT NOT NULL DEFAULT '[]'").run();
    }
    if (!kkLogColSet.has('subItemChecksJson')) {
      await db.prepare("ALTER TABLE kontrolKerjaLogs ADD COLUMN subItemChecksJson TEXT NOT NULL DEFAULT '[]'").run();
    }
    const actCols = await db.prepare('PRAGMA table_info(activities)').all<{ name: string }>();
    const actColSet = new Set(actCols.results.map((c) => c.name));
    if (!actColSet.has('lokasiUrl')) {
      await db.prepare("ALTER TABLE activities ADD COLUMN lokasiUrl TEXT NOT NULL DEFAULT ''").run();
    }
    if (!actColSet.has('fotoUrl')) {
      await db.prepare("ALTER TABLE activities ADD COLUMN fotoUrl TEXT NOT NULL DEFAULT ''").run();
    }
    if (!actColSet.has('tampilDiTanggalPenting')) {
      await db.prepare('ALTER TABLE activities ADD COLUMN tampilDiTanggalPenting INTEGER NOT NULL DEFAULT 0').run();
    }
    if (!actColSet.has('tanggalSelesai')) {
      await db.prepare("ALTER TABLE activities ADD COLUMN tanggalSelesai TEXT NOT NULL DEFAULT ''").run();
    }
    const tgpCols = await db.prepare('PRAGMA table_info(tanggalPenting)').all<{ name: string }>();
    if (!tgpCols.results.some((c) => c.name === 'activityId')) {
      await db.prepare("ALTER TABLE tanggalPenting ADD COLUMN activityId TEXT NOT NULL DEFAULT ''").run();
    }
    if (!tgpCols.results.some((c) => c.name === 'isLibur')) {
      await db.prepare('ALTER TABLE tanggalPenting ADD COLUMN isLibur INTEGER NOT NULL DEFAULT 0').run();
    }
    const actActionCols = await db.prepare('PRAGMA table_info(activityActions)').all<{ name: string }>();
    if (!actActionCols.results.some((c) => c.name === 'saran')) {
      await db.prepare("ALTER TABLE activityActions ADD COLUMN saran TEXT NOT NULL DEFAULT ''").run();
    }
    const izinCols = await db.prepare('PRAGMA table_info(izinRequests)').all<{ name: string }>();
    if (!izinCols.results.some((c) => c.name === 'lampiranUrl')) {
      await db.prepare("ALTER TABLE izinRequests ADD COLUMN lampiranUrl TEXT NOT NULL DEFAULT ''").run();
    }
    const cutiCols = await db.prepare('PRAGMA table_info(cutiRequests)').all<{ name: string }>();
    if (!cutiCols.results.some((c) => c.name === 'lampiranUrl')) {
      await db.prepare("ALTER TABLE cutiRequests ADD COLUMN lampiranUrl TEXT NOT NULL DEFAULT ''").run();
    }
    const jrnCols = await db.prepare('PRAGMA table_info(teachingJournals)').all<{ name: string }>();
    if (!jrnCols.results.some((c) => c.name === 'santriKelas')) {
      await db.prepare("ALTER TABLE teachingJournals ADD COLUMN santriKelas TEXT NOT NULL DEFAULT ''").run();
    }
    const kpiCols = await db.prepare('PRAGMA table_info(kpis)').all<{ name: string }>();
    if (!kpiCols.results.some((c) => c.name === 'nomorKpi')) {
      await db.prepare('ALTER TABLE kpis ADD COLUMN nomorKpi INTEGER NOT NULL DEFAULT 0').run();
    }
    const unnumberedKpis = await db
      .prepare('SELECT id, staffId, periodePenilaian, nomorKpi FROM kpis ORDER BY staffId ASC, periodePenilaian ASC, bobot DESC, namaKpi ASC, createdAt ASC')
      .all<{ id: string; staffId: string; periodePenilaian: string; nomorKpi: number }>();
    if ((unnumberedKpis.results || []).some((k) => Number(k.nomorKpi || 0) <= 0)) {
      const nextByScope = new Map<string, number>();
      for (const kr of unnumberedKpis.results || []) {
        const scopeKey = `${kr.staffId}||${String(kr.periodePenilaian || '').trim().toLowerCase()}`;
        const curNum = Number(kr.nomorKpi || 0);
        if (curNum > 0) {
          nextByScope.set(scopeKey, Math.max(nextByScope.get(scopeKey) || 0, curNum));
        }
      }
      for (const kr of unnumberedKpis.results || []) {
        if (Number(kr.nomorKpi || 0) > 0) continue;
        const scopeKey = `${kr.staffId}||${String(kr.periodePenilaian || '').trim().toLowerCase()}`;
        const nextNum = (nextByScope.get(scopeKey) || 0) + 1;
        nextByScope.set(scopeKey, nextNum);
        await db.prepare('UPDATE kpis SET nomorKpi = ? WHERE id = ?').bind(nextNum, kr.id).run();
      }
    }
    await db
      .prepare(
        "DELETE FROM kinerjaNotifications WHERE LOWER(COALESCE(targetMenu, '')) = 'rab' OR title LIKE '%RAB%' OR message LIKE 'Pengajuan RAB %'"
      )
      .run();
  } catch {
    // Ignore if already exists
  }
  await ensureInitialPayrollSeed(db);
  await ensureInitialKegiatanSeed(db);
  await ensureInitialJurnalSeed(db);
  await ensureInitialAbsensiSeed(db);
  await ensureInitialIzinCutiSeed(db);
  try {
    const dupGroups = await db
      .prepare('SELECT staffId, tanggal FROM attendance GROUP BY staffId, tanggal HAVING COUNT(*) > 1')
      .all<{ staffId: string; tanggal: string }>();
    for (const grp of dupGroups.results || []) {
      const rows = await db
        .prepare(
          "SELECT id FROM attendance WHERE staffId = ? AND tanggal = ? ORDER BY CASE WHEN id LIKE 'att_%' THEN 0 ELSE 1 END, CASE WHEN COALESCE(jamCheckOut, '') = '' THEN 0 ELSE 1 END, updatedAt DESC, createdAt DESC"
        )
        .bind(grp.staffId, grp.tanggal)
        .all<{ id: string }>();
      const toDelete = (rows.results || []).slice(1);
      for (const del of toDelete) {
        await db.prepare('DELETE FROM attendance WHERE id = ?').bind(del.id).run();
      }
    }
  } catch {
    // Ignore deduplication error
  }
  schemaBootstrapped = true;
}
