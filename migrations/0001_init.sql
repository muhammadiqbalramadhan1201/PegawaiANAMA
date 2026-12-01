CREATE TABLE IF NOT EXISTS staff (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  passwordHash TEXT NOT NULL DEFAULT '',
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
);

CREATE TABLE IF NOT EXISTS sessions (
  tokenHash TEXT PRIMARY KEY,
  staffId TEXT NOT NULL,
  expiresAt INTEGER NOT NULL,
  createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS geofences (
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
);

CREATE TABLE IF NOT EXISTS attendance (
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
  deviceInfo TEXT NOT NULL DEFAULT '',
  suspiciousFlag INTEGER NOT NULL DEFAULT 0,
  suspiciousReason TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attendance_staff_date ON attendance(staffId, tanggal);
CREATE INDEX IF NOT EXISTS idx_attendance_tanggal ON attendance(tanggal);

CREATE TABLE IF NOT EXISTS izinRequests (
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
  status TEXT NOT NULL DEFAULT 'MENUNGGU',
  catatanAdmin TEXT NOT NULL DEFAULT '',
  reviewedBy TEXT NOT NULL DEFAULT '',
  reviewedAt TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_izin_staff ON izinRequests(staffId);

CREATE TABLE IF NOT EXISTS cutiRequests (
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
);

CREATE INDEX IF NOT EXISTS idx_cuti_staff ON cutiRequests(staffId);
CREATE INDEX IF NOT EXISTS idx_cuti_ku ON cutiRequests(kepalaUnitId);

CREATE TABLE IF NOT EXISTS payroll (
  id TEXT PRIMARY KEY,
  staffId TEXT NOT NULL,
  staffUid TEXT NOT NULL,
  nama TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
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
);

CREATE INDEX IF NOT EXISTS idx_payroll_staff ON payroll(staffId);

CREATE TABLE IF NOT EXISTS payrollSignatures (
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
);

CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY,
  namaKegiatan TEXT NOT NULL,
  lokasi TEXT NOT NULL,
  tanggal TEXT NOT NULL,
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
);

CREATE TABLE IF NOT EXISTS activityActions (
  id TEXT PRIMARY KEY,
  activityId TEXT NOT NULL,
  staffId TEXT NOT NULL,
  staffUid TEXT NOT NULL,
  nama TEXT NOT NULL,
  tipeAksi TEXT NOT NULL,
  alasanIzin TEXT NOT NULL DEFAULT '',
  signatureDataUrl TEXT NOT NULL DEFAULT '',
  signatureStoragePath TEXT NOT NULL DEFAULT '',
  actedAt TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS teachingJournals (
  id TEXT PRIMARY KEY,
  staffId TEXT NOT NULL,
  staffUid TEXT NOT NULL,
  namaPengajar TEXT NOT NULL,
  tanggalMengajar TEXT NOT NULL,
  mataPelajaran TEXT NOT NULL,
  materiPelajaran TEXT NOT NULL,
  santriAbsen TEXT NOT NULL DEFAULT '',
  jamMulai INTEGER NOT NULL,
  jamSelesai INTEGER NOT NULL,
  tahunAjaran TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS santri (
  id TEXT PRIMARY KEY,
  noUrut INTEGER NOT NULL,
  namaSantri TEXT NOT NULL,
  kelas TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Aktif',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS freelanceStudentAttendance (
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
);

CREATE TABLE IF NOT EXISTS resumeCorrections (
  id TEXT PRIMARY KEY,
  staffId TEXT NOT NULL,
  bulan INTEGER NOT NULL,
  tahun INTEGER NOT NULL,
  hDelta INTEGER NOT NULL DEFAULT 0,
  tDelta INTEGER NOT NULL DEFAULT 0,
  iDelta INTEGER NOT NULL DEFAULT 0,
  cDelta INTEGER NOT NULL DEFAULT 0,
  aDelta INTEGER NOT NULL DEFAULT 0,
  alasan TEXT NOT NULL,
  updatedBy TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  id TEXT PRIMARY KEY,
  dataJson TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  updatedBy TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS appReleases (
  id TEXT PRIMARY KEY,
  versi TEXT NOT NULL,
  tanggal TEXT NOT NULL,
  perubahanJson TEXT NOT NULL DEFAULT '[]',
  createdBy TEXT NOT NULL,
  createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auditLogs (
  id TEXT PRIMARY KEY,
  actorUid TEXT NOT NULL,
  actorEmail TEXT NOT NULL,
  actorRole TEXT NOT NULL,
  action TEXT NOT NULL,
  targetCollection TEXT NOT NULL,
  targetId TEXT NOT NULL,
  summary TEXT NOT NULL,
  createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS uploadedFiles (
  id TEXT PRIMARY KEY,
  mimeType TEXT NOT NULL,
  fileName TEXT NOT NULL,
  dataBase64 TEXT NOT NULL,
  createdBy TEXT NOT NULL,
  createdAt TEXT NOT NULL
);
