import type { DbAdapter } from './db';
import type {
  BeritaAcaraRecord,
  DayKey,
  IzinKeluarRecord,
  KinerjaAccessEntry,
  KinerjaHistoryItem,
  KinerjaModuleConfig,
  KinerjaNotificationItem,
  KinerjaPeriod,
  KinerjaPeriodComputedStatus,
  KinerjaPeriodModule,
  KinerjaSubmenuKey,
  KontrolKerjaFrekuensi,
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
  StaffProfile,
  TanggalPentingItem,
  WeeklySchedule,
  WorkflowStatus,
} from '../types/app';
import { createDefaultSchedule, formatTanggalID, generateId, getEffectiveStatusMasuk, normalizeSafeDocUrl, sanitizeId, sanitizeSafeUrl } from '../lib/utils';
import {
  findActiveHolidayForStaff,
  getKontrolPeriodKeyForTemplate,
  isKontrolScheduledForDate,
} from '../lib/kontrolSchedule';
import { computeKontrolCompletion, getTemplateKpiIds, parseKpiIdsValue, parseKontrolTemplateChecklist, serializeKpiIdsValue } from '../lib/kontrolChecklist';
import type { VapidEnv } from './webPush';
import {
  dispatchNotificationEvent,
  getNotificationControls,
  processDueScheduledNotifications,
} from './notificationControl';

const DEFAULT_MODULES: { modul: KinerjaSubmenuKey; label: string }[] = [
  { modul: 'jurnal_mengajar', label: 'Jurnal Mengajar' },
  { modul: 'kontrol_kerja', label: 'Kontrol Kerja' },
  { modul: 'kpi', label: 'KPI' },
  { modul: 'program_kerja', label: 'Program Kerja' },
  { modul: 'lpj', label: 'LPJ' },
  { modul: 'rapot_kinerja', label: 'Rapot Kinerja' },
];

function jsonRes(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function errRes(error: string, status = 400): Response {
  return jsonRes({ error }, status);
}

async function readJsonBody<T = Record<string, unknown>>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    return {} as T;
  }
}

function safeParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getJakartaNowInfo() {
  const now = new Date();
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
    isoNow: now.toISOString(),
    isoDate,
    formattedDate,
    hhmm,
    dayKey: dayMap[wd] || 'senin',
  };
}

function diffDaysUtc(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 0;
  const f = Date.UTC(fy, fm - 1, fd);
  const t = Date.UTC(ty, tm - 1, td);
  return Math.floor((t - f) / (1000 * 60 * 60 * 24));
}

export function computePeriodStatusForStaff(
  period: KinerjaPeriod,
  staffId: string,
  nowInfo: { isoDate: string; hhmm: string }
): { status: KinerjaPeriodComputedStatus; sisaHari: number; isOpen: boolean } {
  const sisaHari = diffDaysUtc(nowInfo.isoDate, period.tanggalAkhir);
  if (period.reopenedStaffIds.includes(staffId)) {
    return { status: 'Sedang Dibuka', sisaHari: Math.max(0, sisaHari), isOpen: true };
  }
  if (period.statusOverride === 'DITUTUP') {
    return { status: 'Ditutup', sisaHari, isOpen: false };
  }
  if (period.statusOverride === 'DIBUKA') {
    return {
      status: sisaHari >= 0 && sisaHari <= 2 ? 'Hampir Ditutup' : 'Sedang Dibuka',
      sisaHari,
      isOpen: true,
    };
  }
  const jamMulai = period.jamMulai || '00:00';
  const jamAkhir = period.batasWaktuJam || '23:59';
  if (nowInfo.isoDate < period.tanggalMulai || (nowInfo.isoDate === period.tanggalMulai && nowInfo.hhmm < jamMulai)) {
    return { status: 'Belum Dibuka', sisaHari, isOpen: false };
  }
  if (nowInfo.isoDate > period.tanggalAkhir || (nowInfo.isoDate === period.tanggalAkhir && nowInfo.hhmm > jamAkhir)) {
    return { status: 'Ditutup', sisaHari, isOpen: false };
  }
  if (sisaHari <= 2) {
    return { status: 'Hampir Ditutup', sisaHari, isOpen: true };
  }
  return { status: 'Sedang Dibuka', sisaHari, isOpen: true };
}

function mapPeriodRow(row: Record<string, unknown>, staffId: string, nowInfo: { isoDate: string; hhmm: string }): KinerjaPeriod {
  const p: KinerjaPeriod = {
    id: String(row.id),
    namaPeriode: String(row.namaPeriode || ''),
    modul: safeParse<string[]>(row.modulJson, []).filter(
      (m): m is KinerjaPeriodModule => m === 'kpi' || m === 'program_kerja' || m === 'lpj'
    ),
    targetStaffIds: safeParse<string[]>(row.targetStaffIdsJson, []),
    tanggalMulai: String(row.tanggalMulai || ''),
    jamMulai: String(row.jamMulai || '00:00'),
    tanggalAkhir: String(row.tanggalAkhir || ''),
    batasWaktuJam: String(row.batasWaktuJam || '23:59'),
    statusOverride: (row.statusOverride as KinerjaPeriod['statusOverride']) || 'AUTO',
    reopenedStaffIds: safeParse<string[]>(row.reopenedStaffIdsJson, []),
    keterangan: String(row.keterangan || ''),
    createdAt: String(row.createdAt || ''),
    updatedAt: String(row.updatedAt || ''),
    createdBy: String(row.createdBy || ''),
  };
  const comp = computePeriodStatusForStaff(p, staffId, nowInfo);
  p.computedStatus = comp.status;
  p.sisaHari = comp.sisaHari;
  return p;
}

function mapTemplateRow(row: Record<string, unknown>): KontrolKerjaTemplate {
  const kpiIds = parseKpiIdsValue(row.kpiId);
  return {
    id: String(row.id),
    nama: String(row.nama || ''),
    deskripsi: String(row.deskripsi || ''),
    checklist: safeParse<string[]>(row.checklistJson, []),
    assignedStaffIds: safeParse<string[]>(row.assignedStaffIdsJson, []),
    frekuensi: (row.frekuensi as KontrolKerjaFrekuensi) || 'Harian',
    hariPelaksanaan: safeParse<string[]>(row.hariPelaksanaanJson, []),
    tanggalKhususMulai: String(row.tanggalKhususMulai || ''),
    tanggalKhususAkhir: String(row.tanggalKhususAkhir || ''),
    jamMulai: String(row.jamMulai || '07:00'),
    jamAkhir: String(row.jamAkhir || '21:00'),
    wajibCatatan: Boolean(row.wajibCatatan),
    wajibDokumentasi: Boolean(row.wajibDokumentasi),
    kpiId: kpiIds[0] || '',
    kpiIds,
    programKerjaId: String(row.programKerjaId || ''),
    statusAktif: row.statusAktif === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
    createdAt: String(row.createdAt || ''),
    updatedAt: String(row.updatedAt || ''),
    createdBy: String(row.createdBy || ''),
  };
}

function mapLogRow(row: Record<string, unknown>): KontrolKerjaLog {
  const rawStatus = String(row.status || '');
  const status: KontrolKerjaLog['status'] =
    rawStatus === 'Selesai'
      ? 'Selesai'
      : rawStatus === 'Draft'
      ? 'Draft'
      : rawStatus === 'Belum Selesai'
      ? 'Belum Selesai'
      : 'Sudah Diisi';
  return {
    id: String(row.id),
    templateId: String(row.templateId || ''),
    staffId: String(row.staffId || ''),
    staffNama: String(row.staffNama || ''),
    tanggal: String(row.tanggal || ''),
    periodKey: String(row.periodKey || ''),
    checkedItems: safeParse<boolean[]>(row.checkedItemsJson, []),
    itemValues: safeParse<Array<number | null>>(row.itemValuesJson, []),
    itemNotes: safeParse<string[]>(row.itemNotesJson, []),
    subItemChecks: safeParse<boolean[][]>(row.subItemChecksJson, []),
    totalItems: Number(row.totalItems || 0),
    completedItems: Number(row.completedItems || 0),
    persentase: Number(row.persentase || 0),
    catatan: String(row.catatan || ''),
    dokumentasiUrl: String(row.dokumentasiUrl || ''),
    status,
    isTerlambat: Boolean(row.isTerlambat),
    submittedAt: String(row.submittedAt || ''),
    createdAt: String(row.createdAt || ''),
    updatedAt: String(row.updatedAt || ''),
  };
}

function mapKpiRow(row: Record<string, unknown>): KpiRecord {
  return {
    id: String(row.id),
    nomorKpi: Number(row.nomorKpi || 0),
    namaKpi: String(row.namaKpi || ''),
    sasaran: String(row.sasaran || ''),
    indikator: String(row.indikator || ''),
    targetNilai: String(row.targetNilai || ''),
    satuanTarget: String(row.satuanTarget || '%'),
    bobot: Number(row.bobot || 0),
    periodePenilaian: String(row.periodePenilaian || ''),
    periodId: String(row.periodId || ''),
    staffId: String(row.staffId || ''),
    staffNama: String(row.staffNama || ''),
    penilaiId: String(row.penilaiId || ''),
    penilaiNama: String(row.penilaiNama || ''),
    petunjukPengisian: String(row.petunjukPengisian || ''),
    statusAktif: row.statusAktif === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
    realisasi: String(row.realisasi || ''),
    catatanPegawai: String(row.catatanPegawai || ''),
    dokumentasiUrl: String(row.dokumentasiUrl || ''),
    submittedAt: String(row.submittedAt || ''),
    statusPenilaian: (row.statusPenilaian as KpiStatusPenilaian) || 'Belum dinilai',
    skor: row.skor === null || row.skor === undefined ? null : Number(row.skor),
    nilaiTertimbang: Number(row.nilaiTertimbang || 0),
    catatanPenilai: String(row.catatanPenilai || ''),
    evaluatedAt: String(row.evaluatedAt || ''),
    evaluatedById: String(row.evaluatedById || ''),
    evaluatedByName: String(row.evaluatedByName || ''),
    createdAt: String(row.createdAt || ''),
    updatedAt: String(row.updatedAt || ''),
    createdBy: String(row.createdBy || ''),
  };
}

function mapProgramRow(row: Record<string, unknown>): ProgramKerjaRecord {
  return {
    id: String(row.id),
    staffId: String(row.staffId || ''),
    staffNama: String(row.staffNama || ''),
    staffJabatan: String(row.staffJabatan || ''),
    periodId: String(row.periodId || ''),
    periodeLabel: String(row.periodeLabel || ''),
    namaProgram: String(row.namaProgram || ''),
    kpiId: String(row.kpiId || ''),
    kpiNama: String(row.kpiNama || ''),
    tujuanProgram: String(row.tujuanProgram || ''),
    waktuPelaksanaan: String(row.waktuPelaksanaan || ''),
    targetProgram: String(row.targetProgram || ''),
    sasaranProgram: String(row.sasaranProgram || ''),
    keteranganTambahan: String(row.keteranganTambahan || ''),
    status: (row.status as WorkflowStatus) || 'Draft',
    catatanAdmin: String(row.catatanAdmin || ''),
    submittedAt: String(row.submittedAt || ''),
    reviewedBy: String(row.reviewedBy || ''),
    reviewedAt: String(row.reviewedAt || ''),
    createdAt: String(row.createdAt || ''),
    updatedAt: String(row.updatedAt || ''),
  };
}

function mapLpjRow(row: Record<string, unknown>): LpjRecord {
  return {
    id: String(row.id),
    staffId: String(row.staffId || ''),
    staffNama: String(row.staffNama || ''),
    staffJabatan: String(row.staffJabatan || ''),
    periodId: String(row.periodId || ''),
    periodeLabel: String(row.periodeLabel || ''),
    jenisLpj: row.jenisLpj === 'PROGRAM_KERJA' ? 'PROGRAM_KERJA' : 'MANDIRI',
    programKerjaId: String(row.programKerjaId || ''),
    programKerjaNama: String(row.programKerjaNama || ''),
    programKerjaTujuan: String(row.programKerjaTujuan || ''),
    programKerjaWaktu: String(row.programKerjaWaktu || ''),
    targetDirencanakan: String(row.targetDirencanakan || ''),
    namaKegiatan: String(row.namaKegiatan || ''),
    ringkasanPelaksanaan: String(row.ringkasanPelaksanaan || ''),
    realisasiTarget: String(row.realisasiTarget || ''),
    waktuPelaksanaan: String(row.waktuPelaksanaan || ''),
    kendala: String(row.kendala || ''),
    solusi: String(row.solusi || ''),
    dokumentasiUrl: String(row.dokumentasiUrl || ''),
    status: (row.status as WorkflowStatus) || 'Draft',
    catatanAdmin: String(row.catatanAdmin || ''),
    submittedAt: String(row.submittedAt || ''),
    reviewedBy: String(row.reviewedBy || ''),
    reviewedAt: String(row.reviewedAt || ''),
    createdAt: String(row.createdAt || ''),
    updatedAt: String(row.updatedAt || ''),
  };
}

function mapRapotEvalRow(row: Record<string, unknown>): RapotEvaluation {
  return {
    id: String(row.id),
    staffId: String(row.staffId || ''),
    staffNama: String(row.staffNama || ''),
    staffJabatan: String(row.staffJabatan || ''),
    staffUnitKerja: String(row.staffUnitKerja || ''),
    jenisPeriode: (row.jenisPeriode as RapotJenisPeriode) || 'Bulanan',
    periodeKey: String(row.periodeKey || ''),
    periodeLabel: String(row.periodeLabel || ''),
    startDate: String(row.startDate || ''),
    endDate: String(row.endDate || ''),
    kelebihan: String(row.kelebihan || ''),
    perluDitingkatkan: String(row.perluDitingkatkan || ''),
    catatanEvaluator: String(row.catatanEvaluator || ''),
    rekomendasi: String(row.rekomendasi || ''),
    statusEvaluasi: (row.statusEvaluasi as RapotEvaluation['statusEvaluasi']) || 'Draft',
    isFinalized: Boolean(row.isFinalized),
    finalizedAt: String(row.finalizedAt || ''),
    finalizedBy: String(row.finalizedBy || ''),
    evaluatorId: String(row.evaluatorId || ''),
    evaluatorName: String(row.evaluatorName || ''),
    createdAt: String(row.createdAt || ''),
    updatedAt: String(row.updatedAt || ''),
  };
}

function mapBeritaAcaraRow(row: Record<string, unknown>): BeritaAcaraRecord {
  return {
    id: String(row.id),
    staffId: String(row.staffId || ''),
    staffNama: String(row.staffNama || ''),
    staffJabatan: String(row.staffJabatan || ''),
    tanggal: String(row.tanggal || ''),
    kegiatan: String(row.kegiatan || ''),
    keterangan: String(row.keterangan || ''),
    berkasUrl: normalizeSafeDocUrl(String(row.berkasUrl || '')),
    isSigned: Boolean(row.isSigned),
    signedAt: String(row.signedAt || ''),
    signatureDataUrl: String(row.signatureDataUrl || ''),
    createdBy: String(row.createdBy || ''),
    createdAt: String(row.createdAt || ''),
    updatedAt: String(row.updatedAt || ''),
  };
}

function mapAccessRow(row: Record<string, unknown>): KinerjaAccessEntry {
  return {
    staffId: String(row.staffId),
    jurnalMengajar: Boolean(row.jurnalMengajar),
    kontrolKerja: Boolean(row.kontrolKerja),
    kpi: Boolean(row.kpi),
    programKerja: Boolean(row.programKerja),
    lpj: Boolean(row.lpj),
    rapotKinerja: Boolean(row.rapotKinerja),
    verifikatorId: String(row.verifikatorId || ''),
    pelihatJurnal: Boolean(row.pelihatJurnal),
    pelihatKontrol: Boolean(row.pelihatKontrol),
    pelihatKpi: Boolean(row.pelihatKpi),
    pelihatProker: Boolean(row.pelihatProker),
    pelihatLpj: Boolean(row.pelihatLpj),
    pelihatTargetStaffIds: safeParse<string[]>(row.pelihatTargetStaffIdsJson, [])
      .map((id) => String(id).trim())
      .filter(Boolean),
    izinKeluar: Boolean(row.izinKeluar),
    statusAktif: Boolean(row.statusAktif),
    catatanAdmin: String(row.catatanAdmin || ''),
    updatedAt: String(row.updatedAt || ''),
    updatedBy: String(row.updatedBy || ''),
  };
}

function mapIzinKeluarRow(row: Record<string, unknown>): IzinKeluarRecord {
  return {
    id: String(row.id),
    staffId: String(row.staffId || ''),
    staffNama: String(row.staffNama || ''),
    staffJabatan: String(row.staffJabatan || ''),
    tanggal: String(row.tanggal || ''),
    keperluan: String(row.keperluan || ''),
    jamMulai: String(row.jamMulai || ''),
    jamSelesai: String(row.jamSelesai || ''),
    durasiMenit: Number(row.durasiMenit || 0),
    pelimpahanTugas: String(row.pelimpahanTugas || ''),
    createdAt: String(row.createdAt || ''),
    updatedAt: String(row.updatedAt || ''),
  };
}

function defaultAccessForStaff(staffId: string): KinerjaAccessEntry {
  return {
    staffId,
    jurnalMengajar: true,
    kontrolKerja: true,
    kpi: true,
    programKerja: true,
    lpj: true,
    rapotKinerja: true,
    verifikatorId: '',
    pelihatJurnal: false,
    pelihatKontrol: false,
    pelihatKpi: false,
    pelihatProker: false,
    pelihatLpj: false,
    pelihatTargetStaffIds: [],
    izinKeluar: false,
    statusAktif: true,
    catatanAdmin: '',
  };
}

const PELIHAT_COL_MAP = {
  jurnal: 'pelihatJurnal',
  kontrol: 'pelihatKontrol',
  kpi: 'pelihatKpi',
  proker: 'pelihatProker',
  lpj: 'pelihatLpj',
} as const;

async function getPelihatPermission(
  db: DbAdapter,
  staffId: string,
  mod: keyof typeof PELIHAT_COL_MAP
): Promise<{ allowed: boolean; targetStaffIds: string[] }> {
  const col = PELIHAT_COL_MAP[mod];
  const row = await db
    .prepare(`SELECT statusAktif, ${col} AS allowed, pelihatTargetStaffIdsJson FROM kinerjaAccess WHERE staffId = ? LIMIT 1`)
    .bind(staffId)
    .first<{ statusAktif: number; allowed: number; pelihatTargetStaffIdsJson?: string }>();
  if (!row || !row.statusAktif || !row.allowed) {
    return { allowed: false, targetStaffIds: [] };
  }
  const targetStaffIds = safeParse<string[]>(row.pelihatTargetStaffIdsJson, [])
    .map((id) => String(id).trim())
    .filter(Boolean);
  return { allowed: true, targetStaffIds };
}

async function getVerifikatorTargetStaffIds(db: DbAdapter, verifikatorStaffId: string): Promise<Set<string>> {
  const rows = await db
    .prepare('SELECT staffId FROM kinerjaAccess WHERE verifikatorId = ? AND statusAktif = 1')
    .bind(verifikatorStaffId)
    .all<{ staffId: string }>();
  return new Set(rows.results.map((r) => r.staffId).filter((sid) => sid !== verifikatorStaffId));
}

async function ensureModuleConfigs(db: DbAdapter): Promise<KinerjaModuleConfig[]> {
  const res = await db.prepare('SELECT * FROM kinerjaModuleConfig').all<Record<string, unknown>>();
  const map = new Map<string, KinerjaModuleConfig>();
  for (const r of res.results) {
    map.set(String(r.modul), {
      modul: r.modul as KinerjaSubmenuKey,
      label: String(r.label),
      isActive: Boolean(r.isActive),
      periodeDefault: String(r.periodeDefault || ''),
      batasWaktuDefault: String(r.batasWaktuDefault || ''),
      verifikatorDefaultId: String(r.verifikatorDefaultId || ''),
      updatedAt: String(r.updatedAt || ''),
      updatedBy: String(r.updatedBy || ''),
    });
  }
  const nowIso = new Date().toISOString();
  const missing: KinerjaModuleConfig[] = [];
  for (const d of DEFAULT_MODULES) {
    if (!map.has(d.modul)) {
      const cfg: KinerjaModuleConfig = {
        modul: d.modul,
        label: d.label,
        isActive: true,
        periodeDefault: '',
        batasWaktuDefault: '',
        verifikatorDefaultId: '',
        updatedAt: nowIso,
        updatedBy: 'system',
      };
      missing.push(cfg);
      map.set(d.modul, cfg);
    }
  }
  if (missing.length > 0) {
    await db.batch(
      missing.map((m) =>
        db
          .prepare(
            'INSERT OR IGNORE INTO kinerjaModuleConfig (modul, label, isActive, periodeDefault, batasWaktuDefault, verifikatorDefaultId, updatedAt, updatedBy) VALUES (?, ?, 1, ?, ?, ?, ?, ?)'
          )
          .bind(m.modul, m.label, m.periodeDefault, m.batasWaktuDefault, m.verifikatorDefaultId, nowIso, 'system')
      )
    );
  }
  return DEFAULT_MODULES.map((d) => map.get(d.modul)!);
}

async function addKinerjaHistory(
  db: DbAdapter,
  params: {
    entityType: string;
    entityId: string;
    staffId: string;
    actor: StaffProfile;
    action: string;
    fromStatus?: string;
    toStatus?: string;
    note?: string;
  }
) {
  await db
    .prepare(
      'INSERT INTO kinerjaHistory (id, entityType, entityId, staffId, actorId, actorName, action, fromStatus, toStatus, note, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(
      generateId('khist'),
      params.entityType,
      params.entityId,
      params.staffId,
      params.actor.id,
      params.actor.namaLengkap,
      params.action,
      params.fromStatus || '',
      params.toStatus || '',
      String(params.note || '').slice(0, 400),
      new Date().toISOString()
    )
    .run();
}

