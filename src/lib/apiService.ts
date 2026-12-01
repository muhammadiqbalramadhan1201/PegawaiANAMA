import type {
  Activity,
  ActivityAction,
  AppRelease,
  AttendancePublicSummary,
  AttendanceRecord,
  AuditLog,
  CutiRequest,
  FreelanceStudentAttendance,
  GeofenceLocation,
  IzinRequest,
  PayrollRecord,
  PayrollSignature,
  ResumeCorrection,
  SantriRecord,
  SchoolSettings,
  StaffDirectoryEntry,
  StaffProfile,
  TeachingJournal,
  WhatsAppSettings,
} from '../types/app';

// Keep session token exclusively in JS memory (never localStorage/sessionStorage)
let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  return headers;
}

export async function apiGet<T>(url: string): Promise<T> {
  const resp = await fetch(url, {
    method: 'GET',
    headers: buildHeaders(),
  });
  const payload = (await resp.json().catch(() => ({}))) as T & { error?: string };
  if (!resp.ok) {
    throw new Error(payload?.error || `Request failed (${resp.status})`);
  }
  return payload;
}

export async function apiPost<T>(url: string, body: unknown): Promise<T> {
  const resp = await fetch(url, {
    method: 'POST',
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

export async function getCurrentSession(): Promise<{
  staff: StaffProfile;
  isAdmin: boolean;
  school: SchoolSettings;
} | null> {
  if (!memoryAuthToken) return null;
  try {
    return await apiGet('/api/auth/me');
  } catch {
    setAuthToken(null);
    return null;
  }
}

export async function logoutSession(): Promise<void> {
  if (memoryAuthToken) {
    await apiPost('/api/auth/logout', {}).catch(() => undefined);
  }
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

export async function saveWhatsAppSettings(settings: Omit<WhatsAppSettings, 'id' | 'updatedAt' | 'updatedBy'>) {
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

export async function updateOwnProfile(
  _staffId: string,
  updates: { noWa: string; alamatRumah: string; pendidikanTerakhir: string }
) {
  await apiPatch('/api/staff/profile', updates);
}

// --- File Upload (Logos & Staff Documents) ---
export async function uploadStaffDocument(file: File, _folder: string): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
  if (!allowed.includes(file.type)) {
    throw new Error('Format file harus PNG, JPG, WEBP, atau PDF.');
  }
  if (file.size > 1_500_000) {
    throw new Error('Ukuran file maksimal 1,5 MB.');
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
  const res = await apiPost<{ url: string }>('/api/files', {
    fileName: file.name,
    mimeType: file.type,
    dataBase64,
  });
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

export async function submitActivityAction(params: {
  activityId: string;
  staffId?: string;
  nama?: string;
  tipeAksi: 'TTD' | 'IZIN';
  alasanIzin?: string;
  signatureDataUrl?: string;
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

export async function saveTeachingJournal(
  journal: Omit<TeachingJournal, 'createdAt' | 'updatedAt'>,
  isNew: boolean
) {
  await apiPost('/api/journals', { journal, isNew });
}

export async function deleteTeachingJournal(journalId: string) {
  await apiDelete(`/api/journals/${encodeURIComponent(journalId)}`);
}

// --- Santri & Freelance Student Attendance ---
export async function listSantri(): Promise<SantriRecord[]> {
  return apiGet('/api/santri');
}

export async function saveSantri(santri: Omit<SantriRecord, 'createdAt' | 'updatedAt'>, isNew: boolean) {
  await apiPost('/api/santri', { santri, isNew });
}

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
