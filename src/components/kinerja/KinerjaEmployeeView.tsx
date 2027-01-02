import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Info,
  Lock,
  PenTool,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteLpjRecord,
  deleteProgramKerja,
  evaluateKpiRecord,
  getDashboardSummary,
  getMyKinerjaAccess,
  listBeritaAcara,
  listKinerjaPeriods,
  listKontrolLogs,
  listKontrolTemplates,
  listKpis,
  listLpjRecords,
  listPelihatJournals,
  listPelihatKontrolLogs,
  listPelihatKontrolTemplates,
  listPelihatLpjRecords,
  listPelihatProgramKerja,
  listPenilaiKontrolLogs,
  listPenilaiKontrolTemplates,
  listProgramKerja,
  markKinerjaNotificationRead,
  saveLpjRecord,
  saveProgramKerja,
  signBeritaAcara,
  submitKontrolLog,
  submitKpiRealisasi,
  uploadStaffDocument,
  type DashboardSummaryResponse,
} from '../../lib/apiService';
import {
  compareKpiByNomor,
  formatJournalTimeRange,
  formatKpiLabel,
  formatTanggalID,
  getAcademicYearOptions,
  getGoogleDriveEmbedInfo,
  getJakartaDateParts,
  getStatusBadgeClass,
  NAMA_BULAN,
  normalizeSafeDocUrl,
} from '../../lib/utils';
import {
  downloadKontrolKerjaDetailPdf,
  downloadKontrolKerjaRekapPdf,
  downloadKpiPegawaiPdf,
} from '../../lib/pdf';
import type {
  BeritaAcaraRecord,
  KinerjaAccessEntry,
  KinerjaPeriod,
  KinerjaPeriodModule,
  KontrolKerjaLog,
  KontrolKerjaTemplate,
  KpiRecord,
  KpiStatusPenilaian,
  LpjRecord,
  ProgramKerjaRecord,
  SchoolSettings,
  StaffDirectoryEntry,
  StaffProfile,
  TeachingJournal,
  WorkflowStatus,
} from '../../types/app';
import {
  formatKontrolScheduleSummary,
  getActivePeriodForModule,
  getKontrolPeriodKey,
  isKontrolScheduledForDate,
  isPeriodWritable,
} from './KinerjaPeriodUtils';
import {
  extractInlineHttpUrl,
  formatTableCellSummary,
  getTemplateKpiIds,
  type KontrolTableCellValue,
  parseKontrolChecklistItem,
  parseKontrolTemplateChecklist,
  parseTableRowResponse,
  serializeTableRowResponse,
} from '../../lib/kontrolChecklist';
import { findActiveHolidayForStaff } from '../../lib/kontrolSchedule';
import { KontrolTableFiller } from './KontrolTableViews';
import { KinerjaRapotView } from './KinerjaRapotView';
import { DokumentasiModal, type DokumentasiPreviewItem } from '../DokumentasiModal';
import { SignaturePadModal } from '../SignaturePadModal';
import { useRegisterBackOverlay } from '../../hooks/useDashboardBackNavigation';

export type KinerjaEmployeeSubtab =
  | 'jurnal_mengajar'
  | 'kontrol_kerja'
  | 'kpi'
  | 'penilaian_kpi'
  | 'program_kerja'
  | 'lpj'
  | 'rapot_kinerja'
  | 'berita_acara'
  | 'pelihat';

type PelihatModuleKey = 'jurnal' | 'kontrol' | 'kpi' | 'proker' | 'lpj';

interface KinerjaEmployeeViewProps {
  staff: StaffProfile;
  school: SchoolSettings;
  directory: StaffDirectoryEntry[];
  journals: TeachingJournal[];
  initialSubtab?: KinerjaEmployeeSubtab;
  resetMenuKey?: number;
  standaloneModule?: 'kontrol_kerja' | 'jurnal_mengajar' | 'penilaian_kpi' | 'pelihat' | null;
  onSubtabChange?: (subtab: KinerjaEmployeeSubtab | null) => void;
  onOpenKontrolKerja?: () => void;
  journalYearFilter: string;
  onChangeJournalYearFilter: (year: string) => void;
  onOpenNewJournal: () => void;
  onEditJournal: (journal: TeachingJournal) => void;
  onDeleteJournal: (id: string) => Promise<void>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
  onDataChanged?: () => Promise<void>;
}