async function addKinerjaNotification(
  db: DbAdapter,
  params: {
    staffId: string;
    title: string;
    message: string;
    type: string;
    targetMenu?: string;
  }
) {
  await db
    .prepare(
      'INSERT INTO kinerjaNotifications (id, staffId, title, message, type, targetMenu, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
    )
    .bind(
      generateId('knotif'),
      params.staffId,
      params.title.slice(0, 120),
      params.message.slice(0, 400),
      params.type,
      params.targetMenu || 'kinerja',
      new Date().toISOString()
    )
    .run();
}

async function checkOpenPeriodForModule(
  db: DbAdapter,
  modul: KinerjaPeriodModule,
  staffId: string,
  periodId?: string
): Promise<{ ok: boolean; period?: KinerjaPeriod; message?: string }> {
  const nowInfo = getJakartaNowInfo();
  const res = await db.prepare('SELECT * FROM kinerjaPeriods ORDER BY tanggalMulai DESC').all<Record<string, unknown>>();
  const allPeriods = res.results.map((r) => mapPeriodRow(r, staffId, nowInfo));
  const matching = allPeriods.filter(
    (p) =>
      p.modul.includes(modul) &&
      (p.targetStaffIds.length === 0 || p.targetStaffIds.includes(staffId)) &&
      (!periodId || p.id === periodId)
  );
  if (matching.length === 0) {
    return {
      ok: false,
      message: 'Periode pengisian belum dibuka oleh Administrator untuk modul ini.',
    };
  }
  const openOne = matching.find((p) => computePeriodStatusForStaff(p, staffId, nowInfo).isOpen);
  if (!openOne) {
    return {
      ok: false,
      period: matching[0],
      message: `Periode "${matching[0].namaPeriode}" berstatus ${matching[0].computedStatus}. Pengisian atau perubahan data tidak diizinkan kecuali Admin membuka akses revisi.`,
    };
  }
  return { ok: true, period: openOne };
}

