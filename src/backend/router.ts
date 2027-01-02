import {
  buildClearSessionCookie,
  buildSessionCookie,
  createPermitShareToken,
  createSession,
  decryptStaffPassword,
  encryptStaffPassword,
  hashPassword,
  isHttpsRequest,
  resolveSessionStaffId,
  revokeAllSessionsForStaff,
  revokeSession,
  sha256Hex,
  verifyPassword,
  verifyPermitShareToken,
} from './auth';
import type { DbAdapter } from './db';
import { getAutoAppVersion } from './appVersion';
import { ensureSchema } from './schema';
import { handleKinerjaApiRequest } from './kinerjaRouter';
import {
  getVapidPublicKey,
  isAllowedPushEndpoint,
  sendWebPushToStaffIds,
  type VapidEnv,
} from './webPush';
import {
  dispatchNotificationEvent,
  getNotificationControls,
  jakartaDateTimeToUtcIso,
  mapScheduledNotificationRow,
  mergeNotificationControls,
  processDueScheduledNotifications,
} from './notificationControl';
import type {
  Activity,
  ActivityAction,
  AppRelease,
  AttendancePublicSummary,
  AttendanceRecord,
  AuditLog,
  CutiRequest,
  DayKey,
  EmployeeActivityFeedItem,
  FreelanceStudentAttendance,
  GeofenceLocation,
  IzinRequest,
  NotificationControlSettings,
  PayrollRecord,
  PayrollSignature,
  PublicPermitResponse,
  ResumeCorrection,
  SchoolSettings,
  StaffDirectoryEntry,
  StaffProfile,
  TeachingJournal,
  WeeklySchedule,
  WhatsAppSettings,
} from '../types/app';
import {
  ATTENDANCE_LATE_TOLERANCE_MINUTES,
  computePayrollTotal,
  createDefaultSchedule,
  formatActivitySignLockedMessage,
  formatTanggalID,
  formatTanggalRentangID,
  generateId,
  getDayKeyFromIsoDate,
  getEffectiveStatusMasuk,
  hasActivityStarted,
  haversineDistanceMeters,
  isKepalaUnitJabatan,
  NAMA_BULAN,
  normalizeSafeDocUrl,
  sanitizeId,
  sanitizeSafeUrl,
} from '../lib/utils';

const APP_PUBLIC_URL = 'pegawaiman.web.id';

function stripHeaderQuotes(raw: string | null): string {
  return String(raw || '').trim().replace(/^["']+|["']+$/g, '').trim();
}

function formatChPlatformVersion(raw: string): string {
  const parts = raw.split('.').map((p) => p.trim());
  const major = parts[0];
  const minor = parts[1];
  if (!major || major === '0' || !/^\d+$/.test(major)) return '';
  if (minor && minor !== '0' && /^\d+$/.test(minor)) return `${major}.${minor}`;
  return major;
}

function isWeakDeviceInfo(info: string): boolean {
  const s = info.trim();
  if (!s) return true;
  if (/Android\s+10;\s*K\b/i.test(s)) return true;
  if (/^Android(?:\s+[\d.]+)?(?:\s*\((?:Chrome|WebView|Edge|Opera|Firefox|Samsung Internet|Mi Browser|OPPO Browser|Vivo Browser)\))?$/i.test(s)) {
    return true;
  }
  return false;
}

function resolveServerDeviceInfo(request: Request, rawClientDeviceInfo: unknown): string {
  const clientInfo = String(rawClientDeviceInfo || '').trim().slice(0, 300);
  const chModel = stripHeaderQuotes(request.headers.get('sec-ch-ua-model'));
  const chPlatform = stripHeaderQuotes(request.headers.get('sec-ch-ua-platform'));
  const chPlatformVer = formatChPlatformVersion(stripHeaderQuotes(request.headers.get('sec-ch-ua-platform-version')));

  const usableChModel =
    chModel && chModel.length >= 2 && chModel !== 'K' && chModel.toLowerCase() !== 'wv' ? chModel : '';

  if (usableChModel && isWeakDeviceInfo(clientInfo)) {
    const platLabel = /Android/i.test(chPlatform) || /Android/i.test(clientInfo)
      ? chPlatformVer ? `Android ${chPlatformVer}` : 'Android'
      : chPlatform ? (chPlatformVer ? `${chPlatform} ${chPlatformVer}` : chPlatform) : '';
    return (platLabel ? `${usableChModel} (${platLabel})` : usableChModel).slice(0, 300);
  }

  // Upgrade a reduced "Android 10; K" UA or bare "Android 10" with real Sec-CH-UA-Platform-Version when model isn't exposed
  if (chPlatformVer && (/Android/i.test(chPlatform) || /Android/i.test(clientInfo)) && isWeakDeviceInfo(clientInfo)) {
    const browserHintMatch = clientInfo.match(/\((Chrome|WebView|Edge|Opera|Firefox|Samsung Internet|Mi Browser|OPPO Browser|Vivo Browser)\)/i);
    const suffix = browserHintMatch ? ` (${browserHintMatch[1]})` : '';
    return `Android ${chPlatformVer}${suffix}`.slice(0, 300);
  }

  return clientInfo;
}

export interface AppEnv extends VapidEnv {
  SESSION_SECRET?: string;
  PASSWORD_VAULT_SECRET?: string;
  FONNTE_TOKEN?: string;
  ADMIN_BOOTSTRAP_USERNAME?: string;
  ADMIN_BOOTSTRAP_PASSWORD?: string;
}

const DEFAULT_SCHOOL: SchoolSettings = {
  id: 'school',
  namaSekolah: "Ma'had An-Nama'",
  logoLoginUrl: '',
  logoHeaderUrl: '',
  versiAplikasi: getAutoAppVersion(),
  runningText: '',
  visi: '',
  misi: '',
};

const DEFAULT_WA: WhatsAppSettings = {
  id: 'whatsapp',
  waEnabled: true,
  waAdminPhone: '',
  waNotifyCuti: true,
  waNotifyIzin: true,
  waNotifyApproval: true,
};

function hhmmToMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || '').trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function getJakartaNow(date = new Date()) {
  const now = date;
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hourStr = map.hour === '24' ? '00' : map.hour;
  const isoDate = `${map.year}-${map.month}-${map.day}`;
  const formattedDate = `${map.day}/${map.month}/${map.year}`;
  const hhmm = `${hourStr}:${map.minute}`;
  const hhmmss = `${hourStr}:${map.minute}:${map.second}`;

  const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jakarta', weekday: 'short' }).format(now);
  const dayMap: Record<string, DayKey> = {
    Mon: 'senin',
    Tue: 'selasa',
    Wed: 'rabu',
    Thu: 'kamis',
    Fri: 'jumat',
    Sat: 'sabtu',
    Sun: 'minggu',
  };
  return {
    isoTimestamp: now.toISOString(),
    isoDate,
    formattedDate,
    hhmm,
    hhmmss,
    dayKey: dayMap[wd] || 'senin',
  };
}

function formatJakartaDateTime(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '-';
  if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) return s;
  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime())) return s;
  const parts = getJakartaNow(parsed);
  return `${parts.formattedDate} ${parts.hhmm}`;
}

function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function errorResponse(error: string, status = 400): Response {
  return jsonResponse({ error }, status);
}

function verifyCookieMutationCsrf(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (request.headers.get('x-requested-with')) return true;
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = (
      request.headers.get('x-forwarded-host') ||
      request.headers.get('host') ||
      new URL(request.url).host
    ).toLowerCase();
    return Boolean(originHost && expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}

async function readJson<T = Record<string, unknown>>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    return {} as T;
  }
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeUsername(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
}

function mapStaffRow(row: Record<string, unknown>): StaffProfile {
  return {
    id: String(row.id),
    uid: String(row.uid || row.id),
    username: String(row.username || ''),
    namaLengkap: String(row.namaLengkap || ''),
    email: String(row.email || ''),
    noWa: String(row.noWa || ''),
    niy: String(row.niy || ''),
    tempatLahir: String(row.tempatLahir || ''),
    tanggalLahir: String(row.tanggalLahir || ''),
    alamatRumah: String(row.alamatRumah || ''),
    pendidikanTerakhir: String(row.pendidikanTerakhir || 'S1'),
    jabatan: String(row.jabatan || ''),
    jenisPegawai: (row.jenisPegawai as StaffProfile['jenisPegawai']) || 'Pegawai Tetap',
    statusPegawai: (row.statusPegawai as StaffProfile['statusPegawai']) || 'Aktif',
    statusAkun: (row.statusAkun as StaffProfile['statusAkun']) || 'Aktif',
    role: (row.role as StaffProfile['role']) || 'Pegawai',
    isKepalaUnit: Boolean(row.isKepalaUnit),
    mustChangePassword: Boolean(row.mustChangePassword),
    tanggalMulaiBekerja: String(row.tanggalMulaiBekerja || ''),
    tanggalAkhirKontrak: String(row.tanggalAkhirKontrak || ''),
    statusKontrak: String(row.statusKontrak || ''),
    dokumenSpkUrl: String(row.dokumenSpkUrl || ''),
    dokumenPedomanUrl: String(row.dokumenPedomanUrl || ''),
    dokumenPendukungUrl: String(row.dokumenPendukungUrl || ''),
    fotoProfilUrl: String(row.fotoProfilUrl || ''),
    jadwalKerja: safeJsonParse<WeeklySchedule>(row.jadwalKerjaJson, createDefaultSchedule()),
    noRekening: String(row.noRekening || ''),
    namaBank: String(row.namaBank || ''),
    catatanProfil: String(row.catatanProfil || ''),
    cutiJatahTahunan: Number(row.cutiJatahTahunan ?? 12),
    gajiPokokDefault: Number(row.gajiPokokDefault ?? 0),
    tunjanganPendidikanDefault: Number(row.tunjanganPendidikanDefault ?? 0),
    tunjanganJabatanDefault: Number(row.tunjanganJabatanDefault ?? 0),
    tarifKehadiranDefault: Number(row.tarifKehadiranDefault ?? 0),
    tarifFreelanceDefault: Number(row.tarifFreelanceDefault ?? 0),
    tarifLemburDefault: Number(row.tarifLemburDefault ?? 0),
    fasilitasNonTunaiDefault: Number(row.fasilitasNonTunaiDefault ?? 0),
    allowedGeofenceIds: safeJsonParse<string[]>(row.allowedGeofenceIdsJson, []),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    createdBy: String(row.createdBy || ''),
    updatedBy: String(row.updatedBy || ''),
  };
}

function mapGeofenceRow(row: Record<string, unknown>): GeofenceLocation {
  return {
    id: String(row.id),
    namaLokasi: String(row.namaLokasi || ''),
    alamat: String(row.alamat || ''),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    radiusMeter: Number(row.radiusMeter || 100),
    status: (row.status as GeofenceLocation['status']) || 'Aktif',
    cakupan: (row.cakupan as GeofenceLocation['cakupan']) || 'SEMUA',
    allowedStaffIds: safeJsonParse<string[]>(row.allowedStaffIdsJson, []),
    usageCount: Number(row.usageCount || 0),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    createdBy: String(row.createdBy || ''),
    updatedBy: String(row.updatedBy || ''),
  };
}

