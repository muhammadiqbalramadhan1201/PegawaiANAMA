import type {
  Activity,
  ActivityAction,
  AppRelease,
  AttendancePublicSummary,
  AttendanceRecord,
  AuditLog,
  BeritaAcaraRecord,
  CutiRequest,
  EmployeeActivityFeedItem,
  FreelanceStudentAttendance,
  GeofenceLocation,
  IzinKeluarRecord,
  IzinRequest,
  PayrollRecord,
  PayrollSignature,
  PublicPermitResponse,
  ResumeCorrection,
  SchoolSettings,
  StaffDirectoryEntry,
  StaffProfile,
  TeachingJournal,
  WhatsAppSettings,
  KinerjaAccessEntry,
  KinerjaHistoryItem,
  KinerjaModuleConfig,
  KinerjaNotificationItem,
  KinerjaPeriod,
  KontrolKerjaLog,
  KontrolKerjaTemplate,
  KpiRecord,
  KpiStatusPenilaian,
  LpjRecord,
  PengumumanItem,
  ProgramKerjaRecord,
  RapotBundle,
  RapotEvaluation,
  RapotJenisPeriode,
  TanggalPentingItem,
  NotificationControlSettings,
  ScheduledNotificationItem,
} from '../types/app';

// Keep session token exclusively in JS memory (never localStorage/sessionStorage)
let memoryAuthToken: string | null = null;
let adminViewAsStaffId: string | null = null;

export function setAuthToken(token: string | null) {
  memoryAuthToken = token;
  if (!token) {
    adminViewAsStaffId = null;
  }
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export function setAdminViewAsStaffId(staffId: string | null) {
  adminViewAsStaffId = staffId ? staffId.trim() : null;
}

export function getAdminViewAsStaffId(): string | null {
  return adminViewAsStaffId;
}

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'APP-PEGAWAI',
    ...extra,
  };
  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  if (adminViewAsStaffId) {
    headers['X-Admin-View-As'] = adminViewAsStaffId;
  }
  return headers;
}

export async function apiGet<T>(url: string, options?: { noStore?: boolean }): Promise<T> {
  const resp = await fetch(url, {
    method: 'GET',
    credentials: 'same-origin',
    cache: options?.noStore ? 'no-store' : 'default',
    headers: buildHeaders(),
  });
  let payload: (T & { error?: string }) | null = null;
  try {
    payload = (await resp.json()) as T & { error?: string };
  } catch {
    if (resp.ok) {
      throw new Error('Respons server tidak valid.');
    }
  }
  if (!resp.ok) {
    throw new Error(payload?.error || `Request failed (${resp.status})`);
  }
  return (payload ?? {}) as T;
}

export async function apiPost<T>(url: string, body: unknown): Promise<T> {
  const resp = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  const payload = (await resp.json().catch(() => ({}))) as T & { error?: string };
  if (!resp.ok) {
    throw new Error(payload?.error || `Request failed (${resp.status})`);
  }
  return payload;
}