const PeriodBanner: React.FC<{
  period: KinerjaPeriod | null;
  moduleLabel: string;
  hasRevisionItem?: boolean;
}> = ({ period, moduleLabel, hasRevisionItem }) => {
  if (!period) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
        <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
        <div>
          <p className="font-bold">Periode Pengisian {moduleLabel} Belum Dibuka</p>
          <p className="text-[11px] opacity-90">
            Hubungi Administrator untuk membuka jadwal pengisian.{hasRevisionItem ? ' Item berstatus Perlu Revisi tetap dapat diperbaiki.' : ''}
          </p>
        </div>
      </div>
    );
  }
  const open = isPeriodWritable(period);
  return (
    <div
      className={`rounded-xl border p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
        period.computedStatus === 'Hampir Ditutup'
          ? 'border-amber-300 bg-amber-50 text-amber-950'
          : open
          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
          : 'border-red-200 bg-red-50 text-red-900'
      }`}
    >
      <div className="space-y-0.5">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-bold">Periode: {period.namaPeriode}</span>
          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(period.computedStatus || 'Ditutup')}`}>
            {period.computedStatus}
          </span>
        </div>
        <p className="text-[11px] opacity-90">
          Dibuka: {formatTanggalID(period.tanggalMulai)} ({period.jamMulai || '00:00'} WIB) s/d{' '}
          {formatTanggalID(period.tanggalAkhir)} ({period.batasWaktuJam || '23:59'} WIB)
        </p>
      </div>
      <div className="text-[11px] font-bold shrink-0">
        {open ? (
          <span>
            {period.sisaHari !== undefined && period.sisaHari >= 0
              ? `Sisa waktu: ${period.sisaHari === 0 ? 'Hari terakhir' : `${period.sisaHari} hari lagi`}`
              : 'Sedang Dibuka'}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1">
            <Lock className="w-3.5 h-3.5" />
            {hasRevisionItem ? 'Terkunci (kecuali revisi)' : 'Pengisian Ditutup'}
          </span>
        )}
      </div>
    </div>
  );
};

export const KinerjaEmployeeView: React.FC<KinerjaEmployeeViewProps> = ({
  staff,
  school,
  directory,
  journals,
  initialSubtab,
  resetMenuKey,
  standaloneModule = null,
  onSubtabChange,
  onOpenKontrolKerja,
  journalYearFilter,
  onChangeJournalYearFilter,
  onOpenNewJournal,
  onEditJournal,
  onDeleteJournal,
  onFeedback,
  onDataChanged,
}) => {
  const now = getJakartaDateParts();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const [access, setAccess] = useState<KinerjaAccessEntry | null>(null);
  const [isPenilai, setIsPenilai] = useState(false);
  const [periods, setPeriods] = useState<KinerjaPeriod[]>([]);
  const [kontrolTemplates, setKontrolTemplates] = useState<KontrolKerjaTemplate[]>([]);
  const [kontrolLogs, setKontrolLogs] = useState<KontrolKerjaLog[]>([]);
  const [myKpis, setMyKpis] = useState<KpiRecord[]>([]);
  const [penilaiKpis, setPenilaiKpis] = useState<KpiRecord[]>([]);
  const [penilaiKontrolTemplates, setPenilaiKontrolTemplates] = useState<KontrolKerjaTemplate[]>([]);
  const [penilaiKontrolLogs, setPenilaiKontrolLogs] = useState<KontrolKerjaLog[]>([]);
  const [myPrograms, setMyPrograms] = useState<ProgramKerjaRecord[]>([]);
  const [myLpjs, setMyLpjs] = useState<LpjRecord[]>([]);
  const [beritaAcaraList, setBeritaAcaraList] = useState<BeritaAcaraRecord[]>([]);
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummaryResponse | null>(null);

  // Pelihat read-only datasets & filters
  const [pelihatJournals, setPelihatJournals] = useState<TeachingJournal[]>([]);
  const [pelihatKontrolTemplates, setPelihatKontrolTemplates] = useState<KontrolKerjaTemplate[]>([]);
  const [pelihatKontrolLogs, setPelihatKontrolLogs] = useState<KontrolKerjaLog[]>([]);
  const [pelihatKpis, setPelihatKpis] = useState<KpiRecord[]>([]);
  const [pelihatPrograms, setPelihatPrograms] = useState<ProgramKerjaRecord[]>([]);
  const [pelihatLpjs, setPelihatLpjs] = useState<LpjRecord[]>([]);
  const [pelihatModule, setPelihatModule] = useState<PelihatModuleKey>('jurnal');
  const [pelihatStaffFilter, setPelihatStaffFilter] = useState('ALL');
  const [pelihatSearch, setPelihatSearch] = useState('');
  const [pelihatYearFilter, setPelihatYearFilter] = useState(journalYearFilter);

  const [subtab, setSubtab] = useState<KinerjaEmployeeSubtab | null>(initialSubtab || null);

  // Confirm delete dialog
  const [confirmDelete, setConfirmDelete] = useState<{ label: string; onConfirm: () => Promise<void> } | null>(null);

  // Filters
  const [kkFilter, setKkFilter] = useState<'ALL' | 'PENDING' | 'DONE'>('PENDING');
  const [penilaiStaffFilter, setPenilaiStaffFilter] = useState('ALL');
  const [penilaiDetailStaffId, setPenilaiDetailStaffId] = useState<string | null>(null);
  const [prokerSearch, setProkerSearch] = useState('');
  const [lpjSearch, setLpjSearch] = useState('');

  // Kontrol Kerja execution modal
  const [kkModal, setKkModal] = useState<{
    template: KontrolKerjaTemplate;
    periodKey: string;
    checkedItems: boolean[];
    itemSelections: Array<'yes' | 'no' | null>;
    itemValues: Array<number | null>;
    itemNotes: string[];
    tableResponses: Array<Record<string, KontrolTableCellValue>>;
    subItemChecks: boolean[][];
    catatan: string;
    dokumentasiUrl: string;
    locked: boolean;
    isDraft?: boolean;
    submittedAt?: string;
  } | null>(null);

  // KPI realisasi modal
  const [kpiInputModal, setKpiInputModal] = useState<{
    kpi: KpiRecord;
    realisasi: string;
    catatanPegawai: string;
    dokumentasiUrl: string;
  } | null>(null);

  // Penilai KPI evaluate modal
  const [kpiEvalModal, setKpiEvalModal] = useState<{
    kpi: KpiRecord;
    statusPenilaian: KpiStatusPenilaian;
    skor: string;
    catatanPenilai: string;
  } | null>(null);
  const [kpiKontrolDetail, setKpiKontrolDetail] = useState<KpiRecord | null>(null);
  const [penilaiKkRekapModal, setPenilaiKkRekapModal] = useState<{
    kpi: KpiRecord;
    selectedTemplateId: string;
    expandedLogId: string | null;
    highlightKegiatanIndex: number | null;
    monthFilter: string;
    returnToKpi?: KpiRecord | null;
  } | null>(null);

  // Program Kerja modal
  const [prokerModal, setProkerModal] = useState<{
    isNew: boolean;
    id?: string;
    periodId: string;
    periodeLabel: string;
    namaProgram: string;
    kpiId: string;
    tujuanProgram: string;
    waktuPelaksanaan: string;
    targetProgram: string;
    sasaranProgram: string;
    keteranganTambahan: string;
    existingStatus?: WorkflowStatus;
  } | null>(null);

  // LPJ modal
  const [lpjModal, setLpjModal] = useState<{
    isNew: boolean;
    id?: string;
    periodId: string;
    periodeLabel: string;
    jenisLpj: 'PROGRAM_KERJA' | 'MANDIRI';
    programKerjaId: string;
    targetDirencanakan: string;
    namaKegiatan: string;
    ringkasanPelaksanaan: string;
    realisasiTarget: string;
    waktuPelaksanaan: string;
    kendala: string;
    solusi: string;
    dokumentasiUrl: string;
    existingStatus?: WorkflowStatus;
  } | null>(null);

  const [docPreview, setDocPreview] = useState<DokumentasiPreviewItem | null>(null);
  const seenBaStorageKey = `app_pegawai_seen_ba_${staff.id}`;
  const [seenBaKeys, setSeenBaKeys] = useState<string[]>([]);
  const [signingBa, setSigningBa] = useState<BeritaAcaraRecord | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(seenBaStorageKey);
      setSeenBaKeys(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      setSeenBaKeys([]);
    }
  }, [seenBaStorageKey]);

  useRegisterBackOverlay(Boolean(!standaloneModule && subtab !== null), () => setSubtab(null));
  useRegisterBackOverlay(Boolean(kkModal), () => setKkModal(null));
  useRegisterBackOverlay(Boolean(kpiInputModal), () => setKpiInputModal(null));
  useRegisterBackOverlay(Boolean(penilaiDetailStaffId), () => setPenilaiDetailStaffId(null));
  useRegisterBackOverlay(Boolean(kpiEvalModal), () => setKpiEvalModal(null));
  useRegisterBackOverlay(Boolean(kpiKontrolDetail), () => setKpiKontrolDetail(null));
  useRegisterBackOverlay(Boolean(penilaiKkRekapModal), () => setPenilaiKkRekapModal(null));
  useRegisterBackOverlay(Boolean(prokerModal), () => setProkerModal(null));
  useRegisterBackOverlay(Boolean(lpjModal), () => setLpjModal(null));
  useRegisterBackOverlay(Boolean(confirmDelete), () => setConfirmDelete(null));
  useRegisterBackOverlay(Boolean(docPreview), () => setDocPreview(null));
  useRegisterBackOverlay(Boolean(signingBa), () => setSigningBa(null));

  const onFeedbackRef = useRef(onFeedback);
  onFeedbackRef.current = onFeedback;

  const loadAllKinerja = useCallback(async () => {
    setLoading(true);
    try {
      const [accRes, prdRes, tplRes, logRes, kpiRes, pkRes, lpjRes, baRes, dashSumRes] = await Promise.all([
        getMyKinerjaAccess(),
        listKinerjaPeriods(false),
        listKontrolTemplates(false),
        listKontrolLogs(false),
        listKpis('mine'),
        listProgramKerja(false),
        listLpjRecords(false),
        listBeritaAcara(false).catch(() => [] as BeritaAcaraRecord[]),
        getDashboardSummary().catch(() => null),
      ]);
      setAccess(accRes.access);
      setIsPenilai(accRes.isPenilai);
      setPeriods(prdRes);
      setKontrolTemplates(tplRes);
      setKontrolLogs(logRes);
      setMyKpis([...kpiRes].sort(compareKpiByNomor));
      setMyPrograms(pkRes);
      setMyLpjs(lpjRes);
      setBeritaAcaraList(baRes);
      setDashboardSummary(dashSumRes);

      const [pKpis, pKkTpls, pKkLogs, pJrn, pTpl, pLogs, pKpiAll, pProgs, pLpjs] = await Promise.all([
        accRes.isPenilai ? listKpis('penilai') : Promise.resolve([] as KpiRecord[]),
        accRes.isPenilai ? listPenilaiKontrolTemplates().catch(() => [] as KontrolKerjaTemplate[]) : Promise.resolve([] as KontrolKerjaTemplate[]),
        accRes.isPenilai ? listPenilaiKontrolLogs().catch(() => [] as KontrolKerjaLog[]) : Promise.resolve([] as KontrolKerjaLog[]),
        accRes.access.pelihatJurnal ? listPelihatJournals().catch(() => [] as TeachingJournal[]) : Promise.resolve([] as TeachingJournal[]),
        accRes.access.pelihatKontrol
          ? listPelihatKontrolTemplates().catch(() => [] as KontrolKerjaTemplate[])
          : Promise.resolve([] as KontrolKerjaTemplate[]),
        accRes.access.pelihatKontrol
          ? listPelihatKontrolLogs().catch(() => [] as KontrolKerjaLog[])
          : Promise.resolve([] as KontrolKerjaLog[]),
        accRes.access.pelihatKpi ? listKpis('pelihat').catch(() => [] as KpiRecord[]) : Promise.resolve([] as KpiRecord[]),
        accRes.access.pelihatProker
          ? listPelihatProgramKerja().catch(() => [] as ProgramKerjaRecord[])
          : Promise.resolve([] as ProgramKerjaRecord[]),
        accRes.access.pelihatLpj ? listPelihatLpjRecords().catch(() => [] as LpjRecord[]) : Promise.resolve([] as LpjRecord[]),
      ]);
      const sortKpiByWeight = (list: KpiRecord[]) => [...list].sort(compareKpiByNomor);
      setPenilaiKpis(sortKpiByWeight(pKpis));
      setPenilaiKontrolTemplates(pKkTpls);
      setPenilaiKontrolLogs(pKkLogs);
      setPelihatJournals(pJrn);
      setPelihatKontrolTemplates(pTpl);
      setPelihatKontrolLogs(pLogs);
      setPelihatKpis(sortKpiByWeight(pKpiAll));
      setPelihatPrograms(pProgs);
      setPelihatLpjs(pLpjs);
    } catch (err) {
      onFeedbackRef.current('err', err instanceof Error ? err.message : 'Gagal memuat data modul Kinerja.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllKinerja();
  }, [loadAllKinerja]);

  const pelihatModules = useMemo(() => {
    if (!access) return [] as { key: PelihatModuleKey; label: string }[];
    const list: { key: PelihatModuleKey; label: string }[] = [];
    if (access.pelihatJurnal) list.push({ key: 'jurnal', label: 'Jurnal Mengajar' });
    if (access.pelihatKontrol) list.push({ key: 'kontrol', label: 'Kontrol Kerja' });
    if (access.pelihatKpi) list.push({ key: 'kpi', label: 'KPI' });
    if (access.pelihatProker) list.push({ key: 'proker', label: 'Program Kerja' });
    if (access.pelihatLpj) list.push({ key: 'lpj', label: 'LPJ' });
    return list;
  }, [access]);

  useEffect(() => {
    if (pelihatModules.length > 0 && !pelihatModules.some((m) => m.key === pelihatModule)) {
      setPelihatModule(pelihatModules[0].key);
    }
  }, [pelihatModules, pelihatModule]);

  const getNotifSubtabs = useCallback((n: { targetMenu?: string; title?: string; message?: string }): KinerjaEmployeeSubtab[] => {
    const tm = String(n.targetMenu || '').toLowerCase();
    if (tm === 'kpi' || tm === 'program_kerja' || tm === 'lpj' || tm === 'rapot_kinerja' || tm === 'berita_acara') {
      return [tm as KinerjaEmployeeSubtab];
    }
    const text = `${n.title || ''} ${n.message || ''}`.toLowerCase();
    const matched: KinerjaEmployeeSubtab[] = [];
    if (text.includes('program_kerja') || text.includes('program kerja') || text.includes('proker')) {
      matched.push('program_kerja');
    }
    if (text.includes('lpj')) matched.push('lpj');
    if (text.includes('rapot')) matched.push('rapot_kinerja');
    if (text.includes('berita acara')) matched.push('berita_acara');
    if (text.includes('kpi')) matched.push('kpi');
    return matched;
  }, []);

  const KINERJA_SUBTAB_TARGET_MENUS = useMemo(
    () =>
      new Set([
        'kinerja',
        'kpi',
        'program_kerja',
        'lpj',
        'rapot_kinerja',
        'berita_acara',
        'periode_kinerja',
      ]),
    []
  );

  const notifIdsBySubtab = useMemo(() => {
    const map: Record<string, string[]> = {
      kpi: [],
      program_kerja: [],
      lpj: [],
      rapot_kinerja: [],
      berita_acara: [],
    };
    const unread = (dashboardSummary?.notifications || []).filter(
      (n) => !n.isRead && KINERJA_SUBTAB_TARGET_MENUS.has(String(n.targetMenu || '').toLowerCase())
    );
    for (const n of unread) {
      const targets = getNotifSubtabs(n);
      for (const t of targets) {
        if (!map[t]) map[t] = [];
        map[t].push(n.id);
      }
    }
    return map;
  }, [dashboardSummary?.notifications, getNotifSubtabs, KINERJA_SUBTAB_TARGET_MENUS]);

  const openModuleSubtab = useCallback(
    (targetKey: KinerjaEmployeeSubtab) => {
      setSubtab(targetKey);
      const idsToMark = notifIdsBySubtab[targetKey] || [];
      if (idsToMark.length > 0) {
        const idSet = new Set(idsToMark);
        setDashboardSummary((prev) =>
          prev
            ? {
                ...prev,
                notifications: prev.notifications.map((n) => (idSet.has(n.id) ? { ...n, isRead: true } : n)),
              }
            : prev
        );
        void Promise.all(idsToMark.map((nid) => markKinerjaNotificationRead(nid).catch(() => {}))).then(() => {
          if (onDataChanged) void onDataChanged();
        });
      }
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    },
    [notifIdsBySubtab, onDataChanged]
  );

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [subtab, standaloneModule]);

  const openPeriodCounts = useMemo(() => {
    const isPeriodOpen = (p: KinerjaPeriod) =>
      p.computedStatus === 'Sedang Dibuka' || p.computedStatus === 'Hampir Ditutup';
    const periodMap = new Map(periods.map((p) => [p.id, p]));

    const openKpi = periods.filter((p) => p.modul.includes('kpi') && isPeriodOpen(p));
    let kpiPending = 0;
    if (openKpi.length > 0) {
      for (const k of myKpis) {
        const needsAction = !k.realisasi.trim() || k.statusPenilaian === 'Perlu revisi';
        if (!needsAction) continue;
        const linked = k.periodId ? periodMap.get(k.periodId) : undefined;
        if (linked ? isPeriodOpen(linked) : true) {
          kpiPending++;
        }
      }
    }

    const openProker = periods.filter((p) => p.modul.includes('program_kerja') && isPeriodOpen(p));
    let prokerPending = 0;
    if (openProker.length > 0) {
      const seenP = new Set<string>();
      for (const pr of openProker) {
        const inP = myPrograms.filter((p) => p.periodId === pr.id);
        for (const p of inP) {
          if (p.status === 'Draft' || p.status === 'Perlu Revisi') {
            seenP.add(p.id);
            prokerPending++;
          }
        }
        if (inP.length === 0) prokerPending++;
      }
      for (const p of myPrograms) {
        if (!seenP.has(p.id) && !p.periodId && (p.status === 'Draft' || p.status === 'Perlu Revisi')) {
          prokerPending++;
        }
      }
    }

    const openLpj = periods.filter((p) => p.modul.includes('lpj') && isPeriodOpen(p));
    let lpjPending = 0;
    if (openLpj.length > 0) {
      const seenL = new Set<string>();
      for (const pr of openLpj) {
        const inP = myLpjs.filter((l) => l.periodId === pr.id);
        for (const l of inP) {
          if (l.status === 'Draft' || l.status === 'Perlu Revisi') {
            seenL.add(l.id);
            lpjPending++;
          }
        }
        if (inP.length === 0) lpjPending++;
      }
      for (const l of myLpjs) {
        if (!seenL.has(l.id) && !l.periodId && (l.status === 'Draft' || l.status === 'Perlu Revisi')) {
          lpjPending++;
        }
      }
    }

    return { kpiPending, prokerPending, lpjPending };
  }, [periods, myKpis, myPrograms, myLpjs]);

  const visibleTabs = useMemo(() => {
    if (!access)
      return [] as {
        key: KinerjaEmployeeSubtab;
        label: string;
        subtitle: string;
        icon: React.ComponentType<{ className?: string }>;
        badge?: number;
      }[];

    const moduleTabs: {
      key: KinerjaEmployeeSubtab;
      label: string;
      subtitle: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
    }[] = [];
    if (access.kpi) {
      const badgeCount = openPeriodCounts.kpiPending;
      moduleTabs.push({
        key: 'kpi',
        label: 'KPI',
        subtitle: myKpis.length > 0 ? `${myKpis.length} indikator target` : 'Target & realisasi',
        icon: Target,
        badge: badgeCount > 0 ? badgeCount : undefined,
      });
    }
    if (access.rapotKinerja) {
      const notifCount = notifIdsBySubtab.rapot_kinerja?.length || 0;
      moduleTabs.push({
        key: 'rapot_kinerja',
        label: 'Rapot Kinerja',
        subtitle: 'Evaluasi & rapot',
        icon: Award,
        badge: notifCount > 0 ? notifCount : undefined,
      });
    }
    const unsignedBaCount = beritaAcaraList.filter((b) => !b.isSigned).length;

    moduleTabs.push({
      key: 'berita_acara',
      label: 'Berita Acara',
      subtitle: beritaAcaraList.length > 0 ? `${beritaAcaraList.length} catatan` : 'Catatan resmi',
      icon: FileText,
      badge: unsignedBaCount > 0 ? unsignedBaCount : undefined,
    });
    if (access.programKerja) {
      const badgeCount = openPeriodCounts.prokerPending;
      moduleTabs.push({
        key: 'program_kerja',
        label: 'Program Kerja',
        subtitle: myPrograms.length > 0 ? `${myPrograms.length} program kerja` : 'Rencana kegiatan',
        icon: FolderKanban,
        badge: badgeCount > 0 ? badgeCount : undefined,
      });
    }
    if (access.lpj) {
      const badgeCount = openPeriodCounts.lpjPending;
      moduleTabs.push({
        key: 'lpj',
        label: 'LPJ',
        subtitle: myLpjs.length > 0 ? `${myLpjs.length} laporan LPJ` : 'Pertanggungjawaban',
        icon: FileSpreadsheet,
        badge: badgeCount > 0 ? badgeCount : undefined,
      });
    }

    return moduleTabs;
  }, [
    access,
    openPeriodCounts,
    myKpis.length,
    myPrograms.length,
    myLpjs.length,
    beritaAcaraList,
    notifIdsBySubtab.rapot_kinerja,
  ]);

  const lastAppliedInitialRef = useRef<KinerjaEmployeeSubtab | undefined>(undefined);

  useEffect(() => {
    if (resetMenuKey !== undefined && resetMenuKey > 0) {
      lastAppliedInitialRef.current = undefined;
      setSubtab(null);
    }
  }, [resetMenuKey]);

  useEffect(() => {
    if (standaloneModule) return;
    if (!initialSubtab) {
      lastAppliedInitialRef.current = undefined;
    } else if (
      initialSubtab !== lastAppliedInitialRef.current &&
      visibleTabs.some((t) => t.key === initialSubtab)
    ) {
      lastAppliedInitialRef.current = initialSubtab;
      setSubtab(initialSubtab);
    } else if (visibleTabs.length > 0 && subtab !== null && !visibleTabs.some((t) => t.key === subtab)) {
      setSubtab(null);
    }
  }, [standaloneModule, initialSubtab, visibleTabs, subtab]);

  useEffect(() => {
    onSubtabChange?.(standaloneModule ? null : subtab);
  }, [standaloneModule, subtab, onSubtabChange]);

  const effectiveSubtab: KinerjaEmployeeSubtab | null = standaloneModule || subtab;

  useEffect(() => {
    if (!effectiveSubtab) return;
    const idsToMark = notifIdsBySubtab[effectiveSubtab] || [];
    if (idsToMark.length === 0) return;
    const idSet = new Set(idsToMark);
    setDashboardSummary((prev) =>
      prev
        ? {
            ...prev,
            notifications: prev.notifications.map((n) => (idSet.has(n.id) ? { ...n, isRead: true } : n)),
          }
        : prev
    );
    void Promise.all(idsToMark.map((nid) => markKinerjaNotificationRead(nid).catch(() => {}))).then(() => {
      if (onDataChanged) void onDataChanged();
    });
  }, [effectiveSubtab, notifIdsBySubtab, onDataChanged]);

  useEffect(() => {
    if (effectiveSubtab !== 'berita_acara' || beritaAcaraList.length === 0) return;
    const allSigs = beritaAcaraList.map((b) => `${b.id}:${b.updatedAt || b.createdAt || b.tanggal}`);
    setSeenBaKeys((prev) => {
      const prevSet = new Set(prev);
      const hasNew = allSigs.some((s) => !prevSet.has(s));
      if (!hasNew) return prev;
      const merged = Array.from(new Set([...prev, ...allSigs]));
      try {
        localStorage.setItem(seenBaStorageKey, JSON.stringify(merged));
      } catch {
        // ignore storage quota errors
      }
      return merged;
    });
  }, [effectiveSubtab, beritaAcaraList, seenBaStorageKey]);

  const activeTabMeta = useMemo(
    () => (effectiveSubtab ? visibleTabs.find((t) => t.key === effectiveSubtab) || null : null),
    [effectiveSubtab, visibleTabs]
  );

  const notifyChanged = async () => {
    await loadAllKinerja();
    if (onDataChanged) await onDataChanged();
  };

  // Period lookup helpers
  const periodFor = (modul: KinerjaPeriodModule) => getActivePeriodForModule(periods, modul);
  const kpiPeriod = useMemo(() => periodFor('kpi'), [periods]);
  const prokerPeriod = useMemo(() => periodFor('program_kerja'), [periods]);
  const lpjPeriod = useMemo(() => periodFor('lpj'), [periods]);

  // Filtered Journals
  const filteredJournals = useMemo(
    () => journals.filter((j) => j.tahunAjaran === journalYearFilter),
    [journals, journalYearFilter]
  );

  // KPI summary calculation
  const kpiSummary = useMemo(() => {
    const totalBobot = myKpis.reduce((s, k) => s + Number(k.bobot || 0), 0);
    const totalNilaiTertimbang = myKpis.reduce((s, k) => s + Number(k.nilaiTertimbang || 0), 0);
    return {
      totalBobot: Math.round(totalBobot * 10) / 10,
      totalNilaiTertimbang: Number(totalNilaiTertimbang.toFixed(2)),
    };
  }, [myKpis]);

  // Rapot selectable staff: strictly self only (Verifikator/Penilai is KPI-only)
  const rapotSelectableStaff = useMemo(() => {
    const selfEntry: StaffDirectoryEntry = directory.find((d) => d.id === staff.id) || {
      id: staff.id,
      uid: staff.uid,
      username: staff.username,
      niy: staff.niy,
      namaLengkap: staff.namaLengkap,
      jabatan: staff.jabatan,
      jenisPegawai: staff.jenisPegawai,
      statusPegawai: staff.statusPegawai,
      statusAkun: staff.statusAkun,
      isKepalaUnit: staff.isKepalaUnit,
      tanggalMulaiBekerja: staff.tanggalMulaiBekerja,
      tanggalAkhirKontrak: staff.tanggalAkhirKontrak,
      tempatLahir: staff.tempatLahir,
      tanggalLahir: staff.tanggalLahir,
      noWa: staff.noWa,
      email: staff.email,
      alamatRumah: staff.alamatRumah,
      pendidikanTerakhir: staff.pendidikanTerakhir,
      jadwalKerja: staff.jadwalKerja,
    };
    return [selfEntry];
  }, [directory, staff]);

  // Helper file upload for documentation
  const handleFileUpload = async (file: File | null, onUrl: (url: string) => void) => {
    if (!file) return;
    setUploadingDoc(true);
    try {
      const url = await uploadStaffDocument(file, 'kinerja');
      onUrl(url);
      onFeedback('ok', 'Berkas dokumentasi berhasil diunggah.');
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal mengunggah dokumentasi.');
    } finally {
      setUploadingDoc(false);
    }
  };

  // --- Action Handlers ---
  const [kkSaveMode, setKkSaveMode] = useState<'draft' | 'submit' | null>(null);
  const handleSaveKontrolKerja = async (mode: 'draft' | 'submit') => {
    if (!kkModal || kkModal.locked) return;
    setSaving(true);
    setKkSaveMode(mode);
    try {
      const parsedModalTpl = parseKontrolTemplateChecklist(kkModal.template.checklist);
      const finalItemNotes =
        parsedModalTpl.templateMode === 'table' && parsedModalTpl.table
          ? parsedModalTpl.table.rows.map((_, rIdx) =>
              serializeTableRowResponse(kkModal.tableResponses[rIdx] || {})
            )
          : kkModal.itemNotes;
      const res = await submitKontrolLog({
        templateId: kkModal.template.id,
        periodKey: kkModal.periodKey,
        checkedItems: kkModal.checkedItems,
        itemValues: kkModal.itemValues,
        itemNotes: finalItemNotes,
        subItemChecks: kkModal.subItemChecks,
        catatan: kkModal.catatan,
        dokumentasiUrl: kkModal.dokumentasiUrl,
        mode,
      });
      if (mode === 'draft') {
        onFeedback(
          'ok',
          `Draft Kontrol Kerja "${kkModal.template.nama}" tersimpan (${res.persentase}%). Pengisian masih bisa dilanjutkan nanti.`
        );
      } else {
        onFeedback(
          'ok',
          `Kontrol Kerja "${kkModal.template.nama}" berhasil dikirim (${res.persentase}% · ${res.status}${res.isTerlambat ? ' · Terlambat' : ''}) dan sekarang ditutup.`
        );
      }
      setKkModal(null);
      await notifyChanged();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan Kontrol Kerja.');
    } finally {
      setSaving(false);
      setKkSaveMode(null);
    }
  };

  const handleSaveKpiRealisasi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kpiInputModal) return;
    setSaving(true);
    try {
      await submitKpiRealisasi(kpiInputModal.kpi.id, {
        realisasi: kpiInputModal.realisasi,
        catatanPegawai: kpiInputModal.catatanPegawai,
        dokumentasiUrl: kpiInputModal.dokumentasiUrl,
      });
      onFeedback('ok', `Realisasi KPI "${kpiInputModal.kpi.namaKpi}" berhasil dikirim.`);
      setKpiInputModal(null);
      await notifyChanged();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan realisasi KPI.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveKpiEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kpiEvalModal) return;
    setSaving(true);
    try {
      const skorVal = kpiEvalModal.skor.trim() === '' ? null : Number(kpiEvalModal.skor);
      const res = await evaluateKpiRecord(kpiEvalModal.kpi.id, {
        statusPenilaian: kpiEvalModal.statusPenilaian,
        skor: skorVal,
        catatanPenilai: kpiEvalModal.catatanPenilai,
      });
      onFeedback('ok', `Penilaian KPI disimpan (Nilai Tertimbang: ${res.nilaiTertimbang}).`);
      setKpiEvalModal(null);
      await notifyChanged();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan penilaian KPI.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProker = async (status: 'Draft' | 'Diajukan') => {
    if (!prokerModal) return;
    setSaving(true);
    try {
      await saveProgramKerja(
        {
          id: prokerModal.id,
          periodId: prokerModal.periodId,
          periodeLabel: prokerModal.periodeLabel,
          namaProgram: prokerModal.namaProgram,
          kpiId: prokerModal.kpiId,
          tujuanProgram: prokerModal.tujuanProgram,
          waktuPelaksanaan: prokerModal.waktuPelaksanaan,
          targetProgram: prokerModal.targetProgram,
          sasaranProgram: prokerModal.sasaranProgram,
          keteranganTambahan: prokerModal.keteranganTambahan,
          status,
        },
        prokerModal.isNew
      );
      onFeedback('ok', status === 'Diajukan' ? 'Program Kerja berhasil diajukan ke Admin.' : 'Draft Program Kerja disimpan.');
      setProkerModal(null);
      await notifyChanged();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan Program Kerja.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLpj = async (status: 'Draft' | 'Diajukan') => {
    if (!lpjModal) return;
    setSaving(true);
    try {
      await saveLpjRecord(
        {
          id: lpjModal.id,
          periodId: lpjModal.periodId,
          periodeLabel: lpjModal.periodeLabel,
          jenisLpj: lpjModal.jenisLpj,
          programKerjaId: lpjModal.jenisLpj === 'PROGRAM_KERJA' ? lpjModal.programKerjaId : '',
          targetDirencanakan: lpjModal.jenisLpj === 'MANDIRI' ? lpjModal.targetDirencanakan : undefined,
          namaKegiatan: lpjModal.namaKegiatan,
          ringkasanPelaksanaan: lpjModal.ringkasanPelaksanaan,
          realisasiTarget: lpjModal.realisasiTarget,
          waktuPelaksanaan: lpjModal.waktuPelaksanaan,
          kendala: lpjModal.kendala,
          solusi: lpjModal.solusi,
          dokumentasiUrl: lpjModal.dokumentasiUrl,
          status,
        },
        lpjModal.isNew
      );
      onFeedback('ok', status === 'Diajukan' ? 'LPJ berhasil diajukan ke Admin.' : 'Draft LPJ berhasil disimpan.');
      setLpjModal(null);
      await notifyChanged();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan LPJ.');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !access) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-[#6B7280]">
        Memuat modul Kinerja...
      </div>
    );
  }

  if (!standaloneModule && visibleTabs.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
        <Lock className="w-8 h-8 text-slate-400 mx-auto" />
        <h3 className="font-bold text-sm text-[#1F2937]">Menu Kinerja Belum Diaktifkan</h3>
        <p className="text-xs text-[#6B7280]">
          Saat ini Administrator belum mengaktifkan submenu Kinerja untuk akun Anda.
        </p>
      </div>
    );
  }

  if (standaloneModule === 'kontrol_kerja' && access && !access.kontrolKerja) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
        <Lock className="w-8 h-8 text-slate-400 mx-auto" />
        <h3 className="font-bold text-sm text-[#1F2937]">Menu Kontrol Kerja Belum Diaktifkan</h3>
        <p className="text-xs text-[#6B7280]">
          Hubungi Administrator untuk mengaktifkan akses Kontrol Kerja untuk akun Anda.
        </p>
      </div>
    );
  }

  if (standaloneModule === 'jurnal_mengajar' && access && !access.jurnalMengajar) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
        <Lock className="w-8 h-8 text-slate-400 mx-auto" />
        <h3 className="font-bold text-sm text-[#1F2937]">Menu Jurnal Mengajar Belum Diaktifkan</h3>
        <p className="text-xs text-[#6B7280]">
          Hubungi Administrator untuk mengaktifkan akses Jurnal Mengajar untuk akun Anda.
        </p>
      </div>
    );
  }

  if (standaloneModule === 'penilaian_kpi' && access && !isPenilai) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
        <Lock className="w-8 h-8 text-slate-400 mx-auto" />
        <h3 className="font-bold text-sm text-[#1F2937]">Akses Verifikator KPI Belum Aktif</h3>
        <p className="text-xs text-[#6B7280]">
          Anda belum ditunjuk sebagai Verifikator / Penilai KPI pegawai lain.
        </p>
      </div>
    );
  }

  if (standaloneModule === 'pelihat' && access && pelihatModules.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
        <Lock className="w-8 h-8 text-slate-400 mx-auto" />
        <h3 className="font-bold text-sm text-[#1F2937]">Akses Pelihat Data Belum Aktif</h3>
        <p className="text-xs text-[#6B7280]">
          Anda belum ditunjuk sebagai Pelihat untuk modul Jurnal, Kontrol Kerja, KPI, Proker, maupun LPJ.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Menu Kinerja Hub: Clear Summary, Scannable Menu Cards & Readable Deadlines */}
      {!standaloneModule && subtab === null && (
        <div className="space-y-4">
          {/* Daftar Menu Kinerja (Scannable Cards with Plain Descriptions) */}
          <section className="print:hidden bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#111827]">Pilih Menu Kinerja</h3>
                <p className="text-[11px] text-[#6B7280]">Ketuk salah satu menu untuk membuka halaman pengisian atau melihat laporan.</p>
              </div>
              <button
                type="button"
                onClick={() => void loadAllKinerja()}
                disabled={loading}
                title="Muat ulang informasi"
                className="p-2 rounded-xl border border-slate-200 text-[#1F2937] hover:bg-slate-50 shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
              {visibleTabs.map((t) => {
                const Icon = t.icon;
                const plainDesc =
                  t.key === 'kpi'
                    ? 'Isi realisasi & bukti capaian target kerja'
                    : t.key === 'program_kerja'
                    ? 'Susun rencana program kerja Anda'
                    : t.key === 'lpj'
                    ? 'Laporkan hasil pelaksanaan & dokumentasi'
                    : t.key === 'rapot_kinerja'
                    ? 'Lihat hasil evaluasi & nilai akhir kinerja'
                    : t.key === 'berita_acara'
                    ? 'Baca & tandatangani catatan resmi'
                    : t.subtitle;
                const iconTone =
                  t.key === 'kpi'
                    ? 'bg-blue-50 text-[#093275] border-blue-200'
                    : t.key === 'program_kerja'
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : t.key === 'lpj'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : t.key === 'rapot_kinerja'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200';
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => openModuleSubtab(t.key)}
                    className="group w-full flex items-center gap-3.5 px-4 py-3.5 bg-white hover:bg-blue-50/40 active:bg-slate-50 text-left transition-colors"
                  >
                    <span className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${iconTone}`}>
                      <Icon className="w-5 h-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-[#111827]">{t.label}</span>
                        {t.badge !== undefined && t.badge > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-bold tabular-nums">
                            {t.badge} perlu tindakan
                          </span>
                        )}
                      </div>
                      <span className="block text-xs text-[#6B7280] mt-0.5 truncate">{plainDesc}</span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-[#093275] shrink-0" />
                  </button>
                );
              })}
            </div>
          </section>

          {/* Card 3: Jadwal & Batas Waktu Pengisian */}
          {dashboardSummary && (
            <section className="print:hidden bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-[#093275] shrink-0" />
                <div>
                  <h3 className="text-sm font-extrabold text-[#111827]">Jadwal &amp; Batas Pengisian</h3>
                  <p className="text-[11px] text-[#6B7280]">Pastikan Anda mengisi sebelum batas waktu periode berakhir.</p>
                </div>
              </div>

              {dashboardSummary.periods.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-[#6B7280] text-center">
                  Belum ada jadwal periode pengisian Kinerja yang dibuka saat ini.
                </div>
              ) : (
                <div className="space-y-2">
                  {dashboardSummary.periods.map((pr) => {
                    const firstMod = pr.modul[0];
                    const targetSubtab: KinerjaEmployeeSubtab =
                      firstMod === 'program_kerja'
                        ? 'program_kerja'
                        : firstMod === 'lpj'
                        ? 'lpj'
                        : 'kpi';
                    const modulLabelMap: Record<string, string> = {
                      kpi: 'KPI',
                      program_kerja: 'Program Kerja',
                      lpj: 'LPJ',
                      rapot_kinerja: 'Rapot Kinerja',
                    };
                    const readableModules = pr.modul
                      .map((m) => modulLabelMap[m] || m.replace(/_/g, ' '))
                      .join(', ');
                    const isOpen = pr.computedStatus === 'Sedang Dibuka' || pr.computedStatus === 'Hampir Ditutup';
                    return (
                      <div
                        key={pr.id}
                        className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-[#1F2937]">{pr.namaPeriode}</span>
                            <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[#093275] text-[10px] font-semibold">
                              Untuk: {readableModules}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#6B7280]">
                            Buka: <strong>{formatTanggalID(pr.tanggalMulai)}</strong> ({pr.jamMulai || '00:00'} WIB) — Batas:{' '}
                            <strong>{formatTanggalID(pr.tanggalAkhir)}</strong> ({pr.batasWaktuJam || '23:59'} WIB)
                            {pr.sisaHari !== undefined && pr.sisaHari >= 0 ? ` · Sisa ${pr.sisaHari} hari lagi` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(pr.computedStatus || 'Ditutup')}`}>
                            {pr.computedStatus}
                          </span>
                          {isOpen && visibleTabs.some((vt) => vt.key === targetSubtab) && (
                            <button
                              type="button"
                              onClick={() => openModuleSubtab(targetSubtab)}
                              className="px-3 py-1.5 rounded-lg bg-[#093275] text-white text-[11px] font-semibold hover:bg-[#062152]"
                            >
                              Isi Sekarang
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Dedicated Page Header Bar when a Menu Kinerja subpage is open */}
      {!standaloneModule && subtab !== null && (
        <div className="print:hidden flex items-center justify-between gap-2 bg-white rounded-2xl border border-slate-200 px-3.5 py-2.5 shadow-sm">
          {activeTabMeta ? (
            <span className="text-xs font-bold text-[#093275] bg-blue-50 px-2.5 py-1 rounded-lg">
              {activeTabMeta.label}
            </span>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={() => void loadAllKinerja()}
            disabled={loading}
            title="Muat ulang data"
            className="p-1.5 rounded-lg border border-slate-200 text-[#1F2937] hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      )}

      {/* 1. JURNAL MENGAJAR (Compact Table) */}
      {effectiveSubtab === 'jurnal_mengajar' && (
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#1F2937]">Jurnal Mengajar</h3>
              <p className="text-xs text-[#6B7280]">Catatan KBM pribadi milik {staff.namaLengkap}</p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={journalYearFilter}
                onChange={(e) => onChangeJournalYearFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                {getAcademicYearOptions().map((ta) => (
                  <option key={ta} value={ta}>
                    TA {ta}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onOpenNewJournal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#093275] text-white text-xs font-bold hover:bg-[#062152]"
              >
                <Plus className="w-4 h-4" />
                Absen Mengajar
              </button>
            </div>
          </div>

          {filteredJournals.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B7280]">
              Belum ada jurnal mengajar pada tahun ajaran {journalYearFilter}.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#093275] text-white">
                  <tr>
                    <th className="py-2 px-2.5 whitespace-nowrap">Tanggal</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Jam</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Santri Kelas</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Mata Pelajaran</th>
                    <th className="py-2 px-2.5">Materi Pelajaran</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Absen Santri</th>
                    <th className="py-2 px-2.5 text-center whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredJournals.map((j) => (
                    <tr key={j.id} className="hover:bg-slate-50/80 align-top">
                      <td className="py-2 px-2.5 font-mono-tabular whitespace-nowrap text-[#374151]">
                        {formatTanggalID(j.tanggalMengajar)}
                      </td>
                      <td className="py-2 px-2.5 font-mono-tabular whitespace-nowrap text-[#093275] font-semibold">
                        {formatJournalTimeRange(j.jamMulai, j.jamSelesai)}
                      </td>
                      <td className="py-2 px-2.5 font-medium text-[#374151] whitespace-nowrap">
                        {j.santriKelas || '-'}
                      </td>
                      <td className="py-2 px-2.5 font-bold text-[#1F2937] whitespace-nowrap">{j.mataPelajaran}</td>
                      <td className="py-2 px-2.5 text-[#374151] min-w-[180px]">{j.materiPelajaran}</td>
                      <td className="py-2 px-2.5 text-[#6B7280]">{j.santriAbsen || 'Nihil'}</td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEditJournal(j)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
                            title="Edit Jurnal"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                label: `jurnal "${j.mataPelajaran}" (${formatTanggalID(j.tanggalMengajar)})`,
                                onConfirm: () => onDeleteJournal(j.id),
                              })
                            }
                            className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                            title="Hapus Jurnal"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 2. KONTROL KERJA */}
      {effectiveSubtab === 'kontrol_kerja' && (() => {
        const activeHolidayToday = findActiveHolidayForStaff(
          dashboardSummary?.tanggalPenting || [],
          staff.id,
          now.isoDate
        );
        const kkEntries = kontrolTemplates.map((tpl) => {
          const periodKey = getKontrolPeriodKey(tpl.frekuensi, now.isoDate, tpl.hariPelaksanaan);
          const scheduledToday = !activeHolidayToday && isKontrolScheduledForDate(tpl, now.isoDate, now.dayKey);
          const log = kontrolLogs.find((l) => l.templateId === tpl.id && l.periodKey === periodKey) || null;
          return { tpl, periodKey, scheduledToday, log };
        });
        const pendingActiveCount = kkEntries.filter(
          ({ scheduledToday, log }) => scheduledToday && (!log || log.status === 'Draft')
        ).length;
        const doneCount = kkEntries.filter(({ log }) => Boolean(log && log.status !== 'Draft')).length;
        const filteredKkEntries = kkEntries.filter(({ log, scheduledToday }) => {
          if (kkFilter === 'PENDING') return scheduledToday && (!log || log.status === 'Draft');
          if (kkFilter === 'DONE') return Boolean(log && log.status !== 'Draft');
          return true;
        });

        return (
        <section className="space-y-4">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-[#1F2937]">Kontrol Kerja Rutin</h3>
                  {pendingActiveCount > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-red-600 text-white text-[10px] font-bold tabular-nums">
                      {pendingActiveCount} aktif belum diisi
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#6B7280]">
                  Menampilkan kontrol kerja aktif yang harus diisi saat ini sesuai jadwal dan batas waktu.
                </p>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(['PENDING', 'DONE', 'ALL'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setKkFilter(f)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1.5 ${
                      kkFilter === f
                        ? 'bg-[#093275] text-white border-[#093275]'
                        : 'bg-slate-50 text-[#374151] border-slate-200'
                    }`}
                  >
                    <span>
                      {f === 'PENDING' ? 'Aktif' : f === 'DONE' ? 'Sudah Diisi' : 'Semua'}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] tabular-nums ${
                        f === 'PENDING' && pendingActiveCount > 0
                          ? kkFilter === f
                            ? 'bg-red-500 text-white'
                            : 'bg-red-600 text-white'
                          : kkFilter === f
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {f === 'PENDING' ? pendingActiveCount : f === 'DONE' ? doneCount : kkEntries.length}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {activeHolidayToday && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2.5">
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <div className="space-y-0.5">
                  <p className="font-bold">Kontrol Kerja Otomatis Ditutup (Masa Libur)</p>
                  <p className="text-[11px] opacity-90">
                    Hari ini ({formatTanggalID(now.isoDate)}) termasuk masa libur{' '}
                    <strong>{activeHolidayToday.namaKegiatan}</strong> dari Tanggal Penting. Tidak ada tugas Kontrol
                    Kerja yang harus diisi.
                  </p>
                </div>
              </div>
            )}

            {kontrolTemplates.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">
                Belum ada tugas Kontrol Kerja yang ditugaskan kepada Anda.
              </div>
            ) : filteredKkEntries.length === 0 ? (
              <div className="p-8 text-center space-y-2.5 rounded-2xl bg-slate-50 border border-slate-200">
                {activeHolidayToday && kkFilter === 'PENDING' ? (
                  <Lock className="w-8 h-8 text-amber-600 mx-auto" />
                ) : (
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                )}
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-[#111827]">
                    {kkFilter === 'PENDING'
                      ? activeHolidayToday
                        ? 'Kontrol kerja ditutup selama masa libur'
                        : 'Tidak ada kontrol kerja aktif yang perlu diisi saat ini'
                      : kkFilter === 'DONE'
                      ? 'Belum ada kontrol kerja yang diisi pada periode ini'
                      : 'Belum ada kontrol kerja'}
                  </p>
                  <p className="text-xs text-[#6B7280]">
                    {kkFilter === 'PENDING'
                      ? activeHolidayToday
                        ? `Tidak ada tugas karena hari ini termasuk masa libur ${activeHolidayToday.namaKegiatan}.`
                        : 'Semua tugas yang terjadwal hari ini sudah terisi atau belum masuk jadwal pengisian.'
                      : 'Silakan pilih tab lain untuk melihat daftar tugas.'}
                  </p>
                </div>
                {kkFilter === 'PENDING' && (
                  <div className="flex items-center justify-center gap-2 pt-1">
                    {doneCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setKkFilter('DONE')}
                        className="px-3 py-1.5 rounded-xl bg-[#093275] text-white text-xs font-semibold hover:bg-[#062152]"
                      >
                        Lihat Sudah Diisi ({doneCount})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setKkFilter('ALL')}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-[#1F2937] text-xs font-semibold hover:bg-slate-100"
                    >
                      Lihat Semua ({kkEntries.length})
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredKkEntries.map(({ tpl, periodKey, scheduledToday, log }) => {
                    const isDraft = log?.status === 'Draft';
                    const isSubmitted = Boolean(log && !isDraft);
                    const isDone = log?.status === 'Selesai';
                    const isClosedByHoliday = Boolean(activeHolidayToday) && !isSubmitted;
                    const statusLabel = !log
                      ? activeHolidayToday
                        ? 'Ditutup (Libur)'
                        : scheduledToday
                        ? 'Belum Diisi'
                        : 'Di Luar Jadwal'
                      : isDraft
                      ? activeHolidayToday
                        ? 'Ditutup (Libur)'
                        : 'Draft'
                      : isDone
                      ? 'Selesai'
                      : 'Sudah Diisi';
                    const pct = log ? log.persentase : 0;
                    const tplKpiIds = getTemplateKpiIds(tpl);
                    const linkedKpi = tplKpiIds
                      .map((kid) => myKpis.find((k) => k.id === kid))
                      .find(Boolean) || null;
                    const linkedKpiNameRaw = linkedKpi?.namaKpi || tpl.kpiNama || '';
                    const linkedKpiName = linkedKpiNameRaw
                      ? formatKpiLabel(linkedKpiNameRaw, linkedKpi?.nomorKpi ?? tpl.kpiNomor)
                      : '';
                    const linkedProker = tpl.programKerjaId ? myPrograms.find((p) => p.id === tpl.programKerjaId) : null;
                    const scheduleLabel = formatKontrolScheduleSummary(tpl);
                    return (
                      <div
                        key={tpl.id}
                        className={`rounded-2xl border p-4 space-y-3 ${
                          isSubmitted
                            ? 'border-emerald-200 bg-emerald-50/40'
                            : isDraft
                            ? 'border-amber-300 bg-amber-50/40'
                            : scheduledToday
                            ? 'border-slate-200 bg-white'
                            : 'border-slate-200 bg-slate-50/70'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="font-bold text-sm text-[#1F2937]">{tpl.nama}</h4>
                            <p className="text-[11px] text-[#6B7280] mt-0.5">{tpl.deskripsi || 'Checklist tugas rutin'}</p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0 ${
                              !log && !scheduledToday
                                ? 'bg-slate-200 text-slate-700'
                                : getStatusBadgeClass(statusLabel)
                            }`}
                          >
                            {statusLabel}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold text-[#4B5563]">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100">{scheduleLabel}</span>
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 font-mono-tabular">
                            Waktu: {tpl.jamMulai}–{tpl.jamAkhir} WIB
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-slate-100">Periode: {periodKey}</span>
                          {tpl.wajibCatatan && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">Wajib Catatan</span>
                          )}
                          {tpl.wajibDokumentasi && (
                            <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-800">Wajib Dokumentasi</span>
                          )}
                        </div>

                        {(linkedKpiName || linkedProker) && (
                          <div className="text-[11px] text-[#093275] bg-blue-50/70 rounded-lg px-2.5 py-1.5">
                            {linkedKpiName && <span>Terhubung dengan KPI: <strong>{linkedKpiName}</strong></span>}
                            {linkedKpiName && linkedProker && ' · '}
                            {linkedProker && <span>Proker: <strong>{linkedProker.namaProgram}</strong></span>}
                          </div>
                        )}

                        {/* Progress bar */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] font-semibold">
                            <span>
                              {parseKontrolTemplateChecklist(tpl.checklist).templateMode === 'table'
                                ? 'Tabel Kontrol'
                                : 'Checklist'}
                              : {log ? `${log.completedItems}/${log.totalItems}` : `0/${tpl.checklist.length}`}{' '}
                              {parseKontrolTemplateChecklist(tpl.checklist).templateMode === 'table'
                                ? 'baris'
                                : 'item'}
                            </span>
                            <span className="font-mono-tabular">{pct}%</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                isSubmitted ? 'bg-emerald-600' : isDraft ? 'bg-amber-500' : 'bg-[#093275]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        {log?.isTerlambat && isSubmitted && (
                          <p className="text-[11px] text-amber-700 font-semibold inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> Disubmit melewati jam batas ({tpl.jamAkhir} WIB)
                          </p>
                        )}

                        <button
                          type="button"
                          disabled={isClosedByHoliday || (!log && !scheduledToday)}
                          onClick={() => {
                            const parsedCardTpl = parseKontrolTemplateChecklist(tpl.checklist);
                            setKkModal({
                              template: tpl,
                              periodKey,
                              checkedItems: log
                                ? tpl.checklist.map((_, i) => Boolean(log.checkedItems[i]))
                                : tpl.checklist.map(() => false),
                              itemSelections: log
                                ? tpl.checklist.map((_, i) =>
                                    log.checkedItems[i] ? 'yes' : isDraft ? null : 'no'
                                  )
                                : tpl.checklist.map(() => null),
                              itemValues: log
                                ? tpl.checklist.map((raw, i) => {
                                    const parsed = parseKontrolChecklistItem(raw);
                                    if (parsed.mode !== 'quantity') return null;
                                    const v = log.itemValues?.[i];
                                    return v !== null && v !== undefined
                                      ? Number(v)
                                      : log.checkedItems[i]
                                        ? parsed.maxQuantity
                                        : 0;
                                  })
                                : tpl.checklist.map(() => null),
                              itemNotes: tpl.checklist.map((_, i) => log?.itemNotes?.[i] || ''),
                              tableResponses:
                                parsedCardTpl.templateMode === 'table' && parsedCardTpl.table
                                  ? parsedCardTpl.table.rows.map((_, i) =>
                                      log ? parseTableRowResponse(log.itemNotes?.[i]) : {}
                                    )
                                  : [],
                              subItemChecks: tpl.checklist.map((raw, i) => {
                                const parsed = parseKontrolChecklistItem(raw);
                                return parsed.subItems.map((_, si) => Boolean(log?.subItemChecks?.[i]?.[si]));
                              }),
                              catatan: log?.catatan || '',
                              dokumentasiUrl: log?.dokumentasiUrl || '',
                              locked: isSubmitted,
                              isDraft,
                              submittedAt: log?.submittedAt,
                            });
                          }}
                          className={`w-full py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                            isSubmitted
                              ? 'bg-slate-100 hover:bg-slate-200 text-[#1F2937] border border-slate-300'
                              : isClosedByHoliday
                              ? 'bg-amber-50 text-amber-800 border border-amber-200 cursor-not-allowed'
                              : isDraft
                              ? 'bg-amber-600 hover:bg-amber-700 text-white'
                              : !scheduledToday
                              ? 'bg-slate-100 text-slate-500 border border-slate-200 cursor-not-allowed'
                              : 'bg-[#093275] hover:bg-[#062152] text-white'
                          }`}
                        >
                          {isSubmitted ? (
                            <>
                              <Lock className="w-3.5 h-3.5 text-emerald-700" />
                              Sudah Diisi (Lihat Detail)
                            </>
                          ) : isClosedByHoliday ? (
                            <>
                              <Lock className="w-3.5 h-3.5 text-amber-700" />
                              Ditutup (Masa Libur)
                            </>
                          ) : isDraft ? (
                            <>
                              <Edit3 className="w-3.5 h-3.5" />
                              Lanjutkan Pengisian (Draft)
                            </>
                          ) : !scheduledToday ? (
                            'Tidak Dijadwalkan Hari Ini'
                          ) : (
                            'Isi Checklist Sekarang'
                          )}
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* History of Kontrol Kerja */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-bold text-sm text-[#1F2937]">Riwayat Pelaksanaan Kontrol Kerja Saya</h4>
              {(kontrolTemplates.length > 0 || kontrolLogs.length > 0) && (
                <button
                  type="button"
                  onClick={() =>
                    void downloadKontrolKerjaRekapPdf({
                      schoolName: school.namaSekolah,
                      staff: {
                        namaLengkap: staff.namaLengkap,
                        jabatan: staff.jabatan,
                        jenisPegawai: staff.jenisPegawai,
                        niy: staff.niy,
                      },
                      periodLabel: 'Semua Riwayat',
                      templates: kontrolTemplates,
                      logs: kontrolLogs,
                      kpis: myKpis,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#093275] text-xs font-bold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF Rekap
                </button>
              )}
            </div>
            {kontrolLogs.length === 0 ? (
              <p className="text-xs text-[#6B7280]">Belum ada riwayat kontrol kerja.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-[#6B7280] border-b">
                    <tr>
                      <th className="py-2 px-3">Tugas Kontrol</th>
                      <th className="py-2 px-3">Periode</th>
                      <th className="py-2 px-3">Progres</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Catatan &amp; Bukti</th>
                      <th className="py-2 px-3 text-right">PDF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {kontrolLogs.slice(0, 30).map((l) => {
                      const tpl = kontrolTemplates.find((t) => t.id === l.templateId);
                      const safeDoc = normalizeSafeDocUrl(l.dokumentasiUrl);
                      return (
                        <tr key={l.id}>
                          <td className="py-2.5 px-3 font-semibold text-[#1F2937]">{tpl?.nama || l.templateId}</td>
                          <td className="py-2.5 px-3 font-mono-tabular">{l.periodKey}</td>
                          <td className="py-2.5 px-3 font-mono-tabular">
                            {l.completedItems}/{l.totalItems} ({l.persentase}%)
                          </td>
                          <td className="py-2.5 px-3">
                            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(l.status)}`}>
                              {l.status}
                            </span>
                            {l.isTerlambat && (
                              <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                Terlambat
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="text-[#374151]">{l.catatan || '-'}</p>
                            {safeDoc && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDocPreview({
                                    url: safeDoc,
                                    title: `Dokumentasi Kontrol Kerja — ${tpl?.nama || l.templateId}`,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#093275] hover:underline"
                              >
                                <ExternalLink className="w-3 h-3" /> Dokumentasi
                              </button>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                const effectiveTpl: KontrolKerjaTemplate = tpl || {
                                  id: l.templateId,
                                  nama: l.templateId,
                                  deskripsi: '',
                                  checklist: l.checkedItems.map((_, idx) => `Kegiatan ${idx + 1}`),
                                  assignedStaffIds: [staff.id],
                                  frekuensi: 'Harian',
                                  hariPelaksanaan: [],
                                  tanggalKhususMulai: '',
                                  tanggalKhususAkhir: '',
                                  jamMulai: '-',
                                  jamAkhir: '-',
                                  wajibCatatan: false,
                                  wajibDokumentasi: false,
                                  kpiId: '',
                                  kpiNama: '',
                                  programKerjaId: '',
                                  statusAktif: 'Aktif',
                                  createdAt: l.createdAt,
                                  updatedAt: l.updatedAt,
                                };
                                const linkedKpi = getTemplateKpiIds(effectiveTpl)
                                  .map((kid) => myKpis.find((k) => k.id === kid))
                                  .find(Boolean) || null;
                                void downloadKontrolKerjaDetailPdf({
                                  schoolName: school.namaSekolah,
                                  template: effectiveTpl,
                                  staffList: directory,
                                  linkedKpi,
                                  log: l,
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#093275] font-semibold text-[11px]"
                              title="Download PDF Laporan Kontrol Kerja Ini"
                            >
                              <Download className="w-3 h-3" />
                              PDF
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
        );
      })()}

      {/* 3. KPI SAYA */}
      {effectiveSubtab === 'kpi' && (
        <section className="space-y-4">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#1F2937]">KPI Saya (Key Performance Indicator)</h3>
                <p className="text-xs text-[#6B7280]">
                  Target, indikator, dan bobot ditetapkan oleh Admin. Anda mengisi realisasi pencapaian dan bukti pendukung.
                </p>
              </div>
              {myKpis.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    void downloadKpiPegawaiPdf({
                      schoolName: school.namaSekolah,
                      staff: {
                        namaLengkap: staff.namaLengkap,
                        jabatan: staff.jabatan,
                        jenisPegawai: staff.jenisPegawai,
                        niy: staff.niy,
                        fotoProfilUrl: staff.fotoProfilUrl,
                      },
                      periodeLabel:
                        Array.from(new Set(myKpis.map((x) => x.periodePenilaian).filter(Boolean))).join(', ') ||
                        'Semua Periode',
                      kpis: myKpis,
                      kontrolTemplates,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#093275] text-xs font-bold self-start sm:self-auto"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF KPI
                </button>
              )}
            </div>

            <PeriodBanner
              period={kpiPeriod}
              moduleLabel="KPI"
              hasRevisionItem={myKpis.some((k) => k.statusPenilaian === 'Perlu revisi')}
            />

            {myKpis.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">Belum ada KPI yang ditetapkan untuk Anda.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-[#6B7280] border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Nama KPI</th>
                      <th className="py-2.5 px-3 font-semibold">Sasaran &amp; Indikator</th>
                      <th className="py-2.5 px-3 font-semibold">Target</th>
                      <th className="py-2.5 px-3 font-semibold">Bobot</th>
                      <th className="py-2.5 px-3 font-semibold">Realisasi</th>
                      <th className="py-2.5 px-3 font-semibold">Status &amp; Skor</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {myKpis.map((k, idx) => {
                      const canEditRealisasi = isPeriodWritable(kpiPeriod) || k.statusPenilaian === 'Perlu revisi';
                      const safeDoc = normalizeSafeDocUrl(k.dokumentasiUrl);
                      return (
                        <tr key={k.id} className="hover:bg-slate-50/60 align-top">
                          <td className="py-3 px-3">
                            <p className="font-bold text-[#1F2937]">{formatKpiLabel(k.namaKpi, k.nomorKpi || idx + 1)}</p>
                            <p className="text-[11px] text-[#6B7280]">Periode: {k.periodePenilaian}</p>
                            <p className="text-[10px] text-[#093275]">Penilai: {k.penilaiNama || 'Administrator'}</p>
                          </td>
                          <td className="py-3 px-3 max-w-xs">
                            <p className="font-semibold text-[#1F2937]">{k.sasaran}</p>
                            <p className="text-[11px] text-[#6B7280] whitespace-pre-line break-words">{k.indikator}</p>
                          </td>
                          <td className="py-3 px-3 font-mono-tabular whitespace-nowrap">
                            {k.targetNilai} {k.satuanTarget}
                          </td>
                          <td className="py-3 px-3 font-mono-tabular font-bold">{k.bobot}%</td>
                          <td className="py-3 px-3 max-w-xs">
                            <p className="font-semibold text-[#1F2937]">{k.realisasi || '-'}</p>
                            {k.catatanPegawai && <p className="text-[11px] text-[#6B7280]">{k.catatanPegawai}</p>}
                            {safeDoc && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDocPreview({
                                    url: safeDoc,
                                    title: `Bukti Realisasi KPI — ${k.namaKpi}`,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#093275] hover:underline"
                              >
                                <ExternalLink className="w-3 h-3" /> Bukti
                              </button>
                            )}
                          </td>
                          <td className="py-3 px-3 space-y-1">
                            <span className={`inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(k.statusPenilaian)}`}>
                              {k.statusPenilaian}
                            </span>
                            <div className="text-[11px] font-mono-tabular text-[#374151]">
                              Skor: <strong>{k.skor !== null ? k.skor : '-'}</strong> · Tertimbang: <strong>{k.nilaiTertimbang}</strong>
                            </div>
                            {k.catatanPenilai && <p className="text-[11px] text-amber-800 bg-amber-50 px-2 py-1 rounded">{k.catatanPenilai}</p>}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={!canEditRealisasi}
                              onClick={() =>
                                setKpiInputModal({
                                  kpi: k,
                                  realisasi: k.realisasi || '',
                                  catatanPegawai: k.catatanPegawai || '',
                                  dokumentasiUrl: k.dokumentasiUrl || '',
                                })
                              }
                              className="px-3 py-1.5 rounded-xl bg-[#093275] text-white font-semibold hover:bg-[#062152] disabled:opacity-40"
                            >
                              {k.realisasi ? 'Perbarui Realisasi' : 'Isi Realisasi'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Rincian Perhitungan Nilai KPI */}
          {myKpis.length > 0 && (
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-bold text-sm text-[#1F2937]">Rincian Perhitungan Nilai KPI</h4>
                  <p className="text-[11px] text-[#6B7280]">Rumus: Nilai KPI Tertimbang = Skor Penilaian × Bobot / 100</p>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="px-3 py-1.5 rounded-xl bg-slate-100 font-bold text-[#1F2937]">
                    Total Bobot: {kpiSummary.totalBobot}%
                  </span>
                  <span className="px-3 py-1.5 rounded-xl bg-[#093275] text-white font-extrabold">
                    Nilai Akhir KPI: {kpiSummary.totalNilaiTertimbang}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                {myKpis.map((k, idx) => (
                  <div key={k.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex justify-between items-center gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-[#1F2937] truncate">{formatKpiLabel(k.namaKpi, k.nomorKpi || idx + 1)}</p>
                      <p className="text-[11px] text-[#6B7280] font-mono-tabular">
                        Skor ({k.skor ?? 0}) × {k.bobot}% / 100
                      </p>
                    </div>
                    <span className="font-extrabold text-[#093275] font-mono-tabular text-sm shrink-0">
                      {k.nilaiTertimbang}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 4. PENILAIAN KPI (Khusus Pegawai Verifikator / Penilai KPI) */}
      {effectiveSubtab === 'penilaian_kpi' && isPenilai && (() => {
        const staffMap = new Map<
          string,
          {
            staffId: string;
            staffNama: string;
            items: KpiRecord[];
          }
        >();
        for (const k of penilaiKpis) {
          if (penilaiStaffFilter !== 'ALL' && k.staffId !== penilaiStaffFilter) continue;
          const existing = staffMap.get(k.staffId);
          if (existing) {
            existing.items.push(k);
          } else {
            staffMap.set(k.staffId, {
              staffId: k.staffId,
              staffNama: k.staffNama,
              items: [k],
            });
          }
        }
        const groupedPenilaiStaff = Array.from(staffMap.values())
          .map((entry) => {
            const periodes = Array.from(new Set(entry.items.map((x) => x.periodePenilaian).filter(Boolean)));
            const totalBobot = entry.items.reduce((sum, x) => sum + (Number(x.bobot) || 0), 0);
            const dinilaiCount = entry.items.filter(
              (x) => x.statusPenilaian !== 'Belum dinilai' && x.statusPenilaian !== 'Perlu revisi'
            ).length;
            const belumDinilaiCount = entry.items.filter((x) => x.statusPenilaian === 'Belum dinilai').length;
            const revisiCount = entry.items.filter((x) => x.statusPenilaian === 'Perlu revisi').length;
            const totalNilaiTertimbang = Number(
              entry.items.reduce((sum, x) => sum + (Number(x.nilaiTertimbang) || 0), 0).toFixed(2)
            );
            return {
              ...entry,
              periodes,
              totalBobot,
              dinilaiCount,
              belumDinilaiCount,
              revisiCount,
              totalNilaiTertimbang,
            };
          })
          .sort((a, b) => a.staffNama.localeCompare(b.staffNama, 'id'));

        return (
          <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#1F2937]">Penilaian KPI Pegawai Binaan</h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Langkah: 1. Pilih nama pegawai → 2. Periksa realisasi &amp; bukti → 3. Beri skor penilaian.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={penilaiStaffFilter}
                  onChange={(e) => setPenilaiStaffFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                >
                  <option value="ALL">Semua Pegawai Dinilai</option>
                  {Array.from(new Map(penilaiKpis.map((k) => [k.staffId, k.staffNama])).entries()).map(([sid, sname]) => (
                    <option key={sid} value={sid}>
                      {sname}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {groupedPenilaiStaff.length === 0 ? (
              <p className="text-xs text-[#6B7280] py-6 text-center">Belum ada pegawai yang ditunjuk untuk dinilai.</p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#093275] text-white">
                    <tr>
                      <th className="py-2.5 px-3 w-12 text-center">No</th>
                      <th className="py-2.5 px-3">Nama Pegawai</th>
                      <th className="py-2.5 px-3">Periode Penilaian</th>
                      <th className="py-2.5 px-3 text-center">Jumlah KPI &amp; Bobot</th>
                      <th className="py-2.5 px-3">Status Penilaian</th>
                      <th className="py-2.5 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {groupedPenilaiStaff.map((row, idx) => (
                      <tr key={row.staffId} className="hover:bg-slate-50">
                        <td className="py-3 px-3 text-center font-mono-tabular text-[#6B7280]">{idx + 1}</td>
                        <td className="py-3 px-3">
                          <p className="font-bold text-[#1F2937]">{row.staffNama}</p>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex flex-wrap gap-1">
                            {row.periodes.map((p) => (
                              <span key={p} className="px-2 py-0.5 rounded-md bg-blue-50 text-[#093275] font-semibold text-[10px]">
                                {p}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-[#1F2937] font-bold tabular-nums">
                            {row.items.length} KPI
                          </span>
                          <p className="text-[10px] text-[#6B7280] mt-0.5 tabular-nums">
                            Total Bobot {row.totalBobot}%
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex flex-wrap gap-1 text-[10px] font-bold">
                            {row.dinilaiCount > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">
                                {row.dinilaiCount} Dinilai
                              </span>
                            )}
                            {row.belumDinilaiCount > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                                {row.belumDinilaiCount} Belum
                              </span>
                            )}
                            {row.revisiCount > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800">
                                {row.revisiCount} Revisi
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-[#093275] font-bold mt-1 tabular-nums">
                            Nilai Akhir: {row.totalNilaiTertimbang}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const st = directory.find((d) => d.id === row.staffId);
                                void downloadKpiPegawaiPdf({
                                  schoolName: school.namaSekolah,
                                  staff: {
                                    namaLengkap: row.staffNama,
                                    jabatan: st?.jabatan,
                                    jenisPegawai: st?.jenisPegawai,
                                    niy: st?.niy,
                                    fotoProfilUrl: st?.fotoProfilUrl,
                                  },
                                  periodeLabel: row.periodes.join(', ') || 'Semua Periode',
                                  kpis: row.items,
                                  kontrolTemplates: penilaiKontrolTemplates,
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#093275] font-semibold"
                              title="Download PDF Daftar KPI Pegawai Ini"
                            >
                              <Download className="w-3.5 h-3.5" />
                              PDF
                            </button>
                            <button
                              type="button"
                              onClick={() => setPenilaiDetailStaffId(row.staffId)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-semibold"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Lihat KPI
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })()}

      {/* 5. PROGRAM KERJA */}
      {effectiveSubtab === 'program_kerja' && (
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#1F2937]">Program Kerja Saya</h3>
              <p className="text-xs text-[#6B7280]">Rencana program kerja tahunan/semesteran untuk mendukung pencapaian KPI.</p>
            </div>
            <button
              type="button"
              disabled={!isPeriodWritable(prokerPeriod)}
              onClick={() =>
                setProkerModal({
                  isNew: true,
                  periodId: prokerPeriod?.id || '',
                  periodeLabel: prokerPeriod?.namaPeriode || `${now.year}`,
                  namaProgram: '',
                  kpiId: '',
                  tujuanProgram: '',
                  waktuPelaksanaan: '',
                  targetProgram: '',
                  sasaranProgram: '',
                  keteranganTambahan: '',
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#093275] text-white text-xs font-bold hover:bg-[#062152] disabled:opacity-40"
            >
              <Plus className="w-4 h-4" />
              Buat Program Kerja
            </button>
          </div>

          <PeriodBanner
            period={prokerPeriod}
            moduleLabel="Program Kerja"
            hasRevisionItem={myPrograms.some((p) => p.status === 'Perlu Revisi')}
          />

          <input
            type="text"
            placeholder="Cari program kerja..."
            value={prokerSearch}
            onChange={(e) => setProkerSearch(e.target.value)}
            className="w-full sm:w-72 px-3 py-2 rounded-xl border border-slate-300 text-xs"
          />

          {myPrograms.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B7280]">Belum ada Program Kerja yang dibuat.</div>
          ) : (
            <div className="space-y-3">
              {myPrograms
                .filter(
                  (p) =>
                    !prokerSearch.trim() ||
                    p.namaProgram.toLowerCase().includes(prokerSearch.toLowerCase()) ||
                    p.tujuanProgram.toLowerCase().includes(prokerSearch.toLowerCase())
                )
                .map((p) => {
                  const lockedApproved = p.status === 'Disetujui';
                  const canEdit = !lockedApproved && (isPeriodWritable(prokerPeriod) || p.status === 'Perlu Revisi');
                  return (
                    <div key={p.id} className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-[#1F2937]">{p.namaProgram}</span>
                            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(p.status)}`}>
                              {p.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#6B7280] mt-0.5">
                            Periode: {p.periodeLabel || '-'} · Waktu: {p.waktuPelaksanaan}
                            {p.kpiNama ? ` · Terkait KPI: ${formatKpiLabel(p.kpiNama, p.kpiNomor)}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() =>
                                setProkerModal({
                                  isNew: false,
                                  id: p.id,
                                  periodId: p.periodId,
                                  periodeLabel: p.periodeLabel,
                                  namaProgram: p.namaProgram,
                                  kpiId: p.kpiId,
                                  tujuanProgram: p.tujuanProgram,
                                  waktuPelaksanaan: p.waktuPelaksanaan,
                                  targetProgram: p.targetProgram,
                                  sasaranProgram: p.sasaranProgram,
                                  keteranganTambahan: p.keteranganTambahan,
                                  existingStatus: p.status,
                                })
                              }
                              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50"
                              title="Edit Program Kerja"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {!lockedApproved && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDelete({
                                  label: `Program Kerja "${p.namaProgram}"`,
                                  onConfirm: async () => {
                                    await deleteProgramKerja(p.id);
                                    onFeedback('ok', 'Program Kerja dihapus.');
                                    await notifyChanged();
                                  },
                                })
                              }
                              className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                              title="Hapus Program Kerja"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl">
                        <p><strong>Tujuan:</strong> {p.tujuanProgram}</p>
                        <p><strong>Target Program:</strong> {p.targetProgram}</p>
                        {p.sasaranProgram && <p><strong>Sasaran:</strong> {p.sasaranProgram}</p>}
                        {p.keteranganTambahan && <p><strong>Keterangan:</strong> {p.keteranganTambahan}</p>}
                      </div>
                      {p.catatanAdmin && (
                        <p className="text-[11px] bg-amber-50 border border-amber-200 text-amber-900 px-3 py-1.5 rounded-lg">
                          <strong>Catatan Admin:</strong> {p.catatanAdmin}
                        </p>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </section>
      )}

      {/* 6. LPJ */}
      {effectiveSubtab === 'lpj' && (
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#1F2937]">LPJ (Laporan Pertanggungjawaban)</h3>
              <p className="text-xs text-[#6B7280]">
                Pilih buat LPJ dari Referensi Program Kerja (target terkunci otomatis) atau buat LPJ Mandiri baru.
              </p>
            </div>
            <button
              type="button"
              disabled={!isPeriodWritable(lpjPeriod)}
              onClick={() =>
                setLpjModal({
                  isNew: true,
                  periodId: lpjPeriod?.id || '',
                  periodeLabel: lpjPeriod?.namaPeriode || `${now.year}`,
                  jenisLpj: myPrograms.length > 0 ? 'PROGRAM_KERJA' : 'MANDIRI',
                  programKerjaId: myPrograms[0]?.id || '',
                  targetDirencanakan: myPrograms[0]?.targetProgram || '',
                  namaKegiatan: myPrograms[0]?.namaProgram || '',
                  ringkasanPelaksanaan: '',
                  realisasiTarget: '',
                  waktuPelaksanaan: '',
                  kendala: '',
                  solusi: '',
                  dokumentasiUrl: '',
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#093275] text-white text-xs font-bold hover:bg-[#062152] disabled:opacity-40"
            >
              <Plus className="w-4 h-4" />
              Buat LPJ
            </button>
          </div>

          <PeriodBanner
            period={lpjPeriod}
            moduleLabel="LPJ"
            hasRevisionItem={myLpjs.some((l) => l.status === 'Perlu Revisi')}
          />

          <input
            type="text"
            placeholder="Cari LPJ..."
            value={lpjSearch}
            onChange={(e) => setLpjSearch(e.target.value)}
            className="w-full sm:w-72 px-3 py-2 rounded-xl border border-slate-300 text-xs"
          />

          {myLpjs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B7280]">Belum ada LPJ yang dibuat.</div>
          ) : (
            <div className="space-y-3">
              {myLpjs
                .filter((l) => !lpjSearch.trim() || l.namaKegiatan.toLowerCase().includes(lpjSearch.toLowerCase()))
                .map((l) => {
                  const lockedApproved = l.status === 'Disetujui';
                  const canEdit = !lockedApproved && (isPeriodWritable(lpjPeriod) || l.status === 'Perlu Revisi');
                  const safeDoc = normalizeSafeDocUrl(l.dokumentasiUrl);
                  return (
                    <div key={l.id} className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                l.jenisLpj === 'PROGRAM_KERJA' ? 'bg-blue-100 text-[#093275]' : 'bg-purple-100 text-purple-800'
                              }`}
                            >
                              {l.jenisLpj === 'PROGRAM_KERJA' ? '[Ref Program Kerja]' : '[LPJ Mandiri]'}
                            </span>
                            <span className="font-bold text-sm text-[#1F2937]">{l.namaKegiatan}</span>
                            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(l.status)}`}>
                              {l.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#6B7280] mt-0.5">
                            Pelaksanaan: {l.waktuPelaksanaan} · Periode: {l.periodeLabel || '-'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() =>
                                setLpjModal({
                                  isNew: false,
                                  id: l.id,
                                  periodId: l.periodId,
                                  periodeLabel: l.periodeLabel,
                                  jenisLpj: l.jenisLpj,
                                  programKerjaId: l.programKerjaId,
                                  targetDirencanakan: l.targetDirencanakan,
                                  namaKegiatan: l.namaKegiatan,
                                  ringkasanPelaksanaan: l.ringkasanPelaksanaan,
                                  realisasiTarget: l.realisasiTarget,
                                  waktuPelaksanaan: l.waktuPelaksanaan,
                                  kendala: l.kendala,
                                  solusi: l.solusi,
                                  dokumentasiUrl: l.dokumentasiUrl,
                                  existingStatus: l.status,
                                })
                              }
                              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50"
                              title="Edit LPJ"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {!lockedApproved && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDelete({
                                  label: `LPJ "${l.namaKegiatan}"`,
                                  onConfirm: async () => {
                                    await deleteLpjRecord(l.id);
                                    onFeedback('ok', 'LPJ berhasil dihapus.');
                                    await notifyChanged();
                                  },
                                })
                              }
                              className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                              title="Hapus LPJ"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl">
                        {l.targetDirencanakan && (
                          <p><strong>Target Direncanakan:</strong> {l.targetDirencanakan}</p>
                        )}
                        <p><strong>Realisasi Target:</strong> {l.realisasiTarget}</p>
                        <p className="sm:col-span-2"><strong>Ringkasan Pelaksanaan:</strong> {l.ringkasanPelaksanaan}</p>
                        {l.kendala && <p><strong>Kendala:</strong> {l.kendala}</p>}
                        {l.solusi && <p><strong>Solusi:</strong> {l.solusi}</p>}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {safeDoc ? (
                          <button
                            type="button"
                            onClick={() =>
                              setDocPreview({
                                url: safeDoc,
                                title: `Lampiran LPJ — ${l.namaKegiatan}`,
                              })
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#093275] hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Buka Lampiran Dokumentasi
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#6B7280]">Tanpa lampiran dokumentasi</span>
                        )}
                        {l.catatanAdmin && (
                          <span className="text-[11px] bg-amber-50 border border-amber-200 text-amber-900 px-2.5 py-1 rounded-lg">
                            <strong>Catatan Admin:</strong> {l.catatanAdmin}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </section>
      )}

      {/* 8. RAPOT KINERJA */}
      {effectiveSubtab === 'rapot_kinerja' && (
        <KinerjaRapotView
          schoolName={school.namaSekolah}
          currentStaffId={staff.id}
          isAdmin={false}
          selectableStaff={rapotSelectableStaff}
          onFeedback={onFeedback}
        />
      )}

      {/* 8B. BERITA ACARA */}
      {effectiveSubtab === 'berita_acara' && (
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#1F2937] inline-flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#093275]" />
                Berita Acara
              </h3>
              <p className="text-xs text-[#6B7280]">
                Catatan resmi dari Administrator (misal pemanggilan SP 1, perpanjangan kontrak kerja, pemecatan, atau berita acara lainnya).
              </p>
            </div>
          </div>

          {beritaAcaraList.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B7280] bg-slate-50 rounded-xl border border-slate-200">
              Belum ada catatan Berita Acara untuk Anda.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#093275] text-white">
                  <tr>
                    <th className="py-2.5 px-3 w-12 text-center">No</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Tgl</th>
                    <th className="py-2.5 px-3">Kegiatan</th>
                    <th className="py-2.5 px-3 whitespace-nowrap text-center">Berkas</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Status TTD</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {beritaAcaraList.map((b, idx) => {
                    const safeUrl = normalizeSafeDocUrl(b.berkasUrl);
                    return (
                      <tr key={b.id} className="hover:bg-slate-50 align-top">
                        <td className="py-2.5 px-3 text-center font-mono-tabular font-semibold text-[#4B5563]">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap text-[#1F2937]">
                          {formatTanggalID(b.tanggal)}
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-[#1F2937]">{b.kegiatan}</p>
                          {b.keterangan && <p className="text-[11px] text-[#6B7280] mt-0.5">{b.keterangan}</p>}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          {safeUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setDocPreview({
                                  title: `Berkas Berita Acara — ${b.kegiatan} (${formatTanggalID(b.tanggal)})`,
                                  url: safeUrl,
                                  lockPrintLayout: true,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 text-[#093275] hover:bg-blue-100 font-semibold text-[11px]"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Lihat Berkas
                            </button>
                          ) : (
                            <span className="text-[#9CA3AF]">-</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(
                              b.isSigned ? 'Sudah TTD' : 'Belum TTD'
                            )}`}
                          >
                            {b.isSigned ? 'Sudah TTD' : 'Belum TTD'}
                          </span>
                          {b.isSigned && b.signedAt && (
                            <p className="text-[10px] text-[#6B7280] font-mono-tabular mt-0.5">{b.signedAt}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {b.isSigned ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Tertandatangani
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSigningBa(b)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#093275] hover:bg-[#062152] text-white font-semibold text-[11px]"
                            >
                              <PenTool className="w-3.5 h-3.5" />
                              Tanda Tangan
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 9. MODE PELIHAT DATA (READ-ONLY) */}
      {effectiveSubtab === 'pelihat' && pelihatModules.length > 0 && (() => {
        const q = pelihatSearch.trim().toLowerCase();
        const pelihatTargetIds = access?.pelihatTargetStaffIds || [];
        const pelihatTargetSet = pelihatTargetIds.length > 0 ? new Set(pelihatTargetIds) : null;
        const pelihatStaffOptions = directory.filter(
          (d) => d.statusPegawai === 'Aktif' && (!pelihatTargetSet || pelihatTargetSet.has(d.id))
        );
        const effectiveStaffFilter =
          pelihatStaffFilter !== 'ALL' && (!pelihatTargetSet || pelihatTargetSet.has(pelihatStaffFilter))
            ? pelihatStaffFilter
            : 'ALL';
        const matchesPelihatStaff = (sid: string, fields: string[]) => {
          if (pelihatTargetSet && !pelihatTargetSet.has(sid)) return false;
          if (effectiveStaffFilter !== 'ALL' && sid !== effectiveStaffFilter) return false;
          if (q && !fields.join(' ').toLowerCase().includes(q)) return false;
          return true;
        };
        const visiblePelihatJournals = pelihatJournals.filter(
          (j) =>
            j.tahunAjaran === pelihatYearFilter &&
            matchesPelihatStaff(j.staffId, [j.namaPengajar, j.mataPelajaran, j.materiPelajaran, j.santriAbsen || ''])
        );
        const tplNameById = new Map(pelihatKontrolTemplates.map((t) => [t.id, t.nama]));
        const visiblePelihatKontrol = pelihatKontrolLogs.filter((l) =>
          matchesPelihatStaff(l.staffId, [l.staffNama, tplNameById.get(l.templateId) || l.templateId, l.catatan, l.periodKey])
        );
        const visiblePelihatKpis = pelihatKpis.filter((k) =>
          matchesPelihatStaff(k.staffId, [k.staffNama, k.namaKpi, k.sasaran, k.indikator, k.periodePenilaian])
        );
        const visiblePelihatProker = pelihatPrograms.filter((p) =>
          matchesPelihatStaff(p.staffId, [p.staffNama, p.namaProgram, p.tujuanProgram, p.kpiNama, p.periodeLabel])
        );
        const visiblePelihatLpj = pelihatLpjs.filter((l) =>
          matchesPelihatStaff(l.staffId, [l.staffNama, l.namaKegiatan, l.programKerjaNama, l.ringkasanPelaksanaan])
        );

        return (
          <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#1F2937] inline-flex items-center gap-2">
                  <Eye className="w-4 h-4 text-[#093275]" />
                  Pelihat Data Kinerja Pegawai
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Pilih jenis laporan di bawah ini untuk memantau kinerja pegawai (mode lihat saja, tidak mengubah data).
                </p>
                {pelihatTargetIds.length > 0 && (
                  <p className="text-[11px] font-semibold text-[#093275] mt-1">
                    Pegawai yang ditunjuk ({pelihatStaffOptions.length}):{' '}
                    {pelihatStaffOptions.map((d) => d.namaLengkap).join(', ') || '-'}
                  </p>
                )}
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[#093275] text-[11px] font-bold self-start sm:self-auto">
                Mode Lihat Saja (Read-Only)
              </span>
            </div>

            {/* Module Sub-Selector */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {pelihatModules.map((pm) => (
                <button
                  key={pm.key}
                  type="button"
                  onClick={() => setPelihatModule(pm.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition-colors ${
                    pelihatModule === pm.key
                      ? 'bg-[#093275] text-white border-[#093275]'
                      : 'bg-slate-50 text-[#374151] border-slate-200 hover:bg-blue-50'
                  }`}
                >
                  {pm.label}
                </button>
              ))}
            </div>

            {/* Filter Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pelihatSearch}
                  onChange={(e) => setPelihatSearch(e.target.value)}
                  placeholder="Cari nama pegawai, judul, atau kata kunci..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <select
                value={effectiveStaffFilter}
                onChange={(e) => setPelihatStaffFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 font-semibold"
              >
                <option value="ALL">
                  {pelihatTargetIds.length > 0 ? `Semua Pegawai Ditunjuk (${pelihatStaffOptions.length})` : 'Semua Pegawai'}
                </option>
                {pelihatStaffOptions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.namaLengkap}
                  </option>
                ))}
              </select>
              {pelihatModule === 'jurnal' && (
                <select
                  value={pelihatYearFilter}
                  onChange={(e) => setPelihatYearFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  {getAcademicYearOptions().map((ta) => (
                    <option key={ta} value={ta}>
                      TA {ta}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* 9A. Jurnal */}
            {pelihatModule === 'jurnal' && (
              visiblePelihatJournals.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#6B7280]">Tidak ada data jurnal mengajar sesuai filter.</p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#093275] text-white">
                      <tr>
                        <th className="py-2 px-3">Tanggal</th>
                        <th className="py-2 px-3">Pengajar</th>
                        <th className="py-2 px-3">Jam</th>
                        <th className="py-2 px-3">Santri Kelas</th>
                        <th className="py-2 px-3">Mata Pelajaran</th>
                        <th className="py-2 px-3">Materi</th>
                        <th className="py-2 px-3">Absen Santri</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visiblePelihatJournals.map((j) => (
                        <tr key={j.id} className="hover:bg-slate-50 align-top">
                          <td className="py-2 px-3 font-mono-tabular whitespace-nowrap">{formatTanggalID(j.tanggalMengajar)}</td>
                          <td className="py-2 px-3 font-semibold text-[#1F2937]">{j.namaPengajar}</td>
                          <td className="py-2 px-3 font-mono-tabular text-[#093275] font-semibold whitespace-nowrap">
                            {formatJournalTimeRange(j.jamMulai, j.jamSelesai)}
                          </td>
                          <td className="py-2 px-3 font-medium text-[#374151] whitespace-nowrap">{j.santriKelas || '-'}</td>
                          <td className="py-2 px-3 font-bold text-[#1F2937]">{j.mataPelajaran}</td>
                          <td className="py-2 px-3 text-[#374151] min-w-[180px]">{j.materiPelajaran}</td>
                          <td className="py-2 px-3 text-[#6B7280]">{j.santriAbsen || 'Nihil'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* 9B. Kontrol Kerja */}
            {pelihatModule === 'kontrol' && (
              visiblePelihatKontrol.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#6B7280]">Belum ada log pengisian kontrol kerja sesuai filter.</p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#093275] text-white">
                      <tr>
                        <th className="py-2 px-3">Pegawai</th>
                        <th className="py-2 px-3">Tugas Kontrol</th>
                        <th className="py-2 px-3">Periode</th>
                        <th className="py-2 px-3 text-right">Progres</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3">Catatan &amp; Bukti</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visiblePelihatKontrol.map((l) => {
                        const safeDoc = normalizeSafeDocUrl(l.dokumentasiUrl);
                        return (
                          <tr key={l.id} className="hover:bg-slate-50 align-top">
                            <td className="py-2 px-3 font-semibold text-[#1F2937]">{l.staffNama}</td>
                            <td className="py-2 px-3 font-medium">{tplNameById.get(l.templateId) || l.templateId}</td>
                            <td className="py-2 px-3 font-mono-tabular whitespace-nowrap">{l.periodKey}</td>
                            <td className="py-2 px-3 text-right font-mono-tabular font-bold">
                              {l.completedItems}/{l.totalItems} ({l.persentase}%)
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(l.status)}`}>
                                {l.status}
                              </span>
                              {l.isTerlambat && (
                                <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                  Terlambat
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 max-w-xs">
                              <p className="text-[#374151]">{l.catatan || '-'}</p>
                              {safeDoc && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDocPreview({
                                      url: safeDoc,
                                      title: `Dokumentasi Kontrol Kerja — ${l.staffNama}`,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#093275] hover:underline"
                                >
                                  <ExternalLink className="w-3 h-3" /> Dokumentasi
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* 9C. KPI */}
            {pelihatModule === 'kpi' && (
              visiblePelihatKpis.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#6B7280]">Tidak ada data KPI sesuai filter.</p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#093275] text-white">
                      <tr>
                        <th className="py-2 px-3">Pegawai &amp; Periode</th>
                        <th className="py-2 px-3">KPI &amp; Sasaran</th>
                        <th className="py-2 px-3">Target</th>
                        <th className="py-2 px-3 text-right">Bobot</th>
                        <th className="py-2 px-3">Realisasi &amp; Bukti</th>
                        <th className="py-2 px-3">Status &amp; Skor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visiblePelihatKpis.map((k) => {
                        const safeDoc = normalizeSafeDocUrl(k.dokumentasiUrl);
                        return (
                          <tr key={k.id} className="hover:bg-slate-50 align-top">
                            <td className="py-2 px-3">
                              <p className="font-bold text-[#1F2937]">{k.staffNama}</p>
                              <p className="text-[11px] text-[#093275]">{k.periodePenilaian}</p>
                            </td>
                            <td className="py-2 px-3 max-w-xs">
                              <p className="font-bold text-[#1F2937]">{formatKpiLabel(k.namaKpi, k.nomorKpi)}</p>
                              <p className="text-[11px] text-[#4B5563]">{k.sasaran}</p>
                              <p className="text-[11px] text-[#6B7280] whitespace-pre-line break-words">{k.indikator}</p>
                            </td>
                            <td className="py-2 px-3 font-mono-tabular whitespace-nowrap">
                              {k.targetNilai} {k.satuanTarget}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-tabular font-bold">{k.bobot}%</td>
                            <td className="py-2 px-3 max-w-xs">
                              <p className="font-semibold text-[#1F2937]">{k.realisasi || '-'}</p>
                              {k.catatanPegawai && <p className="text-[11px] text-[#6B7280]">{k.catatanPegawai}</p>}
                              {safeDoc && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDocPreview({
                                      url: safeDoc,
                                      title: `Bukti KPI — ${k.staffNama} (${k.namaKpi})`,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] text-[#093275] font-semibold hover:underline"
                                >
                                  <ExternalLink className="w-3 h-3" /> Bukti
                                </button>
                              )}
                            </td>
                            <td className="py-2 px-3">
                              <span className={`inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(k.statusPenilaian)}`}>
                                {k.statusPenilaian}
                              </span>
                              <p className="text-[11px] font-mono-tabular mt-1">
                                Skor: <strong>{k.skor ?? '-'}</strong> · Tertimbang: <strong>{k.nilaiTertimbang}</strong>
                              </p>
                              <p className="text-[10px] text-[#6B7280]">Penilai: {k.penilaiNama || 'Administrator'}</p>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* 9D. Program Kerja */}
            {pelihatModule === 'proker' && (
              visiblePelihatProker.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#6B7280]">Tidak ada data Program Kerja sesuai filter.</p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {visiblePelihatProker.map((p) => (
                    <div key={p.id} className="rounded-xl border border-slate-200 p-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-sm text-[#1F2937]">{p.namaProgram}</span>
                          <span className="ml-2 text-[11px] font-semibold text-[#093275]">— {p.staffNama}</span>
                        </div>
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(p.status)}`}>
                          {p.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#6B7280]">
                        Periode: {p.periodeLabel || '-'} · Waktu: {p.waktuPelaksanaan}
                        {p.kpiNama ? ` · KPI: ${formatKpiLabel(p.kpiNama, p.kpiNomor)}` : ''}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-lg">
                        <p><strong>Tujuan:</strong> {p.tujuanProgram}</p>
                        <p><strong>Target:</strong> {p.targetProgram}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}

            {/* 9E. LPJ */}
            {pelihatModule === 'lpj' && (
              visiblePelihatLpj.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#6B7280]">Tidak ada data LPJ sesuai filter.</p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {visiblePelihatLpj.map((l) => {
                    const safeDoc = normalizeSafeDocUrl(l.dokumentasiUrl);
                    return (
                      <div key={l.id} className="rounded-xl border border-slate-200 p-3.5 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-[#1F2937]">{l.namaKegiatan}</span>
                            <span className="text-[11px] font-semibold text-[#093275]">— {l.staffNama}</span>
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">
                              {l.jenisLpj === 'PROGRAM_KERJA' ? 'Ref Proker' : 'Mandiri'}
                            </span>
                          </div>
                          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(l.status)}`}>
                            {l.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#6B7280]">
                          Pelaksanaan: {l.waktuPelaksanaan} · Periode: {l.periodeLabel || '-'}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-lg">
                          {l.targetDirencanakan && <p><strong>Target:</strong> {l.targetDirencanakan}</p>}
                          <p><strong>Realisasi:</strong> {l.realisasiTarget}</p>
                          <p className="sm:col-span-2"><strong>Ringkasan:</strong> {l.ringkasanPelaksanaan}</p>
                        </div>
                        {safeDoc && (
                          <button
                            type="button"
                            onClick={() =>
                              setDocPreview({
                                url: safeDoc,
                                title: `Dokumentasi LPJ — ${l.namaKegiatan} (${l.staffNama})`,
                              })
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#093275] hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Buka Dokumentasi
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            )}

          </section>
        );
      })()}

      {/* --- MODALS --- */}

      {/* Kontrol Kerja Execution Modal */}
      {kkModal && (() => {
        const kkParsedTpl = parseKontrolTemplateChecklist(kkModal.template.checklist);
        const isTableTpl = kkParsedTpl.templateMode === 'table' && Boolean(kkParsedTpl.table);
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4 overflow-y-auto">
          <div
            className={`bg-white rounded-2xl shadow-xl border border-slate-200 w-full ${
              isTableTpl ? 'max-w-5xl' : 'max-w-4xl'
            } max-h-[90vh] flex flex-col overflow-hidden`}
          >
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setKkModal(null)}
                  title="Kembali"
                  className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div>
                  <h3 className="font-bold text-sm">{kkModal.template.nama}</h3>
                  <p className="text-[11px] text-blue-100">
                    Periode {kkModal.periodKey} · Jam batas {kkModal.template.jamAkhir} WIB
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setKkModal(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={(e) => e.preventDefault()} className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
              {kkModal.locked ? (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <div>
                    <p className="font-bold">Kontrol Kerja Sudah Dikirim &amp; Ditutup</p>
                    <p className="text-[11px]">
                      Data yang sudah dikirim{kkModal.submittedAt ? ` (${kkModal.submittedAt})` : ''} sudah selesai dan tidak dapat diedit lagi.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-[#093275] flex items-start gap-2">
                  <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#093275]" />
                  <div>
                    <p className="font-bold">
                      {kkModal.isDraft ? 'Draft Tersimpan (Bisa Dilanjutkan)' : 'Pengisian Dapat Dicicil'}
                    </p>
                    <p className="text-[11px]">
                      Tekan <strong>Simpan</strong> untuk menyimpan sementara sebagai draft agar bisa diisi lagi nanti, atau tekan <strong>Kirim</strong> jika pengisian sudah selesai dan siap ditutup.
                    </p>
                  </div>
                </div>
              )}

              {(() => {
                const modalKpi = getTemplateKpiIds(kkModal.template)
                  .map((kid) => myKpis.find((k) => k.id === kid))
                  .find(Boolean);
                const kpiNamaRaw = modalKpi?.namaKpi || kkModal.template.kpiNama;
                const kpiNama = kpiNamaRaw ? formatKpiLabel(kpiNamaRaw, modalKpi?.nomorKpi ?? kkModal.template.kpiNomor) : '';
                const kpiTarget = modalKpi ? modalKpi.targetNilai : kkModal.template.kpiTarget;
                const kpiSatuan = modalKpi?.satuanTarget || kkModal.template.kpiSatuanTarget || '';
                const kpiPeriode = modalKpi?.periodePenilaian || kkModal.template.kpiPeriode;
                if ((modalKpi || kkModal.template.kpiId) && kpiNama) {
                  return (
                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-[#093275] flex items-start gap-2.5">
                      <Target className="w-4 h-4 shrink-0 mt-0.5 text-[#093275]" />
                      <div className="space-y-0.5">
                        <p className="font-semibold text-xs">
                          Terhubung dengan KPI: <strong className="font-bold">{kpiNama}</strong>
                        </p>
                        {(kpiPeriode || (kpiTarget !== undefined && kpiTarget !== null)) && (
                          <p className="text-[11px] text-[#1E4B94]">
                            {[
                              kpiPeriode ? `Periode ${kpiPeriode}` : '',
                              kpiTarget !== undefined && kpiTarget !== null
                                ? `Target ${kpiTarget}${kpiSatuan ? ` ${kpiSatuan}` : ''}`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                }
                return (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[#6B7280] flex items-center gap-2">
                    <Target className="w-4 h-4 shrink-0 text-slate-400" />
                    <span className="text-[11px] font-medium">
                      Terhubung dengan KPI: <strong className="text-[#374151]">Belum terhubung dengan KPI</strong>
                    </span>
                  </div>
                );
              })()}

              {kkModal.template.deskripsi && (
                <p className="p-3 rounded-xl bg-blue-50 border border-blue-100 text-[#1F2937]">{kkModal.template.deskripsi}</p>
              )}

              <div className="space-y-2">
                <p className="font-bold text-[#1F2937]">
                  {isTableTpl ? 'Tabel Kontrol Kerja:' : 'Daftar Kegiatan, Checklist & Catatan:'}
                </p>
                {isTableTpl && kkParsedTpl.table ? (
                  <KontrolTableFiller
                    table={kkParsedTpl.table}
                    responses={kkModal.tableResponses}
                    readOnly={kkModal.locked}
                    onChange={(rIdx, colId, value) => {
                      if (kkModal.locked) return;
                      const nextResp = kkParsedTpl.table!.rows.map((_, idx) => ({
                        ...(kkModal.tableResponses[idx] || {}),
                      }));
                      nextResp[rIdx] = { ...(nextResp[rIdx] || {}), [colId]: value };
                      setKkModal({ ...kkModal, tableResponses: nextResp });
                    }}
                  />
                ) : (
                <div className="border border-slate-300 rounded-xl overflow-x-auto">
                  <table className="w-full min-w-[660px] border-collapse text-xs text-left">
                    <thead className="bg-[#093275] text-white">
                      <tr>
                        <th className="py-2 px-2.5 w-10 text-center border border-[#1E4B94]">No</th>
                        <th className="py-2 px-3 border border-[#1E4B94]">Kegiatan</th>
                        <th className="py-2 px-3 w-48 text-center border border-[#1E4B94]">Checklist</th>
                        <th className="py-2 px-3 w-52 border border-[#1E4B94]">Catatan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {kkModal.template.checklist.map((raw, idx) => {
                        const rowBgClass = idx % 2 === 0 ? 'bg-white' : 'bg-slate-50';
                        const parsed = parseKontrolChecklistItem(raw);
                        const itemInlineUrl = parsed.linkUrl || extractInlineHttpUrl(parsed.kegiatan);
                        const itemDrive = itemInlineUrl ? getGoogleDriveEmbedInfo(itemInlineUrl) : { isGoogleDrive: false, embedUrl: null, label: '' };
                        const itemNoteVal = kkModal.itemNotes[idx] || '';

                        const renderKegiatanCell = () => (
                          <div className="space-y-2">
                            <div>
                              <p className="font-semibold text-[#1F2937]">{parsed.kegiatan}</p>
                              {parsed.mode === 'quantity' && (
                                <p className="text-[10px] text-[#6B7280] mt-0.5">
                                  Target maksimal: {parsed.maxQuantity}
                                  {parsed.satuan ? ` ${parsed.satuan}` : ''}
                                </p>
                              )}
                            </div>

                            {itemInlineUrl && (
                              <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-2 space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[10px] font-bold text-[#093275]">
                                    {itemDrive.isGoogleDrive ? `${itemDrive.label} (Tampil Langsung)` : 'Tautan Referensi'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDocPreview({
                                        url: itemInlineUrl,
                                        title: parsed.kegiatan,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#093275] text-white text-[10px] font-bold hover:bg-[#062152]"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    Perbesar
                                  </button>
                                </div>
                                {itemDrive.embedUrl && (
                                  <iframe
                                    src={itemDrive.embedUrl}
                                    title={`Preview ${parsed.kegiatan}`}
                                    loading="lazy"
                                    allow="autoplay"
                                    className="w-full h-44 rounded-lg border border-slate-200 bg-white"
                                  />
                                )}
                              </div>
                            )}

                            {parsed.subItems.length > 0 && (
                              <div className="grid grid-cols-1 gap-1.5 pt-0.5">
                                {parsed.subItems.map((sub, sIdx) => {
                                  const subChecked = Boolean(kkModal.subItemChecks[idx]?.[sIdx]);
                                  const subUrl = sub.linkUrl || extractInlineHttpUrl(sub.label);
                                  const subDrive = subUrl ? getGoogleDriveEmbedInfo(subUrl) : { isGoogleDrive: false, embedUrl: null, label: '' };
                                  return (
                                    <div
                                      key={sIdx}
                                      className={`rounded-lg border p-2 space-y-1.5 transition-colors ${
                                        subChecked
                                          ? 'border-emerald-300 bg-emerald-50/40'
                                          : 'border-slate-300 bg-white'
                                      }`}
                                    >
                                      <label className={`flex items-start gap-2 ${kkModal.locked ? 'cursor-default' : 'cursor-pointer'}`}>
                                        <input
                                          type="checkbox"
                                          checked={subChecked}
                                          disabled={kkModal.locked}
                                          onChange={(e) => {
                                            if (kkModal.locked) return;
                                            const nextSubs = kkModal.subItemChecks.map((arr) => [...arr]);
                                            while (nextSubs.length <= idx) nextSubs.push([]);
                                            const rowArr = [...(nextSubs[idx] || [])];
                                            while (rowArr.length < parsed.subItems.length) rowArr.push(false);
                                            rowArr[sIdx] = e.target.checked;
                                            nextSubs[idx] = rowArr;
                                            setKkModal({ ...kkModal, subItemChecks: nextSubs });
                                          }}
                                          className="mt-0.5 w-3.5 h-3.5 accent-[#093275] shrink-0"
                                        />
                                        <span className="text-[11px] font-semibold text-[#1F2937] leading-snug">
                                          {sub.label}
                                        </span>
                                      </label>
                                      {subUrl && (
                                        <div className="pl-5 space-y-1.5">
                                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                                            <span className="text-[10px] font-bold text-[#093275]">
                                              {subDrive.isGoogleDrive ? `${subDrive.label} (Preview Langsung)` : 'Tautan Sub-Rincian'}
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setDocPreview({
                                                  url: subUrl,
                                                  title: `${parsed.kegiatan} — ${sub.label}`,
                                                })
                                              }
                                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#093275] text-[10px] font-bold hover:bg-blue-100"
                                            >
                                              <Eye className="w-3 h-3" />
                                              Buka Penuh
                                            </button>
                                          </div>
                                          {subDrive.embedUrl && (
                                            <iframe
                                              src={subDrive.embedUrl}
                                              title={`Preview ${sub.label}`}
                                              loading="lazy"
                                              allow="autoplay"
                                              className="w-full h-40 rounded-lg border border-slate-200 bg-white"
                                            />
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );

                        const renderNoteCell = () => (
                          <td className="py-2.5 px-2.5 border border-slate-300 align-top">
                            {kkModal.locked ? (
                              <p className="text-[11px] text-[#374151] whitespace-pre-wrap">
                                {itemNoteVal || '-'}
                              </p>
                            ) : (
                              <textarea
                                rows={2}
                                value={itemNoteVal}
                                onChange={(e) => {
                                  const nextNotes = [...kkModal.itemNotes];
                                  while (nextNotes.length <= idx) nextNotes.push('');
                                  nextNotes[idx] = e.target.value;
                                  setKkModal({ ...kkModal, itemNotes: nextNotes });
                                }}
                                placeholder="Catatan (mis. santri terlambat, kendala...)"
                                className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] focus:border-[#093275] outline-none"
                              />
                            )}
                          </td>
                        );

                        if (parsed.mode === 'quantity') {
                          const rawQty = kkModal.itemValues[idx];
                          const numQty =
                            rawQty !== null && rawQty !== undefined && Number.isFinite(Number(rawQty))
                              ? Math.max(0, Math.min(parsed.maxQuantity, Math.round(Number(rawQty))))
                              : null;
                          const qtyPct =
                            numQty !== null && parsed.maxQuantity > 0
                              ? Math.round((numQty / parsed.maxQuantity) * 100)
                              : 0;
                          const qtySelectOptions =
                            parsed.maxQuantity <= 500
                              ? Array.from({ length: parsed.maxQuantity + 1 }, (_, n) => n)
                              : null;

                          return (
                            <tr key={`${idx}_${raw}`} className={`${rowBgClass} align-top`}>
                              <td className="py-2.5 px-2.5 text-center font-mono-tabular text-[#4B5563] border border-slate-300">{idx + 1}</td>
                              <td className="py-2.5 px-3 border border-slate-300">{renderKegiatanCell()}</td>
                              <td className="py-2.5 px-3 border border-slate-300">
                                <div className="flex flex-wrap items-center justify-center gap-2">
                                  {qtySelectOptions ? (
                                    <select
                                      disabled={kkModal.locked}
                                      value={numQty === null ? '' : String(numQty)}
                                      onChange={(e) => {
                                        if (kkModal.locked) return;
                                        const valStr = e.target.value;
                                        const valNum = valStr === '' ? null : Number(valStr);
                                        const nextVals = [...kkModal.itemValues];
                                        const nextChecked = [...kkModal.checkedItems];
                                        const nextSel = [...kkModal.itemSelections];
                                        nextVals[idx] = valNum;
                                        nextChecked[idx] = valNum !== null && valNum >= parsed.maxQuantity;
                                        nextSel[idx] = valNum !== null ? (valNum >= parsed.maxQuantity ? 'yes' : 'no') : null;
                                        setKkModal({
                                          ...kkModal,
                                          itemValues: nextVals,
                                          checkedItems: nextChecked,
                                          itemSelections: nextSel,
                                        });
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-[#1F2937] disabled:bg-slate-100"
                                    >
                                      <option value="">
                                        -- Pilih (0 s/d {parsed.maxQuantity}
                                        {parsed.satuan ? ` ${parsed.satuan}` : ''}) --
                                      </option>
                                      {qtySelectOptions.map((n) => (
                                        <option key={n} value={String(n)}>
                                          {n}/{parsed.maxQuantity}
                                          {parsed.satuan ? ` ${parsed.satuan}` : ''}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <div className="inline-flex items-center gap-1.5">
                                      <input
                                        type="number"
                                        min={0}
                                        max={parsed.maxQuantity}
                                        disabled={kkModal.locked}
                                        value={numQty === null ? '' : numQty}
                                        placeholder="0"
                                        onChange={(e) => {
                                          if (kkModal.locked) return;
                                          const rawStr = e.target.value;
                                          const valNum =
                                            rawStr === ''
                                              ? null
                                              : Math.max(0, Math.min(parsed.maxQuantity, Math.round(Number(rawStr) || 0)));
                                          const nextVals = [...kkModal.itemValues];
                                          const nextChecked = [...kkModal.checkedItems];
                                          const nextSel = [...kkModal.itemSelections];
                                          nextVals[idx] = valNum;
                                          nextChecked[idx] = valNum !== null && valNum >= parsed.maxQuantity;
                                          nextSel[idx] = valNum !== null ? (valNum >= parsed.maxQuantity ? 'yes' : 'no') : null;
                                          setKkModal({
                                            ...kkModal,
                                            itemValues: nextVals,
                                            checkedItems: nextChecked,
                                            itemSelections: nextSel,
                                          });
                                        }}
                                        className="w-20 px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-center"
                                      />
                                      <span className="text-[11px] font-bold text-[#374151]">
                                        / {parsed.maxQuantity}
                                        {parsed.satuan ? ` ${parsed.satuan}` : ''}
                                      </span>
                                    </div>
                                  )}
                                  {numQty !== null && (
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold font-mono-tabular ${
                                        qtyPct >= 80
                                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                          : qtyPct >= 50
                                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                                      }`}
                                    >
                                      {qtyPct}%
                                    </span>
                                  )}
                                </div>
                              </td>
                              {renderNoteCell()}
                            </tr>
                          );
                        }
                        const sel = kkModal.itemSelections[idx] ?? (kkModal.locked ? (kkModal.checkedItems[idx] ? 'yes' : 'no') : null);
                        return (
                          <tr key={`${idx}_${raw}`} className={`${rowBgClass} align-top`}>
                            <td className="py-2.5 px-2.5 text-center font-mono-tabular text-[#4B5563] border border-slate-300">{idx + 1}</td>
                            <td className="py-2.5 px-3 border border-slate-300">{renderKegiatanCell()}</td>
                            <td className="py-2.5 px-3 border border-slate-300">
                              <div className="flex flex-wrap items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={kkModal.locked}
                                  onClick={() => {
                                    if (kkModal.locked) return;
                                    const nextChecked = [...kkModal.checkedItems];
                                    const nextSel = [...kkModal.itemSelections];
                                    nextChecked[idx] = true;
                                    nextSel[idx] = 'yes';
                                    setKkModal({ ...kkModal, checkedItems: nextChecked, itemSelections: nextSel });
                                  }}
                                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                                    sel === 'yes'
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-white text-slate-600 border-slate-200 hover:bg-emerald-50'
                                  } ${kkModal.locked ? 'cursor-not-allowed' : ''}`}
                                >
                                  {parsed.positifLabel}
                                </button>
                                <span className="text-slate-300 font-bold">|</span>
                                <button
                                  type="button"
                                  disabled={kkModal.locked}
                                  onClick={() => {
                                    if (kkModal.locked) return;
                                    const nextChecked = [...kkModal.checkedItems];
                                    const nextSel = [...kkModal.itemSelections];
                                    nextChecked[idx] = false;
                                    nextSel[idx] = 'no';
                                    setKkModal({ ...kkModal, checkedItems: nextChecked, itemSelections: nextSel });
                                  }}
                                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                                    sel === 'no'
                                      ? 'bg-rose-600 text-white border-rose-600'
                                      : 'bg-white text-slate-600 border-slate-200 hover:bg-rose-50'
                                  } ${kkModal.locked ? 'cursor-not-allowed' : ''}`}
                                >
                                  {parsed.negatifLabel}
                                </button>
                              </div>
                            </td>
                            {renderNoteCell()}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                )}
              </div>

              <div>
                <label className="block font-bold mb-1">
                  Catatan Pelaksanaan secara umum. {kkModal.template.wajibCatatan ? '*' : '(Opsional)'}
                </label>
                <textarea
                  rows={2}
                  disabled={kkModal.locked}
                  value={kkModal.catatan}
                  onChange={(e) => setKkModal({ ...kkModal, catatan: e.target.value })}
                  placeholder="Tuliskan catatan pelaksanaan secara umum..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 disabled:bg-slate-50 disabled:text-[#4B5563]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-bold">
                  Tautan / Lampiran Dokumentasi {kkModal.template.wajibDokumentasi ? '*' : '(Opsional)'}
                </label>
                {kkModal.locked ? (
                  (() => {
                    const safeDoc = normalizeSafeDocUrl(kkModal.dokumentasiUrl);
                    const driveInfo = safeDoc ? getGoogleDriveEmbedInfo(safeDoc) : { isGoogleDrive: false, embedUrl: null, label: '' };
                    return safeDoc ? (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDocPreview({
                              url: safeDoc,
                              title: `Dokumentasi Kontrol Kerja — ${kkModal.template.nama}`,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 text-[#093275] font-semibold hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Buka Lampiran Dokumentasi
                        </button>
                        {driveInfo.embedUrl && (
                          <iframe
                            src={driveInfo.embedUrl}
                            title={`Preview ${kkModal.template.nama}`}
                            loading="lazy"
                            allow="autoplay"
                            className="w-full h-56 rounded-xl border border-slate-200 bg-white"
                          />
                        )}
                      </div>
                    ) : (
                      <p className="text-[#6B7280]">Tidak ada lampiran dokumentasi.</p>
                    );
                  })()
                ) : (
                  <>
                    <input
                      type="text"
                      value={kkModal.dokumentasiUrl}
                      onChange={(e) => setKkModal({ ...kkModal, dokumentasiUrl: e.target.value })}
                      placeholder="https://drive.google.com/... atau unggah file di bawah"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                    {(() => {
                      const draftSafe = normalizeSafeDocUrl(kkModal.dokumentasiUrl);
                      const draftDrive = draftSafe ? getGoogleDriveEmbedInfo(draftSafe) : { isGoogleDrive: false, embedUrl: null, label: '' };
                      if (!draftDrive.embedUrl) return null;
                      return (
                        <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-2 space-y-1.5">
                          <p className="text-[10px] font-bold text-[#093275]">Preview Langsung {draftDrive.label}:</p>
                          <iframe
                            src={draftDrive.embedUrl}
                            title="Preview Google Drive"
                            loading="lazy"
                            allow="autoplay"
                            className="w-full h-52 rounded-lg border border-slate-200 bg-white"
                          />
                        </div>
                      );
                    })()}
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 font-semibold cursor-pointer hover:bg-slate-100">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingDoc ? 'Mengunggah...' : 'Unggah Foto / PDF (Otomatis diperkecil · PDF maks 500KB)'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,application/pdf"
                        className="hidden"
                        disabled={uploadingDoc}
                        onChange={(e) =>
                          void handleFileUpload(e.target.files?.[0] || null, (url) =>
                            setKkModal((prev) => (prev ? { ...prev, dokumentasiUrl: url } : null))
                          )
                        }
                      />
                    </label>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const existingLog =
                      kontrolLogs.find((l) => l.templateId === kkModal.template.id && l.periodKey === kkModal.periodKey) ||
                      null;
                    const linkedKpi = getTemplateKpiIds(kkModal.template)
                      .map((kid) => myKpis.find((k) => k.id === kid))
                      .find(Boolean) || null;
                    void downloadKontrolKerjaDetailPdf({
                      schoolName: school.namaSekolah,
                      template: kkModal.template,
                      staffList: directory,
                      linkedKpi,
                      log: existingLog,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#093275] font-bold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  {kkModal.locked ? (
                    <button type="button" onClick={() => setKkModal(null)} className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold hover:bg-[#062152]">
                      Tutup
                    </button>
                  ) : (
                    <>
                      <button type="button" onClick={() => setKkModal(null)} className="px-3.5 py-2 rounded-xl border border-slate-200 font-semibold hover:bg-slate-50">
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={saving || uploadingDoc}
                        onClick={() => void handleSaveKontrolKerja('draft')}
                        title="Simpan sementara sebagai draft agar bisa dilanjutkan nanti"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#093275] bg-white text-[#093275] font-bold hover:bg-blue-50 disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {saving && kkSaveMode === 'draft' ? 'Menyimpan...' : 'Simpan'}
                      </button>
                      <button
                        type="button"
                        disabled={saving || uploadingDoc}
                        onClick={() => void handleSaveKontrolKerja('submit')}
                        title="Kirim final, selesaikan dan tutup pengisian (tidak bisa diedit lagi)"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#093275] text-white font-bold hover:bg-[#062152] disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {saving && kkSaveMode === 'submit' ? 'Mengirim...' : 'Kirim'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* KPI Realisasi Input Modal */}
      {kpiInputModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setKpiInputModal(null)}
                  title="Kembali"
                  className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <h3 className="font-bold text-sm">Isi Realisasi KPI</h3>
              </div>
              <button type="button" onClick={() => setKpiInputModal(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveKpiRealisasi} className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-bold text-sm text-[#093275]">{formatKpiLabel(kpiInputModal.kpi.namaKpi, kpiInputModal.kpi.nomorKpi)}</p>
                <p><strong>Sasaran:</strong> {kpiInputModal.kpi.sasaran}</p>
                <p className="whitespace-pre-line break-words"><strong>Indikator:</strong> {kpiInputModal.kpi.indikator}</p>
                <p>
                  <strong>Target:</strong> {kpiInputModal.kpi.targetNilai} {kpiInputModal.kpi.satuanTarget} ·{' '}
                  <strong>Bobot:</strong> {kpiInputModal.kpi.bobot}%
                </p>
                {kpiInputModal.kpi.petunjukPengisian && (
                  <p className="text-[#093275]"><strong>Catatan:</strong> {kpiInputModal.kpi.petunjukPengisian}</p>
                )}
              </div>

              {kpiInputModal.kpi.catatanPenilai && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                  <strong>Catatan Penilai:</strong> {kpiInputModal.kpi.catatanPenilai}
                </div>
              )}

              <div>
                <label className="block font-bold mb-1">Realisasi Pencapaian *</label>
                <input
                  type="text"
                  required
                  value={kpiInputModal.realisasi}
                  onChange={(e) => setKpiInputModal({ ...kpiInputModal, realisasi: e.target.value })}
                  placeholder={`Contoh: 95 ${kpiInputModal.kpi.satuanTarget}`}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">Catatan Pegawai</label>
                <textarea
                  rows={2}
                  value={kpiInputModal.catatanPegawai}
                  onChange={(e) => setKpiInputModal({ ...kpiInputModal, catatanPegawai: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-bold">Tautan Dokumentasi / Bukti Dukung</label>
                <input
                  type="text"
                  value={kpiInputModal.dokumentasiUrl}
                  onChange={(e) => setKpiInputModal({ ...kpiInputModal, dokumentasiUrl: e.target.value })}
                  placeholder="https://... atau unggah file"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingDoc ? 'Mengunggah...' : 'Unggah File Bukti (PDF/Gambar)'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    className="hidden"
                    disabled={uploadingDoc}
                    onChange={(e) =>
                      void handleFileUpload(e.target.files?.[0] || null, (url) =>
                        setKpiInputModal((prev) => (prev ? { ...prev, dokumentasiUrl: url } : null))
                      )
                    }
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setKpiInputModal(null)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold">
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingDoc}
                  className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold hover:bg-[#062152]"
                >
                  {saving ? 'Menyimpan...' : 'Kirim Realisasi KPI'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Penilai Staff KPI List Modal (when clicking an employee in Penilaian KPI Pegawai Binaan) */}
      {penilaiDetailStaffId && (() => {
        const staffItems = penilaiKpis
          .filter((k) => k.staffId === penilaiDetailStaffId)
          .sort(compareKpiByNomor);
        const staffName = staffItems[0]?.staffNama || 'Pegawai';
        const totalBobot = staffItems.reduce((sum, k) => sum + (Number(k.bobot) || 0), 0);
        const totalNilaiTertimbang = Number(
          staffItems.reduce((sum, k) => sum + (Number(k.nilaiTertimbang) || 0), 0).toFixed(2)
        );

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4"
            onClick={() => setPenilaiDetailStaffId(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden text-xs"
            >
              <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPenilaiDetailStaffId(null)}
                    title="Kembali"
                    className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div>
                    <h3 className="font-bold text-sm sm:text-base">Daftar KPI Pegawai Binaan — {staffName}</h3>
                    <p className="text-[11px] text-blue-100">
                      {staffItems.length} KPI · Total Bobot {totalBobot}% · Nilai Akhir {totalNilaiTertimbang}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPenilaiDetailStaffId(null)}
                  className="p-1.5 rounded-lg hover:bg-white/15"
                  title="Tutup"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[#6B7280] block">Jumlah KPI</span>
                    <strong className="text-base text-[#1F2937] tabular-nums">{staffItems.length} KPI</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800">
                    <span className="block opacity-80">Total Bobot KPI</span>
                    <strong className="text-base tabular-nums">{totalBobot}%</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                    <span className="text-[#093275] block">Total Nilai Akhir KPI</span>
                    <strong className="text-base text-[#093275] tabular-nums">{totalNilaiTertimbang}</strong>
                  </div>
                </div>

                {staffItems.length === 0 ? (
                  <p className="text-center text-[#6B7280] py-8">Belum ada KPI untuk pegawai ini.</p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#093275] text-white">
                        <tr>
                          <th className="py-2.5 px-3">Periode</th>
                          <th className="py-2.5 px-3">KPI &amp; Target</th>
                          <th className="py-2.5 px-3">Realisasi Pegawai</th>
                          <th className="py-2.5 px-3">Status &amp; Skor</th>
                          <th className="py-2.5 px-3 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {staffItems.map((k, idx) => {
                          const safeDoc = normalizeSafeDocUrl(k.dokumentasiUrl);
                          const isSelf = k.staffId === staff.id;
                          const linkedTpls = penilaiKontrolTemplates.filter((t) => getTemplateKpiIds(t).includes(k.id));
                          const linkedTplIds = new Set(linkedTpls.map((t) => t.id));
                          const linkedLogs = penilaiKontrolLogs.filter(
                            (l) => linkedTplIds.has(l.templateId) && l.staffId === k.staffId
                          );
                          const avgPct =
                            linkedLogs.length > 0
                              ? Math.round(
                                  linkedLogs.reduce((acc, l) => acc + (Number(l.persentase) || 0), 0) / linkedLogs.length
                                )
                              : 0;
                          const doneItems = linkedLogs.reduce((acc, l) => acc + (Number(l.completedItems) || 0), 0);
                          const totalItems = linkedLogs.reduce((acc, l) => acc + (Number(l.totalItems) || 0), 0);

                          return (
                            <tr key={k.id} className="align-top hover:bg-slate-50">
                              <td className="py-3 px-3 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#093275] font-semibold text-[11px]">
                                  {k.periodePenilaian}
                                </span>
                              </td>
                              <td className="py-3 px-3 space-y-1.5">
                                <div>
                                  <p className="font-bold text-[#1F2937]">{formatKpiLabel(k.namaKpi, k.nomorKpi || idx + 1)}</p>
                                  <p className="text-[11px] text-[#6B7280]">
                                    Target: {k.targetNilai} {k.satuanTarget} · Bobot {k.bobot}%
                                  </p>
                                </div>
                                {linkedTpls.length > 0 && (
                                  <div className="p-2 rounded-lg bg-blue-50/70 border border-blue-200 space-y-1">
                                    <p className="text-[11px] font-bold text-[#093275]">
                                      Terhubung Kontrol Kerja ({linkedTpls.length} form · {linkedLogs.length} pengisian)
                                    </p>
                                    <p className="text-[10px] text-[#374151] tabular-nums">
                                      Rata-rata Ketercapaian: <strong>{avgPct}%</strong> ({doneItems}/{totalItems} checklist)
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() => setKpiKontrolDetail(k)}
                                      className="inline-flex items-center gap-1 text-[10px] font-bold text-[#093275] hover:underline"
                                    >
                                      <Eye className="w-3 h-3" />
                                      Lihat Daftar Kontrol Kerja Lengkap
                                    </button>
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3 max-w-xs">
                                <p className="font-semibold">{k.realisasi || 'Belum diisi'}</p>
                                {k.catatanPegawai && <p className="text-[11px] text-[#6B7280]">{k.catatanPegawai}</p>}
                                {safeDoc && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDocPreview({
                                        url: safeDoc,
                                        title: `Bukti KPI — ${k.staffNama} (${k.namaKpi})`,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 text-[11px] text-[#093275] font-semibold hover:underline"
                                  >
                                    <ExternalLink className="w-3 h-3" /> Lihat Bukti
                                  </button>
                                )}
                              </td>
                              <td className="py-3 px-3">
                                <span className={`inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(k.statusPenilaian)}`}>
                                  {k.statusPenilaian}
                                </span>
                                <p className="text-[11px] font-mono-tabular mt-1">
                                  Skor: <strong>{k.skor ?? '-'}</strong> · Tertimbang: <strong>{k.nilaiTertimbang}</strong>
                                </p>
                              </td>
                              <td className="py-3 px-3 text-right">
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  title={isSelf ? 'Tidak dapat menilai KPI sendiri' : 'Beri Nilai KPI'}
                                  onClick={() =>
                                    setKpiEvalModal({
                                      kpi: k,
                                      statusPenilaian: k.statusPenilaian === 'Belum dinilai' ? 'Tercapai' : k.statusPenilaian,
                                      skor: k.skor !== null ? String(k.skor) : '',
                                      catatanPenilai: k.catatanPenilai || '',
                                    })
                                  }
                                  className="px-3 py-1.5 rounded-xl bg-[#093275] text-white font-semibold hover:bg-[#062152] disabled:opacity-40"
                                >
                                  Nilai KPI
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2 shrink-0">
                {staffItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const st = directory.find((d) => d.id === penilaiDetailStaffId);
                      void downloadKpiPegawaiPdf({
                        schoolName: school.namaSekolah,
                        staff: {
                          namaLengkap: staffName,
                          jabatan: st?.jabatan,
                          jenisPegawai: st?.jenisPegawai,
                          niy: st?.niy,
                          fotoProfilUrl: st?.fotoProfilUrl,
                        },
                        periodeLabel:
                          Array.from(new Set(staffItems.map((x) => x.periodePenilaian).filter(Boolean))).join(', ') ||
                          'Semua Periode',
                        kpis: staffItems,
                        kontrolTemplates: penilaiKontrolTemplates,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PDF KPI
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPenilaiDetailStaffId(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-[#374151] hover:bg-slate-100"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Penilai KPI Evaluate Modal */}
      {kpiEvalModal && (() => {
        const linkedTpls = penilaiKontrolTemplates.filter((t) => getTemplateKpiIds(t).includes(kpiEvalModal.kpi.id));
        const linkedTplIds = new Set(linkedTpls.map((t) => t.id));
        const linkedLogs = penilaiKontrolLogs
          .filter((l) => linkedTplIds.has(l.templateId) && l.staffId === kpiEvalModal.kpi.staffId)
          .sort((a, b) => b.tanggal.localeCompare(a.tanggal));
        const totalLogs = linkedLogs.length;
        const selesaiCount = linkedLogs.filter((l) => l.status === 'Selesai').length;
        const terlambatCount = linkedLogs.filter((l) => l.isTerlambat).length;
        const totalItems = linkedLogs.reduce((acc, l) => acc + (Number(l.totalItems) || 0), 0);
        const doneItems = linkedLogs.reduce((acc, l) => acc + (Number(l.completedItems) || 0), 0);
        const avgPersentase =
          totalLogs > 0
            ? Math.round(linkedLogs.reduce((acc, l) => acc + (Number(l.persentase) || 0), 0) / totalLogs)
            : 0;

        return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 overflow-y-auto">
          <div className={`bg-white rounded-2xl shadow-xl border border-slate-200 w-full ${linkedTpls.length > 0 ? 'max-w-3xl' : 'max-w-lg'} max-h-[90vh] flex flex-col overflow-hidden`}>
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setKpiEvalModal(null)}
                  title="Kembali"
                  className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <h3 className="font-bold text-sm">Nilai KPI Pegawai</h3>
              </div>
              <button type="button" onClick={() => setKpiEvalModal(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveKpiEvaluation} className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-bold text-[#093275]">{kpiEvalModal.kpi.staffNama} — {formatKpiLabel(kpiEvalModal.kpi.namaKpi, kpiEvalModal.kpi.nomorKpi)}</p>
                <p><strong>Target:</strong> {kpiEvalModal.kpi.targetNilai} {kpiEvalModal.kpi.satuanTarget} (Bobot {kpiEvalModal.kpi.bobot}%)</p>
                <p><strong>Realisasi:</strong> {kpiEvalModal.kpi.realisasi || 'Belum diisi'}</p>
                {kpiEvalModal.kpi.catatanPegawai && <p><strong>Catatan Pegawai:</strong> {kpiEvalModal.kpi.catatanPegawai}</p>}
              </div>

              {linkedTpls.length > 0 && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold text-[#093275]">
                      Daftar Kontrol Kerja Terhubung &amp; Ringkasan Ketercapaian Kinerja
                    </h4>
                    <span className="px-2.5 py-0.5 rounded-lg bg-[#093275] text-white font-bold text-[10px]">
                      {linkedTpls.length} Form Kontrol Kerja
                    </span>
                  </div>

                  {/* Ringkasan Ketercapaian Kinerja */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="p-2.5 rounded-xl bg-white border border-blue-100">
                      <span className="text-[10px] text-[#6B7280] block">Form Terhubung</span>
                      <strong className="text-sm text-[#1F2937] tabular-nums">{linkedTpls.length} Form</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-blue-100">
                      <span className="text-[10px] text-[#6B7280] block">Total Pengisian</span>
                      <strong className="text-sm text-[#093275] tabular-nums">{totalLogs} Kali</strong>
                      <span className="text-[10px] text-emerald-700 block">{selesaiCount} selesai penuh</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-blue-100">
                      <span className="text-[10px] text-[#6B7280] block">Rata-rata Capaian</span>
                      <strong className="text-sm text-emerald-700 tabular-nums">{avgPersentase}%</strong>
                      <span className="text-[10px] text-[#6B7280] block">{doneItems}/{totalItems} item terlaksana</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-blue-100">
                      <span className="text-[10px] text-[#6B7280] block">Ketepatan Waktu</span>
                      <strong className="text-sm text-[#1F2937] tabular-nums">
                        {Math.max(0, totalLogs - terlambatCount)} Tepat
                      </strong>
                      <span className="text-[10px] text-amber-700 block">{terlambatCount} terlambat</span>
                    </div>
                  </div>

                  {/* Daftar Lengkap Kontrol Kerja */}
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-0.5">
                    {linkedTpls.map((t) => {
                      const tLogs = linkedLogs.filter((l) => l.templateId === t.id);
                      return (
                        <div key={t.id} className="rounded-xl bg-white border border-slate-200 p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="font-bold text-[#1F2937]">{t.nama}</p>
                              <p className="text-[10px] text-[#6B7280]">
                                {formatKontrolScheduleSummary(t)} · {t.jamMulai}–{t.jamAkhir} WIB · {t.checklist.length} kegiatan
                              </p>
                            </div>
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[#1F2937] font-bold text-[10px]">
                              {tLogs.length} pengisian
                            </span>
                          </div>

                          {tLogs.length === 0 ? (
                            <p className="text-[11px] text-[#6B7280] italic">Pegawai belum mengisi kontrol kerja ini.</p>
                          ) : (
                            <div className="space-y-2">
                              {tLogs.map((l) => {
                                const safeLogDoc = normalizeSafeDocUrl(l.dokumentasiUrl);
                                return (
                                  <div key={l.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-bold text-[#1F2937]">{formatTanggalID(l.tanggal)}</span>
                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${getStatusBadgeClass(l.status)}`}>
                                          {l.status}
                                        </span>
                                        {l.isTerlambat && (
                                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                            Terlambat
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <span className="font-bold text-[#093275] tabular-nums text-[11px]">
                                          {l.completedItems}/{l.totalItems} ({l.persentase}%)
                                        </span>
                                        {safeLogDoc && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setDocPreview({
                                                url: safeLogDoc,
                                                title: `Dokumentasi Kontrol Kerja — ${t.nama} (${formatTanggalID(l.tanggal)})`,
                                              })
                                            }
                                            className="inline-flex items-center gap-1 text-[10px] font-bold text-[#093275] hover:underline"
                                          >
                                            <ExternalLink className="w-3 h-3" /> Bukti
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                    {(() => {
                                      const parsedInlineTpl = parseKontrolTemplateChecklist(t.checklist);
                                      if (parsedInlineTpl.templateMode === 'table' && parsedInlineTpl.table) {
                                        const tbl = parsedInlineTpl.table;
                                        return (
                                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                                            {tbl.rows.map((r, rIdx) => {
                                              const rowRes = parseTableRowResponse(l.itemNotes?.[rIdx]);
                                              const firstLabelCol = tbl.columns.find((c) => c.type === 'label') || tbl.columns[0];
                                              const rowTitle = firstLabelCol
                                                ? r.cells[firstLabelCol.id] || `Baris ${rIdx + 1}`
                                                : `Baris ${rIdx + 1}`;
                                              const answerCols = tbl.columns.filter((c) => c.id !== firstLabelCol?.id);
                                              const answerSummary = answerCols
                                                .map((c) => formatTableCellSummary(c, rowRes[c.id], r.cells[c.id]))
                                                .join(' · ');
                                              return (
                                                <div
                                                  key={r.id}
                                                  className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white border border-slate-100 text-[10px]"
                                                >
                                                  <span className="text-[#374151] truncate">{rIdx + 1}. {rowTitle}</span>
                                                  <span className="shrink-0 font-bold text-[#093275] truncate max-w-[140px]">
                                                    {answerSummary || '-'}
                                                  </span>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        );
                                      }
                                      return (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                                      {t.checklist.map((raw, idx) => {
                                        const parsed = parseKontrolChecklistItem(raw);
                                        if (parsed.mode === 'quantity') {
                                          const qVal = Number(l.itemValues?.[idx] ?? (l.checkedItems[idx] ? parsed.maxQuantity : 0));
                                          const qPct = parsed.maxQuantity > 0 ? Math.round((qVal / parsed.maxQuantity) * 100) : 0;
                                          return (
                                            <div
                                              key={idx}
                                              className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white border border-slate-100 text-[10px]"
                                            >
                                              <span className="text-[#374151] truncate">{parsed.kegiatan}</span>
                                              <span className={`shrink-0 font-bold tabular-nums ${qPct >= 80 ? 'text-emerald-700' : qPct >= 50 ? 'text-amber-700' : 'text-rose-600'}`}>
                                                {qVal}/{parsed.maxQuantity}{parsed.satuan ? ` ${parsed.satuan}` : ''} ({qPct}%)
                                              </span>
                                            </div>
                                          );
                                        }
                                        const checked = Boolean(l.checkedItems[idx]);
                                        return (
                                          <div
                                            key={idx}
                                            className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white border border-slate-100 text-[10px]"
                                          >
                                            <span className="text-[#374151] truncate">{parsed.kegiatan}</span>
                                            <span
                                              className={`shrink-0 font-bold ${
                                                checked ? 'text-emerald-700' : 'text-rose-600'
                                              }`}
                                            >
                                              {checked ? parsed.positifLabel : parsed.negatifLabel}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                      );
                                    })()}
                                    {l.catatan && <p className="text-[10px] text-[#4B5563]">Catatan: {l.catatan}</p>}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Status Penilaian *</label>
                  <select
                    value={kpiEvalModal.statusPenilaian}
                    onChange={(e) => setKpiEvalModal({ ...kpiEvalModal, statusPenilaian: e.target.value as KpiStatusPenilaian })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    {(['Belum dinilai', 'Tercapai', 'Sebagian tercapai', 'Belum tercapai', 'Perlu revisi'] as KpiStatusPenilaian[]).map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Skor (0–100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    value={kpiEvalModal.skor}
                    onChange={(e) => setKpiEvalModal({ ...kpiEvalModal, skor: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-blue-50 text-[#093275] font-semibold">
                Estimasi Nilai Tertimbang:{' '}
                <strong className="font-mono-tabular">
                  {kpiEvalModal.skor.trim() !== ''
                    ? ((Number(kpiEvalModal.skor) * kpiEvalModal.kpi.bobot) / 100).toFixed(2)
                    : '0'}
                </strong>
              </div>

              <div>
                <label className="block font-bold mb-1">
                  Catatan Evaluasi {kpiEvalModal.statusPenilaian === 'Perlu revisi' ? '*' : ''}
                </label>
                <textarea
                  rows={3}
                  value={kpiEvalModal.catatanPenilai}
                  onChange={(e) => setKpiEvalModal({ ...kpiEvalModal, catatanPenilai: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setKpiEvalModal(null)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold">
                  Batal
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold">
                  {saving ? 'Menyimpan...' : 'Simpan Penilaian'}
                </button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* Dedicated Linked Kontrol Kerja Detail Modal for Penilai KPI */}
      {kpiKontrolDetail && (() => {
        const linkedTpls = penilaiKontrolTemplates.filter((t) => getTemplateKpiIds(t).includes(kpiKontrolDetail.id));
        const linkedTplIds = new Set(linkedTpls.map((t) => t.id));
        const linkedLogs = penilaiKontrolLogs
          .filter((l) => linkedTplIds.has(l.templateId) && l.staffId === kpiKontrolDetail.staffId)
          .sort((a, b) => b.tanggal.localeCompare(a.tanggal));
        const totalLogs = linkedLogs.length;
        const selesaiCount = linkedLogs.filter((l) => l.status === 'Selesai').length;
        const terlambatCount = linkedLogs.filter((l) => l.isTerlambat).length;
        const totalItems = linkedLogs.reduce((acc, l) => acc + (Number(l.totalItems) || 0), 0);
        const doneItems = linkedLogs.reduce((acc, l) => acc + (Number(l.completedItems) || 0), 0);
        const avgPersentase =
          totalLogs > 0
            ? Math.round(linkedLogs.reduce((acc, l) => acc + (Number(l.persentase) || 0), 0) / totalLogs)
            : 0;

        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 overflow-y-auto" onClick={() => setKpiKontrolDetail(null)}>
            <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden text-xs">
              <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setKpiKontrolDetail(null)}
                    title="Kembali"
                    className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div>
                    <h3 className="font-bold text-sm">Kontrol Kerja Terhubung KPI — {kpiKontrolDetail.staffNama}</h3>
                    <p className="text-[11px] text-blue-100">{formatKpiLabel(kpiKontrolDetail.namaKpi, kpiKontrolDetail.nomorKpi)} ({kpiKontrolDetail.periodePenilaian})</p>
                  </div>
                </div>
                <button type="button" onClick={() => setKpiKontrolDetail(null)} title="Tutup">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto space-y-4 flex-1">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[11px] text-[#6B7280] block">Form Kontrol Kerja</span>
                    <strong className="text-base text-[#1F2937] tabular-nums">{linkedTpls.length} Form</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                    <span className="text-[11px] text-[#093275] block">Total Pengisian</span>
                    <strong className="text-base text-[#093275] tabular-nums">{totalLogs} Kali</strong>
                    <span className="text-[10px] text-emerald-700 block">{selesaiCount} selesai 100%</span>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                    <span className="text-[11px] text-emerald-800 block">Rata-rata Ketercapaian</span>
                    <strong className="text-base text-emerald-700 tabular-nums">{avgPersentase}%</strong>
                    <span className="text-[10px] text-emerald-800 block">{doneItems}/{totalItems} item selesai</span>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                    <span className="text-[11px] text-amber-800 block">Ketepatan Waktu</span>
                    <strong className="text-base text-amber-900 tabular-nums">{Math.max(0, totalLogs - terlambatCount)} Tepat</strong>
                    <span className="text-[10px] text-amber-800 block">{terlambatCount} kali terlambat</span>
                  </div>
                </div>

                {linkedTpls.map((t) => {
                  const tLogs = linkedLogs.filter((l) => l.templateId === t.id);
                  const tAvgPct =
                    tLogs.length > 0
                      ? Math.round(tLogs.reduce((acc, l) => acc + (Number(l.persentase) || 0), 0) / tLogs.length)
                      : 0;
                  return (
                    <div key={t.id} className="rounded-xl border border-slate-200 overflow-hidden bg-white">
                      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-sm text-[#093275]">Tabel Form Kontrol Kerja: {t.nama}</p>
                          <p className="text-[11px] text-[#6B7280]">
                            {formatKontrolScheduleSummary(t)} · {t.jamMulai}–{t.jamAkhir} WIB · {t.checklist.length} kegiatan
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#093275] border border-blue-200 font-bold text-[11px] tabular-nums">
                            {tLogs.length} pengisian · Rata-rata {tAvgPct}%
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const parentKpi = kpiKontrolDetail;
                              setKpiKontrolDetail(null);
                              setPenilaiKkRekapModal({
                                kpi: parentKpi,
                                selectedTemplateId: t.id,
                                expandedLogId: tLogs[0]?.id || null,
                                highlightKegiatanIndex: null,
                                monthFilter: 'ALL',
                                returnToKpi: parentKpi,
                              });
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#093275] hover:bg-[#062152] text-white font-semibold text-[11px]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Lihat Rekap
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto border border-slate-300 rounded-xl">
                        <table className="w-full border-collapse text-xs text-left">
                          <thead className="bg-[#093275] text-white">
                            <tr>
                              <th className="py-2.5 px-3 w-12 text-center border border-[#1E4B94]">No</th>
                              <th className="py-2.5 px-3 border border-[#1E4B94]">Kegiatan</th>
                              <th className="py-2.5 px-3 w-64 border border-[#1E4B94]">Ringkasan Persentase Terlaksana</th>
                              <th className="py-2.5 px-3 w-36 text-right border border-[#1E4B94]">Aksi</th>
                            </tr>
                          </thead>
                          <tbody>
                            {t.checklist.length === 0 ? (
                              <tr>
                                <td colSpan={4} className="py-5 px-3 text-center text-[#6B7280] border border-slate-300 bg-white">
                                  Belum ada daftar kegiatan pada form kontrol kerja ini.
                                </td>
                              </tr>
                            ) : (
                              t.checklist.map((raw, idx) => {
                                const parsed = parseKontrolChecklistItem(raw);
                                const totalSub = tLogs.length;
                                let itemPct = 0;
                                let summarySubLabel = '';
                                if (parsed.mode === 'quantity') {
                                  const qtySum = tLogs.reduce((acc, l) => {
                                    const v = l.itemValues?.[idx];
                                    const n = v !== null && v !== undefined ? Number(v) : (l.checkedItems[idx] ? parsed.maxQuantity : 0);
                                    return acc + Math.max(0, Math.min(parsed.maxQuantity, n));
                                  }, 0);
                                  const maxSum = totalSub * parsed.maxQuantity;
                                  const avgQty = totalSub > 0 ? Math.round((qtySum / totalSub) * 10) / 10 : 0;
                                  itemPct = maxSum > 0 ? Math.round((qtySum / maxSum) * 100) : 0;
                                  summarySubLabel = `rata-rata ${avgQty}/${parsed.maxQuantity}${parsed.satuan ? ` ${parsed.satuan}` : ''}`;
                                } else {
                                  const terlaksanaCount = tLogs.filter((l) => Boolean(l.checkedItems[idx])).length;
                                  itemPct = totalSub > 0 ? Math.round((terlaksanaCount / totalSub) * 100) : 0;
                                  summarySubLabel = `${terlaksanaCount}/${totalSub} ${parsed.positifLabel.toLowerCase()}`;
                                }
                                const pctBadgeClass =
                                  totalSub === 0
                                    ? 'bg-slate-100 text-slate-600 border-slate-200'
                                    : itemPct >= 80
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : itemPct >= 50
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-rose-50 text-rose-700 border-rose-200';
                                const barColorClass =
                                  itemPct >= 80
                                    ? 'bg-emerald-500'
                                    : itemPct >= 50
                                      ? 'bg-amber-500'
                                      : 'bg-rose-500';

                                return (
                                  <tr key={idx} className={`${idx % 2 === 0 ? 'bg-white' : 'bg-slate-100'} hover:bg-blue-50/40`}>
                                    <td className="py-2.5 px-3 text-center font-mono-tabular text-[#4B5563] border border-slate-300">{idx + 1}</td>
                                    <td className="py-2.5 px-3 border border-slate-300">
                                      <p className="font-semibold text-[#1F2937]">{parsed.kegiatan}</p>
                                      <p className="text-[10px] text-[#6B7280]">
                                        {parsed.mode === 'quantity'
                                          ? `Kuantitas maks: ${parsed.maxQuantity}${parsed.satuan ? ` ${parsed.satuan}` : ''}`
                                          : `Opsi: ${parsed.positifLabel} / ${parsed.negatifLabel}`}
                                      </p>
                                    </td>
                                    <td className="py-2.5 px-3 border border-slate-300">
                                      {totalSub === 0 ? (
                                        <span className="inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold bg-slate-200 text-slate-700">
                                          Belum ada pengisian
                                        </span>
                                      ) : (
                                        <div className="space-y-1">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold font-mono-tabular ${pctBadgeClass}`}>
                                              {itemPct}%
                                            </span>
                                            <span className="text-[11px] text-[#374151] font-medium tabular-nums">
                                              {summarySubLabel}
                                            </span>
                                          </div>
                                          <div className="h-1.5 w-full max-w-[190px] rounded-full bg-slate-200 overflow-hidden">
                                            <div className={`h-full rounded-full ${barColorClass}`} style={{ width: `${itemPct}%` }} />
                                          </div>
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 text-right border border-slate-300">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const parentKpi = kpiKontrolDetail;
                                          setKpiKontrolDetail(null);
                                          setPenilaiKkRekapModal({
                                            kpi: parentKpi,
                                            selectedTemplateId: t.id,
                                            expandedLogId: tLogs[0]?.id || null,
                                            highlightKegiatanIndex: idx,
                                            monthFilter: 'ALL',
                                            returnToKpi: parentKpi,
                                          });
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#093275] hover:bg-[#062152] text-white font-semibold"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                        Lihat Rekap
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setKpiKontrolDetail(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={kpiKontrolDetail.staffId === staff.id}
                  onClick={() => {
                    const target = kpiKontrolDetail;
                    setKpiKontrolDetail(null);
                    setKpiEvalModal({
                      kpi: target,
                      statusPenilaian: target.statusPenilaian === 'Belum dinilai' ? 'Tercapai' : target.statusPenilaian,
                      skor: target.skor !== null ? String(target.skor) : '',
                      catatanPenilai: target.catatanPenilai || '',
                    });
                  }}
                  className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold hover:bg-[#062152] disabled:opacity-40"
                >
                  Beri Nilai KPI
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Admin-Style Rekap Kontrol Kerja Modal for Kepala Unit / Penilai KPI (Read-Only: without Edit/Delete) */}
      {penilaiKkRekapModal && (() => {
        const targetKpi = penilaiKkRekapModal.kpi;
        const linkedTpls = penilaiKontrolTemplates.filter((t) => getTemplateKpiIds(t).includes(targetKpi.id));
        const linkedTplIds = new Set(linkedTpls.map((t) => t.id));
        const allStaffLogs = penilaiKontrolLogs
          .filter((l) => linkedTplIds.has(l.templateId) && l.staffId === targetKpi.staffId)
          .sort((a, b) => b.tanggal.localeCompare(a.tanggal));

        const monthOptions = Array.from(
          new Set(allStaffLogs.map((l) => l.tanggal.slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))
        ).sort((a, b) => b.localeCompare(a));

        const staffLogs =
          penilaiKkRekapModal.monthFilter === 'ALL'
            ? allStaffLogs
            : allStaffLogs.filter((l) => l.tanggal.startsWith(penilaiKkRekapModal.monthFilter));

        const monthLabel =
          penilaiKkRekapModal.monthFilter === 'ALL'
            ? `Semua Bulan (${targetKpi.periodePenilaian})`
            : (() => {
                const [yStr, mStr] = penilaiKkRekapModal.monthFilter.split('-');
                return `${NAMA_BULAN[Number(mStr) - 1] || mStr} ${yStr}`;
              })();

        const filteredStaffLogs =
          penilaiKkRekapModal.selectedTemplateId === 'ALL'
            ? staffLogs
            : staffLogs.filter((l) => l.templateId === penilaiKkRekapModal.selectedTemplateId);

        const activeTpl =
          penilaiKkRekapModal.selectedTemplateId !== 'ALL'
            ? linkedTpls.find((t) => t.id === penilaiKkRekapModal.selectedTemplateId)
            : undefined;
        const highlightedRaw =
          activeTpl &&
          penilaiKkRekapModal.highlightKegiatanIndex !== null &&
          activeTpl.checklist[penilaiKkRekapModal.highlightKegiatanIndex]
            ? parseKontrolChecklistItem(activeTpl.checklist[penilaiKkRekapModal.highlightKegiatanIndex]).kegiatan
            : null;

        const renderLogChecklistDetail = (log: KontrolKerjaLog, tpl?: KontrolKerjaTemplate) => {
          const parsedTpl = parseKontrolTemplateChecklist(tpl?.checklist || []);
          if (parsedTpl.templateMode === 'table' && parsedTpl.table) {
            return (
              <KontrolTableFiller
                table={parsedTpl.table}
                responses={parsedTpl.table.rows.map((_, idx) => parseTableRowResponse(log.itemNotes?.[idx]))}
                readOnly
              />
            );
          }
          const items = tpl?.checklist || log.checkedItems.map((_, idx) => `Kegiatan ${idx + 1}`);
          return (
            <div className="border border-slate-300 rounded-xl overflow-x-auto bg-white">
              <table className="w-full min-w-[540px] border-collapse text-[11px] text-left">
                <thead className="bg-slate-200 text-[#1F2937]">
                  <tr>
                    <th className="py-1.5 px-2.5 w-10 text-center border border-slate-300">No</th>
                    <th className="py-1.5 px-2.5 border border-slate-300">Kegiatan &amp; Rincian</th>
                    <th className="py-1.5 px-2.5 w-36 text-center border border-slate-300">Isian Pegawai</th>
                    <th className="py-1.5 px-2.5 w-44 border border-slate-300">Catatan</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((raw, idx) => {
                    const parsed = parseKontrolChecklistItem(raw);
                    const isHighlighted =
                      penilaiKkRekapModal.selectedTemplateId === log.templateId &&
                      penilaiKkRekapModal.highlightKegiatanIndex === idx;
                    const rowClass = isHighlighted ? 'bg-blue-50' : idx % 2 === 0 ? 'bg-white' : 'bg-slate-50';
                    const itemNote = log.itemNotes?.[idx] || '';
                    const itemUrl = parsed.linkUrl || extractInlineHttpUrl(parsed.kegiatan);
                    const renderSubBoxes = () => (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{parsed.kegiatan}</span>
                          {itemUrl && (
                            <button
                              type="button"
                              onClick={() => setDocPreview({ url: itemUrl, title: parsed.kegiatan })}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#093275] text-[10px] font-bold hover:bg-blue-100"
                            >
                              <Eye className="w-3 h-3" /> Preview Link
                            </button>
                          )}
                        </div>
                        {parsed.subItems.length > 0 && (
                          <div className="grid grid-cols-1 gap-1">
                            {parsed.subItems.map((sub, sIdx) => {
                              const subOk = Boolean(log.subItemChecks?.[idx]?.[sIdx]);
                              const sUrl = sub.linkUrl || extractInlineHttpUrl(sub.label);
                              return (
                                <div key={sIdx} className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2 py-1 text-[10px]">
                                  <span className={subOk ? 'text-emerald-800 font-semibold' : 'text-[#4B5563]'}>
                                    {subOk ? '✓ ' : '• '}
                                    {sub.label}
                                  </span>
                                  {sUrl && (
                                    <button
                                      type="button"
                                      onClick={() => setDocPreview({ url: sUrl, title: `${parsed.kegiatan} — ${sub.label}` })}
                                      className="inline-flex items-center gap-0.5 text-[#093275] font-bold hover:underline shrink-0"
                                    >
                                      <Eye className="w-3 h-3" /> Preview
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );

                    if (parsed.mode === 'quantity') {
                      const qVal = Number(log.itemValues?.[idx] ?? (log.checkedItems[idx] ? parsed.maxQuantity : 0));
                      const qPct = parsed.maxQuantity > 0 ? Math.round((qVal / parsed.maxQuantity) * 100) : 0;
                      const badgeCls =
                        qPct >= 80
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : qPct >= 50
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200';
                      return (
                        <tr key={idx} className={`${rowClass} align-top`}>
                          <td className="py-1.5 px-2.5 text-center font-mono-tabular text-[#4B5563] border border-slate-300">{idx + 1}</td>
                          <td className={`py-1.5 px-2.5 font-medium border border-slate-300 ${isHighlighted ? 'text-[#093275] font-bold' : 'text-[#1F2937]'}`}>
                            {renderSubBoxes()}
                          </td>
                          <td className="py-1.5 px-2.5 text-center border border-slate-300">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-bold tabular-nums ${badgeCls}`}>
                              {qVal}/{parsed.maxQuantity}{parsed.satuan ? ` ${parsed.satuan}` : ''} ({qPct}%)
                            </span>
                          </td>
                          <td className="py-1.5 px-2.5 text-[#374151] border border-slate-300 whitespace-pre-wrap">{itemNote || '-'}</td>
                        </tr>
                      );
                    }
                    const checked = Boolean(log.checkedItems[idx]);
                    return (
                      <tr key={idx} className={`${rowClass} align-top`}>
                        <td className="py-1.5 px-2.5 text-center font-mono-tabular text-[#4B5563] border border-slate-300">{idx + 1}</td>
                        <td className={`py-1.5 px-2.5 font-medium border border-slate-300 ${isHighlighted ? 'text-[#093275] font-bold' : 'text-[#1F2937]'}`}>
                          {renderSubBoxes()}
                        </td>
                        <td className="py-1.5 px-2.5 text-center border border-slate-300">
                          {checked ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              {parsed.positifLabel}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 font-bold">
                              <X className="w-3 h-3" />
                              {parsed.negatifLabel}
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-2.5 text-[#374151] border border-slate-300 whitespace-pre-wrap">{itemNote || '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        };

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5"
            onClick={() => setPenilaiKkRekapModal(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden text-xs"
            >
              <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const backKpi = penilaiKkRekapModal.returnToKpi;
                      setPenilaiKkRekapModal(null);
                      if (backKpi) setKpiKontrolDetail(backKpi);
                    }}
                    title="Kembali"
                    className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div>
                    <h3 className="font-bold text-sm sm:text-base">
                      Rekap Kontrol Kerja — {targetKpi.staffNama}
                    </h3>
                    <p className="text-[11px] text-blue-100 mt-0.5">
                      {monthLabel} · {linkedTpls.length} tugas kontrol kerja · {staffLogs.length} catatan pengisian
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPenilaiKkRekapModal(null)}
                  className="p-1.5 rounded-lg hover:bg-white/15 text-white"
                  title="Tutup"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <p className="font-bold text-[#093275]">Pilih Kontrol Kerja untuk Cek Isian Pegawai:</p>
                    {monthOptions.length > 0 && (
                      <select
                        value={penilaiKkRekapModal.monthFilter}
                        onChange={(e) =>
                          setPenilaiKkRekapModal((prev) =>
                            prev ? { ...prev, monthFilter: e.target.value, expandedLogId: null } : prev
                          )
                        }
                        className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                      >
                        <option value="ALL">Semua Bulan ({allStaffLogs.length} isian)</option>
                        {monthOptions.map((ym) => {
                          const [yStr, mStr] = ym.split('-');
                          return (
                            <option key={ym} value={ym}>
                              {NAMA_BULAN[Number(mStr) - 1] || mStr} {yStr}
                            </option>
                          );
                        })}
                      </select>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setPenilaiKkRekapModal((prev) =>
                          prev
                            ? {
                                ...prev,
                                selectedTemplateId: 'ALL',
                                expandedLogId: null,
                                highlightKegiatanIndex: null,
                              }
                            : prev
                        )
                      }
                      className={`px-3 py-1.5 rounded-xl border font-semibold text-[11px] transition-colors ${
                        penilaiKkRekapModal.selectedTemplateId === 'ALL'
                          ? 'bg-[#093275] text-white border-[#093275]'
                          : 'bg-white text-[#1F2937] border-slate-200 hover:bg-blue-50'
                      }`}
                    >
                      Semua Kontrol Kerja ({staffLogs.length})
                    </button>
                    {linkedTpls.map((t) => {
                      const tplLogs = staffLogs.filter((l) => l.templateId === t.id);
                      const active = penilaiKkRekapModal.selectedTemplateId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            setPenilaiKkRekapModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    selectedTemplateId: t.id,
                                    expandedLogId: tplLogs[0]?.id || null,
                                    highlightKegiatanIndex: null,
                                  }
                                : prev
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl border text-left transition-colors ${
                            active
                              ? 'bg-[#093275] text-white border-[#093275]'
                              : 'bg-white text-[#1F2937] border-slate-200 hover:bg-blue-50'
                          }`}
                        >
                          <span className="font-bold text-[11px] block">
                            {t.nama} ({tplLogs.length} isian)
                          </span>
                          <span className={`text-[10px] block ${active ? 'text-blue-100' : 'text-[#6B7280]'}`}>
                            {formatKontrolScheduleSummary(t)} · {t.jamMulai}–{t.jamAkhir} WIB
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {highlightedRaw && (
                    <p className="text-[11px] text-[#093275] bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5">
                      Menyorot kegiatan: <strong>{highlightedRaw}</strong>
                    </p>
                  )}
                </div>

                {filteredStaffLogs.length === 0 ? (
                  <div className="py-8 text-center text-[#6B7280] bg-slate-50 rounded-xl border border-slate-200">
                    Pegawai ini belum mengisi{' '}
                    {penilaiKkRekapModal.selectedTemplateId === 'ALL'
                      ? 'Kontrol Kerja'
                      : activeTpl?.nama || 'Kontrol Kerja ini'}{' '}
                    pada periode {monthLabel}.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredStaffLogs.map((l) => {
                      const tpl = linkedTpls.find((t) => t.id === l.templateId);
                      const safeDoc = normalizeSafeDocUrl(l.dokumentasiUrl);
                      const isExpanded =
                        penilaiKkRekapModal.selectedTemplateId !== 'ALL' ||
                        penilaiKkRekapModal.expandedLogId === l.id;
                      return (
                        <div key={l.id} className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50/40">
                          <div className="p-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-xs text-[#1F2937]">
                                  {tpl?.nama || l.templateId}
                                </span>
                                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(l.status)}`}>
                                  {l.status}
                                </span>
                                {l.isTerlambat && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                    Terlambat
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-[#6B7280] tabular-nums">
                                {formatTanggalID(l.tanggal)} · Submit {l.submittedAt} · Capaian{' '}
                                <strong className="text-[#093275]">
                                  {l.completedItems}/{l.totalItems} ({l.persentase}%)
                                </strong>
                              </p>
                              {l.catatan && (
                                <p className="text-[11px] text-[#374151]">Catatan: {l.catatan}</p>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {safeDoc && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDocPreview({
                                      url: safeDoc,
                                      title: `Dokumentasi Kontrol Kerja — ${targetKpi.staffNama} (${tpl?.nama || l.templateId})`,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-[#093275] font-semibold hover:bg-blue-100 text-[11px]"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  Dokumentasi
                                </button>
                              )}
                              {penilaiKkRekapModal.selectedTemplateId === 'ALL' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPenilaiKkRekapModal((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            expandedLogId: isExpanded ? null : l.id,
                                          }
                                        : prev
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#093275] hover:bg-[#062152] text-white font-semibold text-[11px]"
                                >
                                  <Eye className="w-3 h-3" />
                                  {isExpanded ? 'Tutup Isian' : 'Cek Isian'}
                                </button>
                              )}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="p-3 border-t border-slate-200 bg-slate-50">
                              {renderLogChecklistDetail(l, tpl)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const st = directory.find((d) => d.id === targetKpi.staffId);
                    void downloadKontrolKerjaRekapPdf({
                      schoolName: school.namaSekolah,
                      staff: {
                        namaLengkap: targetKpi.staffNama,
                        jabatan: st?.jabatan,
                        jenisPegawai: st?.jenisPegawai,
                        niy: st?.niy,
                      },
                      periodLabel: monthLabel,
                      templates:
                        penilaiKkRekapModal.selectedTemplateId === 'ALL'
                          ? linkedTpls
                          : activeTpl
                            ? [activeTpl]
                            : linkedTpls,
                      logs: filteredStaffLogs,
                      kpis: penilaiKpis,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF Rekap
                </button>
                <button
                  type="button"
                  onClick={() => setPenilaiKkRekapModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-[#374151] hover:bg-slate-100"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Program Kerja Modal */}
      {prokerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setProkerModal(null)}
                  title="Kembali"
                  className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <h3 className="font-bold text-sm">{prokerModal.isNew ? 'Buat Program Kerja' : 'Edit Program Kerja'}</h3>
              </div>
              <button type="button" onClick={() => setProkerModal(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Nama Program Kerja *</label>
                <input
                  type="text"
                  value={prokerModal.namaProgram}
                  onChange={(e) => setProkerModal({ ...prokerModal, namaProgram: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Keterkaitan KPI (Opsional)</label>
                  <select
                    value={prokerModal.kpiId}
                    onChange={(e) => setProkerModal({ ...prokerModal, kpiId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="">-- Tidak Terkait KPI --</option>
                    {myKpis.map((k, idx) => (
                      <option key={k.id} value={k.id}>{formatKpiLabel(k.namaKpi, k.nomorKpi || idx + 1)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Waktu Pelaksanaan *</label>
                  <input
                    type="text"
                    value={prokerModal.waktuPelaksanaan}
                    onChange={(e) => setProkerModal({ ...prokerModal, waktuPelaksanaan: e.target.value })}
                    placeholder="Contoh: Juli - Desember 2026"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Tujuan Program *</label>
                <textarea
                  rows={2}
                  value={prokerModal.tujuanProgram}
                  onChange={(e) => setProkerModal({ ...prokerModal, tujuanProgram: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Target Program *</label>
                <input
                  type="text"
                  value={prokerModal.targetProgram}
                  onChange={(e) => setProkerModal({ ...prokerModal, targetProgram: e.target.value })}
                  placeholder="Contoh: 100% santri mengikuti pembinaan"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Sasaran Program</label>
                <input
                  type="text"
                  value={prokerModal.sasaranProgram}
                  onChange={(e) => setProkerModal({ ...prokerModal, sasaranProgram: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Keterangan Tambahan</label>
                <textarea
                  rows={2}
                  value={prokerModal.keteranganTambahan}
                  onChange={(e) => setProkerModal({ ...prokerModal, keteranganTambahan: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button type="button" onClick={() => setProkerModal(null)} className="px-3.5 py-2 rounded-xl border border-slate-200 font-semibold">
                  Batal
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveProker('Draft')}
                  className="px-3.5 py-2 rounded-xl border border-[#093275] text-[#093275] font-bold hover:bg-blue-50"
                >
                  Simpan Draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveProker('Diajukan')}
                  className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold hover:bg-[#062152]"
                >
                  Ajukan ke Admin
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LPJ Modal (2 Modes: Referensi Program Kerja vs LPJ Mandiri) */}
      {lpjModal && (() => {
        const selectedPk = lpjModal.jenisLpj === 'PROGRAM_KERJA'
          ? myPrograms.find((p) => p.id === lpjModal.programKerjaId) || null
          : null;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
              <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setLpjModal(null)}
                    title="Kembali"
                    className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <h3 className="font-bold text-sm">{lpjModal.isNew ? 'Buat Laporan Pertanggungjawaban (LPJ)' : 'Edit LPJ'}</h3>
                </div>
                <button type="button" onClick={() => setLpjModal(null)}>
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto space-y-3 text-xs">
                {/* Choice A vs Choice B */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={myPrograms.length === 0}
                    onClick={() => {
                      const pk = myPrograms[0];
                      setLpjModal({
                        ...lpjModal,
                        jenisLpj: 'PROGRAM_KERJA',
                        programKerjaId: pk?.id || '',
                        targetDirencanakan: pk?.targetProgram || '',
                        namaKegiatan: pk?.namaProgram || lpjModal.namaKegiatan,
                      });
                    }}
                    className={`p-3 rounded-xl border text-left transition-colors disabled:opacity-40 ${
                      lpjModal.jenisLpj === 'PROGRAM_KERJA'
                        ? 'border-[#093275] bg-blue-50 text-[#093275]'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <p className="font-bold">A. Referensi Program Kerja Saya</p>
                    <p className="text-[11px] opacity-80">Target otomatis dikunci dari Program Kerja</p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLpjModal({
                        ...lpjModal,
                        jenisLpj: 'MANDIRI',
                        programKerjaId: '',
                      })
                    }
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      lpjModal.jenisLpj === 'MANDIRI'
                        ? 'border-[#093275] bg-blue-50 text-[#093275]'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <p className="font-bold">B. Buat LPJ Baru (Mandiri)</p>
                    <p className="text-[11px] opacity-80">Untuk kegiatan tambahan di luar program kerja</p>
                  </button>
                </div>

                {lpjModal.jenisLpj === 'PROGRAM_KERJA' && (
                  <div className="space-y-2">
                    <div>
                      <label className="block font-bold mb-1">Pilih Program Kerja Saya *</label>
                      <select
                        value={lpjModal.programKerjaId}
                        onChange={(e) => {
                          const pk = myPrograms.find((p) => p.id === e.target.value);
                          setLpjModal({
                            ...lpjModal,
                            programKerjaId: e.target.value,
                            targetDirencanakan: pk?.targetProgram || '',
                            namaKegiatan: pk?.namaProgram || lpjModal.namaKegiatan,
                          });
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300"
                      >
                        {myPrograms.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.namaProgram} ({p.status})
                          </option>
                        ))}
                      </select>
                    </div>
                    {selectedPk && (
                      <div className="p-3 rounded-xl bg-blue-50/80 border border-blue-200 space-y-1">
                        <p className="text-[11px] font-bold text-[#093275]">Data Referensi Program Kerja (Terkunci Otomatis):</p>
                        <p><strong>Nama Program:</strong> {selectedPk.namaProgram}</p>
                        <p><strong>Tujuan:</strong> {selectedPk.tujuanProgram}</p>
                        <p><strong>Waktu Program:</strong> {selectedPk.waktuPelaksanaan}</p>
                        <p><strong>Target dari Program Kerja:</strong> {selectedPk.targetProgram}</p>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block font-bold mb-1">Nama Kegiatan / LPJ *</label>
                  <input
                    type="text"
                    value={lpjModal.namaKegiatan}
                    onChange={(e) => setLpjModal({ ...lpjModal, namaKegiatan: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                {lpjModal.jenisLpj === 'MANDIRI' && (
                  <div>
                    <label className="block font-bold mb-1">Target Direncanakan (Opsional)</label>
                    <input
                      type="text"
                      value={lpjModal.targetDirencanakan}
                      onChange={(e) => setLpjModal({ ...lpjModal, targetDirencanakan: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-bold mb-1">
                    {lpjModal.jenisLpj === 'PROGRAM_KERJA' && selectedPk
                      ? `Realisasi Target: [${selectedPk.targetProgram}] *`
                      : 'Realisasi Target *'}
                  </label>
                  <input
                    type="text"
                    value={lpjModal.realisasiTarget}
                    onChange={(e) => setLpjModal({ ...lpjModal, realisasiTarget: e.target.value })}
                    placeholder="Tuliskan hasil nyata pencapaian target..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-bold mb-1">Waktu Pelaksanaan Aktual *</label>
                  <input
                    type="text"
                    value={lpjModal.waktuPelaksanaan}
                    onChange={(e) => setLpjModal({ ...lpjModal, waktuPelaksanaan: e.target.value })}
                    placeholder="Contoh: 12 November 2026"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div>
                  <label className="block font-bold mb-1">Ringkasan Pelaksanaan *</label>
                  <textarea
                    rows={3}
                    value={lpjModal.ringkasanPelaksanaan}
                    onChange={(e) => setLpjModal({ ...lpjModal, ringkasanPelaksanaan: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Kendala</label>
                    <textarea
                      rows={2}
                      value={lpjModal.kendala}
                      onChange={(e) => setLpjModal({ ...lpjModal, kendala: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Solusi</label>
                    <textarea
                      rows={2}
                      value={lpjModal.solusi}
                      onChange={(e) => setLpjModal({ ...lpjModal, solusi: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block font-bold">Dokumentasi / Lampiran</label>
                  <input
                    type="text"
                    value={lpjModal.dokumentasiUrl}
                    onChange={(e) => setLpjModal({ ...lpjModal, dokumentasiUrl: e.target.value })}
                    placeholder="https://... atau unggah berkas PDF/Gambar"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingDoc ? 'Mengunggah...' : 'Unggah Dokumentasi'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      className="hidden"
                      disabled={uploadingDoc}
                      onChange={(e) =>
                        void handleFileUpload(e.target.files?.[0] || null, (url) =>
                          setLpjModal((prev) => (prev ? { ...prev, dokumentasiUrl: url } : null))
                        )
                      }
                    />
                  </label>
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setLpjModal(null)} className="px-3.5 py-2 rounded-xl border border-slate-200 font-semibold">
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={saving || uploadingDoc}
                    onClick={() => void handleSaveLpj('Draft')}
                    className="px-3.5 py-2 rounded-xl border border-[#093275] text-[#093275] font-bold hover:bg-blue-50"
                  >
                    Simpan Draft
                  </button>
                  <button
                    type="button"
                    disabled={saving || uploadingDoc}
                    onClick={() => void handleSaveLpj('Diajukan')}
                    className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold hover:bg-[#062152]"
                  >
                    Ajukan ke Admin
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm p-5 space-y-4 text-xs">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-sm text-[#1F2937]">Konfirmasi Penghapusan</h4>
                <p className="text-[#6B7280] mt-1">
                  Apakah Anda yakin ingin menghapus <strong>{confirmDelete.label}</strong>?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await confirmDelete.onConfirm();
                    setConfirmDelete(null);
                  } finally {
                    setSaving(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-red-600 text-white font-bold hover:bg-red-700"
              >
                {saving ? 'Menghapus...' : 'Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Signature Pad for Berita Acara */}
      <SignaturePadModal
        open={Boolean(signingBa)}
        title="Tanda Tangan Berita Acara"
        subtitle={signingBa ? `${signingBa.kegiatan} · ${formatTanggalID(signingBa.tanggal)}` : ''}
        statement={
          signingBa
            ? `Saya ${staff.namaLengkap} menyatakan telah membaca dan menandatangani Berita Acara "${signingBa.kegiatan}" tertanggal ${formatTanggalID(signingBa.tanggal)}.`
            : undefined
        }
        onClose={() => setSigningBa(null)}
        submitting={saving}
        onConfirm={async (dataUrl) => {
          if (!signingBa) return;
          setSaving(true);
          try {
            await signBeritaAcara(signingBa.id, dataUrl);
            setSigningBa(null);
            onFeedback('ok', 'Berita Acara berhasil ditandatangani.');
            await notifyChanged();
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Gagal menandatangani Berita Acara.';
            onFeedback('err', msg);
            throw new Error(msg);
          } finally {
            setSaving(false);
          }
        }}
      />

      {/* Dokumentasi Preview Modal */}
      <DokumentasiModal doc={docPreview} onClose={() => setDocPreview(null)} />
    </div>
  );
};
