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
  tanggalMulaiBekerja: string;
  tanggalAkhirKontrak: string;
  statusKontrak: string;
  dokumenSpkUrl?: string;
  dokumenPedomanUrl?: string;
  dokumenPendukungUrl?: string;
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
  status: 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';
  catatanAdmin?: string;
  reviewedBy?: string;
  reviewedAt?: string;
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
  statusAdmin: 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';
  catatanAdmin?: string;
  adminReviewedBy?: string;
  adminReviewedAt?: string;
  statusKepalaUnit: 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';
  catatanKepalaUnit?: string;
  kepalaUnitReviewedBy?: string;
  kepalaUnitReviewedAt?: string;
  statusAkhir: 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PayrollRecord {
  id: string;
  staffId: string;
  staffUid: string;
  nama: string;
  email?: string;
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
  tanggal: string;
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
  santriAbsen?: string;
  jamMulai: number;
  jamSelesai: number;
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