export async function apiPatch<T>(url: string, body: unknown): Promise<T> {
  const resp = await fetch(url, {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  const payload = (await resp.json().catch(() => ({}))) as T & { error?: string };
  if (!resp.ok) {
    throw new Error(payload?.error || `Request failed (${resp.status})`);
  }
  return payload;
}

export async function apiPut<T>(url: string, body: unknown): Promise<T> {
  const resp = await fetch(url, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  const payload = (await resp.json().catch(() => ({}))) as T & { error?: string };
  if (!resp.ok) {
    throw new Error(payload?.error || `Request failed (${resp.status})`);
  }
  return payload;
}

export async function apiDelete<T>(url: string): Promise<T> {
  const resp = await fetch(url, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: buildHeaders(),
  });
  const payload = (await resp.json().catch(() => ({}))) as T & { error?: string };
  if (!resp.ok) {
    throw new Error(payload?.error || `Request failed (${resp.status})`);
  }
  return payload;
}

// --- Public Settings & Auth ---
export interface AuthSessionResponse {
  token: string;
  staff: StaffProfile;
  isAdmin: boolean;
  school: SchoolSettings;
}

export async function getPublicSettings(): Promise<{
  school: SchoolSettings;
  needsBootstrap: boolean;
  hasAdmin: boolean;
  fonnteConfigured?: boolean;
  adminWaPhone?: string;
}> {
  return apiGet('/api/settings/public');
}

export async function getSchoolSettings(): Promise<SchoolSettings> {
  const data = await getPublicSettings();
  return data.school;
}

export async function bootstrapFirstAdmin(params: {
  username: string;
  password: string;
  namaLengkap: string;
  namaSekolah: string;
  email?: string;
}): Promise<AuthSessionResponse> {
  const res = await apiPost<AuthSessionResponse>('/api/auth/bootstrap-admin', params);
  setAuthToken(res.token);
  return res;
}

export async function loginWithUsernamePassword(username: string, password: string): Promise<AuthSessionResponse> {
  const res = await apiPost<AuthSessionResponse>('/api/auth/login', { username, password });
  setAuthToken(res.token);
  return res;
}

export async function requestForgotPassword(params: {
  identifier: string;
  notifyAdminFallback?: boolean;
}): Promise<{
  ok: boolean;
  delivery: 'whatsapp' | 'manual_admin';
  message: string;
}> {
  return apiPost('/api/auth/forgot-password/request', params);
}

export async function confirmForgotPassword(params: {
  identifier: string;
  otp: string;
  newPassword: string;
}): Promise<{ ok: boolean; message: string }> {
  return apiPost('/api/auth/forgot-password/confirm', params);
}

export async function getCurrentSession(): Promise<{
  staff: StaffProfile;
  isAdmin: boolean;
  school: SchoolSettings;
} | null> {
  try {
    return await apiGet('/api/auth/me');
  } catch {
    setAuthToken(null);
    return null;
  }
}

export async function logoutSession(): Promise<void> {
  setAdminViewAsStaffId(null);
  await apiPost('/api/auth/logout', {}).catch(() => undefined);
  setAuthToken(null);
}

export async function changeOwnPassword(oldPassword: string, newPassword: string): Promise<void> {
  await apiPost('/api/auth/change-password', { oldPassword, newPassword });
}

// --- School, WhatsApp, Releases & Audit ---
export async function saveSchoolSettings(settings: Omit<SchoolSettings, 'id' | 'updatedAt' | 'updatedBy'>) {
  await apiPost('/api/settings/school', settings);
}

export async function getWhatsAppSettings(): Promise<WhatsAppSettings> {
  return apiGet('/api/settings/whatsapp');
}

export async function saveWhatsAppSettings(
  settings: Omit<WhatsAppSettings, 'id' | 'updatedAt' | 'updatedBy'> & {
    fonnteToken?: string;
    clearFonnteToken?: boolean;
  }
) {
  await apiPost('/api/settings/whatsapp', settings);
}

export async function listAppReleases(): Promise<AppRelease[]> {
  return apiGet('/api/releases');
}

export async function createAppRelease(versi: string, tanggal: string, perubahan: string[]) {
  await apiPost('/api/releases', { versi, tanggal, perubahan });
}

export async function listAuditLogs(): Promise<AuditLog[]> {
  return apiGet('/api/audit-logs');
}

export async function triggerWhatsAppNotification(targetPhone: string, message: string): Promise<string> {
  try {
    const res = await apiPost<{ sent: boolean; configured: boolean; message: string }>(
      '/api/notifications/whatsapp/send',
      { target: targetPhone, message }
    );
    return res.message;
  } catch (err) {
    return err instanceof Error ? err.message : 'Notifikasi WhatsApp tidak terkirim.';
  }
}

// --- Staff CRUD & Profile ---
export async function listAllStaff(): Promise<StaffProfile[]> {
  return apiGet('/api/staff');
}

export async function listStaffDirectory(): Promise<StaffDirectoryEntry[]> {
  return apiGet('/api/staff/directory');
}

export async function saveStaffRecord(
  payload: Omit<StaffProfile, 'isKepalaUnit' | 'createdAt' | 'updatedAt' | 'createdBy'> & { isKepalaUnit?: boolean },
  isNew: boolean,
  password?: string
) {
  await apiPost('/api/staff', { staff: payload, isNew, password });
}

export async function deleteStaffRecord(staffId: string): Promise<void> {
  await apiDelete(`/api/staff/${encodeURIComponent(staffId)}`);
}

export async function revealStaffPassword(
  staffId: string
): Promise<{ available: boolean; password: string | null; message?: string }> {
  return apiPost(`/api/staff/${encodeURIComponent(staffId)}/reveal-password`, {});
}

export async function resetStaffPassword(
  staffId: string,
  password: string,
  mustChangePassword: boolean
): Promise<void> {
  await apiPost(`/api/staff/${encodeURIComponent(staffId)}/reset-password`, {
    password,
    mustChangePassword,
  });
}

export async function updateOwnProfile(
  _staffId: string,
  updates: { noWa?: string; alamatRumah?: string; pendidikanTerakhir?: string; fotoProfilUrl?: string }
) {
  await apiPatch('/api/staff/profile', updates);
}

async function compressImageForUpload(
  file: File,
  maxDim: number,
  targetMaxBytes: number
): Promise<{ dataBase64: string; mimeType: string; fileName: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Gambar tidak valid atau rusak.'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const targetW = Math.max(1, Math.round((img.width || 1) * scale));
  const targetH = Math.max(1, Math.round((img.height || 1) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Peramban tidak mendukung pemrosesan gambar.');
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Use WebP (small & supports alpha for school logos), fallback to JPEG if WebP encoding unavailable
  const qualities = [0.76, 0.58, 0.42, 0.3];
  for (const q of qualities) {
    const webp = canvas.toDataURL('image/webp', q);
    const mime = webp.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
    const encoded = mime === 'image/webp' ? webp : canvas.toDataURL('image/jpeg', q);
    const commaIdx = encoded.indexOf(',');
    const base64 = commaIdx >= 0 ? encoded.slice(commaIdx + 1) : encoded;
    const approxBytes = Math.ceil((base64.length * 3) / 4);
    if (approxBytes <= targetMaxBytes || q === qualities[qualities.length - 1]) {
      const ext = mime === 'image/webp' ? 'webp' : 'jpg';
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
      return { dataBase64: base64, mimeType: mime, fileName: `${baseName}.${ext}` };
    }
  }

  throw new Error('Gagal memperkecil ukuran gambar.');
}

// --- File Upload (Logos, Profile Photos & Staff Documents — compressed to save storage) ---
export async function uploadStaffDocument(file: File, folder: string): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
  if (!allowed.includes(file.type)) {
    throw new Error('Format file harus PNG, JPG, WEBP, atau PDF.');
  }

  let uploadPayload: { fileName: string; mimeType: string; dataBase64: string };

  if (file.type.startsWith('image/')) {
    if (file.size > 10_000_000) {
      throw new Error('Ukuran gambar sumber maksimal 10 MB.');
    }
    const isSmallAvatarOrLogo = folder === 'profile_photo' || folder === 'school_branding';
    const maxDim = isSmallAvatarOrLogo ? 360 : 960;
    const targetBytes = isSmallAvatarOrLogo ? 65_000 : 140_000;
    uploadPayload = await compressImageForUpload(file, maxDim, targetBytes);
  } else {
    // PDF file
    if (file.size > 520_000) {
      throw new Error('Ukuran berkas PDF maksimal 500 KB agar penyimpanan tetap hemat.');
    }
    const dataBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = String(reader.result || '');
        const idx = str.indexOf(',');
        resolve(idx >= 0 ? str.slice(idx + 1) : str);
      };
      reader.onerror = () => reject(new Error('Gagal membaca file.'));
      reader.readAsDataURL(file);
    });
    uploadPayload = {
      fileName: file.name,
      mimeType: file.type,
      dataBase64,
    };
  }

  const res = await apiPost<{ url: string }>('/api/files', uploadPayload);
  return res.url;
}

