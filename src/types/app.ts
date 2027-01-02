export type DayKey = 'senin' | 'selasa' | 'rabu' | 'kamis' | 'jumat' | 'sabtu' | 'minggu';

export interface DailySchedule {
  jamMasuk: string;
  jamPulang: string;
}

export type WeeklySchedule = Record<DayKey, DailySchedule>;

export type JenisPegawai =
  | 'Pegawai Tetap'
  | 'Pegawai Kontrak 1'
  | 'Pegawai Kontrak 2'
  | 'Pegawai Freelance'
  | 'Training';

export type StatusPegawai = 'Aktif' | 'Tidak Aktif';
export type StatusAkun = 'Aktif' | 'Pending' | 'Tidak Aktif';
export type StaffRole = 'Pegawai' | 'Admin';

export interface StaffProfile {
  id: string;
  uid: string;
  username: string;
  namaLengkap: string;
  email: string;
  noWa: string;
  niy: string;
  tempatLahir: string;
  tanggalLahir: string;
  alamatRumah: string;
  pendidikanTerakhir: string;
  jabatan: string;
  jenisPegawai: JenisPegawai;
  statusPegawai: StatusPegawai;
  statusAkun: StatusAkun;
  role: StaffRole;
  isKepalaUnit: boolean;
  mustChangePassword?: boolean;
  hasSavedPassword?: boolean;
  tanggalMulaiBekerja: string;
  tanggalAkhirKontrak: string;
  statusKontrak: string;
  dokumenSpkUrl?: string;
  dokumenPedomanUrl?: string;
  dokumenPendukungUrl?: string;
  fotoProfilUrl?: string;
  jadwalKerja: WeeklySchedule;
  noRekening: string;
  namaBank: string;
  catatanProfil?: string;
  cutiJatahTahunan: number;
  gajiPokokDefault?: number;
  tunjanganPendidikanDefault?: number;
  tunjanganJabatanDefault?: number;
  tarifKehadiranDefault?: number;
  tarifFreelanceDefault?: number;
  tarifLemburDefault?: number;
  fasilitasNonTunaiDefault?: number;
  allowedGeofenceIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy?: string;
}

export interface StaffDirectoryEntry {
  id: string;
  uid: string;
  username: string;
  namaLengkap: string;
  email?: string;
  noWa?: string;
  niy: string;
  tempatLahir?: string;
  tanggalLahir?: string;
  alamatRumah?: string;
  pendidikanTerakhir?: string;
  jabatan: string;
  jenisPegawai: JenisPegawai;
  statusPegawai: StatusPegawai;
  statusAkun: StatusAkun;
  isKepalaUnit: boolean;
  tanggalMulaiBekerja?: string;
  tanggalAkhirKontrak?: string;
  statusKontrak?: string;
  fotoProfilUrl?: string;
  jadwalKerja?: WeeklySchedule;
}

export interface GeofenceLocation {
  id: string;
  namaLokasi: string;
  alamat: string;
  latitude: number;
  longitude: number;
  radiusMeter: number;
  status: 'Aktif' | 'Tidak Aktif';
  cakupan: 'SEMUA' | 'TERTENTU';
  allowedStaffIds: string[];
  usageCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy?: string;
}