export async function handleKinerjaApiRequest(
  request: Request,
  db: DbAdapter,
  currentStaff: StaffProfile,
  isAdmin: boolean,
  path: string,
  method: string,
  url: URL,
  env: VapidEnv = {}
): Promise<Response | null> {
  const nowInfo = getJakartaNowInfo();

  // ==========================================================
  // 1. MODULE ACCESS & CONFIG
  // ==========================================================
  if (method === 'GET' && path === '/api/kinerja/access/me') {
    const [modules, row, penilaiRow, verifTargets] = await Promise.all([
      ensureModuleConfigs(db),
      db.prepare('SELECT * FROM kinerjaAccess WHERE staffId = ? LIMIT 1').bind(currentStaff.id).first<Record<string, unknown>>(),
      db
        .prepare("SELECT COUNT(*) AS cnt FROM kpis WHERE penilaiId = ? AND staffId != ? AND statusAktif = 'Aktif'")
        .bind(currentStaff.id, currentStaff.id)
        .first<{ cnt: number }>(),
      getVerifikatorTargetStaffIds(db, currentStaff.id),
    ]);
    const access = row ? mapAccessRow(row) : defaultAccessForStaff(currentStaff.id);
    const modMap = new Map(modules.map((m) => [m.modul, m]));
    const effective: KinerjaAccessEntry = {
      ...access,
      jurnalMengajar: access.statusAktif && access.jurnalMengajar && Boolean(modMap.get('jurnal_mengajar')?.isActive ?? true),
      kontrolKerja: access.statusAktif && access.kontrolKerja && Boolean(modMap.get('kontrol_kerja')?.isActive ?? true),
      kpi: access.statusAktif && access.kpi && Boolean(modMap.get('kpi')?.isActive ?? true),
      programKerja: access.statusAktif && access.programKerja && Boolean(modMap.get('program_kerja')?.isActive ?? true),
      lpj: access.statusAktif && access.lpj && Boolean(modMap.get('lpj')?.isActive ?? true),
      rapotKinerja: access.statusAktif && access.rapotKinerja && Boolean(modMap.get('rapot_kinerja')?.isActive ?? true),
      pelihatJurnal: access.statusAktif && Boolean(access.pelihatJurnal),
      pelihatKontrol: access.statusAktif && Boolean(access.pelihatKontrol),
      pelihatKpi: access.statusAktif && Boolean(access.pelihatKpi),
      pelihatProker: access.statusAktif && Boolean(access.pelihatProker),
      pelihatLpj: access.statusAktif && Boolean(access.pelihatLpj),
      pelihatTargetStaffIds: access.statusAktif ? (access.pelihatTargetStaffIds || []) : [],
      izinKeluar: access.statusAktif && Boolean(access.izinKeluar),
    };
    return jsonRes({
      access: effective,
      modules,
      isPenilai: access.statusAktif && (Number(penilaiRow?.cnt || 0) > 0 || verifTargets.size > 0),
    });
  }

  if (method === 'GET' && path === '/api/kinerja/access') {
    if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
    const [modules, rows] = await Promise.all([
      ensureModuleConfigs(db),
      db.prepare('SELECT * FROM kinerjaAccess').all<Record<string, unknown>>(),
    ]);
    return jsonRes({
      modules,
      entries: rows.results.map(mapAccessRow),
    });
  }

  if (method === 'POST' && path === '/api/kinerja/access') {
    if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
    const body = await readJsonBody<{ entries?: KinerjaAccessEntry[] }>(request);
    const entries = Array.isArray(body.entries) ? body.entries : [];
    if (entries.length === 0) return errRes('Data pengaturan akses kosong.');
    const existingRes = await db.prepare('SELECT * FROM kinerjaAccess').all<Record<string, unknown>>();
    const prevMap = new Map<string, KinerjaAccessEntry>();
    for (const r of existingRes.results) {
      const mapped = mapAccessRow(r);
      prevMap.set(mapped.staffId, mapped);
    }

    const nowIso = new Date().toISOString();
    await db.batch(
      entries.map((e) => {
        const pelihatTargetIds = Array.isArray(e.pelihatTargetStaffIds)
          ? Array.from(new Set(e.pelihatTargetStaffIds.map((sid) => sanitizeId(String(sid))).filter(Boolean)))
          : [];
        return db
          .prepare(
            `INSERT OR REPLACE INTO kinerjaAccess (
              staffId, jurnalMengajar, kontrolKerja, kpi, programKerja, lpj, rab, rapotKinerja,
              verifikatorId, pelihatJurnal, pelihatKontrol, pelihatKpi, pelihatProker, pelihatLpj, pelihatRab,
              pelihatTargetStaffIdsJson, izinKeluar, statusAktif, catatanAdmin, updatedAt, updatedBy
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            sanitizeId(e.staffId),
            e.jurnalMengajar ? 1 : 0,
            e.kontrolKerja ? 1 : 0,
            e.kpi ? 1 : 0,
            e.programKerja ? 1 : 0,
            e.lpj ? 1 : 0,
            0,
            e.rapotKinerja ? 1 : 0,
            String(e.verifikatorId || ''),
            e.pelihatJurnal ? 1 : 0,
            e.pelihatKontrol ? 1 : 0,
            e.pelihatKpi ? 1 : 0,
            e.pelihatProker ? 1 : 0,
            e.pelihatLpj ? 1 : 0,
            0,
            JSON.stringify(pelihatTargetIds),
            e.izinKeluar ? 1 : 0,
            e.statusAktif !== false ? 1 : 0,
            String(e.catatanAdmin || '').slice(0, 300),
            nowIso,
            currentStaff.id
          );
      })
    );

    const newVerifTargets = new Set<string>();
    for (const e of entries) {
      const sid = sanitizeId(e.staffId);
      if (!sid) continue;
      const prev = prevMap.get(sid) || defaultAccessForStaff(sid);
      const isNowActive = e.statusAktif !== false;
      if (!isNowActive) continue;

      if (e.kontrolKerja && (!prev.statusAktif || !prev.kontrolKerja)) {
        await dispatchNotificationEvent(db, env, {
          category: 'tugas_kinerja',
          staffIds: [sid],
          title: 'Akses Kontrol Kerja Diaktifkan',
          message: 'Administrator mengaktifkan akses modul Kontrol Kerja untuk akun Anda.',
          type: 'INFO',
          targetMenu: 'kontrol_kerja',
          tag: `access-kk-${sid}`,
          createdBy: currentStaff.id,
        }).catch(() => {});
      }

      const newlyEnabled: { key: string; label: string }[] = [];
      if (e.kpi && (!prev.statusAktif || !prev.kpi)) newlyEnabled.push({ key: 'kpi', label: 'KPI' });
      if (e.programKerja && (!prev.statusAktif || !prev.programKerja)) newlyEnabled.push({ key: 'program_kerja', label: 'Program Kerja' });
      if (e.lpj && (!prev.statusAktif || !prev.lpj)) newlyEnabled.push({ key: 'lpj', label: 'LPJ' });
      if (e.rapotKinerja && (!prev.statusAktif || !prev.rapotKinerja)) newlyEnabled.push({ key: 'rapot_kinerja', label: 'Rapot Kinerja' });

      if (newlyEnabled.length > 0) {
        await dispatchNotificationEvent(db, env, {
          category: 'tugas_kinerja',
          staffIds: [sid],
          title: 'Akses Menu Kinerja Diaktifkan',
          message: `Administrator mengaktifkan modul ${newlyEnabled.map((m) => m.label).join(', ')} untuk akun Anda.`,
          type: 'INFO',
          targetMenu: newlyEnabled.length === 1 ? newlyEnabled[0].key : 'kinerja',
          tag: `access-kinerja-${sid}`,
          createdBy: currentStaff.id,
        }).catch(() => {});
      }

      const nextVerif = String(e.verifikatorId || '').trim();
      if (nextVerif && nextVerif !== 'ADMIN' && nextVerif !== sid && prev.verifikatorId !== nextVerif) {
        newVerifTargets.add(sanitizeId(nextVerif));
      }
    }

    if (newVerifTargets.size > 0) {
      await dispatchNotificationEvent(db, env, {
        category: 'tugas_kinerja',
        staffIds: Array.from(newVerifTargets),
        title: 'Penunjukan Verifikator KPI',
        message: 'Administrator menunjuk Anda sebagai Verifikator / Penilai KPI pegawai pada menu Kepala Unit.',
        type: 'INFO',
        targetMenu: 'penilaian_kpi',
        tag: `access-verif-${Date.now()}`,
        createdBy: currentStaff.id,
      }).catch(() => {});
    }

    return jsonRes({ ok: true, count: entries.length });
  }

  if (method === 'POST' && path === '/api/kinerja/module-config') {
    if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
    const body = await readJsonBody<{ configs?: KinerjaModuleConfig[] }>(request);
    const configs = Array.isArray(body.configs) ? body.configs : [];
    const nowIso = new Date().toISOString();
    await db.batch(
      configs.map((c) =>
        db
          .prepare(
            `INSERT OR REPLACE INTO kinerjaModuleConfig (
              modul, label, isActive, periodeDefault, batasWaktuDefault, verifikatorDefaultId, updatedAt, updatedBy
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            c.modul,
            String(c.label || c.modul),
            c.isActive ? 1 : 0,
            String(c.periodeDefault || '').slice(0, 100),
            String(c.batasWaktuDefault || '').slice(0, 50),
            String(c.verifikatorDefaultId || ''),
            nowIso,
            currentStaff.id
          )
      )
    );
    return jsonRes({ ok: true });
  }

  // ==========================================================
  // 2. PERIODE PENGISIAN KINERJA (H)
  // ==========================================================
  if (method === 'GET' && path === '/api/kinerja/periods') {
    const res = await db.prepare('SELECT * FROM kinerjaPeriods ORDER BY tanggalMulai DESC').all<Record<string, unknown>>();
    const list = res.results.map((r) => mapPeriodRow(r, currentStaff.id, nowInfo));
    if (isAdmin && url.searchParams.get('scope') === 'all') {
      return jsonRes(list);
    }
    return jsonRes(list.filter((p) => p.targetStaffIds.length === 0 || p.targetStaffIds.includes(currentStaff.id)));
  }

  if (method === 'POST' && path === '/api/kinerja/periods') {
    if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
    const body = await readJsonBody<{ period?: Partial<KinerjaPeriod>; isNew?: boolean }>(request);
    const p = body.period || {};
    const namaPeriode = String(p.namaPeriode || '').trim();
    const tanggalMulai = String(p.tanggalMulai || '');
    const jamMulai = String(p.jamMulai || '00:00').slice(0, 5);
    const tanggalAkhir = String(p.tanggalAkhir || '');
    const batasWaktuJam = String(p.batasWaktuJam || '23:59').slice(0, 5);
    const modul = (Array.isArray(p.modul) ? p.modul : []).filter(
      (m): m is KinerjaPeriodModule => m === 'kpi' || m === 'program_kerja' || m === 'lpj'
    );

    if (!namaPeriode || !tanggalMulai || !tanggalAkhir || modul.length === 0) {
      return errRes('Nama periode, modul, tanggal mulai, dan tanggal akhir wajib diisi.');
    }
    if (tanggalAkhir < tanggalMulai) {
      return errRes('Tanggal akhir tidak boleh lebih kecil dari tanggal mulai.');
    }
    if (tanggalAkhir === tanggalMulai && batasWaktuJam < jamMulai) {
      return errRes('Jam ditutup tidak boleh lebih awal dari jam dibuka pada tanggal yang sama.');
    }

    const id = sanitizeId(String(p.id || generateId('prd')));
    const nowIso = new Date().toISOString();
    const targetStaffIds = Array.isArray(p.targetStaffIds) ? p.targetStaffIds : [];
    const reopenedStaffIds = Array.isArray(p.reopenedStaffIds) ? p.reopenedStaffIds : [];

    if (body.isNew) {
      await db
        .prepare(
          `INSERT INTO kinerjaPeriods (
            id, namaPeriode, modulJson, targetStaffIdsJson, tanggalMulai, jamMulai, tanggalAkhir, batasWaktuJam,
            statusOverride, reopenedStaffIdsJson, keterangan, createdAt, updatedAt, createdBy
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          namaPeriode.slice(0, 140),
          JSON.stringify(modul),
          JSON.stringify(targetStaffIds),
          tanggalMulai,
          jamMulai,
          tanggalAkhir,
          batasWaktuJam,
          p.statusOverride || 'AUTO',
          JSON.stringify(reopenedStaffIds),
          String(p.keterangan || '').slice(0, 400),
          nowIso,
          nowIso,
          currentStaff.id
        )
        .run();

      const staffRows =
        targetStaffIds.length > 0
          ? targetStaffIds
          : (await db.prepare("SELECT id FROM staff WHERE statusPegawai = 'Aktif'").all<{ id: string }>()).results.map((r) => r.id);

      await dispatchNotificationEvent(db, env, {
        category: 'periode_kinerja',
        staffIds: staffRows,
        title: `Periode Dibuka: ${namaPeriode}`,
        message: `Periode pengisian ${modul.join(', ').toUpperCase()} (${tanggalMulai} ${jamMulai} WIB s/d ${tanggalAkhir} ${batasWaktuJam} WIB) telah dijadwalkan.`,
        type: 'PERIOD_OPEN',
        targetMenu: modul.length === 1 ? modul[0] : 'kinerja',
        tag: `periode-${id}`,
        createdBy: currentStaff.id,
      });
    } else {
      await db
        .prepare(
          `UPDATE kinerjaPeriods SET
            namaPeriode = ?, modulJson = ?, targetStaffIdsJson = ?, tanggalMulai = ?, jamMulai = ?, tanggalAkhir = ?,
            batasWaktuJam = ?, statusOverride = ?, reopenedStaffIdsJson = ?, keterangan = ?, updatedAt = ?
           WHERE id = ?`
        )
        .bind(
          namaPeriode.slice(0, 140),
          JSON.stringify(modul),
          JSON.stringify(targetStaffIds),
          tanggalMulai,
          jamMulai,
          tanggalAkhir,
          batasWaktuJam,
          p.statusOverride || 'AUTO',
          JSON.stringify(reopenedStaffIds),
          String(p.keterangan || '').slice(0, 400),
          nowIso,
          id
        )
        .run();

      const nextOverride = p.statusOverride || 'AUTO';
      if (nextOverride !== 'DITUTUP') {
        const tempPeriod: KinerjaPeriod = {
          id,
          namaPeriode,
          modul,
          targetStaffIds,
          tanggalMulai,
          jamMulai,
          tanggalAkhir,
          batasWaktuJam,
          statusOverride: nextOverride,
          reopenedStaffIds,
          keterangan: String(p.keterangan || ''),
        };
        const compStatus = computePeriodStatusForStaff(tempPeriod, '', nowInfo);
        if (nextOverride === 'DIBUKA' || compStatus.isOpen) {
          const staffRows =
            targetStaffIds.length > 0
              ? targetStaffIds
              : (await db.prepare("SELECT id FROM staff WHERE statusPegawai = 'Aktif'").all<{ id: string }>()).results.map((r) => r.id);
          await dispatchNotificationEvent(db, env, {
            category: 'periode_kinerja',
            staffIds: staffRows,
            title: `Periode Dibuka: ${namaPeriode}`,
            message: `Periode pengisian ${modul.join(', ').toUpperCase()} (${tanggalMulai} ${jamMulai} WIB s/d ${tanggalAkhir} ${batasWaktuJam} WIB) sedang dibuka.`,
            type: 'PERIOD_OPEN',
            targetMenu: modul.length === 1 ? modul[0] : 'kinerja',
            tag: `periode-${id}`,
            createdBy: currentStaff.id,
          });
        }
      }
    }
    return jsonRes({ ok: true, id });
  }

  if (method === 'POST' && path.startsWith('/api/kinerja/periods/') && path.endsWith('/reopen')) {
    if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/kinerja/periods/'.length, -'/reopen'.length));
    const body = await readJsonBody<{ staffId?: string; reopen?: boolean }>(request);
    const targetStaffId = sanitizeId(String(body.staffId || ''));
    if (!targetStaffId) return errRes('Pegawai wajib dipilih.');
    const row = await db.prepare('SELECT * FROM kinerjaPeriods WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();
    if (!row) return errRes('Periode tidak ditemukan.', 404);
    const list = new Set(safeParse<string[]>(row.reopenedStaffIdsJson, []));
    if (body.reopen !== false) list.add(targetStaffId);
    else list.delete(targetStaffId);
    await db
      .prepare('UPDATE kinerjaPeriods SET reopenedStaffIdsJson = ?, updatedAt = ? WHERE id = ?')
      .bind(JSON.stringify(Array.from(list)), new Date().toISOString(), id)
      .run();
    if (body.reopen !== false) {
      const modList = safeParse<string[]>(row.modulJson, []).filter(
        (m) => m === 'kpi' || m === 'program_kerja' || m === 'lpj'
      );
      await dispatchNotificationEvent(db, env, {
        category: 'periode_kinerja',
        staffIds: [targetStaffId],
        title: 'Akses Pengisian Dibuka Kembali',
        message: `Admin membuka kembali akses pengisian ${modList.join(', ').toUpperCase()} untuk periode ${String(row.namaPeriode)}.`,
        type: 'PERIOD_OPEN',
        targetMenu: modList.length === 1 ? modList[0] : 'kinerja',
        tag: `periode-reopen-${id}-${targetStaffId}`,
        createdBy: currentStaff.id,
      });
    }
    return jsonRes({ ok: true });
  }

  if (method === 'DELETE' && path.startsWith('/api/kinerja/periods/')) {
    if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/kinerja/periods/'.length));
    await db.prepare('DELETE FROM kinerjaPeriods WHERE id = ?').bind(id).run();
    return jsonRes({ ok: true });
  }

  // ==========================================================
  // 3. KONTROL KERJA (B)
  // ==========================================================
  if (method === 'GET' && path === '/api/kinerja/kontrol-kerja/templates') {
    const scope = url.searchParams.get('scope');
    const [res, kpiMetaRes] = await Promise.all([
      db.prepare('SELECT * FROM kontrolKerjaTemplates ORDER BY createdAt DESC').all<Record<string, unknown>>(),
      db.prepare('SELECT id, nomorKpi, namaKpi, targetNilai, satuanTarget, periodePenilaian, staffId, staffNama FROM kpis').all<Record<string, unknown>>(),
    ]);
    type KpiMetaEntry = {
      id: string;
      nomorKpi?: number;
      namaKpi: string;
      targetNilai?: number;
      satuanTarget?: string;
      periodePenilaian?: string;
      staffId?: string;
      staffNama?: string;
    };
    const kpiMetaById = new Map<string, KpiMetaEntry>();
    for (const kr of kpiMetaRes.results) {
      const kid = String(kr.id || '');
      if (!kid) continue;
      kpiMetaById.set(kid, {
        id: kid,
        nomorKpi: Number(kr.nomorKpi || 0),
        namaKpi: String(kr.namaKpi || ''),
        targetNilai: Number(kr.targetNilai || 0),
        satuanTarget: String(kr.satuanTarget || ''),
        periodePenilaian: String(kr.periodePenilaian || ''),
        staffId: String(kr.staffId || ''),
        staffNama: String(kr.staffNama || ''),
      });
    }
    const applyPrimaryKpiMeta = (tpl: KontrolKerjaTemplate, km?: KpiMetaEntry) => {
      if (km) {
        tpl.kpiId = km.id;
        tpl.kpiNomor = km.nomorKpi;
        tpl.kpiNama = km.namaKpi;
        tpl.kpiTarget = km.targetNilai;
        tpl.kpiSatuanTarget = km.satuanTarget;
        tpl.kpiPeriode = km.periodePenilaian;
        tpl.kpiStaffNama = km.staffNama;
      } else {
        tpl.kpiId = '';
        tpl.kpiNomor = undefined;
        tpl.kpiNama = undefined;
        tpl.kpiTarget = undefined;
        tpl.kpiSatuanTarget = undefined;
        tpl.kpiPeriode = undefined;
        tpl.kpiStaffNama = undefined;
      }
      return tpl;
    };
    const all = res.results.map((row) => {
      const tpl = mapTemplateRow(row);
      const kpiIds = getTemplateKpiIds(tpl);
      tpl.kpiIds = kpiIds;
      const metaList = kpiIds
        .map((kid) => kpiMetaById.get(kid))
        .filter((m): m is KpiMetaEntry => Boolean(m));
      tpl.kpiMetaList = metaList;
      if (metaList[0]) {
        applyPrimaryKpiMeta(tpl, metaList[0]);
      }
      return tpl;
    });
    if (isAdmin && scope === 'all') {
      return jsonRes(all);
    }
    if (scope === 'pelihat') {
      if (isAdmin) return jsonRes(all);
      const perm = await getPelihatPermission(db, currentStaff.id, 'kontrol');
      if (!perm.allowed) {
        return errRes('Anda tidak memiliki hak akses Pelihat Kontrol Kerja.', 403);
      }
      if (perm.targetStaffIds.length === 0) return jsonRes(all);
      const allowedSet = new Set(perm.targetStaffIds);
      return jsonRes(all.filter((t) => t.assignedStaffIds.some((sid) => allowedSet.has(sid))));
    }
    if (scope === 'penilai') {
      const [kpiAllRes, verifTargets] = await Promise.all([
        db.prepare("SELECT * FROM kpis WHERE statusAktif = 'Aktif' AND staffId != ?").bind(currentStaff.id).all<Record<string, unknown>>(),
        getVerifikatorTargetStaffIds(db, currentStaff.id),
      ]);
      const penilaiKpiIds = new Set(
        kpiAllRes.results
          .map(mapKpiRow)
          .filter((k) => k.penilaiId === currentStaff.id || (verifTargets.has(k.staffId) && (!k.penilaiId || k.penilaiId === 'ADMIN')))
          .map((k) => k.id)
      );
      return jsonRes(
        all
          .filter((t) => getTemplateKpiIds(t).some((kid) => penilaiKpiIds.has(kid)))
          .map((t) => {
            const matchedMeta = (t.kpiMetaList || []).find((m) => penilaiKpiIds.has(m.id));
            return matchedMeta ? applyPrimaryKpiMeta({ ...t }, matchedMeta) : t;
          })
      );
    }
    return jsonRes(
      all
        .filter((t) => t.statusAktif === 'Aktif' && t.assignedStaffIds.includes(currentStaff.id))
        .map((t) => {
          const staffMeta = (t.kpiMetaList || []).find((m) => m.staffId === currentStaff.id);
          return applyPrimaryKpiMeta({ ...t }, staffMeta);
        })
    );
  }

  if (method === 'POST' && path === '/api/kinerja/kontrol-kerja/templates') {
    if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
    const body = await readJsonBody<{ template?: Partial<KontrolKerjaTemplate>; isNew?: boolean }>(request);
    const t = body.template || {};
    const nama = String(t.nama || '').trim();
    const checklist = Array.isArray(t.checklist) ? t.checklist.map((c) => String(c).trim()).filter(Boolean) : [];
    const assignedStaffIds = Array.isArray(t.assignedStaffIds) ? t.assignedStaffIds : [];
    if (!nama || checklist.length === 0 || assignedStaffIds.length === 0) {
      return errRes('Nama kontrol kerja, daftar checklist, dan pegawai penanggung jawab wajib diisi.');
    }
    const id = sanitizeId(String(t.id || generateId('kkt')));
    const rawKpiIds = Array.isArray(t.kpiIds)
      ? t.kpiIds.map((x) => sanitizeId(String(x || ''))).filter(Boolean)
      : parseKpiIdsValue(String(t.kpiId || '')).map((x) => sanitizeId(x)).filter(Boolean);
    const storedKpiId = serializeKpiIdsValue(rawKpiIds);
    const nowIso = new Date().toISOString();
    if (body.isNew) {
      await db
        .prepare(
          `INSERT INTO kontrolKerjaTemplates (
            id, nama, deskripsi, checklistJson, assignedStaffIdsJson, frekuensi, hariPelaksanaanJson,
            tanggalKhususMulai, tanggalKhususAkhir, jamMulai, jamAkhir, wajibCatatan, wajibDokumentasi,
            kpiId, programKerjaId, statusAktif, createdAt, updatedAt, createdBy
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          nama.slice(0, 140),
          String(t.deskripsi || '').slice(0, 500),
          JSON.stringify(checklist),
          JSON.stringify(assignedStaffIds),
          t.frekuensi || 'Harian',
          JSON.stringify(Array.isArray(t.hariPelaksanaan) ? t.hariPelaksanaan : []),
          String(t.tanggalKhususMulai || ''),
          String(t.tanggalKhususAkhir || ''),
          String(t.jamMulai || '07:00'),
          String(t.jamAkhir || '21:00'),
          t.wajibCatatan ? 1 : 0,
          t.wajibDokumentasi ? 1 : 0,
          storedKpiId,
          String(t.programKerjaId || ''),
          t.statusAktif === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
          nowIso,
          nowIso,
          currentStaff.id
        )
        .run();
    } else {
      await db
        .prepare(
          `UPDATE kontrolKerjaTemplates SET
            nama = ?, deskripsi = ?, checklistJson = ?, assignedStaffIdsJson = ?, frekuensi = ?,
            hariPelaksanaanJson = ?, tanggalKhususMulai = ?, tanggalKhususAkhir = ?, jamMulai = ?, jamAkhir = ?,
            wajibCatatan = ?, wajibDokumentasi = ?, kpiId = ?, programKerjaId = ?, statusAktif = ?, updatedAt = ?
           WHERE id = ?`
        )
        .bind(
          nama.slice(0, 140),
          String(t.deskripsi || '').slice(0, 500),
          JSON.stringify(checklist),
          JSON.stringify(assignedStaffIds),
          t.frekuensi || 'Harian',
          JSON.stringify(Array.isArray(t.hariPelaksanaan) ? t.hariPelaksanaan : []),
          String(t.tanggalKhususMulai || ''),
          String(t.tanggalKhususAkhir || ''),
          String(t.jamMulai || '07:00'),
          String(t.jamAkhir || '21:00'),
          t.wajibCatatan ? 1 : 0,
          t.wajibDokumentasi ? 1 : 0,
          storedKpiId,
          String(t.programKerjaId || ''),
          t.statusAktif === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
          nowIso,
          id
        )
        .run();
    }
    if (t.statusAktif !== 'Tidak Aktif' && assignedStaffIds.length > 0) {
      const parsedTplMeta = parseKontrolTemplateChecklist(checklist);
      await dispatchNotificationEvent(db, env, {
        category: 'tugas_kinerja',
        staffIds: assignedStaffIds,
        title: `${body.isNew ? 'Kontrol Kerja Baru' : 'Pembaruan Kontrol Kerja'}: ${nama}`,
        message: `Frekuensi ${t.frekuensi || 'Harian'} (${String(t.jamMulai || '07:00')}–${String(t.jamAkhir || '21:00')} WIB) · ${checklist.length} ${parsedTplMeta.templateMode === 'table' ? 'baris tabel' : 'item tugas'}.`,
        type: 'INFO',
        targetMenu: 'kontrol_kerja',
        tag: `kontrol-tpl-${id}`,
        createdBy: currentStaff.id,
      }).catch(() => {});
    }
    return jsonRes({ ok: true, id });
  }

  if (method === 'DELETE' && path.startsWith('/api/kinerja/kontrol-kerja/templates/')) {
    if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/kinerja/kontrol-kerja/templates/'.length));
    await db.batch([
      db.prepare('DELETE FROM kontrolKerjaLogs WHERE templateId = ?').bind(id),
      db.prepare('DELETE FROM kontrolKerjaTemplates WHERE id = ?').bind(id),
    ]);
    return jsonRes({ ok: true });
  }

  if (method === 'GET' && path === '/api/kinerja/kontrol-kerja/logs') {
    const scope = url.searchParams.get('scope');
    if (isAdmin && scope === 'all') {
      const res = await db.prepare('SELECT * FROM kontrolKerjaLogs ORDER BY tanggal DESC, updatedAt DESC').all<Record<string, unknown>>();
      return jsonRes(res.results.map(mapLogRow));
    }
    if (scope === 'pelihat') {
      let targetIds: string[] = [];
      if (!isAdmin) {
        const perm = await getPelihatPermission(db, currentStaff.id, 'kontrol');
        if (!perm.allowed) {
          return errRes('Anda tidak memiliki hak akses Pelihat Kontrol Kerja.', 403);
        }
        targetIds = perm.targetStaffIds;
      }
      const res = await db.prepare('SELECT * FROM kontrolKerjaLogs ORDER BY tanggal DESC, updatedAt DESC').all<Record<string, unknown>>();
      const rows = res.results.map(mapLogRow).filter((l) => l.status !== 'Draft');
      if (targetIds.length === 0) return jsonRes(rows);
      const allowedSet = new Set(targetIds);
      return jsonRes(rows.filter((l) => allowedSet.has(l.staffId)));
    }
    if (scope === 'penilai') {
      const [kpiAllRes, verifTargets, tplAllRes, logAllRes] = await Promise.all([
        db.prepare("SELECT * FROM kpis WHERE statusAktif = 'Aktif' AND staffId != ?").bind(currentStaff.id).all<Record<string, unknown>>(),
        getVerifikatorTargetStaffIds(db, currentStaff.id),
        db.prepare('SELECT id, kpiId FROM kontrolKerjaTemplates').all<{ id: string; kpiId: string }>(),
        db.prepare('SELECT * FROM kontrolKerjaLogs ORDER BY tanggal DESC, updatedAt DESC').all<Record<string, unknown>>(),
      ]);
      const matchedKpis = kpiAllRes.results
        .map(mapKpiRow)
        .filter((k) => k.penilaiId === currentStaff.id || (verifTargets.has(k.staffId) && (!k.penilaiId || k.penilaiId === 'ADMIN')));
      const penilaiKpiIds = new Set(matchedKpis.map((k) => k.id));
      const penilaiStaffIds = new Set(matchedKpis.map((k) => k.staffId));
      const linkedTplIds = new Set(
        tplAllRes.results
          .filter((t) => parseKpiIdsValue(t.kpiId).some((kid) => penilaiKpiIds.has(kid)))
          .map((t) => String(t.id))
      );
      return jsonRes(
        logAllRes.results
          .map(mapLogRow)
          .filter((l) => l.status !== 'Draft' && linkedTplIds.has(l.templateId) && penilaiStaffIds.has(l.staffId))
      );
    }
    const res = await db
      .prepare('SELECT * FROM kontrolKerjaLogs WHERE staffId = ? ORDER BY tanggal DESC, updatedAt DESC')
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonRes(res.results.map(mapLogRow));
  }

  if (method === 'POST' && path === '/api/kinerja/kontrol-kerja/logs') {
    const body = await readJsonBody<{
      templateId?: string;
      periodKey?: string;
      checkedItems?: boolean[];
      itemValues?: Array<number | null>;
      itemNotes?: string[];
      subItemChecks?: boolean[][];
      catatan?: string;
      dokumentasiUrl?: string;
      mode?: 'draft' | 'submit';
    }>(request);

    const templateId = sanitizeId(String(body.templateId || ''));
    const tplRow = await db.prepare('SELECT * FROM kontrolKerjaTemplates WHERE id = ? LIMIT 1').bind(templateId).first<Record<string, unknown>>();
    if (!tplRow) return errRes('Kontrol Kerja tidak ditemukan.', 404);
    const tpl = mapTemplateRow(tplRow);

    if (tpl.statusAktif !== 'Aktif') {
      return errRes('Kontrol Kerja ini sedang tidak aktif.');
    }
    if (!tpl.assignedStaffIds.includes(currentStaff.id)) {
      return errRes('Kontrol Kerja ini tidak ditugaskan kepada Anda.', 403);
    }

    const holidayRows = await db
      .prepare(
        "SELECT namaKegiatan, tanggalMulai, tanggalSelesai, targetStaffIdsJson, isLibur, statusAktif FROM tanggalPenting WHERE statusAktif = 'Aktif' AND COALESCE(isLibur, 0) = 1 AND tanggalMulai <= ? AND COALESCE(NULLIF(tanggalSelesai, ''), tanggalMulai) >= ?"
      )
      .bind(nowInfo.isoDate, nowInfo.isoDate)
      .all<Record<string, unknown>>();
    const activeHoliday = findActiveHolidayForStaff(
      (holidayRows.results || []).map((r) => ({
        namaKegiatan: String(r.namaKegiatan || ''),
        tanggalMulai: String(r.tanggalMulai || ''),
        tanggalSelesai: String(r.tanggalSelesai || r.tanggalMulai || ''),
        targetStaffIds: safeParse<string[]>(r.targetStaffIdsJson, []),
        isLibur: Boolean(Number(r.isLibur || 0)),
        statusAktif: String(r.statusAktif || 'Aktif'),
      })),
      currentStaff.id,
      nowInfo.isoDate
    );
    if (activeHoliday) {
      return errRes(
        `Kontrol Kerja otomatis ditutup karena hari ini termasuk masa libur (${activeHoliday.namaKegiatan}).`,
        403
      );
    }

    const saveMode: 'draft' | 'submit' = body.mode === 'draft' ? 'draft' : 'submit';
    const periodKey = String(body.periodKey || nowInfo.isoDate).slice(0, 30);
    const logId = sanitizeId(`${templateId}_${currentStaff.id}_${periodKey}`);
    const existingLog = await db
      .prepare('SELECT id, status FROM kontrolKerjaLogs WHERE id = ? LIMIT 1')
      .bind(logId)
      .first<{ id: string; status: string }>();
    if (existingLog && existingLog.status !== 'Draft') {
      return errRes('Kontrol Kerja untuk periode ini sudah dikirim dan tidak dapat diedit lagi.', 403);
    }

    const rawChecked = Array.isArray(body.checkedItems) ? body.checkedItems : [];
    const rawValues = Array.isArray(body.itemValues) ? body.itemValues : [];
    const isTableMode = parseKontrolTemplateChecklist(tpl.checklist).templateMode === 'table';
    const noteLimit = isTableMode ? 4000 : 400;
    const itemNotes = Array.from({ length: tpl.checklist.length }, (_, i) =>
      String(Array.isArray(body.itemNotes) ? body.itemNotes[i] || '' : '').trim().slice(0, noteLimit)
    );
    const completion = computeKontrolCompletion(tpl.checklist, rawChecked, rawValues, itemNotes);
    const { checkedItems, itemValues, totalItems, completedItems, persentase, allDone } = completion;
    const subItemChecks = Array.from({ length: totalItems }, (_, i) => {
      const row = Array.isArray(body.subItemChecks) && Array.isArray(body.subItemChecks[i]) ? body.subItemChecks[i] : [];
      return row.slice(0, 50).map(Boolean);
    });
    const catatan = String(body.catatan || '').trim().slice(0, 600);
    const safeDocUrl = body.dokumentasiUrl ? normalizeSafeDocUrl(body.dokumentasiUrl) : '';
    if (body.dokumentasiUrl && !safeDocUrl) {
      return errRes('Tautan dokumentasi harus menggunakan URL http/https yang valid.');
    }

    if (saveMode === 'submit') {
      if (allDone && tpl.wajibCatatan && !catatan) {
        return errRes('Catatan wajib diisi sebelum mengirim Kontrol Kerja ini.');
      }
      if (allDone && tpl.wajibDokumentasi && !safeDocUrl) {
        return errRes('Tautan dokumentasi wajib dilampirkan untuk mengirim Kontrol Kerja ini.');
      }
    }

    const isTerlambat = saveMode === 'submit' && tpl.jamAkhir && nowInfo.hhmm > tpl.jamAkhir ? 1 : 0;
    const status: KontrolKerjaLog['status'] =
      saveMode === 'draft' ? 'Draft' : allDone ? 'Selesai' : 'Sudah Diisi';
    const submittedAt = saveMode === 'submit' ? `${nowInfo.formattedDate} ${nowInfo.hhmm}` : '';
    const nowIso = new Date().toISOString();

    if (existingLog) {
      await db
        .prepare(
          `UPDATE kontrolKerjaLogs SET
            tanggal = ?, checkedItemsJson = ?, itemValuesJson = ?, itemNotesJson = ?, subItemChecksJson = ?,
            totalItems = ?, completedItems = ?, persentase = ?, catatan = ?, dokumentasiUrl = ?,
            status = ?, isTerlambat = ?, submittedAt = ?, updatedAt = ?
           WHERE id = ? AND staffId = ?`
        )
        .bind(
          nowInfo.isoDate,
          JSON.stringify(checkedItems),
          JSON.stringify(itemValues),
          JSON.stringify(itemNotes),
          JSON.stringify(subItemChecks),
          totalItems,
          completedItems,
          persentase,
          catatan,
          safeDocUrl,
          status,
          isTerlambat,
          submittedAt,
          nowIso,
          logId,
          currentStaff.id
        )
        .run();
    } else {
      await db
        .prepare(
          `INSERT INTO kontrolKerjaLogs (
            id, templateId, staffId, staffNama, tanggal, periodKey, checkedItemsJson, itemValuesJson,
            itemNotesJson, subItemChecksJson,
            totalItems, completedItems, persentase, catatan, dokumentasiUrl, status,
            isTerlambat, submittedAt, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          logId,
          templateId,
          currentStaff.id,
          currentStaff.namaLengkap,
          nowInfo.isoDate,
          periodKey,
          JSON.stringify(checkedItems),
          JSON.stringify(itemValues),
          JSON.stringify(itemNotes),
          JSON.stringify(subItemChecks),
          totalItems,
          completedItems,
          persentase,
          catatan,
          safeDocUrl,
          status,
          isTerlambat,
          submittedAt,
          nowIso,
          nowIso
        )
        .run();
    }

    await addKinerjaHistory(db, {
      entityType: 'kontrol_kerja',
      entityId: logId,
      staffId: currentStaff.id,
      actor: currentStaff,
      action: saveMode === 'draft' ? 'DRAFT' : 'SUBMIT',
      toStatus: status,
      note:
        saveMode === 'draft'
          ? `${tpl.nama}: Draft disimpan (${completedItems}/${totalItems}, ${persentase}%)`
          : `${tpl.nama}: ${completedItems}/${totalItems} selesai (${persentase}%)${isTerlambat ? ' [Terlambat]' : ''}`,
    });

    return jsonRes({ ok: true, id: logId, persentase, status, isTerlambat: Boolean(isTerlambat) });
  }

  if (method === 'PUT' && path.startsWith('/api/kinerja/kontrol-kerja/logs/')) {
    if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/kinerja/kontrol-kerja/logs/'.length));
    const existingRow = await db.prepare('SELECT * FROM kontrolKerjaLogs WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();
    if (!existingRow) return errRes('Catatan Kontrol Kerja tidak ditemukan.', 404);
    const existingLog = mapLogRow(existingRow);

    const tplRow = await db.prepare('SELECT * FROM kontrolKerjaTemplates WHERE id = ? LIMIT 1').bind(existingLog.templateId).first<Record<string, unknown>>();
    const tpl = tplRow ? mapTemplateRow(tplRow) : null;

    const body = await readJsonBody<{
      tanggal?: string;
      checkedItems?: boolean[];
      itemValues?: Array<number | null>;
      itemNotes?: string[];
      subItemChecks?: boolean[][];
      catatan?: string;
      dokumentasiUrl?: string;
      isTerlambat?: boolean;
      status?: 'Draft' | 'Selesai' | 'Sudah Diisi' | 'Belum Selesai';
    }>(request);

    const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(String(body.tanggal || ''))
      ? String(body.tanggal)
      : existingLog.tanggal;
    const rawChecked = Array.isArray(body.checkedItems) ? body.checkedItems : existingLog.checkedItems;
    const rawValues = Array.isArray(body.itemValues) ? body.itemValues : existingLog.itemValues;
    const fallbackChecklist = tpl
      ? tpl.checklist
      : Array.from(
          { length: Math.max(existingLog.totalItems, existingLog.checkedItems.length) },
          (_, i) => `Kegiatan ${i + 1}`
        );
    const isTableMode = parseKontrolTemplateChecklist(fallbackChecklist).templateMode === 'table';
    const noteLimit = isTableMode ? 4000 : 400;
    const rawNotes = Array.isArray(body.itemNotes) ? body.itemNotes : (existingLog.itemNotes || []);
    const itemNotes = Array.from({ length: fallbackChecklist.length }, (_, i) =>
      String(rawNotes[i] || '').trim().slice(0, noteLimit)
    );
    const completion = computeKontrolCompletion(fallbackChecklist, rawChecked, rawValues, itemNotes);
    const { checkedItems, itemValues, totalItems, completedItems, persentase, allDone } = completion;
    const rawSubChecks = Array.isArray(body.subItemChecks)
      ? body.subItemChecks
      : (existingLog.subItemChecks || []);
    const subItemChecks = Array.from({ length: totalItems }, (_, i) => {
      const row = Array.isArray(rawSubChecks[i]) ? rawSubChecks[i] : [];
      return row.slice(0, 50).map(Boolean);
    });
    const status =
      body.status === 'Draft' ||
      body.status === 'Selesai' ||
      body.status === 'Sudah Diisi' ||
      body.status === 'Belum Selesai'
        ? body.status
        : allDone
        ? 'Selesai'
        : 'Sudah Diisi';
    const catatan = typeof body.catatan === 'string' ? body.catatan.trim().slice(0, 600) : existingLog.catatan;
    const rawDoc = typeof body.dokumentasiUrl === 'string' ? body.dokumentasiUrl.trim() : existingLog.dokumentasiUrl;
    const safeDocUrl = rawDoc ? normalizeSafeDocUrl(rawDoc) : '';
    if (rawDoc && !safeDocUrl) {
      return errRes('Tautan dokumentasi harus menggunakan URL http/https yang valid.');
    }
    const isTerlambat = typeof body.isTerlambat === 'boolean' ? (body.isTerlambat ? 1 : 0) : existingLog.isTerlambat ? 1 : 0;
    const nowIso = new Date().toISOString();

    await db
      .prepare(
        `UPDATE kontrolKerjaLogs SET
          tanggal = ?, checkedItemsJson = ?, itemValuesJson = ?, itemNotesJson = ?, subItemChecksJson = ?,
          totalItems = ?, completedItems = ?, persentase = ?,
          catatan = ?, dokumentasiUrl = ?, status = ?, isTerlambat = ?, updatedAt = ?
         WHERE id = ?`
      )
      .bind(
        tanggal,
        JSON.stringify(checkedItems),
        JSON.stringify(itemValues),
        JSON.stringify(itemNotes),
        JSON.stringify(subItemChecks),
        totalItems,
        completedItems,
        persentase,
        catatan,
        safeDocUrl,
        status,
        isTerlambat,
        nowIso,
        id
      )
      .run();

    await addKinerjaHistory(db, {
      entityType: 'kontrol_kerja',
      entityId: id,
      staffId: existingLog.staffId,
      actor: currentStaff,
      action: 'UPDATE',
      fromStatus: existingLog.status,
      toStatus: status,
      note: `Admin memperbarui catatan kontrol kerja (${completedItems}/${totalItems}, ${persentase}%)`,
    });

    await dispatchNotificationEvent(db, env, {
      category: 'tugas_kinerja',
      staffIds: [existingLog.staffId],
      title: 'Catatan Kontrol Kerja Diperbarui',
      message: `Admin memperbarui ${tpl?.nama || 'Kontrol Kerja'} (${formatTanggalID(tanggal)}): ${completedItems}/${totalItems} (${persentase}%) · Status: ${status}.`,
      type: 'INFO',
      targetMenu: 'kontrol_kerja',
      tag: `kontrol-log-${id}`,
      createdBy: currentStaff.id,
    }).catch(() => {});

    return jsonRes({ ok: true, id });
  }

  if (method === 'DELETE' && path.startsWith('/api/kinerja/kontrol-kerja/logs/')) {
    if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/kinerja/kontrol-kerja/logs/'.length));
    const existingRow = await db.prepare('SELECT * FROM kontrolKerjaLogs WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();
    if (!existingRow) return errRes('Catatan Kontrol Kerja tidak ditemukan.', 404);
    const existingLog = mapLogRow(existingRow);

    await db.prepare('DELETE FROM kontrolKerjaLogs WHERE id = ?').bind(id).run();
    await addKinerjaHistory(db, {
      entityType: 'kontrol_kerja',
      entityId: id,
      staffId: existingLog.staffId,
      actor: currentStaff,
      action: 'DELETE',
      fromStatus: existingLog.status,
      note: `Admin menghapus catatan kontrol kerja tanggal ${existingLog.tanggal}`,
    });

    return jsonRes({ ok: true });
  }

  // ==========================================================
  // 4. KPI (C)
  // ==========================================================
  if (method === 'GET' && path === '/api/kinerja/kpis') {
    const scope = url.searchParams.get('scope');
    if (isAdmin && scope === 'all') {
      const res = await db
        .prepare('SELECT * FROM kpis ORDER BY periodePenilaian DESC, staffNama ASC, bobot DESC, CASE WHEN nomorKpi > 0 THEN nomorKpi ELSE 999999 END ASC, namaKpi ASC')
        .all<Record<string, unknown>>();
      return jsonRes(res.results.map(mapKpiRow));
    }
    if (scope === 'pelihat') {
      let targetIds: string[] = [];
      if (!isAdmin) {
        const perm = await getPelihatPermission(db, currentStaff.id, 'kpi');
        if (!perm.allowed) {
          return errRes('Anda tidak memiliki hak akses Pelihat KPI.', 403);
        }
        targetIds = perm.targetStaffIds;
      }
      const res = await db
        .prepare('SELECT * FROM kpis ORDER BY periodePenilaian DESC, staffNama ASC, bobot DESC, CASE WHEN nomorKpi > 0 THEN nomorKpi ELSE 999999 END ASC, namaKpi ASC')
        .all<Record<string, unknown>>();
      const rows = res.results.map(mapKpiRow);
      if (targetIds.length === 0) return jsonRes(rows);
      const allowedSet = new Set(targetIds);
      return jsonRes(rows.filter((k) => allowedSet.has(k.staffId)));
    }
    if (scope === 'penilai') {
      const [res, verifTargets] = await Promise.all([
        db
          .prepare("SELECT * FROM kpis WHERE statusAktif = 'Aktif' AND staffId != ? ORDER BY staffNama ASC, bobot DESC, CASE WHEN nomorKpi > 0 THEN nomorKpi ELSE 999999 END ASC, namaKpi ASC")
          .bind(currentStaff.id)
          .all<Record<string, unknown>>(),
        getVerifikatorTargetStaffIds(db, currentStaff.id),
      ]);
      const matched = res.results
        .map(mapKpiRow)
        .filter((k) => k.penilaiId === currentStaff.id || (verifTargets.has(k.staffId) && (!k.penilaiId || k.penilaiId === 'ADMIN')));
      return jsonRes(matched);
    }
    const res = await db
      .prepare("SELECT * FROM kpis WHERE staffId = ? AND statusAktif = 'Aktif' ORDER BY periodePenilaian DESC, bobot DESC, CASE WHEN nomorKpi > 0 THEN nomorKpi ELSE 999999 END ASC, namaKpi ASC")
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonRes(res.results.map(mapKpiRow));
  }

  const renumberKpisForScope = async (targetSid: string, targetPeriode: string): Promise<Map<string, number>> => {
    const scoped = await db
      .prepare(
        `SELECT id, nomorKpi FROM kpis
         WHERE staffId = ? AND LOWER(TRIM(periodePenilaian)) = LOWER(TRIM(?))
         ORDER BY bobot DESC, namaKpi ASC, createdAt ASC`
      )
      .bind(targetSid, targetPeriode)
      .all<{ id: string; nomorKpi: number }>();
    const rows = scoped.results || [];
    const updates: ReturnType<DbAdapter['prepare']>[] = [];
    const nomorById = new Map<string, number>();
    for (let i = 0; i < rows.length; i += 1) {
      const expected = i + 1;
      nomorById.set(rows[i].id, expected);
      if (Number(rows[i].nomorKpi || 0) !== expected) {
        updates.push(db.prepare('UPDATE kpis SET nomorKpi = ? WHERE id = ?').bind(expected, rows[i].id));
      }
    }
    if (updates.length > 0) {
      await db.batch(updates);
    }
    return nomorById;
  };

  if (method === 'POST' && path === '/api/kinerja/kpis') {
    if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
    const body = await readJsonBody<{ kpi?: Partial<KpiRecord>; isNew?: boolean }>(request);
    const k = body.kpi || {};
    const namaKpi = String(k.namaKpi || '').trim();
    const sasaran = String(k.sasaran || '').trim();
    const indikator = String(k.indikator || '').trim();
    const targetNilai = String(k.targetNilai || '').trim();
    const periodePenilaian = String(k.periodePenilaian || '').trim();
    const staffId = sanitizeId(String(k.staffId || ''));
    const penilaiId = String(k.penilaiId || 'ADMIN');

    if (!namaKpi || !sasaran || !indikator || !targetNilai || !periodePenilaian || !staffId) {
      return errRes('Nama KPI, sasaran, indikator, target, periode penilaian, dan pegawai wajib diisi.');
    }

    const staffRow = await db.prepare('SELECT namaLengkap FROM staff WHERE id = ? LIMIT 1').bind(staffId).first<{ namaLengkap: string }>();
    if (!staffRow) return errRes('Pegawai tidak ditemukan.', 404);

    let penilaiNama = 'Administrator';
    if (penilaiId && penilaiId !== 'ADMIN') {
      const penRow = await db.prepare('SELECT namaLengkap FROM staff WHERE id = ? LIMIT 1').bind(penilaiId).first<{ namaLengkap: string }>();
      if (penRow) penilaiNama = penRow.namaLengkap;
    }

    const bobot = Number(k.bobot || 0);
    if (bobot < 0 || bobot > 100) return errRes('Bobot KPI harus berada antara 0 sampai 100%.');

    const id = sanitizeId(String(k.id || generateId('kpi')));
    const nowIso = new Date().toISOString();

    if (body.isNew) {
      await db
        .prepare(
          `INSERT INTO kpis (
            id, nomorKpi, namaKpi, sasaran, indikator, targetNilai, satuanTarget, bobot, periodePenilaian, periodId,
            staffId, staffNama, penilaiId, penilaiNama, petunjukPengisian, statusAktif, createdAt, updatedAt, createdBy
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          0,
          namaKpi.slice(0, 160),
          sasaran.slice(0, 300),
          indikator.slice(0, 300),
          targetNilai.slice(0, 120),
          String(k.satuanTarget || '%').slice(0, 40),
          bobot,
          periodePenilaian.slice(0, 80),
          String(k.periodId || ''),
          staffId,
          staffRow.namaLengkap,
          penilaiId,
          penilaiNama,
          String(k.petunjukPengisian || '').slice(0, 400),
          k.statusAktif === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
          nowIso,
          nowIso,
          currentStaff.id
        )
        .run();

      const nomorMap = await renumberKpisForScope(staffId, periodePenilaian);
      const assignedNomor = nomorMap.get(id) || 1;

      await dispatchNotificationEvent(db, env, {
        category: 'tugas_kinerja',
        staffIds: [staffId],
        title: `KPI Baru: ${assignedNomor}. ${namaKpi}`,
        message: `Admin menetapkan KPI baru untuk periode ${periodePenilaian} (Bobot ${bobot}%).`,
        type: 'INFO',
        targetMenu: 'kpi',
        tag: `kpi-new-${id}`,
        createdBy: currentStaff.id,
      });
    } else {
      const existing = await db
        .prepare('SELECT skor, nomorKpi, staffId, periodePenilaian FROM kpis WHERE id = ? LIMIT 1')
        .bind(id)
        .first<{ skor: number | null; nomorKpi: number; staffId: string; periodePenilaian: string }>();
      const curSkor = existing?.skor ?? null;
      const nilaiTertimbang = curSkor !== null ? Number(((curSkor * bobot) / 100).toFixed(2)) : 0;
      const sameScope =
        existing &&
        existing.staffId === staffId &&
        String(existing.periodePenilaian || '').trim().toLowerCase() === periodePenilaian.trim().toLowerCase();
      await db
        .prepare(
          `UPDATE kpis SET
            namaKpi = ?, sasaran = ?, indikator = ?, targetNilai = ?, satuanTarget = ?, bobot = ?,
            periodePenilaian = ?, periodId = ?, staffId = ?, staffNama = ?, penilaiId = ?, penilaiNama = ?,
            petunjukPengisian = ?, statusAktif = ?, nilaiTertimbang = ?, updatedAt = ?
           WHERE id = ?`
        )
        .bind(
          namaKpi.slice(0, 160),
          sasaran.slice(0, 300),
          indikator.slice(0, 300),
          targetNilai.slice(0, 120),
          String(k.satuanTarget || '%').slice(0, 40),
          bobot,
          periodePenilaian.slice(0, 80),
          String(k.periodId || ''),
          staffId,
          staffRow.namaLengkap,
          penilaiId,
          penilaiNama,
          String(k.petunjukPengisian || '').slice(0, 400),
          k.statusAktif === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
          nilaiTertimbang,
          nowIso,
          id
        )
        .run();

      const nomorMap = await renumberKpisForScope(staffId, periodePenilaian);
      const assignedNomor = nomorMap.get(id) || Number(existing?.nomorKpi || 1);
      if (existing && !sameScope) {
        await renumberKpisForScope(existing.staffId, existing.periodePenilaian);
      }

      if (k.statusAktif !== 'Tidak Aktif') {
        await dispatchNotificationEvent(db, env, {
          category: 'tugas_kinerja',
          staffIds: [staffId],
          title: `Pembaruan KPI: ${assignedNomor}. ${namaKpi}`,
          message: `Admin memperbarui indikator KPI periode ${periodePenilaian} (Target: ${targetNilai}, Bobot ${bobot}%).`,
          type: 'INFO',
          targetMenu: 'kpi',
          tag: `kpi-upd-${id}`,
          createdBy: currentStaff.id,
        }).catch(() => {});
      }
    }

    return jsonRes({ ok: true, id });
  }

  if (method === 'DELETE' && path.startsWith('/api/kinerja/kpis/')) {
    if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/kinerja/kpis/'.length));
    const existing = await db
      .prepare('SELECT staffId, periodePenilaian FROM kpis WHERE id = ? LIMIT 1')
      .bind(id)
      .first<{ staffId: string; periodePenilaian: string }>();
    await db.prepare('DELETE FROM kpis WHERE id = ?').bind(id).run();
    if (existing) {
      await renumberKpisForScope(existing.staffId, existing.periodePenilaian);
    }
    return jsonRes({ ok: true });
  }

  if (method === 'POST' && path.startsWith('/api/kinerja/kpis/') && path.endsWith('/submit')) {
    const id = sanitizeId(path.slice('/api/kinerja/kpis/'.length, -'/submit'.length));
    const existingRow = await db.prepare('SELECT * FROM kpis WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();
    if (!existingRow) return errRes('Data KPI tidak ditemukan.', 404);
    const kpi = mapKpiRow(existingRow);

    if (kpi.staffId !== currentStaff.id) {
      return errRes('Anda hanya dapat mengisi realisasi KPI milik sendiri.', 403);
    }
    if (kpi.statusPenilaian !== 'Perlu revisi') {
      const periodCheck = await checkOpenPeriodForModule(db, 'kpi', currentStaff.id, kpi.periodId || undefined);
      if (!periodCheck.ok) {
        return errRes(periodCheck.message || 'Periode pengisian KPI sedang ditutup.');
      }
    }

    const body = await readJsonBody<{ realisasi?: string; catatanPegawai?: string; dokumentasiUrl?: string }>(request);
    const realisasi = String(body.realisasi || '').trim();
    const catatanPegawai = String(body.catatanPegawai || '').trim();
    const dokumentasiUrl = body.dokumentasiUrl ? normalizeSafeDocUrl(body.dokumentasiUrl) : '';

    if (!realisasi) return errRes('Realisasi pencapaian KPI wajib diisi.');
    if (body.dokumentasiUrl && !dokumentasiUrl) {
      return errRes('Tautan dokumentasi harus berupa URL http/https yang valid.');
    }

    const submittedAt = `${nowInfo.formattedDate} ${nowInfo.hhmm}`;
    const nextStatus: KpiStatusPenilaian = kpi.statusPenilaian === 'Perlu revisi' ? 'Belum dinilai' : kpi.statusPenilaian;

    await db
      .prepare(
        `UPDATE kpis SET
          realisasi = ?, catatanPegawai = ?, dokumentasiUrl = ?, submittedAt = ?,
          statusPenilaian = ?, updatedAt = ?
         WHERE id = ?`
      )
      .bind(
        realisasi.slice(0, 200),
        catatanPegawai.slice(0, 600),
        dokumentasiUrl,
        submittedAt,
        nextStatus,
        new Date().toISOString(),
        id
      )
      .run();

    await addKinerjaHistory(db, {
      entityType: 'kpi',
      entityId: id,
      staffId: currentStaff.id,
      actor: currentStaff,
      action: 'SUBMIT',
      fromStatus: kpi.statusPenilaian,
      toStatus: nextStatus,
      note: `Realisasi diisi: ${realisasi}`,
    });

    let targetVerifId = kpi.penilaiId && kpi.penilaiId !== 'ADMIN' ? kpi.penilaiId : '';
    if (!targetVerifId) {
      const accRow = await db
        .prepare('SELECT verifikatorId FROM kinerjaAccess WHERE staffId = ? AND statusAktif = 1 LIMIT 1')
        .bind(kpi.staffId)
        .first<{ verifikatorId?: string }>();
      if (accRow?.verifikatorId && accRow.verifikatorId !== 'ADMIN') {
        targetVerifId = sanitizeId(String(accRow.verifikatorId));
      }
    }
    if (targetVerifId && targetVerifId !== currentStaff.id) {
      await dispatchNotificationEvent(db, env, {
        category: 'tugas_kinerja',
        staffIds: [targetVerifId],
        title: `Realisasi KPI Siap Dinilai`,
        message: `${currentStaff.namaLengkap} mengisi realisasi KPI "${kpi.namaKpi}".`,
        type: 'INFO',
        targetMenu: 'penilaian_kpi',
        tag: `kpi-submit-${id}`,
        createdBy: currentStaff.id,
      }).catch(() => {});
    }

    return jsonRes({ ok: true });
  }

  if (method === 'POST' && path.startsWith('/api/kinerja/kpis/') && path.endsWith('/evaluate')) {
    const id = sanitizeId(path.slice('/api/kinerja/kpis/'.length, -'/evaluate'.length));
    const existingRow = await db.prepare('SELECT * FROM kpis WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();
    if (!existingRow) return errRes('Data KPI tidak ditemukan.', 404);
    const kpi = mapKpiRow(existingRow);

    const verifTargets = isAdmin ? new Set<string>() : await getVerifikatorTargetStaffIds(db, currentStaff.id);
    const isDesignatedPenilai =
      kpi.penilaiId === currentStaff.id ||
      (verifTargets.has(kpi.staffId) && (!kpi.penilaiId || kpi.penilaiId === 'ADMIN'));
    if (!isAdmin && !isDesignatedPenilai) {
      return errRes('Anda tidak memiliki kewenangan menilai KPI ini.', 403);
    }
    if (!isAdmin && kpi.staffId === currentStaff.id) {
      return errRes('Pegawai tidak diperbolehkan menilai KPI dirinya sendiri.', 403);
    }

    const body = await readJsonBody<{
      statusPenilaian?: KpiStatusPenilaian;
      skor?: number;
      catatanPenilai?: string;
    }>(request);

    const validStatuses: KpiStatusPenilaian[] = [
      'Belum dinilai',
      'Tercapai',
      'Sebagian tercapai',
      'Belum tercapai',
      'Perlu revisi',
    ];
    const statusPenilaian = validStatuses.includes(body.statusPenilaian as KpiStatusPenilaian)
      ? (body.statusPenilaian as KpiStatusPenilaian)
      : 'Belum dinilai';
    const skorNum = body.skor === null || body.skor === undefined ? null : Number(body.skor);
    if (skorNum !== null && (Number.isNaN(skorNum) || skorNum < 0 || skorNum > 100)) {
      return errRes('Skor penilaian KPI harus bernilai antara 0 sampai 100.');
    }
    const catatanPenilai = String(body.catatanPenilai || '').trim().slice(0, 600);
    if (statusPenilaian === 'Perlu revisi' && !catatanPenilai) {
      return errRes('Catatan evaluasi wajib diisi saat meminta revisi.');
    }

    const nilaiTertimbang = skorNum !== null ? Number(((skorNum * kpi.bobot) / 100).toFixed(2)) : 0;
    const evaluatedAt = `${nowInfo.formattedDate} ${nowInfo.hhmm}`;

    await db
      .prepare(
        `UPDATE kpis SET
          statusPenilaian = ?, skor = ?, nilaiTertimbang = ?, catatanPenilai = ?,
          evaluatedAt = ?, evaluatedById = ?, evaluatedByName = ?, updatedAt = ?
         WHERE id = ?`
      )
      .bind(
        statusPenilaian,
        skorNum,
        nilaiTertimbang,
        catatanPenilai,
        evaluatedAt,
        currentStaff.id,
        currentStaff.namaLengkap,
        new Date().toISOString(),
        id
      )
      .run();

    await addKinerjaHistory(db, {
      entityType: 'kpi',
      entityId: id,
      staffId: kpi.staffId,
      actor: currentStaff,
      action: statusPenilaian === 'Perlu revisi' ? 'REVISE' : 'SCORE',
      fromStatus: kpi.statusPenilaian,
      toStatus: statusPenilaian,
      note: `Skor: ${skorNum ?? '-'} · ${catatanPenilai || 'Penilaian KPI diperbarui'}`,
    });

    const kpiTitleWithNum = kpi.nomorKpi && kpi.nomorKpi > 0 ? `${kpi.nomorKpi}. ${kpi.namaKpi}` : kpi.namaKpi;
    await dispatchNotificationEvent(db, env, {
      category: 'tugas_kinerja',
      staffIds: [kpi.staffId],
      title: statusPenilaian === 'Perlu revisi' ? `KPI Perlu Revisi: ${kpiTitleWithNum}` : `Penilaian KPI Selesai: ${kpiTitleWithNum}`,
      message:
        statusPenilaian === 'Perlu revisi'
          ? `Penilai (${currentStaff.namaLengkap}) meminta revisi: ${catatanPenilai}`
          : `KPI "${kpiTitleWithNum}" dinilai "${statusPenilaian}" dengan skor ${skorNum ?? '-'}.`,
      type: statusPenilaian === 'Perlu revisi' ? 'REVISION' : 'KPI_SCORED',
      targetMenu: 'kpi',
      tag: `kpi-eval-${id}`,
      createdBy: currentStaff.id,
    });

    return jsonRes({ ok: true, nilaiTertimbang });
  }

  // ==========================================================
  // 5. PROGRAM KERJA (D)
  // ==========================================================
  if (method === 'GET' && path === '/api/kinerja/program-kerja') {
    const scope = url.searchParams.get('scope');
    const attachKpiNomor = async (rows: ProgramKerjaRecord[]): Promise<ProgramKerjaRecord[]> => {
      if (rows.length === 0) return rows;
      const kpiMetaRes = await db.prepare('SELECT id, nomorKpi, namaKpi FROM kpis').all<{ id: string; nomorKpi: number; namaKpi: string }>();
      const metaMap = new Map(kpiMetaRes.results.map((r) => [r.id, r]));
      return rows.map((p) => {
        const km = p.kpiId ? metaMap.get(p.kpiId) : undefined;
        return km
          ? { ...p, kpiNomor: Number(km.nomorKpi || 0), kpiNama: p.kpiNama || km.namaKpi }
          : p;
      });
    };
    if (isAdmin && scope === 'all') {
      const res = await db.prepare('SELECT * FROM programKerja ORDER BY updatedAt DESC').all<Record<string, unknown>>();
      return jsonRes(await attachKpiNomor(res.results.map(mapProgramRow)));
    }
    if (scope === 'pelihat') {
      let targetIds: string[] = [];
      if (!isAdmin) {
        const perm = await getPelihatPermission(db, currentStaff.id, 'proker');
        if (!perm.allowed) {
          return errRes('Anda tidak memiliki hak akses Pelihat Program Kerja.', 403);
        }
        targetIds = perm.targetStaffIds;
      }
      const res = await db.prepare('SELECT * FROM programKerja ORDER BY updatedAt DESC').all<Record<string, unknown>>();
      const rows = await attachKpiNomor(res.results.map(mapProgramRow));
      if (targetIds.length === 0) return jsonRes(rows);
      const allowedSet = new Set(targetIds);
      return jsonRes(rows.filter((p) => allowedSet.has(p.staffId)));
    }
    const res = await db
      .prepare('SELECT * FROM programKerja WHERE staffId = ? ORDER BY updatedAt DESC')
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonRes(await attachKpiNomor(res.results.map(mapProgramRow)));
  }

  if (method === 'POST' && path === '/api/kinerja/program-kerja') {
    const body = await readJsonBody<{ program?: Partial<ProgramKerjaRecord>; isNew?: boolean }>(request);
    const pr = body.program || {};
    const namaProgram = String(pr.namaProgram || '').trim();
    const tujuanProgram = String(pr.tujuanProgram || '').trim();
    const waktuPelaksanaan = String(pr.waktuPelaksanaan || '').trim();
    const targetProgram = String(pr.targetProgram || '').trim();

    if (!namaProgram || !tujuanProgram || !waktuPelaksanaan || !targetProgram) {
      return errRes('Nama program kerja, tujuan, waktu pelaksanaan, dan target wajib diisi.');
    }

    const desiredStatus: WorkflowStatus = pr.status === 'Diajukan' ? 'Diajukan' : 'Draft';
    const id = sanitizeId(String(pr.id || generateId('prg')));
    const nowIso = new Date().toISOString();

    let existingStatus = '';
    if (!body.isNew) {
      const exRow = await db.prepare('SELECT * FROM programKerja WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();
      if (!exRow) return errRes('Program Kerja tidak ditemukan.', 404);
      const ex = mapProgramRow(exRow);
      if (ex.staffId !== currentStaff.id && !isAdmin) return errRes('Akses ditolak.', 403);
      if (ex.status === 'Disetujui' && !isAdmin) {
        return errRes('Program Kerja yang sudah disetujui tidak dapat diubah.');
      }
      existingStatus = ex.status;
    }

    if (!isAdmin && existingStatus !== 'Perlu Revisi') {
      const periodCheck = await checkOpenPeriodForModule(db, 'program_kerja', currentStaff.id, pr.periodId || undefined);
      if (!periodCheck.ok) {
        return errRes(periodCheck.message || 'Periode pengisian Program Kerja sedang ditutup.');
      }
    }

    let kpiNama = '';
    if (pr.kpiId) {
      const kpiRow = await db.prepare('SELECT namaKpi FROM kpis WHERE id = ? LIMIT 1').bind(String(pr.kpiId)).first<{ namaKpi: string }>();
      if (kpiRow) kpiNama = kpiRow.namaKpi;
    }

    const submittedAt = desiredStatus === 'Diajukan' ? `${nowInfo.formattedDate} ${nowInfo.hhmm}` : '';

    if (body.isNew) {
      await db
        .prepare(
          `INSERT INTO programKerja (
            id, staffId, staffNama, staffJabatan, periodId, periodeLabel, namaProgram, kpiId, kpiNama,
            tujuanProgram, waktuPelaksanaan, targetProgram, sasaranProgram, keteranganTambahan, status,
            submittedAt, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          currentStaff.id,
          currentStaff.namaLengkap,
          currentStaff.jabatan,
          String(pr.periodId || ''),
          String(pr.periodeLabel || '').slice(0, 80),
          namaProgram.slice(0, 180),
          String(pr.kpiId || ''),
          kpiNama,
          tujuanProgram.slice(0, 500),
          waktuPelaksanaan.slice(0, 120),
          targetProgram.slice(0, 500),
          String(pr.sasaranProgram || '').slice(0, 200),
          String(pr.keteranganTambahan || '').slice(0, 400),
          desiredStatus,
          submittedAt,
          nowIso,
          nowIso
        )
        .run();
    } else {
      await db
        .prepare(
          `UPDATE programKerja SET
            periodId = ?, periodeLabel = ?, namaProgram = ?, kpiId = ?, kpiNama = ?,
            tujuanProgram = ?, waktuPelaksanaan = ?, targetProgram = ?, sasaranProgram = ?,
            keteranganTambahan = ?, status = ?, submittedAt = CASE WHEN ? != '' THEN ? ELSE submittedAt END, updatedAt = ?
           WHERE id = ?`
        )
        .bind(
          String(pr.periodId || ''),
          String(pr.periodeLabel || '').slice(0, 80),
          namaProgram.slice(0, 180),
          String(pr.kpiId || ''),
          kpiNama,
          tujuanProgram.slice(0, 500),
          waktuPelaksanaan.slice(0, 120),
          targetProgram.slice(0, 500),
          String(pr.sasaranProgram || '').slice(0, 200),
          String(pr.keteranganTambahan || '').slice(0, 400),
          desiredStatus,
          submittedAt,
          submittedAt,
          nowIso,
          id
        )
        .run();
    }

    await addKinerjaHistory(db, {
      entityType: 'program_kerja',
      entityId: id,
      staffId: currentStaff.id,
      actor: currentStaff,
      action: desiredStatus === 'Diajukan' ? 'SUBMIT' : body.isNew ? 'CREATE' : 'UPDATE',
      fromStatus: existingStatus,
      toStatus: desiredStatus,
      note: namaProgram,
    });

    return jsonRes({ ok: true, id });
  }

  if (method === 'POST' && path.startsWith('/api/kinerja/program-kerja/') && path.endsWith('/review')) {
    if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/kinerja/program-kerja/'.length, -'/review'.length));
    const exRow = await db.prepare('SELECT * FROM programKerja WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();
    if (!exRow) return errRes('Program Kerja tidak ditemukan.', 404);
    const pr = mapProgramRow(exRow);
    const body = await readJsonBody<{ decision?: 'Disetujui' | 'Perlu Revisi' | 'Ditolak'; catatanAdmin?: string }>(request);
    const decision = body.decision;
    if (!decision || !['Disetujui', 'Perlu Revisi', 'Ditolak'].includes(decision)) {
      return errRes('Keputusan review tidak valid.');
    }
    const catatanAdmin = String(body.catatanAdmin || '').trim().slice(0, 500);
    if ((decision === 'Perlu Revisi' || decision === 'Ditolak') && !catatanAdmin) {
      return errRes('Alasan/catatan wajib diisi saat meminta revisi atau menolak Program Kerja.');
    }
    const reviewedAt = `${nowInfo.formattedDate} ${nowInfo.hhmm}`;
    await db
      .prepare('UPDATE programKerja SET status = ?, catatanAdmin = ?, reviewedBy = ?, reviewedAt = ?, updatedAt = ? WHERE id = ?')
      .bind(decision, catatanAdmin, currentStaff.namaLengkap, reviewedAt, new Date().toISOString(), id)
      .run();

    await addKinerjaHistory(db, {
      entityType: 'program_kerja',
      entityId: id,
      staffId: pr.staffId,
      actor: currentStaff,
      action: decision === 'Disetujui' ? 'APPROVE' : decision === 'Ditolak' ? 'REJECT' : 'REVISE',
      fromStatus: pr.status,
      toStatus: decision,
      note: catatanAdmin || `Program Kerja ${decision}`,
    });

    await dispatchNotificationEvent(db, env, {
      category: 'tugas_kinerja',
      staffIds: [pr.staffId],
      title: `Program Kerja ${decision}`,
      message: `Program "${pr.namaProgram}" berstatus ${decision}${catatanAdmin ? `: ${catatanAdmin}` : '.'}`,
      type: decision === 'Disetujui' ? 'APPROVED' : decision === 'Ditolak' ? 'REJECTED' : 'REVISION',
      targetMenu: 'program_kerja',
      tag: `proker-review-${id}`,
      createdBy: currentStaff.id,
    });

    return jsonRes({ ok: true });
  }

  if (method === 'DELETE' && path.startsWith('/api/kinerja/program-kerja/')) {
    const id = sanitizeId(path.slice('/api/kinerja/program-kerja/'.length));
    const exRow = await db.prepare('SELECT staffId, status FROM programKerja WHERE id = ? LIMIT 1').bind(id).first<{ staffId: string; status: string }>();
    if (!exRow) return errRes('Program Kerja tidak ditemukan.', 404);
    if (!isAdmin && exRow.staffId !== currentStaff.id) return errRes('Akses ditolak.', 403);
    if (!isAdmin && exRow.status === 'Disetujui') return errRes('Program Kerja yang sudah disetujui tidak dapat dihapus.');
    await db.prepare('DELETE FROM programKerja WHERE id = ?').bind(id).run();
    return jsonRes({ ok: true });
  }

  // ==========================================================
  // 6. LPJ (E)
  // ==========================================================
  if (method === 'GET' && path === '/api/kinerja/lpj') {
    const scope = url.searchParams.get('scope');
    if (isAdmin && scope === 'all') {
      const res = await db.prepare('SELECT * FROM lpjRecords ORDER BY updatedAt DESC').all<Record<string, unknown>>();
      return jsonRes(res.results.map(mapLpjRow));
    }
    if (scope === 'pelihat') {
      let targetIds: string[] = [];
      if (!isAdmin) {
        const perm = await getPelihatPermission(db, currentStaff.id, 'lpj');
        if (!perm.allowed) {
          return errRes('Anda tidak memiliki hak akses Pelihat LPJ.', 403);
        }
        targetIds = perm.targetStaffIds;
      }
      const res = await db.prepare('SELECT * FROM lpjRecords ORDER BY updatedAt DESC').all<Record<string, unknown>>();
      const rows = res.results.map(mapLpjRow);
      if (targetIds.length === 0) return jsonRes(rows);
      const allowedSet = new Set(targetIds);
      return jsonRes(rows.filter((l) => allowedSet.has(l.staffId)));
    }
    const res = await db
      .prepare('SELECT * FROM lpjRecords WHERE staffId = ? ORDER BY updatedAt DESC')
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonRes(res.results.map(mapLpjRow));
  }

  if (method === 'POST' && path === '/api/kinerja/lpj') {
    const body = await readJsonBody<{ lpj?: Partial<LpjRecord>; isNew?: boolean }>(request);
    const l = body.lpj || {};
    const jenisLpj = l.jenisLpj === 'PROGRAM_KERJA' ? 'PROGRAM_KERJA' : 'MANDIRI';
    const ringkasanPelaksanaan = String(l.ringkasanPelaksanaan || '').trim();
    const realisasiTarget = String(l.realisasiTarget || '').trim();
    const waktuPelaksanaan = String(l.waktuPelaksanaan || '').trim();
    const dokumentasiUrl = l.dokumentasiUrl ? normalizeSafeDocUrl(l.dokumentasiUrl) : '';

    if (l.dokumentasiUrl && !dokumentasiUrl) {
      return errRes('Tautan dokumentasi harus berupa URL http/https yang valid.');
    }

    let programKerjaId = '';
    let programKerjaNama = '';
    let programKerjaTujuan = '';
    let programKerjaWaktu = '';
    let targetDirencanakan = String(l.targetDirencanakan || '').trim();
    let namaKegiatan = String(l.namaKegiatan || '').trim();

    if (jenisLpj === 'PROGRAM_KERJA') {
      programKerjaId = sanitizeId(String(l.programKerjaId || ''));
      if (!programKerjaId) return errRes('Silakan pilih Program Kerja referensi Anda.');
      const pkRow = await db.prepare('SELECT * FROM programKerja WHERE id = ? LIMIT 1').bind(programKerjaId).first<Record<string, unknown>>();
      if (!pkRow) return errRes('Program Kerja referensi tidak ditemukan.', 404);
      const pk = mapProgramRow(pkRow);
      if (pk.staffId !== currentStaff.id && !isAdmin) {
        return errRes('Anda hanya dapat membuat LPJ dari Program Kerja milik sendiri.', 403);
      }
      programKerjaNama = pk.namaProgram;
      programKerjaTujuan = pk.tujuanProgram;
      programKerjaWaktu = pk.waktuPelaksanaan;
      targetDirencanakan = pk.targetProgram; // Locked to Program Kerja target
      if (!namaKegiatan) namaKegiatan = pk.namaProgram;
    }

    if (!namaKegiatan || !ringkasanPelaksanaan || !realisasiTarget || !waktuPelaksanaan) {
      return errRes('Nama kegiatan, ringkasan pelaksanaan, realisasi target, dan waktu pelaksanaan wajib diisi.');
    }

    const desiredStatus: WorkflowStatus = l.status === 'Diajukan' ? 'Diajukan' : 'Draft';
    const id = sanitizeId(String(l.id || generateId('lpj')));
    const nowIso = new Date().toISOString();

    let existingStatus = '';
    if (!body.isNew) {
      const exRow = await db.prepare('SELECT staffId, status FROM lpjRecords WHERE id = ? LIMIT 1').bind(id).first<{ staffId: string; status: string }>();
      if (!exRow) return errRes('LPJ tidak ditemukan.', 404);
      if (exRow.staffId !== currentStaff.id && !isAdmin) return errRes('Akses ditolak.', 403);
      if (exRow.status === 'Disetujui' && !isAdmin) return errRes('LPJ yang sudah disetujui tidak dapat diubah.');
      existingStatus = exRow.status;
    }

    if (!isAdmin && existingStatus !== 'Perlu Revisi') {
      const periodCheck = await checkOpenPeriodForModule(db, 'lpj', currentStaff.id, l.periodId || undefined);
      if (!periodCheck.ok) {
        return errRes(periodCheck.message || 'Periode pengisian LPJ sedang ditutup.');
      }
    }

    const submittedAt = desiredStatus === 'Diajukan' ? `${nowInfo.formattedDate} ${nowInfo.hhmm}` : '';

    if (body.isNew) {
      await db
        .prepare(
          `INSERT INTO lpjRecords (
            id, staffId, staffNama, staffJabatan, periodId, periodeLabel, jenisLpj, programKerjaId,
            programKerjaNama, programKerjaTujuan, programKerjaWaktu, targetDirencanakan, namaKegiatan,
            ringkasanPelaksanaan, realisasiTarget, waktuPelaksanaan, kendala, solusi, dokumentasiUrl,
            status, submittedAt, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          currentStaff.id,
          currentStaff.namaLengkap,
          currentStaff.jabatan,
          String(l.periodId || ''),
          String(l.periodeLabel || '').slice(0, 80),
          jenisLpj,
          programKerjaId,
          programKerjaNama,
          programKerjaTujuan,
          programKerjaWaktu,
          targetDirencanakan,
          namaKegiatan.slice(0, 180),
          ringkasanPelaksanaan.slice(0, 1000),
          realisasiTarget.slice(0, 600),
          waktuPelaksanaan.slice(0, 120),
          String(l.kendala || '').slice(0, 500),
          String(l.solusi || '').slice(0, 500),
          dokumentasiUrl,
          desiredStatus,
          submittedAt,
          nowIso,
          nowIso
        )
        .run();
    } else {
      await db
        .prepare(
          `UPDATE lpjRecords SET
            periodId = ?, periodeLabel = ?, jenisLpj = ?, programKerjaId = ?, programKerjaNama = ?,
            programKerjaTujuan = ?, programKerjaWaktu = ?, targetDirencanakan = ?, namaKegiatan = ?,
            ringkasanPelaksanaan = ?, realisasiTarget = ?, waktuPelaksanaan = ?, kendala = ?, solusi = ?,
            dokumentasiUrl = ?, status = ?, submittedAt = CASE WHEN ? != '' THEN ? ELSE submittedAt END, updatedAt = ?
           WHERE id = ?`
        )
        .bind(
          String(l.periodId || ''),
          String(l.periodeLabel || '').slice(0, 80),
          jenisLpj,
          programKerjaId,
          programKerjaNama,
          programKerjaTujuan,
          programKerjaWaktu,
          targetDirencanakan,
          namaKegiatan.slice(0, 180),
          ringkasanPelaksanaan.slice(0, 1000),
          realisasiTarget.slice(0, 600),
          waktuPelaksanaan.slice(0, 120),
          String(l.kendala || '').slice(0, 500),
          String(l.solusi || '').slice(0, 500),
          dokumentasiUrl,
          desiredStatus,
          submittedAt,
          submittedAt,
          nowIso,
          id
        )
        .run();
    }

    await addKinerjaHistory(db, {
      entityType: 'lpj',
      entityId: id,
      staffId: currentStaff.id,
      actor: currentStaff,
      action: desiredStatus === 'Diajukan' ? 'SUBMIT' : body.isNew ? 'CREATE' : 'UPDATE',
      fromStatus: existingStatus,
      toStatus: desiredStatus,
      note: `${jenisLpj === 'PROGRAM_KERJA' ? '[Ref Program Kerja]' : '[LPJ Mandiri]'} ${namaKegiatan}`,
    });

    return jsonRes({ ok: true, id });
  }

  if (method === 'POST' && path.startsWith('/api/kinerja/lpj/') && path.endsWith('/review')) {
    if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
    const id = sanitizeId(path.slice('/api/kinerja/lpj/'.length, -'/review'.length));
    const exRow = await db.prepare('SELECT * FROM lpjRecords WHERE id = ? LIMIT 1').bind(id).first<Record<string, unknown>>();
    if (!exRow) return errRes('LPJ tidak ditemukan.', 404);
    const lpj = mapLpjRow(exRow);
    const body = await readJsonBody<{ decision?: 'Disetujui' | 'Perlu Revisi' | 'Ditolak'; catatanAdmin?: string }>(request);
    const decision = body.decision;
    if (!decision || !['Disetujui', 'Perlu Revisi', 'Ditolak'].includes(decision)) {
      return errRes('Keputusan review tidak valid.');
    }
    const catatanAdmin = String(body.catatanAdmin || '').trim().slice(0, 500);
    if ((decision === 'Perlu Revisi' || decision === 'Ditolak') && !catatanAdmin) {
      return errRes('Catatan wajib diisi saat meminta revisi atau menolak LPJ.');
    }
    const reviewedAt = `${nowInfo.formattedDate} ${nowInfo.hhmm}`;
    await db
      .prepare('UPDATE lpjRecords SET status = ?, catatanAdmin = ?, reviewedBy = ?, reviewedAt = ?, updatedAt = ? WHERE id = ?')
      .bind(decision, catatanAdmin, currentStaff.namaLengkap, reviewedAt, new Date().toISOString(), id)
      .run();

    await addKinerjaHistory(db, {
      entityType: 'lpj',
      entityId: id,
      staffId: lpj.staffId,
      actor: currentStaff,
      action: decision === 'Disetujui' ? 'APPROVE' : decision === 'Ditolak' ? 'REJECT' : 'REVISE',
      fromStatus: lpj.status,
      toStatus: decision,
      note: catatanAdmin || `LPJ ${decision}`,
    });

    await dispatchNotificationEvent(db, env, {
      category: 'tugas_kinerja',
      staffIds: [lpj.staffId],
      title: `LPJ ${decision}`,
      message: `LPJ "${lpj.namaKegiatan}" berstatus ${decision}${catatanAdmin ? `: ${catatanAdmin}` : '.'}`,
      type: decision === 'Disetujui' ? 'APPROVED' : decision === 'Ditolak' ? 'REJECTED' : 'REVISION',
      targetMenu: 'lpj',
      tag: `lpj-review-${id}`,
      createdBy: currentStaff.id,
    });

    return jsonRes({ ok: true });
  }

  if (method === 'DELETE' && path.startsWith('/api/kinerja/lpj/')) {
    const id = sanitizeId(path.slice('/api/kinerja/lpj/'.length));
    const exRow = await db.prepare('SELECT staffId, status FROM lpjRecords WHERE id = ? LIMIT 1').bind(id).first<{ staffId: string; status: string }>();
    if (!exRow) return errRes('LPJ tidak ditemukan.', 404);
    if (!isAdmin && exRow.staffId !== currentStaff.id) return errRes('Akses ditolak.', 403);
    if (!isAdmin && exRow.status === 'Disetujui') return errRes('LPJ yang sudah disetujui tidak dapat dihapus.');
    await db.prepare('DELETE FROM lpjRecords WHERE id = ?').bind(id).run();
    return jsonRes({ ok: true });
  }

  // ==========================================================
  // 8. RAPOT KINERJA (G)
  // ==========================================================
  if (method === 'GET' && path === '/api/kinerja/rapot/list') {
    if (isAdmin) {
      const res = await db.prepare('SELECT * FROM rapotEvaluations ORDER BY updatedAt DESC').all<Record<string, unknown>>();
      return jsonRes(res.results.map(mapRapotEvalRow));
    }
    const res = await db
      .prepare('SELECT * FROM rapotEvaluations WHERE staffId = ? ORDER BY updatedAt DESC')
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonRes(res.results.map(mapRapotEvalRow));
  }

  if (method === 'GET' && path === '/api/kinerja/rapot') {
    const targetStaffId = sanitizeId(url.searchParams.get('staffId') || currentStaff.id);
    const jenisPeriode = (url.searchParams.get('jenisPeriode') as RapotJenisPeriode) || 'Bulanan';
    const periodeKey = String(url.searchParams.get('periodeKey') || nowInfo.isoDate.slice(0, 7));
    const periodeLabel = String(url.searchParams.get('periodeLabel') || periodeKey);
    const startDate = String(url.searchParams.get('startDate') || `${nowInfo.isoDate.slice(0, 7)}-01`);
    const endDate = String(url.searchParams.get('endDate') || nowInfo.isoDate);

    if (!isAdmin && targetStaffId !== currentStaff.id) {
      return errRes('Anda hanya berhak melihat Rapot Kinerja milik sendiri.', 403);
    }

    const staffRow = await db.prepare('SELECT * FROM staff WHERE id = ? LIMIT 1').bind(targetStaffId).first<Record<string, unknown>>();
    if (!staffRow) return errRes('Pegawai tidak ditemukan.', 404);
    const jadwal = safeParse<WeeklySchedule>(staffRow.jadwalKerjaJson, createDefaultSchedule());

    const rapotId = sanitizeId(`${targetStaffId}_${jenisPeriode}_${periodeKey}`);
    const [evalRow, kpiRes, tplRes, kkLogRes, progRes, lpjRes, attRes, izinRes, cutiRes, accessRow, kpiModRow, actRes, actActionsRes] = await Promise.all([
      db.prepare('SELECT * FROM rapotEvaluations WHERE id = ? LIMIT 1').bind(rapotId).first<Record<string, unknown>>(),
      db.prepare("SELECT * FROM kpis WHERE staffId = ? AND statusAktif = 'Aktif' ORDER BY bobot DESC, CASE WHEN nomorKpi > 0 THEN nomorKpi ELSE 999999 END ASC, namaKpi ASC").bind(targetStaffId).all<Record<string, unknown>>(),
      db.prepare("SELECT * FROM kontrolKerjaTemplates WHERE statusAktif = 'Aktif'").all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM kontrolKerjaLogs WHERE staffId = ? AND tanggal >= ? AND tanggal <= ?').bind(targetStaffId, startDate, endDate).all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM programKerja WHERE staffId = ? ORDER BY updatedAt DESC').bind(targetStaffId).all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM lpjRecords WHERE staffId = ? ORDER BY updatedAt DESC').bind(targetStaffId).all<Record<string, unknown>>(),
      db.prepare('SELECT tanggal, jadwalMasuk, jamCheckIn, statusMasuk, alasanMasukLibur FROM attendance WHERE staffId = ? AND tanggal >= ? AND tanggal <= ?').bind(targetStaffId, startDate, endDate).all<{ tanggal: string; jadwalMasuk: string; jamCheckIn: string; statusMasuk: string; alasanMasukLibur: string }>(),
      db.prepare("SELECT tanggal, jenisIzin, status FROM izinRequests WHERE staffId = ? AND status = 'DISETUJUI' AND tanggal >= ? AND tanggal <= ?").bind(targetStaffId, startDate, endDate).all<{ tanggal: string; jenisIzin: string }>(),
      db.prepare("SELECT tanggalMulai, tanggalBerakhir FROM cutiRequests WHERE staffId = ? AND statusAkhir = 'DISETUJUI'").bind(targetStaffId).all<{ tanggalMulai: string; tanggalBerakhir: string }>(),
      db.prepare('SELECT verifikatorId FROM kinerjaAccess WHERE staffId = ? LIMIT 1').bind(targetStaffId).first<{ verifikatorId: string }>(),
      db.prepare("SELECT verifikatorDefaultId FROM kinerjaModuleConfig WHERE modul = 'kpi' LIMIT 1").first<{ verifikatorDefaultId: string }>(),
      db.prepare('SELECT id, targetStaffIdsJson, targetStaffUidsJson FROM activities WHERE tanggal >= ? AND tanggal <= ?').bind(startDate, endDate).all<{ id: string; targetStaffIdsJson: string; targetStaffUidsJson: string }>(),
      db.prepare('SELECT activityId, tipeAksi FROM activityActions WHERE staffId = ?').bind(targetStaffId).all<{ activityId: string; tipeAksi: string }>(),
    ]);

    const evaluation: RapotEvaluation = evalRow
      ? mapRapotEvalRow(evalRow)
      : {
          id: rapotId,
          staffId: targetStaffId,
          staffNama: String(staffRow.namaLengkap || ''),
          staffJabatan: String(staffRow.jabatan || ''),
          staffUnitKerja: String(staffRow.jenisPegawai || ''),
          jenisPeriode,
          periodeKey,
          periodeLabel,
          startDate,
          endDate,
          kelebihan: '',
          perluDitingkatkan: '',
          catatanEvaluator: '',
          rekomendasi: '',
          statusEvaluasi: 'Draft',
          isFinalized: false,
          finalizedAt: '',
          finalizedBy: '',
          evaluatorId: '',
          evaluatorName: '',
        };

    const kpis = kpiRes.results.map(mapKpiRow);
    const kpiEvaluator = kpis.find(
      (k) => k.penilaiId && k.penilaiId !== 'ADMIN' && k.penilaiNama && k.penilaiNama !== 'Administrator'
    );
    const candidateVerifikatorId =
      (accessRow?.verifikatorId && accessRow.verifikatorId !== 'ADMIN' ? String(accessRow.verifikatorId) : '') ||
      (kpiModRow?.verifikatorDefaultId && kpiModRow.verifikatorDefaultId !== 'ADMIN' ? String(kpiModRow.verifikatorDefaultId) : '') ||
      (kpiEvaluator?.penilaiId || '');
    if (candidateVerifikatorId) {
      const verRow = await db
        .prepare('SELECT id, namaLengkap FROM staff WHERE id = ? LIMIT 1')
        .bind(candidateVerifikatorId)
        .first<{ id: string; namaLengkap: string }>();
      if (verRow) {
        evaluation.evaluatorId = verRow.id;
        evaluation.evaluatorName = verRow.namaLengkap;
      } else if (kpiEvaluator?.penilaiNama) {
        evaluation.evaluatorId = kpiEvaluator.penilaiId;
        evaluation.evaluatorName = kpiEvaluator.penilaiNama;
      }
    }

    const kpiTotalBobot = kpis.reduce((acc, k) => acc + (Number(k.bobot) || 0), 0);
    const kpiNilaiAkhir = Number(kpis.reduce((acc, k) => acc + (Number(k.nilaiTertimbang) || 0), 0).toFixed(2));

    const assignedTemplates = tplRes.results.map(mapTemplateRow).filter((t) => t.assignedStaffIds.includes(targetStaffId));
    const kkLogs = kkLogRes.results.map(mapLogRow).filter((l) => l.status !== 'Draft');
    const selesaiCount = kkLogs.filter((l) => l.status === 'Selesai' || l.status === 'Sudah Diisi').length;
    const terlambatCount = kkLogs.filter((l) => l.isTerlambat).length;
    const totalTugas = Math.max(assignedTemplates.length, kkLogs.length);
    const belumSelesai = Math.max(0, totalTugas - selesaiCount);
    const kkPersentase = totalTugas > 0 ? Math.round((selesaiCount / totalTugas) * 100) : 0;

    const programs = progRes.results.map(mapProgramRow);
    const lpjs = lpjRes.results.map(mapLpjRow);

    const lpjDoneProgIds = new Set(lpjs.filter((l) => l.status === 'Disetujui' && l.programKerjaId).map((l) => l.programKerjaId));
    const progDisetujui = programs.filter((p) => p.status === 'Disetujui').length;
    const progBelumTerlaksana = programs.filter((p) => p.status === 'Disetujui' && !lpjDoneProgIds.has(p.id)).length;

    // Auto-calculate Attendance within startDate..endDate
    const attMap = new Map(attRes.results.map((a) => [a.tanggal, getEffectiveStatusMasuk(a, jadwal)]));
    const izinMap = new Map(izinRes.results.map((i) => [i.tanggal, i.jenisIzin]));
    const cutiDates = new Set<string>();
    for (const c of cutiRes.results) {
      let cur = c.tanggalMulai;
      let guard = 0;
      while (cur <= c.tanggalBerakhir && guard < 120) {
        guard++;
        if (cur >= startDate && cur <= endDate) cutiDates.add(cur);
        const [yy, mm, dd] = cur.split('-').map(Number);
        const dt = new Date(Date.UTC(yy, mm - 1, dd + 1));
        cur = dt.toISOString().slice(0, 10);
      }
    }

    let hariKerja = 0;
    let hadir = 0;
    let tepatWaktu = 0;
    let terlambat = 0;
    let izin = 0;
    let sakit = 0;
    let cuti = 0;
    let tanpaKeterangan = 0;

    if (startDate && endDate && endDate >= startDate) {
      const [sy, sm, sd] = startDate.split('-').map(Number);
      const [ey, em, ed] = endDate.split('-').map(Number);
      const curDt = new Date(Date.UTC(sy, sm - 1, sd));
      const endDt = new Date(Date.UTC(ey, em - 1, ed));
      const dayKeys: DayKey[] = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'];
      let guard = 0;
      while (curDt <= endDt && guard < 370) {
        guard++;
        const iso = curDt.toISOString().slice(0, 10);
        const slot = jadwal[dayKeys[curDt.getUTCDay()]];
        const hasWork = Boolean(slot?.jamMasuk && slot?.jamPulang);
        if (hasWork) {
          hariKerja++;
          const st = attMap.get(iso);
          if (st) {
            hadir++;
            if (st.toLowerCase().includes('terlambat')) terlambat++;
            else tepatWaktu++;
          } else if (cutiDates.has(iso)) {
            cuti++;
          } else if (izinMap.has(iso)) {
            const jns = (izinMap.get(iso) || '').toLowerCase();
            if (jns.includes('sakit')) sakit++;
            else izin++;
          } else if (iso < nowInfo.isoDate) {
            tanpaKeterangan++;
          }
        }
        curDt.setUTCDate(curDt.getUTCDate() + 1);
      }
    }

    const staffUid = String(staffRow.uid || '');
    const actActionById = new Map(actActionsRes.results.map((a) => [String(a.activityId), String(a.tipeAksi || '')]));
    const assignedActivities = actRes.results.filter((a) => {
      const ids = safeParse<string[]>(a.targetStaffIdsJson, []);
      const uids = safeParse<string[]>(a.targetStaffUidsJson, []);
      return ids.includes(targetStaffId) || (staffUid !== '' && uids.includes(staffUid));
    });
    let kegiatanHadir = 0;
    let kegiatanIzin = 0;
    let kegiatanBelumRespon = 0;
    for (const act of assignedActivities) {
      const aksi = actActionById.get(String(act.id));
      if (aksi === 'TTD') kegiatanHadir++;
      else if (aksi === 'IZIN') kegiatanIzin++;
      else kegiatanBelumRespon++;
    }
    const kegiatanTotal = assignedActivities.length;
    const kegiatanPersentase = kegiatanTotal > 0 ? Math.round((kegiatanHadir / kegiatanTotal) * 100) : 0;

    const bundle: RapotBundle = {
      evaluation,
      staff: {
        id: targetStaffId,
        namaLengkap: String(staffRow.namaLengkap || ''),
        jabatan: String(staffRow.jabatan || ''),
        jenisPegawai: String(staffRow.jenisPegawai || ''),
        niy: String(staffRow.niy || ''),
        fotoProfilUrl: sanitizeSafeUrl(String(staffRow.fotoProfilUrl || '')),
      },
      kpis,
      kpiTotalBobot,
      kpiNilaiAkhir,
      kontrolKerja: {
        totalTugas,
        selesai: selesaiCount,
        belumSelesai,
        terlambat: terlambatCount,
        persentase: kkPersentase,
        catatanList: kkLogs.filter((l) => l.catatan).map((l) => `${l.tanggal}: ${l.catatan}`),
      },
      programKerja: {
        total: programs.length,
        disetujui: progDisetujui,
        belumTerlaksana: progBelumTerlaksana,
        items: programs,
      },
      lpj: {
        total: lpjs.length,
        disetujui: lpjs.filter((l) => l.status === 'Disetujui').length,
        items: lpjs,
      },
      kehadiran: {
        hariKerja,
        hadir,
        tepatWaktu,
        terlambat,
        izin,
        sakit,
        cuti,
        tanpaKeterangan,
      },
      kegiatan: {
        total: kegiatanTotal,
        hadir: kegiatanHadir,
        izin: kegiatanIzin,
        belumRespon: kegiatanBelumRespon,
        persentase: kegiatanPersentase,
      },
    };

    return jsonRes(bundle);
  }

  if (method === 'POST' && path === '/api/kinerja/rapot/evaluate') {
    if (!isAdmin) {
      return errRes('Hanya Administrator yang berwenang mengisi evaluasi Rapot Kinerja. Verifikator/Penilai hanya berlaku pada fitur KPI.', 403);
    }
    const body = await readJsonBody<Partial<RapotEvaluation>>(request);
    const staffId = sanitizeId(String(body.staffId || ''));
    const jenisPeriode = (body.jenisPeriode as RapotJenisPeriode) || 'Bulanan';
    const periodeKey = String(body.periodeKey || '');
    if (!staffId || !periodeKey) return errRes('Pegawai dan periode rapot wajib diisi.');

    const staffRow = await db.prepare('SELECT namaLengkap, jabatan, jenisPegawai FROM staff WHERE id = ? LIMIT 1').bind(staffId).first<{ namaLengkap: string; jabatan: string; jenisPegawai: string }>();
    if (!staffRow) return errRes('Pegawai tidak ditemukan.', 404);

    const rapotId = sanitizeId(`${staffId}_${jenisPeriode}_${periodeKey}`);
    const existing = await db.prepare('SELECT isFinalized, createdAt FROM rapotEvaluations WHERE id = ? LIMIT 1').bind(rapotId).first<{ isFinalized: number; createdAt: string }>();
    if (existing?.isFinalized && !isAdmin) {
      return errRes('Rapot ini telah difinalisasi oleh Administrator dan terkunci.');
    }

    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `INSERT OR REPLACE INTO rapotEvaluations (
          id, staffId, staffNama, staffJabatan, staffUnitKerja, jenisPeriode, periodeKey, periodeLabel,
          startDate, endDate, kelebihan, perluDitingkatkan, catatanEvaluator, rekomendasi,
          statusEvaluasi, isFinalized, finalizedAt, finalizedBy, evaluatorId, evaluatorName, createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, ?)`
      )
      .bind(
        rapotId,
        staffId,
        staffRow.namaLengkap,
        staffRow.jabatan,
        staffRow.jenisPegawai,
        jenisPeriode,
        periodeKey,
        String(body.periodeLabel || periodeKey).slice(0, 100),
        String(body.startDate || ''),
        String(body.endDate || ''),
        String(body.kelebihan || '').slice(0, 800),
        String(body.perluDitingkatkan || '').slice(0, 800),
        String(body.catatanEvaluator || '').slice(0, 800),
        String(body.rekomendasi || '').slice(0, 800),
        body.statusEvaluasi === 'Selesai' || body.statusEvaluasi === 'Perlu Revisi' ? body.statusEvaluasi : 'Draft',
        existing?.isFinalized ? 1 : 0,
        currentStaff.id,
        currentStaff.namaLengkap,
        existing?.createdAt || nowIso,
        nowIso
      )
      .run();

    const rapotStatusVal = body.statusEvaluasi === 'Selesai' || body.statusEvaluasi === 'Perlu Revisi' ? body.statusEvaluasi : 'Draft';
    await dispatchNotificationEvent(db, env, {
      category: 'periode_kinerja',
      staffIds: [staffId],
      title: `Evaluasi Rapot Kinerja: ${String(body.periodeLabel || periodeKey)}`,
      message: `Admin memperbarui catatan evaluasi Rapot Kinerja Anda (Status: ${rapotStatusVal}).`,
      type: rapotStatusVal === 'Perlu Revisi' ? 'REVISION' : 'INFO',
      targetMenu: 'rapot_kinerja',
      tag: `rapot-eval-${rapotId}`,
      createdBy: currentStaff.id,
    }).catch(() => {});

    return jsonRes({ ok: true, id: rapotId });
  }

  if (method === 'POST' && path === '/api/kinerja/rapot/finalize') {
    if (!isAdmin) return errRes('Hanya Administrator yang dapat memfinalisasi Rapot Kinerja.', 403);
    const body = await readJsonBody<{
      staffId?: string;
      jenisPeriode?: RapotJenisPeriode;
      periodeKey?: string;
      periodeLabel?: string;
      startDate?: string;
      endDate?: string;
      finalize?: boolean;
    }>(request);
    const staffId = sanitizeId(String(body.staffId || ''));
    const jenisPeriode = body.jenisPeriode || 'Bulanan';
    const periodeKey = String(body.periodeKey || '');
    if (!staffId || !periodeKey) return errRes('Pegawai dan periode wajib diisi.');

    const staffRow = await db.prepare('SELECT namaLengkap, jabatan, jenisPegawai FROM staff WHERE id = ? LIMIT 1').bind(staffId).first<{ namaLengkap: string; jabatan: string; jenisPegawai: string }>();
    if (!staffRow) return errRes('Pegawai tidak ditemukan.', 404);

    const rapotId = sanitizeId(`${staffId}_${jenisPeriode}_${periodeKey}`);
    const existing = await db.prepare('SELECT * FROM rapotEvaluations WHERE id = ? LIMIT 1').bind(rapotId).first<Record<string, unknown>>();
    const finalize = body.finalize !== false;
    const finalizedAt = finalize ? `${nowInfo.formattedDate} ${nowInfo.hhmm}` : '';
    const nowIso = new Date().toISOString();

    if (!existing) {
      await db
        .prepare(
          `INSERT INTO rapotEvaluations (
            id, staffId, staffNama, staffJabatan, staffUnitKerja, jenisPeriode, periodeKey, periodeLabel,
            startDate, endDate, statusEvaluasi, isFinalized, finalizedAt, finalizedBy,
            evaluatorId, evaluatorName, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          rapotId,
          staffId,
          staffRow.namaLengkap,
          staffRow.jabatan,
          staffRow.jenisPegawai,
          jenisPeriode,
          periodeKey,
          String(body.periodeLabel || periodeKey),
          String(body.startDate || ''),
          String(body.endDate || ''),
          finalize ? 'Selesai' : 'Draft',
          finalize ? 1 : 0,
          finalizedAt,
          finalize ? currentStaff.namaLengkap : '',
          currentStaff.id,
          currentStaff.namaLengkap,
          nowIso,
          nowIso
        )
        .run();
    } else {
      await db
        .prepare('UPDATE rapotEvaluations SET isFinalized = ?, statusEvaluasi = ?, finalizedAt = ?, finalizedBy = ?, updatedAt = ? WHERE id = ?')
        .bind(finalize ? 1 : 0, finalize ? 'Selesai' : 'Draft', finalizedAt, finalize ? currentStaff.namaLengkap : '', nowIso, rapotId)
        .run();
    }

    await addKinerjaHistory(db, {
      entityType: 'rapot',
      entityId: rapotId,
      staffId,
      actor: currentStaff,
      action: finalize ? 'FINALIZE' : 'UPDATE',
      toStatus: finalize ? 'Selesai' : 'Draft',
      note: `Rapot ${body.periodeLabel || periodeKey} ${finalize ? 'difinalisasi' : 'dibuka kembali'}`,
    });

    if (finalize) {
      await dispatchNotificationEvent(db, env, {
        category: 'periode_kinerja',
        staffIds: [staffId],
        title: `Rapot Kinerja Difinalisasi`,
        message: `Rapot Kinerja periode ${body.periodeLabel || periodeKey} telah difinalisasi dan siap diunduh.`,
        type: 'APPROVED',
        targetMenu: 'rapot_kinerja',
        tag: `rapot-${rapotId}`,
        createdBy: currentStaff.id,
      }).catch(() => {});
    } else {
      await dispatchNotificationEvent(db, env, {
        category: 'periode_kinerja',
        staffIds: [staffId],
        title: `Rapot Kinerja Dibuka Kembali`,
        message: `Rapot Kinerja periode ${body.periodeLabel || periodeKey} dibuka kembali untuk pembaruan evaluasi.`,
        type: 'INFO',
        targetMenu: 'rapot_kinerja',
        tag: `rapot-reopen-${rapotId}`,
        createdBy: currentStaff.id,
      }).catch(() => {});
    }

    return jsonRes({ ok: true, id: rapotId, isFinalized: finalize });
  }

  // ==========================================================
  // 9. DASHBOARD: TANGGAL PENTING, PENGUMUMAN, HISTORY & NOTIF
  // ==========================================================
  if (method === 'GET' && path === '/api/kinerja/tanggal-penting') {
    const [res, actRes] = await Promise.all([
      db.prepare('SELECT * FROM tanggalPenting ORDER BY tanggalMulai ASC').all<Record<string, unknown>>(),
      db.prepare('SELECT id, lokasi, lokasiUrl, fotoUrl FROM activities').all<Record<string, unknown>>(),
    ]);
    const actMap = new Map<string, { lokasi: string; lokasiUrl: string; fotoUrl: string }>();
    for (const a of actRes.results) {
      actMap.set(String(a.id), {
        lokasi: String(a.lokasi || ''),
        lokasiUrl: normalizeSafeDocUrl(String(a.lokasiUrl || '')),
        fotoUrl: sanitizeSafeUrl(String(a.fotoUrl || '')),
      });
    }
    const all: TanggalPentingItem[] = res.results.map((r) => {
      const actId = String(r.activityId || '');
      const linkedAct = actId ? actMap.get(actId) : undefined;
      return {
        id: String(r.id),
        namaKegiatan: String(r.namaKegiatan),
        tanggalMulai: String(r.tanggalMulai),
        tanggalSelesai: String(r.tanggalSelesai || r.tanggalMulai),
        keterangan: String(r.keterangan || ''),
        targetStaffIds: safeParse<string[]>(r.targetStaffIdsJson, []),
        isLibur: Boolean(Number(r.isLibur || 0)),
        statusAktif: r.statusAktif === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
        activityId: actId || undefined,
        lokasi: linkedAct?.lokasi || undefined,
        lokasiUrl: linkedAct?.lokasiUrl || undefined,
        fotoUrl: linkedAct?.fotoUrl || undefined,
        createdAt: String(r.createdAt || ''),
        updatedAt: String(r.updatedAt || ''),
        createdBy: String(r.createdBy || ''),
      };
    });
    if (isAdmin && url.searchParams.get('scope') === 'all') {
      return jsonRes(all);
    }
    return jsonRes(
      all.filter(
        (item) =>
          item.statusAktif === 'Aktif' &&
          (item.targetStaffIds.length === 0 || item.targetStaffIds.includes(currentStaff.id))
      )
    );
  }

  if (method === 'POST' && path === '/api/kinerja/tanggal-penting') {
    if (!isAdmin) return errRes('Hanya Administrator yang dapat mengelola Tanggal Penting.', 403);
    const body = await readJsonBody<{ item?: Partial<TanggalPentingItem>; isNew?: boolean }>(request);
    const it = body.item || {};
    const namaKegiatan = String(it.namaKegiatan || '').trim();
    const tanggalMulai = String(it.tanggalMulai || '');
    const tanggalSelesai = String(it.tanggalSelesai || tanggalMulai);
    if (!namaKegiatan || !tanggalMulai) {
      return errRes('Nama kegiatan dan tanggal kegiatan wajib diisi.');
    }
    if (tanggalSelesai < tanggalMulai) {
      return errRes('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
    }
    const id = sanitizeId(String(it.id || generateId('tgp')));
    const nowIso = new Date().toISOString();
    const targets = Array.isArray(it.targetStaffIds) ? it.targetStaffIds : [];
    const activityId = it.activityId ? sanitizeId(String(it.activityId)) : '';
    const isLibur = it.isLibur ? 1 : 0;

    if (body.isNew) {
      await db
        .prepare(
          'INSERT INTO tanggalPenting (id, namaKegiatan, tanggalMulai, tanggalSelesai, keterangan, targetStaffIdsJson, isLibur, statusAktif, activityId, createdAt, updatedAt, createdBy) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .bind(
          id,
          namaKegiatan.slice(0, 160),
          tanggalMulai,
          tanggalSelesai,
          String(it.keterangan || '').slice(0, 500),
          JSON.stringify(targets),
          isLibur,
          it.statusAktif === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
          activityId,
          nowIso,
          nowIso,
          currentStaff.id
        )
        .run();
    } else {
      await db
        .prepare(
          'UPDATE tanggalPenting SET namaKegiatan = ?, tanggalMulai = ?, tanggalSelesai = ?, keterangan = ?, targetStaffIdsJson = ?, isLibur = ?, statusAktif = ?, activityId = COALESCE(NULLIF(?, \'\'), activityId), updatedAt = ? WHERE id = ?'
        )
        .bind(
          namaKegiatan.slice(0, 160),
          tanggalMulai,
          tanggalSelesai,
          String(it.keterangan || '').slice(0, 500),
          JSON.stringify(targets),
          isLibur,
          it.statusAktif === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
          activityId,
          nowIso,
          id
        )
        .run();
    }
    if (it.statusAktif !== 'Tidak Aktif') {
      const targetStaffIds =
        targets.length > 0
          ? targets
          : (await db.prepare("SELECT id FROM staff WHERE statusPegawai = 'Aktif'").all<{ id: string }>()).results.map((r) => r.id);
      const ket = String(it.keterangan || '').trim();
      const dateStr =
        tanggalSelesai && tanggalSelesai !== tanggalMulai
          ? `${formatTanggalID(tanggalMulai)} s/d ${formatTanggalID(tanggalSelesai)}`
          : formatTanggalID(tanggalMulai);
      await dispatchNotificationEvent(db, env, {
        category: 'tanggal_penting',
        staffIds: targetStaffIds,
        title: `${body.isNew ? 'Tanggal Penting Baru' : 'Update Tanggal Penting'}: ${namaKegiatan}`,
        message: `Jadwal: ${dateStr}${ket ? ` · ${ket}` : ''}`,
        type: 'INFO',
        targetMenu: 'tanggal_penting',
        tag: `tgp-${id}`,
        eventDate: tanggalMulai,
        createdBy: currentStaff.id,
      });
    } else {
      await db
        .prepare("DELETE FROM scheduledNotifications WHERE sourceTag LIKE ? AND status = 'PENDING'")
        .bind(`tgp-${id}:%`)
        .run();
    }
    return jsonRes({ ok: true, id });
  }

  if (method === 'DELETE' && path.startsWith('/api/kinerja/tanggal-penting/')) {
    if (!isAdmin) return errRes('Hanya Administrator yang dapat menghapus Tanggal Penting.', 403);
    const id = sanitizeId(path.slice('/api/kinerja/tanggal-penting/'.length));
    await db.prepare('DELETE FROM tanggalPenting WHERE id = ?').bind(id).run();
    await db
      .prepare("DELETE FROM scheduledNotifications WHERE sourceTag LIKE ? AND status = 'PENDING'")
      .bind(`tgp-${id}:%`)
      .run();
    return jsonRes({ ok: true });
  }

  if (method === 'GET' && path === '/api/kinerja/pengumuman') {
    const res = await db.prepare('SELECT * FROM pengumuman ORDER BY updatedAt DESC').all<Record<string, unknown>>();
    const all: PengumumanItem[] = res.results.map((r) => ({
      id: String(r.id),
      judul: String(r.judul),
      isi: String(r.isi),
      targetStaffIds: safeParse<string[]>(r.targetStaffIdsJson, []),
      statusAktif: r.statusAktif === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
      createdAt: String(r.createdAt || ''),
      updatedAt: String(r.updatedAt || ''),
      createdBy: String(r.createdBy || ''),
    }));
    if (isAdmin && url.searchParams.get('scope') === 'all') {
      return jsonRes(all);
    }
    return jsonRes(
      all.filter(
        (p) =>
          p.statusAktif === 'Aktif' &&
          (p.targetStaffIds.length === 0 || p.targetStaffIds.includes(currentStaff.id))
      )
    );
  }

  if (method === 'POST' && path === '/api/kinerja/pengumuman') {
    if (!isAdmin) return errRes('Hanya Administrator yang dapat mengelola Pengumuman.', 403);
    const body = await readJsonBody<{ item?: Partial<PengumumanItem>; isNew?: boolean }>(request);
    const it = body.item || {};
    const judul = String(it.judul || '').trim();
    const isi = String(it.isi || '').trim();
    if (!judul || !isi) return errRes('Judul dan isi pengumuman wajib diisi.');
    const id = sanitizeId(String(it.id || generateId('pgm')));
    const nowIso = new Date().toISOString();
    const targets = Array.isArray(it.targetStaffIds) ? it.targetStaffIds : [];

    if (body.isNew) {
      await db
        .prepare(
          'INSERT INTO pengumuman (id, judul, isi, targetStaffIdsJson, statusAktif, createdAt, updatedAt, createdBy) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .bind(id, judul.slice(0, 140), isi.slice(0, 800), JSON.stringify(targets), it.statusAktif === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif', nowIso, nowIso, currentStaff.id)
        .run();
    } else {
      await db
        .prepare('UPDATE pengumuman SET judul = ?, isi = ?, targetStaffIdsJson = ?, statusAktif = ?, updatedAt = ? WHERE id = ?')
        .bind(judul.slice(0, 140), isi.slice(0, 800), JSON.stringify(targets), it.statusAktif === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif', nowIso, id)
        .run();
    }
    if (it.statusAktif !== 'Tidak Aktif') {
      const targetStaffIds =
        targets.length > 0
          ? targets
          : (await db.prepare("SELECT id FROM staff WHERE statusPegawai = 'Aktif'").all<{ id: string }>()).results.map((r) => r.id);
      await dispatchNotificationEvent(db, env, {
        category: 'pengumuman',
        staffIds: targetStaffIds,
        title: `Pengumuman: ${judul}`,
        message: isi.slice(0, 320),
        type: 'INFO',
        targetMenu: 'dashboard',
        tag: `pgm-${id}`,
        createdBy: currentStaff.id,
      });
    }
    return jsonRes({ ok: true, id });
  }

  if (method === 'DELETE' && path.startsWith('/api/kinerja/pengumuman/')) {
    if (!isAdmin) return errRes('Hanya Administrator yang dapat menghapus Pengumuman.', 403);
    const id = sanitizeId(path.slice('/api/kinerja/pengumuman/'.length));
    await db.prepare('DELETE FROM pengumuman WHERE id = ?').bind(id).run();
    return jsonRes({ ok: true });
  }

  // ==================== BERITA ACARA ====================
  if (method === 'GET' && path === '/api/kinerja/berita-acara') {
    if (isAdmin && url.searchParams.get('scope') === 'all') {
      const res = await db
        .prepare('SELECT * FROM beritaAcara ORDER BY tanggal DESC, createdAt DESC')
        .all<Record<string, unknown>>();
      return jsonRes(res.results.map(mapBeritaAcaraRow));
    }
    const res = await db
      .prepare('SELECT * FROM beritaAcara WHERE staffId = ? ORDER BY tanggal DESC, createdAt DESC')
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonRes(res.results.map(mapBeritaAcaraRow));
  }

  if (method === 'POST' && path === '/api/kinerja/berita-acara') {
    if (!isAdmin) return errRes('Hanya Administrator yang dapat mengelola Berita Acara.', 403);
    const body = await readJsonBody<{ item?: Partial<BeritaAcaraRecord>; isNew?: boolean }>(request);
    const it = body.item || {};
    const targetStaffId = String(it.staffId || '').trim();
    const tanggal = String(it.tanggal || '').trim();
    const kegiatan = String(it.kegiatan || '').trim();
    const keterangan = String(it.keterangan || '').trim();
    const rawBerkasUrl = String(it.berkasUrl || '').trim();
    const safeBerkasUrl = rawBerkasUrl ? normalizeSafeDocUrl(rawBerkasUrl) : '';

    if (!targetStaffId) return errRes('Pegawai wajib dipilih.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return errRes('Format tanggal wajib YYYY-MM-DD.');
    if (!kegiatan) return errRes('Nama kegiatan / jenis berita acara wajib diisi.');
    if (rawBerkasUrl && !safeBerkasUrl) return errRes('URL atau berkas tidak valid/tidak aman.');

    const targetStaff = await db
      .prepare('SELECT id, namaLengkap, jabatan FROM staff WHERE id = ? LIMIT 1')
      .bind(targetStaffId)
      .first<{ id: string; namaLengkap: string; jabatan?: string }>();
    if (!targetStaff) return errRes('Pegawai tidak ditemukan.', 404);

    const id = sanitizeId(String(it.id || generateId('ba')));
    const nowIso = new Date().toISOString();

    if (body.isNew) {
      await db
        .prepare(
          'INSERT INTO beritaAcara (id, staffId, staffNama, staffJabatan, tanggal, kegiatan, keterangan, berkasUrl, createdBy, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .bind(
          id,
          targetStaff.id,
          targetStaff.namaLengkap,
          String(targetStaff.jabatan || ''),
          tanggal,
          kegiatan.slice(0, 200),
          keterangan.slice(0, 800),
          safeBerkasUrl.slice(0, 500),
          currentStaff.id,
          nowIso,
          nowIso
        )
        .run();
    } else {
      const existing = await db
        .prepare('SELECT id FROM beritaAcara WHERE id = ? LIMIT 1')
        .bind(id)
        .first<{ id: string }>();
      if (!existing) return errRes('Data Berita Acara tidak ditemukan.', 404);
      await db
        .prepare(
          'UPDATE beritaAcara SET staffId = ?, staffNama = ?, staffJabatan = ?, tanggal = ?, kegiatan = ?, keterangan = ?, berkasUrl = ?, updatedAt = ? WHERE id = ?'
        )
        .bind(
          targetStaff.id,
          targetStaff.namaLengkap,
          String(targetStaff.jabatan || ''),
          tanggal,
          kegiatan.slice(0, 200),
          keterangan.slice(0, 800),
          safeBerkasUrl.slice(0, 500),
          nowIso,
          id
        )
        .run();
    }

    await addKinerjaHistory(db, {
      entityType: 'berita_acara',
      entityId: id,
      staffId: targetStaff.id,
      actor: currentStaff,
      action: body.isNew ? 'Menambahkan Berita Acara' : 'Memperbarui Berita Acara',
      toStatus: tanggal,
      note: kegiatan,
    });

    await dispatchNotificationEvent(db, env, {
      category: 'berita_acara',
      staffIds: [targetStaff.id],
      title: `Berita Acara: ${kegiatan}`,
      message: `Tanggal ${formatTanggalID(tanggal)}${keterangan ? ` · ${keterangan}` : ''}`,
      type: 'INFO',
      targetMenu: 'berita_acara',
      tag: `ba-${id}`,
      createdBy: currentStaff.id,
    });

    return jsonRes({ ok: true, id });
  }

  if (method === 'POST' && path === '/api/kinerja/berita-acara/sign') {
    const body = await readJsonBody<{ id?: string; signatureDataUrl?: string }>(request);
    const baId = sanitizeId(String(body.id || ''));
    const signatureDataUrl = String(body.signatureDataUrl || '');
    if (!baId || !signatureDataUrl.startsWith('data:image/')) {
      return errRes('Data tanda tangan Berita Acara tidak valid.');
    }

    const existing = await db
      .prepare('SELECT id, staffId, kegiatan, isSigned FROM beritaAcara WHERE id = ? LIMIT 1')
      .bind(baId)
      .first<{ id: string; staffId: string; kegiatan: string; isSigned: number }>();
    if (!existing) return errRes('Berita Acara tidak ditemukan.', 404);
    if (existing.staffId !== currentStaff.id) {
      return errRes('Anda hanya dapat menandatangani Berita Acara milik Anda sendiri.', 403);
    }
    if (Boolean(existing.isSigned)) {
      return errRes('Berita Acara ini sudah ditandatangani.', 400);
    }

    const nowInfo = getJakartaNowInfo();
    const signedAt = `${nowInfo.formattedDate} ${nowInfo.hhmm}`;
    await db
      .prepare('UPDATE beritaAcara SET isSigned = 1, signedAt = ?, signatureDataUrl = ?, updatedAt = ? WHERE id = ?')
      .bind(signedAt, signatureDataUrl.slice(0, 240000), nowInfo.isoNow, baId)
      .run();

    await addKinerjaHistory(db, {
      entityType: 'berita_acara',
      entityId: baId,
      staffId: currentStaff.id,
      actor: currentStaff,
      action: 'Menandatangani Berita Acara',
      toStatus: 'Sudah TTD',
      note: existing.kegiatan,
    });

    return jsonRes({ ok: true, signedAt });
  }

  if (method === 'DELETE' && path.startsWith('/api/kinerja/berita-acara/')) {
    if (!isAdmin) return errRes('Hanya Administrator yang dapat menghapus Berita Acara.', 403);
    const id = sanitizeId(path.slice('/api/kinerja/berita-acara/'.length));
    const existing = await db
      .prepare('SELECT staffId, kegiatan FROM beritaAcara WHERE id = ? LIMIT 1')
      .bind(id)
      .first<{ staffId: string; kegiatan: string }>();
    await db.prepare('DELETE FROM beritaAcara WHERE id = ?').bind(id).run();
    if (existing) {
      await addKinerjaHistory(db, {
        entityType: 'berita_acara',
        entityId: id,
        staffId: existing.staffId,
        actor: currentStaff,
        action: 'Menghapus Berita Acara',
        note: existing.kegiatan,
      });
    }
    return jsonRes({ ok: true });
  }

  if (method === 'GET' && path === '/api/kinerja/history') {
    if (isAdmin && url.searchParams.get('scope') === 'all') {
      const res = await db.prepare('SELECT * FROM kinerjaHistory ORDER BY createdAt DESC LIMIT 120').all<Record<string, unknown>>();
      return jsonRes(res.results as unknown as KinerjaHistoryItem[]);
    }
    const res = await db
      .prepare('SELECT * FROM kinerjaHistory WHERE staffId = ? ORDER BY createdAt DESC LIMIT 80')
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonRes(res.results as unknown as KinerjaHistoryItem[]);
  }

  if (method === 'GET' && path === '/api/kinerja/notifications') {
    const res = await db
      .prepare(
        "SELECT * FROM kinerjaNotifications WHERE staffId = ? AND LOWER(COALESCE(targetMenu, '')) != 'rab' AND title NOT LIKE '%RAB%' AND message NOT LIKE 'Pengajuan RAB %' ORDER BY createdAt DESC LIMIT 40"
      )
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonRes(
      res.results.map((r) => ({
        id: String(r.id),
        staffId: String(r.staffId),
        title: String(r.title),
        message: String(r.message),
        type: String(r.type),
        targetMenu: String(r.targetMenu || 'kinerja'),
        isRead: Boolean(r.isRead),
        createdAt: String(r.createdAt),
      })) as KinerjaNotificationItem[]
    );
  }

  if (method === 'POST' && path === '/api/kinerja/notifications/read') {
    const body = await readJsonBody<{ id?: string }>(request);
    if (body.id) {
      await db
        .prepare('UPDATE kinerjaNotifications SET isRead = 1 WHERE id = ? AND staffId = ?')
        .bind(sanitizeId(body.id), currentStaff.id)
        .run();
    } else {
      await db.prepare('UPDATE kinerjaNotifications SET isRead = 1 WHERE staffId = ?').bind(currentStaff.id).run();
    }
    return jsonRes({ ok: true });
  }

  if (method === 'GET' && path === '/api/kinerja/dashboard-summary') {
    await processDueScheduledNotifications(db, env).catch(() => {});
    const [
      modules,
      periodsRes,
      tplRes,
      logRes,
      kpiRes,
      progRes,
      lpjRes,
      tgpRes,
      actRes,
      pgmRes,
      notifRes,
      accessRow,
      verifTargets,
      notifControls,
    ] = await Promise.all([
      ensureModuleConfigs(db),
      db.prepare('SELECT * FROM kinerjaPeriods ORDER BY tanggalMulai ASC').all<Record<string, unknown>>(),
      db.prepare("SELECT * FROM kontrolKerjaTemplates WHERE statusAktif = 'Aktif'").all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM kontrolKerjaLogs ORDER BY updatedAt DESC').all<Record<string, unknown>>(),
      db.prepare("SELECT * FROM kpis WHERE statusAktif = 'Aktif'").all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM programKerja').all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM lpjRecords').all<Record<string, unknown>>(),
      db.prepare("SELECT * FROM tanggalPenting WHERE statusAktif = 'Aktif' ORDER BY tanggalMulai ASC").all<Record<string, unknown>>(),
      db.prepare('SELECT id, lokasi, lokasiUrl, fotoUrl FROM activities').all<Record<string, unknown>>(),
      db.prepare("SELECT * FROM pengumuman WHERE statusAktif = 'Aktif' ORDER BY updatedAt DESC").all<Record<string, unknown>>(),
      db
        .prepare(
          "SELECT * FROM kinerjaNotifications WHERE staffId = ? AND LOWER(COALESCE(targetMenu, '')) != 'rab' AND title NOT LIKE '%RAB%' AND message NOT LIKE 'Pengajuan RAB %' ORDER BY createdAt DESC LIMIT 20"
        )
        .bind(currentStaff.id)
        .all<Record<string, unknown>>(),
      db.prepare('SELECT * FROM kinerjaAccess WHERE staffId = ? LIMIT 1').bind(currentStaff.id).first<Record<string, unknown>>(),
      getVerifikatorTargetStaffIds(db, currentStaff.id),
      getNotificationControls(db),
    ]);

    const modMap = new Map(modules.map((m) => [m.modul, m]));
    const actMap = new Map<string, { lokasi: string; lokasiUrl: string; fotoUrl: string }>();
    for (const a of actRes.results) {
      actMap.set(String(a.id), {
        lokasi: String(a.lokasi || ''),
        lokasiUrl: normalizeSafeDocUrl(String(a.lokasiUrl || '')),
        fotoUrl: sanitizeSafeUrl(String(a.fotoUrl || '')),
      });
    }

    const periods = periodsRes.results.map((r) => mapPeriodRow(r, currentStaff.id, nowInfo));
    const myPeriods = periods.filter((p) => p.targetStaffIds.length === 0 || p.targetStaffIds.includes(currentStaff.id));
    const allTemplates = tplRes.results.map(mapTemplateRow);
    const allLogs = logRes.results.map(mapLogRow);
    const logKeysSet = new Set(
      allLogs.filter((l) => l.status !== 'Draft').map((l) => `${l.templateId}_${l.staffId}_${l.periodKey}`)
    );
    const draftKeysSet = new Set(
      allLogs.filter((l) => l.status === 'Draft').map((l) => `${l.templateId}_${l.staffId}_${l.periodKey}`)
    );

    const access = accessRow ? mapAccessRow(accessRow) : defaultAccessForStaff(currentStaff.id);
    const isFreelanceStaff = currentStaff.jenisPegawai === 'Pegawai Freelance';
    const canKontrol =
      !isFreelanceStaff &&
      access.statusAktif &&
      access.kontrolKerja &&
      Boolean(modMap.get('kontrol_kerja')?.isActive ?? true);
    const canKpi =
      !isFreelanceStaff &&
      access.statusAktif &&
      access.kpi &&
      Boolean(modMap.get('kpi')?.isActive ?? true);
    const canProker =
      !isFreelanceStaff &&
      access.statusAktif &&
      access.programKerja &&
      Boolean(modMap.get('program_kerja')?.isActive ?? true);
    const canLpj =
      !isFreelanceStaff &&
      access.statusAktif &&
      access.lpj &&
      Boolean(modMap.get('lpj')?.isActive ?? true);

    const allHolidayEntries = tgpRes.results.map((r) => ({
      namaKegiatan: String(r.namaKegiatan || ''),
      tanggalMulai: String(r.tanggalMulai || ''),
      tanggalSelesai: String(r.tanggalSelesai || r.tanggalMulai || ''),
      targetStaffIds: safeParse<string[]>(r.targetStaffIdsJson, []),
      isLibur: Boolean(Number(r.isLibur || 0)),
      statusAktif: 'Aktif' as const,
    }));
    const activeHolidayToday = findActiveHolidayForStaff(allHolidayEntries, currentStaff.id, nowInfo.isoDate);

    const myTemplatesToday = canKontrol && !activeHolidayToday
      ? allTemplates.filter(
          (t) =>
            t.assignedStaffIds.includes(currentStaff.id) &&
            isKontrolScheduledForDate(t, nowInfo.isoDate, nowInfo.dayKey)
        )
      : [];
    const myPendingKontrol = myTemplatesToday.filter((t) => {
      const pKey = getKontrolPeriodKeyForTemplate(t.frekuensi, nowInfo.isoDate, t.hariPelaksanaan);
      return !logKeysSet.has(`${t.id}_${currentStaff.id}_${pKey}`);
    });

    const allKpis = kpiRes.results.map(mapKpiRow);
    const myKpis = allKpis.filter((k) => k.staffId === currentStaff.id);
    const myProgs = progRes.results.map(mapProgramRow).filter((p) => p.staffId === currentStaff.id);
    const myLpjs = lpjRes.results.map(mapLpjRow).filter((l) => l.staffId === currentStaff.id);

    const periodById = new Map(myPeriods.map((p) => [p.id, p]));
    const isPeriodOpen = (p: KinerjaPeriod) =>
      p.computedStatus === 'Sedang Dibuka' || p.computedStatus === 'Hampir Ditutup';

    const openKpiPeriods = canKpi ? myPeriods.filter((p) => p.modul.includes('kpi') && isPeriodOpen(p)) : [];
    const openProkerPeriods = canProker
      ? myPeriods.filter((p) => p.modul.includes('program_kerja') && isPeriodOpen(p))
      : [];
    const openLpjPeriods = canLpj ? myPeriods.filter((p) => p.modul.includes('lpj') && isPeriodOpen(p)) : [];

    const pendingTasks: Array<{
      id: string;
      modul: 'kontrol_kerja' | 'kpi' | 'program_kerja' | 'lpj';
      title: string;
      subtitle: string;
      deadlineLabel?: string;
      periodId?: string;
      recordId?: string;
      targetMenu: string;
    }> = [];

    for (const t of myPendingKontrol) {
      const pKey = getKontrolPeriodKeyForTemplate(t.frekuensi, nowInfo.isoDate, t.hariPelaksanaan);
      const isDraft = draftKeysSet.has(`${t.id}_${currentStaff.id}_${pKey}`);
      pendingTasks.push({
        id: `kk_${t.id}`,
        modul: 'kontrol_kerja',
        title: t.nama,
        subtitle: isDraft
          ? `Kontrol Kerja (${t.frekuensi}) · Draft (belum dikirim)`
          : `Kontrol Kerja (${t.frekuensi}) · Belum diisi`,
        deadlineLabel: t.jamAkhir ? `${t.jamMulai || '07:00'}–${t.jamAkhir} WIB` : undefined,
        recordId: t.id,
        targetMenu: 'kontrol_kerja',
      });
    }

    let kpiPendingOpen = 0;
    if (canKpi && openKpiPeriods.length > 0) {
      for (const k of myKpis) {
        const needsAction = !k.realisasi.trim() || k.statusPenilaian === 'Perlu revisi';
        if (!needsAction) continue;
        const linkedPeriod = k.periodId ? periodById.get(k.periodId) : undefined;
        const kpiOpen = linkedPeriod ? isPeriodOpen(linkedPeriod) : true;
        if (!kpiOpen) continue;
        const deadlinePeriod = linkedPeriod || openKpiPeriods[0];
        kpiPendingOpen++;
        pendingTasks.push({
          id: `kpi_${k.id}`,
          modul: 'kpi',
          title: k.nomorKpi && k.nomorKpi > 0 ? `${k.nomorKpi}. ${k.namaKpi}` : k.namaKpi,
          subtitle:
            k.statusPenilaian === 'Perlu revisi'
              ? 'Perlu revisi realisasi KPI'
              : `Pengisian realisasi KPI (Target: ${k.targetNilai} ${k.satuanTarget})`,
          deadlineLabel: deadlinePeriod
            ? `Batas ${deadlinePeriod.tanggalAkhir} ${deadlinePeriod.batasWaktuJam}`
            : undefined,
          periodId: deadlinePeriod?.id,
          recordId: k.id,
          targetMenu: 'kpi',
        });
      }
    }

    let prokerPendingOpen = 0;
    if (canProker && openProkerPeriods.length > 0) {
      const seenProkerIds = new Set<string>();
      for (const pr of openProkerPeriods) {
        const inPeriod = myProgs.filter((p) => p.periodId === pr.id);
        const pendingInPeriod = inPeriod.filter((p) => p.status === 'Draft' || p.status === 'Perlu Revisi');
        for (const p of pendingInPeriod) {
          seenProkerIds.add(p.id);
          prokerPendingOpen++;
          pendingTasks.push({
            id: `proker_${p.id}`,
            modul: 'program_kerja',
            title: p.namaProgram || `Program Kerja · ${pr.namaPeriode}`,
            subtitle:
              p.status === 'Perlu Revisi'
                ? 'Program Kerja perlu revisi'
                : 'Draft Program Kerja belum diajukan',
            deadlineLabel: `Batas ${pr.tanggalAkhir} ${pr.batasWaktuJam}`,
            periodId: pr.id,
            recordId: p.id,
            targetMenu: 'program_kerja',
          });
        }
        if (inPeriod.length === 0) {
          prokerPendingOpen++;
          pendingTasks.push({
            id: `proker_open_${pr.id}`,
            modul: 'program_kerja',
            title: `Pengisian Program Kerja · ${pr.namaPeriode}`,
            subtitle: 'Belum ada Program Kerja diajukan pada periode ini',
            deadlineLabel: `Batas ${pr.tanggalAkhir} ${pr.batasWaktuJam}`,
            periodId: pr.id,
            targetMenu: 'program_kerja',
          });
        }
      }
      for (const p of myProgs) {
        if (seenProkerIds.has(p.id)) continue;
        if (!p.periodId && (p.status === 'Draft' || p.status === 'Perlu Revisi')) {
          prokerPendingOpen++;
          const pr = openProkerPeriods[0];
          pendingTasks.push({
            id: `proker_${p.id}`,
            modul: 'program_kerja',
            title: p.namaProgram || 'Program Kerja',
            subtitle:
              p.status === 'Perlu Revisi'
                ? 'Program Kerja perlu revisi'
                : 'Draft Program Kerja belum diajukan',
            deadlineLabel: pr ? `Batas ${pr.tanggalAkhir} ${pr.batasWaktuJam}` : undefined,
            periodId: pr?.id,
            recordId: p.id,
            targetMenu: 'program_kerja',
          });
        }
      }
    }

    let lpjPendingOpen = 0;
    if (canLpj && openLpjPeriods.length > 0) {
      const seenLpjIds = new Set<string>();
      for (const pr of openLpjPeriods) {
        const inPeriod = myLpjs.filter((l) => l.periodId === pr.id);
        const pendingInPeriod = inPeriod.filter((l) => l.status === 'Draft' || l.status === 'Perlu Revisi');
        for (const l of pendingInPeriod) {
          seenLpjIds.add(l.id);
          lpjPendingOpen++;
          pendingTasks.push({
            id: `lpj_${l.id}`,
            modul: 'lpj',
            title: l.namaKegiatan || l.programKerjaNama || `LPJ · ${pr.namaPeriode}`,
            subtitle:
              l.status === 'Perlu Revisi' ? 'LPJ perlu revisi' : 'Draft LPJ belum diajukan',
            deadlineLabel: `Batas ${pr.tanggalAkhir} ${pr.batasWaktuJam}`,
            periodId: pr.id,
            recordId: l.id,
            targetMenu: 'lpj',
          });
        }
        if (inPeriod.length === 0) {
          lpjPendingOpen++;
          pendingTasks.push({
            id: `lpj_open_${pr.id}`,
            modul: 'lpj',
            title: `Pengisian LPJ · ${pr.namaPeriode}`,
            subtitle: 'Belum ada laporan LPJ diajukan pada periode ini',
            deadlineLabel: `Batas ${pr.tanggalAkhir} ${pr.batasWaktuJam}`,
            periodId: pr.id,
            targetMenu: 'lpj',
          });
        }
      }
      for (const l of myLpjs) {
        if (seenLpjIds.has(l.id)) continue;
        if (!l.periodId && (l.status === 'Draft' || l.status === 'Perlu Revisi')) {
          lpjPendingOpen++;
          const pr = openLpjPeriods[0];
          pendingTasks.push({
            id: `lpj_${l.id}`,
            modul: 'lpj',
            title: l.namaKegiatan || l.programKerjaNama || 'LPJ',
            subtitle:
              l.status === 'Perlu Revisi' ? 'LPJ perlu revisi' : 'Draft LPJ belum diajukan',
            deadlineLabel: pr ? `Batas ${pr.tanggalAkhir} ${pr.batasWaktuJam}` : undefined,
            periodId: pr?.id,
            recordId: l.id,
            targetMenu: 'lpj',
          });
        }
      }
    }

    const penilaiKpis = allKpis.filter(
      (k) =>
        k.staffId !== currentStaff.id &&
        (k.penilaiId === currentStaff.id || (verifTargets.has(k.staffId) && (!k.penilaiId || k.penilaiId === 'ADMIN')))
    );
    const isPenilai = access.statusAktif && (penilaiKpis.length > 0 || verifTargets.size > 0);
    const pendingPenilaianKpiCount = isPenilai
      ? penilaiKpis.filter(
          (k) => k.realisasi && (k.statusPenilaian === 'Belum dinilai' || k.statusPenilaian === 'Perlu revisi')
        ).length
      : 0;
    const pelihatModulesCount = access.statusAktif
      ? [
          access.pelihatJurnal,
          access.pelihatKontrol,
          access.pelihatKpi,
          access.pelihatProker,
          access.pelihatLpj,
        ].filter(Boolean).length
      : 0;

    const tanggalPenting = tgpRes.results
      .map((r) => {
        const actId = String(r.activityId || '');
        const linkedAct = actId ? actMap.get(actId) : undefined;
        return {
          id: String(r.id),
          namaKegiatan: String(r.namaKegiatan),
          tanggalMulai: String(r.tanggalMulai),
          tanggalSelesai: String(r.tanggalSelesai || r.tanggalMulai),
          keterangan: String(r.keterangan || ''),
          targetStaffIds: safeParse<string[]>(r.targetStaffIdsJson, []),
          isLibur: Boolean(Number(r.isLibur || 0)),
          statusAktif: 'Aktif' as const,
          activityId: actId || undefined,
          lokasi: linkedAct?.lokasi || undefined,
          lokasiUrl: linkedAct?.lokasiUrl || undefined,
          fotoUrl: linkedAct?.fotoUrl || undefined,
          createdAt: String(r.createdAt || ''),
          updatedAt: String(r.updatedAt || ''),
        };
      })
      .filter((t) => isAdmin || t.targetStaffIds.length === 0 || t.targetStaffIds.includes(currentStaff.id));

    const pengumuman = pgmRes.results
      .map((r) => ({
        id: String(r.id),
        judul: String(r.judul),
        isi: String(r.isi),
        targetStaffIds: safeParse<string[]>(r.targetStaffIdsJson, []),
        statusAktif: 'Aktif' as const,
        updatedAt: String(r.updatedAt || ''),
      }))
      .filter((p) => isAdmin || p.targetStaffIds.length === 0 || p.targetStaffIds.includes(currentStaff.id));

    const notifications: KinerjaNotificationItem[] = notifRes.results.map((r) => ({
      id: String(r.id),
      staffId: String(r.staffId),
      title: String(r.title),
      message: String(r.message),
      type: String(r.type),
      targetMenu: String(r.targetMenu || 'kinerja'),
      isRead: Boolean(r.isRead),
      createdAt: String(r.createdAt),
    }));

    // Admin global stats
    let adminStats = undefined;
    if (isAdmin) {
      const activeStaffRes = await db.prepare("SELECT id FROM staff WHERE statusPegawai = 'Aktif'").all<{ id: string }>();
      const staffWithUnfilledKpi = new Set(allKpis.filter((k) => !k.realisasi).map((k) => k.staffId)).size;
      const allProgs = progRes.results.map(mapProgramRow);
      const allLpjs = lpjRes.results.map(mapLpjRow);

      let totalAssignedPairs = 0;
      let totalDonePairs = 0;
      for (const t of allTemplates) {
        if (!isKontrolScheduledForDate(t, nowInfo.isoDate, nowInfo.dayKey)) continue;
        const pKey = getKontrolPeriodKeyForTemplate(t.frekuensi, nowInfo.isoDate, t.hariPelaksanaan);
        for (const sid of t.assignedStaffIds) {
          if (findActiveHolidayForStaff(allHolidayEntries, sid, nowInfo.isoDate)) continue;
          totalAssignedPairs++;
          if (logKeysSet.has(`${t.id}_${sid}_${pKey}`)) totalDonePairs++;
        }
      }

      adminStats = {
        activeStaffCount: activeStaffRes.results.length,
        unfilledKpiStaffCount: staffWithUnfilledKpi,
        pendingProgramCount: allProgs.filter((p) => p.status === 'Diajukan').length,
        pendingLpjCount: allLpjs.filter((l) => l.status === 'Diajukan').length,
        kontrolTotalAssignedToday: totalAssignedPairs,
        kontrolCompletedToday: totalDonePairs,
      };
    }

    return jsonRes({
      todayIso: nowInfo.isoDate,
      tanggalPenting,
      pengumuman,
      periods: myPeriods,
      notifications,
      notifControls,
      mySummary: {
        kontrolTotalToday: myTemplatesToday.length,
        kontrolPendingToday: myPendingKontrol.length,
        kpiTotal: myKpis.length,
        kpiFilled: myKpis.filter((k) => Boolean(k.realisasi)).length,
        kpiPendingOpen,
        programCount: myProgs.length,
        prokerPendingOpen,
        lpjCount: myLpjs.length,
        lpjPendingOpen,
        izinKeluarAllowed: !isFreelanceStaff && access.statusAktif && Boolean(access.izinKeluar),
        cutiJatahTahunan: Number.isFinite(Number(currentStaff.cutiJatahTahunan))
          ? Math.max(0, Math.floor(Number(currentStaff.cutiJatahTahunan)))
          : 12,
      },
      pendingTasks,
      supervisoryAccess: {
        isPenilai,
        pendingPenilaianKpiCount,
        pelihatModulesCount,
      },
      adminStats,
    });
  }

  // ==========================================================
  // 10. IZIN KELUAR MA'HAD
  // ==========================================================
  if (method === 'GET' && path === '/api/kinerja/izin-keluar') {
    const scope = url.searchParams.get('scope') || 'mine';
    if (scope === 'all') {
      if (!isAdmin) return errRes('Akses khusus Administrator.', 403);
      const rows = await db
        .prepare('SELECT * FROM izinKeluarLogs ORDER BY tanggal DESC, createdAt DESC')
        .all<Record<string, unknown>>();
      return jsonRes(rows.results.map(mapIzinKeluarRow));
    }
    const rows = await db
      .prepare('SELECT * FROM izinKeluarLogs WHERE staffId = ? ORDER BY tanggal DESC, createdAt DESC')
      .bind(currentStaff.id)
      .all<Record<string, unknown>>();
    return jsonRes(rows.results.map(mapIzinKeluarRow));
  }

  if (method === 'POST' && path === '/api/kinerja/izin-keluar') {
    if (currentStaff.jenisPegawai === 'Pegawai Freelance') {
      return errRes("Fitur Izin Keluar Ma'had tidak tersedia untuk Pegawai Freelance.", 403);
    }
    const accRow = await db
      .prepare('SELECT statusAktif, izinKeluar FROM kinerjaAccess WHERE staffId = ? LIMIT 1')
      .bind(currentStaff.id)
      .first<{ statusAktif: number; izinKeluar?: number }>();
    if (!accRow || !accRow.statusAktif || !accRow.izinKeluar) {
      return errRes("Fitur Izin Keluar Ma'had belum diaktifkan untuk akun Anda.", 403);
    }

    const body = await readJsonBody<{
      tanggal?: string;
      keperluan?: string;
      jamMulai?: string;
      jamSelesai?: string;
      pelimpahanTugas?: string;
    }>(request);

    const tanggal = String(body.tanggal || '').trim();
    const keperluan = String(body.keperluan || '').trim().slice(0, 800);
    const jamMulai = String(body.jamMulai || '').trim();
    const jamSelesai = String(body.jamSelesai || '').trim();
    const pelimpahanTugas = String(body.pelimpahanTugas || '').trim().slice(0, 800);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
      return errRes('Tanggal izin keluar wajib diisi dengan format yang benar.');
    }
    if (!keperluan) {
      return errRes("Keperluan keluar Ma'had wajib diisi.");
    }
    if (!/^\d{2}:\d{2}$/.test(jamMulai) || !/^\d{2}:\d{2}$/.test(jamSelesai)) {
      return errRes('Jam mulai dan jam selesai keluar wajib diisi (HH:MM).');
    }
    const [sh, sm] = jamMulai.split(':').map(Number);
    const [eh, em] = jamSelesai.split(':').map(Number);
    if (sh > 23 || sm > 59 || eh > 23 || em > 59) {
      return errRes('Format jam mulai atau jam selesai tidak valid.');
    }
    const startMin = sh * 60 + sm;
    const endMin = eh * 60 + em;
    if (endMin <= startMin) {
      return errRes('Jam selesai keluar harus lebih besar dari jam mulai.');
    }
    const durasiMenit = endMin - startMin;
    if (!pelimpahanTugas) {
      return errRes('Pelimpahan tugas wajib diisi (atau tulis keterangan kondisi tugas).');
    }

    const id = generateId('izk');
    const nowIso = nowInfo.isoNow;
    await db
      .prepare(
        `INSERT INTO izinKeluarLogs (
          id, staffId, staffNama, staffJabatan, tanggal, keperluan,
          jamMulai, jamSelesai, durasiMenit, pelimpahanTugas, createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        currentStaff.id,
        currentStaff.namaLengkap,
        currentStaff.jabatan || '',
        tanggal,
        keperluan,
        jamMulai,
        jamSelesai,
        durasiMenit,
        pelimpahanTugas,
        nowIso,
        nowIso
      )
      .run();

    const controls = await getNotificationControls(db);
    const recipientIds = (controls.categories.izin_keluar?.recipientStaffIds || [])
      .map((sid) => sanitizeId(String(sid)))
      .filter((sid) => Boolean(sid));
    if (recipientIds.length > 0) {
      const jamDur = Math.floor(durasiMenit / 60);
      const sisaMin = durasiMenit % 60;
      const durasiLabel =
        jamDur > 0 && sisaMin > 0
          ? `${jamDur} jam ${sisaMin} menit`
          : jamDur > 0
            ? `${jamDur} jam`
            : `${sisaMin} menit`;
      await dispatchNotificationEvent(db, env, {
        category: 'izin_keluar',
        staffIds: recipientIds,
        title: `Laporan Izin Keluar: ${currentStaff.namaLengkap}`,
        message: `${formatTanggalID(tanggal)} (${jamMulai}–${jamSelesai} WIB · ${durasiLabel}) · Keperluan: ${keperluan} · Pelimpahan: ${pelimpahanTugas}`,
        type: 'IZIN_KELUAR',
        targetMenu: 'dashboard',
        tag: `izin-keluar-${id}`,
        createdBy: currentStaff.id,
      });
    }

    return jsonRes({ ok: true, id, durasiMenit });
  }

  if (method === 'DELETE' && path.startsWith('/api/kinerja/izin-keluar/')) {
    const id = sanitizeId(path.split('/').pop() || '');
    if (!id) return errRes('ID laporan tidak valid.');
    const existing = await db
      .prepare('SELECT id, staffId FROM izinKeluarLogs WHERE id = ? LIMIT 1')
      .bind(id)
      .first<{ id: string; staffId: string }>();
    if (!existing) return errRes('Laporan izin keluar tidak ditemukan.', 404);
    if (!isAdmin && existing.staffId !== currentStaff.id) {
      return errRes('Anda tidak memiliki izin menghapus laporan ini.', 403);
    }
    await db.prepare('DELETE FROM izinKeluarLogs WHERE id = ?').bind(id).run();
    return jsonRes({ ok: true });
  }

  return null;
}