// --- Geofence CRUD ---
export async function listGeofences(): Promise<GeofenceLocation[]> {
  return apiGet('/api/geofences');
}

export async function saveGeofence(
  geo: Omit<GeofenceLocation, 'createdAt' | 'updatedAt' | 'createdBy'>,
  isNew: boolean
) {
  await apiPost('/api/geofences', { geofence: geo, isNew });
}

export async function deleteGeofence(id: string) {
  await apiDelete(`/api/geofences/${encodeURIComponent(id)}`);
}

// --- Attendance ---
export async function listMyAttendance(_uid: string): Promise<AttendanceRecord[]> {
  return apiGet('/api/attendance');
}

export async function listAllAttendance(): Promise<AttendanceRecord[]> {
  return apiGet('/api/attendance?scope=all');
}

export async function listAttendancePublicByDate(tanggal: string): Promise<AttendancePublicSummary[]> {
  return apiGet(`/api/attendance/public?tanggal=${encodeURIComponent(tanggal)}`);
}

export async function importAttendanceBatch(rows: Array<Partial<AttendanceRecord>>) {
  return apiPost<{ imported: number; skipped: number }>('/api/attendance/import', { rows });
}

export async function updateAttendanceRecord(id: string, payload: Partial<AttendanceRecord>): Promise<void> {
  await apiPut(`/api/attendance/${encodeURIComponent(id)}`, payload);
}

export async function deleteAttendanceRecord(id: string): Promise<void> {
  await apiDelete(`/api/attendance/${encodeURIComponent(id)}`);
}

// --- Izin Requests ---
export async function listMyIzin(_uid: string): Promise<IzinRequest[]> {
  return apiGet('/api/izin');
}

export async function listAllIzin(): Promise<IzinRequest[]> {
  return apiGet('/api/izin?scope=all');
}

export async function submitIzinRequest(
  req: Omit<IzinRequest, 'id' | 'status' | 'createdAt' | 'updatedAt'>
) {
  await apiPost('/api/izin', req);
}

export async function reviewIzinRequest(
  izinId: string,
  decision: 'DISETUJUI' | 'DITOLAK',
  catatanAdmin: string
) {
  await apiPost(`/api/izin/${encodeURIComponent(izinId)}/review`, { decision, catatanAdmin });
}