export interface AttendanceRecord {
  id: string;
  staffId: string;
  staffUid: string;
  staffNama: string;
  tanggal: string; // YYYY-MM-DD
  jadwalMasuk?: string;
  jadwalPulang?: string;
  jamCheckIn: string;
  jamCheckOut?: string;
  statusMasuk: string;
  statusPulang?: string;
  statusHari: string;
  lokasiMasukId: string;
  lokasiMasukNama: string;
  jarakMasukMeter: number;
  akurasiMasukMeter?: number;
  latMasuk?: number;
  lngMasuk?: number;
  lokasiPulangId?: string;
  lokasiPulangNama?: string;
  jarakPulangMeter?: number;
  akurasiPulangMeter?: number;
  latPulang?: number;
  lngPulang?: number;
  materiPengajaran?: string;
  alasanMasukLibur?: string;
  alasanTerlambat?: string;
  alasanPulangCepat?: string;
  deviceInfo?: string;
  suspiciousFlag?: boolean;
  suspiciousReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendancePublicSummary {
  id: string;
  staffId: string;
  staffUid: string;
  staffNama: string;
  tanggal: string;
  jamCheckIn?: string;
  jamCheckOut?: string;
  statusMasuk?: string;
  statusHari: string;
  statusIzinCuti?: 'Izin' | 'Cuti' | '';
}

export interface IzinRequest {
  id: string;
  staffId: string;
  staffUid: string;
  nama: string;
  email?: string;
  noWa?: string;
  tanggal: string;
  jenisIzin: string;
  alasan: string;
  penggantiId: string;
  penggantiNama: string;
  tugasDilimpahkan: string;
  pernyataanDisetujui: boolean;
  lampiranUrl?: string;
  status: 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';
  catatanAdmin?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  shareToken?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CutiRequest {
  id: string;
  staffId: string;
  staffUid: string;
  nama: string;
  tanggalMulai: string;
  tanggalBerakhir: string;
  jumlahHari: number;
  jenisCuti: string;
  alasan: string;
  kepalaUnitId: string;
  kepalaUnitUid: string;
  kepalaUnitNama: string;
  penggantiId: string;
  penggantiNama: string;
  penggantiNiy?: string;
  penggantiJabatan?: string;
  tugasDilimpahkan: string;
  pernyataanDisetujui: boolean;
  lampiranUrl?: string;
  statusAdmin: 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';
  catatanAdmin?: string;
  adminReviewedBy?: string;
  adminReviewedAt?: string;
  statusKepalaUnit: 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';
  catatanKepalaUnit?: string;
  kepalaUnitReviewedBy?: string;
  kepalaUnitReviewedAt?: string;
  statusAkhir: 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';
  shareToken?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PayrollRecord {
  id: string;
  staffId: string;
  staffUid: string;
  nama: string;
  email?: string;
  pendidikan?: string;
  jabatan?: string;
  bulan: number;
  tahun: number;
  tahunAjaran: string;
  periodeLabel: string;
  waktuKerja?: string;
  jumlahHadir?: number;
  jumlahTepatWaktu?: number;
  gajiPokok: number;
  tarifKehadiran: number;
  tunjanganKehadiran: number;
  tunjanganPendidikan: number;
  tunjanganJabatan: number;
  tarifFreelance: number;
  jumlahFreelance: number;
  pengajarFreelance: number;
  kasbon: number;
  fasilitasNonTunai: number;
  tarifLembur: number;
  jumlahLembur: number;
  lembur: number;
  totalMukafaah: number;
  noRekening?: string;
  namaBank?: string;
  statusPayroll: 'DRAFT' | 'DIPUBLIKASIKAN';
  publishedAt?: string;
  isSigned: boolean;
  signedAt?: string;
  signatureId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy?: string;
}

export interface PayrollSignature {
  id: string;
  payrollId: string;
  staffId: string;
  staffUid: string;
  nama: string;
  periodeLabel: string;
  tahunAjaran: string;
  totalMukafaah: number;
  signatureDataUrl?: string;
  signatureStoragePath?: string;
  pernyataan: string;
  signedAt: string;
  createdAt?: unknown;
}

export interface Activity {
  id: string;
  namaKegiatan: string;
  lokasi: string;
  lokasiUrl?: string;
  fotoUrl?: string;
  tampilDiTanggalPenting?: boolean;
  tanggal: string;
  tanggalSelesai?: string;
  bulan: number;
  tahun: number;
  jamMulai: string;
  jamSelesai: string;
  tahunAjaran: string;
  targetJenisPegawai?: string[];
  targetStaffIds: string[];
  targetStaffUids: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
}

export interface ActivityAction {
  id: string;
  activityId: string;
  staffId: string;
  staffUid: string;
  nama: string;
  tipeAksi: 'TTD' | 'IZIN';
  alasanIzin?: string;
  saran?: string;
  signatureDataUrl?: string;
  signatureStoragePath?: string;
  actedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeachingJournal {
  id: string;
  staffId: string;
  staffUid: string;
  namaPengajar: string;
  tanggalMengajar: string;
  mataPelajaran: string;
  materiPelajaran: string;
  santriKelas?: string;
  santriAbsen?: string;
  jamMulai: string | number;
  jamSelesai: string | number;
  tahunAjaran: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SantriRecord {
  id: string;
  noUrut: number;
  namaSantri: string;
  kelas: string;
  status: 'Aktif' | 'Nonaktif';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FreelanceStudentAttendance {
  id: string;
  attendanceId: string;
  tanggal: string;
  jamCheckIn: string;
  staffId: string;
  staffUid: string;
  namaPengajar: string;
  emailPengajar?: string;
  materiPengajaran: string;
  santriId: string;
  namaSantri: string;
  kelas: string;
  kehadiranSantri: 'Hadir' | 'Sakit' | 'Izin' | 'Alpa';
  waktuDicatat: string;
  createdAt?: unknown;
}

export interface ResumeCorrection {
  id: string;
  staffId: string;
  bulan: number;
  tahun: number;
  hadirDelta?: number;
  hDelta: number;
  tDelta: number;
  iDelta: number;
  cDelta: number;
  aDelta: number;
  alasan: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SchoolSettings {
  id: string;
  namaSekolah: string;
  logoLoginUrl: string;
  logoHeaderUrl: string;
  versiAplikasi: string;
  runningText?: string;
  visi?: string;
  misi?: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface WhatsAppSettings {
  id: string;
  waEnabled: boolean;
  waAdminPhone: string;
  waNotifyCuti: boolean;
  waNotifyIzin: boolean;
  waNotifyApproval: boolean;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface AppRelease {
  id: string;
  versi: string;
  tanggal: string;
  perubahan: string[];
  createdBy: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

// ============================================================
// MODUL KINERJA & DASHBOARD
// ============================================================

export type KinerjaSubmenuKey =
  | 'jurnal_mengajar'
  | 'kontrol_kerja'
  | 'kpi'
  | 'program_kerja'
  | 'lpj'
  | 'rapot_kinerja';

export type KinerjaPeriodModule = 'kpi' | 'program_kerja' | 'lpj';

export type KinerjaPeriodComputedStatus = 'Belum Dibuka' | 'Sedang Dibuka' | 'Hampir Ditutup' | 'Ditutup';

export interface KinerjaAccessEntry {
  staffId: string;
  jurnalMengajar: boolean;
  kontrolKerja: boolean;
  kpi: boolean;
  programKerja: boolean;
  lpj: boolean;
  rapotKinerja: boolean;
  verifikatorId: string;
  pelihatJurnal?: boolean;
  pelihatKontrol?: boolean;
  pelihatKpi?: boolean;
  pelihatProker?: boolean;
  pelihatLpj?: boolean;
  pelihatTargetStaffIds?: string[];
  izinKeluar?: boolean;
  statusAktif: boolean;
  catatanAdmin: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface KinerjaModuleConfig {
  modul: KinerjaSubmenuKey;
  label: string;
  isActive: boolean;
  periodeDefault: string;
  batasWaktuDefault: string;
  verifikatorDefaultId: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface KinerjaPeriod {
  id: string;
  namaPeriode: string;
  modul: KinerjaPeriodModule[];
  targetStaffIds: string[];
  tanggalMulai: string;
  jamMulai?: string;
  tanggalAkhir: string;
  batasWaktuJam: string;
  statusOverride: 'AUTO' | 'DIBUKA' | 'DITUTUP';
  reopenedStaffIds: string[];
  keterangan: string;
  computedStatus?: KinerjaPeriodComputedStatus;
  sisaHari?: number;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
}

export type KontrolKerjaFrekuensi =
  | 'Harian'
  | 'Pekanan'
  | 'Beberapa Kali Sepekan'
  | 'Dua Pekanan'
  | 'Bulanan'
  | 'Triwulan'
  | 'Semester'
  | 'Tahunan'
  | 'Periode Khusus';

export interface KontrolKerjaTemplate {
  id: string;
  nama: string;
  deskripsi: string;
  checklist: string[];
  assignedStaffIds: string[];
  frekuensi: KontrolKerjaFrekuensi;
  hariPelaksanaan: string[];
  tanggalKhususMulai: string;
  tanggalKhususAkhir: string;
  jamMulai: string;
  jamAkhir: string;
  wajibCatatan: boolean;
  wajibDokumentasi: boolean;
  kpiId: string;
  kpiIds?: string[];
  kpiNomor?: number;
  kpiNama?: string;
  kpiTarget?: number;
  kpiSatuanTarget?: string;
  kpiPeriode?: string;
  kpiStaffNama?: string;
  kpiMetaList?: Array<{
    id: string;
    nomorKpi?: number;
    namaKpi: string;
    targetNilai?: number;
    satuanTarget?: string;
    periodePenilaian?: string;
    staffId?: string;
    staffNama?: string;
  }>;
  programKerjaId: string;
  statusAktif: 'Aktif' | 'Tidak Aktif';
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
}

export interface KontrolKerjaLog {
  id: string;
  templateId: string;
  staffId: string;
  staffNama: string;
  tanggal: string;
  periodKey: string;
  checkedItems: boolean[];
  itemValues?: Array<number | null>;
  itemNotes?: string[];
  subItemChecks?: boolean[][];
  totalItems: number;
  completedItems: number;
  persentase: number;
  catatan: string;
  dokumentasiUrl: string;
  status: 'Draft' | 'Belum Selesai' | 'Sudah Diisi' | 'Selesai';
  isTerlambat: boolean;
  submittedAt: string;
  createdAt?: string;
  updatedAt?: string;
}

export type KpiStatusPenilaian =
  | 'Belum dinilai'
  | 'Tercapai'
  | 'Sebagian tercapai'
  | 'Belum tercapai'
  | 'Perlu revisi';

export interface KpiRecord {
  id: string;
  nomorKpi?: number;
  namaKpi: string;
  sasaran: string;
  indikator: string;
  targetNilai: string;
  satuanTarget: string;
  bobot: number;
  periodePenilaian: string;
  periodId: string;
  staffId: string;
  staffNama: string;
  penilaiId: string;
  penilaiNama: string;
  petunjukPengisian: string;
  statusAktif: 'Aktif' | 'Tidak Aktif';
  realisasi: string;
  catatanPegawai: string;
  dokumentasiUrl: string;
  submittedAt: string;
  statusPenilaian: KpiStatusPenilaian;
  skor: number | null;
  nilaiTertimbang: number;
  catatanPenilai: string;
  evaluatedAt: string;
  evaluatedById: string;
  evaluatedByName: string;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
}

export type WorkflowStatus = 'Draft' | 'Diajukan' | 'Perlu Revisi' | 'Disetujui' | 'Ditolak';

export interface ProgramKerjaRecord {
  id: string;
  staffId: string;
  staffNama: string;
  staffJabatan: string;
  periodId: string;
  periodeLabel: string;
  namaProgram: string;
  kpiId: string;
  kpiNomor?: number;
  kpiNama: string;
  tujuanProgram: string;
  waktuPelaksanaan: string;
  targetProgram: string;
  sasaranProgram: string;
  keteranganTambahan: string;
  status: WorkflowStatus;
  catatanAdmin: string;
  submittedAt: string;
  reviewedBy: string;
  reviewedAt: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface LpjRecord {
  id: string;
  staffId: string;
  staffNama: string;
  staffJabatan: string;
  periodId: string;
  periodeLabel: string;
  jenisLpj: 'PROGRAM_KERJA' | 'MANDIRI';
  programKerjaId: string;
  programKerjaNama: string;
  programKerjaTujuan: string;
  programKerjaWaktu: string;
  targetDirencanakan: string;
  namaKegiatan: string;
  ringkasanPelaksanaan: string;
  realisasiTarget: string;
  waktuPelaksanaan: string;
  kendala: string;
  solusi: string;
  dokumentasiUrl: string;
  status: WorkflowStatus;
  catatanAdmin: string;
  submittedAt: string;
  reviewedBy: string;
  reviewedAt: string;
  createdAt?: string;
  updatedAt?: string;
}

export type RapotJenisPeriode = 'Bulanan' | 'Triwulan' | 'Semester' | 'Tahunan';

export interface RapotEvaluation {
  id: string;
  staffId: string;
  staffNama: string;
  staffJabatan: string;
  staffUnitKerja: string;
  jenisPeriode: RapotJenisPeriode;
  periodeKey: string;
  periodeLabel: string;
  startDate: string;
  endDate: string;
  kelebihan: string;
  perluDitingkatkan: string;
  catatanEvaluator: string;
  rekomendasi: string;
  statusEvaluasi: 'Draft' | 'Selesai' | 'Perlu Revisi';
  isFinalized: boolean;
  finalizedAt: string;
  finalizedBy: string;
  evaluatorId: string;
  evaluatorName: string;
  updatedAt?: string;
  createdAt?: string;
}

export interface RapotBundle {
  evaluation: RapotEvaluation;
  staff: {
    id: string;
    namaLengkap: string;
    jabatan: string;
    jenisPegawai: string;
    niy: string;
    fotoProfilUrl?: string;
  };
  kpis: KpiRecord[];
  kpiTotalBobot: number;
  kpiNilaiAkhir: number;
  kontrolKerja: {
    totalTugas: number;
    selesai: number;
    belumSelesai: number;
    terlambat: number;
    persentase: number;
    catatanList: string[];
  };
  programKerja: {
    total: number;
    disetujui: number;
    belumTerlaksana: number;
    items: ProgramKerjaRecord[];
  };
  lpj: {
    total: number;
    disetujui: number;
    items: LpjRecord[];
  };
  kehadiran: {
    hariKerja: number;
    hadir: number;
    tepatWaktu: number;
    terlambat: number;
    izin: number;
    sakit: number;
    cuti: number;
    tanpaKeterangan: number;
  };
  kegiatan?: {
    total: number;
    hadir: number;
    izin: number;
    belumRespon: number;
    persentase: number;
  };
}

export interface TanggalPentingItem {
  id: string;
  namaKegiatan: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  keterangan: string;
  targetStaffIds: string[];
  activityId?: string;
  lokasi?: string;
  lokasiUrl?: string;
  fotoUrl?: string;
  isLibur?: boolean;
  statusAktif: 'Aktif' | 'Tidak Aktif';
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
}

export interface PengumumanItem {
  id: string;
  judul: string;
  isi: string;
  targetStaffIds: string[];
  statusAktif: 'Aktif' | 'Tidak Aktif';
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
}

export interface KinerjaHistoryItem {
  id: string;
  entityType: string;
  entityId: string;
  staffId: string;
  actorId: string;
  actorName: string;
  action: string;
  fromStatus: string;
  toStatus: string;
  note: string;
  createdAt: string;
}

export interface KinerjaNotificationItem {
  id: string;
  staffId: string;
  title: string;
  message: string;
  type: string;
  targetMenu: string;
  isRead: boolean;
  createdAt: string;
}

export type NotificationCategoryKey =
  | 'slip_gaji'
  | 'berita_acara'
  | 'kegiatan'
  | 'tanggal_penting'
  | 'pengumuman'
  | 'izin_cuti'
  | 'izin_keluar'
  | 'periode_kinerja'
  | 'tugas_kinerja'
  | 'pengingat_absensi';

export interface NotificationCategoryRule {
  key: NotificationCategoryKey;
  label: string;
  description: string;
  enabled: boolean;
  showInAppBanner: boolean;
  sendPush: boolean;
  timingMode: 'LANGSUNG' | 'TERJADWAL';
  scheduleTime: string; // HH:mm WIB
  daysBefore: number[]; // e.g., [1, 0] for H-1 and Hari-H; empty = immediate/always
  activeStartTime: string; // HH:mm WIB
  activeEndTime: string; // HH:mm WIB
  recipientStaffIds?: string[]; // Optional specific staff recipients (used by izin_keluar)
}

export interface NotificationControlSettings {
  id: string;
  masterEnabled: boolean;
  globalActiveStartTime: string;
  globalActiveEndTime: string;
  globalActiveDays: DayKey[];
  absensiReminderCheckInTime: string;
  absensiReminderCheckOutTime: string;
  categories: Record<NotificationCategoryKey, NotificationCategoryRule>;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ScheduledNotificationItem {
  id: string;
  category: string;
  title: string;
  message: string;
  targetMenu: string;
  targetStaffIds: string[];
  scheduledDate: string;
  scheduledTime: string;
  scheduledAtUtc: string;
  sendPush: boolean;
  showInApp: boolean;
  sourceTag?: string;
  status: 'PENDING' | 'SENT' | 'CANCELLED';
  sentAt?: string;
  createdBy?: string;
  createdAt?: string;
}

export interface BeritaAcaraRecord {
  id: string;
  staffId: string;
  staffNama: string;
  staffJabatan: string;
  tanggal: string;
  kegiatan: string;
  keterangan: string;
  berkasUrl: string;
  isSigned?: boolean;
  signedAt?: string;
  signatureDataUrl?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeActivityFeedItem {
  id: string;
  staffId: string;
  staffNama: string;
  staffJabatan: string;
  fotoProfilUrl?: string;
  category: 'absensi' | 'perizinan' | 'ttd' | 'jurnal';
  actionTitle: string;
  detailText: string;
  badgeLabel: string;
  isoDate: string;
  activeUntilIsoDate?: string;
  timeLabel: string;
  sortKey: number;
  iconKind: 'checkin' | 'checkout' | 'izin' | 'cuti' | 'ttd_kegiatan' | 'ttd_mukafaah' | 'jurnal';
  attachmentUrl?: string;
  izinRecord?: IzinRequest;
  cutiRecord?: CutiRequest;
}

export interface IzinKeluarRecord {
  id: string;
  staffId: string;
  staffNama: string;
  staffJabatan: string;
  tanggal: string;
  keperluan: string;
  jamMulai: string;
  jamSelesai: string;
  durasiMenit: number;
  pelimpahanTugas: string;
  createdAt: string;
  updatedAt: string;
}

export type PublicPermitResponse =
  | {
      kind: 'izin';
      permit: IzinRequest;
      school: Pick<SchoolSettings, 'id' | 'namaSekolah' | 'logoHeaderUrl' | 'logoLoginUrl' | 'versiAplikasi'>;
      signers: StaffDirectoryEntry[];
    }
  | {
      kind: 'cuti';
      permit: CutiRequest;
      school: Pick<SchoolSettings, 'id' | 'namaSekolah' | 'logoHeaderUrl' | 'logoLoginUrl' | 'versiAplikasi'>;
      signers: StaffDirectoryEntry[];
    };