function mapAttendanceRow(row: Record<string, unknown>): AttendanceRecord {
  return {
    id: String(row.id),
    staffId: String(row.staffId),
    staffUid: String(row.staffUid),
    staffNama: String(row.staffNama),
    tanggal: String(row.tanggal),
    jadwalMasuk: String(row.jadwalMasuk || ''),
    jadwalPulang: String(row.jadwalPulang || ''),
    jamCheckIn: String(row.jamCheckIn || ''),
    jamCheckOut: String(row.jamCheckOut || ''),
    statusMasuk: String(row.statusMasuk || ''),
    statusPulang: String(row.statusPulang || ''),
    statusHari: String(row.statusHari || ''),
    lokasiMasukId: String(row.lokasiMasukId || ''),
    lokasiMasukNama: String(row.lokasiMasukNama || ''),
    jarakMasukMeter: Number(row.jarakMasukMeter || 0),
    akurasiMasukMeter: row.akurasiMasukMeter != null ? Number(row.akurasiMasukMeter) : undefined,
    latMasuk: row.latMasuk != null ? Number(row.latMasuk) : undefined,
    lngMasuk: row.lngMasuk != null ? Number(row.lngMasuk) : undefined,
    lokasiPulangId: String(row.lokasiPulangId || ''),
    lokasiPulangNama: String(row.lokasiPulangNama || ''),
    jarakPulangMeter: row.jarakPulangMeter != null ? Number(row.jarakPulangMeter) : undefined,
    akurasiPulangMeter: row.akurasiPulangMeter != null ? Number(row.akurasiPulangMeter) : undefined,
    latPulang: row.latPulang != null ? Number(row.latPulang) : undefined,
    lngPulang: row.lngPulang != null ? Number(row.lngPulang) : undefined,
    materiPengajaran: String(row.materiPengajaran || ''),
    alasanMasukLibur: String(row.alasanMasukLibur || ''),
    alasanTerlambat: String(row.alasanTerlambat || ''),
    alasanPulangCepat: String(row.alasanPulangCepat || ''),
    deviceInfo: String(row.deviceInfo || ''),
    suspiciousFlag: Boolean(row.suspiciousFlag),
    suspiciousReason: String(row.suspiciousReason || ''),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapPayrollRow(row: Record<string, unknown>): PayrollRecord {
  return {
    id: String(row.id),
    staffId: String(row.staffId),
    staffUid: String(row.staffUid),
    nama: String(row.nama),
    email: String(row.email || ''),
    pendidikan: String(row.pendidikan || ''),
    jabatan: String(row.jabatan || ''),
    bulan: Number(row.bulan),
    tahun: Number(row.tahun),
    tahunAjaran: String(row.tahunAjaran),
    periodeLabel: String(row.periodeLabel),
    waktuKerja: String(row.waktuKerja || ''),
    jumlahHadir: Number(row.jumlahHadir || 0),
    jumlahTepatWaktu: Number(row.jumlahTepatWaktu || 0),
    gajiPokok: Number(row.gajiPokok || 0),
    tarifKehadiran: Number(row.tarifKehadiran || 0),
    tunjanganKehadiran: Number(row.tunjanganKehadiran || 0),
    tunjanganPendidikan: Number(row.tunjanganPendidikan || 0),
    tunjanganJabatan: Number(row.tunjanganJabatan || 0),
    tarifFreelance: Number(row.tarifFreelance || 0),
    jumlahFreelance: Number(row.jumlahFreelance || 0),
    pengajarFreelance: Number(row.pengajarFreelance || 0),
    kasbon: Number(row.kasbon || 0),
    fasilitasNonTunai: Number(row.fasilitasNonTunai || 0),
    tarifLembur: Number(row.tarifLembur || 0),
    jumlahLembur: Number(row.jumlahLembur || 0),
    lembur: Number(row.lembur || 0),
    totalMukafaah: Number(row.totalMukafaah || 0),
    noRekening: String(row.noRekening || ''),
    namaBank: String(row.namaBank || ''),
    statusPayroll: (row.statusPayroll as PayrollRecord['statusPayroll']) || 'DRAFT',
    publishedAt: String(row.publishedAt || ''),
    isSigned: Boolean(row.isSigned),
    signedAt: String(row.signedAt || ''),
    signatureId: String(row.signatureId || ''),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    createdBy: String(row.createdBy || ''),
    updatedBy: String(row.updatedBy || ''),
  };
}

function mapActivityRow(row: Record<string, unknown>): Activity {
  return {
    id: String(row.id),
    namaKegiatan: String(row.namaKegiatan),
    lokasi: String(row.lokasi),
    lokasiUrl: String(row.lokasiUrl || ''),
    fotoUrl: String(row.fotoUrl || ''),
    tampilDiTanggalPenting: Boolean(row.tampilDiTanggalPenting),
    tanggal: String(row.tanggal),
    tanggalSelesai: String(row.tanggalSelesai || row.tanggal || ''),
    bulan: Number(row.bulan),
    tahun: Number(row.tahun),
    jamMulai: String(row.jamMulai),
    jamSelesai: String(row.jamSelesai),
    tahunAjaran: String(row.tahunAjaran),
    targetJenisPegawai: safeJsonParse<string[]>(row.targetJenisPegawaiJson, []),
    targetStaffIds: safeJsonParse<string[]>(row.targetStaffIdsJson, []),
    targetStaffUids: safeJsonParse<string[]>(row.targetStaffUidsJson, []),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    createdBy: String(row.createdBy || ''),
  };
}

async function getSettingDoc<T>(db: DbAdapter, id: string, fallback: T): Promise<T> {
  const row = await db.prepare('SELECT dataJson FROM settings WHERE id = ? LIMIT 1').bind(id).first<{ dataJson: string }>();
  if (!row) return fallback;
  return { ...fallback, ...safeJsonParse<Partial<T>>(row.dataJson, {}) };
}

async function writeAudit(
  db: DbAdapter,
  actor: { id: string; username: string; role: string },
  action: string,
  targetCollection: string,
  targetId: string,
  summary: string
) {
  const id = generateId('log');
  await db
    .prepare(
      'INSERT INTO auditLogs (id, actorUid, actorEmail, actorRole, action, targetCollection, targetId, summary, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(
      id,
      actor.id,
      actor.username.slice(0, 150),
      actor.role.slice(0, 40),
      action.slice(0, 80),
      targetCollection.slice(0, 60),
      targetId.slice(0, 128),
      summary.slice(0, 400),
      new Date().toISOString()
    )
    .run();
}

function normalizeWaPhone(raw: string): string {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

async function resolveAdminPhones(db: DbAdapter, wa: WhatsAppSettings): Promise<string[]> {
  const phones = new Set<string>();
  for (const part of String(wa.waAdminPhone || '').split(',')) {
    const normalized = normalizeWaPhone(part);
    if (normalized) phones.add(normalized);
  }
  if (phones.size === 0) {
    const res = await db
      .prepare("SELECT noWa FROM staff WHERE role = 'Admin' AND statusPegawai = 'Aktif' AND statusAkun = 'Aktif' AND noWa != ''")
      .all<{ noWa: string }>();
    for (const row of res.results) {
      const normalized = normalizeWaPhone(row.noWa);
      if (normalized) phones.add(normalized);
    }
  }
  return Array.from(phones);
}

async function resolveAdminStaffIds(db: DbAdapter): Promise<string[]> {
  const res = await db
    .prepare("SELECT id FROM staff WHERE role = 'Admin' AND statusPegawai = 'Aktif' AND statusAkun = 'Aktif'")
    .all<{ id: string }>();
  return res.results.map((r) => String(r.id)).filter(Boolean);
}

async function resolveNonFreelanceStaffIds(db: DbAdapter, excludeIds: string[] = []): Promise<string[]> {
  const excludeSet = new Set(excludeIds.map((id) => sanitizeId(String(id || ''))).filter(Boolean));
  const res = await db
    .prepare(
      "SELECT id FROM staff WHERE statusPegawai = 'Aktif' AND statusAkun = 'Aktif' AND COALESCE(jenisPegawai, '') != 'Pegawai Freelance'"
    )
    .all<{ id: string }>();
  return res.results.map((r) => String(r.id)).filter((id) => Boolean(id) && !excludeSet.has(id));
}

async function resolveStaffInfo(
  db: DbAdapter,
  staffId: string,
  fallbackNoWa?: unknown
): Promise<{ noWa: string; jabatan: string; namaLengkap: string }> {
  const row = await db
    .prepare('SELECT noWa, jabatan, namaLengkap FROM staff WHERE id = ? LIMIT 1')
    .bind(staffId)
    .first<{ noWa: string; jabatan: string; namaLengkap: string }>();
  return {
    noWa: normalizeWaPhone(String(row?.noWa || fallbackNoWa || '')),
    jabatan: String(row?.jabatan || '-'),
    namaLengkap: String(row?.namaLengkap || ''),
  };
}

function formatCutiTanggalLabel(start: string, end: string): string {
  if (!start) return '-';
  if (!end || end === start) return formatTanggalID(start);
  return `${formatTanggalID(start)} s/d ${formatTanggalID(end)}`;
}

async function resolveFonnteToken(
  env: AppEnv,
  db: DbAdapter
): Promise<{ token: string; source: 'db' | 'env' | 'none' }> {
  const secretDoc = await getSettingDoc<{ token?: string }>(db, 'whatsapp_secret', {});
  const dbToken = String(secretDoc?.token || '').trim();
  if (dbToken) return { token: dbToken, source: 'db' };
  const envToken = String(env.FONNTE_TOKEN || '').trim();
  if (envToken) return { token: envToken, source: 'env' };
  return { token: '', source: 'none' };
}

function maskSecretToken(token: string): string {
  const clean = token.trim();
  if (!clean) return '';
  if (clean.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(12, clean.length - 4))}${clean.slice(-4)}`;
}

async function sendFonnteWhatsApp(
  env: AppEnv,
  db: DbAdapter,
  target: string,
  message: string
): Promise<{ sent: boolean; configured: boolean; message: string }> {
  const { token } = await resolveFonnteToken(env, db);
  if (!token) {
    return {
      sent: false,
      configured: false,
      message: 'Token Fonnte belum dikonfigurasi. Tambahkan token di Master Data → Sekolah & WA.',
    };
  }
  const cleanPhone = normalizeWaPhone(target);
  if (!cleanPhone) {
    return { sent: false, configured: true, message: 'Nomor WhatsApp tujuan tidak valid.' };
  }
  try {
    const body = new URLSearchParams();
    body.set('target', cleanPhone);
    body.set('message', message);
    const resp = await fetch('https://api.fonnte.com/send', {
      method: 'POST',
      headers: { Authorization: token },
      body,
    });
    const payload = (await resp.json().catch(() => ({}))) as { status?: boolean; reason?: string; detail?: string };
    if (!resp.ok || payload.status === false) {
      return {
        sent: false,
        configured: true,
        message: payload.reason || payload.detail || 'Fonnte gagal mengirim pesan.',
      };
    }
    return { sent: true, configured: true, message: 'Notifikasi WhatsApp berhasil dikirim.' };
  } catch (err) {
    return {
      sent: false,
      configured: true,
      message: err instanceof Error ? err.message : 'Gagal menghubungi layanan Fonnte.',
    };
  }
}

async function getAuthenticatedStaff(
  db: DbAdapter,
  request: Request
): Promise<{ staff: StaffProfile; viaCookie: boolean } | null> {
  const resolved = await resolveSessionStaffId(db, request);
  if (!resolved) return null;
  const row = await db.prepare('SELECT * FROM staff WHERE id = ? LIMIT 1').bind(resolved.staffId).first<Record<string, unknown>>();
  if (!row) return null;
  const staff = mapStaffRow(row);
  if (staff.statusPegawai === 'Tidak Aktif' || staff.statusAkun !== 'Aktif') return null;
  return { staff, viaCookie: resolved.viaCookie };
}

function isAllowedUploadMime(mime: string): boolean {
  return ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(mime);
}

export async function handleApiRequest(request: Request, db: DbAdapter, env: AppEnv): Promise<Response> {
  await ensureSchema(db);
  const vaultSecret = env.PASSWORD_VAULT_SECRET || env.SESSION_SECRET;

  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  // --- Public Endpoints ---
  if (method === 'GET' && path === '/api/health') {
    const serverTime = getJakartaNow();
    const { token } = await resolveFonnteToken(env, db);
    return jsonResponse({
      ok: true,
      timezone: 'Asia/Jakarta',
      serverTime,
      runtime: 'cloudflare-d1-ready',
      fonnteConfigured: Boolean(token),
    });
  }

  if (method === 'GET' && path === '/api/server-time') {
    return jsonResponse(getJakartaNow());
  }

  if (method === 'GET' && path === '/api/settings/public') {
    const rawSchool = await getSettingDoc<SchoolSettings>(db, 'school', DEFAULT_SCHOOL);
    const school: SchoolSettings = {
      id: rawSchool.id,
      namaSekolah: rawSchool.namaSekolah,
      logoLoginUrl: rawSchool.logoLoginUrl,
      logoHeaderUrl: rawSchool.logoHeaderUrl,
      versiAplikasi: getAutoAppVersion(),
      runningText: String(rawSchool.runningText || ''),
      visi: String(rawSchool.visi || ''),
      misi: String(rawSchool.misi || ''),
    };
    const adminRow = await db.prepare("SELECT COUNT(*) AS cnt FROM staff WHERE role = 'Admin'").first<{ cnt: number }>();
    const hasAdmin = Number(adminRow?.cnt || 0) > 0;
    const hasEnvBootstrap = Boolean((env.ADMIN_BOOTSTRAP_PASSWORD || '').trim());
    const { token: fonnteToken } = await resolveFonnteToken(env, db);
    const wa = await getSettingDoc<WhatsAppSettings>(db, 'whatsapp', DEFAULT_WA);
    const adminPhones = await resolveAdminPhones(db, wa);
    return jsonResponse({
      school,
      needsBootstrap: !hasAdmin && !hasEnvBootstrap,
      hasAdmin,
      fonnteConfigured: Boolean(fonnteToken),
      adminWaPhone: adminPhones[0] || '',
    });
  }

  if (method === 'GET' && path === '/api/public/permit') {
    const token = String(url.searchParams.get('token') || '').trim();
    const verified = await verifyPermitShareToken(db, token, vaultSecret);
    if (!verified) {
      return errorResponse('Tautan berkas perizinan tidak valid.', 403);
    }

    const rawSchool = await getSettingDoc<SchoolSettings>(db, 'school', DEFAULT_SCHOOL);
    const school = {
      id: rawSchool.id,
      namaSekolah: rawSchool.namaSekolah,
      logoLoginUrl: rawSchool.logoLoginUrl,
      logoHeaderUrl: rawSchool.logoHeaderUrl,
      versiAplikasi: getAutoAppVersion(),
    };

    const loadMinimalSigners = async (
      staffIds: string[],
      usernames: string[]
    ): Promise<StaffDirectoryEntry[]> => {
      const seen = new Map<string, StaffDirectoryEntry>();
      const cleanIds = Array.from(new Set(staffIds.map((s) => sanitizeId(String(s || ''))).filter(Boolean)));
      const cleanUsers = Array.from(
        new Set(usernames.map((u) => String(u || '').trim().toLowerCase()).filter(Boolean))
      );

      for (const sid of cleanIds) {
        const sRow = await db
          .prepare(
            'SELECT id, uid, username, namaLengkap, niy, jabatan, jenisPegawai, statusPegawai, statusAkun, isKepalaUnit FROM staff WHERE id = ? LIMIT 1'
          )
          .bind(sid)
          .first<Record<string, unknown>>();
        if (sRow) {
          seen.set(String(sRow.id), {
            id: String(sRow.id),
            uid: String(sRow.uid),
            username: String(sRow.username),
            namaLengkap: String(sRow.namaLengkap),
            niy: String(sRow.niy || ''),
            jabatan: String(sRow.jabatan || ''),
            jenisPegawai: sRow.jenisPegawai as StaffDirectoryEntry['jenisPegawai'],
            statusPegawai: sRow.statusPegawai as StaffDirectoryEntry['statusPegawai'],
            statusAkun: sRow.statusAkun as StaffDirectoryEntry['statusAkun'],
            isKepalaUnit: Boolean(sRow.isKepalaUnit),
          });
        }
      }

      for (const uname of cleanUsers) {
        const sRow = await db
          .prepare(
            'SELECT id, uid, username, namaLengkap, niy, jabatan, jenisPegawai, statusPegawai, statusAkun, isKepalaUnit FROM staff WHERE LOWER(username) = ? OR LOWER(namaLengkap) = ? LIMIT 1'
          )
          .bind(uname, uname)
          .first<Record<string, unknown>>();
        if (sRow && !seen.has(String(sRow.id))) {
          seen.set(String(sRow.id), {
            id: String(sRow.id),
            uid: String(sRow.uid),
            username: String(sRow.username),
            namaLengkap: String(sRow.namaLengkap),
            niy: String(sRow.niy || ''),
            jabatan: String(sRow.jabatan || ''),
            jenisPegawai: sRow.jenisPegawai as StaffDirectoryEntry['jenisPegawai'],
            statusPegawai: sRow.statusPegawai as StaffDirectoryEntry['statusPegawai'],
            statusAkun: sRow.statusAkun as StaffDirectoryEntry['statusAkun'],
            isKepalaUnit: Boolean(sRow.isKepalaUnit),
          });
        }
      }
      return Array.from(seen.values());
    };

    if (verified.kind === 'izin') {
      const row = await db
        .prepare('SELECT * FROM izinRequests WHERE id = ? LIMIT 1')
        .bind(verified.id)
        .first<Record<string, unknown>>();
      if (!row || String(row.status) !== 'DISETUJUI') {
        return errorResponse('Berkas izin belum disetujui atau tidak ditemukan.', 404);
      }
      const permit: IzinRequest = {
        id: String(row.id),
        staffId: String(row.staffId),
        staffUid: String(row.staffUid),
        nama: String(row.nama),
        tanggal: String(row.tanggal),
        jenisIzin: String(row.jenisIzin),
        alasan: String(row.alasan),
        penggantiId: String(row.penggantiId),
        penggantiNama: String(row.penggantiNama),
        tugasDilimpahkan: String(row.tugasDilimpahkan),
        pernyataanDisetujui: Boolean(row.pernyataanDisetujui),
        lampiranUrl: normalizeSafeDocUrl(String(row.lampiranUrl || '')),
        status: 'DISETUJUI',
        catatanAdmin: String(row.catatanAdmin || ''),
        reviewedBy: String(row.reviewedBy || ''),
        reviewedAt: String(row.reviewedAt || ''),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
      const signers = await loadMinimalSigners(
        [permit.staffId, permit.penggantiId],
        [permit.reviewedBy || '']
      );
      const payload: PublicPermitResponse = { kind: 'izin', permit, school, signers };
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    const row = await db
      .prepare('SELECT * FROM cutiRequests WHERE id = ? LIMIT 1')
      .bind(verified.id)
      .first<Record<string, unknown>>();
    if (
      !row ||
      String(row.statusAkhir) !== 'DISETUJUI' ||
      String(row.statusAdmin) !== 'DISETUJUI' ||
      String(row.statusKepalaUnit) !== 'DISETUJUI'
    ) {
      return errorResponse('Berkas cuti belum disetujui lengkap atau tidak ditemukan.', 404);
    }
    const permit: CutiRequest = {
      id: String(row.id),
      staffId: String(row.staffId),
      staffUid: String(row.staffUid),
      nama: String(row.nama),
      tanggalMulai: String(row.tanggalMulai),
      tanggalBerakhir: String(row.tanggalBerakhir),
      jumlahHari: Number(row.jumlahHari),
      jenisCuti: String(row.jenisCuti),
      alasan: String(row.alasan),
      kepalaUnitId: String(row.kepalaUnitId),
      kepalaUnitUid: String(row.kepalaUnitUid),
      kepalaUnitNama: String(row.kepalaUnitNama),
      penggantiId: String(row.penggantiId),
      penggantiNama: String(row.penggantiNama),
      penggantiNiy: String(row.penggantiNiy || ''),
      penggantiJabatan: String(row.penggantiJabatan || ''),
      tugasDilimpahkan: String(row.tugasDilimpahkan),
      pernyataanDisetujui: Boolean(row.pernyataanDisetujui),
      lampiranUrl: normalizeSafeDocUrl(String(row.lampiranUrl || '')),
      statusAdmin: 'DISETUJUI',
      catatanAdmin: String(row.catatanAdmin || ''),
      adminReviewedBy: String(row.adminReviewedBy || ''),
      adminReviewedAt: String(row.adminReviewedAt || ''),
      statusKepalaUnit: 'DISETUJUI',
      catatanKepalaUnit: String(row.catatanKepalaUnit || ''),
      kepalaUnitReviewedBy: String(row.kepalaUnitReviewedBy || ''),
      kepalaUnitReviewedAt: String(row.kepalaUnitReviewedAt || ''),
      statusAkhir: 'DISETUJUI',
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
    const signers = await loadMinimalSigners(
      [permit.staffId, permit.penggantiId, permit.kepalaUnitId],
      [permit.kepalaUnitReviewedBy || '', permit.adminReviewedBy || '']
    );
    const payload: PublicPermitResponse = { kind: 'cuti', permit, school, signers };
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  if (method === 'GET' && path.startsWith('/api/files/')) {
    const fileId = sanitizeId(path.slice('/api/files/'.length));
    if (!fileId) return errorResponse('File tidak ditemukan.', 404);
    const row = await db
      .prepare('SELECT mimeType, fileName, dataBase64 FROM uploadedFiles WHERE id = ? LIMIT 1')
      .bind(fileId)
      .first<{ mimeType: string; fileName: string; dataBase64: string }>();
    if (!row || !isAllowedUploadMime(row.mimeType)) {
      return errorResponse('File tidak ditemukan.', 404);
    }
    try {
      const cleanB64 = String(row.dataBase64 || '')
        .replace(/^data:[^;]+;base64,/i, '')
        .replace(/-/g, '+')
        .replace(/_/g, '/')
        .replace(/\s+/g, '');
      const binStr = atob(cleanB64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
      return new Response(bytes, {
        status: 200,
        headers: {
          'Content-Type': row.mimeType,
          'Content-Disposition': `inline; filename="${row.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'public, max-age=86400',
        },
      });
    } catch {
      return errorResponse('File dokumentasi rusak atau tidak dapat dibaca.', 404);
    }
  }

  // --- First-Run Admin Bootstrap ---
  if (method === 'POST' && path === '/api/auth/bootstrap-admin') {
    const adminCountRow = await db.prepare("SELECT COUNT(*) AS cnt FROM staff WHERE role = 'Admin'").first<{ cnt: number }>();
    if (Number(adminCountRow?.cnt || 0) > 0) {
      return errorResponse('Akun Administrator sudah terdaftar. Silakan login menggunakan username dan password.', 409);
    }
    if ((env.ADMIN_BOOTSTRAP_PASSWORD || '').trim()) {
      return errorResponse('Bootstrap otomatis dikelola melalui environment server. Silakan login langsung.', 403);
    }

    const body = await readJson<{
      username?: string;
      password?: string;
      namaLengkap?: string;
      namaSekolah?: string;
      email?: string;
    }>(request);

    const username = normalizeUsername(body.username);
    const password = String(body.password || '');
    const namaLengkap = String(body.namaLengkap || 'Administrator Utama').trim();
    const namaSekolah = String(body.namaSekolah || DEFAULT_SCHOOL.namaSekolah).trim();
    const email = String(body.email || '').trim().toLowerCase();

    if (username.length < 3 || username.length > 40) {
      return errorResponse('Username minimal 3 karakter (huruf kecil, angka, titik, atau garis bawah).');
    }
    if (password.length < 2) {
      return errorResponse('Password Administrator minimal 2 karakter.');
    }

    const existingUser = await db.prepare('SELECT id FROM staff WHERE username = ? LIMIT 1').bind(username).first();
    if (existingUser) {
      return errorResponse('Username sudah digunakan.', 409);
    }

    const now = getJakartaNow();
    const nowIso = new Date().toISOString();
    const id = generateId('stf_adm');
    const passwordHash = await hashPassword(password);
    const passwordEnc = await encryptStaffPassword(db, password, vaultSecret);
    const jadwalJson = JSON.stringify(createDefaultSchedule());

    await db
      .prepare(
        `INSERT INTO staff (
          id, uid, username, passwordHash, passwordEnc, namaLengkap, email, noWa, niy, tempatLahir, tanggalLahir,
          alamatRumah, pendidikanTerakhir, jabatan, jenisPegawai, statusPegawai, statusAkun, role,
          isKepalaUnit, mustChangePassword, tanggalMulaiBekerja, tanggalAkhirKontrak, statusKontrak,
          jadwalKerjaJson, cutiJatahTahunan, allowedGeofenceIdsJson, createdAt, updatedAt, createdBy, updatedBy
        ) VALUES (?, ?, ?, ?, ?, ?, ?, '', 'ADM-001', '', '', '', 'S1', 'Administrator', 'Pegawai Tetap', 'Aktif', 'Aktif', 'Admin', 0, 0, ?, '', 'Tetap', ?, 12, '[]', ?, ?, 'bootstrap', 'bootstrap')`
      )
      .bind(id, id, username, passwordHash, passwordEnc, namaLengkap.slice(0, 120), email.slice(0, 150), now.isoDate, jadwalJson, nowIso, nowIso)
      .run();

    const schoolObj: SchoolSettings = {
      ...DEFAULT_SCHOOL,
      namaSekolah: namaSekolah.slice(0, 120) || DEFAULT_SCHOOL.namaSekolah,
    };
    await db
      .prepare('INSERT OR REPLACE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)')
      .bind('school', JSON.stringify(schoolObj), nowIso, id)
      .run();

    const token = await createSession(db, id, env.SESSION_SECRET);
    const createdRow = await db.prepare('SELECT * FROM staff WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();
    const staff = createdRow ? mapStaffRow(createdRow) : null;
    return jsonResponse({ token, staff, isAdmin: true, school: schoolObj }, 201, {
      'Set-Cookie': buildSessionCookie(token, isHttpsRequest(request)),
    });
  }

  // --- Login (Username + Password) ---
  if (method === 'POST' && path === '/api/auth/login') {
    const body = await readJson<{ username?: string; password?: string }>(request);
    const username = normalizeUsername(body.username);
    const password = String(body.password || '');

    if (!username || !password) {
      return errorResponse('Username dan password wajib diisi.', 400);
    }

    // Optional env-configured bootstrap admin claim if no admin exists yet
    const envBootPwd = (env.ADMIN_BOOTSTRAP_PASSWORD || '').trim();
    const envBootUser = normalizeUsername(env.ADMIN_BOOTSTRAP_USERNAME || 'admin');
    if (envBootPwd && username === envBootUser) {
      const adminCountRow = await db.prepare("SELECT COUNT(*) AS cnt FROM staff WHERE role = 'Admin'").first<{ cnt: number }>();
      if (Number(adminCountRow?.cnt || 0) === 0 && password === envBootPwd) {
        const id = generateId('stf_adm');
        const now = getJakartaNow();
        const nowIso = new Date().toISOString();
        const passwordHash = await hashPassword(password);
        const passwordEnc = await encryptStaffPassword(db, password, vaultSecret);
        await db
          .prepare(
            `INSERT INTO staff (
              id, uid, username, passwordHash, passwordEnc, namaLengkap, email, noWa, niy,
              pendidikanTerakhir, jabatan, jenisPegawai, statusPegawai, statusAkun, role,
              isKepalaUnit, mustChangePassword, tanggalMulaiBekerja, statusKontrak,
              jadwalKerjaJson, cutiJatahTahunan, allowedGeofenceIdsJson, createdAt, updatedAt, createdBy, updatedBy
            ) VALUES (?, ?, ?, ?, ?, 'Administrator Utama', '', '', 'ADM-001', 'S1', 'Administrator', 'Pegawai Tetap', 'Aktif', 'Aktif', 'Admin', 0, 0, ?, 'Tetap', ?, 12, '[]', ?, ?, 'env_bootstrap', 'env_bootstrap')`
          )
          .bind(id, id, username, passwordHash, passwordEnc, now.isoDate, JSON.stringify(createDefaultSchedule()), nowIso, nowIso)
          .run();
      }
    }

    const row = await db.prepare('SELECT * FROM staff WHERE username = ? LIMIT 1').bind(username).first<Record<string, unknown>>();
    if (!row) {
      return errorResponse('Username atau password salah.', 401);
    }

    const storedHash = String(row.passwordHash || '');
    const valid = await verifyPassword(password, storedHash);
    if (!valid) {
      return errorResponse('Username atau password salah.', 401);
    }
    if (!String(row.passwordEnc || '')) {
      const backfilledEnc = await encryptStaffPassword(db, password, vaultSecret);
      if (backfilledEnc) {
        await db.prepare('UPDATE staff SET passwordEnc = ? WHERE id = ?').bind(backfilledEnc, String(row.id)).run();
      }
    }

    const staff = mapStaffRow(row);
    if (staff.statusPegawai === 'Tidak Aktif' || staff.statusAkun === 'Tidak Aktif') {
      return errorResponse('Akun pegawai Anda berstatus Tidak Aktif dan tidak diperkenankan masuk.', 403);
    }
    if (staff.statusAkun === 'Pending') {
      return errorResponse('Akun Anda berstatus Pending. Hubungi Administrator untuk mengaktifkan akun.', 403);
    }

    const token = await createSession(db, staff.id, env.SESSION_SECRET);
    const school = await getSettingDoc<SchoolSettings>(db, 'school', DEFAULT_SCHOOL);
    return jsonResponse(
      {
        token,
        staff,
        isAdmin: staff.role === 'Admin',
        school,
      },
      200,
      {
        'Set-Cookie': buildSessionCookie(token, isHttpsRequest(request)),
      }
    );
  }

  if (method === 'POST' && path === '/api/auth/logout') {
    await revokeSession(db, request);
    return jsonResponse({ ok: true }, 200, {
      'Set-Cookie': buildClearSessionCookie(isHttpsRequest(request)),
    });
  }

  // --- Self-Service Forgot Password (OTP via WhatsApp or Admin Request fallback) ---
  if (method === 'POST' && path === '/api/auth/forgot-password/request') {
    const body = await readJson<{ identifier?: string; notifyAdminFallback?: boolean }>(request);
    const rawIdentifier = String(body.identifier || '').trim();
    if (rawIdentifier.length < 3) {
      return errorResponse('Masukkan username, email, atau nomor WhatsApp Anda.');
    }

    const normUser = normalizeUsername(rawIdentifier);
    const normEmail = rawIdentifier.toLowerCase();
    const normPhone = normalizeWaPhone(rawIdentifier);

    const activeStaffRes = await db
      .prepare(
        `SELECT id, username, namaLengkap, email, noWa, role
         FROM staff WHERE statusPegawai = 'Aktif' AND statusAkun = 'Aktif'`
      )
      .all<{ id: string; username: string; namaLengkap: string; email: string; noWa: string; role: string }>();

    const matched = activeStaffRes.results.find((s) => {
      if (normUser && s.username.trim().toLowerCase() === normUser) return true;
      if (normEmail && s.email.trim().toLowerCase() === normEmail) return true;
      if (normPhone.length >= 8 && normalizeWaPhone(s.noWa) === normPhone) return true;
      return false;
    });

    const { token: fonnteToken } = await resolveFonnteToken(env, db);

    if (matched) {
      const latestReq = await db
        .prepare('SELECT createdAt FROM passwordResetTokens WHERE staffId = ? ORDER BY createdAt DESC LIMIT 1')
        .bind(matched.id)
        .first<{ createdAt: string }>();
      const latestMs = latestReq?.createdAt ? Date.parse(latestReq.createdAt) : 0;
      if (latestMs && Date.now() - latestMs < 60_000) {
        return errorResponse('Mohon tunggu 60 detik sebelum mengirim permintaan ulang.', 429);
      }
    }

    const nowIso = new Date().toISOString();

    if (!fonnteToken) {
      if (matched && body.notifyAdminFallback !== false) {
        const resetMarkerId = generateId('prst_adm');
        await db
          .prepare(
            'INSERT INTO passwordResetTokens (id, staffId, codeHash, expiresAt, attempts, usedAt, createdAt) VALUES (?, ?, ?, ?, 0, ?, ?)'
          )
          .bind(resetMarkerId, matched.id, 'ADMIN_NOTIFY', Date.now() + 300_000, 'ADMIN_NOTIFY', nowIso)
          .run();

        const adminIds = await resolveAdminStaffIds(db);
        if (adminIds.length > 0) {
          const stmts = adminIds.map((aid) =>
            db
              .prepare(
                'INSERT INTO kinerjaNotifications (id, staffId, title, message, type, targetMenu, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
              )
              .bind(
                generateId('knotif'),
                aid,
                'Permintaan Reset Password',
                `${matched.namaLengkap} (@${matched.username}) mengajukan reset password mandiri dari halaman login.`,
                'INFO',
                'pegawai',
                nowIso
              )
          );
          await db.batch(stmts);
          await sendWebPushToStaffIds(db, env, adminIds, {
            title: 'Permintaan Reset Password',
            body: `${matched.namaLengkap} (@${matched.username}) membutuhkan reset password akun.`,
            tag: `pwd-reset-${matched.id}`,
            menu: 'pegawai',
          }).catch(() => {});
        }
        await writeAudit(
          db,
          { id: matched.id, username: matched.username, role: matched.role || 'Pegawai' },
          'REQUEST_PASSWORD_RESET',
          'staff',
          matched.id,
          `Pegawai meminta reset password mandiri (diteruskan ke notifikasi Admin)`
        );
      }

      return jsonResponse({
        ok: true,
        delivery: 'manual_admin',
        message:
          'OTP WhatsApp belum dikonfigurasi pada sistem. Jika akun Anda terdaftar dan aktif, permintaan reset password telah diteruskan ke notifikasi Administrator.',
      });
    }

    if (matched) {
      const targetPhone = normalizeWaPhone(matched.noWa);
      if (targetPhone.length >= 9) {
        await db
          .prepare("UPDATE passwordResetTokens SET usedAt = 'SUPERSEDED' WHERE staffId = ? AND usedAt = ''")
          .bind(matched.id)
          .run();

        const randArr = new Uint32Array(1);
        crypto.getRandomValues(randArr);
        const otp = String(randArr[0] % 1_000_000).padStart(6, '0');
        const resetId = generateId('prst');
        const codeHash = await sha256Hex(`${resetId}:${otp}`);
        const expiresAt = Date.now() + 10 * 60 * 1000;

        await db
          .prepare(
            'INSERT INTO passwordResetTokens (id, staffId, codeHash, expiresAt, attempts, usedAt, createdAt) VALUES (?, ?, ?, ?, 0, ?, ?)'
          )
          .bind(resetId, matched.id, codeHash, expiresAt, '', nowIso)
          .run();

        const otpMsg = [
          '🔐 *KODE RESET PASSWORD PEGAWAIMAN*',
          '',
          `Halo ${matched.namaLengkap},`,
          `Kode OTP untuk mengatur ulang password akun *@${matched.username}* adalah:`,
          '',
          `*${otp}*`,
          '',
          'Kode berlaku selama 10 menit. Jangan bagikan kode ini kepada siapa pun.',
        ].join('\n');

        await sendFonnteWhatsApp(env, db, targetPhone, otpMsg);
        await writeAudit(
          db,
          { id: matched.id, username: matched.username, role: matched.role || 'Pegawai' },
          'REQUEST_PASSWORD_RESET_OTP',
          'staff',
          matched.id,
          'Mengirim kode OTP reset password mandiri ke WhatsApp pegawai'
        );
      }
    }

    return jsonResponse({
      ok: true,
      delivery: 'whatsapp',
      message:
        'Jika akun terdaftar, aktif, dan memiliki nomor WhatsApp valid, kode OTP 6 digit telah dikirim ke WhatsApp Anda (berlaku 10 menit).',
    });
  }

  if (method === 'POST' && path === '/api/auth/forgot-password/confirm') {
    const body = await readJson<{ identifier?: string; otp?: string; newPassword?: string }>(request);
    const rawIdentifier = String(body.identifier || '').trim();
    const otp = String(body.otp || '').replace(/\D/g, '').trim();
    const newPassword = String(body.newPassword || '');

    if (rawIdentifier.length < 3) {
      return errorResponse('Username, email, atau nomor WhatsApp wajib diisi.');
    }
    if (!/^\d{6}$/.test(otp)) {
      return errorResponse('Kode OTP harus berupa 6 digit angka.');
    }
    if (newPassword.length < 4 || newPassword.length > 120) {
      return errorResponse('Password baru minimal 4 karakter.');
    }

    const normUser = normalizeUsername(rawIdentifier);
    const normEmail = rawIdentifier.toLowerCase();
    const normPhone = normalizeWaPhone(rawIdentifier);

    const activeStaffRes = await db
      .prepare(
        `SELECT id, username, namaLengkap, email, noWa, role
         FROM staff WHERE statusPegawai = 'Aktif' AND statusAkun = 'Aktif'`
      )
      .all<{ id: string; username: string; namaLengkap: string; email: string; noWa: string; role: string }>();

    const matched = activeStaffRes.results.find((s) => {
      if (normUser && s.username.trim().toLowerCase() === normUser) return true;
      if (normEmail && s.email.trim().toLowerCase() === normEmail) return true;
      if (normPhone.length >= 8 && normalizeWaPhone(s.noWa) === normPhone) return true;
      return false;
    });

    if (!matched) {
      return errorResponse('Kode OTP tidak valid atau sudah kedaluwarsa.', 400);
    }

    const tok = await db
      .prepare(
        "SELECT id, codeHash, expiresAt, attempts FROM passwordResetTokens WHERE staffId = ? AND usedAt = '' ORDER BY createdAt DESC LIMIT 1"
      )
      .bind(matched.id)
      .first<{ id: string; codeHash: string; expiresAt: number; attempts: number }>();

    if (!tok || Number(tok.expiresAt) < Date.now()) {
      return errorResponse('Kode OTP sudah kedaluwarsa. Silakan minta kode OTP baru.', 400);
    }
    if (Number(tok.attempts) >= 5) {
      return errorResponse('Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru.', 429);
    }

    await db
      .prepare('UPDATE passwordResetTokens SET attempts = attempts + 1 WHERE id = ?')
      .bind(tok.id)
      .run();

    const candidateHash = await sha256Hex(`${tok.id}:${otp}`);
    const expectedHash = String(tok.codeHash || '');
    let diff = candidateHash.length === expectedHash.length ? 0 : 1;
    const len = Math.min(candidateHash.length, expectedHash.length);
    for (let i = 0; i < len; i++) {
      diff |= candidateHash.charCodeAt(i) ^ expectedHash.charCodeAt(i);
    }
    if (diff !== 0) {
      return errorResponse('Kode OTP salah. Periksa kembali pesan WhatsApp Anda.', 400);
    }

    const nowIso = new Date().toISOString();
    const claim = await db
      .prepare("UPDATE passwordResetTokens SET usedAt = ? WHERE id = ? AND usedAt = ''")
      .bind(nowIso, tok.id)
      .run();
    if (!claim.meta?.changes) {
      return errorResponse('Kode OTP sudah digunakan. Silakan minta kode OTP baru.', 400);
    }

    const nextHash = await hashPassword(newPassword);
    const nextEnc = await encryptStaffPassword(db, newPassword, vaultSecret);
    await db
      .prepare('UPDATE staff SET passwordHash = ?, passwordEnc = ?, mustChangePassword = 0, updatedAt = ?, updatedBy = ? WHERE id = ?')
      .bind(nextHash, nextEnc, nowIso, 'self_reset', matched.id)
      .run();

    await revokeAllSessionsForStaff(db, matched.id);
    await writeAudit(
      db,
      { id: matched.id, username: matched.username, role: matched.role || 'Pegawai' },
      'SELF_RESET_PASSWORD',
      'staff',
      matched.id,
      `Pegawai mengatur ulang password secara mandiri melalui OTP WhatsApp`
    );

    return jsonResponse({
      ok: true,
      message: 'Password berhasil diperbarui. Silakan masuk menggunakan password baru Anda.',
    });
  }

  // --- Require Authenticated Session for all routes below ---
  const authContext = await getAuthenticatedStaff(db, request);
  if (!authContext) {
    return errorResponse('Sesi tidak valid atau telah berakhir. Silakan masuk kembali.', 401);
  }
  if (authContext.viaCookie && !verifyCookieMutationCsrf(request)) {
    return errorResponse('Permintaan lintas asal ditolak.', 403);
  }
  let currentStaff = authContext.staff;
  let isAdmin = currentStaff.role === 'Admin';

  if (method === 'GET' && path === '/api/auth/me') {
    const school = await getSettingDoc<SchoolSettings>(db, 'school', DEFAULT_SCHOOL);
    return jsonResponse({ staff: currentStaff, isAdmin, school });
  }

  if (method === 'POST' && path === '/api/auth/change-password') {
    const body = await readJson<{ oldPassword?: string; newPassword?: string }>(request);
    const oldPassword = String(body.oldPassword || '');
    const newPassword = String(body.newPassword || '');
    if (!oldPassword || newPassword.length < 2) {
      return errorResponse('Password lama wajib diisi dan password baru minimal 2 karakter.');
    }
    if (oldPassword === newPassword) {
      return errorResponse('Password baru tidak boleh sama dengan password lama.');
    }
    const row = await db.prepare('SELECT passwordHash FROM staff WHERE id = ? LIMIT 1').bind(currentStaff.id).first<{ passwordHash: string }>();
    if (!row || !(await verifyPassword(oldPassword, row.passwordHash))) {
      return errorResponse('Password lama tidak sesuai.', 400);
    }
    const nextHash = await hashPassword(newPassword);
    const nextEnc = await encryptStaffPassword(db, newPassword, vaultSecret);
    await db
      .prepare('UPDATE staff SET passwordHash = ?, passwordEnc = ?, mustChangePassword = 0, updatedAt = ?, updatedBy = ? WHERE id = ?')
      .bind(nextHash, nextEnc, new Date().toISOString(), currentStaff.id, currentStaff.id)
      .run();
    return jsonResponse({ ok: true });
  }

  // Allow authenticated Admin to preview/operate in Employee View as any selected staff member
  const viewAsStaffId = request.headers.get('X-Admin-View-As')?.trim() || '';
  if (isAdmin && viewAsStaffId && viewAsStaffId !== currentStaff.id) {
    const targetRow = await db
      .prepare('SELECT * FROM staff WHERE id = ? LIMIT 1')
      .bind(viewAsStaffId)
      .first<Record<string, unknown>>();
    if (targetRow) {
      currentStaff = mapStaffRow(targetRow);
      isAdmin = currentStaff.role === 'Admin';
    }
  }

  // --- File Upload (Logos & Documentation stored securely in D1/SQLite) ---
  if (method === 'POST' && path === '/api/files') {
    const body = await readJson<{ fileName?: string; mimeType?: string; dataBase64?: string }>(request);
    const mimeType = String(body.mimeType || '');
    const dataBase64 = String(body.dataBase64 || '');
    const fileName = String(body.fileName || 'file').slice(0, 120);
    if (!isAllowedUploadMime(mimeType)) {
      return errorResponse('Format file harus PNG, JPG, WEBP, atau PDF.');
    }
    if (!dataBase64 || dataBase64.length > 780_000) {
      return errorResponse('Ukuran file maksimal ~550 KB agar penyimpanan tetap hemat.');
    }
    const id = generateId('fil');
    await db
      .prepare('INSERT INTO uploadedFiles (id, mimeType, fileName, dataBase64, createdBy, createdAt) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, mimeType, fileName, dataBase64, currentStaff.id, new Date().toISOString())
      .run();
    return jsonResponse({ url: `/api/files/${id}` }, 201);
  }

  // --- Staff Directory & CRUD ---
  if (method === 'GET' && path === '/api/staff/directory') {
    const res = await db
      .prepare(
        `SELECT id, uid, username, namaLengkap, email, noWa, niy, tempatLahir, tanggalLahir, alamatRumah,
                pendidikanTerakhir, jabatan, jenisPegawai, statusPegawai, statusAkun, isKepalaUnit,
                tanggalMulaiBekerja, tanggalAkhirKontrak, statusKontrak, fotoProfilUrl, jadwalKerjaJson
         FROM staff ORDER BY namaLengkap ASC`
      )
      .all<Record<string, unknown>>();
    const list: StaffDirectoryEntry[] = res.results.map((r) => ({
      id: String(r.id),
      uid: String(r.uid || r.id),
      username: String(r.username || ''),
      namaLengkap: String(r.namaLengkap),
      email: String(r.email || ''),
      noWa: String(r.noWa || ''),
      niy: String(r.niy || ''),
      tempatLahir: String(r.tempatLahir || ''),
      tanggalLahir: String(r.tanggalLahir || ''),
      alamatRumah: String(r.alamatRumah || ''),
      pendidikanTerakhir: String(r.pendidikanTerakhir || ''),
      jabatan: String(r.jabatan),
      jenisPegawai: r.jenisPegawai as StaffDirectoryEntry['jenisPegawai'],
      statusPegawai: r.statusPegawai as StaffDirectoryEntry['statusPegawai'],
      statusAkun: r.statusAkun as StaffDirectoryEntry['statusAkun'],
      isKepalaUnit: Boolean(r.isKepalaUnit),
      tanggalMulaiBekerja: String(r.tanggalMulaiBekerja || ''),
      tanggalAkhirKontrak: String(r.tanggalAkhirKontrak || ''),
      statusKontrak: String(r.statusKontrak || ''),
      fotoProfilUrl: String(r.fotoProfilUrl || ''),
      jadwalKerja: safeJsonParse<WeeklySchedule>(r.jadwalKerjaJson, createDefaultSchedule()),
    }));
    return jsonResponse(list);
  }

  if (method === 'GET' && path === '/api/staff') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const res = await db.prepare('SELECT * FROM staff ORDER BY namaLengkap ASC').all<Record<string, unknown>>();
    return jsonResponse(
      res.results.map((r) => ({
        ...mapStaffRow(r),
        hasSavedPassword: Boolean(r.passwordEnc),
      }))
    );
  }

  if (method === 'POST' && path === '/api/staff') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<{ staff?: Partial<StaffProfile>; password?: string; isNew?: boolean }>(request);
    const payload = body.staff || {};
    const isNew = Boolean(body.isNew);
    const username = normalizeUsername(payload.username);
    const namaLengkap = String(payload.namaLengkap || '').trim();
    const jabatan = String(payload.jabatan || '').trim();

    if (!username || username.length < 3) {
      return errorResponse('Username wajib diisi (minimal 3 karakter huruf/angka/titik/underscore).');
    }
    if (!namaLengkap || !jabatan) {
      return errorResponse('Nama lengkap dan jabatan wajib diisi.');
    }

    const dupUser = await db
      .prepare('SELECT id FROM staff WHERE username = ? AND id != ? LIMIT 1')
      .bind(username, payload.id || '')
      .first();
    if (dupUser) {
      return errorResponse(`Username "${username}" sudah digunakan pegawai lain.`, 409);
    }

    const nowIso = new Date().toISOString();
    const id = sanitizeId(String(payload.id || generateId('stf')));
    const isKU =
      typeof payload.isKepalaUnit === 'boolean'
        ? payload.isKepalaUnit
          ? 1
          : 0
        : isKepalaUnitJabatan(jabatan)
        ? 1
        : 0;
    const newPwd = String(body.password || '');

    if (isNew) {
      if (newPwd.length < 2) {
        return errorResponse('Password awal wajib diisi minimal 2 karakter saat mendaftarkan pegawai baru.');
      }
      const passwordHash = await hashPassword(newPwd);
      const passwordEnc = await encryptStaffPassword(db, newPwd, vaultSecret);
      await db
        .prepare(
          `INSERT INTO staff (
            id, uid, username, passwordHash, passwordEnc, namaLengkap, email, noWa, niy, tempatLahir, tanggalLahir,
            alamatRumah, pendidikanTerakhir, jabatan, jenisPegawai, statusPegawai, statusAkun, role,
            isKepalaUnit, mustChangePassword, tanggalMulaiBekerja, tanggalAkhirKontrak, statusKontrak,
            dokumenSpkUrl, dokumenPedomanUrl, dokumenPendukungUrl, fotoProfilUrl, jadwalKerjaJson, noRekening, namaBank,
            catatanProfil, cutiJatahTahunan, gajiPokokDefault, tunjanganPendidikanDefault, tunjanganJabatanDefault,
            tarifKehadiranDefault, tarifFreelanceDefault, tarifLemburDefault, fasilitasNonTunaiDefault,
            allowedGeofenceIdsJson, createdAt, updatedAt, createdBy, updatedBy
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          id,
          username,
          passwordHash,
          passwordEnc,
          namaLengkap.slice(0, 120),
          String(payload.email || '').trim().toLowerCase().slice(0, 150),
          String(payload.noWa || '').trim().slice(0, 30),
          String(payload.niy || '').trim().slice(0, 50),
          String(payload.tempatLahir || '').trim().slice(0, 80),
          String(payload.tanggalLahir || '').slice(0, 20),
          String(payload.alamatRumah || '').trim().slice(0, 300),
          String(payload.pendidikanTerakhir || 'S1').trim().slice(0, 40),
          jabatan.slice(0, 80),
          String(payload.jenisPegawai || 'Pegawai Tetap'),
          String(payload.statusPegawai || 'Aktif'),
          String(payload.statusAkun || 'Aktif'),
          payload.role === 'Admin' ? 'Admin' : 'Pegawai',
          isKU,
          payload.mustChangePassword === false ? 0 : 1,
          String(payload.tanggalMulaiBekerja || ''),
          String(payload.tanggalAkhirKontrak || ''),
          String(payload.statusKontrak || payload.jenisPegawai || ''),
          String(payload.dokumenSpkUrl || ''),
          String(payload.dokumenPedomanUrl || ''),
          String(payload.dokumenPendukungUrl || ''),
          sanitizeSafeUrl(payload.fotoProfilUrl),
          JSON.stringify(payload.jadwalKerja || createDefaultSchedule()),
          String(payload.noRekening || '').trim().slice(0, 50),
          String(payload.namaBank || '').trim().slice(0, 80),
          String(payload.catatanProfil || '').trim().slice(0, 400),
          Number.isFinite(Number(payload.cutiJatahTahunan))
            ? Math.max(0, Math.min(365, Math.floor(Number(payload.cutiJatahTahunan))))
            : 12,
          Number(payload.gajiPokokDefault ?? 0),
          Number(payload.tunjanganPendidikanDefault ?? 0),
          Number(payload.tunjanganJabatanDefault ?? 0),
          Number(payload.tarifKehadiranDefault ?? 0),
          Number(payload.tarifFreelanceDefault ?? 0),
          Number(payload.tarifLemburDefault ?? 0),
          Number(payload.fasilitasNonTunaiDefault ?? 0),
          JSON.stringify(payload.allowedGeofenceIds || []),
          nowIso,
          nowIso,
          currentStaff.id,
          currentStaff.id
        )
        .run();
    } else {
      const existing = await db.prepare('SELECT id, fotoProfilUrl FROM staff WHERE id = ? LIMIT 1').bind(id).first<{ id: string; fotoProfilUrl?: string }>();
      if (!existing) return errorResponse('Data pegawai tidak ditemukan.', 404);

      if (newPwd && newPwd.length < 2) {
        return errorResponse('Password reset baru minimal 2 karakter.');
      }

      const nextFotoUrl = payload.fotoProfilUrl !== undefined ? sanitizeSafeUrl(payload.fotoProfilUrl) : String(existing.fotoProfilUrl || '');

      await db
        .prepare(
          `UPDATE staff SET
            username = ?, namaLengkap = ?, email = ?, noWa = ?, niy = ?, tempatLahir = ?, tanggalLahir = ?,
            alamatRumah = ?, pendidikanTerakhir = ?, jabatan = ?, jenisPegawai = ?, statusPegawai = ?,
            statusAkun = ?, role = ?, isKepalaUnit = ?, mustChangePassword = ?, tanggalMulaiBekerja = ?,
            tanggalAkhirKontrak = ?, statusKontrak = ?, dokumenSpkUrl = ?, dokumenPedomanUrl = ?,
            dokumenPendukungUrl = ?, fotoProfilUrl = ?, jadwalKerjaJson = ?, noRekening = ?, namaBank = ?, catatanProfil = ?,
            cutiJatahTahunan = ?, gajiPokokDefault = ?, tunjanganPendidikanDefault = ?, tunjanganJabatanDefault = ?,
            tarifKehadiranDefault = ?, tarifFreelanceDefault = ?, tarifLemburDefault = ?, fasilitasNonTunaiDefault = ?,
            allowedGeofenceIdsJson = ?, updatedAt = ?, updatedBy = ?
            ${newPwd ? ', passwordHash = ?, passwordEnc = ?' : ''}
           WHERE id = ?`
        )
        .bind(
          ...[
            username,
            namaLengkap.slice(0, 120),
            String(payload.email || '').trim().toLowerCase().slice(0, 150),
            String(payload.noWa || '').trim().slice(0, 30),
            String(payload.niy || '').trim().slice(0, 50),
            String(payload.tempatLahir || '').trim().slice(0, 80),
            String(payload.tanggalLahir || '').slice(0, 20),
            String(payload.alamatRumah || '').trim().slice(0, 300),
            String(payload.pendidikanTerakhir || 'S1').trim().slice(0, 40),
            jabatan.slice(0, 80),
            String(payload.jenisPegawai || 'Pegawai Tetap'),
            String(payload.statusPegawai || 'Aktif'),
            String(payload.statusAkun || 'Aktif'),
            payload.role === 'Admin' ? 'Admin' : 'Pegawai',
            isKU,
            payload.mustChangePassword ? 1 : 0,
            String(payload.tanggalMulaiBekerja || ''),
            String(payload.tanggalAkhirKontrak || ''),
            String(payload.statusKontrak || payload.jenisPegawai || ''),
            String(payload.dokumenSpkUrl || ''),
            String(payload.dokumenPedomanUrl || ''),
            String(payload.dokumenPendukungUrl || ''),
            nextFotoUrl,
            JSON.stringify(payload.jadwalKerja || createDefaultSchedule()),
            String(payload.noRekening || '').trim().slice(0, 50),
            String(payload.namaBank || '').trim().slice(0, 80),
            String(payload.catatanProfil || '').trim().slice(0, 400),
            Number.isFinite(Number(payload.cutiJatahTahunan))
              ? Math.max(0, Math.min(365, Math.floor(Number(payload.cutiJatahTahunan))))
              : 12,
            Number(payload.gajiPokokDefault ?? 0),
            Number(payload.tunjanganPendidikanDefault ?? 0),
            Number(payload.tunjanganJabatanDefault ?? 0),
            Number(payload.tarifKehadiranDefault ?? 0),
            Number(payload.tarifFreelanceDefault ?? 0),
            Number(payload.tarifLemburDefault ?? 0),
            Number(payload.fasilitasNonTunaiDefault ?? 0),
            JSON.stringify(payload.allowedGeofenceIds || []),
            nowIso,
            currentStaff.id,
            ...(newPwd
              ? [await hashPassword(newPwd), await encryptStaffPassword(db, newPwd, vaultSecret)]
              : []),
            id,
          ]
        )
        .run();

      if (payload.statusPegawai === 'Tidak Aktif' || payload.statusAkun !== 'Aktif') {
        await revokeAllSessionsForStaff(db, id);
      } else if (newPwd && id !== authContext.staff.id) {
        await revokeAllSessionsForStaff(db, id);
      }
    }

    await writeAudit(
      db,
      currentStaff,
      isNew ? 'CREATE_STAFF' : 'UPDATE_STAFF',
      'staff',
      id,
      `${isNew ? 'Mendaftarkan' : 'Memperbarui'} pegawai ${namaLengkap} (@${username})`
    );
    return jsonResponse({ ok: true, id });
  }

  if (method === 'POST' && /^\/api\/staff\/[^/]+\/reveal-password$/.test(path)) {
    if (authContext.staff.role !== 'Admin' || viewAsStaffId) {
      return errorResponse('Akses khusus Administrator.', 403);
    }
    const id = sanitizeId(path.slice('/api/staff/'.length, path.length - '/reveal-password'.length));
    if (!id) return errorResponse('ID pegawai tidak valid.', 400);
    const target = await db
      .prepare('SELECT id, namaLengkap, username, passwordEnc FROM staff WHERE id = ? LIMIT 1')
      .bind(id)
      .first<{ id: string; namaLengkap: string; username: string; passwordEnc?: string }>();
    if (!target) {
      return errorResponse('Data pegawai tidak ditemukan.', 404);
    }
    const enc = String(target.passwordEnc || '');
    if (!enc) {
      return jsonResponse({
        available: false,
        password: null,
        message: 'Password belum tersimpan untuk ditampilkan. Reset password terlebih dahulu.',
      });
    }
    const plain = await decryptStaffPassword(db, enc, vaultSecret);
    if (plain === null) {
      return jsonResponse({
        available: false,
        password: null,
        message: 'Password tidak dapat didekripsi. Silakan reset password pegawai.',
      });
    }
    await writeAudit(
      db,
      authContext.staff,
      'REVEAL_PASSWORD',
      'staff',
      id,
      `Melihat password akun ${target.namaLengkap} (@${target.username})`
    );
    return jsonResponse({ available: true, password: plain });
  }

  if (method === 'POST' && /^\/api\/staff\/[^/]+\/reset-password$/.test(path)) {
    if (authContext.staff.role !== 'Admin' || viewAsStaffId) {
      return errorResponse('Akses khusus Administrator.', 403);
    }
    const id = sanitizeId(path.slice('/api/staff/'.length, path.length - '/reset-password'.length));
    if (!id) return errorResponse('ID pegawai tidak valid.', 400);
    const body = await readJson<{ password?: string; mustChangePassword?: boolean }>(request);
    const newPwd = String(body.password || '');
    if (newPwd.length < 2 || newPwd.length > 128) {
      return errorResponse('Password baru minimal 2 karakter (maksimal 128 karakter).', 400);
    }
    const target = await db
      .prepare('SELECT id, namaLengkap, username FROM staff WHERE id = ? LIMIT 1')
      .bind(id)
      .first<{ id: string; namaLengkap: string; username: string }>();
    if (!target) {
      return errorResponse('Data pegawai tidak ditemukan.', 404);
    }
    const nowIso = new Date().toISOString();
    const nextHash = await hashPassword(newPwd);
    const nextEnc = await encryptStaffPassword(db, newPwd, vaultSecret);
    const mustChange = body.mustChangePassword ? 1 : 0;
    await db
      .prepare(
        'UPDATE staff SET passwordHash = ?, passwordEnc = ?, mustChangePassword = ?, updatedAt = ?, updatedBy = ? WHERE id = ?'
      )
      .bind(nextHash, nextEnc, mustChange, nowIso, authContext.staff.id, id)
      .run();
    if (id !== authContext.staff.id) {
      await revokeAllSessionsForStaff(db, id);
    }
    await writeAudit(
      db,
      authContext.staff,
      'RESET_PASSWORD',
      'staff',
      id,
      `Mereset password akun ${target.namaLengkap} (@${target.username})`
    );
    return jsonResponse({ ok: true });
  }

  if (method === 'DELETE' && path.startsWith('/api/staff/')) {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/staff/'.length));
    if (!id) return errorResponse('ID pegawai tidak valid.', 400);
    if (id === currentStaff.id) {
      return errorResponse('Anda tidak dapat menghapus profil akun Anda sendiri yang sedang digunakan login.', 400);
    }
    const target = await db
      .prepare('SELECT id, namaLengkap, username, role FROM staff WHERE id = ? LIMIT 1')
      .bind(id)
      .first<{ id: string; namaLengkap: string; username: string; role: string }>();
    if (!target) {
      return errorResponse('Data pegawai tidak ditemukan.', 404);
    }
    if (target.role === 'Admin') {
      const otherAdmins = await db
        .prepare("SELECT COUNT(*) AS cnt FROM staff WHERE role = 'Admin' AND id != ?")
        .bind(id)
        .first<{ cnt: number }>();
      if (Number(otherAdmins?.cnt || 0) === 0) {
        return errorResponse('Tidak dapat menghapus satu-satunya Administrator.', 400);
      }
    }

    await db.batch([
      db.prepare('DELETE FROM sessions WHERE staffId = ?').bind(id),
      db.prepare('DELETE FROM staff WHERE id = ?').bind(id),
    ]);
    await writeAudit(
      db,
      currentStaff,
      'DELETE_STAFF',
      'staff',
      id,
      `Menghapus profil pegawai ${target.namaLengkap} (@${target.username})`
    );
    return jsonResponse({ ok: true });
  }

  if (method === 'PATCH' && path === '/api/staff/profile') {
    const body = await readJson<{
      noWa?: string;
      alamatRumah?: string;
      pendidikanTerakhir?: string;
      fotoProfilUrl?: string;
    }>(request);
    const hasFotoField = body.fotoProfilUrl !== undefined;
    const nextFoto = hasFotoField ? sanitizeSafeUrl(body.fotoProfilUrl) : currentStaff.fotoProfilUrl || '';
    if (hasFotoField && body.fotoProfilUrl && !nextFoto) {
      return errorResponse('URL foto profil tidak valid.');
    }
    await db
      .prepare(
        'UPDATE staff SET noWa = ?, alamatRumah = ?, pendidikanTerakhir = ?, fotoProfilUrl = ?, updatedAt = ?, updatedBy = ? WHERE id = ?'
      )
      .bind(
        String(body.noWa ?? currentStaff.noWa).trim().slice(0, 30),
        String(body.alamatRumah ?? currentStaff.alamatRumah).trim().slice(0, 300),
        String(body.pendidikanTerakhir ?? currentStaff.pendidikanTerakhir).trim().slice(0, 40),
        nextFoto,
        new Date().toISOString(),
        currentStaff.id,
        currentStaff.id
      )
      .run();
    return jsonResponse({ ok: true, fotoProfilUrl: nextFoto });
  }

  // --- Geofences ---
  if (method === 'GET' && path === '/api/geofences') {
    const res = await db.prepare('SELECT * FROM geofences ORDER BY namaLokasi ASC').all<Record<string, unknown>>();
    return jsonResponse(res.results.map(mapGeofenceRow));
  }

  if (method === 'POST' && path === '/api/geofences') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<{ geofence?: Partial<GeofenceLocation>; isNew?: boolean }>(request);
    const g = body.geofence || {};
    const id = sanitizeId(String(g.id || generateId('geo')));
    const nowIso = new Date().toISOString();

    if (body.isNew) {
      await db
        .prepare(
          'INSERT INTO geofences (id, namaLokasi, alamat, latitude, longitude, radiusMeter, status, cakupan, allowedStaffIdsJson, usageCount, createdAt, updatedAt, createdBy, updatedBy) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .bind(
          id,
          String(g.namaLokasi || '').slice(0, 120),
          String(g.alamat || '').slice(0, 250),
          Number(g.latitude),
          Number(g.longitude),
          Number(g.radiusMeter || 100),
          g.status === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
          g.cakupan === 'TERTENTU' ? 'TERTENTU' : 'SEMUA',
          JSON.stringify(g.allowedStaffIds || []),
          Number(g.usageCount || 0),
          nowIso,
          nowIso,
          currentStaff.id,
          currentStaff.id
        )
        .run();
    } else {
      await db
        .prepare(
          'UPDATE geofences SET namaLokasi = ?, alamat = ?, latitude = ?, longitude = ?, radiusMeter = ?, status = ?, cakupan = ?, allowedStaffIdsJson = ?, updatedAt = ?, updatedBy = ? WHERE id = ?'
        )
        .bind(
          String(g.namaLokasi || '').slice(0, 120),
          String(g.alamat || '').slice(0, 250),
          Number(g.latitude),
          Number(g.longitude),
          Number(g.radiusMeter || 100),
          g.status === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
          g.cakupan === 'TERTENTU' ? 'TERTENTU' : 'SEMUA',
          JSON.stringify(g.allowedStaffIds || []),
          nowIso,
          currentStaff.id,
          id
        )
        .run();
    }
    return jsonResponse({ ok: true, id });
  }

  if (method === 'DELETE' && path.startsWith('/api/geofences/')) {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/geofences/'.length));
    const existing = await db.prepare('SELECT usageCount FROM geofences WHERE id = ? LIMIT 1').bind(id).first<{ usageCount: number }>();
    if (!existing) return errorResponse('Lokasi tidak ditemukan.', 404);
    if (Number(existing.usageCount || 0) > 0) {
      return errorResponse('Lokasi yang sudah pernah dipakai absensi tidak dapat dihapus. Silakan nonaktifkan saja.', 400);
    }
    await db.prepare('DELETE FROM geofences WHERE id = ?').bind(id).run();
    return jsonResponse({ ok: true });
  }

  // --- Attendance ---
  if (method === 'GET' && path === '/api/attendance') {
    const scope = url.searchParams.get('scope');
    if (isAdmin && scope === 'all') {
      const res = await db.prepare('SELECT * FROM attendance ORDER BY tanggal DESC').all<Record<string, unknown>>();
      return jsonResponse(res.results.map(mapAttendanceRow));
    }
    const res = await db
      .prepare('SELECT * FROM attendance WHERE staffId = ? ORDER BY tanggal DESC')
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonResponse(res.results.map(mapAttendanceRow));
  }

  if (method === 'GET' && path === '/api/attendance/public') {
    const tanggal = url.searchParams.get('tanggal') || getJakartaNow().isoDate;
    const [attRes, izinRes, cutiRes, staffSchedRes] = await Promise.all([
      db
        .prepare(
          'SELECT id, staffId, staffUid, staffNama, tanggal, jadwalMasuk, jamCheckIn, jamCheckOut, statusMasuk, statusHari, alasanMasukLibur FROM attendance WHERE tanggal = ?'
        )
        .bind(tanggal)
        .all<Record<string, unknown>>(),
      db
        .prepare("SELECT staffId, staffUid, nama FROM izinRequests WHERE tanggal = ? AND status = 'DISETUJUI'")
        .bind(tanggal)
        .all<Record<string, unknown>>(),
      db
        .prepare("SELECT staffId, staffUid, nama FROM cutiRequests WHERE tanggalMulai <= ? AND tanggalBerakhir >= ? AND statusAkhir = 'DISETUJUI'")
        .bind(tanggal, tanggal)
        .all<Record<string, unknown>>(),
      db
        .prepare('SELECT id, jadwalKerjaJson FROM staff')
        .all<{ id: string; jadwalKerjaJson: string }>(),
    ]);

    const izinSet = new Set(izinRes.results.map((r) => String(r.staffId)));
    const cutiSet = new Set(cutiRes.results.map((r) => String(r.staffId)));
    const jadwalByStaffId = new Map<string, WeeklySchedule>();
    for (const s of staffSchedRes.results) {
      jadwalByStaffId.set(String(s.id), safeJsonParse<WeeklySchedule>(s.jadwalKerjaJson, {} as WeeklySchedule));
    }

    const mapByStaff = new Map<string, AttendancePublicSummary>();
    for (const r of attRes.results) {
      const sid = String(r.staffId);
      const permit: 'Izin' | 'Cuti' | '' = cutiSet.has(sid) ? 'Cuti' : izinSet.has(sid) ? 'Izin' : '';
      const effectiveStatusMasuk = getEffectiveStatusMasuk(
        {
          tanggal: String(r.tanggal || ''),
          jadwalMasuk: String(r.jadwalMasuk || ''),
          jamCheckIn: String(r.jamCheckIn || ''),
          statusMasuk: String(r.statusMasuk || ''),
          alasanMasukLibur: String(r.alasanMasukLibur || ''),
        },
        jadwalByStaffId.get(sid)
      );
      mapByStaff.set(sid, {
        id: String(r.id),
        staffId: sid,
        staffUid: String(r.staffUid),
        staffNama: String(r.staffNama),
        tanggal: String(r.tanggal),
        jamCheckIn: String(r.jamCheckIn || ''),
        jamCheckOut: String(r.jamCheckOut || ''),
        statusMasuk: effectiveStatusMasuk,
        statusHari: String(r.statusHari || ''),
        statusIzinCuti: permit,
      });
    }

    for (const r of izinRes.results) {
      const sid = String(r.staffId);
      if (!mapByStaff.has(sid)) {
        mapByStaff.set(sid, {
          id: `izin_${sid}_${tanggal}`,
          staffId: sid,
          staffUid: String(r.staffUid || sid),
          staffNama: String(r.nama || ''),
          tanggal,
          jamCheckIn: '',
          jamCheckOut: '',
          statusMasuk: '',
          statusHari: 'Izin',
          statusIzinCuti: 'Izin',
        });
      }
    }

    for (const r of cutiRes.results) {
      const sid = String(r.staffId);
      const existing = mapByStaff.get(sid);
      if (existing) {
        existing.statusIzinCuti = 'Cuti';
      } else {
        mapByStaff.set(sid, {
          id: `cuti_${sid}_${tanggal}`,
          staffId: sid,
          staffUid: String(r.staffUid || sid),
          staffNama: String(r.nama || ''),
          tanggal,
          jamCheckIn: '',
          jamCheckOut: '',
          statusMasuk: '',
          statusHari: 'Cuti',
          statusIzinCuti: 'Cuti',
        });
      }
    }

    return jsonResponse(Array.from(mapByStaff.values()));
  }

  if (method === 'GET' && path === '/api/employee/activity-feed') {
    const now = getJakartaNow();
    const todayIso = now.isoDate;

    const parseFeedTs = (
      raw: unknown,
      fallbackIsoDate?: string,
      fallbackTime = '00:00'
    ): { isoDate: string; timeLabel: string; sortKey: number } => {
      const safeDate =
        fallbackIsoDate && /^\d{4}-\d{2}-\d{2}$/.test(fallbackIsoDate)
          ? fallbackIsoDate
          : todayIso;
      if (typeof raw === 'string' && raw.trim()) {
        const trimmed = raw.trim();
        const dmyMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[,\s]+(\d{2}:\d{2}))?/);
        if (dmyMatch) {
          const iso = `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
          const hhmm = dmyMatch[4] || fallbackTime;
          const ms = Date.parse(`${iso}T${hhmm}:00+07:00`);
          return { isoDate: iso, timeLabel: hhmm, sortKey: Number.isFinite(ms) ? ms : 0 };
        }
        const parsedMs = Date.parse(trimmed);
        if (Number.isFinite(parsedMs)) {
          const fmt = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Jakarta',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          });
          const pts: Record<string, string> = {};
          for (const p of fmt.formatToParts(new Date(parsedMs))) {
            if (p.type !== 'literal') pts[p.type] = p.value;
          }
          const hh = pts.hour === '24' ? '00' : pts.hour;
          return {
            isoDate: `${pts.year}-${pts.month}-${pts.day}`,
            timeLabel: `${hh}:${pts.minute}`,
            sortKey: parsedMs,
          };
        }
      }
      const cleanTime = /^\d{2}:\d{2}/.test(fallbackTime) ? fallbackTime.slice(0, 5) : '00:00';
      const fallbackMs = Date.parse(`${safeDate}T${cleanTime}:00+07:00`);
      return {
        isoDate: safeDate,
        timeLabel: cleanTime,
        sortKey: Number.isFinite(fallbackMs) ? fallbackMs : 0,
      };
    };

    const [staffRes, attRes, izinRes, cutiRes, actRes, actActionsRes, sigRes, payRes, jrnRes] = await Promise.all([
      db.prepare('SELECT id, namaLengkap, jabatan, fotoProfilUrl, jadwalKerjaJson FROM staff').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM attendance ORDER BY tanggal DESC, jamCheckIn DESC LIMIT 120').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM izinRequests ORDER BY tanggal DESC, createdAt DESC LIMIT 150').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM cutiRequests ORDER BY tanggalBerakhir DESC, createdAt DESC LIMIT 150').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM activities ORDER BY tanggal DESC LIMIT 80').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM activityActions ORDER BY actedAt DESC LIMIT 120').all<Record<string, unknown>>(),
      db.prepare('SELECT id, payrollId, staffId, nama, periodeLabel, signedAt, createdAt FROM payrollSignatures ORDER BY createdAt DESC LIMIT 120').all<Record<string, unknown>>(),
      db.prepare("SELECT id, staffId, nama, jabatan, periodeLabel, isSigned, signedAt, updatedAt FROM payroll WHERE statusPayroll = 'DIPUBLIKASIKAN' AND isSigned = 1 ORDER BY updatedAt DESC LIMIT 120").all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM teachingJournals ORDER BY tanggalMengajar DESC, createdAt DESC LIMIT 100').all<Record<string, unknown>>(),
    ]);

    const staffMap = new Map<string, { nama: string; jabatan: string; foto: string; jadwalKerja: WeeklySchedule }>();
    for (const s of staffRes.results) {
      staffMap.set(String(s.id), {
        nama: String(s.namaLengkap || ''),
        jabatan: String(s.jabatan || 'Pegawai'),
        foto: sanitizeSafeUrl(String(s.fotoProfilUrl || '')),
        jadwalKerja: safeJsonParse<WeeklySchedule>(s.jadwalKerjaJson, {} as WeeklySchedule),
      });
    }

    const actMap = new Map<string, { namaKegiatan: string; lokasi: string; tanggal: string }>();
    for (const a of actRes.results) {
      actMap.set(String(a.id), {
        namaKegiatan: String(a.namaKegiatan || 'Kegiatan Sekolah'),
        lokasi: String(a.lokasi || ''),
        tanggal: String(a.tanggal || ''),
      });
    }

    const feed: EmployeeActivityFeedItem[] = [];

    for (const att of attRes.results) {
      const sid = String(att.staffId || '');
      const st = staffMap.get(sid);
      const nama = st?.nama || String(att.staffNama || '');
      const jabatan = st?.jabatan || 'Pegawai';
      const foto = st?.foto;
      const tanggal = String(att.tanggal || '');
      const jamIn = String(att.jamCheckIn || '');
      const jamOut = String(att.jamCheckOut || '');

      if (jamIn) {
        const ts = parseFeedTs(undefined, tanggal, jamIn);
        const loc = String(att.lokasiMasukNama || 'Lokasi absensi');
        const dist = Number(att.jarakMasukMeter || 0);
        const alasanLibur = String(att.alasanMasukLibur || '');
        const alasanTerlambat = String(att.alasanTerlambat || '');
        const materi = String(att.materiPengajaran || '');
        feed.push({
          id: `att_in_${att.id}`,
          staffId: sid,
          staffNama: nama,
          staffJabatan: jabatan,
          fotoProfilUrl: foto,
          category: 'absensi',
          actionTitle: 'cek in',
          detailText: `${loc}${dist ? ` (${dist}m)` : ''}${alasanLibur ? ` · Alasan masuk libur: ${alasanLibur}` : ''}${alasanTerlambat ? ` · Alasan terlambat: ${alasanTerlambat}` : ''}${materi ? ` · Materi: ${materi}` : ''}`,
          badgeLabel:
            getEffectiveStatusMasuk(
              {
                tanggal,
                jadwalMasuk: String(att.jadwalMasuk || ''),
                jamCheckIn: jamIn,
                statusMasuk: String(att.statusMasuk || ''),
                alasanMasukLibur: alasanLibur,
              },
              st?.jadwalKerja
            ) || 'Check In',
          isoDate: tanggal,
          timeLabel: jamIn,
          sortKey: ts.sortKey,
          iconKind: 'checkin',
        });
      }
      if (jamOut) {
        const ts = parseFeedTs(undefined, tanggal, jamOut);
        const loc = String(att.lokasiPulangNama || att.lokasiMasukNama || 'Lokasi absensi');
        const dist = Number(att.jarakPulangMeter || 0);
        const alasanPulangCepat = String(att.alasanPulangCepat || '');
        feed.push({
          id: `att_out_${att.id}`,
          staffId: sid,
          staffNama: nama,
          staffJabatan: jabatan,
          fotoProfilUrl: foto,
          category: 'absensi',
          actionTitle: 'cek out',
          detailText: `${loc}${dist ? ` (${dist}m)` : ''}${alasanPulangCepat ? ` · Alasan pulang cepat: ${alasanPulangCepat}` : ''}`,
          badgeLabel: String(att.statusPulang || 'Sudah Check Out'),
          isoDate: tanggal,
          timeLabel: jamOut,
          sortKey: ts.sortKey + 1,
          iconKind: 'checkout',
        });
      }
    }

    for (const iz of izinRes.results) {
      const sid = String(iz.staffId || '');
      const st = staffMap.get(sid);
      const nama = st?.nama || String(iz.nama || '');
      const jabatan = st?.jabatan || 'Pegawai';
      const foto = st?.foto;
      const status = String(iz.status || 'MENUNGGU');
      const tanggal = String(iz.tanggal || '');
      const ts = parseFeedTs(iz.createdAt, tanggal, '07:00');
      const safeAttachment = normalizeSafeDocUrl(String(iz.lampiranUrl || ''));
      const izinRecord: IzinRequest = {
        ...(iz as unknown as IzinRequest),
        lampiranUrl: safeAttachment,
        pernyataanDisetujui: Boolean(iz.pernyataanDisetujui),
      };
      feed.push({
        id: `izin_${iz.id}`,
        staffId: sid,
        staffNama: nama,
        staffJabatan: jabatan,
        fotoProfilUrl: foto,
        category: 'perizinan',
        actionTitle: 'pengajuan izin',
        detailText: `${String(iz.jenisIzin || 'Izin')} tanggal ${formatTanggalID(tanggal)} · Pengganti: ${String(iz.penggantiNama || '-')}`,
        badgeLabel: status === 'MENUNGGU' ? 'MENUNGGU ACC' : `IZIN ${status}`,
        isoDate: ts.isoDate,
        activeUntilIsoDate: status !== 'DITOLAK' && tanggal ? tanggal : undefined,
        timeLabel: ts.timeLabel,
        sortKey: ts.sortKey,
        iconKind: 'izin',
        attachmentUrl: safeAttachment || undefined,
        izinRecord,
      });
    }

    for (const ct of cutiRes.results) {
      const sid = String(ct.staffId || '');
      const st = staffMap.get(sid);
      const nama = st?.nama || String(ct.nama || '');
      const jabatan = st?.jabatan || 'Pegawai';
      const foto = st?.foto;
      const mulai = String(ct.tanggalMulai || '');
      const akhir = String(ct.tanggalBerakhir || '');
      const statusAkhir = String(ct.statusAkhir || 'MENUNGGU');
      const ts = parseFeedTs(ct.createdAt, mulai, '07:00');
      const safeAttachment = normalizeSafeDocUrl(String(ct.lampiranUrl || ''));
      const cutiRecord: CutiRequest = {
        ...(ct as unknown as CutiRequest),
        jumlahHari: Number(ct.jumlahHari || 0),
        lampiranUrl: safeAttachment,
        pernyataanDisetujui: Boolean(ct.pernyataanDisetujui),
      };
      feed.push({
        id: `cuti_${ct.id}`,
        staffId: sid,
        staffNama: nama,
        staffJabatan: jabatan,
        fotoProfilUrl: foto,
        category: 'perizinan',
        actionTitle: 'pengajuan cuti',
        detailText: `${String(ct.jenisCuti || 'Cuti')} (${Number(ct.jumlahHari || 0)} hari: ${formatTanggalID(mulai)} s/d ${formatTanggalID(akhir)})`,
        badgeLabel: statusAkhir === 'MENUNGGU' ? 'CUTI MENUNGGU' : `CUTI ${statusAkhir}`,
        isoDate: ts.isoDate,
        activeUntilIsoDate: statusAkhir !== 'DITOLAK' && (akhir || mulai) ? akhir || mulai : undefined,
        timeLabel: ts.timeLabel,
        sortKey: ts.sortKey,
        iconKind: 'cuti',
        attachmentUrl: safeAttachment || undefined,
        cutiRecord,
      });
    }

    for (const aa of actActionsRes.results) {
      const sid = String(aa.staffId || '');
      const st = staffMap.get(sid);
      const nama = st?.nama || String(aa.nama || '');
      const jabatan = st?.jabatan || 'Pegawai';
      const foto = st?.foto;
      const act = actMap.get(String(aa.activityId || ''));
      const tipe = String(aa.tipeAksi || 'TTD');
      const ts = parseFeedTs(aa.actedAt || aa.createdAt, act?.tanggal, '08:00');
      feed.push({
        id: `act_action_${aa.id}`,
        staffId: sid,
        staffNama: nama,
        staffJabatan: jabatan,
        fotoProfilUrl: foto,
        category: 'ttd',
        actionTitle: tipe === 'TTD' ? 'sudah ttd kegiatan' : 'izin tidak ikut kegiatan',
        detailText: `${act?.namaKegiatan || 'Kegiatan Sekolah'}${act?.lokasi ? ` · ${act.lokasi}` : ''}`,
        badgeLabel: tipe === 'TTD' ? 'TTD KEGIATAN' : 'IZIN KEGIATAN',
        isoDate: ts.isoDate,
        timeLabel: ts.timeLabel,
        sortKey: ts.sortKey,
        iconKind: 'ttd_kegiatan',
      });
    }

    const seenPayrollIds = new Set<string>();
    for (const sig of sigRes.results) {
      const pid = String(sig.payrollId || '');
      seenPayrollIds.add(pid);
      const sid = String(sig.staffId || '');
      const st = staffMap.get(sid);
      const ts = parseFeedTs(sig.signedAt || sig.createdAt, todayIso, '09:00');
      feed.push({
        id: `sig_pay_${sig.id}`,
        staffId: sid,
        staffNama: st?.nama || String(sig.nama || ''),
        staffJabatan: st?.jabatan || 'Pegawai',
        fotoProfilUrl: st?.foto,
        category: 'ttd',
        actionTitle: 'sudah ttd mukafaah',
        detailText: `${String(sig.periodeLabel || '')}`,
        badgeLabel: 'TTD MUKAFAAH',
        isoDate: ts.isoDate,
        timeLabel: ts.timeLabel,
        sortKey: ts.sortKey,
        iconKind: 'ttd_mukafaah',
      });
    }

    for (const p of payRes.results) {
      const pid = String(p.id || '');
      if (seenPayrollIds.has(pid)) continue;
      const sid = String(p.staffId || '');
      const st = staffMap.get(sid);
      const ts = parseFeedTs(p.signedAt || p.updatedAt, todayIso, '09:00');
      feed.push({
        id: `pay_signed_${pid}`,
        staffId: sid,
        staffNama: st?.nama || String(p.nama || ''),
        staffJabatan: st?.jabatan || String(p.jabatan || 'Pegawai'),
        fotoProfilUrl: st?.foto,
        category: 'ttd',
        actionTitle: 'sudah ttd mukafaah',
        detailText: `${String(p.periodeLabel || '')}`,
        badgeLabel: 'TTD MUKAFAAH',
        isoDate: ts.isoDate,
        timeLabel: ts.timeLabel,
        sortKey: ts.sortKey,
        iconKind: 'ttd_mukafaah',
      });
    }

    for (const jrn of jrnRes.results) {
      const sid = String(jrn.staffId || '');
      const st = staffMap.get(sid);
      const tgl = String(jrn.tanggalMengajar || '');
      const ts = parseFeedTs(jrn.createdAt, tgl, '10:00');
      feed.push({
        id: `jrn_${jrn.id}`,
        staffId: sid,
        staffNama: st?.nama || String(jrn.namaPengajar || ''),
        staffJabatan: st?.jabatan || 'Pengajar',
        fotoProfilUrl: st?.foto,
        category: 'jurnal',
        actionTitle: 'mengisi jurnal mengajar',
        detailText: `${String(jrn.mataPelajaran || '')} (Jam ke-${Number(jrn.jamMulai || 1)} s/d ${Number(jrn.jamSelesai || 1)}) · ${String(jrn.materiPelajaran || '')}`,
        badgeLabel: 'JURNAL MENGAJAR',
        isoDate: tgl || ts.isoDate,
        timeLabel: ts.timeLabel,
        sortKey: ts.sortKey,
        iconKind: 'jurnal',
      });
    }

    const yesterdayIso = new Date(Date.parse(`${todayIso}T00:00:00Z`) - 86_400_000)
      .toISOString()
      .slice(0, 10);
    const recentFeed = feed.filter(
      (item) =>
        item.isoDate === todayIso ||
        item.isoDate === yesterdayIso ||
        Boolean(item.activeUntilIsoDate && item.activeUntilIsoDate >= todayIso)
    );
    recentFeed.sort((a, b) => b.sortKey - a.sortKey);
    return jsonResponse(recentFeed.slice(0, 250));
  }

  if (method === 'POST' && path === '/api/attendance/check-in') {
    const body = await readJson<{
      lat?: number;
      lng?: number;
      accuracy?: number;
      deviceInfo?: string;
      materiPengajaran?: string;
      alasanMasukLibur?: string;
      alasanTerlambat?: string;
      studentAttendances?: Array<{ santriId: string; namaSantri: string; kelas: string; kehadiranSantri: string }>;
    }>(request);

    const lat = Number(body.lat);
    const lng = Number(body.lng);
    const accuracy = body.accuracy != null ? Number(body.accuracy) : null;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return errorResponse('Koordinat GPS tidak valid. Pastikan izin lokasi diaktifkan.');
    }

    const now = getJakartaNow();
    const attId = sanitizeId(`${currentStaff.id}_${now.isoDate}`);
    const existing = await db
      .prepare('SELECT id FROM attendance WHERE staffId = ? AND tanggal = ? LIMIT 1')
      .bind(currentStaff.id, now.isoDate)
      .first<{ id: string }>();
    if (existing) {
      return errorResponse('Anda sudah melakukan Check In pada hari ini.');
    }

    const daySchedule = currentStaff.jadwalKerja?.[now.dayKey];
    const holidayRows = await db
      .prepare(
        "SELECT namaKegiatan, targetStaffIdsJson FROM tanggalPenting WHERE statusAktif = 'Aktif' AND COALESCE(isLibur, 0) = 1 AND tanggalMulai <= ? AND COALESCE(NULLIF(tanggalSelesai, ''), tanggalMulai) >= ?"
      )
      .bind(now.isoDate, now.isoDate)
      .all<{ namaKegiatan: string; targetStaffIdsJson: string }>();
    const matchedHoliday = (holidayRows.results || []).find((r) => {
      const targets = safeJsonParse<string[]>(r.targetStaffIdsJson, []);
      return !Array.isArray(targets) || targets.length === 0 || targets.includes(currentStaff.id);
    });
    const isScheduleHoliday = !daySchedule || !daySchedule.jamMasuk || !daySchedule.jamPulang;
    const isHoliday = isScheduleHoliday || Boolean(matchedHoliday);
    const alasanMasukLibur = String(body.alasanMasukLibur || '').trim().slice(0, 400);
    if (isHoliday && !alasanMasukLibur) {
      return errorResponse(
        matchedHoliday
          ? `Hari ini ditetapkan sebagai hari libur (${matchedHoliday.namaKegiatan}). Mohon isi alasan: Kenapa anda hari ini masuk ?`
          : 'Hari ini jadwal libur Anda. Mohon isi alasan: Kenapa anda hari ini masuk ?'
      );
    }
    const schedInMin = !isHoliday ? hhmmToMinutes(daySchedule.jamMasuk) : null;
    const nowMin = hhmmToMinutes(now.hhmm);
    const lateMinutes = schedInMin !== null && nowMin !== null ? nowMin - schedInMin : 0;
    const alasanTerlambat = String(body.alasanTerlambat || '').trim().slice(0, 400);
    if (!isHoliday && lateMinutes > 0 && !alasanTerlambat) {
      return errorResponse(
        `Waktu check in melewati jadwal masuk (${daySchedule.jamMasuk} WIB). Mohon isi alasan terlambat terlebih dahulu.`
      );
    }

    const geoRows = await db.prepare("SELECT * FROM geofences WHERE status = 'Aktif'").all<Record<string, unknown>>();
    const geofences = geoRows.results.map(mapGeofenceRow);
    const staffAllowedIds = new Set(currentStaff.allowedGeofenceIds || []);
    const permitted = geofences.filter(
      (g) => g.cakupan === 'SEMUA' || g.allowedStaffIds.includes(currentStaff.id) || staffAllowedIds.has(g.id)
    );
    if (permitted.length === 0) {
      return errorResponse('Belum ada titik lokasi absensi aktif yang diizinkan untuk akun Anda. Hubungi Administrator.');
    }

    let matched: { geo: GeofenceLocation; distance: number } | null = null;
    let nearestDistance = Infinity;
    let nearestName = '';
    for (const geo of permitted) {
      const dist = haversineDistanceMeters(lat, lng, geo.latitude, geo.longitude);
      if (dist < nearestDistance) {
        nearestDistance = dist;
        nearestName = geo.namaLokasi;
      }
      if (dist <= geo.radiusMeter) {
        if (!matched || dist < matched.distance) {
          matched = { geo, distance: dist };
        }
      }
    }

    if (!matched) {
      return errorResponse(
        `Lokasi Anda berada di luar radius absensi (${Math.round(nearestDistance)} meter dari ${nearestName}). Mendekatlah ke titik absensi yang ditentukan.`
      );
    }

    const isFreelance = currentStaff.jenisPegawai === 'Pegawai Freelance';
    const materiPengajaran = String(body.materiPengajaran || '').trim();
    const studentAttendances = Array.isArray(body.studentAttendances) ? body.studentAttendances : [];

    const jadwalMasuk = isHoliday ? '' : daySchedule.jamMasuk;
    const jadwalPulang = isHoliday ? '' : daySchedule.jamPulang;
    const statusMasuk = isHoliday
      ? 'Masuk Hari Libur'
      : lateMinutes <= ATTENDANCE_LATE_TOLERANCE_MINUTES
      ? 'Tepat Waktu'
      : 'Terlambat';
    let suspiciousFlag = 0;
    let suspiciousReason = '';
    if (accuracy !== null && accuracy > 250) {
      suspiciousFlag = 1;
      suspiciousReason = `Akurasi GPS rendah (${Math.round(accuracy)}m)`;
    }

    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO attendance (
          id, staffId, staffUid, staffNama, tanggal, jadwalMasuk, jadwalPulang, jamCheckIn, jamCheckOut,
          statusMasuk, statusPulang, statusHari, lokasiMasukId, lokasiMasukNama, jarakMasukMeter,
          akurasiMasukMeter, latMasuk, lngMasuk, materiPengajaran, alasanMasukLibur, alasanTerlambat, deviceInfo, suspiciousFlag, suspiciousReason,
          createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, '', 'Sudah Check In', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        attId,
        currentStaff.id,
        currentStaff.uid,
        currentStaff.namaLengkap,
        now.isoDate,
        jadwalMasuk,
        jadwalPulang,
        now.hhmm,
        statusMasuk,
        matched.geo.id,
        matched.geo.namaLokasi,
        Math.round(matched.distance),
        accuracy !== null ? Math.round(accuracy) : null,
        lat,
        lng,
        materiPengajaran.slice(0, 400),
        isHoliday ? alasanMasukLibur : '',
        !isHoliday && lateMinutes > 0 ? alasanTerlambat : '',
        resolveServerDeviceInfo(request, body.deviceInfo),
        suspiciousFlag,
        suspiciousReason,
        nowIso,
        nowIso
      )
      .run();

    await db
      .prepare('UPDATE geofences SET usageCount = usageCount + 1, updatedAt = ? WHERE id = ?')
      .bind(nowIso, matched.geo.id)
      .run();

    if (isFreelance && studentAttendances.length > 0) {
      const stmts = studentAttendances.map((s) => {
        const sid = sanitizeId(`${attId}_${s.santriId}`);
        return db
          .prepare(
            `INSERT OR REPLACE INTO freelanceStudentAttendance (
              id, attendanceId, tanggal, jamCheckIn, staffId, staffUid, namaPengajar, emailPengajar,
              materiPengajaran, santriId, namaSantri, kelas, kehadiranSantri, waktuDicatat, createdAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            sid,
            attId,
            now.isoDate,
            now.hhmm,
            currentStaff.id,
            currentStaff.uid,
            currentStaff.namaLengkap,
            currentStaff.email || '',
            materiPengajaran.slice(0, 400),
            String(s.santriId),
            String(s.namaSantri),
            String(s.kelas),
            ['Hadir', 'Sakit', 'Izin', 'Alpa'].includes(s.kehadiranSantri) ? s.kehadiranSantri : 'Hadir',
            `${now.formattedDate} ${now.hhmm}`,
            nowIso
          );
      });
      await db.batch(stmts);
    }

    return jsonResponse({
      ok: true,
      message: `Check In berhasil pada ${now.hhmm} WIB (${statusMasuk}) di ${matched.geo.namaLokasi}.`,
    });
  }

  if (method === 'POST' && path === '/api/attendance/check-out') {
    const body = await readJson<{ lat?: number; lng?: number; accuracy?: number; deviceInfo?: string; alasanPulangCepat?: string }>(request);
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    const accuracy = body.accuracy != null ? Number(body.accuracy) : null;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return errorResponse('Koordinat GPS tidak valid.');
    }

    const now = getJakartaNow();
    const existingRow = await db
      .prepare(
        "SELECT * FROM attendance WHERE staffId = ? AND tanggal = ? ORDER BY CASE WHEN COALESCE(jamCheckOut, '') = '' THEN 0 ELSE 1 END, updatedAt DESC, createdAt DESC LIMIT 1"
      )
      .bind(currentStaff.id, now.isoDate)
      .first<Record<string, unknown>>();
    if (!existingRow) {
      return errorResponse('Anda belum melakukan Check In hari ini.');
    }
    const existing = mapAttendanceRow(existingRow);
    if (existing.jamCheckOut) {
      return errorResponse('Anda sudah melakukan Check Out hari ini.');
    }
    const createdMs = existingRow.createdAt ? Date.parse(String(existingRow.createdAt)) : NaN;
    if (Number.isFinite(createdMs)) {
      const elapsedMs = Date.now() - createdMs;
      if (elapsedMs >= 0 && elapsedMs < 60_000) {
        return errorResponse(
          'Check Out terlalu cepat setelah Check In. Tunggu minimal 1 menit untuk mencegah salah klik ganda.'
        );
      }
    }

    const daySchedule = currentStaff.jadwalKerja?.[now.dayKey];
    const holidayOutRows = await db
      .prepare(
        "SELECT targetStaffIdsJson FROM tanggalPenting WHERE statusAktif = 'Aktif' AND COALESCE(isLibur, 0) = 1 AND tanggalMulai <= ? AND COALESCE(NULLIF(tanggalSelesai, ''), tanggalMulai) >= ?"
      )
      .bind(now.isoDate, now.isoDate)
      .all<{ targetStaffIdsJson: string }>();
    const hasHolidayToday = (holidayOutRows.results || []).some((r) => {
      const targets = safeJsonParse<string[]>(r.targetStaffIdsJson, []);
      return !Array.isArray(targets) || targets.length === 0 || targets.includes(currentStaff.id);
    });
    const isHolidayCheckOut =
      hasHolidayToday || (!existing.jadwalPulang && (!daySchedule || !daySchedule.jamPulang));
    const jadwalPulang = existing.jadwalPulang || daySchedule?.jamPulang || '15:00';
    const statusPulang = isHolidayCheckOut
      ? 'Pulang Hari Libur'
      : now.hhmm >= jadwalPulang
      ? 'Tepat Waktu'
      : 'Pulang Cepat';
    const alasanPulangCepat = String(body.alasanPulangCepat || '').trim().slice(0, 400);
    if (statusPulang === 'Pulang Cepat' && !alasanPulangCepat) {
      return errorResponse('Anda melakukan Check Out lebih awal dari jadwal pulang. Mohon isi alasan pulang cepat terlebih dahulu.');
    }

    const geoRows = await db.prepare("SELECT * FROM geofences WHERE status = 'Aktif'").all<Record<string, unknown>>();
    const geofences = geoRows.results.map(mapGeofenceRow);
    const staffAllowedIds = new Set(currentStaff.allowedGeofenceIds || []);
    const permitted = geofences.filter(
      (g) => g.cakupan === 'SEMUA' || g.allowedStaffIds.includes(currentStaff.id) || staffAllowedIds.has(g.id)
    );

    let matched: { geo: GeofenceLocation; distance: number } | null = null;
    let nearestDistance = Infinity;
    let nearestName = '';
    for (const geo of permitted) {
      const dist = haversineDistanceMeters(lat, lng, geo.latitude, geo.longitude);
      if (dist < nearestDistance) {
        nearestDistance = dist;
        nearestName = geo.namaLokasi;
      }
      if (dist <= geo.radiusMeter) {
        if (!matched || dist < matched.distance) {
          matched = { geo, distance: dist };
        }
      }
    }

    if (!matched) {
      return errorResponse(`Lokasi Check Out berada di luar radius (${Math.round(nearestDistance)} meter dari ${nearestName}).`);
    }

    const nowIso = new Date().toISOString();
    const resolvedOutDevice = resolveServerDeviceInfo(request, body.deviceInfo);
    const nextDeviceInfo =
      isWeakDeviceInfo(existing.deviceInfo || '') && resolvedOutDevice && !isWeakDeviceInfo(resolvedOutDevice)
        ? resolvedOutDevice
        : existing.deviceInfo || resolvedOutDevice;
    await db
      .prepare(
        `UPDATE attendance SET
          jamCheckOut = ?, statusPulang = ?, statusHari = 'Sudah Check Out',
          lokasiPulangId = ?, lokasiPulangNama = ?, jarakPulangMeter = ?, akurasiPulangMeter = ?,
          latPulang = ?, lngPulang = ?, alasanPulangCepat = ?, deviceInfo = ?, updatedAt = ?
         WHERE id = ?`
      )
      .bind(
        now.hhmm,
        statusPulang,
        matched.geo.id,
        matched.geo.namaLokasi,
        Math.round(matched.distance),
        accuracy !== null ? Math.round(accuracy) : null,
        lat,
        lng,
        statusPulang === 'Pulang Cepat' ? alasanPulangCepat : '',
        nextDeviceInfo.slice(0, 300),
        nowIso,
        existing.id
      )
      .run();

    return jsonResponse({
      ok: true,
      message: `Check Out berhasil pada ${now.hhmm} WIB (${statusPulang}) di ${matched.geo.namaLokasi}.`,
    });
  }

  if (method === 'POST' && path === '/api/attendance/import') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<{ rows?: Array<Partial<AttendanceRecord>> }>(request);
    const rows = Array.isArray(body.rows) ? body.rows : [];
    let imported = 0;
    let skipped = 0;
    const nowIso = new Date().toISOString();
    for (const r of rows) {
      const staffIdStr = String(r.staffId || '').trim();
      const tanggalStr = String(r.tanggal || '').trim();
      const attId = sanitizeId(`${staffIdStr}_${tanggalStr}`);
      const exist = await db
        .prepare('SELECT id FROM attendance WHERE id = ? OR (staffId = ? AND tanggal = ?) LIMIT 1')
        .bind(attId, staffIdStr, tanggalStr)
        .first();
      if (exist) {
        skipped++;
        continue;
      }
      await db
        .prepare(
          `INSERT INTO attendance (
            id, staffId, staffUid, staffNama, tanggal, jamCheckIn, jamCheckOut, statusMasuk, statusPulang,
            statusHari, lokasiMasukId, lokasiMasukNama, jarakMasukMeter, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'csv_import', ?, 0, ?, ?)`
        )
        .bind(
          attId,
          String(r.staffId || ''),
          String(r.staffUid || r.staffId || ''),
          String(r.staffNama || ''),
          String(r.tanggal || ''),
          String(r.jamCheckIn || ''),
          String(r.jamCheckOut || ''),
          String(r.statusMasuk || 'Tepat Waktu'),
          String(r.statusPulang || ''),
          String(r.statusHari || 'Sudah Check Out'),
          String(r.lokasiMasukNama || 'Migrasi CSV'),
          nowIso,
          nowIso
        )
        .run();
      imported++;
    }
    return jsonResponse({ imported, skipped });
  }

  if (method === 'PUT' && path.startsWith('/api/attendance/')) {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/attendance/'.length));
    const existingRow = await db
      .prepare('SELECT * FROM attendance WHERE id = ? LIMIT 1')
      .bind(id)
      .first<Record<string, unknown>>();
    if (!existingRow) {
      return errorResponse('Data absensi tidak ditemukan.', 404);
    }
    const existing = mapAttendanceRow(existingRow);
    const body = await readJson<Partial<AttendanceRecord>>(request);
    const tanggal = String(body.tanggal || existing.tanggal).trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
      return errorResponse('Format tanggal tidak valid (gunakan YYYY-MM-DD).');
    }
    const jamCheckIn = String(body.jamCheckIn ?? existing.jamCheckIn).trim().slice(0, 10);
    const jamCheckOut = String(body.jamCheckOut ?? existing.jamCheckOut ?? '').trim().slice(0, 10);
    const statusMasuk = String(body.statusMasuk ?? existing.statusMasuk).trim().slice(0, 40) || 'Tepat Waktu';
    const statusPulang = String(body.statusPulang ?? existing.statusPulang ?? '').trim().slice(0, 40);
    const statusHari =
      String(body.statusHari ?? existing.statusHari).trim().slice(0, 60) ||
      (jamCheckOut ? 'Sudah Check Out' : 'Sudah Check In');
    const lokasiMasukNama = String(body.lokasiMasukNama ?? existing.lokasiMasukNama).trim().slice(0, 120);
    const lokasiPulangNama = String(body.lokasiPulangNama ?? existing.lokasiPulangNama ?? '').trim().slice(0, 120);
    const materiPengajaran = String(body.materiPengajaran ?? existing.materiPengajaran ?? '').trim().slice(0, 400);
    const nowIso = new Date().toISOString();

    await db
      .prepare(
        `UPDATE attendance SET
          tanggal = ?, jamCheckIn = ?, jamCheckOut = ?, statusMasuk = ?, statusPulang = ?,
          statusHari = ?, lokasiMasukNama = ?, lokasiPulangNama = ?, materiPengajaran = ?, updatedAt = ?
         WHERE id = ?`
      )
      .bind(
        tanggal,
        jamCheckIn,
        jamCheckOut,
        statusMasuk,
        statusPulang,
        statusHari,
        lokasiMasukNama,
        lokasiPulangNama,
        materiPengajaran,
        nowIso,
        id
      )
      .run();

    await writeAudit(
      db,
      currentStaff,
      'UPDATE_ATTENDANCE',
      'attendance',
      id,
      `Ubah absensi ${existing.staffNama} (${tanggal} ${jamCheckIn}-${jamCheckOut || '-'})`
    );

    await dispatchNotificationEvent(db, env, {
      category: 'izin_cuti',
      staffIds: [existing.staffId],
      title: 'Pembaruan Riwayat Kehadiran',
      message: `Admin memperbarui catatan kehadiran tanggal ${formatTanggalID(tanggal)} (${statusMasuk}${jamCheckOut ? ` · Pulang ${jamCheckOut}` : ''}).`,
      type: 'INFO',
      targetMenu: 'riwayat',
      tag: `att-update-${id}`,
      createdBy: currentStaff.id,
    }).catch(() => {});

    return jsonResponse({ ok: true });
  }

  if (method === 'DELETE' && path.startsWith('/api/attendance/')) {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/attendance/'.length));
    const existingRow = await db
      .prepare('SELECT id, staffNama, tanggal FROM attendance WHERE id = ? LIMIT 1')
      .bind(id)
      .first<{ id: string; staffNama: string; tanggal: string }>();
    if (!existingRow) {
      return errorResponse('Data absensi tidak ditemukan.', 404);
    }

    await db.prepare('DELETE FROM freelanceStudentAttendance WHERE attendanceId = ?').bind(id).run();
    await db.prepare('DELETE FROM attendance WHERE id = ?').bind(id).run();
    await writeAudit(
      db,
      currentStaff,
      'DELETE_ATTENDANCE',
      'attendance',
      id,
      `Hapus absensi ${existingRow.staffNama} tanggal ${existingRow.tanggal}`
    );

    return jsonResponse({ ok: true });
  }

  // --- Izin Requests ---
  if (method === 'GET' && path === '/api/izin') {
    const scope = url.searchParams.get('scope');
    const sql =
      isAdmin && scope === 'all'
        ? 'SELECT * FROM izinRequests ORDER BY tanggal DESC'
        : 'SELECT * FROM izinRequests WHERE staffId = ? ORDER BY tanggal DESC';
    const res =
      isAdmin && scope === 'all'
        ? await db.prepare(sql).all<Record<string, unknown>>()
        : await db.prepare(sql).bind(currentStaff.id).all<Record<string, unknown>>();
    const list: IzinRequest[] = await Promise.all(
      res.results.map(async (r) => {
        const status = String(r.status) as IzinRequest['status'];
        const shareToken =
          status === 'DISETUJUI'
            ? await createPermitShareToken(db, 'izin', String(r.id), vaultSecret)
            : undefined;
        return {
          ...(r as unknown as IzinRequest),
          lampiranUrl: normalizeSafeDocUrl(String(r.lampiranUrl || '')),
          pernyataanDisetujui: Boolean(r.pernyataanDisetujui),
          ...(shareToken ? { shareToken } : {}),
        };
      })
    );
    return jsonResponse(list);
  }

  if (method === 'POST' && path === '/api/izin') {
    const body = await readJson<Partial<IzinRequest>>(request);
    if (!body.tanggal || !body.jenisIzin || !body.alasan || !body.penggantiId || !body.tugasDilimpahkan || !body.pernyataanDisetujui) {
      return errorResponse('Seluruh kolom formulir izin wajib dilengkapi.');
    }
    const lampiranUrl = normalizeSafeDocUrl(body.lampiranUrl);
    const id = generateId('izn');
    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO izinRequests (
          id, staffId, staffUid, nama, email, noWa, tanggal, jenisIzin, alasan,
          penggantiId, penggantiNama, tugasDilimpahkan, pernyataanDisetujui, lampiranUrl, status, createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'MENUNGGU', ?, ?)`
      )
      .bind(
        id,
        currentStaff.id,
        currentStaff.uid,
        currentStaff.namaLengkap,
        currentStaff.email || '',
        currentStaff.noWa || '',
        String(body.tanggal).slice(0, 10),
        String(body.jenisIzin).slice(0, 80),
        String(body.alasan).slice(0, 500),
        String(body.penggantiId),
        String(body.penggantiNama || '').slice(0, 120),
        String(body.tugasDilimpahkan).slice(0, 500),
        lampiranUrl,
        nowIso,
        nowIso
      )
      .run();

    // Notify Admin WA if configured
    const wa = await getSettingDoc<WhatsAppSettings>(db, 'whatsapp', DEFAULT_WA);
    if (wa.waEnabled && wa.waNotifyIzin) {
      const nowSubmit = getJakartaNow();
      const adminPhones = await resolveAdminPhones(db, wa);
      const izinMsg = [
        '📥 PENGAJUAN PERIZINAN Tidak masuk',
        '',
        `Nama : ${currentStaff.namaLengkap}`,
        `Jabatan : ${currentStaff.jabatan || '-'}`,
        `Tgl pengajuan : ${nowSubmit.formattedDate} ${nowSubmit.hhmm}`,
        `Tanggal izin : ${formatTanggalID(String(body.tanggal))}`,
        `Jenis izin : ${body.jenisIzin}`,
        `Alasan : ${body.alasan}`,
        ...(lampiranUrl ? ['Lampiran bukti : Tersedia (lihat di aplikasi)'] : []),
        '',
        `Mohon untuk segera konfirmasi di ${APP_PUBLIC_URL}`,
      ].join('\n');
      for (const phone of adminPhones) {
        await sendFonnteWhatsApp(env, db, phone, izinMsg);
      }
    }

    const adminIds = await resolveAdminStaffIds(db);
    await sendWebPushToStaffIds(db, env, adminIds, {
      title: 'Pengajuan Izin Baru',
      body: `${currentStaff.namaLengkap} mengajukan izin (${String(body.jenisIzin)}) tanggal ${formatTanggalID(String(body.tanggal))}.`,
      tag: `izin-${id}`,
      menu: 'perizinan',
    }).catch(() => {});

    return jsonResponse({ ok: true, id }, 201);
  }

  if (method === 'POST' && path.startsWith('/api/izin/') && path.endsWith('/review')) {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/izin/'.length, -'/review'.length));
    const body = await readJson<{ decision?: 'DISETUJUI' | 'DITOLAK'; catatanAdmin?: string }>(request);
    if (body.decision !== 'DISETUJUI' && body.decision !== 'DITOLAK') {
      return errorResponse('Keputusan harus DISETUJUI atau DITOLAK.');
    }
    const existing = await db.prepare('SELECT * FROM izinRequests WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();
    if (!existing) return errorResponse('Pengajuan izin tidak ditemukan.', 404);

    const now = getJakartaNow();
    const nowIso = new Date().toISOString();
    const catatanClean = String(body.catatanAdmin || '').slice(0, 300);
    await db
      .prepare('UPDATE izinRequests SET status = ?, catatanAdmin = ?, reviewedBy = ?, reviewedAt = ?, updatedAt = ? WHERE id = ?')
      .bind(body.decision, catatanClean, currentStaff.username, `${now.formattedDate} ${now.hhmm}`, nowIso, id)
      .run();

    const wa = await getSettingDoc<WhatsAppSettings>(db, 'whatsapp', DEFAULT_WA);
    if (wa.waEnabled && wa.waNotifyApproval) {
      const applicantInfo = await resolveStaffInfo(db, String(existing.staffId), existing.noWa);
      const tglPengajuan = formatJakartaDateTime(existing.createdAt);
      const adminActorLabel = `${currentStaff.namaLengkap || currentStaff.username}${catatanClean.trim() ? ` (${catatanClean.trim()})` : ''}`;
      if (applicantInfo.noWa) {
        const isApproved = body.decision === 'DISETUJUI';
        const permitShareToken = isApproved
          ? await createPermitShareToken(db, 'izin', id, vaultSecret)
          : '';
        const originUrl =
          url.origin && !url.hostname.includes('localhost') && !url.hostname.startsWith('127.')
            ? url.origin
            : `https://${APP_PUBLIC_URL}`;
        const publicDocLink = permitShareToken
          ? `${originUrl}/?berkas=${encodeURIComponent(permitShareToken)}`
          : APP_PUBLIC_URL;
        const lines = [
          `${isApproved ? '✅' : '❌'} PENGAJUAN PERIZINAN Tidak Masuk`,
          `Atas Nama : ${existing.nama}`,
          `Jabatan : ${applicantInfo.jabatan}`,
          `Tgl pengajuan : ${tglPengajuan}`,
          `Tanggal izin : ${formatTanggalID(String(existing.tanggal || ''))}`,
          `Jenis izin : ${existing.jenisIzin || '-'}`,
          '',
          `${isApproved ? 'DITERIMA' : 'DITOLAK'} tgl ${now.formattedDate} ${now.hhmm}`,
          `Acc admin : ${adminActorLabel}`,
          '',
          ...(isApproved
            ? [
                "Silahkan kirim pesan & link berkas berikut ke grup WhatsApp Ma'had An-Nama':",
                '',
                `Bismillah, afwan saya hari ini (${formatTanggalID(String(existing.tanggal || ''))}) izin ${String(existing.jenisIzin || '')}, alasan ${String(existing.alasan || '')}`,
                `link : ${publicDocLink}`,
              ]
            : ['Silahkan cek status dan catatan penolakan di aplikasi.', APP_PUBLIC_URL]),
        ];
        await sendFonnteWhatsApp(env, db, applicantInfo.noWa, lines.join('\n'));
      }

      if (body.decision === 'DISETUJUI' && existing.penggantiId) {
        const penggantiInfo = await resolveStaffInfo(db, String(existing.penggantiId));
        if (penggantiInfo.noWa) {
          const taskMsg = [
            '📌 INFORMASI TUGAS 📌',
            '',
            `Tugas dari Pegawai : ${existing.nama}`,
            `Jenis Perizinan : Izin - ${existing.jenisIzin || '-'}`,
            `Catatan : ${existing.alasan || '-'}`,
            `Tanggal : ${formatTanggalID(String(existing.tanggal || ''))}`,
            'Lama izin : 1 hari',
            `Penerima Pelimpahan : ${existing.penggantiNama || penggantiInfo.namaLengkap || '-'}`,
            `Tugas Pelimpahan : ${existing.tugasDilimpahkan || '-'}`,
            '',
            'Mohon menindaklanjuti tugas yang dilimpahkan sesuai keterangan di atas - Pesan dari Kepegawaian',
          ].join('\n');
          await sendFonnteWhatsApp(env, db, penggantiInfo.noWa, taskMsg);
        }
      }
    }
    await dispatchNotificationEvent(db, env, {
      category: 'izin_cuti',
      staffIds: [String(existing.staffId)],
      title: 'Hasil Pengajuan Izin',
      message: `Pengajuan izin Anda (${String(existing.jenisIzin || '-')}, ${formatTanggalID(String(existing.tanggal || ''))}) telah ${body.decision}.`,
      type: body.decision === 'DISETUJUI' ? 'APPROVED' : 'REJECTED',
      targetMenu: 'riwayat',
      tag: `izin-review-${id}`,
    }).catch(() => {});
    if (body.decision === 'DISETUJUI' && existing.penggantiId) {
      await dispatchNotificationEvent(db, env, {
        category: 'izin_cuti',
        staffIds: [String(existing.penggantiId)],
        title: 'Pelimpahan Tugas Baru',
        message: `Anda ditunjuk menggantikan ${String(existing.nama)} pada ${formatTanggalID(String(existing.tanggal || ''))}: ${String(existing.tugasDilimpahkan || '-')}.`,
        type: 'INFO',
        targetMenu: 'riwayat',
        tag: `izin-task-${id}`,
      }).catch(() => {});
    }
    if (body.decision === 'DISETUJUI') {
      const broadcastIds = await resolveNonFreelanceStaffIds(db, [
        String(existing.staffId),
        String(existing.penggantiId || ''),
      ]);
      if (broadcastIds.length > 0) {
        const penggantiSuffix = existing.penggantiNama ? ` Pengganti: ${String(existing.penggantiNama)}.` : '';
        await dispatchNotificationEvent(db, env, {
          category: 'izin_cuti',
          staffIds: broadcastIds,
          title: 'Informasi Izin Pegawai',
          message: `${String(existing.nama)} telah disetujui izin (${String(existing.jenisIzin || '-')}) pada ${formatTanggalID(String(existing.tanggal || ''))}.${penggantiSuffix}`,
          type: 'INFO',
          targetMenu: 'awal',
          tag: `izin-broadcast-${id}`,
          createdBy: currentStaff.id,
        }).catch(() => {});
      }
    }

    await writeAudit(db, currentStaff, `REVIEW_IZIN_${body.decision}`, 'izinRequests', id, `Izin ${existing.nama}: ${body.decision}`);
    return jsonResponse({ ok: true });
  }

  if (method === 'PUT' && path.startsWith('/api/izin/')) {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/izin/'.length));
    const existing = await db.prepare('SELECT * FROM izinRequests WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();
    if (!existing) return errorResponse('Pengajuan izin tidak ditemukan.', 404);
    const body = await readJson<Partial<IzinRequest>>(request);
    const tanggal = String(body.tanggal || existing.tanggal).trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
      return errorResponse('Format tanggal izin tidak valid (gunakan YYYY-MM-DD).');
    }
    const jenisIzin = String(body.jenisIzin ?? existing.jenisIzin).trim().slice(0, 80);
    const alasan = String(body.alasan ?? existing.alasan).trim().slice(0, 500);
    const tugasDilimpahkan = String(body.tugasDilimpahkan ?? existing.tugasDilimpahkan).trim().slice(0, 500);
    const statusRaw = String(body.status ?? existing.status).trim();
    const status = (['MENUNGGU', 'DISETUJUI', 'DITOLAK'].includes(statusRaw) ? statusRaw : String(existing.status)) as IzinRequest['status'];
    const catatanAdmin = String(body.catatanAdmin ?? existing.catatanAdmin ?? '').trim().slice(0, 300);
    const lampiranUrl =
      body.lampiranUrl !== undefined
        ? normalizeSafeDocUrl(body.lampiranUrl)
        : normalizeSafeDocUrl(String(existing.lampiranUrl || ''));
    const nowIso = new Date().toISOString();

    await db
      .prepare(
        `UPDATE izinRequests SET
          tanggal = ?, jenisIzin = ?, alasan = ?, tugasDilimpahkan = ?, lampiranUrl = ?, status = ?, catatanAdmin = ?, updatedAt = ?
         WHERE id = ?`
      )
      .bind(tanggal, jenisIzin, alasan, tugasDilimpahkan, lampiranUrl, status, catatanAdmin, nowIso, id)
      .run();

    await writeAudit(db, currentStaff, 'UPDATE_IZIN', 'izinRequests', id, `Ubah izin ${existing.nama} (${tanggal})`);

    await dispatchNotificationEvent(db, env, {
      category: 'izin_cuti',
      staffIds: [String(existing.staffId)],
      title: 'Pembaruan Data Izin',
      message: `Data izin Anda (${jenisIzin}, ${formatTanggalID(tanggal)}) diperbarui oleh Admin · Status: ${status}${catatanAdmin ? ` (${catatanAdmin})` : ''}.`,
      type: status === 'DISETUJUI' ? 'APPROVED' : status === 'DITOLAK' ? 'REJECTED' : 'INFO',
      targetMenu: 'riwayat',
      tag: `izin-update-${id}`,
      createdBy: currentStaff.id,
    }).catch(() => {});

    return jsonResponse({ ok: true });
  }

  if (method === 'DELETE' && path.startsWith('/api/izin/')) {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/izin/'.length));
    const existing = await db
      .prepare('SELECT id, nama, tanggal FROM izinRequests WHERE id = ? LIMIT 1')
      .bind(id)
      .first<{ id: string; nama: string; tanggal: string }>();
    if (!existing) return errorResponse('Pengajuan izin tidak ditemukan.', 404);

    await db.prepare('DELETE FROM izinRequests WHERE id = ?').bind(id).run();
    await writeAudit(db, currentStaff, 'DELETE_IZIN', 'izinRequests', id, `Hapus izin ${existing.nama} (${existing.tanggal})`);
    return jsonResponse({ ok: true });
  }

  // --- Cuti Requests (2-stage approval) ---
  if (method === 'GET' && path === '/api/cuti') {
    const scope = url.searchParams.get('scope');
    let res;
    if (isAdmin && scope === 'all') {
      res = await db.prepare('SELECT * FROM cutiRequests ORDER BY tanggalMulai DESC').all<Record<string, unknown>>();
    } else if (scope === 'kepala_unit') {
      res = await db
        .prepare('SELECT * FROM cutiRequests WHERE kepalaUnitId = ? ORDER BY tanggalMulai DESC')
        .bind(currentStaff.id)
        .all<Record<string, unknown>>();
    } else {
      res = await db
        .prepare('SELECT * FROM cutiRequests WHERE staffId = ? ORDER BY tanggalMulai DESC')
        .bind(currentStaff.id)
        .all<Record<string, unknown>>();
    }
    const list: CutiRequest[] = await Promise.all(
      res.results.map(async (r) => {
        const fullyApproved =
          String(r.statusAkhir) === 'DISETUJUI' &&
          String(r.statusAdmin) === 'DISETUJUI' &&
          String(r.statusKepalaUnit) === 'DISETUJUI';
        const shareToken = fullyApproved
          ? await createPermitShareToken(db, 'cuti', String(r.id), vaultSecret)
          : undefined;
        return {
          ...(r as unknown as CutiRequest),
          lampiranUrl: normalizeSafeDocUrl(String(r.lampiranUrl || '')),
          jumlahHari: Number(r.jumlahHari),
          pernyataanDisetujui: Boolean(r.pernyataanDisetujui),
          ...(shareToken ? { shareToken } : {}),
        };
      })
    );
    return jsonResponse(list);
  }

  if (method === 'POST' && path === '/api/cuti') {
    const body = await readJson<Partial<CutiRequest>>(request);
    if (
      !body.tanggalMulai ||
      !body.tanggalBerakhir ||
      !body.jumlahHari ||
      !body.jenisCuti ||
      !body.alasan ||
      !body.kepalaUnitId ||
      !body.penggantiId ||
      !body.tugasDilimpahkan ||
      !body.pernyataanDisetujui
    ) {
      return errorResponse('Seluruh kolom formulir cuti wajib dilengkapi.');
    }
    const reqDays = Number(body.jumlahHari);
    if (!Number.isFinite(reqDays) || reqDays <= 0) {
      return errorResponse('Jumlah hari cuti tidak valid.');
    }
    if (String(body.jenisCuti).trim() === 'Cuti Tahunan') {
      const cutiYear = String(body.tanggalMulai).slice(0, 4);
      const usedRow = await db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN statusAkhir = 'DISETUJUI' THEN jumlahHari ELSE 0 END), 0) AS approvedTotal,
             COALESCE(SUM(CASE WHEN statusAkhir = 'MENUNGGU' THEN jumlahHari ELSE 0 END), 0) AS pendingTotal
           FROM cutiRequests
           WHERE staffId = ? AND statusAkhir IN ('DISETUJUI', 'MENUNGGU') AND jenisCuti = 'Cuti Tahunan' AND substr(tanggalMulai, 1, 4) = ?`
        )
        .bind(currentStaff.id, cutiYear)
        .first<{ approvedTotal?: number; pendingTotal?: number }>();
      const jatahCuti = Number.isFinite(Number(currentStaff.cutiJatahTahunan))
        ? Math.max(0, Math.floor(Number(currentStaff.cutiJatahTahunan)))
        : 12;
      const terpakai = Number(usedRow?.approvedTotal ?? 0);
      const menunggu = Number(usedRow?.pendingTotal ?? 0);
      const sisaCuti = Math.max(0, jatahCuti - terpakai - menunggu);
      if (reqDays > sisaCuti) {
        return errorResponse(
          menunggu > 0
            ? `Pengajuan ${reqDays} hari melebihi sisa kuota cuti tahunan ${cutiYear} (${sisaCuti} hari tersisa; ${terpakai} disetujui, ${menunggu} masih menunggu dari jatah ${jatahCuti} hari).`
            : `Pengajuan ${reqDays} hari melebihi sisa jatah cuti tahunan ${cutiYear} Anda (${sisaCuti} hari dari jatah ${jatahCuti} hari).`,
          400
        );
      }
    }
    const id = generateId('cti');
    const nowIso = new Date().toISOString();
    const lampiranUrl = normalizeSafeDocUrl(body.lampiranUrl);
    await db
      .prepare(
        `INSERT INTO cutiRequests (
          id, staffId, staffUid, nama, tanggalMulai, tanggalBerakhir, jumlahHari, jenisCuti, alasan,
          kepalaUnitId, kepalaUnitUid, kepalaUnitNama, penggantiId, penggantiNama, penggantiNiy, penggantiJabatan,
          tugasDilimpahkan, pernyataanDisetujui, lampiranUrl, statusAdmin, statusKepalaUnit, statusAkhir, createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'MENUNGGU', 'MENUNGGU', 'MENUNGGU', ?, ?)`
      )
      .bind(
        id,
        currentStaff.id,
        currentStaff.uid,
        currentStaff.namaLengkap,
        String(body.tanggalMulai).slice(0, 10),
        String(body.tanggalBerakhir).slice(0, 10),
        Number(body.jumlahHari),
        String(body.jenisCuti).slice(0, 80),
        String(body.alasan).slice(0, 500),
        String(body.kepalaUnitId),
        String(body.kepalaUnitUid || body.kepalaUnitId),
        String(body.kepalaUnitNama || '').slice(0, 120),
        String(body.penggantiId),
        String(body.penggantiNama || '').slice(0, 120),
        String(body.penggantiNiy || '-').slice(0, 50),
        String(body.penggantiJabatan || '').slice(0, 80),
        String(body.tugasDilimpahkan).slice(0, 500),
        lampiranUrl,
        nowIso,
        nowIso
      )
      .run();

    const wa = await getSettingDoc<WhatsAppSettings>(db, 'whatsapp', DEFAULT_WA);
    if (wa.waEnabled && wa.waNotifyCuti) {
      const nowSubmit = getJakartaNow();
      const recipients = new Set<string>(await resolveAdminPhones(db, wa));
      const kuInfo = await resolveStaffInfo(db, String(body.kepalaUnitId));
      if (kuInfo.noWa) recipients.add(kuInfo.noWa);

      const cutiMsg = [
        '📥 PENGAJUAN PERIZINAN CUTI',
        '',
        `Nama : ${currentStaff.namaLengkap}`,
        `Jabatan : ${currentStaff.jabatan || '-'}`,
        `Tgl pengajuan : ${nowSubmit.formattedDate} ${nowSubmit.hhmm}`,
        `Jenis cuti : ${body.jenisCuti}`,
        `Tanggal : ${formatCutiTanggalLabel(String(body.tanggalMulai), String(body.tanggalBerakhir))} (${body.jumlahHari} hari)`,
        `Alasan : ${body.alasan}`,
        '',
        `Mohon untuk segera konfirmasi di ${APP_PUBLIC_URL}`,
      ].join('\n');

      for (const phone of recipients) {
        await sendFonnteWhatsApp(env, db, phone, cutiMsg);
      }
    }

    const adminIds = await resolveAdminStaffIds(db);
    const pushTargets = Array.from(new Set([...adminIds, String(body.kepalaUnitId || '')].filter(Boolean)));
    await sendWebPushToStaffIds(db, env, pushTargets, {
      title: 'Pengajuan Cuti Baru',
      body: `${currentStaff.namaLengkap} mengajukan ${String(body.jenisCuti)} (${Number(body.jumlahHari)} hari).`,
      tag: `cuti-${id}`,
      menu: 'perizinan',
    }).catch(() => {});

    return jsonResponse({ ok: true, id }, 201);
  }

  // Stage 2 Cuti Approval: Admin (after Kepala Unit Stage 1 approval)
  if (method === 'POST' && path.startsWith('/api/cuti/') && path.endsWith('/review-admin')) {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/cuti/'.length, -'/review-admin'.length));
    const existing = await db.prepare('SELECT * FROM cutiRequests WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();
    if (!existing) return errorResponse('Pengajuan cuti tidak ditemukan.', 404);
    if (existing.statusKepalaUnit !== 'DISETUJUI') {
      return errorResponse('Pengajuan cuti harus disetujui Kepala Unit terlebih dahulu (Tahap 1).', 400);
    }

    const body = await readJson<{ decision?: 'DISETUJUI' | 'DITOLAK'; catatanAdmin?: string }>(request);
    if (body.decision !== 'DISETUJUI' && body.decision !== 'DITOLAK') {
      return errorResponse('Keputusan harus DISETUJUI atau DITOLAK.');
    }

    if (body.decision === 'DISETUJUI' && String(existing.jenisCuti || '').trim() === 'Cuti Tahunan') {
      const cutiYear = String(existing.tanggalMulai || '').slice(0, 4);
      const targetStaff = await db
        .prepare('SELECT cutiJatahTahunan FROM staff WHERE id = ? LIMIT 1')
        .bind(String(existing.staffId))
        .first<{ cutiJatahTahunan?: number }>();
      const usedRow = await db
        .prepare(
          `SELECT COALESCE(SUM(jumlahHari), 0) AS total
           FROM cutiRequests
           WHERE staffId = ? AND id != ? AND statusAkhir = 'DISETUJUI' AND jenisCuti = 'Cuti Tahunan' AND substr(tanggalMulai, 1, 4) = ?`
        )
        .bind(String(existing.staffId), id, cutiYear)
        .first<{ total?: number }>();
      const jatahCuti = Number.isFinite(Number(targetStaff?.cutiJatahTahunan))
        ? Math.max(0, Math.floor(Number(targetStaff?.cutiJatahTahunan)))
        : 12;
      const terpakai = Number(usedRow?.total ?? 0);
      const sisaCuti = Math.max(0, jatahCuti - terpakai);
      const reqDays = Number(existing.jumlahHari ?? 0);
      if (reqDays > sisaCuti) {
        return errorResponse(
          `Tidak dapat menyetujui: pengajuan ${reqDays} hari melebihi sisa kuota cuti tahunan ${cutiYear} pegawai (${sisaCuti} hari dari jatah ${jatahCuti} hari).`,
          400
        );
      }
    }

    const now = getJakartaNow();
    const nowIso = new Date().toISOString();
    const catatanClean = String(body.catatanAdmin || '').slice(0, 300);
    await db
      .prepare(
        'UPDATE cutiRequests SET statusAdmin = ?, catatanAdmin = ?, adminReviewedBy = ?, adminReviewedAt = ?, statusAkhir = ?, updatedAt = ? WHERE id = ?'
      )
      .bind(
        body.decision,
        catatanClean,
        currentStaff.username,
        `${now.formattedDate} ${now.hhmm}`,
        body.decision,
        nowIso,
        id
      )
      .run();

    const wa = await getSettingDoc<WhatsAppSettings>(db, 'whatsapp', DEFAULT_WA);
    if (wa.waEnabled && wa.waNotifyApproval) {
      const applicantInfo = await resolveStaffInfo(db, String(existing.staffId));
      const tanggalLabel = formatCutiTanggalLabel(
        String(existing.tanggalMulai || ''),
        String(existing.tanggalBerakhir || '')
      );
      const tglPengajuan = formatJakartaDateTime(existing.createdAt);
      const adminActorLabel = `${currentStaff.namaLengkap || currentStaff.username}${catatanClean.trim() ? ` (${catatanClean.trim()})` : ''}`;
      if (applicantInfo.noWa) {
        const isApproved = body.decision === 'DISETUJUI';
        const permitShareToken = isApproved
          ? await createPermitShareToken(db, 'cuti', id, vaultSecret)
          : '';
        const originUrl =
          url.origin && !url.hostname.includes('localhost') && !url.hostname.startsWith('127.')
            ? url.origin
            : `https://${APP_PUBLIC_URL}`;
        const publicDocLink = permitShareToken
          ? `${originUrl}/?berkas=${encodeURIComponent(permitShareToken)}`
          : APP_PUBLIC_URL;
        const lines = [
          `${isApproved ? '✅' : '❌'} PENGAJUAN PERIZINAN Cuti`,
          `Atas Nama : ${existing.nama}`,
          `Jabatan : ${applicantInfo.jabatan}`,
          `Tgl pengajuan : ${tglPengajuan}`,
          `Jenis Cuti : ${existing.jenisCuti || '-'}`,
          `Tanggal : ${tanggalLabel} (${existing.jumlahHari} hari)`,
          '',
          `${isApproved ? 'DITERIMA' : 'DITOLAK'} tgl ${now.formattedDate} ${now.hhmm}`,
          `Acc admin : ${adminActorLabel}`,
          '',
          ...(isApproved
            ? [
                "Silahkan kirim pesan & link berkas berikut ke grup WhatsApp Ma'had An-Nama':",
                '',
                `Bismillah, afwan saya hari ini (${tanggalLabel}) cuti ${String(existing.jenisCuti || '')}, alasan ${String(existing.alasan || '')}`,
                `link : ${publicDocLink}`,
              ]
            : ['Silahkan cek status dan catatan penolakan di aplikasi.', APP_PUBLIC_URL]),
        ];
        await sendFonnteWhatsApp(env, db, applicantInfo.noWa, lines.join('\n'));
      }

      if (body.decision === 'DISETUJUI' && existing.penggantiId) {
        const penggantiInfo = await resolveStaffInfo(db, String(existing.penggantiId));
        if (penggantiInfo.noWa) {
          const taskMsg = [
            '📌 INFORMASI TUGAS 📌',
            '',
            `Tugas dari Pegawai : ${existing.nama}`,
            `Jenis Perizinan : Cuti - ${existing.jenisCuti || '-'}`,
            `Catatan : ${existing.alasan || '-'}`,
            `Tanggal : ${tanggalLabel}`,
            `Lama izin : ${existing.jumlahHari} hari`,
            `Penerima Pelimpahan : ${existing.penggantiNama || penggantiInfo.namaLengkap || '-'}`,
            `Tugas Pelimpahan : ${existing.tugasDilimpahkan || '-'}`,
            '',
            'Mohon menindaklanjuti tugas yang dilimpahkan sesuai keterangan di atas - Pesan dari Kepegawaian',
          ].join('\n');
          await sendFonnteWhatsApp(env, db, penggantiInfo.noWa, taskMsg);
        }
      }
    }

    const cutiTanggalLabel = formatCutiTanggalLabel(
      String(existing.tanggalMulai || ''),
      String(existing.tanggalBerakhir || '')
    );
    await dispatchNotificationEvent(db, env, {
      category: 'izin_cuti',
      staffIds: [String(existing.staffId)],
      title: 'Hasil Persetujuan Cuti',
      message: `Pengajuan cuti Anda (${cutiTanggalLabel}) telah ${body.decision} oleh Admin.`,
      type: body.decision === 'DISETUJUI' ? 'APPROVED' : 'REJECTED',
      targetMenu: 'riwayat',
      tag: `cuti-admin-${id}`,
    }).catch(() => {});
    if (body.decision === 'DISETUJUI' && existing.penggantiId) {
      await dispatchNotificationEvent(db, env, {
        category: 'izin_cuti',
        staffIds: [String(existing.penggantiId)],
        title: 'Pelimpahan Tugas Cuti',
        message: `Anda ditunjuk menggantikan ${String(existing.nama)} (${cutiTanggalLabel}): ${String(existing.tugasDilimpahkan || '-')}.`,
        type: 'INFO',
        targetMenu: 'riwayat',
        tag: `cuti-task-${id}`,
      }).catch(() => {});
    }
    if (body.decision === 'DISETUJUI') {
      const broadcastIds = await resolveNonFreelanceStaffIds(db, [
        String(existing.staffId),
        String(existing.penggantiId || ''),
      ]);
      if (broadcastIds.length > 0) {
        const penggantiSuffix = existing.penggantiNama ? ` Pengganti: ${String(existing.penggantiNama)}.` : '';
        await dispatchNotificationEvent(db, env, {
          category: 'izin_cuti',
          staffIds: broadcastIds,
          title: 'Informasi Cuti Pegawai',
          message: `${String(existing.nama)} telah disetujui cuti (${String(existing.jenisCuti || '-')}) pada ${cutiTanggalLabel} (${Number(existing.jumlahHari || 0)} hari).${penggantiSuffix}`,
          type: 'INFO',
          targetMenu: 'awal',
          tag: `cuti-broadcast-${id}`,
          createdBy: currentStaff.id,
        }).catch(() => {});
      }
    }

    await writeAudit(db, currentStaff, `CUTI_STAGE2_${body.decision}`, 'cutiRequests', id, `Tahap 2 (Admin) cuti ${existing.nama}: ${body.decision}`);
    return jsonResponse({ ok: true });
  }

  // Stage 1 Cuti Approval: Kepala Unit (first step)
  if (method === 'POST' && path.startsWith('/api/cuti/') && path.endsWith('/review-kepala-unit')) {
    const id = sanitizeId(path.slice('/api/cuti/'.length, -'/review-kepala-unit'.length));
    const existing = await db.prepare('SELECT * FROM cutiRequests WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();
    if (!existing) return errorResponse('Pengajuan cuti tidak ditemukan.', 404);
    if (String(existing.kepalaUnitId) !== currentStaff.id && !isAdmin) {
      return errorResponse('Hanya Kepala Unit yang ditunjuk yang dapat memproses Tahap 1.', 403);
    }
    if (existing.statusKepalaUnit !== 'MENUNGGU') {
      return errorResponse('Pengajuan cuti Tahap 1 (Kepala Unit) sudah diproses sebelumnya.', 400);
    }

    const body = await readJson<{ decision?: 'DISETUJUI' | 'DITOLAK'; catatanKepalaUnit?: string }>(request);
    if (body.decision !== 'DISETUJUI' && body.decision !== 'DITOLAK') {
      return errorResponse('Keputusan harus DISETUJUI atau DITOLAK.');
    }

    const now = getJakartaNow();
    const nowIso = new Date().toISOString();
    const catatanClean = String(body.catatanKepalaUnit || '').slice(0, 300);
    const nextStatusAkhir = body.decision === 'DITOLAK' ? 'DITOLAK' : 'MENUNGGU';
    await db
      .prepare(
        'UPDATE cutiRequests SET statusKepalaUnit = ?, catatanKepalaUnit = ?, kepalaUnitReviewedBy = ?, kepalaUnitReviewedAt = ?, statusAkhir = ?, updatedAt = ? WHERE id = ?'
      )
      .bind(
        body.decision,
        catatanClean,
        currentStaff.username,
        `${now.formattedDate} ${now.hhmm}`,
        nextStatusAkhir,
        nowIso,
        id
      )
      .run();

    const wa = await getSettingDoc<WhatsAppSettings>(db, 'whatsapp', DEFAULT_WA);
    if (wa.waEnabled && wa.waNotifyApproval) {
      const applicantInfo = await resolveStaffInfo(db, String(existing.staffId));
      const tanggalLabel = formatCutiTanggalLabel(
        String(existing.tanggalMulai || ''),
        String(existing.tanggalBerakhir || '')
      );
      const tglPengajuan = formatJakartaDateTime(existing.createdAt);
      if (body.decision === 'DISETUJUI') {
        const adminPhones = await resolveAdminPhones(db, wa);
        const msgAdmin = [
          '🔔 HASIL PERSETUJUAN CUTI KEPALA UNIT',
          '',
          'Kepala Unit telah MENYETUJUI pengajuan cuti berikut.',
          '',
          `Nama : ${existing.nama}`,
          `Jabatan : ${applicantInfo.jabatan}`,
          `Tgl pengajuan : ${tglPengajuan}`,
          `Jenis Cuti : ${existing.jenisCuti || '-'}`,
          `Tanggal : ${tanggalLabel} (${existing.jumlahHari} hari)`,
          `Alasan : ${existing.alasan || '-'}`,
          `Kepala Unit : ${currentStaff.namaLengkap}`,
          '',
          `Mohon untuk segera konfirmasi di ${APP_PUBLIC_URL}`,
        ].join('\n');
        for (const phone of adminPhones) {
          await sendFonnteWhatsApp(env, db, phone, msgAdmin);
        }
      } else if (applicantInfo.noWa) {
        // Ditolak Kepala Unit: infokan hanya ke pegawai yang mengajukan, tanpa ke admin
        const msgEmp = [
          '❌ PENGAJUAN cuti DITOLAK',
          '',
          `Atas Nama : ${existing.nama}`,
          `Jabatan : ${applicantInfo.jabatan}`,
          `Tgl pengajuan : ${tglPengajuan}`,
          `Jenis Cuti : ${existing.jenisCuti || '-'}`,
          `Tanggal : ${tanggalLabel} (${existing.jumlahHari} hari)`,
          '',
          `DITOLAK tgl ${now.formattedDate} ${now.hhmm}`,
          `Kepala Unit : ${currentStaff.namaLengkap}${catatanClean.trim() ? ` (${catatanClean.trim()})` : ''}`,
          '',
          'Silahkan cek status dan catatan penolakan di aplikasi.',
          APP_PUBLIC_URL,
        ].join('\n');
        await sendFonnteWhatsApp(env, db, applicantInfo.noWa, msgEmp);
      }
    }

    const kuTanggalLabel = formatCutiTanggalLabel(
      String(existing.tanggalMulai || ''),
      String(existing.tanggalBerakhir || '')
    );
    if (body.decision === 'DISETUJUI') {
      const adminIds = await resolveAdminStaffIds(db);
      await sendWebPushToStaffIds(db, env, adminIds, {
        title: 'Cuti Disetujui Kepala Unit',
        body: `Pengajuan cuti ${String(existing.nama)} telah disetujui Kepala Unit, menunggu konfirmasi Admin.`,
        tag: `cuti-ku-${id}`,
        menu: 'perizinan',
      }).catch(() => {});
      await dispatchNotificationEvent(db, env, {
        category: 'izin_cuti',
        staffIds: [String(existing.staffId)],
        title: 'Cuti Disetujui Tahap 1',
        message: `Kepala Unit (${currentStaff.namaLengkap}) menyetujui pengajuan cuti Anda (${kuTanggalLabel}), menunggu konfirmasi Admin.`,
        type: 'INFO',
        targetMenu: 'riwayat',
        tag: `cuti-ku-approved-${id}`,
        createdBy: currentStaff.id,
      }).catch(() => {});
    } else {
      await dispatchNotificationEvent(db, env, {
        category: 'izin_cuti',
        staffIds: [String(existing.staffId)],
        title: 'Pengajuan Cuti Ditolak',
        message: `Kepala Unit menolak pengajuan cuti Anda (${kuTanggalLabel}).${catatanClean.trim() ? ` Catatan: ${catatanClean.trim()}` : ''}`,
        type: 'REJECTED',
        targetMenu: 'riwayat',
        tag: `cuti-ku-${id}`,
      }).catch(() => {});
    }

    await writeAudit(db, currentStaff, `CUTI_STAGE1_${body.decision}`, 'cutiRequests', id, `Tahap 1 (Kepala Unit) cuti ${existing.nama}: ${body.decision}`);
    return jsonResponse({ ok: true });
  }

  if (method === 'PUT' && path.startsWith('/api/cuti/')) {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/cuti/'.length));
    const existing = await db.prepare('SELECT * FROM cutiRequests WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();
    if (!existing) return errorResponse('Pengajuan cuti tidak ditemukan.', 404);
    const body = await readJson<Partial<CutiRequest>>(request);
    const tanggalMulai = String(body.tanggalMulai || existing.tanggalMulai).trim().slice(0, 10);
    const tanggalBerakhir = String(body.tanggalBerakhir || existing.tanggalBerakhir).trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggalMulai) || !/^\d{4}-\d{2}-\d{2}$/.test(tanggalBerakhir)) {
      return errorResponse('Format tanggal cuti tidak valid (gunakan YYYY-MM-DD).');
    }
    const jumlahHari = Math.max(1, Number(body.jumlahHari ?? existing.jumlahHari ?? 1));
    const jenisCuti = String(body.jenisCuti ?? existing.jenisCuti).trim().slice(0, 80);
    const alasan = String(body.alasan ?? existing.alasan).trim().slice(0, 500);
    const tugasDilimpahkan = String(body.tugasDilimpahkan ?? existing.tugasDilimpahkan).trim().slice(0, 500);
    const validStatuses = ['MENUNGGU', 'DISETUJUI', 'DITOLAK'];
    const statusKepalaUnit = validStatuses.includes(String(body.statusKepalaUnit))
      ? String(body.statusKepalaUnit)
      : String(existing.statusKepalaUnit);
    const statusAdmin = validStatuses.includes(String(body.statusAdmin))
      ? String(body.statusAdmin)
      : String(existing.statusAdmin);
    const statusAkhir =
      statusKepalaUnit === 'DITOLAK' || statusAdmin === 'DITOLAK'
        ? 'DITOLAK'
        : statusKepalaUnit === 'DISETUJUI' && statusAdmin === 'DISETUJUI'
          ? 'DISETUJUI'
          : 'MENUNGGU';
    if (statusAkhir === 'DISETUJUI' && jenisCuti === 'Cuti Tahunan') {
      const cutiYear = tanggalMulai.slice(0, 4);
      const targetStaff = await db
        .prepare('SELECT cutiJatahTahunan FROM staff WHERE id = ? LIMIT 1')
        .bind(String(existing.staffId))
        .first<{ cutiJatahTahunan?: number }>();
      const usedRow = await db
        .prepare(
          `SELECT COALESCE(SUM(jumlahHari), 0) AS total
           FROM cutiRequests
           WHERE staffId = ? AND id != ? AND statusAkhir = 'DISETUJUI' AND jenisCuti = 'Cuti Tahunan' AND substr(tanggalMulai, 1, 4) = ?`
        )
        .bind(String(existing.staffId), id, cutiYear)
        .first<{ total?: number }>();
      const jatahCuti = Number.isFinite(Number(targetStaff?.cutiJatahTahunan))
        ? Math.max(0, Math.floor(Number(targetStaff?.cutiJatahTahunan)))
        : 12;
      const terpakai = Number(usedRow?.total ?? 0);
      const sisaCuti = Math.max(0, jatahCuti - terpakai);
      if (jumlahHari > sisaCuti) {
        return errorResponse(
          `Tidak dapat menyimpan: ${jumlahHari} hari melebihi sisa kuota cuti tahunan ${cutiYear} pegawai (${sisaCuti} hari dari jatah ${jatahCuti} hari).`,
          400
        );
      }
    }

    const catatanAdmin = String(body.catatanAdmin ?? existing.catatanAdmin ?? '').trim().slice(0, 300);
    const nowIso = new Date().toISOString();

    await db
      .prepare(
        `UPDATE cutiRequests SET
          tanggalMulai = ?, tanggalBerakhir = ?, jumlahHari = ?, jenisCuti = ?, alasan = ?, tugasDilimpahkan = ?,
          statusKepalaUnit = ?, statusAdmin = ?, statusAkhir = ?, catatanAdmin = ?, updatedAt = ?
         WHERE id = ?`
      )
      .bind(
        tanggalMulai,
        tanggalBerakhir,
        jumlahHari,
        jenisCuti,
        alasan,
        tugasDilimpahkan,
        statusKepalaUnit,
        statusAdmin,
        statusAkhir,
        catatanAdmin,
        nowIso,
        id
      )
      .run();

    await writeAudit(db, currentStaff, 'UPDATE_CUTI', 'cutiRequests', id, `Ubah cuti ${existing.nama} (${tanggalMulai} s/d ${tanggalBerakhir})`);

    await dispatchNotificationEvent(db, env, {
      category: 'izin_cuti',
      staffIds: [String(existing.staffId)],
      title: 'Pembaruan Data Cuti',
      message: `Data cuti Anda (${jenisCuti}, ${formatCutiTanggalLabel(tanggalMulai, tanggalBerakhir)}) diperbarui oleh Admin · Status: ${statusAkhir}${catatanAdmin ? ` (${catatanAdmin})` : ''}.`,
      type: statusAkhir === 'DISETUJUI' ? 'APPROVED' : statusAkhir === 'DITOLAK' ? 'REJECTED' : 'INFO',
      targetMenu: 'riwayat',
      tag: `cuti-update-${id}`,
      createdBy: currentStaff.id,
    }).catch(() => {});

    return jsonResponse({ ok: true });
  }

  if (method === 'DELETE' && path.startsWith('/api/cuti/')) {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/cuti/'.length));
    const existing = await db
      .prepare('SELECT id, nama, tanggalMulai FROM cutiRequests WHERE id = ? LIMIT 1')
      .bind(id)
      .first<{ id: string; nama: string; tanggalMulai: string }>();
    if (!existing) return errorResponse('Pengajuan cuti tidak ditemukan.', 404);

    await db.prepare('DELETE FROM cutiRequests WHERE id = ?').bind(id).run();
    await writeAudit(db, currentStaff, 'DELETE_CUTI', 'cutiRequests', id, `Hapus cuti ${existing.nama} (${existing.tanggalMulai})`);
    return jsonResponse({ ok: true });
  }

  // --- Payroll & Digital Signatures ---
  if (method === 'GET' && path === '/api/payroll') {
    const scope = url.searchParams.get('scope');
    if (isAdmin && scope === 'all') {
      const res = await db.prepare('SELECT * FROM payroll ORDER BY tahun DESC, bulan DESC, nama ASC').all<Record<string, unknown>>();
      return jsonResponse(res.results.map(mapPayrollRow));
    }
    const res = await db
      .prepare("SELECT * FROM payroll WHERE staffId = ? AND statusPayroll = 'DIPUBLIKASIKAN' ORDER BY tahun DESC, bulan DESC")
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonResponse(res.results.map(mapPayrollRow));
  }

  if (method === 'GET' && path === '/api/payroll/locks') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const lockDoc = await getSettingDoc<{ lockedKeys?: string[] }>(db, 'payroll_locks', { lockedKeys: [] });
    return jsonResponse({ lockedKeys: Array.isArray(lockDoc.lockedKeys) ? lockDoc.lockedKeys : [] });
  }

  if (method === 'POST' && path === '/api/payroll/locks') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<{ bulan?: number; tahun?: number; locked?: boolean }>(request);
    const bulan = Number(body.bulan);
    const tahun = Number(body.tahun);
    if (!Number.isFinite(bulan) || bulan < 1 || bulan > 12 || !Number.isFinite(tahun) || tahun < 2020) {
      return errorResponse('Periode payroll tidak valid.');
    }
    const key = `${tahun}-${bulan}`;
    const lockDoc = await getSettingDoc<{ lockedKeys?: string[] }>(db, 'payroll_locks', { lockedKeys: [] });
    const nextSet = new Set<string>(Array.isArray(lockDoc.lockedKeys) ? lockDoc.lockedKeys : []);
    if (body.locked) nextSet.add(key);
    else nextSet.delete(key);
    const lockedKeys = Array.from(nextSet).sort();
    await db
      .prepare('INSERT OR REPLACE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)')
      .bind('payroll_locks', JSON.stringify({ lockedKeys }), new Date().toISOString(), currentStaff.id)
      .run();
    await writeAudit(
      db,
      currentStaff,
      body.locked ? 'LOCK_PAYROLL_PERIOD' : 'UNLOCK_PAYROLL_PERIOD',
      'payroll',
      key,
      `${body.locked ? 'Mengunci' : 'Membuka kunci'} periode payroll ${NAMA_BULAN[bulan - 1] || bulan} ${tahun}.`
    );
    return jsonResponse({ ok: true, lockedKeys });
  }

  if (method === 'POST' && path === '/api/payroll/batch') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<{ records?: PayrollRecord[]; publish?: boolean }>(request);
    const records = Array.isArray(body.records) ? body.records : [];
    const publish = Boolean(body.publish);
    if (records.length === 0) return jsonResponse({ ok: true, count: 0 });

    const lockDoc = await getSettingDoc<{ lockedKeys?: string[] }>(db, 'payroll_locks', { lockedKeys: [] });
    const lockedKeys = new Set<string>(Array.isArray(lockDoc.lockedKeys) ? lockDoc.lockedKeys : []);
    const blockedPeriod = records.find((r) => lockedKeys.has(`${Number(r.tahun)}-${Number(r.bulan)}`));
    if (blockedPeriod) {
      return errorResponse(
        `Periode payroll ${NAMA_BULAN[Number(blockedPeriod.bulan) - 1] || blockedPeriod.bulan} ${blockedPeriod.tahun} sedang dikunci. Buka kunci terlebih dahulu sebelum mengubah data.`,
        400
      );
    }

    const now = getJakartaNow();
    const nowIso = new Date().toISOString();

    for (const r of records) {
      const id = sanitizeId(`${r.staffId}_${r.tahun}_${r.bulan}`);
      const existing = await db.prepare('SELECT * FROM payroll WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();

      const calc = computePayrollTotal({
        gajiPokok: Number(r.gajiPokok) || 0,
        tarifKehadiran: Number(r.tarifKehadiran) || 0,
        jumlahTepatWaktu: Number(r.jumlahTepatWaktu) || 0,
        tunjanganPendidikan: Number(r.tunjanganPendidikan) || 0,
        tunjanganJabatan: Number(r.tunjanganJabatan) || 0,
        tarifFreelance: Number(r.tarifFreelance) || 0,
        jumlahFreelance: Number(r.jumlahFreelance) || 0,
        kasbon: Number(r.kasbon) || 0,
        tarifLembur: Number(r.tarifLembur) || 0,
        jumlahLembur: Number(r.jumlahLembur) || 0,
      });

      const nextStatus = publish ? 'DIPUBLIKASIKAN' : String(existing?.statusPayroll || r.statusPayroll || 'DRAFT');
      const publishedAt = publish ? `${now.formattedDate} ${now.hhmm}` : String(existing?.publishedAt || '');
      const periodeLabel = `${NAMA_BULAN[Number(r.bulan) - 1] || ''} ${r.tahun}`.trim();
      const isSigned = existing ? (existing.isSigned ? 1 : 0) : r.isSigned ? 1 : 0;
      const signedAt = String(existing?.signedAt || r.signedAt || '');
      const signatureId = String(existing?.signatureId || r.signatureId || '');

      if (!existing) {
        await db
          .prepare(
            `INSERT INTO payroll (
              id, staffId, staffUid, nama, email, pendidikan, jabatan, bulan, tahun, tahunAjaran, periodeLabel,
              waktuKerja, jumlahHadir, jumlahTepatWaktu, gajiPokok, tarifKehadiran, tunjanganKehadiran,
              tunjanganPendidikan, tunjanganJabatan, tarifFreelance, jumlahFreelance, pengajarFreelance,
              kasbon, fasilitasNonTunai, tarifLembur, jumlahLembur, lembur, totalMukafaah,
              noRekening, namaBank, statusPayroll, publishedAt, isSigned, signedAt, signatureId,
              createdAt, updatedAt, createdBy, updatedBy
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            id,
            sanitizeId(r.staffId),
            sanitizeId(r.staffUid || r.staffId),
            String(r.nama || 'Pegawai').slice(0, 120),
            String(r.email || '').slice(0, 150),
            String(r.pendidikan || '').slice(0, 80),
            String(r.jabatan || '').slice(0, 80),
            Number(r.bulan),
            Number(r.tahun),
            String(r.tahunAjaran || ''),
            periodeLabel,
            String(r.waktuKerja || ''),
            Number(r.jumlahHadir) || 0,
            Number(r.jumlahTepatWaktu) || 0,
            Number(r.gajiPokok) || 0,
            Number(r.tarifKehadiran) || 0,
            calc.tunjanganKehadiran,
            Number(r.tunjanganPendidikan) || 0,
            Number(r.tunjanganJabatan) || 0,
            Number(r.tarifFreelance) || 0,
            Number(r.jumlahFreelance) || 0,
            calc.pengajarFreelance,
            Number(r.kasbon) || 0,
            Number(r.fasilitasNonTunai) || 0,
            Number(r.tarifLembur) || 0,
            Number(r.jumlahLembur) || 0,
            calc.lembur,
            calc.totalMukafaah,
            String(r.noRekening || '').slice(0, 50),
            String(r.namaBank || '').slice(0, 80),
            nextStatus,
            publishedAt,
            isSigned,
            signedAt,
            signatureId,
            nowIso,
            nowIso,
            currentStaff.id,
            currentStaff.id
          )
          .run();
      } else {
        await db
          .prepare(
            `UPDATE payroll SET
              staffUid = ?, nama = ?, email = ?, pendidikan = ?, jabatan = ?, bulan = ?, tahun = ?, tahunAjaran = ?, periodeLabel = ?,
              waktuKerja = ?, jumlahHadir = ?, jumlahTepatWaktu = ?, gajiPokok = ?, tarifKehadiran = ?, tunjanganKehadiran = ?,
              tunjanganPendidikan = ?, tunjanganJabatan = ?, tarifFreelance = ?, jumlahFreelance = ?, pengajarFreelance = ?,
              kasbon = ?, fasilitasNonTunai = ?, tarifLembur = ?, jumlahLembur = ?, lembur = ?, totalMukafaah = ?,
              noRekening = ?, namaBank = ?, statusPayroll = ?, publishedAt = ?, updatedAt = ?, updatedBy = ?
             WHERE id = ?`
          )
          .bind(
            sanitizeId(r.staffUid || r.staffId),
            String(r.nama || 'Pegawai').slice(0, 120),
            String(r.email || '').slice(0, 150),
            String(r.pendidikan || '').slice(0, 80),
            String(r.jabatan || '').slice(0, 80),
            Number(r.bulan),
            Number(r.tahun),
            String(r.tahunAjaran || ''),
            periodeLabel,
            String(r.waktuKerja || ''),
            Number(r.jumlahHadir) || 0,
            Number(r.jumlahTepatWaktu) || 0,
            Number(r.gajiPokok) || 0,
            Number(r.tarifKehadiran) || 0,
            calc.tunjanganKehadiran,
            Number(r.tunjanganPendidikan) || 0,
            Number(r.tunjanganJabatan) || 0,
            Number(r.tarifFreelance) || 0,
            Number(r.jumlahFreelance) || 0,
            calc.pengajarFreelance,
            Number(r.kasbon) || 0,
            Number(r.fasilitasNonTunai) || 0,
            Number(r.tarifLembur) || 0,
            Number(r.jumlahLembur) || 0,
            calc.lembur,
            calc.totalMukafaah,
            String(r.noRekening || '').slice(0, 50),
            String(r.namaBank || '').slice(0, 80),
            nextStatus,
            publishedAt,
            nowIso,
            currentStaff.id,
            id
          )
          .run();
      }
    }

    if (publish) {
      const publishedStaffIds = records.map((r) => sanitizeId(r.staffId)).filter(Boolean);
      const periodeTxt = `${NAMA_BULAN[Number(records[0]?.bulan || 1) - 1] || ''} ${records[0]?.tahun || ''}`.trim();
      await dispatchNotificationEvent(db, env, {
        category: 'slip_gaji',
        staffIds: publishedStaffIds,
        title: 'Slip Gaji & Mukafaah Terbit',
        message: `Slip gaji periode ${periodeTxt} sudah dipublikasikan. Silakan buka aplikasi untuk melihat & menandatangani.`,
        type: 'INFO',
        targetMenu: 'payroll',
        tag: `payroll-${records[0]?.tahun || ''}-${records[0]?.bulan || ''}`,
        createdBy: currentStaff.id,
      }).catch(() => {});
    }

    await writeAudit(
      db,
      currentStaff,
      publish ? 'PUBLISH_PAYROLL' : 'SAVE_PAYROLL_DRAFT',
      'payroll',
      `${records[0]?.tahun || ''}_${records[0]?.bulan || ''}`,
      `${publish ? 'Memublikasikan' : 'Menyimpan draft'} payroll untuk ${records.length} pegawai.`
    );
    return jsonResponse({ ok: true, count: records.length });
  }

  if (method === 'GET' && path === '/api/payroll-signatures') {
    const scope = url.searchParams.get('scope');
    if (isAdmin && scope === 'all') {
      const res = await db.prepare('SELECT * FROM payrollSignatures ORDER BY createdAt DESC').all<Record<string, unknown>>();
      return jsonResponse(res.results as unknown as PayrollSignature[]);
    }
    const res = await db
      .prepare('SELECT * FROM payrollSignatures WHERE staffId = ? ORDER BY createdAt DESC')
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonResponse(res.results as unknown as PayrollSignature[]);
  }

  if (method === 'POST' && path === '/api/payroll/sign') {
    const body = await readJson<{ payrollId?: string; signatureDataUrl?: string; pernyataan?: string }>(request);
    const payrollId = sanitizeId(String(body.payrollId || ''));
    const signatureDataUrl = String(body.signatureDataUrl || '');
    const pernyataan = String(body.pernyataan || '').slice(0, 400);

    if (!payrollId || !signatureDataUrl.startsWith('data:image/')) {
      return errorResponse('Data tanda tangan tidak valid.');
    }

    const pRow = await db.prepare('SELECT * FROM payroll WHERE id = ? LIMIT 1').bind(payrollId).first<Record<string, unknown>>();
    if (!pRow) return errorResponse('Slip gaji tidak ditemukan.', 404);
    const payroll = mapPayrollRow(pRow);
    if (payroll.staffId !== currentStaff.id) {
      return errorResponse('Anda hanya dapat menandatangani slip gaji milik Anda sendiri.', 403);
    }
    if (payroll.statusPayroll !== 'DIPUBLIKASIKAN') {
      return errorResponse('Slip gaji belum dipublikasikan oleh Administrator.', 400);
    }
    if (payroll.isSigned) {
      return errorResponse('Slip gaji ini sudah ditandatangani.', 400);
    }

    const now = getJakartaNow();
    const signedAt = `${now.formattedDate} ${now.hhmm}`;
    const nowIso = new Date().toISOString();
    const sigId = payroll.id;

    await db.batch([
      db
        .prepare(
          `INSERT INTO payrollSignatures (
            id, payrollId, staffId, staffUid, nama, periodeLabel, tahunAjaran, totalMukafaah,
            signatureDataUrl, signatureStoragePath, pernyataan, signedAt, createdAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`
        )
        .bind(
          sigId,
          payroll.id,
          currentStaff.id,
          currentStaff.uid,
          currentStaff.namaLengkap,
          payroll.periodeLabel,
          payroll.tahunAjaran,
          payroll.totalMukafaah,
          signatureDataUrl.slice(0, 240000),
          pernyataan,
          signedAt,
          nowIso
        ),
      db
        .prepare('UPDATE payroll SET isSigned = 1, signedAt = ?, signatureId = ?, updatedAt = ? WHERE id = ?')
        .bind(signedAt, sigId, nowIso, payroll.id),
    ]);

    return jsonResponse({ ok: true, id: sigId });
  }

  // --- Activities & Actions ---
  if (method === 'GET' && path === '/api/activities') {
    const scope = url.searchParams.get('scope');
    const res = await db.prepare('SELECT * FROM activities ORDER BY tanggal DESC').all<Record<string, unknown>>();
    const all = res.results.map(mapActivityRow);
    if (isAdmin && scope === 'all') {
      return jsonResponse(all);
    }
    return jsonResponse(
      all.filter((a) => a.targetStaffIds.includes(currentStaff.id) || a.targetStaffUids.includes(currentStaff.uid))
    );
  }

  if (method === 'POST' && path === '/api/activities') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<{ activity?: Partial<Activity>; isNew?: boolean }>(request);
    const act = body.activity || {};
    const id = sanitizeId(String(act.id || generateId('act')));
    const nowIso = new Date().toISOString();
    const namaKegiatan = String(act.namaKegiatan || '').trim().slice(0, 150);
    const lokasi = String(act.lokasi || '').trim().slice(0, 500);
    const rawLokasiUrl = String(act.lokasiUrl || '').trim();
    const lokasiUrl = rawLokasiUrl ? normalizeSafeDocUrl(rawLokasiUrl).slice(0, 500) : '';
    if (rawLokasiUrl && !lokasiUrl) {
      return errorResponse('Link lokasi harus berupa URL http/https yang valid.');
    }
    const rawFotoUrl = String(act.fotoUrl || '').trim();
    const fotoUrl = rawFotoUrl ? sanitizeSafeUrl(rawFotoUrl).slice(0, 500) : '';
    if (rawFotoUrl && !fotoUrl) {
      return errorResponse('URL foto kegiatan tidak valid.');
    }
    const tampilDiTanggalPenting = act.tampilDiTanggalPenting ? 1 : 0;
    const tanggal = String(act.tanggal || '').trim();
    const rawTanggalSelesai = String(act.tanggalSelesai || '').trim();
    const tanggalSelesai = rawTanggalSelesai || tanggal;
    if (!tanggal) {
      return errorResponse('Tanggal mulai kegiatan wajib diisi.');
    }
    if (tanggalSelesai < tanggal) {
      return errorResponse('Tanggal selesai kegiatan tidak boleh lebih awal dari tanggal mulai.');
    }
    const jamMulai = String(act.jamMulai || '08:00');
    const jamSelesai = String(act.jamSelesai || '10:00');
    const targetIds = Array.isArray(act.targetStaffIds)
      ? Array.from(new Set(act.targetStaffIds.map((sid) => sanitizeId(String(sid))).filter(Boolean)))
      : [];

    if (body.isNew) {
      await db
        .prepare(
          `INSERT INTO activities (
            id, namaKegiatan, lokasi, lokasiUrl, fotoUrl, tampilDiTanggalPenting,
            tanggal, tanggalSelesai, bulan, tahun, jamMulai, jamSelesai, tahunAjaran,
            targetJenisPegawaiJson, targetStaffIdsJson, targetStaffUidsJson, createdAt, updatedAt, createdBy
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          namaKegiatan,
          lokasi,
          lokasiUrl,
          fotoUrl,
          tampilDiTanggalPenting,
          tanggal,
          tanggalSelesai,
          Number(act.bulan || 1),
          Number(act.tahun || 2026),
          jamMulai,
          jamSelesai,
          String(act.tahunAjaran || ''),
          JSON.stringify(act.targetJenisPegawai || []),
          JSON.stringify(targetIds),
          JSON.stringify(act.targetStaffUids || targetIds),
          nowIso,
          nowIso,
          currentStaff.id
        )
        .run();
    } else {
      await db
        .prepare(
          `UPDATE activities SET
            namaKegiatan = ?, lokasi = ?, lokasiUrl = ?, fotoUrl = ?, tampilDiTanggalPenting = ?,
            tanggal = ?, tanggalSelesai = ?, bulan = ?, tahun = ?, jamMulai = ?, jamSelesai = ?,
            tahunAjaran = ?, targetJenisPegawaiJson = ?, targetStaffIdsJson = ?, targetStaffUidsJson = ?, updatedAt = ?
           WHERE id = ?`
        )
        .bind(
          namaKegiatan,
          lokasi,
          lokasiUrl,
          fotoUrl,
          tampilDiTanggalPenting,
          tanggal,
          tanggalSelesai,
          Number(act.bulan || 1),
          Number(act.tahun || 2026),
          jamMulai,
          jamSelesai,
          String(act.tahunAjaran || ''),
          JSON.stringify(act.targetJenisPegawai || []),
          JSON.stringify(targetIds),
          JSON.stringify(act.targetStaffUids || targetIds),
          nowIso,
          id
        )
        .run();
    }

    // Sync with Tanggal Penting when connected
    if (tampilDiTanggalPenting) {
      const existingLinked = await db
        .prepare('SELECT id FROM tanggalPenting WHERE activityId = ? LIMIT 1')
        .bind(id)
        .first<{ id: string }>();
      const linkedKet = `Waktu: ${jamMulai}–${jamSelesai} WIB`.slice(0, 500);
      if (existingLinked) {
        await db
          .prepare(
            'UPDATE tanggalPenting SET namaKegiatan = ?, tanggalMulai = ?, tanggalSelesai = ?, keterangan = ?, targetStaffIdsJson = ?, statusAktif = ?, updatedAt = ? WHERE id = ?'
          )
          .bind(
            namaKegiatan.slice(0, 160),
            tanggal,
            tanggalSelesai,
            linkedKet,
            JSON.stringify(targetIds),
            'Aktif',
            nowIso,
            existingLinked.id
          )
          .run();
      } else {
        await db
          .prepare(
            'INSERT INTO tanggalPenting (id, namaKegiatan, tanggalMulai, tanggalSelesai, keterangan, targetStaffIdsJson, activityId, statusAktif, createdAt, updatedAt, createdBy) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .bind(
            sanitizeId(`tgp_act_${id}`),
            namaKegiatan.slice(0, 160),
            tanggal,
            tanggalSelesai,
            linkedKet,
            JSON.stringify(targetIds),
            id,
            'Aktif',
            nowIso,
            nowIso,
            currentStaff.id
          )
          .run();
      }
    } else {
      await db.prepare('DELETE FROM tanggalPenting WHERE activityId = ?').bind(id).run();
    }

    if (targetIds.length > 0) {
      const actTitle = `${body.isNew ? 'Kegiatan Baru' : 'Update Kegiatan'}: ${namaKegiatan}`.slice(0, 120);
      const actMsg = `${formatTanggalRentangID(tanggal, tanggalSelesai)} · ${jamMulai}-${jamSelesai} WIB · Lokasi: ${lokasi || '-'}`.slice(0, 400);
      await dispatchNotificationEvent(db, env, {
        category: 'kegiatan',
        staffIds: targetIds,
        title: actTitle,
        message: actMsg,
        type: 'INFO',
        targetMenu: 'kegiatan',
        tag: `kegiatan-${id}`,
        eventDate: tanggal,
        createdBy: currentStaff.id,
      }).catch(() => {});
    }

    return jsonResponse({ ok: true, id });
  }

  if (method === 'DELETE' && path.startsWith('/api/activities/')) {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/activities/'.length));
    await db.batch([
      db.prepare('DELETE FROM activityActions WHERE activityId = ?').bind(id),
      db.prepare('DELETE FROM tanggalPenting WHERE activityId = ?').bind(id),
      db.prepare("DELETE FROM scheduledNotifications WHERE sourceTag LIKE ? AND status = 'PENDING'").bind(`kegiatan-${id}:%`),
      db.prepare('DELETE FROM activities WHERE id = ?').bind(id),
    ]);
    return jsonResponse({ ok: true });
  }

  if (method === 'GET' && path === '/api/activity-actions') {
    const scope = url.searchParams.get('scope');
    const activityIdParam = url.searchParams.get('activityId');
    if (isAdmin && scope === 'all') {
      const res = await db.prepare('SELECT * FROM activityActions').all<Record<string, unknown>>();
      return jsonResponse(res.results as unknown as ActivityAction[]);
    }
    if (activityIdParam) {
      const actId = sanitizeId(activityIdParam);
      const actRow = await db.prepare('SELECT * FROM activities WHERE id = ? LIMIT 1').bind(actId).first<Record<string, unknown>>();
      if (!actRow) return errorResponse('Kegiatan tidak ditemukan.', 404);
      const activity = mapActivityRow(actRow);
      const isParticipant =
        isAdmin ||
        activity.targetStaffIds.includes(currentStaff.id) ||
        activity.targetStaffUids.includes(currentStaff.uid);
      if (!isParticipant) {
        return errorResponse('Anda tidak terdaftar sebagai peserta kegiatan ini.', 403);
      }
      const res = await db
        .prepare('SELECT * FROM activityActions WHERE activityId = ?')
        .bind(actId)
        .all<Record<string, unknown>>();
      return jsonResponse(res.results as unknown as ActivityAction[]);
    }
    const res = await db
      .prepare('SELECT * FROM activityActions WHERE staffId = ?')
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonResponse(res.results as unknown as ActivityAction[]);
  }

  if (method === 'POST' && path === '/api/activity-actions') {
    const body = await readJson<{
      activityId?: string;
      tipeAksi?: 'TTD' | 'IZIN';
      alasanIzin?: string;
      saran?: string;
      signatureDataUrl?: string;
      updateSaranOnly?: boolean;
    }>(request);

    const activityId = sanitizeId(String(body.activityId || ''));
    const actRow = await db.prepare('SELECT * FROM activities WHERE id = ? LIMIT 1').bind(activityId).first<Record<string, unknown>>();
    if (!actRow) return errorResponse('Kegiatan tidak ditemukan.', 404);
    const activity = mapActivityRow(actRow);
    if (!activity.targetStaffIds.includes(currentStaff.id) && !activity.targetStaffUids.includes(currentStaff.uid)) {
      return errorResponse('Anda tidak terdaftar sebagai peserta kegiatan ini.', 403);
    }

    const saran = String(body.saran || '').trim().slice(0, 600);
    const nowIso = new Date().toISOString();
    const actionId = sanitizeId(`${activityId}_${currentStaff.id}`);

    if (body.updateSaranOnly) {
      const existingAction = await db
        .prepare('SELECT id FROM activityActions WHERE id = ? AND staffId = ? LIMIT 1')
        .bind(actionId, currentStaff.id)
        .first<{ id: string }>();
      if (!existingAction) {
        return errorResponse('Silakan lakukan TTD atau Izin kegiatan terlebih dahulu sebelum mengirim saran.', 400);
      }
      await db
        .prepare('UPDATE activityActions SET saran = ?, updatedAt = ? WHERE id = ? AND staffId = ?')
        .bind(saran, nowIso, actionId, currentStaff.id)
        .run();
      return jsonResponse({ ok: true, id: actionId });
    }

    const tipeAksi = body.tipeAksi === 'IZIN' ? 'IZIN' : 'TTD';
    const signatureDataUrl = tipeAksi === 'TTD' ? String(body.signatureDataUrl || '') : '';
    const alasanIzin = tipeAksi === 'IZIN' ? String(body.alasanIzin || '').trim() : '';
    if (tipeAksi === 'TTD' && !signatureDataUrl.startsWith('data:image/')) {
      return errorResponse('Gambar tanda tangan wajib diisi.');
    }
    if (tipeAksi === 'IZIN' && alasanIzin.length < 3) {
      return errorResponse('Alasan izin kegiatan minimal 3 karakter.');
    }

    const now = getJakartaNow();

    if (tipeAksi === 'TTD' && !hasActivityStarted(activity.tanggal, activity.jamMulai, now.isoDate, now.hhmm)) {
      return errorResponse(
        `${formatActivitySignLockedMessage(activity.tanggal, activity.jamMulai)}. Untuk izin, silakan gunakan tombol Izin.`,
        400
      );
    }

    await db
      .prepare(
        `INSERT OR REPLACE INTO activityActions (
          id, activityId, staffId, staffUid, nama, tipeAksi, alasanIzin, saran, signatureDataUrl, signatureStoragePath, actedAt, createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`
      )
      .bind(
        actionId,
        activityId,
        currentStaff.id,
        currentStaff.uid,
        currentStaff.namaLengkap,
        tipeAksi,
        alasanIzin.slice(0, 400),
        saran,
        signatureDataUrl.slice(0, 240000),
        `${now.formattedDate} ${now.hhmm}`,
        nowIso,
        nowIso
      )
      .run();

    return jsonResponse({ ok: true, id: actionId });
  }

  // --- Teaching Journals ---
  if (method === 'GET' && path === '/api/journals') {
    const scope = url.searchParams.get('scope');
    if (isAdmin && scope === 'all') {
      const res = await db.prepare('SELECT * FROM teachingJournals ORDER BY tanggalMengajar DESC').all<Record<string, unknown>>();
      return jsonResponse(res.results as unknown as TeachingJournal[]);
    }
    if (scope === 'pelihat') {
      const acc = await db
        .prepare('SELECT statusAktif, pelihatJurnal, pelihatTargetStaffIdsJson FROM kinerjaAccess WHERE staffId = ? LIMIT 1')
        .bind(currentStaff.id)
        .first<{ statusAktif: number; pelihatJurnal: number; pelihatTargetStaffIdsJson?: string }>();
      if (!isAdmin && !(acc && acc.statusAktif && acc.pelihatJurnal)) {
        return errorResponse('Anda tidak memiliki hak akses Pelihat Jurnal Mengajar.', 403);
      }
      const res = await db.prepare('SELECT * FROM teachingJournals ORDER BY tanggalMengajar DESC').all<Record<string, unknown>>();
      const allJournals = res.results as unknown as TeachingJournal[];
      if (isAdmin) {
        return jsonResponse(allJournals);
      }
      let targetIds: string[] = [];
      try {
        const parsed = JSON.parse(String(acc?.pelihatTargetStaffIdsJson || '[]'));
        if (Array.isArray(parsed)) targetIds = parsed.map((id) => String(id).trim()).filter(Boolean);
      } catch {
        targetIds = [];
      }
      if (targetIds.length === 0) {
        return jsonResponse(allJournals);
      }
      const allowedSet = new Set(targetIds);
      return jsonResponse(allJournals.filter((j) => allowedSet.has(j.staffId)));
    }
    const res = await db
      .prepare('SELECT * FROM teachingJournals WHERE staffId = ? ORDER BY tanggalMengajar DESC')
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonResponse(res.results as unknown as TeachingJournal[]);
  }

  if (method === 'POST' && path === '/api/journals') {
    const body = await readJson<{ journal?: Partial<TeachingJournal>; isNew?: boolean }>(request);
    const j = body.journal || {};
    const id = sanitizeId(String(j.id || generateId('jrn')));
    const nowIso = new Date().toISOString();
    const normalizeJrnTime = (val: unknown, fallback: string) => {
      const s = String(val ?? '').trim();
      const hm = s.match(/^(\d{1,2}):(\d{2})$/);
      if (hm) {
        const h = Math.min(23, Math.max(0, Number(hm[1])));
        const m = Math.min(59, Math.max(0, Number(hm[2])));
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      }
      return s ? s.slice(0, 20) : fallback;
    };
    const santriKelasClean = String(j.santriKelas || '').trim().slice(0, 120);
    const jamMulaiClean = normalizeJrnTime(j.jamMulai, '07:00');
    const jamSelesaiClean = normalizeJrnTime(j.jamSelesai, '08:00');

    if (body.isNew) {
      await db
        .prepare(
          `INSERT INTO teachingJournals (
            id, staffId, staffUid, namaPengajar, tanggalMengajar, mataPelajaran, materiPelajaran, santriKelas, santriAbsen,
            jamMulai, jamSelesai, tahunAjaran, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          currentStaff.id,
          currentStaff.uid,
          currentStaff.namaLengkap,
          String(j.tanggalMengajar || ''),
          String(j.mataPelajaran || '').slice(0, 120),
          String(j.materiPelajaran || '').slice(0, 500),
          santriKelasClean,
          String(j.santriAbsen || '').slice(0, 300),
          jamMulaiClean,
          jamSelesaiClean,
          String(j.tahunAjaran || ''),
          nowIso,
          nowIso
        )
        .run();
    } else {
      const existing = await db.prepare('SELECT staffId FROM teachingJournals WHERE id = ? LIMIT 1').bind(id).first<{ staffId: string }>();
      if (!existing) return errorResponse('Jurnal tidak ditemukan.', 404);
      if (existing.staffId !== currentStaff.id && !isAdmin) {
        return errorResponse('Anda hanya dapat mengubah jurnal milik sendiri.', 403);
      }
      await db
        .prepare(
          `UPDATE teachingJournals SET
            tanggalMengajar = ?, mataPelajaran = ?, materiPelajaran = ?, santriKelas = ?, santriAbsen = ?,
            jamMulai = ?, jamSelesai = ?, tahunAjaran = ?, updatedAt = ?
           WHERE id = ?`
        )
        .bind(
          String(j.tanggalMengajar || ''),
          String(j.mataPelajaran || '').slice(0, 120),
          String(j.materiPelajaran || '').slice(0, 500),
          santriKelasClean,
          String(j.santriAbsen || '').slice(0, 300),
          jamMulaiClean,
          jamSelesaiClean,
          String(j.tahunAjaran || ''),
          nowIso,
          id
        )
        .run();
    }
    return jsonResponse({ ok: true, id });
  }

  if (method === 'DELETE' && path.startsWith('/api/journals/')) {
    const id = sanitizeId(path.slice('/api/journals/'.length));
    const existing = await db.prepare('SELECT staffId FROM teachingJournals WHERE id = ? LIMIT 1').bind(id).first<{ staffId: string }>();
    if (!existing) return errorResponse('Jurnal tidak ditemukan.', 404);
    if (existing.staffId !== currentStaff.id && !isAdmin) {
      return errorResponse('Anda hanya dapat menghapus jurnal milik sendiri.', 403);
    }
    await db.prepare('DELETE FROM teachingJournals WHERE id = ?').bind(id).run();
    return jsonResponse({ ok: true });
  }

  // --- Freelance Teaching Records ---

  if (method === 'GET' && path === '/api/freelance-attendance') {
    const scope = url.searchParams.get('scope');
    if (isAdmin && scope === 'all') {
      const res = await db.prepare('SELECT * FROM freelanceStudentAttendance').all<Record<string, unknown>>();
      return jsonResponse(res.results as unknown as FreelanceStudentAttendance[]);
    }
    const res = await db
      .prepare('SELECT * FROM freelanceStudentAttendance WHERE staffId = ?')
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonResponse(res.results as unknown as FreelanceStudentAttendance[]);
  }

  // --- Resume Corrections ---
  if (method === 'GET' && path === '/api/resume-corrections') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const bulan = Number(url.searchParams.get('bulan') || 0);
    const tahun = Number(url.searchParams.get('tahun') || 0);
    const res = await db
      .prepare('SELECT * FROM resumeCorrections WHERE bulan = ? AND tahun = ?')
      .bind(bulan, tahun)
      .all<Record<string, unknown>>();
    return jsonResponse(res.results as unknown as ResumeCorrection[]);
  }

  if (method === 'POST' && path === '/api/resume-corrections') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<Partial<ResumeCorrection>>(request);
    const id = sanitizeId(String(body.id || `${body.staffId}_${body.tahun}_${body.bulan}`));
    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `INSERT OR REPLACE INTO resumeCorrections (
          id, staffId, bulan, tahun, hadirDelta, hDelta, tDelta, iDelta, cDelta, aDelta, alasan, updatedBy, createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        String(body.staffId || ''),
        Number(body.bulan || 0),
        Number(body.tahun || 0),
        Number(body.hadirDelta || 0),
        Number(body.hDelta || 0),
        Number(body.tDelta || 0),
        Number(body.iDelta || 0),
        Number(body.cDelta || 0),
        Number(body.aDelta || 0),
        String(body.alasan || '').slice(0, 300),
        currentStaff.username,
        nowIso,
        nowIso
      )
      .run();
    await writeAudit(db, currentStaff, 'SAVE_RESUME_CORRECTION', 'resumeCorrections', id, `Koreksi resume ${body.staffId}: ${body.alasan}`);
    return jsonResponse({ ok: true, id });
  }

  if (method === 'DELETE' && path.startsWith('/api/resume-corrections/')) {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/resume-corrections/'.length));
    await db.prepare('DELETE FROM resumeCorrections WHERE id = ?').bind(id).run();
    await writeAudit(db, currentStaff, 'DELETE_RESUME_CORRECTION', 'resumeCorrections', id, `Hapus koreksi resume ${id}`);
    return jsonResponse({ ok: true });
  }

  // --- Settings, WhatsApp, Releases & Audit Logs ---
  if (method === 'GET' && path === '/api/settings/school') {
    const doc = await getSettingDoc<SchoolSettings>(db, 'school', DEFAULT_SCHOOL);
    return jsonResponse({ ...doc, versiAplikasi: getAutoAppVersion() });
  }

  if (method === 'POST' && path === '/api/settings/school') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<Partial<SchoolSettings>>(request);
    const next: SchoolSettings = {
      id: 'school',
      namaSekolah: String(body.namaSekolah || DEFAULT_SCHOOL.namaSekolah).slice(0, 120),
      logoLoginUrl: String(body.logoLoginUrl || '').slice(0, 500),
      logoHeaderUrl: String(body.logoHeaderUrl || '').slice(0, 500),
      versiAplikasi: getAutoAppVersion(),
      runningText: String(body.runningText || '').slice(0, 500),
      visi: String(body.visi || '').slice(0, 2000),
      misi: String(body.misi || '').slice(0, 4000),
    };
    await db
      .prepare('INSERT OR REPLACE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)')
      .bind('school', JSON.stringify(next), new Date().toISOString(), currentStaff.id)
      .run();
    return jsonResponse({ ok: true });
  }

  if (method === 'GET' && path === '/api/settings/whatsapp') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    return jsonResponse(await getSettingDoc<WhatsAppSettings>(db, 'whatsapp', DEFAULT_WA));
  }

  if (method === 'POST' && path === '/api/settings/whatsapp') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<
      Partial<WhatsAppSettings> & { fonnteToken?: string; clearFonnteToken?: boolean }
    >(request);
    const next: WhatsAppSettings = {
      id: 'whatsapp',
      waEnabled: Boolean(body.waEnabled),
      waAdminPhone: String(body.waAdminPhone || '').slice(0, 80),
      waNotifyCuti: body.waNotifyCuti !== false,
      waNotifyIzin: body.waNotifyIzin !== false,
      waNotifyApproval: body.waNotifyApproval !== false,
    };
    const nowIso = new Date().toISOString();
    await db
      .prepare('INSERT OR REPLACE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)')
      .bind('whatsapp', JSON.stringify(next), nowIso, currentStaff.id)
      .run();

    if (body.clearFonnteToken === true) {
      await db.prepare('DELETE FROM settings WHERE id = ?').bind('whatsapp_secret').run();
    } else if (typeof body.fonnteToken === 'string' && body.fonnteToken.trim()) {
      const cleanToken = body.fonnteToken.trim().slice(0, 300);
      await db
        .prepare('INSERT OR REPLACE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)')
        .bind('whatsapp_secret', JSON.stringify({ token: cleanToken }), nowIso, currentStaff.id)
        .run();
    }
    return jsonResponse({ ok: true });
  }

  if (method === 'GET' && path === '/api/whatsapp/status') {
    const { token, source } = await resolveFonnteToken(env, db);
    return jsonResponse({
      configured: Boolean(token),
      source,
      hasDbToken: source === 'db',
      maskedToken: token ? maskSecretToken(token) : '',
      message: token
        ? source === 'db'
          ? 'Token Fonnte tersimpan aman di server dan siap mengirim notifikasi WhatsApp.'
          : 'Server Fonnte siap mengirim notifikasi WhatsApp (dari environment server).'
        : 'Token Fonnte belum diisi. Masukkan token Fonnte di bawah lalu simpan pengaturan.',
    });
  }

  if (method === 'POST' && path === '/api/notifications/whatsapp/send') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<{ target?: string; message?: string }>(request);
    const res = await sendFonnteWhatsApp(env, db, String(body.target || ''), String(body.message || ''));
    return jsonResponse(res);
  }

  if (method === 'GET' && path === '/api/releases') {
    const res = await db.prepare('SELECT * FROM appReleases ORDER BY createdAt DESC LIMIT 30').all<Record<string, unknown>>();
    const list: AppRelease[] = res.results.map((r) => ({
      id: String(r.id),
      versi: String(r.versi),
      tanggal: String(r.tanggal),
      perubahan: safeJsonParse<string[]>(r.perubahanJson, []),
      createdBy: String(r.createdBy),
      createdAt: r.createdAt,
    }));
    return jsonResponse(list);
  }

  if (method === 'POST' && path === '/api/releases') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<{ versi?: string; tanggal?: string; perubahan?: string[] }>(request);
    const id = generateId('rel');
    const versi = String(body.versi || '').slice(0, 20);
    const tanggal = String(body.tanggal || '').slice(0, 20);
    const perubahan = Array.isArray(body.perubahan) ? body.perubahan.slice(0, 30) : [];
    const nowIso = new Date().toISOString();

    await db
      .prepare('INSERT INTO appReleases (id, versi, tanggal, perubahanJson, createdBy, createdAt) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, versi, tanggal, JSON.stringify(perubahan), currentStaff.username, nowIso)
      .run();

    const curSchool = await getSettingDoc<SchoolSettings>(db, 'school', DEFAULT_SCHOOL);
    await db
      .prepare('INSERT OR REPLACE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)')
      .bind('school', JSON.stringify({ ...curSchool, versiAplikasi: getAutoAppVersion() }), nowIso, currentStaff.id)
      .run();

    return jsonResponse({ ok: true, id }, 201);
  }

  if (method === 'GET' && path === '/api/audit-logs') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const res = await db.prepare('SELECT * FROM auditLogs ORDER BY createdAt DESC LIMIT 300').all<Record<string, unknown>>();
    return jsonResponse(res.results as unknown as AuditLog[]);
  }

  // --- Safe Backup & Non-Destructive Merge Restore (Admin only) ---
  if (method === 'GET' && path === '/api/admin/backup') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const [
      staffRows,
      geofencesRows,
      attendanceRows,
      izinRows,
      cutiRows,
      payrollRows,
      payrollSigRows,
      activitiesRows,
      activityActionsRows,
      journalsRows,
      resumeCorrRows,
      tanggalPentingRows,
      pengumumanRows,
      settingsRows,
    ] = await Promise.all([
      db.prepare(`SELECT id, uid, username, namaLengkap, email, noWa, niy, tempatLahir, tanggalLahir, alamatRumah,
        pendidikanTerakhir, jabatan, jenisPegawai, statusPegawai, statusAkun, role, isKepalaUnit,
        tanggalMulaiBekerja, tanggalAkhirKontrak, statusKontrak, dokumenSpkUrl, dokumenPedomanUrl,
        dokumenPendukungUrl, fotoProfilUrl, jadwalKerjaJson, noRekening, namaBank, catatanProfil,
        cutiJatahTahunan, gajiPokokDefault, tunjanganPendidikanDefault, tunjanganJabatanDefault,
        tarifKehadiranDefault, tarifFreelanceDefault, tarifLemburDefault, fasilitasNonTunaiDefault,
        allowedGeofenceIdsJson, createdAt, updatedAt FROM staff`).all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM geofences').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM attendance').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM izinRequests').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM cutiRequests').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM payroll').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM payrollSignatures').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM activities').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM activityActions').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM teachingJournals').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM resumeCorrections').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM tanggalPenting').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM pengumuman').all<Record<string, unknown>>(),
      db.prepare("SELECT id, dataJson, updatedAt, updatedBy FROM settings WHERE id IN ('school', 'payroll_locks', 'notifications')").all<Record<string, unknown>>(),
    ]);

    await writeAudit(
      db,
      currentStaff,
      'BACKUP_EXPORT',
      'backup',
      'full',
      'Mengunduh cadangan penuh data aplikasi (tanpa kredensial & sesi).'
    );

    return jsonResponse({
      version: 1,
      exportedAt: new Date().toISOString(),
      exportedBy: currentStaff.username,
      data: {
        staff: staffRows.results || [],
        geofences: geofencesRows.results || [],
        attendance: attendanceRows.results || [],
        izinRequests: izinRows.results || [],
        cutiRequests: cutiRows.results || [],
        payroll: payrollRows.results || [],
        payrollSignatures: payrollSigRows.results || [],
        activities: activitiesRows.results || [],
        activityActions: activityActionsRows.results || [],
        teachingJournals: journalsRows.results || [],
        resumeCorrections: resumeCorrRows.results || [],
        tanggalPenting: tanggalPentingRows.results || [],
        pengumuman: pengumumanRows.results || [],
        settings: settingsRows.results || [],
      },
    });
  }

  if (method === 'POST' && path === '/api/admin/restore') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<{ data?: Record<string, Record<string, unknown>[]> }>(request);
    if (!body?.data || typeof body.data !== 'object') {
      return errorResponse('Format file cadangan tidak valid.');
    }

    const ALLOWED_RESTORE_TABLES: Record<string, string[]> = {
      geofences: [
        'id', 'namaLokasi', 'alamat', 'latitude', 'longitude', 'radiusMeter', 'cakupan', 'status',
        'createdAt', 'updatedAt', 'createdBy', 'updatedBy',
      ],
      attendance: [
        'id', 'staffId', 'staffUid', 'staffNama', 'tanggal', 'jamCheckIn', 'jamCheckOut',
        'lokasiMasukId', 'lokasiMasukNama', 'lokasiPulangId', 'lokasiPulangNama',
        'latMasuk', 'lngMasuk', 'akurasiMasukMeter', 'jarakMasukMeter',
        'latPulang', 'lngPulang', 'akurasiPulangMeter', 'jarakPulangMeter',
        'statusMasuk', 'statusPulang', 'statusHari', 'alasanTerlambat', 'alasanPulangCepat',
        'alasanMasukLibur', 'materiPengajaran', 'deviceInfo', 'suspiciousFlag', 'suspiciousReason',
        'createdAt', 'updatedAt',
      ],
      izinRequests: [
        'id', 'staffId', 'staffUid', 'nama', 'tanggal', 'jenisIzin', 'alasan', 'lampiranUrl',
        'status', 'catatanAdmin', 'reviewedBy', 'reviewedAt', 'createdAt', 'updatedAt',
      ],
      cutiRequests: [
        'id', 'staffId', 'staffUid', 'nama', 'tanggalMulai', 'tanggalBerakhir', 'jumlahHari',
        'jenisCuti', 'alasan', 'kepalaUnitId', 'kepalaUnitUid', 'kepalaUnitNama',
        'penggantiId', 'penggantiNama', 'penggantiNiy', 'penggantiJabatan', 'tugasDilimpahkan',
        'pernyataanDisetujui', 'lampiranUrl', 'statusKepalaUnit', 'catatanKepalaUnit',
        'kepalaUnitReviewedBy', 'kepalaUnitReviewedAt', 'statusAdmin', 'catatanAdmin',
        'adminReviewedBy', 'adminReviewedAt', 'statusAkhir', 'createdAt', 'updatedAt',
      ],
      payroll: [
        'id', 'staffId', 'staffUid', 'nama', 'email', 'pendidikan', 'jabatan', 'bulan', 'tahun',
        'tahunAjaran', 'periodeLabel', 'waktuKerja', 'jumlahHadir', 'jumlahTepatWaktu',
        'gajiPokok', 'tarifKehadiran', 'tunjanganKehadiran', 'tunjanganPendidikan',
        'tunjanganJabatan', 'tarifFreelance', 'jumlahFreelance', 'pengajarFreelance',
        'kasbon', 'fasilitasNonTunai', 'tarifLembur', 'jumlahLembur', 'lembur', 'totalMukafaah',
        'noRekening', 'namaBank', 'statusPayroll', 'publishedAt', 'isSigned', 'signedAt',
        'signatureId', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy',
      ],
      activities: [
        'id', 'namaKegiatan', 'lokasi', 'tanggal', 'jamMulai', 'jamSelesai', 'deskripsi',
        'targetStaffIdsJson', 'tahunAjaran', 'createdAt', 'updatedAt', 'createdBy',
      ],
      activityActions: [
        'id', 'activityId', 'staffId', 'staffUid', 'staffNama', 'aksi', 'alasan',
        'signatureDataUrl', 'signedAt', 'createdAt', 'updatedAt',
      ],
      teachingJournals: [
        'id', 'staffId', 'staffUid', 'namaPengajar', 'tanggalMengajar', 'mataPelajaran',
        'materiPelajaran', 'santriKelas', 'santriAbsen', 'jamMulai', 'jamSelesai',
        'tahunAjaran', 'createdAt', 'updatedAt',
      ],
      resumeCorrections: [
        'id', 'staffId', 'bulan', 'tahun', 'hadirDelta', 'hDelta', 'tDelta', 'iDelta',
        'cDelta', 'aDelta', 'alasan', 'updatedBy', 'updatedAt',
      ],
      tanggalPenting: [
        'id', 'namaKegiatan', 'tanggalMulai', 'tanggalSelesai', 'keterangan',
        'targetStaffIdsJson', 'isLibur', 'statusAktif', 'activityId', 'createdAt', 'updatedAt', 'createdBy',
      ],
      pengumuman: [
        'id', 'judul', 'isi', 'targetStaffIdsJson', 'statusAktif', 'createdAt', 'updatedAt', 'createdBy',
      ],
    };

    const summary: Record<string, { inserted: number; skipped: number }> = {};
    let totalInserted = 0;

    for (const [table, allowedCols] of Object.entries(ALLOWED_RESTORE_TABLES)) {
      const rows = Array.isArray(body.data[table]) ? body.data[table] : [];
      if (rows.length === 0) continue;
      let inserted = 0;
      let skipped = 0;
      for (const row of rows) {
        if (!row || typeof row !== 'object' || !row.id) {
          skipped++;
          continue;
        }
        const cols = allowedCols.filter((c) => c in row);
        if (cols.length === 0) {
          skipped++;
          continue;
        }
        const placeholders = cols.map(() => '?').join(', ');
        const values = cols.map((c) => (row[c] === undefined ? null : row[c]));
        try {
          const res = await db
            .prepare(`INSERT OR IGNORE INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`)
            .bind(...values)
            .run();
          if ((res as { meta?: { changes?: number } })?.meta?.changes && Number((res as { meta?: { changes?: number } }).meta?.changes) > 0) {
            inserted++;
            totalInserted++;
          } else {
            skipped++;
          }
        } catch {
          skipped++;
        }
      }
      summary[table] = { inserted, skipped };
    }

    await writeAudit(
      db,
      currentStaff,
      'BACKUP_RESTORE',
      'backup',
      'merge',
      `Memulihkan ${totalInserted} baris data baru dari file cadangan (mode gabung aman).`
    );

    return jsonResponse({ ok: true, totalInserted, summary });
  }

  // --- Web Push Notification Subscriptions (No Fonnte required) ---
  if (method === 'GET' && path === '/api/push/vapid-public-key') {
    const publicKey = await getVapidPublicKey(db, env);
    return jsonResponse({ publicKey }, 200, { 'Cache-Control': 'no-store' });
  }

  if (method === 'GET' && path === '/api/push/status') {
    const endpoint = String(url.searchParams.get('endpoint') || '').trim();
    const countRow = await db
      .prepare('SELECT COUNT(*) AS cnt FROM pushSubscriptions WHERE staffId = ?')
      .bind(currentStaff.id)
      .first<{ cnt: number }>();
    let hasCurrentEndpoint = false;
    if (endpoint) {
      const epRow = await db
        .prepare('SELECT id FROM pushSubscriptions WHERE staffId = ? AND endpoint = ? LIMIT 1')
        .bind(currentStaff.id, endpoint)
        .first<{ id: string }>();
      hasCurrentEndpoint = Boolean(epRow);
    }
    return jsonResponse(
      {
        subscribedCount: Number(countRow?.cnt || 0),
        hasCurrentEndpoint,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  }

  if (method === 'POST' && path === '/api/push/subscribe') {
    const body = await readJson<{
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
      userAgent?: string;
    }>(request);
    const endpoint = String(body.endpoint || '').trim();
    const p256dh = String(body.keys?.p256dh || '').trim();
    const auth = String(body.keys?.auth || '').trim();
    if (!isAllowedPushEndpoint(endpoint)) {
      return errorResponse('Endpoint notifikasi push tidak valid atau tidak didukung.', 400);
    }
    if (p256dh.length < 20 || p256dh.length > 300 || auth.length < 12 || auth.length > 120) {
      return errorResponse('Kunci enkripsi langganan push tidak valid.', 400);
    }
    const id = generateId('push');
    const nowIso = new Date().toISOString();
    const userAgent = String(body.userAgent || request.headers.get('user-agent') || '').slice(0, 220);

    await db
      .prepare(
        `INSERT INTO pushSubscriptions (id, staffId, endpoint, p256dh, auth, userAgent, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET
           staffId = excluded.staffId,
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           userAgent = excluded.userAgent,
           updatedAt = excluded.updatedAt`
      )
      .bind(id, currentStaff.id, endpoint, p256dh, auth, userAgent, nowIso, nowIso)
      .run();

    const countRow = await db
      .prepare('SELECT COUNT(*) AS cnt FROM pushSubscriptions WHERE staffId = ?')
      .bind(currentStaff.id)
      .first<{ cnt: number }>();

    return jsonResponse(
      { ok: true, subscribedCount: Number(countRow?.cnt || 1) },
      200,
      { 'Cache-Control': 'no-store' }
    );
  }

  if (method === 'POST' && path === '/api/push/unsubscribe') {
    const body = await readJson<{ endpoint?: string }>(request);
    const endpoint = String(body.endpoint || '').trim();
    if (endpoint) {
      await db
        .prepare('DELETE FROM pushSubscriptions WHERE staffId = ? AND endpoint = ?')
        .bind(currentStaff.id, endpoint)
        .run();
    } else {
      await db.prepare('DELETE FROM pushSubscriptions WHERE staffId = ?').bind(currentStaff.id).run();
    }
    return jsonResponse({ ok: true });
  }

  if (method === 'POST' && path === '/api/push/test') {
    const body = await readJson<{ endpoint?: string }>(request).catch(() => ({} as { endpoint?: string }));
    const targetEndpoint = String(body.endpoint || '').trim();
    const payload = {
      title: 'Tes Notifikasi PegawaiMAN',
      body: `Notifikasi HP untuk ${currentStaff.namaLengkap} sudah aktif.`,
      tag: 'pegawaiman-test',
      menu: currentStaff.role === 'Admin' ? 'dashboard' : 'absensi',
    };

    if (targetEndpoint) {
      const subRow = await db
        .prepare('SELECT id, staffId, endpoint, p256dh, auth FROM pushSubscriptions WHERE staffId = ? AND endpoint = ? LIMIT 1')
        .bind(currentStaff.id, targetEndpoint)
        .first<{ id: string; staffId: string; endpoint: string; p256dh: string; auth: string }>();
      if (!subRow) {
        return jsonResponse({
          ok: false,
          sent: 0,
          failed: 1,
          removed: 0,
          lastError: 'Perangkat / aplikasi ini belum terdaftar di server. Ketuk "Daftar Ulang Perangkat" terlebih dahulu.',
        });
      }
      const { sendWebPushToSubscriptions } = await import('./webPush');
      const result = await sendWebPushToSubscriptions(db, env, [subRow], payload);
      return jsonResponse({ ok: result.sent > 0, ...result });
    }

    const result = await sendWebPushToStaffIds(db, env, [currentStaff.id], payload);
    return jsonResponse({ ok: result.sent > 0, ...result });
  }

  // --- Admin Notification Controls & Scheduled Queue ---
  if (method === 'GET' && path === '/api/settings/notifications') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    await processDueScheduledNotifications(db, env).catch(() => {});
    const settings = await getNotificationControls(db);
    const schedRes = await db
      .prepare('SELECT * FROM scheduledNotifications ORDER BY scheduledAtUtc DESC LIMIT 80')
      .all<Record<string, unknown>>();
    return jsonResponse({
      settings,
      scheduled: schedRes.results.map(mapScheduledNotificationRow),
    });
  }

  if (method === 'POST' && path === '/api/settings/notifications') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<Partial<NotificationControlSettings>>(request);
    const merged = mergeNotificationControls(body);
    const nowIso = new Date().toISOString();
    merged.updatedAt = nowIso;
    merged.updatedBy = currentStaff.id;
    await db
      .prepare('INSERT OR REPLACE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)')
      .bind('notification_controls', JSON.stringify(merged), nowIso, currentStaff.id)
      .run();
    await writeAudit(
      db,
      currentStaff,
      'UPDATE_NOTIFICATION_CONTROLS',
      'settings',
      'notification_controls',
      `Memperbarui kontrol notifikasi pegawai (Master: ${merged.masterEnabled ? 'Aktif' : 'Nonaktif'})`
    );
    return jsonResponse({ ok: true, settings: merged });
  }

  if (method === 'POST' && path === '/api/notifications/scheduled') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<{
      title?: string;
      message?: string;
      category?: string;
      targetMenu?: string;
      targetStaffIds?: string[];
      sendNow?: boolean;
      scheduledDate?: string;
      scheduledTime?: string;
      sendPush?: boolean;
      showInApp?: boolean;
    }>(request);

    const title = String(body.title || '').trim().slice(0, 120);
    const message = String(body.message || '').trim().slice(0, 400);
    if (!title || !message) {
      return errorResponse('Judul dan isi notifikasi wajib diisi.');
    }

    const now = getJakartaNow();
    const targetIds = Array.isArray(body.targetStaffIds)
      ? Array.from(new Set(body.targetStaffIds.map((id) => sanitizeId(String(id))).filter(Boolean)))
      : [];
    const targetMenu = String(body.targetMenu || 'dashboard').slice(0, 40);
    const category = String(body.category || 'pengumuman').slice(0, 40);
    const sendPush = body.sendPush !== false;
    const showInApp = body.showInApp !== false;

    let resolvedStaffIds = targetIds;
    if (resolvedStaffIds.length === 0) {
      const activeRes = await db
        .prepare("SELECT id FROM staff WHERE statusPegawai = 'Aktif' AND statusAkun = 'Aktif'")
        .all<{ id: string }>();
      resolvedStaffIds = activeRes.results.map((r) => String(r.id));
    }

    const id = generateId('snotif');
    const nowIso = new Date().toISOString();

    if (body.sendNow) {
      if (showInApp && resolvedStaffIds.length > 0) {
        const stmts = resolvedStaffIds.slice(0, 250).map((sid) =>
          db
            .prepare(
              'INSERT INTO kinerjaNotifications (id, staffId, title, message, type, targetMenu, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
            )
            .bind(generateId('knotif'), sid, title, message, 'INFO', targetMenu, nowIso)
        );
        if (stmts.length > 0) await db.batch(stmts);
      }
      let pushResult = { sent: 0, failed: 0, removed: 0 };
      if (sendPush && resolvedStaffIds.length > 0) {
        pushResult = await sendWebPushToStaffIds(db, env, resolvedStaffIds, {
          title,
          body: message,
          tag: `custom-${id}`,
          menu: targetMenu,
        }).catch(() => ({ sent: 0, failed: 0, removed: 0 }));
      }
      await db
        .prepare(
          `INSERT INTO scheduledNotifications (
            id, category, title, message, targetMenu, targetStaffIdsJson,
            scheduledDate, scheduledTime, scheduledAtUtc, sendPush, showInApp,
            sourceTag, status, sentAt, createdBy, createdAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SENT', ?, ?, ?)`
        )
        .bind(
          id,
          category,
          title,
          message,
          targetMenu,
          JSON.stringify(targetIds),
          now.isoDate,
          now.hhmm,
          nowIso,
          sendPush ? 1 : 0,
          showInApp ? 1 : 0,
          `custom-${id}`,
          nowIso,
          currentStaff.id,
          nowIso
        )
        .run();

      return jsonResponse({ ok: true, id, sentNow: true, pushResult });
    }

    const scheduledDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.scheduledDate || ''))
      ? String(body.scheduledDate)
      : now.isoDate;
    const scheduledTime = /^\d{2}:\d{2}$/.test(String(body.scheduledTime || ''))
      ? String(body.scheduledTime)
      : '07:00';
    const scheduledAtUtc = jakartaDateTimeToUtcIso(scheduledDate, scheduledTime);

    await db
      .prepare(
        `INSERT INTO scheduledNotifications (
          id, category, title, message, targetMenu, targetStaffIdsJson,
          scheduledDate, scheduledTime, scheduledAtUtc, sendPush, showInApp,
          sourceTag, status, sentAt, createdBy, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', '', ?, ?)`
      )
      .bind(
        id,
        category,
        title,
        message,
        targetMenu,
        JSON.stringify(targetIds),
        scheduledDate,
        scheduledTime,
        scheduledAtUtc,
        sendPush ? 1 : 0,
        showInApp ? 1 : 0,
        `custom-${id}`,
        currentStaff.id,
        nowIso
      )
      .run();

    return jsonResponse({ ok: true, id, scheduledDate, scheduledTime }, 201);
  }

  if (method === 'POST' && path === '/api/notifications/scheduled/process') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const result = await processDueScheduledNotifications(db, env, true);
    return jsonResponse({ ok: true, ...result });
  }

  if (method === 'DELETE' && path.startsWith('/api/notifications/scheduled/')) {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/notifications/scheduled/'.length));
    await db.prepare('DELETE FROM scheduledNotifications WHERE id = ?').bind(id).run();
    return jsonResponse({ ok: true });
  }

  if (method === 'POST' && path === '/api/notifications/remind-attendance') {
    if (!isAdmin) return errorResponse('Akses khusus Administrator.', 403);
    const body = await readJson<{ mode?: 'check_in' | 'check_out' | 'both' }>(request);
    const mode = body.mode === 'check_in' || body.mode === 'check_out' ? body.mode : 'both';
    const now = getJakartaNow();
    const todayIso = now.isoDate;
    const dayKey = getDayKeyFromIsoDate(todayIso);

    const [staffRes, attRes, izinRes, cutiRes, holidayRes] = await Promise.all([
      db.prepare("SELECT id, namaLengkap, jadwalKerjaJson FROM staff WHERE statusPegawai = 'Aktif' AND statusAkun = 'Aktif'").all<Record<string, unknown>>(),
      db.prepare('SELECT staffId, jamCheckIn, jamCheckOut FROM attendance WHERE tanggal = ?').bind(todayIso).all<Record<string, unknown>>(),
      db.prepare("SELECT staffId FROM izinRequests WHERE status = 'DISETUJUI' AND tanggal = ?").bind(todayIso).all<Record<string, unknown>>(),
      db.prepare("SELECT staffId FROM cutiRequests WHERE statusAkhir = 'DISETUJUI' AND tanggalMulai <= ? AND tanggalBerakhir >= ?").bind(todayIso, todayIso).all<Record<string, unknown>>(),
      db.prepare("SELECT targetStaffIdsJson FROM tanggalPenting WHERE statusAktif = 'Aktif' AND COALESCE(isLibur, 0) = 1 AND tanggalMulai <= ? AND COALESCE(NULLIF(tanggalSelesai, ''), tanggalMulai) >= ?").bind(todayIso, todayIso).all<Record<string, unknown>>(),
    ]);

    const izinSet = new Set((izinRes.results || []).map((r) => String(r.staffId)));
    const cutiSet = new Set((cutiRes.results || []).map((r) => String(r.staffId)));
    const attByStaff = new Map<string, { jamCheckIn?: string; jamCheckOut?: string }>();
    for (const r of attRes.results || []) {
      attByStaff.set(String(r.staffId), {
        jamCheckIn: String(r.jamCheckIn || ''),
        jamCheckOut: String(r.jamCheckOut || ''),
      });
    }
    const holidayRules = (holidayRes.results || []).map((r) => {
      try {
        const parsed = JSON.parse(String(r.targetStaffIdsJson || '[]'));
        return Array.isArray(parsed) ? parsed.map(String) : [];
      } catch {
        return [] as string[];
      }
    });

    const needCheckInIds: string[] = [];
    const needCheckOutIds: string[] = [];

    for (const s of staffRes.results || []) {
      const sid = String(s.id);
      if (izinSet.has(sid) || cutiSet.has(sid)) continue;
      if (holidayRules.some((targets) => targets.length === 0 || targets.includes(sid))) continue;
      let sched: WeeklySchedule | null = null;
      try {
        sched = JSON.parse(String(s.jadwalKerjaJson || '{}')) as WeeklySchedule;
      } catch {
        sched = null;
      }
      const daySched = sched?.[dayKey];
      if (!daySched || !daySched.jamMasuk || !daySched.jamPulang) continue;

      const att = attByStaff.get(sid);
      if (!att || !att.jamCheckIn) {
        needCheckInIds.push(sid);
      } else if (!att.jamCheckOut) {
        needCheckOutIds.push(sid);
      }
    }

    let checkInCount = 0;
    let checkOutCount = 0;

    if ((mode === 'check_in' || mode === 'both') && needCheckInIds.length > 0) {
      checkInCount = needCheckInIds.length;
      await dispatchNotificationEvent(db, env, {
        category: 'pengingat_absensi',
        staffIds: needCheckInIds,
        title: 'Pengingat Check In Absensi',
        message: `Assalamu'alaikum, hari ini (${formatTanggalID(todayIso)}) Anda belum melakukan Check In. Mohon segera lakukan absensi masuk di aplikasi.`,
        type: 'WARNING',
        targetMenu: 'presensi',
        tag: `remind-in-${todayIso}`,
        createdBy: currentStaff.id,
      }).catch(() => {});
    }

    if ((mode === 'check_out' || mode === 'both') && needCheckOutIds.length > 0) {
      checkOutCount = needCheckOutIds.length;
      await dispatchNotificationEvent(db, env, {
        category: 'pengingat_absensi',
        staffIds: needCheckOutIds,
        title: 'Pengingat Check Out Absensi',
        message: `Assalamu'alaikum, Anda sudah Check In hari ini (${formatTanggalID(todayIso)}) namun belum melakukan Check Out. Jangan lupa absen pulang saat selesai bertugas.`,
        type: 'WARNING',
        targetMenu: 'presensi',
        tag: `remind-out-${todayIso}`,
        createdBy: currentStaff.id,
      }).catch(() => {});
    }

    await writeAudit(
      db,
      currentStaff,
      'SEND_ATTENDANCE_REMINDER',
      'notifications',
      todayIso,
      `Mengirim pengingat absensi (${mode}): ${checkInCount} belum check-in, ${checkOutCount} belum check-out.`
    );

    return jsonResponse({ ok: true, checkInCount, checkOutCount });
  }

  if (path.startsWith('/api/kinerja/')) {
    const kinerjaRes = await handleKinerjaApiRequest(request, db, currentStaff, isAdmin, path, method, url, env);
    if (kinerjaRes) return kinerjaRes;
  }

  return errorResponse(`Endpoint tidak ditemukan: ${method} ${path}`, 404);
}