export async function updateIzinRecord(id: string, payload: Partial<IzinRequest>): Promise<void> {
  await apiPut(`/api/izin/${encodeURIComponent(id)}`, payload);
}

export async function deleteIzinRecord(id: string): Promise<void> {
  await apiDelete(`/api/izin/${encodeURIComponent(id)}`);
}

// --- Cuti Requests ---
export async function listMyCuti(_uid: string): Promise<CutiRequest[]> {
  return apiGet('/api/cuti');
}

export async function listAllCuti(): Promise<CutiRequest[]> {
  return apiGet('/api/cuti?scope=all');
}

export async function listKepalaUnitCuti(_kuUid: string): Promise<CutiRequest[]> {
  return apiGet('/api/cuti?scope=kepala_unit');
}

export async function submitCutiRequest(
  req: Omit<CutiRequest, 'id' | 'statusAdmin' | 'statusKepalaUnit' | 'statusAkhir' | 'createdAt' | 'updatedAt'>
) {
  await apiPost('/api/cuti', req);
}

export async function reviewCutiStage1Admin(
  cutiId: string,
  decision: 'DISETUJUI' | 'DITOLAK',
  catatanAdmin: string
) {
  await apiPost(`/api/cuti/${encodeURIComponent(cutiId)}/review-admin`, { decision, catatanAdmin });
}

export async function reviewCutiStage2KepalaUnit(
  cutiId: string,
  decision: 'DISETUJUI' | 'DITOLAK',
  catatanKepalaUnit: string
) {
  await apiPost(`/api/cuti/${encodeURIComponent(cutiId)}/review-kepala-unit`, { decision, catatanKepalaUnit });
}

export async function updateCutiRecord(id: string, payload: Partial<CutiRequest>): Promise<void> {
  await apiPut(`/api/cuti/${encodeURIComponent(id)}`, payload);
}

export async function deleteCutiRecord(id: string): Promise<void> {
  await apiDelete(`/api/cuti/${encodeURIComponent(id)}`);
}

export async function getPublicPermit(token: string): Promise<PublicPermitResponse> {
  return apiGet(`/api/public/permit?token=${encodeURIComponent(token)}`, { noStore: true });
}

// --- Payroll & Signatures ---
export async function listAllPayrolls(): Promise<PayrollRecord[]> {
  return apiGet('/api/payroll?scope=all');
}

export async function listMyPublishedPayrolls(_uid: string): Promise<PayrollRecord[]> {
  return apiGet('/api/payroll');
}

export async function savePayrollBatch(records: PayrollRecord[], publish: boolean) {
  await apiPost('/api/payroll/batch', { records, publish });
}

export async function signPayrollRecord(payroll: PayrollRecord, signatureDataUrl: string, pernyataan: string) {
  await apiPost('/api/payroll/sign', {
    payrollId: payroll.id,
    signatureDataUrl,
    pernyataan,
  });
}

export async function listAllPayrollSignatures(): Promise<PayrollSignature[]> {
  return apiGet('/api/payroll-signatures?scope=all');
}

export async function listMyPayrollSignatures(_uid: string): Promise<PayrollSignature[]> {
  return apiGet('/api/payroll-signatures');
}

// --- Activities & Actions ---
export async function listAllActivities(): Promise<Activity[]> {
  return apiGet('/api/activities?scope=all');
}

export async function listMyActivities(_uid: string): Promise<Activity[]> {
  return apiGet('/api/activities');
}

export async function saveActivity(
  activity: Omit<Activity, 'createdAt' | 'updatedAt' | 'createdBy'>,
  isNew: boolean
) {
  await apiPost('/api/activities', { activity, isNew });
}

export async function deleteActivity(activityId: string) {
  await apiDelete(`/api/activities/${encodeURIComponent(activityId)}`);
}

export async function listAllActivityActions(): Promise<ActivityAction[]> {
  return apiGet('/api/activity-actions?scope=all');
}

export async function listMyActivityActions(_uid: string): Promise<ActivityAction[]> {
  return apiGet('/api/activity-actions');
}

export async function listActivityActionsByActivity(activityId: string): Promise<ActivityAction[]> {
  return apiGet(`/api/activity-actions?activityId=${encodeURIComponent(activityId)}`);
}

export async function submitActivityAction(params: {
  activityId: string;
  staffId?: string;
  nama?: string;
  tipeAksi?: 'TTD' | 'IZIN';
  alasanIzin?: string;
  saran?: string;
  signatureDataUrl?: string;
  updateSaranOnly?: boolean;
}) {
  await apiPost('/api/activity-actions', params);
}

// --- Teaching Journals ---
export async function listMyJournals(_uid: string): Promise<TeachingJournal[]> {
  return apiGet('/api/journals');
}

export async function listAllJournals(): Promise<TeachingJournal[]> {
  return apiGet('/api/journals?scope=all');
}

