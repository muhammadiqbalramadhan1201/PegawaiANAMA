-- Migration 0002: Menu Kinerja, Kontrol Kerja, KPI, Program Kerja, LPJ, RAB, Rapot Kinerja, Periode, Tanggal Penting & Notifikasi

CREATE TABLE IF NOT EXISTS kinerjaAccess (
  staffId TEXT PRIMARY KEY,
  jurnalMengajar INTEGER NOT NULL DEFAULT 1,
  kontrolKerja INTEGER NOT NULL DEFAULT 1,
  kpi INTEGER NOT NULL DEFAULT 1,
  programKerja INTEGER NOT NULL DEFAULT 1,
  lpj INTEGER NOT NULL DEFAULT 1,
  rab INTEGER NOT NULL DEFAULT 1,
  rapotKinerja INTEGER NOT NULL DEFAULT 1,
  verifikatorId TEXT NOT NULL DEFAULT '',
  statusAktif INTEGER NOT NULL DEFAULT 1,
  catatanAdmin TEXT NOT NULL DEFAULT '',
  updatedAt TEXT NOT NULL,
  updatedBy TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS kinerjaModuleConfig (
  modul TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  isActive INTEGER NOT NULL DEFAULT 1,
  periodeDefault TEXT NOT NULL DEFAULT '',
  batasWaktuDefault TEXT NOT NULL DEFAULT '',
  verifikatorDefaultId TEXT NOT NULL DEFAULT '',
  updatedAt TEXT NOT NULL,
  updatedBy TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS kinerjaPeriods (
  id TEXT PRIMARY KEY,
  namaPeriode TEXT NOT NULL,
  modulJson TEXT NOT NULL DEFAULT '[]',
  targetStaffIdsJson TEXT NOT NULL DEFAULT '[]',
  tanggalMulai TEXT NOT NULL,
  tanggalAkhir TEXT NOT NULL,
  batasWaktuJam TEXT NOT NULL DEFAULT '23:59',
  statusOverride TEXT NOT NULL DEFAULT 'AUTO',
  reopenedStaffIdsJson TEXT NOT NULL DEFAULT '[]',
  keterangan TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  createdBy TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS kontrolKerjaTemplates (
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
);

CREATE TABLE IF NOT EXISTS kontrolKerjaLogs (
  id TEXT PRIMARY KEY,
  templateId TEXT NOT NULL,
  staffId TEXT NOT NULL,
  staffNama TEXT NOT NULL,
  tanggal TEXT NOT NULL,
  periodKey TEXT NOT NULL,
  checkedItemsJson TEXT NOT NULL DEFAULT '[]',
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
);
CREATE INDEX IF NOT EXISTS idx_kk_logs_staff ON kontrolKerjaLogs(staffId, tanggal);
CREATE INDEX IF NOT EXISTS idx_kk_logs_tpl ON kontrolKerjaLogs(templateId, periodKey);

CREATE TABLE IF NOT EXISTS kpis (
  id TEXT PRIMARY KEY,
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
);
CREATE INDEX IF NOT EXISTS idx_kpis_staff ON kpis(staffId);
CREATE INDEX IF NOT EXISTS idx_kpis_penilai ON kpis(penilaiId);

CREATE TABLE IF NOT EXISTS programKerja (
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
);
CREATE INDEX IF NOT EXISTS idx_prog_staff ON programKerja(staffId);

CREATE TABLE IF NOT EXISTS lpjRecords (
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
);
CREATE INDEX IF NOT EXISTS idx_lpj_staff ON lpjRecords(staffId);

CREATE TABLE IF NOT EXISTS rabAccounts (
  id TEXT PRIMARY KEY,
  nomorAkun TEXT NOT NULL UNIQUE,
  namaAkun TEXT NOT NULL,
  keterangan TEXT NOT NULL DEFAULT '',
  statusAktif TEXT NOT NULL DEFAULT 'Aktif',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  createdBy TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS rabRecords (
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
);
CREATE INDEX IF NOT EXISTS idx_rab_staff ON rabRecords(staffId);

CREATE TABLE IF NOT EXISTS rapotEvaluations (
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
);

CREATE TABLE IF NOT EXISTS tanggalPenting (
  id TEXT PRIMARY KEY,
  namaKegiatan TEXT NOT NULL,
  tanggalMulai TEXT NOT NULL,
  tanggalSelesai TEXT NOT NULL,
  keterangan TEXT NOT NULL DEFAULT '',
  targetStaffIdsJson TEXT NOT NULL DEFAULT '[]',
  statusAktif TEXT NOT NULL DEFAULT 'Aktif',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  createdBy TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS pengumuman (
  id TEXT PRIMARY KEY,
  judul TEXT NOT NULL,
  isi TEXT NOT NULL,
  targetStaffIdsJson TEXT NOT NULL DEFAULT '[]',
  statusAktif TEXT NOT NULL DEFAULT 'Aktif',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  createdBy TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS kinerjaHistory (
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
);
CREATE INDEX IF NOT EXISTS idx_kh_staff ON kinerjaHistory(staffId);

CREATE TABLE IF NOT EXISTS kinerjaNotifications (
  id TEXT PRIMARY KEY,
  staffId TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'INFO',
  targetMenu TEXT NOT NULL DEFAULT 'kinerja',
  isRead INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_kn_staff ON kinerjaNotifications(staffId, isRead);