export async function listPelihatJournals(): Promise<TeachingJournal[]> {
  return apiGet('/api/journals?scope=pelihat');
}

export async function saveTeachingJournal(
  journal: Omit<TeachingJournal, 'createdAt' | 'updatedAt'>,
  isNew: boolean
) {
  await apiPost('/api/journals', { journal, isNew });
}

export async function deleteTeachingJournal(journalId: string) {
  await apiDelete(`/api/journals/${encodeURIComponent(journalId)}`);
}

// --- Freelance Teaching Records ---
export async function listMyFreelanceStudentAttendance(_uid: string): Promise<FreelanceStudentAttendance[]> {
  return apiGet('/api/freelance-attendance');
}

export async function listAllFreelanceStudentAttendance(): Promise<FreelanceStudentAttendance[]> {
  return apiGet('/api/freelance-attendance?scope=all');
}

// --- Resume Corrections ---
export async function listResumeCorrections(bulan: number, tahun: number): Promise<ResumeCorrection[]> {
  return apiGet(`/api/resume-corrections?bulan=${encodeURIComponent(bulan)}&tahun=${encodeURIComponent(tahun)}`);
}

export async function saveResumeCorrection(corr: Omit<ResumeCorrection, 'createdAt' | 'updatedAt'>) {
  await apiPost('/api/resume-corrections', corr);
}

export async function deleteResumeCorrection(corrId: string) {
  await apiDelete(`/api/resume-corrections/${encodeURIComponent(corrId)}`);
}

// ============================================================
// MODUL KINERJA & DASHBOARD CLIENT API
// ============================================================

export interface PendingKinerjaTaskItem {
  id: string;
  modul: 'kontrol_kerja' | 'kpi' | 'program_kerja' | 'lpj';
  title: string;
  subtitle: string;
  deadlineLabel?: string;
  periodId?: string;
  recordId?: string;
  targetMenu: string;
}

export interface DashboardSummaryResponse {
  todayIso: string;
  tanggalPenting: TanggalPentingItem[];
  pengumuman: PengumumanItem[];
  periods: KinerjaPeriod[];
  notifications: KinerjaNotificationItem[];
  notifControls?: NotificationControlSettings;
  mySummary: {
    kontrolTotalToday: number;
    kontrolPendingToday: number;
    kpiTotal: number;
    kpiFilled: number;
    kpiPendingOpen: number;
    programCount: number;
    prokerPendingOpen: number;
    lpjCount: number;
    lpjPendingOpen: number;
    izinKeluarAllowed?: boolean;
    cutiJatahTahunan?: number;
  };
  pendingTasks: PendingKinerjaTaskItem[];
  supervisoryAccess?: {
    isPenilai: boolean;
    pendingPenilaianKpiCount: number;
    pelihatModulesCount: number;
  };
  adminStats?: {
    activeStaffCount: number;
    unfilledKpiStaffCount: number;
    pendingProgramCount: number;
    pendingLpjCount: number;
    kontrolTotalAssignedToday: number;
    kontrolCompletedToday: number;
  };
}

export async function getDashboardSummary(): Promise<DashboardSummaryResponse> {
  return apiGet('/api/kinerja/dashboard-summary');
}

export async function getMyKinerjaAccess(): Promise<{
  access: KinerjaAccessEntry;
  modules: KinerjaModuleConfig[];
  isPenilai: boolean;
}> {
  return apiGet('/api/kinerja/access/me');
}

export async function getAllKinerjaAccess(): Promise<{
  modules: KinerjaModuleConfig[];
  entries: KinerjaAccessEntry[];
}> {
  return apiGet('/api/kinerja/access');
}

export async function saveKinerjaAccessEntries(entries: KinerjaAccessEntry[]): Promise<void> {
  await apiPost('/api/kinerja/access', { entries });
}

export async function saveKinerjaModuleConfigs(configs: KinerjaModuleConfig[]): Promise<void> {
  await apiPost('/api/kinerja/module-config', { configs });
}

export async function listKinerjaPeriods(all = false): Promise<KinerjaPeriod[]> {
  return apiGet(`/api/kinerja/periods${all ? '?scope=all' : ''}`);
}

export async function saveKinerjaPeriod(period: Partial<KinerjaPeriod>, isNew: boolean): Promise<{ id: string }> {
  return apiPost('/api/kinerja/periods', { period, isNew });
}

export async function reopenKinerjaPeriodForStaff(periodId: string, staffId: string, reopen = true): Promise<void> {
  await apiPost(`/api/kinerja/periods/${encodeURIComponent(periodId)}/reopen`, { staffId, reopen });
}

export async function deleteKinerjaPeriod(periodId: string): Promise<void> {
  await apiDelete(`/api/kinerja/periods/${encodeURIComponent(periodId)}`);
}

// Kontrol Kerja
export async function listKontrolTemplates(all = false): Promise<KontrolKerjaTemplate[]> {
  return apiGet(`/api/kinerja/kontrol-kerja/templates${all ? '?scope=all' : ''}`);
}

export async function listPelihatKontrolTemplates(): Promise<KontrolKerjaTemplate[]> {
  return apiGet('/api/kinerja/kontrol-kerja/templates?scope=pelihat');
}

export async function saveKontrolTemplate(template: Partial<KontrolKerjaTemplate>, isNew: boolean): Promise<{ id: string }> {
  return apiPost('/api/kinerja/kontrol-kerja/templates', { template, isNew });
}

export async function deleteKontrolTemplate(id: string): Promise<void> {
  await apiDelete(`/api/kinerja/kontrol-kerja/templates/${encodeURIComponent(id)}`);
}

export async function listKontrolLogs(all = false): Promise<KontrolKerjaLog[]> {
  return apiGet(`/api/kinerja/kontrol-kerja/logs${all ? '?scope=all' : ''}`);
}

export async function listPelihatKontrolLogs(): Promise<KontrolKerjaLog[]> {
  return apiGet('/api/kinerja/kontrol-kerja/logs?scope=pelihat');
}

export async function listPenilaiKontrolTemplates(): Promise<KontrolKerjaTemplate[]> {
  return apiGet('/api/kinerja/kontrol-kerja/templates?scope=penilai');
}

export async function listPenilaiKontrolLogs(): Promise<KontrolKerjaLog[]> {
  return apiGet('/api/kinerja/kontrol-kerja/logs?scope=penilai');
}

export async function submitKontrolLog(params: {
  templateId: string;
  periodKey: string;
  checkedItems: boolean[];
  itemValues?: Array<number | null>;
  itemNotes?: string[];
  subItemChecks?: boolean[][];
  catatan: string;
  dokumentasiUrl: string;
  mode?: 'draft' | 'submit';
}): Promise<{ id: string; persentase: number; status: string; isTerlambat: boolean }> {
  return apiPost('/api/kinerja/kontrol-kerja/logs', params);
}

export async function updateKontrolLog(
  id: string,
  params: {
    tanggal?: string;
    checkedItems: boolean[];
    itemValues?: Array<number | null>;
    itemNotes?: string[];
    subItemChecks?: boolean[][];
    catatan: string;
    dokumentasiUrl: string;
    isTerlambat?: boolean;
    status?: 'Draft' | 'Selesai' | 'Sudah Diisi' | 'Belum Selesai';
  }
): Promise<void> {
  await apiPut(`/api/kinerja/kontrol-kerja/logs/${encodeURIComponent(id)}`, params);
}

export async function deleteKontrolLog(id: string): Promise<void> {
  await apiDelete(`/api/kinerja/kontrol-kerja/logs/${encodeURIComponent(id)}`);
}

// KPI
export async function listKpis(scope: 'mine' | 'penilai' | 'all' | 'pelihat' = 'mine'): Promise<KpiRecord[]> {
  const qs = scope === 'mine' ? '' : `?scope=${scope}`;
  return apiGet(`/api/kinerja/kpis${qs}`);
}

export async function saveKpiRecord(kpi: Partial<KpiRecord>, isNew: boolean): Promise<{ id: string }> {
  return apiPost('/api/kinerja/kpis', { kpi, isNew });
}

export async function deleteKpiRecord(id: string): Promise<void> {
  await apiDelete(`/api/kinerja/kpis/${encodeURIComponent(id)}`);
}

export async function submitKpiRealisasi(
  id: string,
  params: { realisasi: string; catatanPegawai: string; dokumentasiUrl: string }
): Promise<void> {
  await apiPost(`/api/kinerja/kpis/${encodeURIComponent(id)}/submit`, params);
}

export async function evaluateKpiRecord(
  id: string,
  params: { statusPenilaian: KpiStatusPenilaian; skor: number | null; catatanPenilai: string }
): Promise<{ nilaiTertimbang: number }> {
  return apiPost(`/api/kinerja/kpis/${encodeURIComponent(id)}/evaluate`, params);
}

// Program Kerja
export async function listProgramKerja(all = false): Promise<ProgramKerjaRecord[]> {
  return apiGet(`/api/kinerja/program-kerja${all ? '?scope=all' : ''}`);
}

export async function listPelihatProgramKerja(): Promise<ProgramKerjaRecord[]> {
  return apiGet('/api/kinerja/program-kerja?scope=pelihat');
}

export async function saveProgramKerja(program: Partial<ProgramKerjaRecord>, isNew: boolean): Promise<{ id: string }> {
  return apiPost('/api/kinerja/program-kerja', { program, isNew });
}

export async function reviewProgramKerja(
  id: string,
  decision: 'Disetujui' | 'Perlu Revisi' | 'Ditolak',
  catatanAdmin: string
): Promise<void> {
  await apiPost(`/api/kinerja/program-kerja/${encodeURIComponent(id)}/review`, { decision, catatanAdmin });
}

export async function deleteProgramKerja(id: string): Promise<void> {
  await apiDelete(`/api/kinerja/program-kerja/${encodeURIComponent(id)}`);
}

// LPJ
export async function listLpjRecords(all = false): Promise<LpjRecord[]> {
  return apiGet(`/api/kinerja/lpj${all ? '?scope=all' : ''}`);
}

export async function listPelihatLpjRecords(): Promise<LpjRecord[]> {
  return apiGet('/api/kinerja/lpj?scope=pelihat');
}

export async function saveLpjRecord(lpj: Partial<LpjRecord>, isNew: boolean): Promise<{ id: string }> {
  return apiPost('/api/kinerja/lpj', { lpj, isNew });
}

export async function reviewLpjRecord(
  id: string,
  decision: 'Disetujui' | 'Perlu Revisi' | 'Ditolak',
  catatanAdmin: string
): Promise<void> {
  await apiPost(`/api/kinerja/lpj/${encodeURIComponent(id)}/review`, { decision, catatanAdmin });
}

export async function deleteLpjRecord(id: string): Promise<void> {
  await apiDelete(`/api/kinerja/lpj/${encodeURIComponent(id)}`);
}

// Rapot Kinerja
export async function getRapotBundle(params: {
  staffId: string;
  jenisPeriode: RapotJenisPeriode;
  periodeKey: string;
  periodeLabel: string;
  startDate: string;
  endDate: string;
}): Promise<RapotBundle> {
  const qs = new URLSearchParams(params).toString();
  return apiGet(`/api/kinerja/rapot?${qs}`);
}

export async function listRapotEvaluations(): Promise<RapotEvaluation[]> {
  return apiGet('/api/kinerja/rapot/list');
}

export async function saveRapotEvaluation(evaluation: Partial<RapotEvaluation>): Promise<void> {
  await apiPost('/api/kinerja/rapot/evaluate', evaluation);
}

export async function finalizeRapotEvaluation(params: {
  staffId: string;
  jenisPeriode: RapotJenisPeriode;
  periodeKey: string;
  periodeLabel: string;
  startDate: string;
  endDate: string;
  finalize: boolean;
}): Promise<void> {
  await apiPost('/api/kinerja/rapot/finalize', params);
}

// Tanggal Penting, Pengumuman, History, Notifications
export async function listTanggalPenting(all = false): Promise<TanggalPentingItem[]> {
  return apiGet(`/api/kinerja/tanggal-penting${all ? '?scope=all' : ''}`);
}

export async function saveTanggalPenting(item: Partial<TanggalPentingItem>, isNew: boolean): Promise<{ id: string }> {
  return apiPost('/api/kinerja/tanggal-penting', { item, isNew });
}

export async function deleteTanggalPenting(id: string): Promise<void> {
  await apiDelete(`/api/kinerja/tanggal-penting/${encodeURIComponent(id)}`);
}

export async function listPengumuman(all = false): Promise<PengumumanItem[]> {
  return apiGet(`/api/kinerja/pengumuman${all ? '?scope=all' : ''}`);
}

export async function savePengumuman(item: Partial<PengumumanItem>, isNew: boolean): Promise<{ id: string }> {
  return apiPost('/api/kinerja/pengumuman', { item, isNew });
}

export async function deletePengumuman(id: string): Promise<void> {
  await apiDelete(`/api/kinerja/pengumuman/${encodeURIComponent(id)}`);
}

export async function listKinerjaHistory(all = false): Promise<KinerjaHistoryItem[]> {
  return apiGet(`/api/kinerja/history${all ? '?scope=all' : ''}`);
}

export async function listKinerjaNotifications(): Promise<KinerjaNotificationItem[]> {
  return apiGet('/api/kinerja/notifications');
}

export async function markKinerjaNotificationRead(id?: string): Promise<void> {
  await apiPost('/api/kinerja/notifications/read', id ? { id } : {});
}

// Berita Acara
export async function listBeritaAcara(all = false): Promise<BeritaAcaraRecord[]> {
  return apiGet(`/api/kinerja/berita-acara${all ? '?scope=all' : ''}`);
}

export async function saveBeritaAcara(
  item: Partial<BeritaAcaraRecord>,
  isNew: boolean
): Promise<{ id: string }> {
  return apiPost('/api/kinerja/berita-acara', { item, isNew });
}

export async function deleteBeritaAcara(id: string): Promise<void> {
  await apiDelete(`/api/kinerja/berita-acara/${encodeURIComponent(id)}`);
}

export async function signBeritaAcara(
  id: string,
  signatureDataUrl: string
): Promise<{ ok: boolean; signedAt: string }> {
  return apiPost('/api/kinerja/berita-acara/sign', { id, signatureDataUrl });
}

export async function getEmployeeActivityFeed(): Promise<EmployeeActivityFeedItem[]> {
  return apiGet('/api/employee/activity-feed');
}

// ============================================================
// WEB PUSH NOTIFICATIONS (NO FONNTE REQUIRED)
// ============================================================

export async function getVapidPublicKey(): Promise<{ publicKey: string }> {
  return apiGet('/api/push/vapid-public-key', { noStore: true });
}

export async function getPushSubscriptionStatus(
  endpoint?: string
): Promise<{ subscribedCount: number; hasCurrentEndpoint: boolean }> {
  const qs = endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : '';
  return apiGet(`/api/push/status${qs}`, { noStore: true });
}

export async function subscribePushNotification(payload: {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
}): Promise<{ ok: boolean; subscribedCount?: number }> {
  return apiPost('/api/push/subscribe', payload);
}

export async function unsubscribePushNotification(endpoint?: string): Promise<void> {
  await apiPost('/api/push/unsubscribe', endpoint ? { endpoint } : {});
}

export async function sendTestPushNotification(endpoint?: string): Promise<{
  ok: boolean;
  sent: number;
  failed: number;
  removed: number;
  lastError?: string;
}> {
  return apiPost('/api/push/test', endpoint ? { endpoint } : {});
}

// ============================================================
// NOTIFICATION CONTROL CENTER (ADMIN)
// ============================================================

export async function getNotificationControlsAdmin(): Promise<{
  settings: NotificationControlSettings;
  scheduled: ScheduledNotificationItem[];
}> {
  return apiGet('/api/settings/notifications', { noStore: true });
}

export async function saveNotificationControlsAdmin(
  settings: NotificationControlSettings
): Promise<{ ok: boolean; settings: NotificationControlSettings }> {
  return apiPost('/api/settings/notifications', settings);
}

export async function createScheduledNotification(payload: {
  category?: string;
  title: string;
  message: string;
  targetMenu?: string;
  targetStaffIds?: string[];
  sendNow?: boolean;
  scheduledDate?: string;
  scheduledTime?: string;
  sendPush?: boolean;
  showInApp?: boolean;
}): Promise<{ ok: boolean; id?: string; immediate?: boolean }> {
  return apiPost('/api/notifications/scheduled', payload);
}

export async function processScheduledNotificationsNow(): Promise<{
  ok: boolean;
  processed: number;
  sentPushCount: number;
}> {
  return apiPost('/api/notifications/scheduled/process', {});
}

export async function deleteScheduledNotification(id: string): Promise<void> {
  await apiDelete(`/api/notifications/scheduled/${encodeURIComponent(id)}`);
}

// ============================================================
// IZIN KELUAR MA'HAD
// ============================================================

export async function listIzinKeluar(all = false): Promise<IzinKeluarRecord[]> {
  return apiGet(`/api/kinerja/izin-keluar${all ? '?scope=all' : ''}`, { noStore: true });
}

export async function submitIzinKeluar(params: {
  tanggal: string;
  keperluan: string;
  jamMulai: string;
  jamSelesai: string;
  pelimpahanTugas: string;
}): Promise<{ id: string; durasiMenit: number }> {
  return apiPost('/api/kinerja/izin-keluar', params);
}

export async function deleteIzinKeluar(id: string): Promise<void> {
  await apiDelete(`/api/kinerja/izin-keluar/${encodeURIComponent(id)}`);
}

// ============================================================
// PAYROLL PERIOD LOCKS, BACKUP/RESTORE & ATTENDANCE REMINDER
// ============================================================

export async function getPayrollLocks(): Promise<{ lockedKeys: string[] }> {
  return apiGet('/api/payroll/locks', { noStore: true });
}

export async function setPayrollLock(
  bulan: number,
  tahun: number,
  locked: boolean
): Promise<{ ok: boolean; lockedKeys: string[] }> {
  return apiPost('/api/payroll/locks', { bulan, tahun, locked });
}

export async function fetchAdminBackup(): Promise<{
  version: number;
  exportedAt: string;
  exportedBy: string;
  data: Record<string, Record<string, unknown>[]>;
}> {
  return apiGet('/api/admin/backup', { noStore: true });
}

export async function restoreAdminBackup(data: Record<string, Record<string, unknown>[]>): Promise<{
  ok: boolean;
  totalInserted: number;
  summary: Record<string, { inserted: number; skipped: number }>;
}> {
  return apiPost('/api/admin/restore', { data });
}

export async function sendAttendanceReminderNow(
  mode: 'check_in' | 'check_out' | 'both'
): Promise<{ ok: boolean; checkInCount: number; checkOutCount: number }> {
  return apiPost('/api/notifications/remind-attendance', { mode });
}
