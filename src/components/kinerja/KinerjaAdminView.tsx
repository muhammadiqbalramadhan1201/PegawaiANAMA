import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Lock,
  LogOut,
  PenTool,
  Plus,
  Search,
  Settings2,
  Target,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  deleteBeritaAcara,
  deleteIzinKeluar,
  deleteKinerjaPeriod,
  deleteKontrolLog,
  deleteKontrolTemplate,
  deleteKpiRecord,
  evaluateKpiRecord,
  getAllKinerjaAccess,
  listBeritaAcara,
  listIzinKeluar,
  listKinerjaPeriods,
  listKontrolLogs,
  listKontrolTemplates,
  listKpis,
  listLpjRecords,
  listProgramKerja,
  reopenKinerjaPeriodForStaff,
  reviewLpjRecord,
  reviewProgramKerja,
  saveBeritaAcara,
  saveKinerjaAccessEntries,
  saveKinerjaModuleConfigs,
  saveKinerjaPeriod,
  saveKontrolTemplate,
  saveKpiRecord,
  updateKontrolLog,
  uploadStaffDocument,
} from '../../lib/apiService';
import {
  compareKpiByNomor,
  formatKpiLabel,
  formatTanggalID,
  getGoogleDriveEmbedInfo,
  getJakartaDateParts,
  getStatusBadgeClass,
  HARI_LIST,
  NAMA_BULAN,
  normalizeSafeDocUrl,
} from '../../lib/utils';
import {
  downloadKontrolKerjaDetailPdf,
  downloadKontrolKerjaRekapPdf,
  downloadKpiPegawaiPdf,
} from '../../lib/pdf';
import {
  buildKontrolScheduleTokens,
  formatKontrolScheduleSummary,
  parseKontrolScheduleTokens,
} from '../../lib/kontrolSchedule';
import {
  createDefaultKontrolTable,
  DEFAULT_CHECKLIST_NEGATIF,
  DEFAULT_CHECKLIST_POSITIF,
  extractInlineHttpUrl,
  getColumnSelectOptions,
  getTemplateKpiIds,
  type KontrolChecklistMode,
  type KontrolSubItem,
  type KontrolTableCellValue,
  type KontrolTableColumn,
  type KontrolTableRowDef,
  type KontrolTemplateMode,
  makeTableRowId,
  parseKontrolChecklistItem,
  parseKontrolTemplateChecklist,
  parseTableRowResponse,
  serializeKontrolChecklistItem,
  serializeKontrolTable,
  serializeTableRowResponse,
} from '../../lib/kontrolChecklist';
import {
  KontrolTableBuilder,
  KontrolTableFiller,
  KontrolTableTemplatePreview,
} from './KontrolTableViews';
import type {
  BeritaAcaraRecord,
  DayKey,
  IzinKeluarRecord,
  KinerjaAccessEntry,
  KinerjaModuleConfig,
  KinerjaPeriod,
  KinerjaPeriodModule,
  KontrolKerjaFrekuensi,
  KontrolKerjaLog,
  KontrolKerjaTemplate,
  KpiRecord,
  KpiStatusPenilaian,
  LpjRecord,
  ProgramKerjaRecord,
  StaffDirectoryEntry,
  StaffProfile,
  TeachingJournal,
} from '../../types/app';
import { AdminJurnal } from '../admin/AdminJurnal';
import { KinerjaRapotView } from './KinerjaRapotView';
import { DokumentasiModal, type DokumentasiPreviewItem } from '../DokumentasiModal';
import { useRegisterBackOverlay } from '../../hooks/useDashboardBackNavigation';

export type KinerjaAdminSubtab =
  | 'akses_periode'
  | 'jurnal'
  | 'kontrol_kerja'
  | 'izin_keluar'
  | 'kpi'
  | 'program_kerja'
  | 'lpj'
  | 'rapot'
  | 'berita_acara';

interface KinerjaAdminViewProps {
  adminStaff: StaffProfile;
  schoolName: string;
  staffList: StaffProfile[];
  journals: TeachingJournal[];
  initialSubtab?: KinerjaAdminSubtab;
  onRefresh?: () => Promise<void> | void;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

const TIME_SELECT_OPTIONS: string[] = (() => {
  const list: string[] = [];
  for (let h = 0; h < 24; h++) {
    const hh = String(h).padStart(2, '0');
    list.push(`${hh}:00`, `${hh}:30`);
  }
  list.push('23:59');
  return list;
})();

function getTimeOptionsWithValue(val?: string): string[] {
  if (!val || TIME_SELECT_OPTIONS.includes(val)) return TIME_SELECT_OPTIONS;
  return [...TIME_SELECT_OPTIONS, val].sort();
}

export const KinerjaAdminView: React.FC<KinerjaAdminViewProps> = ({
  adminStaff,
  schoolName,
  staffList,
  journals,
  initialSubtab = 'akses_periode',
  onRefresh,
  onFeedback,
}) => {
  const now = getJakartaDateParts();
  const [subtab, setSubtab] = useState<KinerjaAdminSubtab>(initialSubtab);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Core data
  const [moduleConfigs, setModuleConfigs] = useState<KinerjaModuleConfig[]>([]);
  const [accessMap, setAccessMap] = useState<Record<string, KinerjaAccessEntry>>({});
  const [periods, setPeriods] = useState<KinerjaPeriod[]>([]);
  const [kontrolTemplates, setKontrolTemplates] = useState<KontrolKerjaTemplate[]>([]);
  const [kontrolLogs, setKontrolLogs] = useState<KontrolKerjaLog[]>([]);
  const [kpis, setKpis] = useState<KpiRecord[]>([]);
  const [programs, setPrograms] = useState<ProgramKerjaRecord[]>([]);
  const [lpjs, setLpjs] = useState<LpjRecord[]>([]);
  const [beritaAcaraList, setBeritaAcaraList] = useState<BeritaAcaraRecord[]>([]);
  const [izinKeluarLogs, setIzinKeluarLogs] = useState<IzinKeluarRecord[]>([]);

  // Filters
  const [searchText, setSearchText] = useState('');
  const [filterStaffId, setFilterStaffId] = useState('ALL');
  const [filterJabatan, setFilterJabatan] = useState('ALL');
  const [filterUnit, setFilterUnit] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterPeriode, setFilterPeriode] = useState('ALL');
  const [filterKkMonth, setFilterKkMonth] = useState(now.month);
  const [filterKkYear, setFilterKkYear] = useState(now.year);
  const [filterIzkMonth, setFilterIzkMonth] = useState<number>(0); // 0 = Semua Bulan
  const [filterIzkYear, setFilterIzkYear] = useState<number>(0); // 0 = Semua Tahun
  const [expandedKkStaffIds, setExpandedKkStaffIds] = useState<Set<string>>(() => new Set());
  const [kkSearch, setKkSearch] = useState('');

  // Confirm delete modal
  const [confirmDelete, setConfirmDelete] = useState<{ label: string; onConfirm: () => Promise<void> } | null>(null);

  // Modals: Period, Kontrol Template, KPI, KPI Eval, Review Decision, Tanggal Penting, Pengumuman
  const [periodModal, setPeriodModal] = useState<Partial<KinerjaPeriod> & { isNew: boolean } | null>(null);
  const [reopenPeriodTarget, setReopenPeriodTarget] = useState<KinerjaPeriod | null>(null);
  const [reopenStaffId, setReopenStaffId] = useState('');

  const [tplModal, setTplModal] = useState<{
    isNew: boolean;
    id?: string;
    nama: string;
    deskripsi: string;
    templateMode: KontrolTemplateMode;
    checklistRows: Array<{
      mode: KontrolChecklistMode;
      kegiatan: string;
      positifLabel: string;
      negatifLabel: string;
      maxQuantity: number;
      satuan: string;
      linkUrl: string;
      subItems: KontrolSubItem[];
    }>;
    tableColumns: KontrolTableColumn[];
    tableRows: KontrolTableRowDef[];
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
    kpiIdByStaff: Record<string, string>;
    programKerjaId: string;
    statusAktif: 'Aktif' | 'Tidak Aktif';
  } | null>(null);
  const [kkTemplateDetail, setKkTemplateDetail] = useState<KontrolKerjaTemplate | null>(null);

  const [kpiModal, setKpiModal] = useState<Partial<KpiRecord> & { isNew: boolean } | null>(null);
  const [kpiEvalModal, setKpiEvalModal] = useState<{
    kpi: KpiRecord;
    statusPenilaian: KpiStatusPenilaian;
    skor: string;
    catatanPenilai: string;
  } | null>(null);

  const [reviewModal, setReviewModal] = useState<{
    type: 'program' | 'lpj';
    id: string;
    title: string;
    decision: 'Disetujui' | 'Perlu Revisi' | 'Ditolak';
    note: string;
  } | null>(null);

  const [pelihatTargetModal, setPelihatTargetModal] = useState<{
    staffId: string;
    staffName: string;
    selectedIds: string[];
    search: string;
  } | null>(null);
  const [kkDetailStaffId, setKkDetailStaffId] = useState<string | null>(null);
  const [kkDetailSelectedTplId, setKkDetailSelectedTplId] = useState<string>('ALL');
  const [kkExpandedLogId, setKkExpandedLogId] = useState<string | null>(null);
  const [baModal, setBaModal] = useState<(Partial<BeritaAcaraRecord> & { isNew: boolean }) | null>(null);
  const [baSigInspect, setBaSigInspect] = useState<BeritaAcaraRecord | null>(null);
  const [uploadingBaFile, setUploadingBaFile] = useState(false);
  const [docPreview, setDocPreview] = useState<DokumentasiPreviewItem | null>(null);

  const [kpiDetailStaffId, setKpiDetailStaffId] = useState<string | null>(null);
  const [kpiPullModal, setKpiPullModal] = useState<{
    targetStaffId: string;
    periodePenilaian: string;
    periodId: string;
    penilaiId: string;
    search: string;
    selectedKeys: string[];
  } | null>(null);
  const [kkLogEditModal, setKkLogEditModal] = useState<{
    log: KontrolKerjaLog;
    tpl?: KontrolKerjaTemplate;
    tanggal: string;
    checkedItems: boolean[];
    itemValues: Array<number | null>;
    itemNotes: string[];
    tableResponses?: Array<Record<string, KontrolTableCellValue>>;
    subItemChecks: boolean[][];
    catatan: string;
    dokumentasiUrl: string;
    isTerlambat: boolean;
  } | null>(null);
  const checklistInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useRegisterBackOverlay(Boolean(confirmDelete), () => setConfirmDelete(null));
  useRegisterBackOverlay(Boolean(periodModal), () => setPeriodModal(null));
  useRegisterBackOverlay(Boolean(reopenPeriodTarget), () => setReopenPeriodTarget(null));
  useRegisterBackOverlay(Boolean(tplModal), () => setTplModal(null));
  useRegisterBackOverlay(Boolean(kkTemplateDetail), () => setKkTemplateDetail(null));
  useRegisterBackOverlay(Boolean(kpiModal), () => setKpiModal(null));
  useRegisterBackOverlay(Boolean(kpiEvalModal), () => setKpiEvalModal(null));
  useRegisterBackOverlay(Boolean(kpiDetailStaffId), () => setKpiDetailStaffId(null));
  useRegisterBackOverlay(Boolean(kpiPullModal), () => setKpiPullModal(null));
  useRegisterBackOverlay(Boolean(kkLogEditModal), () => setKkLogEditModal(null));
  useRegisterBackOverlay(Boolean(reviewModal), () => setReviewModal(null));
  useRegisterBackOverlay(Boolean(pelihatTargetModal), () => setPelihatTargetModal(null));
  useRegisterBackOverlay(Boolean(kkDetailStaffId), () => setKkDetailStaffId(null));
  useRegisterBackOverlay(Boolean(baModal), () => setBaModal(null));
  useRegisterBackOverlay(Boolean(baSigInspect), () => setBaSigInspect(null));
  useRegisterBackOverlay(Boolean(docPreview), () => setDocPreview(null));

  useEffect(() => {
    setSubtab(initialSubtab);
  }, [initialSubtab]);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [subtab]);

  const activeStaff = useMemo(
    () => staffList.filter((s) => s.statusPegawai === 'Aktif'),
    [staffList]
  );

  const staffDirList: StaffDirectoryEntry[] = useMemo(
    () =>
      activeStaff.map((s) => ({
        id: s.id,
        uid: s.uid,
        username: s.username,
        namaLengkap: s.namaLengkap,
        niy: s.niy,
        jabatan: s.jabatan,
        jenisPegawai: s.jenisPegawai,
        statusPegawai: s.statusPegawai,
        statusAkun: s.statusAkun,
        isKepalaUnit: s.isKepalaUnit,
      })),
    [activeStaff]
  );

  const staffById = useMemo(() => new Map(staffList.map((s) => [s.id, s])), [staffList]);
  const buildKpiIdByStaff = useCallback(
    (tplOrIds: KontrolKerjaTemplate | string[]): Record<string, string> => {
      const ids = Array.isArray(tplOrIds) ? tplOrIds : getTemplateKpiIds(tplOrIds);
      const metaList = Array.isArray(tplOrIds) ? [] : tplOrIds.kpiMetaList || [];
      const map: Record<string, string> = {};
      for (const kid of ids) {
        if (!kid) continue;
        const foundKpi = kpis.find((k) => k.id === kid);
        const metaStaffId = metaList.find((m) => m.id === kid)?.staffId;
        const sid = foundKpi?.staffId || metaStaffId || '';
        if (sid && !map[sid]) {
          map[sid] = kid;
        }
      }
      return map;
    },
    [kpis]
  );
  const jabatanOptions = useMemo(() => Array.from(new Set(activeStaff.map((s) => s.jabatan).filter(Boolean))), [activeStaff]);
  const unitOptions = useMemo(() => Array.from(new Set(activeStaff.map((s) => s.jenisPegawai).filter(Boolean))), [activeStaff]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [accRes, prdRes, tplRes, logRes, kpiRes, prgRes, lpjRes, baRes, izkRes] =
        await Promise.all([
          getAllKinerjaAccess(),
          listKinerjaPeriods(true),
          listKontrolTemplates(true),
          listKontrolLogs(true),
          listKpis('all'),
          listProgramKerja(true),
          listLpjRecords(true),
          listBeritaAcara(true).catch(() => [] as BeritaAcaraRecord[]),
          listIzinKeluar(true).catch(() => [] as IzinKeluarRecord[]),
        ]);

      setModuleConfigs(accRes.modules);
      const nextMap: Record<string, KinerjaAccessEntry> = {};
      for (const e of accRes.entries) nextMap[e.staffId] = e;
      for (const s of activeStaff) {
        if (!nextMap[s.id]) {
          nextMap[s.id] = {
            staffId: s.id,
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
      }
      setAccessMap(nextMap);
      setPeriods(prdRes);
      setKontrolTemplates(tplRes);
      setKontrolLogs(logRes);
      setKpis(kpiRes);
      setPrograms(prgRes);
      setLpjs(lpjRes);
      setBeritaAcaraList(baRes);
      setIzinKeluarLogs(izkRes);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal memuat data Kinerja.');
    } finally {
      setLoading(false);
    }
  }, [activeStaff, onFeedback]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const matchesStaffFilters = useCallback(
    (staffId: string, textFields: string[] = []) => {
      if (filterStaffId !== 'ALL' && staffId !== filterStaffId) return false;
      const st = staffById.get(staffId);
      if (filterJabatan !== 'ALL' && st?.jabatan !== filterJabatan) return false;
      if (filterUnit !== 'ALL' && st?.jenisPegawai !== filterUnit) return false;
      if (searchText.trim()) {
        const q = searchText.trim().toLowerCase();
        const hay = [st?.namaLengkap || '', st?.jabatan || '', ...textFields].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    },
    [filterStaffId, filterJabatan, filterUnit, searchText, staffById]
  );

  // Handlers
  const handleSaveAccessAll = async () => {
    setSaving(true);
    try {
      await saveKinerjaModuleConfigs(moduleConfigs);
      await saveKinerjaAccessEntries(Object.values(accessMap));
      onFeedback('ok', 'Pengaturan hak akses & aktivasi submenu Kinerja berhasil disimpan.');
      await loadData();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan akses.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePeriodSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!periodModal) return;
    setSaving(true);
    try {
      await saveKinerjaPeriod(periodModal, periodModal.isNew);
      setPeriodModal(null);
      onFeedback('ok', 'Periode pengisian kinerja berhasil disimpan.');
      await loadData();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan periode.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTemplateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplModal) return;
    const checklist =
      tplModal.templateMode === 'table'
        ? serializeKontrolTable({ columns: tplModal.tableColumns, rows: tplModal.tableRows })
        : tplModal.checklistRows
            .map((row) =>
              serializeKontrolChecklistItem({
                ...row,
                linkUrl: '',
                subItems: (row.subItems || []).map((s) => ({ ...s, linkUrl: '' })),
              })
            )
            .filter(Boolean);
    if (tplModal.templateMode === 'table') {
      const emptySelectCol = tplModal.tableColumns.find(
        (col) => col.type === 'select' && getColumnSelectOptions(col).length === 0
      );
      if (emptySelectCol) {
        onFeedback(
          'err',
          `Kolom "${emptySelectCol.label || 'Daftar Data'}" minimal harus memiliki 1 item pilihan daftar data.`
        );
        return;
      }
    }
    if (checklist.length === 0) {
      onFeedback(
        'err',
        tplModal.templateMode === 'table'
          ? 'Minimal isi satu kolom dan satu baris pada tabel Kontrol Kerja.'
          : 'Minimal isi satu baris kegiatan pada daftar checklist.'
      );
      return;
    }
    const parsedSched = parseKontrolScheduleTokens(tplModal.hariPelaksanaan);
    if (
      (tplModal.frekuensi === 'Pekanan' ||
        tplModal.frekuensi === 'Beberapa Kali Sepekan' ||
        tplModal.frekuensi === 'Dua Pekanan') &&
      parsedSched.days.length === 0
    ) {
      onFeedback('err', 'Pilih minimal satu hari pelaksanaan untuk jadwal mingguan.');
      return;
    }
    if (tplModal.frekuensi === 'Periode Khusus') {
      if (!tplModal.tanggalKhususMulai || !tplModal.tanggalKhususAkhir) {
        onFeedback('err', 'Tanggal mulai dan tanggal selesai khusus wajib diisi.');
        return;
      }
      if (tplModal.tanggalKhususMulai > tplModal.tanggalKhususAkhir) {
        onFeedback('err', 'Tanggal mulai tidak boleh melewati tanggal selesai khusus.');
        return;
      }
    }
    setSaving(true);
    try {
      const effectiveKpiIds = Array.from(
        new Set(
          tplModal.assignedStaffIds
            .map((sid) => tplModal.kpiIdByStaff[sid] || '')
            .filter(Boolean)
        )
      );
      await saveKontrolTemplate(
        {
          id: tplModal.id,
          nama: tplModal.nama,
          deskripsi: tplModal.deskripsi,
          checklist,
          assignedStaffIds: tplModal.assignedStaffIds,
          frekuensi: tplModal.frekuensi,
          hariPelaksanaan: tplModal.hariPelaksanaan,
          tanggalKhususMulai: tplModal.tanggalKhususMulai,
          tanggalKhususAkhir: tplModal.tanggalKhususAkhir,
          jamMulai: tplModal.jamMulai,
          jamAkhir: tplModal.jamAkhir,
          wajibCatatan: tplModal.wajibCatatan,
          wajibDokumentasi: tplModal.wajibDokumentasi,
          kpiId: effectiveKpiIds[0] || '',
          kpiIds: effectiveKpiIds,
          programKerjaId: tplModal.programKerjaId,
          statusAktif: tplModal.statusAktif,
        },
        tplModal.isNew
      );
      setTplModal(null);
      onFeedback('ok', 'Pengaturan Kontrol Kerja berhasil disimpan.');
      await loadData();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan Kontrol Kerja.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveKpiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kpiModal) return;
    setSaving(true);
    try {
      await saveKpiRecord(kpiModal, kpiModal.isNew);
      setKpiModal(null);
      onFeedback('ok', 'Data KPI berhasil disimpan.');
      await loadData();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan KPI.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveKpiEval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kpiEvalModal) return;
    setSaving(true);
    try {
      await evaluateKpiRecord(kpiEvalModal.kpi.id, {
        statusPenilaian: kpiEvalModal.statusPenilaian,
        skor: kpiEvalModal.skor === '' ? null : Number(kpiEvalModal.skor),
        catatanPenilai: kpiEvalModal.catatanPenilai,
      });
      setKpiEvalModal(null);
      onFeedback('ok', 'Penilaian KPI berhasil disimpan.');
      await loadData();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menilai KPI.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModal) return;
    setSaving(true);
    try {
      if (reviewModal.type === 'program') {
        await reviewProgramKerja(reviewModal.id, reviewModal.decision, reviewModal.note);
      } else {
        await reviewLpjRecord(reviewModal.id, reviewModal.decision, reviewModal.note);
      }
      setReviewModal(null);
      onFeedback('ok', `Status berhasil diperbarui menjadi ${reviewModal.decision}.`);
      await loadData();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal memproses persetujuan.');
    } finally {
      setSaving(false);
    }
  };

  const subtabs: { key: KinerjaAdminSubtab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { key: 'akses_periode', label: 'Akses & Periode', icon: Settings2 },
    { key: 'jurnal', label: 'Jurnal Mengajar', icon: BookOpen },
    { key: 'kontrol_kerja', label: 'Kontrol Kerja', icon: ClipboardCheck },
    { key: 'izin_keluar', label: 'Izin Keluar', icon: LogOut, badge: izinKeluarLogs.filter((i) => i.tanggal === now.isoDate).length || undefined },
    { key: 'kpi', label: 'KPI', icon: Target },
    { key: 'program_kerja', label: 'Program Kerja', icon: FolderKanban, badge: programs.filter((p) => p.status === 'Diajukan').length },
    { key: 'lpj', label: 'LPJ', icon: FileSpreadsheet, badge: lpjs.filter((l) => l.status === 'Diajukan').length },
    { key: 'rapot', label: 'Rapot Kinerja', icon: Award },
    { key: 'berita_acara', label: 'Berita Acara', icon: FileText },
  ];

  // Filtered datasets
  const filteredKpis = useMemo(
    () =>
      kpis
        .filter((k) => {
          if (!matchesStaffFilters(k.staffId, [k.namaKpi, k.sasaran, k.indikator, k.periodePenilaian])) return false;
          if (filterStatus !== 'ALL' && k.statusPenilaian !== filterStatus) return false;
          if (filterPeriode !== 'ALL' && k.periodePenilaian !== filterPeriode) return false;
          return true;
        })
        .sort(compareKpiByNomor),
    [kpis, matchesStaffFilters, filterStatus, filterPeriode]
  );

  const uniqueKpiTemplates = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        namaKpi: string;
        sasaran: string;
        indikator: string;
        targetNilai: string;
        satuanTarget: string;
        bobot: number;
        petunjukPengisian: string;
        sampleStaffNama: string;
        samplePeriode: string;
        usageCount: number;
      }
    >();
    for (const k of kpis) {
      const key = [
        k.namaKpi.trim().toLowerCase(),
        k.sasaran.trim().toLowerCase(),
        k.indikator.trim().toLowerCase(),
        k.targetNilai.trim().toLowerCase(),
        k.satuanTarget.trim().toLowerCase(),
      ].join('||');
      const existing = map.get(key);
      if (existing) {
        existing.usageCount += 1;
      } else {
        map.set(key, {
          key,
          namaKpi: k.namaKpi,
          sasaran: k.sasaran,
          indikator: k.indikator,
          targetNilai: k.targetNilai,
          satuanTarget: k.satuanTarget,
          bobot: Number(k.bobot) || 0,
          petunjukPengisian: k.petunjukPengisian || '',
          sampleStaffNama: k.staffNama,
          samplePeriode: k.periodePenilaian,
          usageCount: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.bobot - a.bobot || a.namaKpi.localeCompare(b.namaKpi));
  }, [kpis]);

  const kpiByStaff = useMemo(() => {
    const grouped = new Map<
      string,
      {
        staffId: string;
        staffNama: string;
        staffJabatan: string;
        items: KpiRecord[];
        totalBobot: number;
        totalNilaiTertimbang: number;
        dinilaiCount: number;
        belumDinilaiCount: number;
        revisiCount: number;
        periodes: string[];
        penilaiNames: string[];
      }
    >();
    for (const k of filteredKpis) {
      const st = staffById.get(k.staffId);
      const cur = grouped.get(k.staffId) || {
        staffId: k.staffId,
        staffNama: k.staffNama || st?.namaLengkap || '-',
        staffJabatan: st?.jabatan || '-',
        items: [],
        totalBobot: 0,
        totalNilaiTertimbang: 0,
        dinilaiCount: 0,
        belumDinilaiCount: 0,
        revisiCount: 0,
        periodes: [],
        penilaiNames: [],
      };
      cur.items.push(k);
      cur.totalBobot += Number(k.bobot) || 0;
      cur.totalNilaiTertimbang = Number((cur.totalNilaiTertimbang + (Number(k.nilaiTertimbang) || 0)).toFixed(2));
      if (k.statusPenilaian === 'Belum dinilai') cur.belumDinilaiCount += 1;
      else if (k.statusPenilaian === 'Perlu revisi') cur.revisiCount += 1;
      else cur.dinilaiCount += 1;
      if (k.periodePenilaian && !cur.periodes.includes(k.periodePenilaian)) cur.periodes.push(k.periodePenilaian);
      if (k.penilaiNama && !cur.penilaiNames.includes(k.penilaiNama)) cur.penilaiNames.push(k.penilaiNama);
      grouped.set(k.staffId, cur);
    }
    return Array.from(grouped.values()).sort((a, b) => a.staffNama.localeCompare(b.staffNama));
  }, [filteredKpis, staffById]);

  const filteredPrograms = useMemo(
    () =>
      programs.filter((p) => {
        if (!matchesStaffFilters(p.staffId, [p.namaProgram, p.tujuanProgram, p.kpiNama])) return false;
        if (filterStatus !== 'ALL' && p.status !== filterStatus) return false;
        return true;
      }),
    [programs, matchesStaffFilters, filterStatus]
  );

  const filteredLpjs = useMemo(
    () =>
      lpjs.filter((l) => {
        if (!matchesStaffFilters(l.staffId, [l.namaKegiatan, l.programKerjaNama, l.ringkasanPelaksanaan])) return false;
        if (filterStatus !== 'ALL' && l.status !== filterStatus) return false;
        return true;
      }),
    [lpjs, matchesStaffFilters, filterStatus]
  );

  const kpiPeriodeOptions = useMemo(() => Array.from(new Set(kpis.map((k) => k.periodePenilaian).filter(Boolean))), [kpis]);

  return (
    <div className="space-y-4">
      {/* Top Submenu Navigation */}
      <div className="print:hidden bg-white rounded-2xl shadow-sm border border-slate-200 p-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {subtabs.map((t) => {
          const Icon = t.icon;
          const active = subtab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setSubtab(t.key);
                setFilterStatus('ALL');
                setSearchText('');
              }}
              className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
                active ? 'bg-[#093275] text-white shadow-sm' : 'text-[#4B5563] hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {t.badge !== undefined && t.badge > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold leading-none">
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Shared Search & Filter Bar for KPI, Program Kerja, LPJ */}
      {['kpi', 'program_kerja', 'lpj'].includes(subtab) && (
        <div className="bg-white rounded-2xl border border-slate-200 p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 text-xs">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari nama pegawai, judul, atau kata kunci..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300"
            />
          </div>
          <select value={filterStaffId} onChange={(e) => setFilterStaffId(e.target.value)} className="px-2.5 py-2 rounded-xl border border-slate-300">
            <option value="ALL">Semua Pegawai</option>
            {activeStaff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.namaLengkap}
              </option>
            ))}
          </select>
          <select value={filterJabatan} onChange={(e) => setFilterJabatan(e.target.value)} className="px-2.5 py-2 rounded-xl border border-slate-300">
            <option value="ALL">Semua Jabatan</option>
            {jabatanOptions.map((j) => (
              <option key={j} value={j}>
                {j}
              </option>
            ))}
          </select>
          <select value={filterUnit} onChange={(e) => setFilterUnit(e.target.value)} className="px-2.5 py-2 rounded-xl border border-slate-300">
            <option value="ALL">Semua Unit / Jenis</option>
            {unitOptions.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="px-2.5 py-2 rounded-xl border border-slate-300">
            <option value="ALL">Semua Status</option>
            {subtab === 'kpi' ? (
              <>
                <option value="Belum dinilai">Belum dinilai</option>
                <option value="Tercapai">Tercapai</option>
                <option value="Sebagian tercapai">Sebagian tercapai</option>
                <option value="Belum tercapai">Belum tercapai</option>
                <option value="Perlu revisi">Perlu revisi</option>
              </>
            ) : (
              <>
                <option value="Draft">Draft</option>
                <option value="Diajukan">Diajukan</option>
                <option value="Perlu Revisi">Perlu Revisi</option>
                <option value="Disetujui">Disetujui</option>
                <option value="Ditolak">Ditolak</option>
              </>
            )}
          </select>
        </div>
      )}

      {/* SUBTAB 1: AKSES & PERIODE */}
      {subtab === 'akses_periode' && (
        <div className="space-y-4">
          {/* Periode Pengisian */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#1F2937]">Pengaturan Periode Pengisian (KPI, Program Kerja, LPJ)</h3>
                <p className="text-xs text-[#6B7280]">
                  Pegawai hanya dapat mengisi atau mengirim modul terkait saat periode dibuka oleh Admin.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setPeriodModal({
                    isNew: true,
                    namaPeriode: '',
                    modul: ['kpi', 'program_kerja', 'lpj'],
                    targetStaffIds: [],
                    tanggalMulai: now.isoDate,
                    jamMulai: '07:00',
                    tanggalAkhir: now.isoDate,
                    batasWaktuJam: '23:59',
                    statusOverride: 'AUTO',
                    reopenedStaffIds: [],
                    keterangan: '',
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
              >
                <Plus className="w-4 h-4" />
                Buat Periode Baru
              </button>
            </div>

            {periods.length === 0 ? (
              <p className="text-xs text-[#6B7280] py-6 text-center">Belum ada periode pengisian kinerja yang dibuat.</p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#093275] text-white">
                    <tr>
                      <th className="py-2.5 px-3">Nama Periode</th>
                      <th className="py-2.5 px-3">Modul Dibuka</th>
                      <th className="py-2.5 px-3">Tgl &amp; Jam Dibuka / Ditutup</th>
                      <th className="py-2.5 px-3">Sasaran</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {periods.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-semibold text-[#1F2937]">
                          {p.namaPeriode}
                          {p.reopenedStaffIds.length > 0 && (
                            <span className="block text-[10px] text-blue-700 font-normal">
                              Dibuka ulang khusus: {p.reopenedStaffIds.length} pegawai
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">{p.modul.map((m) => m.replace('_', ' ').toUpperCase()).join(', ')}</td>
                        <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                          <div className="text-[11px] font-semibold text-emerald-800">
                            Dibuka: {formatTanggalID(p.tanggalMulai)} · {p.jamMulai || '00:00'} WIB
                          </div>
                          <div className="text-[11px] text-[#4B5563]">
                            Ditutup: {formatTanggalID(p.tanggalAkhir)} · {p.batasWaktuJam || '23:59'} WIB
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          {p.targetStaffIds.length === 0 ? 'Semua Pegawai' : `${p.targetStaffIds.length} Pegawai`}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(p.computedStatus || 'AUTO')}`}>
                            {p.computedStatus}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() => {
                              setReopenPeriodTarget(p);
                              setReopenStaffId(activeStaff[0]?.id || '');
                            }}
                            className="px-2 py-1 rounded-lg border border-blue-200 text-blue-700 font-semibold hover:bg-blue-50"
                            title="Buka ulang periode untuk pegawai tertentu"
                          >
                            Akses Khusus
                          </button>
                          <button
                            type="button"
                            onClick={() => setPeriodModal({ ...p, isNew: false })}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                label: `Hapus periode "${p.namaPeriode}"?`,
                                onConfirm: async () => {
                                  await deleteKinerjaPeriod(p.id);
                                  onFeedback('ok', 'Periode dihapus.');
                                  await loadData();
                                },
                              })
                            }
                            className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Pengaturan Global & Matriks Hak Akses Submenu Per Pegawai */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#1F2937]">Pengaturan Submenu Kinerja &amp; Hak Akses Pegawai</h3>
                <p className="text-xs text-[#6B7280]">
                  Menu yang dinonaktifkan tidak ditampilkan di akun pegawai. <strong>Verifikator / Penilai</strong> hanya berwenang menilai pada fitur <strong>KPI</strong>. <strong>Pelihat</strong> dapat memantau data Jurnal, Kontrol Kerja, KPI, Proker, dan LPJ (read-only).
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveAccessAll()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0"
              >
                {saving ? 'Menyimpan...' : 'Simpan Semua Pengaturan Akses'}
              </button>
            </div>

            {/* Global 6 Submenu Activation Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
              {moduleConfigs.map((cfg, idx) => (
                <div key={cfg.modul} className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
                  <span className="font-bold text-[#1F2937] truncate">{cfg.label}</span>
                  <label className="inline-flex items-center gap-1 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={cfg.isActive}
                      onChange={(e) => {
                        const next = [...moduleConfigs];
                        next[idx] = { ...cfg, isActive: e.target.checked };
                        setModuleConfigs(next);
                      }}
                    />
                    <span className={cfg.isActive ? 'text-emerald-700 font-bold text-[11px]' : 'text-red-600 font-bold text-[11px]'}>
                      {cfg.isActive ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </label>
                </div>
              ))}
            </div>

            {/* Per-Pegawai Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#093275] text-white">
                  <tr>
                    <th className="py-2.5 px-3">Pegawai</th>
                    <th className="py-2.5 px-2 text-center">Aktif</th>
                    <th className="py-2.5 px-2 text-center">Jurnal</th>
                    <th className="py-2.5 px-2 text-center">Kontrol</th>
                    <th className="py-2.5 px-2 text-center">KPI</th>
                    <th className="py-2.5 px-2 text-center">Proker</th>
                    <th className="py-2.5 px-2 text-center">LPJ</th>
                    <th className="py-2.5 px-2 text-center">Rapot</th>
                    <th className="py-2.5 px-2 text-center whitespace-nowrap">Izin Keluar</th>
                    <th className="py-2.5 px-3">Verifikator / Penilai (Khusus KPI)</th>
                    <th className="py-2.5 px-3">Pelihat (Lihat Data · Read-Only)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeStaff.map((s) => {
                    const entry = accessMap[s.id];
                    if (!entry) return null;
                    const toggleField = (field: keyof KinerjaAccessEntry, val: boolean) => {
                      setAccessMap((prev) => ({ ...prev, [s.id]: { ...prev[s.id], [field]: val } }));
                    };
                    const pelihatFields = [
                      { field: 'pelihatJurnal' as const, label: 'Jurnal' },
                      { field: 'pelihatKontrol' as const, label: 'Kontrol' },
                      { field: 'pelihatKpi' as const, label: 'KPI' },
                      { field: 'pelihatProker' as const, label: 'Proker' },
                      { field: 'pelihatLpj' as const, label: 'LPJ' },
                    ];
                    const allPelihatOn = pelihatFields.every((pf) => Boolean(entry[pf.field]));
                    return (
                      <tr key={s.id} className="hover:bg-slate-50 align-top">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[#1F2937]">{s.namaLengkap}</div>
                          <div className="text-[10px] text-[#6B7280]">{s.jabatan}</div>
                        </td>
                        {(
                          [
                            'statusAktif',
                            'jurnalMengajar',
                            'kontrolKerja',
                            'kpi',
                            'programKerja',
                            'lpj',
                            'rapotKinerja',
                            'izinKeluar',
                          ] as const
                        ).map((field) => (
                          <td key={field} className="py-2.5 px-2 text-center">
                            <input
                              type="checkbox"
                              checked={Boolean(entry[field])}
                              onChange={(e) => toggleField(field, e.target.checked)}
                            />
                          </td>
                        ))}
                        <td className="py-2.5 px-3">
                          <select
                            value={entry.verifikatorId || ''}
                            onChange={(e) =>
                              setAccessMap((prev) => ({
                                ...prev,
                                [s.id]: { ...prev[s.id], verifikatorId: e.target.value },
                              }))
                            }
                            className="px-2 py-1 rounded-lg border border-slate-300 text-[11px] max-w-[160px]"
                          >
                            <option value="">Administrator (KPI)</option>
                            {activeStaff
                              .filter((cand) => cand.id !== s.id)
                              .map((cand) => (
                                <option key={cand.id} value={cand.id}>
                                  {cand.namaLengkap}
                                </option>
                              ))}
                          </select>
                        </td>
                        <td className="py-2 px-3 min-w-[235px]">
                          <div className="grid grid-cols-3 gap-x-2 gap-y-1 text-[10px]">
                            {pelihatFields.map((pf) => (
                              <label key={pf.field} className="inline-flex items-center gap-1 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={Boolean(entry[pf.field])}
                                  onChange={(e) => toggleField(pf.field, e.target.checked)}
                                />
                                <span className={entry[pf.field] ? 'font-bold text-[#093275]' : 'text-[#4B5563]'}>
                                  {pf.label}
                                </span>
                              </label>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setAccessMap((prev) => ({
                                ...prev,
                                [s.id]: {
                                  ...prev[s.id],
                                  pelihatJurnal: !allPelihatOn,
                                  pelihatKontrol: !allPelihatOn,
                                  pelihatKpi: !allPelihatOn,
                                  pelihatProker: !allPelihatOn,
                                  pelihatLpj: !allPelihatOn,
                                },
                              }))
                            }
                            className="mt-1 text-[10px] font-semibold text-[#093275] hover:underline"
                          >
                            {allPelihatOn ? 'Hapus Semua Pelihat' : 'Pilih Semua Pelihat'}
                          </button>
                          {(() => {
                            const targetIds = entry.pelihatTargetStaffIds || [];
                            const anyPelihatOn = pelihatFields.some((pf) => Boolean(entry[pf.field]));
                            const targetNames = targetIds
                              .map((tid) => staffById.get(tid)?.namaLengkap)
                              .filter((n): n is string => Boolean(n));
                            return (
                              <div className="mt-1.5 pt-1.5 border-t border-slate-100 space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-semibold text-[#4B5563]">Pegawai Dilihat:</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPelihatTargetModal({
                                        staffId: s.id,
                                        staffName: s.namaLengkap,
                                        selectedIds: [...targetIds],
                                        search: '',
                                      })
                                    }
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold transition-colors ${
                                      targetIds.length > 0
                                        ? 'bg-blue-50 text-[#093275] border-blue-200 hover:bg-blue-100'
                                        : anyPelihatOn
                                          ? 'bg-slate-50 text-[#374151] border-slate-200 hover:bg-slate-100'
                                          : 'bg-slate-50 text-slate-400 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    <Users className="w-3 h-3" />
                                    {targetIds.length === 0 ? 'Semua Pegawai · Pilih' : `${targetIds.length} Pegawai · Ubah`}
                                  </button>
                                </div>
                                {targetNames.length > 0 && (
                                  <p className="text-[10px] text-[#093275] leading-tight line-clamp-2">
                                    {targetNames.join(', ')}
                                  </p>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SUBTAB 2: JURNAL MENGAJAR (EXISTING PRESERVED) */}
      {subtab === 'jurnal' && (
        <AdminJurnal
          staffList={staffList}
          journals={journals}
          onRefresh={onRefresh}
          onFeedback={onFeedback}
        />
      )}

      {/* SUBTAB 3: KONTROL KERJA (Gabungan Pengaturan & Rekap Pelaksanaan per Pegawai Non-Freelance) */}
      {subtab === 'kontrol_kerja' && (() => {
        const openNewTplModalForStaff = (staffId: string, kpiId = '') => {
          const defTable = createDefaultKontrolTable();
          setTplModal({
            isNew: true,
            nama: '',
            deskripsi: '',
            templateMode: 'standard',
            checklistRows: [
              {
                mode: 'boolean',
                kegiatan: '',
                positifLabel: DEFAULT_CHECKLIST_POSITIF,
                negatifLabel: DEFAULT_CHECKLIST_NEGATIF,
                maxQuantity: 30,
                satuan: 'santri',
                linkUrl: '',
                subItems: [],
              },
            ],
            tableColumns: defTable.columns,
            tableRows: defTable.rows,
            assignedStaffIds: staffId ? [staffId] : [],
            frekuensi: 'Harian',
            hariPelaksanaan: [],
            tanggalKhususMulai: '',
            tanggalKhususAkhir: '',
            jamMulai: '19:00',
            jamAkhir: '21:00',
            wajibCatatan: false,
            wajibDokumentasi: false,
            kpiId,
            kpiIdByStaff: staffId && kpiId ? { [staffId]: kpiId } : {},
            programKerjaId: '',
            statusAktif: 'Aktif',
          });
        };

        const openEditTplModal = (tpl: KontrolKerjaTemplate) => {
          const parsedTpl = parseKontrolTemplateChecklist(tpl.checklist);
          const defTable = createDefaultKontrolTable();
          const kpiIdByStaff = buildKpiIdByStaff(tpl);
          setTplModal({
            isNew: false,
            id: tpl.id,
            nama: tpl.nama,
            deskripsi: tpl.deskripsi,
            templateMode: parsedTpl.templateMode,
            checklistRows:
              parsedTpl.templateMode === 'standard' && parsedTpl.standardItems.length > 0
                ? parsedTpl.standardItems
                : [
                    {
                      mode: 'boolean',
                      kegiatan: '',
                      positifLabel: DEFAULT_CHECKLIST_POSITIF,
                      negatifLabel: DEFAULT_CHECKLIST_NEGATIF,
                      maxQuantity: 30,
                      satuan: 'santri',
                      linkUrl: '',
                      subItems: [],
                    },
                  ],
            tableColumns: parsedTpl.table?.columns || defTable.columns,
            tableRows: parsedTpl.table?.rows || defTable.rows,
            assignedStaffIds: tpl.assignedStaffIds,
            frekuensi: tpl.frekuensi,
            hariPelaksanaan: tpl.hariPelaksanaan,
            tanggalKhususMulai: tpl.tanggalKhususMulai,
            tanggalKhususAkhir: tpl.tanggalKhususAkhir,
            jamMulai: tpl.jamMulai,
            jamAkhir: tpl.jamAkhir,
            wajibCatatan: tpl.wajibCatatan,
            wajibDokumentasi: tpl.wajibDokumentasi,
            kpiId: tpl.kpiId,
            kpiIdByStaff,
            programKerjaId: tpl.programKerjaId,
            statusAktif: tpl.statusAktif,
          });
        };

        const targetMonthPrefix = `${filterKkYear}-${String(filterKkMonth).padStart(2, '0')}`;
        const monthLabel = `${NAMA_BULAN[filterKkMonth - 1] || filterKkMonth} ${filterKkYear}`;
        const kkYearOptions = Array.from(
          new Set([
            now.year - 1,
            now.year,
            now.year + 1,
            ...kontrolLogs.map((l) => Number(l.tanggal.slice(0, 4))).filter((y) => Number.isFinite(y) && y > 2000),
          ])
        ).sort((a, b) => b - a);
        const monthLogs = kontrolLogs.filter((l) => l.tanggal.startsWith(targetMonthPrefix));

        const staffTaskMap = new Map<
          string,
          {
            staffId: string;
            staffNama: string;
            staffJabatan: string;
            templates: KontrolKerjaTemplate[];
            logs: KontrolKerjaLog[];
          }
        >();

        // Masukkan seluruh pegawai aktif kecuali Pegawai Freelance
        for (const st of activeStaff) {
          if (st.jenisPegawai === 'Pegawai Freelance') continue;
          staffTaskMap.set(st.id, {
            staffId: st.id,
            staffNama: st.namaLengkap,
            staffJabatan: st.jabatan || '',
            templates: [],
            logs: [],
          });
        }

        for (const tpl of kontrolTemplates) {
          for (const sid of tpl.assignedStaffIds) {
            const st = staffById.get(sid);
            if (st?.jenisPegawai === 'Pegawai Freelance') continue;
            if (!st && !monthLogs.some((l) => l.staffId === sid)) continue;
            const entry = staffTaskMap.get(sid) || {
              staffId: sid,
              staffNama: st?.namaLengkap || monthLogs.find((l) => l.staffId === sid)?.staffNama || sid,
              staffJabatan: st?.jabatan || '',
              templates: [],
              logs: [],
            };
            if (!entry.templates.some((t) => t.id === tpl.id)) {
              entry.templates.push(tpl);
            }
            staffTaskMap.set(sid, entry);
          }
        }

        for (const l of monthLogs) {
          const st = staffById.get(l.staffId);
          if (st?.jenisPegawai === 'Pegawai Freelance') continue;
          const entry = staffTaskMap.get(l.staffId) || {
            staffId: l.staffId,
            staffNama: st?.namaLengkap || l.staffNama,
            staffJabatan: st?.jabatan || '',
            templates: [],
            logs: [],
          };
          entry.logs.push(l);
          staffTaskMap.set(l.staffId, entry);
        }

        const qKk = kkSearch.trim().toLowerCase();
        const groupedKkStaff = Array.from(staffTaskMap.values())
          .map((entry) => ({
            ...entry,
            logs: [...entry.logs].sort((a, b) => b.tanggal.localeCompare(a.tanggal)),
            kpis: kpis.filter((k) => k.staffId === entry.staffId).sort(compareKpiByNomor),
          }))
          .filter((row) => {
            if (!qKk) return true;
            const hay = [
              row.staffNama,
              row.staffJabatan,
              ...row.kpis.map((k) => k.namaKpi),
              ...row.templates.map((t) => t.nama),
            ]
              .join(' ')
              .toLowerCase();
            return hay.includes(qKk);
          })
          .sort((a, b) => a.staffNama.localeCompare(b.staffNama, 'id'));

        const unassignedTemplates = kontrolTemplates.filter((t) => t.assignedStaffIds.length === 0);
        const allVisibleExpanded =
          groupedKkStaff.length > 0 && groupedKkStaff.every((r) => expandedKkStaffIds.has(r.staffId));

        const toggleExpandStaff = (staffId: string) => {
          setExpandedKkStaffIds((prev) => {
            const next = new Set(prev);
            if (next.has(staffId)) next.delete(staffId);
            else next.add(staffId);
            return next;
          });
        };

        const renderTplBadge = (t: KontrolKerjaTemplate) => (
          <div
            key={t.id}
            className="w-full rounded-xl border border-blue-200/90 bg-blue-50/50 px-2.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setKkTemplateDetail(t);
              }}
              className="text-left min-w-0 flex-1 group"
              title={`Klik untuk melihat rincian ${t.nama}`}
            >
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-bold text-[#093275] group-hover:underline">
                  • {t.nama}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${getStatusBadgeClass(
                    t.statusAktif
                  )}`}
                >
                  {t.statusAktif}
                </span>
              </div>
              <p className="text-[10px] text-[#4B5563] mt-0.5">
                {formatKontrolScheduleSummary(t)} · {t.jamMulai}–{t.jamAkhir} WIB · {t.checklist.length}{' '}
                {parseKontrolTemplateChecklist(t.checklist).templateMode === 'table' ? 'baris tabel' : 'item'}
              </p>
            </button>
            <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => {
                  const linkedKpis = getTemplateKpiIds(t)
                    .map((kid) => kpis.find((k) => k.id === kid))
                    .filter((k): k is KpiRecord => Boolean(k));
                  const linkedKpi = linkedKpis[0] || null;
                  const logsInMonth = kontrolLogs
                    .filter((l) => l.templateId === t.id && l.tanggal.startsWith(targetMonthPrefix))
                    .sort((a, b) => b.tanggal.localeCompare(a.tanggal));
                  void downloadKontrolKerjaDetailPdf({
                    schoolName,
                    template: t,
                    staffList,
                    linkedKpi,
                    linkedKpis,
                    logsInMonth,
                    monthLabel,
                  });
                }}
                className="p-1.5 rounded-lg border border-blue-200 bg-white hover:bg-blue-100 text-[#093275]"
                title="Download PDF Kontrol Kerja"
              >
                <Download className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => openEditTplModal(t)}
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[#1F2937]"
                title="Edit pengaturan Kontrol Kerja"
              >
                <Edit3 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setConfirmDelete({
                    label: `Hapus Kontrol Kerja "${t.nama}" beserta riwayatnya?`,
                    onConfirm: async () => {
                      await deleteKontrolTemplate(t.id);
                      onFeedback('ok', 'Kontrol Kerja dihapus.');
                      await loadData();
                    },
                  })
                }
                className="p-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-600"
                title="Hapus Kontrol Kerja"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>
        );

        return (
          <div className="space-y-4">
            <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#1F2937]">
                    Rekap &amp; Pengaturan Kontrol Kerja Pegawai ({groupedKkStaff.length} pegawai)
                  </h3>
                  <p className="text-xs text-[#6B7280]">
                    Seluruh pegawai aktif (kecuali Freelance). Ketuk nama pegawai untuk membuka rincian KPI, pengaturan &amp; tugas Kontrol Kerja, atau tambah tugas per KPI / di luar KPI.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={kkSearch}
                      onChange={(e) => setKkSearch(e.target.value)}
                      placeholder="Cari pegawai / KPI / tugas..."
                      className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs w-48 sm:w-56"
                    />
                  </div>
                  <select
                    value={filterKkMonth}
                    onChange={(e) => {
                      setFilterKkMonth(Number(e.target.value));
                      setKkDetailStaffId(null);
                    }}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-300 font-semibold"
                  >
                    {NAMA_BULAN.map((namaBln, idx) => (
                      <option key={namaBln} value={idx + 1}>
                        {namaBln}
                      </option>
                    ))}
                  </select>
                  <select
                    value={filterKkYear}
                    onChange={(e) => {
                      setFilterKkYear(Number(e.target.value));
                      setKkDetailStaffId(null);
                    }}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-300 font-semibold"
                  >
                    {kkYearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                  {groupedKkStaff.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (allVisibleExpanded) {
                          setExpandedKkStaffIds(new Set());
                        } else {
                          setExpandedKkStaffIds(new Set(groupedKkStaff.map((r) => r.staffId)));
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 font-semibold text-[#1F2937]"
                    >
                      {allVisibleExpanded ? 'Minimize Semua' : 'Buka Semua'}
                    </button>
                  )}
                </div>
              </div>

              {groupedKkStaff.length === 0 ? (
                <p className="text-xs text-[#6B7280] py-6 text-center">
                  Tidak ada pegawai non-freelance yang sesuai dengan pencarian.
                </p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-[#093275] text-white">
                      <tr>
                        <th className="py-2.5 px-3 w-12 text-center border-r border-[#1E4B94]">No</th>
                        <th className="py-2.5 px-3 min-w-[220px] border-r border-[#1E4B94]">Nama Pegawai</th>
                        <th className="py-2.5 px-3 min-w-[180px] border-r border-[#1E4B94]">Ringkasan ({monthLabel})</th>
                        <th className="py-2.5 px-3 text-right min-w-[190px]">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {groupedKkStaff.map((row, idx) => {
                        const isExpanded = expandedKkStaffIds.has(row.staffId);
                        const submittedLogs = row.logs.filter((l) => l.status !== 'Draft');
                        const completedCount = submittedLogs.filter(
                          (l) => l.status === 'Selesai' || l.status === 'Sudah Diisi'
                        ).length;
                        const avgPct =
                          submittedLogs.length > 0
                            ? Math.round(
                                submittedLogs.reduce((acc, l) => acc + (Number(l.persentase) || 0), 0) /
                                  submittedLogs.length
                              )
                            : 0;

                        const matchedTemplateIds = new Set<string>();
                        const kpiRows = row.kpis.map((k, kIdx) => {
                          const linked = row.templates.filter((t) => getTemplateKpiIds(t).includes(k.id));
                          linked.forEach((t) => matchedTemplateIds.add(t.id));
                          return {
                            kpi: k,
                            numberLabel: `${k.nomorKpi && k.nomorKpi > 0 ? k.nomorKpi : kIdx + 1}.`,
                            templates: linked,
                          };
                        });
                        const unlinkedTemplates = row.templates.filter((t) => !matchedTemplateIds.has(t.id));

                        return (
                          <React.Fragment key={row.staffId}>
                            <tr
                              onClick={() => toggleExpandStaff(row.staffId)}
                              className={`cursor-pointer transition-colors hover:bg-blue-50/40 ${
                                isExpanded
                                  ? 'bg-blue-50/60'
                                  : idx % 2 === 0
                                  ? 'bg-white'
                                  : 'bg-slate-50/50'
                              }`}
                            >
                              <td className="py-2.5 px-3 text-center font-mono-tabular text-[#4B5563] border-r border-slate-100">
                                {idx + 1}
                              </td>
                              <td className="py-2.5 px-3 border-r border-slate-100">
                                <div className="flex items-start gap-2">
                                  <span className="mt-0.5 p-1 rounded-md bg-slate-100 text-[#093275] shrink-0">
                                    {isExpanded ? (
                                      <ChevronDown className="w-3.5 h-3.5" />
                                    ) : (
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    )}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="font-bold text-[#1F2937]">{row.staffNama}</p>
                                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                      {row.staffJabatan && (
                                        <span className="text-[11px] text-[#6B7280]">{row.staffJabatan}</span>
                                      )}
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold tabular-nums">
                                        {row.kpis.length} KPI
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#093275] text-[10px] font-semibold tabular-nums">
                                        {row.templates.length} Kontrol Kerja
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 border-r border-slate-100">
                                {submittedLogs.length === 0 ? (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100 text-slate-600">
                                      Belum ada pengisian
                                    </span>
                                    {row.logs.length > 0 && (
                                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                        {row.logs.length} draft
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      {submittedLogs.length} pengisian ({completedCount} selesai)
                                    </span>
                                    {row.logs.length > submittedLogs.length && (
                                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                        {row.logs.length - submittedLogs.length} draft
                                      </span>
                                    )}
                                    <span className="text-[11px] font-bold text-[#093275] font-mono-tabular">
                                      Rata-rata {avgPct}%
                                    </span>
                                  </div>
                                )}
                              </td>
                              <td
                                className="py-2.5 px-3 text-right whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openNewTplModalForStaff(row.staffId, '')}
                                    className="px-2.5 py-1.5 rounded-lg bg-[#093275] hover:bg-[#062152] text-white text-[11px] font-bold inline-flex items-center gap-1"
                                    title={`Tambah Kontrol Kerja untuk ${row.staffNama}`}
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    Tambah
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setKkDetailStaffId(row.staffId);
                                      setKkDetailSelectedTplId('ALL');
                                      setKkExpandedLogId(null);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#093275] text-[11px] font-semibold inline-flex items-center gap-1"
                                    title={`Lihat riwayat isian bulan ${monthLabel}`}
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    Riwayat
                                  </button>
                                </div>
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr className="bg-slate-50/70">
                                <td colSpan={4} className="p-3 sm:p-4 border-t border-blue-100">
                                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
                                    <table className="w-full text-xs text-left border-collapse">
                                      <thead className="bg-slate-100 text-[#093275] border-b border-slate-200">
                                        <tr>
                                          <th className="py-2 px-3 min-w-[210px] border-r border-slate-200 font-bold">
                                            KPI
                                          </th>
                                          <th className="py-2 px-3 min-w-[260px] border-r border-slate-200 font-bold">
                                            Tugas Kontrol Kerja
                                          </th>
                                          <th className="py-2 px-3 text-right w-40 font-bold">
                                            Tambah Kontrol Kerja
                                          </th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {kpiRows.length === 0 ? (
                                          <tr>
                                            <td className="py-2.5 px-3 border-r border-slate-100 align-top">
                                              <span className="text-[11px] italic text-[#6B7280]">
                                                Pegawai belum memiliki KPI
                                              </span>
                                            </td>
                                            <td className="py-2.5 px-3 border-r border-slate-100 align-top">
                                              {unlinkedTemplates.length > 0 ? (
                                                <div className="space-y-1.5">
                                                  {unlinkedTemplates.map(renderTplBadge)}
                                                </div>
                                              ) : (
                                                <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[11px] italic">
                                                  Belum ada
                                                </span>
                                              )}
                                            </td>
                                            <td className="py-2.5 px-3 text-right align-top whitespace-nowrap">
                                              <button
                                                type="button"
                                                onClick={() => openNewTplModalForStaff(row.staffId, '')}
                                                className="px-2.5 py-1.5 rounded-lg bg-[#093275] hover:bg-[#062152] text-white text-[11px] font-bold inline-flex items-center gap-1"
                                              >
                                                <Plus className="w-3.5 h-3.5" />
                                                Di Luar KPI
                                              </button>
                                            </td>
                                          </tr>
                                        ) : (
                                          <>
                                            {kpiRows.map(({ kpi, numberLabel, templates }) => (
                                              <tr key={kpi.id} className="align-top hover:bg-slate-50/70">
                                                <td className="py-2.5 px-3 border-r border-slate-100">
                                                  <div className="flex items-start gap-1.5">
                                                    <span className="font-bold text-[#093275] font-mono-tabular shrink-0">
                                                      {numberLabel}
                                                    </span>
                                                    <div className="min-w-0">
                                                      <p className="font-semibold text-[#1F2937] leading-snug">
                                                        {kpi.namaKpi}
                                                      </p>
                                                      {kpi.periodePenilaian && (
                                                        <p className="text-[10px] text-[#6B7280] mt-0.5">
                                                          {kpi.periodePenilaian}
                                                        </p>
                                                      )}
                                                    </div>
                                                  </div>
                                                </td>
                                                <td className="py-2.5 px-3 border-r border-slate-100">
                                                  {templates.length > 0 ? (
                                                    <div className="space-y-1.5">
                                                      {templates.map(renderTplBadge)}
                                                    </div>
                                                  ) : (
                                                    <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[11px] italic">
                                                      Belum ada
                                                    </span>
                                                  )}
                                                </td>
                                                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                                  <button
                                                    type="button"
                                                    onClick={() => openNewTplModalForStaff(row.staffId, kpi.id)}
                                                    className="px-2.5 py-1.5 rounded-lg bg-[#093275] hover:bg-[#062152] text-white text-[11px] font-bold inline-flex items-center gap-1"
                                                    title={`Tambah Kontrol Kerja yang otomatis terhubung ke KPI "${kpi.namaKpi}"`}
                                                  >
                                                    <Plus className="w-3.5 h-3.5" />
                                                    Kontrol Kerja
                                                  </button>
                                                </td>
                                              </tr>
                                            ))}

                                            {/* Baris Kontrol Kerja di Luar KPI */}
                                            <tr className="align-top bg-slate-50/60 hover:bg-slate-50">
                                              <td className="py-2.5 px-3 border-r border-slate-100">
                                                <span className="text-[11px] font-bold text-[#4B5563]">
                                                  Di luar KPI
                                                </span>
                                                <p className="text-[10px] text-[#6B7280]">
                                                  Kontrol kerja tidak terikat KPI tertentu
                                                </p>
                                              </td>
                                              <td className="py-2.5 px-3 border-r border-slate-100">
                                                {unlinkedTemplates.length > 0 ? (
                                                  <div className="space-y-1.5">
                                                    {unlinkedTemplates.map(renderTplBadge)}
                                                  </div>
                                                ) : (
                                                  <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[11px] italic">
                                                    Belum ada
                                                  </span>
                                                )}
                                              </td>
                                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                                <button
                                                  type="button"
                                                  onClick={() => openNewTplModalForStaff(row.staffId, '')}
                                                  className="px-2.5 py-1.5 rounded-lg border border-[#093275] bg-white hover:bg-blue-50 text-[#093275] text-[11px] font-bold inline-flex items-center gap-1"
                                                  title="Tambah Kontrol Kerja di luar KPI untuk pegawai ini"
                                                >
                                                  <Plus className="w-3.5 h-3.5" />
                                                  Di Luar KPI
                                                </button>
                                              </td>
                                            </tr>
                                          </>
                                        )}
                                      </tbody>
                                    </table>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {unassignedTemplates.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-2">
                  <p className="text-xs font-bold text-amber-900">
                    Form Kontrol Kerja Tanpa Penanggung Jawab ({unassignedTemplates.length})
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {unassignedTemplates.map(renderTplBadge)}
                  </div>
                </div>
              )}
            </section>
          </div>
        );
      })()}

      {/* SUBTAB 4: KPI */}
      {subtab === 'kpi' && (
        <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#1F2937]">Pengelolaan KPI &amp; Penunjukan Penilai</h3>
              <p className="text-xs text-[#6B7280]">
                Daftar dikelompokkan otomatis per nama pegawai. Klik <strong>Lihat KPI</strong> untuk membuka daftar KPI pegawai. Nilai KPI Tertimbang = Skor × Bobot / 100.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterPeriode}
                onChange={(e) => setFilterPeriode(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                <option value="ALL">Semua Periode KPI</option>
                {kpiPeriodeOptions.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={uniqueKpiTemplates.length === 0}
                onClick={() => {
                  const defaultStaffId = activeStaff[0]?.id || '';
                  setKpiPullModal({
                    targetStaffId: defaultStaffId,
                    periodePenilaian: filterPeriode !== 'ALL' ? filterPeriode : (kpiPeriodeOptions[0] || 'Januari 2027'),
                    periodId: periods[0]?.id || '',
                    penilaiId: (defaultStaffId && accessMap[defaultStaffId]?.verifikatorId) || 'ADMIN',
                    search: '',
                    selectedKeys: [],
                  });
                }}
                className="px-3.5 py-2 rounded-xl border border-[#093275] text-[#093275] hover:bg-blue-50 disabled:opacity-40 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Copy className="w-4 h-4" />
                Tarik KPI
              </button>
              <button
                type="button"
                onClick={() => {
                  const defaultStaffId = activeStaff[0]?.id || '';
                  setKpiModal({
                    isNew: true,
                    namaKpi: '',
                    sasaran: '',
                    indikator: '',
                    targetNilai: '100',
                    satuanTarget: '%',
                    bobot: 25,
                    periodePenilaian: filterPeriode !== 'ALL' ? filterPeriode : (kpiPeriodeOptions[0] || 'Januari 2027'),
                    periodId: periods[0]?.id || '',
                    staffId: defaultStaffId,
                    penilaiId: (defaultStaffId && accessMap[defaultStaffId]?.verifikatorId) || 'ADMIN',
                    petunjukPengisian: '',
                    statusAktif: 'Aktif',
                  });
                }}
                className="px-3.5 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Tetapkan KPI Baru
              </button>
            </div>
          </div>

          {kpiByStaff.length === 0 ? (
            <p className="text-xs text-[#6B7280] py-6 text-center">Belum ada KPI pada filter ini.</p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#093275] text-white">
                  <tr>
                    <th className="py-2.5 px-3">Nama Pegawai</th>
                    <th className="py-2.5 px-3">Periode &amp; Penilai</th>
                    <th className="py-2.5 px-3 text-center">Jumlah KPI</th>
                    <th className="py-2.5 px-3 text-right">Total Bobot</th>
                    <th className="py-2.5 px-3">Status &amp; Nilai Akhir</th>
                    <th className="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {kpiByStaff.map((row) => {
                    const bobotClass =
                      row.totalBobot === 100
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : row.totalBobot > 100
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200';
                    return (
                      <tr key={row.staffId} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-[#1F2937]">{row.staffNama}</div>
                          <div className="text-[11px] text-[#6B7280]">{row.staffJabatan}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap gap-1">
                            {row.periodes.map((p) => (
                              <span key={p} className="px-2 py-0.5 rounded-md bg-blue-50 text-[#093275] font-semibold text-[10px]">
                                {p}
                              </span>
                            ))}
                          </div>
                          {row.penilaiNames.length > 0 && (
                            <div className="text-[11px] text-[#6B7280] mt-0.5">
                              Penilai: {row.penilaiNames.join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-[#1F2937] font-bold tabular-nums">
                            {row.items.length} KPI
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <span className={`inline-block px-2.5 py-0.5 rounded-lg border font-extrabold tabular-nums ${bobotClass}`}>
                            {row.totalBobot}%
                          </span>
                          <div className="text-[10px] text-[#6B7280] mt-0.5">
                            {row.totalBobot === 100
                              ? 'Total bobot pas 100%'
                              : row.totalBobot > 100
                              ? 'Melebihi 100%'
                              : `Sisa ${100 - row.totalBobot}% lagi`}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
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
                          <div className="text-[11px] font-bold text-[#093275] mt-1 tabular-nums">
                            Nilai Akhir: {row.totalNilaiTertimbang}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const st = staffById.get(row.staffId);
                                void downloadKpiPegawaiPdf({
                                  schoolName,
                                  staff: {
                                    namaLengkap: row.staffNama,
                                    jabatan: row.staffJabatan || st?.jabatan,
                                    jenisPegawai: st?.jenisPegawai,
                                    niy: st?.niy,
                                    fotoProfilUrl: st?.fotoProfilUrl,
                                  },
                                  periodeLabel:
                                    filterPeriode !== 'ALL'
                                      ? filterPeriode
                                      : row.periodes.join(', ') || 'Semua Periode',
                                  kpis: row.items,
                                  kontrolTemplates,
                                });
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#093275] font-semibold inline-flex items-center gap-1"
                              title="Download PDF Daftar KPI Pegawai Ini"
                            >
                              <Download className="w-3.5 h-3.5" />
                              PDF
                            </button>
                            <button
                              type="button"
                              onClick={() => setKpiDetailStaffId(row.staffId)}
                              className="px-3 py-1.5 rounded-lg bg-[#093275] hover:bg-[#062152] text-white font-semibold inline-flex items-center gap-1.5"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Lihat KPI
                            </button>
                          </div>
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

      {/* SUBTAB 5: PROGRAM KERJA */}
      {subtab === 'program_kerja' && (
        <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[#1F2937]">Daftar Program Kerja Pegawai</h3>
            <p className="text-xs text-[#6B7280]">Periksa, setujui, minta revisi, atau tolak pengajuan Program Kerja pegawai.</p>
          </div>
          {filteredPrograms.length === 0 ? (
            <p className="text-xs text-[#6B7280] py-6 text-center">Belum ada Program Kerja pada filter ini.</p>
          ) : (
            <div className="space-y-3">
              {filteredPrograms.map((p) => (
                <div key={p.id} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="font-bold text-sm text-[#1F2937]">{p.namaProgram}</span>
                      <p className="text-[#6B7280]">
                        {p.staffNama} ({p.staffJabatan}) · Waktu: {p.waktuPelaksanaan}
                        {p.kpiNama ? ` · Terkait KPI: ${formatKpiLabel(p.kpiNama, p.kpiNomor)}` : ''}
                      </p>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${getStatusBadgeClass(p.status)}`}>
                      {p.status}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl">
                    <p><strong>Tujuan:</strong> {p.tujuanProgram}</p>
                    <p><strong>Target:</strong> {p.targetProgram}</p>
                    {p.sasaranProgram && <p><strong>Sasaran:</strong> {p.sasaranProgram}</p>}
                    {p.catatanAdmin && <p className="text-amber-800"><strong>Catatan Admin:</strong> {p.catatanAdmin}</p>}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setReviewModal({ type: 'program', id: p.id, title: p.namaProgram, decision: 'Disetujui', note: '' })}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                    >
                      Setujui
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewModal({ type: 'program', id: p.id, title: p.namaProgram, decision: 'Perlu Revisi', note: '' })}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 text-white font-semibold hover:bg-amber-600"
                    >
                      Minta Revisi
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewModal({ type: 'program', id: p.id, title: p.namaProgram, decision: 'Ditolak', note: '' })}
                      className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700"
                    >
                      Tolak
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SUBTAB 6: LPJ */}
      {subtab === 'lpj' && (
        <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[#1F2937]">Rekap &amp; Verifikasi LPJ Pegawai</h3>
            <p className="text-xs text-[#6B7280]">Membedakan LPJ dari Program Kerja dan LPJ Mandiri. Periksa kesesuaian target dan realisasi.</p>
          </div>
          {filteredLpjs.length === 0 ? (
            <p className="text-xs text-[#6B7280] py-6 text-center">Belum ada LPJ pada filter ini.</p>
          ) : (
            <div className="space-y-3">
              {filteredLpjs.map((l) => {
                const safeDoc = normalizeSafeDocUrl(l.dokumentasiUrl);
                return (
                  <div key={l.id} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-[#1F2937]">{l.namaKegiatan}</span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-[#093275] text-[10px] font-bold">
                            {l.jenisLpj === 'PROGRAM_KERJA' ? `Ref Program: ${l.programKerjaNama}` : 'LPJ Mandiri'}
                          </span>
                        </div>
                        <p className="text-[#6B7280]">
                          {l.staffNama} ({l.staffJabatan}) · Pelaksanaan: {l.waktuPelaksanaan}
                        </p>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${getStatusBadgeClass(l.status)}`}>
                        {l.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl">
                      {l.targetDirencanakan && (
                        <p><strong>Target Direncanakan:</strong> {l.targetDirencanakan}</p>
                      )}
                      <p><strong>Realisasi Target:</strong> {l.realisasiTarget}</p>
                      <p className="md:col-span-2"><strong>Ringkasan:</strong> {l.ringkasanPelaksanaan}</p>
                      {l.kendala && <p><strong>Kendala:</strong> {l.kendala}</p>}
                      {l.solusi && <p><strong>Solusi:</strong> {l.solusi}</p>}
                      {safeDoc && (
                        <p className="md:col-span-2">
                          <button
                            type="button"
                            onClick={() =>
                              setDocPreview({
                                url: safeDoc,
                                title: `Lampiran LPJ — ${l.namaKegiatan} (${l.staffNama})`,
                              })
                            }
                            className="text-[#093275] font-bold hover:underline inline-flex items-center gap-1"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Buka Lampiran Dokumentasi
                          </button>
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setReviewModal({ type: 'lpj', id: l.id, title: l.namaKegiatan, decision: 'Disetujui', note: '' })}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                      >
                        Setujui
                      </button>
                      <button
                        type="button"
                        onClick={() => setReviewModal({ type: 'lpj', id: l.id, title: l.namaKegiatan, decision: 'Perlu Revisi', note: '' })}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 text-white font-semibold hover:bg-amber-600"
                      >
                        Minta Revisi
                      </button>
                      <button
                        type="button"
                        onClick={() => setReviewModal({ type: 'lpj', id: l.id, title: l.namaKegiatan, decision: 'Ditolak', note: '' })}
                        className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700"
                      >
                        Tolak
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SUBTAB 8: RAPOT KINERJA */}
      {subtab === 'rapot' && (
        <KinerjaRapotView
          schoolName={schoolName}
          currentStaffId={adminStaff.id}
          isAdmin={true}
          selectableStaff={staffDirList}
          onFeedback={onFeedback}
        />
      )}

      {/* SUBTAB 8B: BERITA ACARA */}
      {subtab === 'berita_acara' && (() => {
        const filteredBa = beritaAcaraList.filter((b) =>
          matchesStaffFilters(b.staffId, [b.kegiatan, b.keterangan, b.staffNama, b.tanggal])
        );
        return (
          <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#1F2937] inline-flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#093275]" />
                  Berita Acara Pegawai
                </h3>
                <p className="text-xs text-[#6B7280]">
                  Catatan resmi pemanggilan pegawai seperti SP 1, perpanjangan kontrak kerja, pemecatan, atau berita acara lainnya.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setBaModal({
                    isNew: true,
                    staffId: activeStaff[0]?.id || '',
                    tanggal: now.isoDate,
                    kegiatan: '',
                    keterangan: '',
                    berkasUrl: '',
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto"
              >
                <Plus className="w-4 h-4" />
                Tambah Berita Acara
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="relative sm:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Cari nama pegawai, kegiatan (SP 1, Kontrak, dll)..."
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <select
                value={filterStaffId}
                onChange={(e) => setFilterStaffId(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-300"
              >
                <option value="ALL">Semua Pegawai</option>
                {activeStaff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.namaLengkap}
                  </option>
                ))}
              </select>
            </div>

            {filteredBa.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#6B7280] bg-slate-50 rounded-xl border border-slate-200">
                Belum ada catatan Berita Acara yang sesuai filter.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#093275] text-white">
                    <tr>
                      <th className="py-2.5 px-3 w-12 text-center">No</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Tgl</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Pegawai</th>
                      <th className="py-2.5 px-3">Kegiatan</th>
                      <th className="py-2.5 px-3 whitespace-nowrap text-center">Berkas</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">TTD Pegawai</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredBa.map((b, idx) => {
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
                            <p className="font-bold text-[#1F2937]">{b.staffNama}</p>
                            {b.staffJabatan && <p className="text-[11px] text-[#6B7280]">{b.staffJabatan}</p>}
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
                                    title: `Berkas Berita Acara — ${b.kegiatan} (${b.staffNama}, ${formatTanggalID(b.tanggal)})`,
                                    url: safeUrl,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-[#093275] hover:bg-blue-100 font-semibold text-[11px]"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                Lihat Berkas
                              </button>
                            ) : (
                              <span className="text-[#9CA3AF]">-</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {b.isSigned ? (
                              <div className="space-y-1">
                                <span className={`inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass('Sudah TTD')}`}>
                                  Sudah TTD
                                </span>
                                {b.signedAt && (
                                  <p className="text-[10px] text-[#6B7280] font-mono-tabular">{b.signedAt}</p>
                                )}
                                {b.signatureDataUrl && (
                                  <button
                                    type="button"
                                    onClick={() => setBaSigInspect(b)}
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#093275] hover:underline"
                                  >
                                    <PenTool className="w-3 h-3" />
                                    Lihat TTD
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className={`inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass('Belum TTD')}`}>
                                Belum TTD
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setBaModal({ ...b, isNew: false })}
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100"
                                title="Edit Berita Acara"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDelete({
                                    label: `Hapus Berita Acara "${b.kegiatan}" untuk ${b.staffNama}?`,
                                    onConfirm: async () => {
                                      await deleteBeritaAcara(b.id);
                                      onFeedback('ok', 'Berita Acara dihapus.');
                                      await loadData();
                                    },
                                  })
                                }
                                className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                                title="Hapus Berita Acara"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })()}

      {/* SUBTAB IZIN KELUAR MA'HAD */}
      {subtab === 'izin_keluar' && (() => {
        const izkYears = Array.from(
          new Set([
            now.year,
            ...izinKeluarLogs.map((l) => Number(l.tanggal.slice(0, 4))).filter((y) => Number.isFinite(y) && y > 2000),
          ])
        ).sort((a, b) => b - a);

        const filteredIzk = izinKeluarLogs.filter((l) => {
          if (filterStaffId !== 'ALL' && l.staffId !== filterStaffId) return false;
          if (filterIzkYear > 0 && Number(l.tanggal.slice(0, 4)) !== filterIzkYear) return false;
          if (filterIzkMonth > 0 && Number(l.tanggal.slice(5, 7)) !== filterIzkMonth) return false;
          if (searchText.trim()) {
            const q = searchText.trim().toLowerCase();
            const hay = `${l.staffNama} ${l.staffJabatan} ${l.keperluan} ${l.pelimpahanTugas}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        const formatDurasiMenit = (menit: number) => {
          const h = Math.floor(menit / 60);
          const m = menit % 60;
          if (h > 0 && m > 0) return `${h} jam ${m} menit`;
          if (h > 0) return `${h} jam`;
          return `${m} menit`;
        };

        return (
          <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#1F2937]">Rekap Laporan Izin Keluar Ma&apos;had Pegawai</h3>
                <p className="text-xs text-[#6B7280]">
                  Catatan izin keluar sementara selama jam kerja beserta durasi dan pelimpahan tugas ({filteredIzk.length} laporan).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Cari pegawai, keperluan, pelimpahan..."
                    className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300"
                  />
                </div>
                <select
                  value={filterStaffId}
                  onChange={(e) => setFilterStaffId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300"
                >
                  <option value="ALL">Semua Pegawai</option>
                  {activeStaff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.namaLengkap}
                    </option>
                  ))}
                </select>
                <select
                  value={filterIzkMonth}
                  onChange={(e) => setFilterIzkMonth(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300"
                >
                  <option value={0}>Semua Bulan</option>
                  {NAMA_BULAN.map((nb, idx) => (
                    <option key={nb} value={idx + 1}>
                      {nb}
                    </option>
                  ))}
                </select>
                <select
                  value={filterIzkYear}
                  onChange={(e) => setFilterIzkYear(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300"
                >
                  <option value={0}>Semua Tahun</option>
                  {izkYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredIzk.length === 0 ? (
              <p className="text-xs text-[#6B7280] py-8 text-center">
                Belum ada laporan Izin Keluar Ma&apos;had yang sesuai filter.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-[#093275] text-white">
                    <tr>
                      <th className="py-2.5 px-3 w-10 text-center">No</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Tanggal</th>
                      <th className="py-2.5 px-3">Pegawai</th>
                      <th className="py-2.5 px-3">Keperluan Keluar Ma&apos;had</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Durasi Keluar</th>
                      <th className="py-2.5 px-3">Pelimpahan Tugas</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Waktu Lapor</th>
                      <th className="py-2.5 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredIzk.map((item, idx) => (
                      <tr key={item.id} className="hover:bg-slate-50 align-top">
                        <td className="py-2.5 px-3 text-center font-mono-tabular text-[#6B7280]">{idx + 1}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-semibold text-[#1F2937]">
                          {formatTanggalID(item.tanggal)}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-[#1F2937]">{item.staffNama}</div>
                          {item.staffJabatan && (
                            <div className="text-[11px] text-[#6B7280]">{item.staffJabatan}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[#1F2937] whitespace-pre-wrap max-w-xs">{item.keperluan}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-bold text-[#093275] font-mono-tabular">
                            {item.jamMulai} – {item.jamSelesai} WIB
                          </div>
                          <div className="text-[11px] text-[#4B5563]">
                            ({formatDurasiMenit(item.durasiMenit)})
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[#374151] whitespace-pre-wrap max-w-xs">{item.pelimpahanTugas}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-[11px] text-[#6B7280] font-mono-tabular">
                          {item.createdAt ? item.createdAt.slice(0, 16).replace('T', ' ') : '-'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                label: `Hapus laporan Izin Keluar "${item.staffNama}" (${formatTanggalID(item.tanggal)})?`,
                                onConfirm: async () => {
                                  await deleteIzinKeluar(item.id);
                                  onFeedback('ok', 'Laporan izin keluar dihapus.');
                                  await loadData();
                                },
                              })
                            }
                            className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                            title="Hapus laporan"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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

      {/* ==================== MODALS ==================== */}

      {/* Period Modal */}
      {periodModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-[#093275] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-bold text-sm">{periodModal.isNew ? 'Buat Periode Pengisian Kinerja' : 'Edit Periode Pengisian'}</h3>
              <button type="button" onClick={() => setPeriodModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSavePeriodSubmit} className="p-5 space-y-3 overflow-y-auto text-xs">
              <div>
                <label className="block font-bold mb-1">Nama Periode *</label>
                <input
                  type="text"
                  required
                  placeholder="Misal: Pengisian Kinerja Januari 2027"
                  value={periodModal.namaPeriode || ''}
                  onChange={(e) => setPeriodModal({ ...periodModal, namaPeriode: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Modul yang Dibuka *</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['kpi', 'program_kerja', 'lpj'] as KinerjaPeriodModule[]).map((m) => {
                    const checked = (periodModal.modul || []).includes(m);
                    return (
                      <label key={m} className="flex items-center gap-2 p-2 rounded-xl border border-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const cur = new Set(periodModal.modul || []);
                            if (e.target.checked) cur.add(m);
                            else cur.delete(m);
                            setPeriodModal({ ...periodModal, modul: Array.from(cur) });
                          }}
                        />
                        <span className="font-semibold uppercase">{m.replace('_', ' ')}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-2.5">
                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-2">
                  <label className="block font-bold text-emerald-900">Tanggal &amp; Jam Dibuka (Mulai) *</label>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="block text-[10px] text-[#6B7280] mb-1">Pilih Tanggal Dibuka</span>
                      <input
                        type="date"
                        required
                        value={periodModal.tanggalMulai || ''}
                        onChange={(e) => setPeriodModal({ ...periodModal, tanggalMulai: e.target.value })}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#6B7280] mb-1">Pilih Jam Dibuka (WIB)</span>
                      <select
                        value={periodModal.jamMulai || '00:00'}
                        onChange={(e) => setPeriodModal({ ...periodModal, jamMulai: e.target.value })}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white font-mono-tabular"
                      >
                        {getTimeOptionsWithValue(periodModal.jamMulai || '00:00').map((t) => (
                          <option key={`start_${t}`} value={t}>
                            {t} WIB
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <label className="block font-bold text-[#1F2937]">Tanggal &amp; Jam Ditutup (Batas Akhir) *</label>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="block text-[10px] text-[#6B7280] mb-1">Pilih Tanggal Ditutup</span>
                      <input
                        type="date"
                        required
                        value={periodModal.tanggalAkhir || ''}
                        onChange={(e) => setPeriodModal({ ...periodModal, tanggalAkhir: e.target.value })}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#6B7280] mb-1">Pilih Jam Ditutup (WIB)</span>
                      <select
                        value={periodModal.batasWaktuJam || '23:59'}
                        onChange={(e) => setPeriodModal({ ...periodModal, batasWaktuJam: e.target.value })}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white font-mono-tabular"
                      >
                        {getTimeOptionsWithValue(periodModal.batasWaktuJam || '23:59').map((t) => (
                          <option key={`end_${t}`} value={t}>
                            {t} WIB
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {periodModal.tanggalMulai && periodModal.tanggalAkhir && (
                  <p className="text-[11px] font-semibold text-[#093275] bg-blue-50 border border-blue-200 px-3 py-2 rounded-xl">
                    Jadwal: Dibuka {formatTanggalID(periodModal.tanggalMulai)} pukul {periodModal.jamMulai || '00:00'} WIB s/d {formatTanggalID(periodModal.tanggalAkhir)} pukul {periodModal.batasWaktuJam || '23:59'} WIB
                  </p>
                )}
              </div>
              <div>
                <label className="block font-bold mb-1">Status Pengisian</label>
                <select
                  value={periodModal.statusOverride || 'AUTO'}
                  onChange={(e) => setPeriodModal({ ...periodModal, statusOverride: e.target.value as KinerjaPeriod['statusOverride'] })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                >
                  <option value="AUTO">Otomatis sesuai tanggal</option>
                  <option value="DIBUKA">Paksa Dibuka</option>
                  <option value="DITUTUP">Tutup Periode</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Keterangan</label>
                <textarea
                  rows={2}
                  value={periodModal.keterangan || ''}
                  onChange={(e) => setPeriodModal({ ...periodModal, keterangan: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPeriodModal(null)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold">
                  Batal
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold">
                  {saving ? 'Menyimpan...' : 'Simpan Periode'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reopen Period For Staff Modal */}
      {reopenPeriodTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 short-landscape:p-2 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden text-xs">
            <div className="bg-[#093275] text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-sm">Buka Kembali Akses Pegawai</h3>
              <button type="button" onClick={() => setReopenPeriodTarget(null)}><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 short-landscape:p-4 space-y-3 overflow-y-auto">
              <p className="text-[#4B5563]">
                Periode: <strong>{reopenPeriodTarget.namaPeriode}</strong>. Pilih pegawai untuk membuka atau menutup akses khusus pengisian:
              </p>
              <select
                value={reopenStaffId}
                onChange={(e) => setReopenStaffId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              >
                {activeStaff.map((s) => (
                  <option key={s.id} value={s.id}>{s.namaLengkap}</option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      await reopenKinerjaPeriodForStaff(reopenPeriodTarget.id, reopenStaffId, false);
                      onFeedback('ok', 'Akses khusus pegawai ditutup.');
                      setReopenPeriodTarget(null);
                      await loadData();
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="px-3 py-2 rounded-xl border border-red-200 text-red-700 font-semibold"
                >
                  Tutup Akses Khusus
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      await reopenKinerjaPeriodForStaff(reopenPeriodTarget.id, reopenStaffId, true);
                      onFeedback('ok', 'Periode dibuka kembali untuk pegawai terpilih.');
                      setReopenPeriodTarget(null);
                      await loadData();
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-emerald-600 text-white font-bold"
                >
                  Buka Ulang Akses
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Kontrol Kerja Template Modal */}
      {tplModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div
            className={`bg-white rounded-2xl shadow-xl border border-slate-200 w-full ${
              tplModal.templateMode === 'table' ? 'max-w-5xl' : 'max-w-3xl'
            } max-h-[90vh] flex flex-col overflow-hidden transition-all`}
          >
            <div className="bg-[#093275] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-bold text-sm">{tplModal.isNew ? 'Buat Kontrol Kerja Baru' : 'Edit Kontrol Kerja'}</h3>
              <button type="button" onClick={() => setTplModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveTemplateSubmit} className="p-5 space-y-3 overflow-y-auto text-xs">
              <div>
                <label className="block font-bold mb-1">Nama Kontrol Kerja *</label>
                <input
                  type="text"
                  required
                  placeholder="Misal: Kontrol Kebersihan Asrama"
                  value={tplModal.nama}
                  onChange={(e) => setTplModal({ ...tplModal, nama: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Deskripsi / Petunjuk Pekerjaan</label>
                <textarea
                  rows={2}
                  value={tplModal.deskripsi}
                  onChange={(e) => setTplModal({ ...tplModal, deskripsi: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              {/* Pemilih Mode Form Kontrol Kerja */}
              <div className="space-y-1.5">
                <label className="block font-bold">Model Form Isian Kontrol Kerja *</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTplModal({ ...tplModal, templateMode: 'standard' })}
                    className={`p-2.5 rounded-xl border text-left transition-colors ${
                      tplModal.templateMode === 'standard'
                        ? 'bg-blue-50 border-[#093275] ring-1 ring-[#093275]'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <p className="font-bold text-[#093275] text-xs">Daftar Kegiatan &amp; Jenis</p>
                    <p className="text-[10px] text-[#6B7280] mt-0.5">
                      Format checklist kegiatan standar, sub-rincian, atau kuantitas maks.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      let nextCols = tplModal.tableColumns;
                      let nextRows = tplModal.tableRows;
                      const firstLabelCol = nextCols.find((c) => c.type === 'label') || nextCols[0];
                      const tableIsBlank = nextRows.every((r) =>
                        Object.values(r.cells || {}).every((v) => !String(v || '').trim())
                      );
                      const filledStandard = tplModal.checklistRows.filter((r) => r.kegiatan.trim());
                      if (tableIsBlank && firstLabelCol && filledStandard.length > 0) {
                        nextRows = filledStandard.map((r, rIdx) => ({
                          id: makeTableRowId(rIdx + 1),
                          cells: { [firstLabelCol.id]: r.kegiatan.trim() },
                        }));
                      }
                      setTplModal({
                        ...tplModal,
                        templateMode: 'table',
                        tableColumns: nextCols,
                        tableRows: nextRows,
                      });
                    }}
                    className={`p-2.5 rounded-xl border text-left transition-colors ${
                      tplModal.templateMode === 'table'
                        ? 'bg-blue-50 border-[#093275] ring-1 ring-[#093275]'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <FileSpreadsheet className="w-3.5 h-3.5 text-[#093275]" />
                      <p className="font-bold text-[#093275] text-xs">Mode Tabel Sendiri (Seperti Excel)</p>
                    </div>
                    <p className="text-[10px] text-[#6B7280] mt-0.5">
                      Kolom &amp; baris bebas ditambah/dikurangi, nomor kiri otomatis, tipe isian fleksibel (teks, centang, rating, skala, angka, dsb).
                    </p>
                  </button>
                </div>
              </div>

              {tplModal.templateMode === 'table' ? (
                <div className="space-y-2">
                  <label className="block font-bold">Desain Tabel Kontrol Kerja (Mode Excel) *</label>
                  <KontrolTableBuilder
                    columns={tplModal.tableColumns}
                    rows={tplModal.tableRows}
                    staffOptions={activeStaff.map((s) => s.namaLengkap).filter(Boolean).sort((a, b) => a.localeCompare(b, 'id'))}
                    onChange={(nextColumns, nextRows) =>
                      setTplModal({ ...tplModal, tableColumns: nextColumns, tableRows: nextRows })
                    }
                  />
                </div>
              ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block font-bold">Daftar Kegiatan &amp; Jenis Isian (Checklist / Kuantitas) *</label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const nextRows = [
                          {
                            mode: 'boolean' as KontrolChecklistMode,
                            kegiatan: '',
                            positifLabel: DEFAULT_CHECKLIST_POSITIF,
                            negatifLabel: DEFAULT_CHECKLIST_NEGATIF,
                            maxQuantity: 30,
                            satuan: 'santri',
                            linkUrl: '',
                            subItems: [],
                          },
                          ...tplModal.checklistRows,
                        ];
                        setTplModal({ ...tplModal, checklistRows: nextRows });
                        setTimeout(() => checklistInputRefs.current[0]?.focus(), 30);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[#374151] font-bold text-[11px] hover:bg-slate-100"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Sisipkan di Awal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const insertIdx = tplModal.checklistRows.length;
                        setTplModal({
                          ...tplModal,
                          checklistRows: [
                            ...tplModal.checklistRows,
                            {
                              mode: 'boolean',
                              kegiatan: '',
                              positifLabel: DEFAULT_CHECKLIST_POSITIF,
                              negatifLabel: DEFAULT_CHECKLIST_NEGATIF,
                              maxQuantity: 30,
                              satuan: 'santri',
                              linkUrl: '',
                              subItems: [],
                            },
                          ],
                        });
                        setTimeout(() => checklistInputRefs.current[insertIdx]?.focus(), 30);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[#093275] font-bold text-[11px] hover:bg-blue-100"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah Baris
                    </button>
                  </div>
                </div>
                <div className="border border-slate-300 rounded-xl overflow-hidden">
                  <div className="hidden sm:grid grid-cols-[42px_1.25fr_1.25fr_118px] bg-[#093275] text-white text-[11px] font-bold border-b border-slate-300 divide-x divide-[#1E4B94]">
                    <span className="text-center py-2 px-2">No</span>
                    <span className="py-2 px-2.5">Kegiatan &amp; Sub-Rincian</span>
                    <span className="py-2 px-2.5">Pengaturan Isian (Checklist / Kuantitas)</span>
                    <span className="text-center py-2 px-2">Aksi</span>
                  </div>
                  <div className="divide-y divide-slate-300 max-h-96 overflow-y-auto bg-white">
                    {tplModal.checklistRows.map((row, idx) => (
                      <div
                        key={idx}
                        className={`grid grid-cols-1 sm:grid-cols-[42px_1.25fr_1.25fr_118px] items-stretch sm:divide-x sm:divide-slate-300 ${
                          idx % 2 === 0 ? 'bg-white' : 'bg-slate-100'
                        }`}
                      >
                        <div className="hidden sm:flex items-start justify-center font-mono-tabular text-[#4B5563] font-semibold py-2.5 px-2">
                          {idx + 1}
                        </div>
                        <div className="p-2.5 space-y-2">
                          <input
                            ref={(el) => {
                              checklistInputRefs.current[idx] = el;
                            }}
                            type="text"
                            required={idx === 0}
                            placeholder={`Kegiatan ${idx + 1} (misal: Kebersihan Gedung)`}
                            value={row.kegiatan}
                            onChange={(e) => {
                              const next = [...tplModal.checklistRows];
                              next[idx] = { ...next[idx], kegiatan: e.target.value };
                              setTplModal({ ...tplModal, checklistRows: next });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const next = [...tplModal.checklistRows];
                                next.splice(idx + 1, 0, {
                                  mode: row.mode,
                                  kegiatan: '',
                                  positifLabel: row.positifLabel || DEFAULT_CHECKLIST_POSITIF,
                                  negatifLabel: row.negatifLabel || DEFAULT_CHECKLIST_NEGATIF,
                                  maxQuantity: row.maxQuantity || 30,
                                  satuan: row.satuan || 'santri',
                                  linkUrl: '',
                                  subItems: [],
                                });
                                setTplModal({ ...tplModal, checklistRows: next });
                                setTimeout(() => checklistInputRefs.current[idx + 1]?.focus(), 30);
                              }
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium"
                          />

                          {/* Sub-rincian kotak-kotak */}
                          <div className="space-y-1.5">
                            {row.subItems.map((sub, sIdx) => (
                              <div
                                key={sIdx}
                                className="rounded-lg border border-slate-300 bg-white p-2 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                              >
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10px] font-bold text-[#093275] shrink-0">
                                    Rincian {sIdx + 1}:
                                  </span>
                                  <input
                                    type="text"
                                    value={sub.label}
                                    onChange={(e) => {
                                      const next = [...tplModal.checklistRows];
                                      const nextSubs = [...next[idx].subItems];
                                      nextSubs[sIdx] = { ...nextSubs[sIdx], label: e.target.value };
                                      next[idx] = { ...next[idx], subItems: nextSubs };
                                      setTplModal({ ...tplModal, checklistRows: next });
                                    }}
                                    placeholder="Misal: Lantai 1, Dapur, Teras..."
                                    className="w-full px-2 py-1 rounded-md border border-slate-200 text-[11px]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = [...tplModal.checklistRows];
                                      next[idx] = {
                                        ...next[idx],
                                        subItems: next[idx].subItems.filter((_, k) => k !== sIdx),
                                      };
                                      setTplModal({ ...tplModal, checklistRows: next });
                                    }}
                                    className="p-1 rounded text-red-500 hover:bg-red-50 shrink-0"
                                    title="Hapus sub-rincian"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                const next = [...tplModal.checklistRows];
                                next[idx] = {
                                  ...next[idx],
                                  subItems: [...next[idx].subItems, { label: '', linkUrl: '' }],
                                };
                                setTplModal({ ...tplModal, checklistRows: next });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-dashed border-blue-300 bg-blue-50/60 text-[#093275] text-[10px] font-bold hover:bg-blue-100"
                            >
                              <Plus className="w-3 h-3" />
                              Tambah Sub-Rincian (Lantai 1, Dapur, Teras, dll.)
                            </button>
                          </div>
                        </div>
                        <div className="p-2.5 space-y-1.5">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                const next = [...tplModal.checklistRows];
                                next[idx] = { ...next[idx], mode: 'boolean' };
                                setTplModal({ ...tplModal, checklistRows: next });
                              }}
                              className={`px-2 py-1 rounded-md text-[10px] font-bold border transition-colors ${
                                row.mode === 'boolean'
                                  ? 'bg-[#093275] text-white border-[#093275]'
                                  : 'bg-slate-50 text-[#4B5563] border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              Checklist
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const next = [...tplModal.checklistRows];
                                next[idx] = {
                                  ...next[idx],
                                  mode: 'quantity',
                                  maxQuantity: next[idx].maxQuantity > 0 ? next[idx].maxQuantity : 29,
                                  satuan: next[idx].satuan || 'santri',
                                };
                                setTplModal({ ...tplModal, checklistRows: next });
                              }}
                              className={`px-2 py-1 rounded-md text-[10px] font-bold border transition-colors ${
                                row.mode === 'quantity'
                                  ? 'bg-[#093275] text-white border-[#093275]'
                                  : 'bg-slate-50 text-[#4B5563] border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              Kuantitas (Angka/Maks)
                            </button>
                          </div>

                          {row.mode === 'quantity' ? (
                            <div className="flex items-center gap-1.5">
                              <div className="flex items-center gap-1 w-1/2">
                                <span className="text-[10px] font-bold text-[#4B5563] shrink-0">Maks:</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={100000}
                                  value={row.maxQuantity || ''}
                                  onChange={(e) => {
                                    const next = [...tplModal.checklistRows];
                                    const v = Math.max(1, Math.min(100000, Math.round(Number(e.target.value) || 1)));
                                    next[idx] = { ...next[idx], maxQuantity: v };
                                    setTplModal({ ...tplModal, checklistRows: next });
                                  }}
                                  placeholder="29"
                                  className="w-full px-2 py-1 rounded-lg border border-blue-200 bg-blue-50/70 text-[#093275] font-bold text-[11px] text-center"
                                />
                              </div>
                              <input
                                type="text"
                                value={row.satuan}
                                onChange={(e) => {
                                  const next = [...tplModal.checklistRows];
                                  next[idx] = { ...next[idx], satuan: e.target.value };
                                  setTplModal({ ...tplModal, checklistRows: next });
                                }}
                                placeholder="Satuan (mis. santri)"
                                className="w-1/2 px-2 py-1 rounded-lg border border-slate-300 text-[11px]"
                              />
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={row.positifLabel}
                                onChange={(e) => {
                                  const next = [...tplModal.checklistRows];
                                  next[idx] = { ...next[idx], positifLabel: e.target.value };
                                  setTplModal({ ...tplModal, checklistRows: next });
                                }}
                                placeholder="Terlaksana"
                                className="w-1/2 px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50/70 text-emerald-900 font-semibold text-[11px] text-center"
                              />
                              <span className="text-slate-400 font-bold">|</span>
                              <input
                                type="text"
                                value={row.negatifLabel}
                                onChange={(e) => {
                                  const next = [...tplModal.checklistRows];
                                  next[idx] = { ...next[idx], negatifLabel: e.target.value };
                                  setTplModal({ ...tplModal, checklistRows: next });
                                }}
                                placeholder="Tidak Terlaksana"
                                className="w-1/2 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50/70 text-rose-900 font-semibold text-[11px] text-center"
                              />
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-end sm:justify-center gap-1 p-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...tplModal.checklistRows];
                              next.splice(idx + 1, 0, {
                                mode: 'boolean',
                                kegiatan: '',
                                positifLabel: DEFAULT_CHECKLIST_POSITIF,
                                negatifLabel: DEFAULT_CHECKLIST_NEGATIF,
                                maxQuantity: 30,
                                satuan: 'santri',
                                linkUrl: '',
                                subItems: [],
                              });
                              setTplModal({ ...tplModal, checklistRows: next });
                              setTimeout(() => checklistInputRefs.current[idx + 1]?.focus(), 30);
                            }}
                            className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded-lg border border-blue-200 bg-blue-50 text-[#093275] hover:bg-blue-100 text-[10px] font-bold"
                            title="Sisipkan kegiatan baru tepat di bawah baris ini"
                          >
                            <Plus className="w-3 h-3" />
                            Sisip
                          </button>
                          <button
                            type="button"
                            disabled={tplModal.checklistRows.length <= 1}
                            onClick={() => {
                              if (tplModal.checklistRows.length <= 1) return;
                              setTplModal({
                                ...tplModal,
                                checklistRows: tplModal.checklistRows.filter((_, rIdx) => rIdx !== idx),
                              });
                            }}
                            className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 disabled:opacity-30"
                            title="Hapus baris"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...tplModal.checklistRows];
                              next.splice(idx + 1, 0, {
                                ...row,
                                subItems: row.subItems.map((s) => ({ ...s })),
                              });
                              setTplModal({ ...tplModal, checklistRows: next });
                              setTimeout(() => checklistInputRefs.current[idx + 1]?.focus(), 30);
                            }}
                            className="p-1.5 rounded-lg text-[#093275] hover:bg-blue-50"
                            title="Duplikat baris"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <p className="text-[11px] text-[#6B7280]">
                  Anda bisa menambahkan <strong>Sub-Rincian</strong> (mis. Lantai 1, Dapur, Teras) dan <strong>Link Google Drive</strong> agar langsung tampil di aplikasi.
                </p>
              </div>
              )}
              <div>
                <label className="block font-bold mb-1">Pegawai Penanggung Jawab *</label>
                <div className="max-h-32 overflow-y-auto border border-slate-200 rounded-xl p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {activeStaff
                    .filter((s) => s.jenisPegawai !== 'Pegawai Freelance' || tplModal.assignedStaffIds.includes(s.id))
                    .map((s) => {
                    const checked = tplModal.assignedStaffIds.includes(s.id);
                    return (
                      <label key={s.id} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = new Set(tplModal.assignedStaffIds);
                            if (e.target.checked) next.add(s.id);
                            else next.delete(s.id);
                            const nextAssigned = Array.from(next);
                            const nextKpiId = nextAssigned.map((sid) => tplModal.kpiIdByStaff[sid]).find(Boolean) || '';
                            setTplModal({ ...tplModal, assignedStaffIds: nextAssigned, kpiId: nextKpiId });
                          }}
                        />
                        <span className="truncate">{s.namaLengkap}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block font-bold mb-1">Frekuensi</label>
                  <select
                    value={tplModal.frekuensi}
                    onChange={(e) => {
                      const nextFreq = e.target.value as KontrolKerjaFrekuensi;
                      const parsed = parseKontrolScheduleTokens(tplModal.hariPelaksanaan);
                      let nextTokens = tplModal.hariPelaksanaan;
                      if (nextFreq === 'Pekanan' || nextFreq === 'Beberapa Kali Sepekan' || nextFreq === 'Dua Pekanan') {
                        const days = parsed.days.length > 0 ? parsed.days : (['senin'] as DayKey[]);
                        nextTokens = buildKontrolScheduleTokens({ days, weeks: [], doms: [], months: [] });
                      } else if (nextFreq === 'Bulanan') {
                        const weeks = parsed.weeks.length > 0 ? parsed.weeks : parsed.doms.length > 0 ? [] : ['1'];
                        nextTokens = buildKontrolScheduleTokens({
                          days: parsed.doms.length > 0 ? [] : parsed.days,
                          weeks,
                          doms: parsed.doms,
                          months: [],
                        });
                      } else if (nextFreq === 'Triwulan' || nextFreq === 'Semester' || nextFreq === 'Tahunan') {
                        const defaultMonths =
                          nextFreq === 'Triwulan' ? [1, 4, 7, 10] : nextFreq === 'Semester' ? [1, 7] : [1];
                        const months = parsed.months.length > 0 ? parsed.months : defaultMonths;
                        const weeks = parsed.weeks.length > 0 || parsed.doms.length > 0 ? parsed.weeks : ['1'];
                        nextTokens = buildKontrolScheduleTokens({
                          days: parsed.days,
                          weeks,
                          doms: parsed.doms,
                          months,
                        });
                      } else {
                        nextTokens = buildKontrolScheduleTokens({
                          days: parsed.days,
                          weeks: [],
                          doms: [],
                          months: [],
                        });
                      }
                      setTplModal({ ...tplModal, frekuensi: nextFreq, hariPelaksanaan: nextTokens });
                    }}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="Harian">Setiap hari (Harian)</option>
                    <option value="Pekanan">Ulangi setiap minggu (Pilih hari, bisa &gt; 1)</option>
                    <option value="Beberapa Kali Sepekan">Beberapa kali dalam sepekan</option>
                    <option value="Dua Pekanan">Ulangi setiap 2 pekan sekali</option>
                    <option value="Bulanan">Ulangi setiap bulan (Pekan ke- / Tanggal)</option>
                    <option value="Triwulan">Ulangi setiap 3 bulan (Triwulan)</option>
                    <option value="Semester">Ulangi setiap 6 bulan (Semester)</option>
                    <option value="Tahunan">Ulangi setiap tahun (Tahunan)</option>
                    <option value="Periode Khusus">Periode khusus (Rentang tanggal)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Jam Mulai</label>
                  <input
                    type="time"
                    value={tplModal.jamMulai}
                    onChange={(e) => setTplModal({ ...tplModal, jamMulai: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Batas Akhir Jam</label>
                  <input
                    type="time"
                    value={tplModal.jamAkhir}
                    onChange={(e) => setTplModal({ ...tplModal, jamAkhir: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              {/* Detailed Frequency Scheduler */}
              {(() => {
                const parsed = parseKontrolScheduleTokens(tplModal.hariPelaksanaan);
                const updateParsed = (patch: Partial<typeof parsed>) => {
                  const next = { ...parsed, ...patch };
                  setTplModal({
                    ...tplModal,
                    hariPelaksanaan: buildKontrolScheduleTokens(next),
                  });
                };
                const toggleDay = (d: DayKey) => {
                  const nextDays = parsed.days.includes(d)
                    ? parsed.days.filter((x) => x !== d)
                    : [...parsed.days, d];
                  updateParsed({ days: nextDays });
                };
                const toggleWeek = (w: string) => {
                  const nextWeeks = parsed.weeks.includes(w)
                    ? parsed.weeks.filter((x) => x !== w)
                    : [...parsed.weeks, w];
                  updateParsed({ weeks: nextWeeks, doms: [] });
                };
                const toggleDom = (dom: number) => {
                  const nextDoms = parsed.doms.includes(dom)
                    ? parsed.doms.filter((x) => x !== dom)
                    : [...parsed.doms, dom];
                  updateParsed({ doms: nextDoms, weeks: [], days: [] });
                };
                const toggleMonth = (m: number) => {
                  const nextMonths = parsed.months.includes(m)
                    ? parsed.months.filter((x) => x !== m)
                    : [...parsed.months, m];
                  updateParsed({ months: nextMonths });
                };
                const isMonthlyType =
                  tplModal.frekuensi === 'Bulanan' ||
                  tplModal.frekuensi === 'Triwulan' ||
                  tplModal.frekuensi === 'Semester' ||
                  tplModal.frekuensi === 'Tahunan';
                const monthlyUseDom = parsed.doms.length > 0;

                return (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#093275]">Pengaturan Jadwal Frekuensi</span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-blue-100 text-[#093275]">
                        {formatKontrolScheduleSummary(tplModal)}
                      </span>
                    </div>

                    {tplModal.frekuensi === 'Periode Khusus' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block font-semibold text-[11px] mb-1">Tanggal Mulai Khusus *</label>
                          <input
                            type="date"
                            value={tplModal.tanggalKhususMulai}
                            onChange={(e) => setTplModal({ ...tplModal, tanggalKhususMulai: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-[11px] mb-1">Tanggal Selesai Khusus *</label>
                          <input
                            type="date"
                            value={tplModal.tanggalKhususAkhir}
                            onChange={(e) => setTplModal({ ...tplModal, tanggalKhususAkhir: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                      </div>
                    )}

                    {(tplModal.frekuensi === 'Triwulan' ||
                      tplModal.frekuensi === 'Semester' ||
                      tplModal.frekuensi === 'Tahunan') && (
                      <div className="space-y-1">
                        <p className="font-semibold text-[11px] text-[#374151]">
                          Pilih Bulan Pelaksanaan (bisa lebih dari 1 bulan):
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {NAMA_BULAN.map((namaBln, idx) => {
                            const mNum = idx + 1;
                            const active = parsed.months.includes(mNum);
                            return (
                              <button
                                key={mNum}
                                type="button"
                                onClick={() => toggleMonth(mNum)}
                                className={`px-2 py-1 rounded-lg border text-[10px] font-semibold transition-colors ${
                                  active
                                    ? 'bg-[#093275] text-white border-[#093275]'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {namaBln.slice(0, 3)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {isMonthlyType && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateParsed({ doms: [], weeks: parsed.weeks.length > 0 ? parsed.weeks : ['1'] })}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                              !monthlyUseDom
                                ? 'bg-[#093275] text-white border-[#093275]'
                                : 'bg-white text-slate-700 border-slate-200'
                            }`}
                          >
                            Berdasarkan Pekan ke- &amp; Hari
                          </button>
                          <button
                            type="button"
                            onClick={() => updateParsed({ weeks: [], days: [], doms: parsed.doms.length > 0 ? parsed.doms : [1] })}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                              monthlyUseDom
                                ? 'bg-[#093275] text-white border-[#093275]'
                                : 'bg-white text-slate-700 border-slate-200'
                            }`}
                          >
                            Berdasarkan Tanggal (1–31)
                          </button>
                        </div>

                        {!monthlyUseDom ? (
                          <div className="space-y-1.5">
                            <p className="font-semibold text-[11px] text-[#374151]">
                              Ulangi pada Pekan ke- (bisa pilih lebih dari 1):
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {[
                                { code: '1', label: 'Pekan ke-1' },
                                { code: '2', label: 'Pekan ke-2' },
                                { code: '3', label: 'Pekan ke-3' },
                                { code: '4', label: 'Pekan ke-4' },
                                { code: 'last', label: 'Pekan Terakhir' },
                              ].map((wk) => {
                                const active = parsed.weeks.includes(wk.code);
                                return (
                                  <button
                                    key={wk.code}
                                    type="button"
                                    onClick={() => toggleWeek(wk.code)}
                                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                                      active
                                        ? 'bg-[#093275] text-white border-[#093275]'
                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    {wk.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <p className="font-semibold text-[11px] text-[#374151]">
                              Ulangi setiap Tanggal (bisa pilih lebih dari 1):
                            </p>
                            <div className="grid grid-cols-7 sm:grid-cols-11 gap-1">
                              {Array.from({ length: 31 }, (_, i) => i + 1).map((dom) => {
                                const active = parsed.doms.includes(dom);
                                return (
                                  <button
                                    key={dom}
                                    type="button"
                                    onClick={() => toggleDom(dom)}
                                    className={`py-1 rounded-lg border text-[10px] font-bold tabular-nums ${
                                      active
                                        ? 'bg-[#093275] text-white border-[#093275]'
                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    {dom}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {(!isMonthlyType || !monthlyUseDom) && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-[11px] text-[#374151]">
                            {tplModal.frekuensi === 'Harian' || tplModal.frekuensi === 'Periode Khusus'
                              ? 'Berlaku pada Hari (kosongkan = semua hari):'
                              : isMonthlyType
                              ? 'Pada Hari (opsional, bisa pilih > 1 hari):'
                              : 'Ulangi setiap Hari (bisa pilih lebih dari 1 hari):'}
                          </p>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => updateParsed({ days: HARI_LIST.map((h) => h.key) })}
                              className="text-[10px] font-semibold text-[#093275] hover:underline"
                            >
                              Semua Hari
                            </button>
                            {parsed.days.length > 0 && (
                              <button
                                type="button"
                                onClick={() => updateParsed({ days: [] })}
                                className="text-[10px] font-semibold text-slate-500 hover:underline"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {HARI_LIST.map((h) => {
                            const active = parsed.days.includes(h.key);
                            return (
                              <button
                                key={h.key}
                                type="button"
                                onClick={() => toggleDay(h.key)}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                                  active
                                    ? 'bg-[#093275] text-white border-[#093275]'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {h.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tplModal.wajibCatatan}
                    onChange={(e) => setTplModal({ ...tplModal, wajibCatatan: e.target.checked })}
                  />
                  <span className="font-semibold">Wajib isi catatan</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tplModal.wajibDokumentasi}
                    onChange={(e) => setTplModal({ ...tplModal, wajibDokumentasi: e.target.checked })}
                  />
                  <span className="font-semibold">Wajib tautan dokumentasi</span>
                </label>
              </div>
              <div className="space-y-2.5">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                    <label className="block font-bold">
                      {tplModal.assignedStaffIds.length > 1
                        ? `Kaitkan dengan KPI per Penanggung Jawab (${tplModal.assignedStaffIds.length} Pegawai)`
                        : 'Kaitkan dengan KPI (Opsional)'}
                    </label>
                    {tplModal.assignedStaffIds.length > 1 && (
                      <span className="text-[10px] text-[#6B7280]">
                        Pilih KPI untuk tiap penanggung jawab, atau biarkan di luar KPI
                      </span>
                    )}
                  </div>
                  {tplModal.assignedStaffIds.length === 0 ? (
                    <select
                      value=""
                      disabled
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      <option value="">-- Pilih Pegawai Penanggung Jawab dahulu --</option>
                    </select>
                  ) : tplModal.assignedStaffIds.length === 1 ? (
                    (() => {
                      const sid = tplModal.assignedStaffIds[0];
                      const staffKpis = kpis
                        .filter((k) => k.staffId === sid)
                        .sort(compareKpiByNomor);
                      const val = tplModal.kpiIdByStaff[sid] || '';
                      return (
                        <select
                          value={val}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            const nextMap = { ...tplModal.kpiIdByStaff };
                            if (nextVal) nextMap[sid] = nextVal;
                            else delete nextMap[sid];
                            setTplModal({ ...tplModal, kpiIdByStaff: nextMap, kpiId: nextVal });
                          }}
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                        >
                          <option value="">
                            {staffKpis.length === 0
                              ? '-- Belum ada KPI (Kontrol Kerja di Luar KPI) --'
                              : '-- Di luar KPI (Tidak dikaitkan) --'}
                          </option>
                          {staffKpis.map((k) => (
                            <option key={k.id} value={k.id}>
                              {formatKpiLabel(k.namaKpi, k.nomorKpi)} · {k.periodePenilaian} ({k.staffNama})
                            </option>
                          ))}
                        </select>
                      );
                    })()
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                      {tplModal.assignedStaffIds.map((sid, idx) => {
                        const st = staffById.get(sid);
                        const staffKpis = kpis
                          .filter((k) => k.staffId === sid)
                          .sort(compareKpiByNomor);
                        const val = tplModal.kpiIdByStaff[sid] || '';
                        return (
                          <div key={sid} className="bg-white rounded-lg border border-slate-200 p-2 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[11px] text-[#093275] truncate">
                                {idx + 1}. {st?.namaLengkap || sid}
                                {st?.jabatan ? ` · ${st.jabatan}` : ''}
                              </span>
                              <span className="text-[10px] text-[#6B7280] shrink-0">
                                {staffKpis.length} KPI
                              </span>
                            </div>
                            <select
                              value={val}
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                const nextMap = { ...tplModal.kpiIdByStaff };
                                if (nextVal) nextMap[sid] = nextVal;
                                else delete nextMap[sid];
                                const nextFirst =
                                  tplModal.assignedStaffIds.map((id) => nextMap[id]).find(Boolean) || '';
                                setTplModal({ ...tplModal, kpiIdByStaff: nextMap, kpiId: nextFirst });
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                            >
                              <option value="">
                                {staffKpis.length === 0
                                  ? '-- Belum ada KPI (Kontrol Kerja di Luar KPI) --'
                                  : '-- Di luar KPI (Tidak dikaitkan) --'}
                              </option>
                              {staffKpis.map((k) => (
                                <option key={k.id} value={k.id}>
                                  {formatKpiLabel(k.namaKpi, k.nomorKpi)} · {k.periodePenilaian}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-bold mb-1">Status</label>
                  <select
                    value={tplModal.statusAktif}
                    onChange={(e) => setTplModal({ ...tplModal, statusAktif: e.target.value as 'Aktif' | 'Tidak Aktif' })}
                    className="w-full sm:w-48 px-2.5 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Tidak Aktif">Tidak Aktif</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setTplModal(null)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold">Batal</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold">
                  {saving ? 'Menyimpan...' : 'Simpan Kontrol Kerja'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* KPI Create/Edit Modal */}
      {kpiModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-[#093275] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-bold text-sm">{kpiModal.isNew ? 'Tetapkan KPI Pegawai' : 'Edit KPI Pegawai'}</h3>
              <button type="button" onClick={() => setKpiModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveKpiSubmit} className="p-5 space-y-3 overflow-y-auto text-xs">
              {kpiModal.isNew && uniqueKpiTemplates.length > 0 && (
                <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-1.5">
                  <label className="block font-bold text-[#093275]">
                    Tarik dari KPI yang Sudah Pernah Dibuat (Opsional)
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const tpl = uniqueKpiTemplates.find((t) => t.key === e.target.value);
                      if (!tpl) return;
                      setKpiModal({
                        ...kpiModal,
                        namaKpi: tpl.namaKpi,
                        sasaran: tpl.sasaran,
                        indikator: tpl.indikator,
                        targetNilai: tpl.targetNilai,
                        satuanTarget: tpl.satuanTarget,
                        bobot: tpl.bobot,
                        petunjukPengisian: tpl.petunjukPengisian,
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-blue-200 bg-white font-medium text-[#1F2937]"
                  >
                    <option value="">-- Pilih KPI sebelumnya untuk salin otomatis --</option>
                    {uniqueKpiTemplates.map((t, idx) => (
                      <option key={t.key} value={t.key}>
                        {idx + 1}. {t.namaKpi} · Target {t.targetNilai} {t.satuanTarget} ({t.bobot}%)
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-bold mb-1">Pegawai Penerima KPI *</label>
                <select
                  required
                  value={kpiModal.staffId || ''}
                  onChange={(e) => {
                    const nextStaffId = e.target.value;
                    setKpiModal({
                      ...kpiModal,
                      staffId: nextStaffId,
                      penilaiId: kpiModal.isNew
                        ? accessMap[nextStaffId]?.verifikatorId || 'ADMIN'
                        : kpiModal.penilaiId,
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                >
                  {activeStaff.map((s) => (
                    <option key={s.id} value={s.id}>{s.namaLengkap} ({s.jabatan})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Nama KPI *</label>
                <input
                  type="text"
                  required
                  value={kpiModal.namaKpi || ''}
                  onChange={(e) => setKpiModal({ ...kpiModal, namaKpi: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Sasaran *</label>
                <input
                  type="text"
                  required
                  value={kpiModal.sasaran || ''}
                  onChange={(e) => setKpiModal({ ...kpiModal, sasaran: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Indikator Keberhasilan *</label>
                <textarea
                  rows={2}
                  required
                  value={kpiModal.indikator || ''}
                  onChange={(e) => setKpiModal({ ...kpiModal, indikator: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-bold mb-1">Target *</label>
                  <input
                    type="text"
                    required
                    value={kpiModal.targetNilai || ''}
                    onChange={(e) => setKpiModal({ ...kpiModal, targetNilai: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Satuan *</label>
                  <input
                    type="text"
                    required
                    value={kpiModal.satuanTarget || ''}
                    onChange={(e) => setKpiModal({ ...kpiModal, satuanTarget: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Bobot (%) *</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={kpiModal.bobot ?? 0}
                    onChange={(e) => setKpiModal({ ...kpiModal, bobot: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Periode Penilaian *</label>
                  <input
                    type="text"
                    required
                    value={kpiModal.periodePenilaian || ''}
                    onChange={(e) => setKpiModal({ ...kpiModal, periodePenilaian: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Penilai yang Ditunjuk</label>
                  <select
                    value={kpiModal.penilaiId || 'ADMIN'}
                    onChange={(e) => setKpiModal({ ...kpiModal, penilaiId: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="ADMIN">Administrator</option>
                    {activeStaff
                      .filter((s) => s.id !== kpiModal.staffId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>{s.namaLengkap}</option>
                      ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Catatan</label>
                <textarea
                  rows={2}
                  value={kpiModal.petunjukPengisian || ''}
                  onChange={(e) => setKpiModal({ ...kpiModal, petunjukPengisian: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setKpiModal(null)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold">Batal</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold">
                  {saving ? 'Menyimpan...' : 'Simpan KPI'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* KPI Evaluation Modal */}
      {kpiEvalModal && (() => {
        const linkedTpls = kontrolTemplates.filter((t) => getTemplateKpiIds(t).includes(kpiEvalModal.kpi.id));
        const linkedTplIds = new Set(linkedTpls.map((t) => t.id));
        const linkedLogs = kontrolLogs
          .filter((l) => linkedTplIds.has(l.templateId) && l.staffId === kpiEvalModal.kpi.staffId)
          .sort((a, b) => b.tanggal.localeCompare(a.tanggal));
        const avgPct =
          linkedLogs.length > 0
            ? Math.round(linkedLogs.reduce((acc, l) => acc + (Number(l.persentase) || 0), 0) / linkedLogs.length)
            : 0;
        const doneItems = linkedLogs.reduce((acc, l) => acc + (Number(l.completedItems) || 0), 0);
        const totalItems = linkedLogs.reduce((acc, l) => acc + (Number(l.totalItems) || 0), 0);

        return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className={`bg-white rounded-2xl shadow-xl border border-slate-200 w-full ${linkedTpls.length > 0 ? 'max-w-2xl' : 'max-w-md'} max-h-[90vh] flex flex-col overflow-hidden text-xs`}>
            <div className="bg-[#093275] text-white px-5 py-3.5 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-sm">Penilaian KPI Pegawai</h3>
              <button type="button" onClick={() => setKpiEvalModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveKpiEval} className="p-5 space-y-3 overflow-y-auto">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1">
                <p className="font-bold text-[#1F2937]">{formatKpiLabel(kpiEvalModal.kpi.namaKpi, kpiEvalModal.kpi.nomorKpi)}</p>
                <p className="text-[#6B7280]">{kpiEvalModal.kpi.staffNama} · Target: {kpiEvalModal.kpi.targetNilai} {kpiEvalModal.kpi.satuanTarget} (Bobot {kpiEvalModal.kpi.bobot}%)</p>
                <p><strong>Realisasi Pegawai:</strong> {kpiEvalModal.kpi.realisasi || 'Belum diisi'}</p>
              </div>
              {linkedTpls.length > 0 && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#093275]">Kontrol Kerja Terhubung ({linkedTpls.length} form)</span>
                    <span className="px-2 py-0.5 rounded-md bg-white border border-blue-200 font-bold text-[#093275] tabular-nums">
                      {linkedLogs.length} pengisian · Rata-rata {avgPct}% ({doneItems}/{totalItems} item)
                    </span>
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {linkedTpls.map((t) => {
                      const tLogs = linkedLogs.filter((l) => l.templateId === t.id);
                      return (
                        <div key={t.id} className="bg-white rounded-lg border border-blue-100 px-2.5 py-1.5 text-[11px]">
                          <div className="font-bold text-[#1F2937] flex justify-between gap-2">
                            <span>{t.nama}</span>
                            <span className="text-[#093275]">{tLogs.length} pengisian</span>
                          </div>
                          {tLogs.slice(0, 3).map((l) => (
                            <div key={l.id} className="text-[#4B5563] mt-0.5">
                              • {formatTanggalID(l.tanggal)}: {l.completedItems}/{l.totalItems} ({l.persentase}%) · {l.status}
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              <div>
                <label className="block font-bold mb-1">Status Pencapaian *</label>
                <select
                  value={kpiEvalModal.statusPenilaian}
                  onChange={(e) => setKpiEvalModal({ ...kpiEvalModal, statusPenilaian: e.target.value as KpiStatusPenilaian })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                >
                  <option value="Belum dinilai">Belum dinilai</option>
                  <option value="Tercapai">Tercapai</option>
                  <option value="Sebagian tercapai">Sebagian tercapai</option>
                  <option value="Belum tercapai">Belum tercapai</option>
                  <option value="Perlu revisi">Perlu revisi</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Skor (0–100)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={kpiEvalModal.skor}
                  onChange={(e) => setKpiEvalModal({ ...kpiEvalModal, skor: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Catatan Evaluasi</label>
                <textarea
                  rows={2}
                  value={kpiEvalModal.catatanPenilai}
                  onChange={(e) => setKpiEvalModal({ ...kpiEvalModal, catatanPenilai: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setKpiEvalModal(null)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold">Batal</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold">
                  {saving ? 'Menyimpan...' : 'Simpan Penilaian'}
                </button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* Review Decision Modal (Program Kerja / LPJ) */}
      {reviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 short-landscape:p-2 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden text-xs">
            <div className="bg-[#093275] text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-sm">Konfirmasi Review: {reviewModal.decision}</h3>
              <button type="button" onClick={() => setReviewModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleConfirmReview} className="p-5 short-landscape:p-4 space-y-3 overflow-y-auto">
              <p className="text-[#1F2937]">Item: <strong>{reviewModal.title}</strong></p>
              <div>
                <label className="block font-bold mb-1">
                  Catatan / Alasan {reviewModal.decision === 'Disetujui' ? '(Opsional)' : '*'}
                </label>
                <textarea
                  rows={3}
                  required={reviewModal.decision !== 'Disetujui'}
                  placeholder="Tuliskan catatan pemeriksaan atau alasan revisi/penolakan..."
                  value={reviewModal.note}
                  onChange={(e) => setReviewModal({ ...reviewModal, note: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReviewModal(null)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold">Batal</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold">
                  Simpan Keputusan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pelihat Target Staff Multi-Select Modal */}
      {pelihatTargetModal && (() => {
        const q = pelihatTargetModal.search.trim().toLowerCase();
        const filteredCandidates = activeStaff.filter((cand) => {
          if (!q) return true;
          return `${cand.namaLengkap} ${cand.jabatan} ${cand.jenisPegawai}`.toLowerCase().includes(q);
        });
        const selectedSet = new Set(pelihatTargetModal.selectedIds);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden text-xs">
              <div className="bg-[#093275] text-white px-5 py-3.5 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-sm inline-flex items-center gap-1.5">
                    <Eye className="w-4 h-4" />
                    Pilih Pegawai yang Dapat Dilihat
                  </h3>
                  <p className="text-[11px] text-blue-100">
                    Pelihat (Read-Only): <strong>{pelihatTargetModal.staffName}</strong>
                  </p>
                </div>
                <button type="button" onClick={() => setPelihatTargetModal(null)}>
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 space-y-3 overflow-y-auto flex-1">
                <p className="text-[11px] text-[#4B5563] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                  Pilih satu atau beberapa pegawai yang datanya boleh dilihat oleh <strong>{pelihatTargetModal.staffName}</strong>.
                  Jika tidak ada yang dicentang (kosong), akses berlaku untuk <strong>Semua Pegawai</strong>.
                </p>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pelihatTargetModal.search}
                      onChange={(e) => setPelihatTargetModal({ ...pelihatTargetModal, search: e.target.value })}
                      placeholder="Cari nama atau jabatan pegawai..."
                      className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setPelihatTargetModal({
                          ...pelihatTargetModal,
                          selectedIds: activeStaff.map((st) => st.id),
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-[#093275] font-semibold hover:bg-blue-100"
                    >
                      Pilih Semua
                    </button>
                    <button
                      type="button"
                      onClick={() => setPelihatTargetModal({ ...pelihatTargetModal, selectedIds: [] })}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[#4B5563] font-semibold hover:bg-slate-50"
                    >
                      Reset (Semua)
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] font-semibold text-[#093275]">
                  <span>
                    {pelihatTargetModal.selectedIds.length === 0
                      ? 'Cakupan saat ini: Semua Pegawai'
                      : `${pelihatTargetModal.selectedIds.length} pegawai ditunjuk`}
                  </span>
                </div>

                <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {filteredCandidates.length === 0 ? (
                    <p className="py-6 text-center text-[#6B7280]">Tidak ada pegawai yang cocok.</p>
                  ) : (
                    filteredCandidates.map((cand) => {
                      const isChecked = selectedSet.has(cand.id);
                      return (
                        <label
                          key={cand.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 cursor-pointer transition-colors ${
                            isChecked ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const next = new Set(pelihatTargetModal.selectedIds);
                                if (e.target.checked) next.add(cand.id);
                                else next.delete(cand.id);
                                setPelihatTargetModal({
                                  ...pelihatTargetModal,
                                  selectedIds: Array.from(next),
                                });
                              }}
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-[#1F2937] truncate">{cand.namaLengkap}</p>
                              <p className="text-[10px] text-[#6B7280] truncate">
                                {cand.jabatan || '-'} · {cand.jenisPegawai}
                              </p>
                            </div>
                          </div>
                          {cand.id === pelihatTargetModal.staffId && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-600 shrink-0">
                              Diri Sendiri
                            </span>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
              <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPelihatTargetModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetStaffId = pelihatTargetModal.staffId;
                    const chosen = [...pelihatTargetModal.selectedIds];
                    setAccessMap((prev) => ({
                      ...prev,
                      [targetStaffId]: {
                        ...prev[targetStaffId],
                        pelihatTargetStaffIds: chosen,
                      },
                    }));
                    setPelihatTargetModal(null);
                    onFeedback(
                      'ok',
                      chosen.length === 0
                        ? 'Target Pelihat diatur ke Semua Pegawai. Klik "Simpan Semua Pengaturan" untuk menyimpan.'
                        : `${chosen.length} pegawai ditunjuk untuk Pelihat ini. Klik "Simpan Semua Pengaturan" untuk menyimpan.`
                    );
                  }}
                  className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold"
                >
                  Terapkan Pilihan
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* KPI Detail Modal per Pegawai */}
      {kpiDetailStaffId && (() => {
        const staffObj = staffById.get(kpiDetailStaffId);
        const filteredItems = filteredKpis.filter((k) => k.staffId === kpiDetailStaffId);
        const allStaffItems = kpis.filter((k) => k.staffId === kpiDetailStaffId);
        const displayItems = [...(filteredItems.length > 0 ? filteredItems : allStaffItems)].sort(compareKpiByNomor);
        const staffName = displayItems[0]?.staffNama || staffObj?.namaLengkap || 'Pegawai';
        const staffJabatan = staffObj?.jabatan || '-';
        const totalBobot = displayItems.reduce((sum, k) => sum + (Number(k.bobot) || 0), 0);
        const totalNilaiTertimbang = Number(
          displayItems.reduce((sum, k) => sum + (Number(k.nilaiTertimbang) || 0), 0).toFixed(2)
        );
        const bobotBadgeClass =
          totalBobot === 100
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : totalBobot > 100
            ? 'bg-red-50 border-red-200 text-red-800'
            : 'bg-amber-50 border-amber-200 text-amber-800';

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4"
            onClick={() => setKpiDetailStaffId(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden text-xs"
            >
              <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-sm sm:text-base">Daftar KPI Pegawai — {staffName}</h3>
                  <p className="text-[11px] text-blue-100">
                    {staffJabatan} · {displayItems.length} KPI · Total Bobot {totalBobot}%
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setKpiDetailStaffId(null)}
                  className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[#6B7280] block">Jumlah KPI</span>
                    <strong className="text-base text-[#1F2937] tabular-nums">{displayItems.length} KPI</strong>
                  </div>
                  <div className={`p-3 rounded-xl border ${bobotBadgeClass}`}>
                    <span className="block opacity-80">Total Bobot KPI</span>
                    <strong className="text-base tabular-nums">{totalBobot}%</strong>
                    <span className="text-[10px] block mt-0.5">
                      {totalBobot === 100
                        ? 'Pas 100%'
                        : totalBobot > 100
                        ? 'Melebihi 100%'
                        : `Kurang ${100 - totalBobot}% dari 100%`}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                    <span className="text-[#093275] block">Total Nilai Akhir KPI</span>
                    <strong className="text-base text-[#093275] tabular-nums">{totalNilaiTertimbang}</strong>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {displayItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        void downloadKpiPegawaiPdf({
                          schoolName,
                          staff: {
                            namaLengkap: staffName,
                            jabatan: staffJabatan,
                            jenisPegawai: staffObj?.jenisPegawai,
                            niy: staffObj?.niy,
                            fotoProfilUrl: staffObj?.fotoProfilUrl,
                          },
                          periodeLabel:
                            filterPeriode !== 'ALL'
                              ? filterPeriode
                              : Array.from(new Set(displayItems.map((x) => x.periodePenilaian).filter(Boolean))).join(', ') ||
                                'Semua Periode',
                          kpis: displayItems,
                          kontrolTemplates,
                        })
                      }
                      className="px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50 text-[#093275] hover:bg-blue-100 font-bold inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download PDF KPI
                    </button>
                  )}
                  {uniqueKpiTemplates.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setKpiPullModal({
                          targetStaffId: kpiDetailStaffId,
                          periodePenilaian:
                            filterPeriode !== 'ALL'
                              ? filterPeriode
                              : displayItems[0]?.periodePenilaian || kpiPeriodeOptions[0] || 'Januari 2027',
                          periodId: periods[0]?.id || '',
                          penilaiId: accessMap[kpiDetailStaffId]?.verifikatorId || 'ADMIN',
                          search: '',
                          selectedKeys: [],
                        })
                      }
                      className="px-3 py-1.5 rounded-xl border border-[#093275] text-[#093275] hover:bg-blue-50 font-bold inline-flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Tarik KPI Sebelumnya
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setKpiModal({
                        isNew: true,
                        namaKpi: '',
                        sasaran: '',
                        indikator: '',
                        targetNilai: '100',
                        satuanTarget: '%',
                        bobot: Math.max(0, Math.min(100, 100 - totalBobot)) || 25,
                        periodePenilaian:
                          filterPeriode !== 'ALL'
                            ? filterPeriode
                            : displayItems[0]?.periodePenilaian || kpiPeriodeOptions[0] || 'Januari 2027',
                        periodId: periods[0]?.id || '',
                        staffId: kpiDetailStaffId,
                        penilaiId: accessMap[kpiDetailStaffId]?.verifikatorId || 'ADMIN',
                        petunjukPengisian: '',
                        statusAktif: 'Aktif',
                      })
                    }
                    className="px-3 py-1.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah KPI Pegawai Ini
                  </button>
                </div>

                {displayItems.length === 0 ? (
                  <p className="text-center text-[#6B7280] py-8">Belum ada KPI untuk pegawai ini.</p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#093275] text-white">
                        <tr>
                          <th className="py-2.5 px-3">Periode</th>
                          <th className="py-2.5 px-3">KPI, Sasaran &amp; Indikator</th>
                          <th className="py-2.5 px-3">Target</th>
                          <th className="py-2.5 px-3 text-right">Bobot</th>
                          <th className="py-2.5 px-3">Realisasi &amp; Bukti</th>
                          <th className="py-2.5 px-3">Penilai &amp; Skor</th>
                          <th className="py-2.5 px-3 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {displayItems.map((k, idx) => {
                          const safeDoc = normalizeSafeDocUrl(k.dokumentasiUrl);
                          return (
                            <tr key={k.id} className="hover:bg-slate-50 align-top">
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#093275] font-semibold text-[11px]">
                                  {k.periodePenilaian}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 max-w-xs">
                                <div className="font-bold text-[#1F2937]">{formatKpiLabel(k.namaKpi, k.nomorKpi || idx + 1)}</div>
                                <div className="text-[11px] text-[#4B5563]">Sasaran: {k.sasaran}</div>
                                <div className="text-[11px] text-[#6B7280] whitespace-pre-line break-words">Indikator: {k.indikator}</div>
                                {k.petunjukPengisian && (
                                  <div className="text-[11px] text-[#093275] mt-0.5">Catatan: {k.petunjukPengisian}</div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                                {k.targetNilai} {k.satuanTarget}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold tabular-nums">{k.bobot}%</td>
                              <td className="py-2.5 px-3 max-w-xs">
                                <div className="font-semibold text-[#1F2937]">{k.realisasi || '-'}</div>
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
                                    className="text-[#093275] font-semibold hover:underline inline-flex items-center gap-1 mt-0.5"
                                  >
                                    <ExternalLink className="w-3 h-3" /> Bukti
                                  </button>
                                )}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="text-[11px] text-[#6B7280]">Penilai: {k.penilaiNama}</div>
                                <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(k.statusPenilaian)}`}>
                                  {k.statusPenilaian}
                                </span>
                                {k.skor !== null && (
                                  <div className="text-[11px] font-bold text-[#093275] mt-0.5 tabular-nums">
                                    Skor: {k.skor} (Tertimbang: {k.nilaiTertimbang})
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setKpiEvalModal({
                                      kpi: k,
                                      statusPenilaian: k.statusPenilaian,
                                      skor: k.skor !== null ? String(k.skor) : '',
                                      catatanPenilai: k.catatanPenilai || '',
                                    })
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-[#093275] text-white font-semibold hover:bg-[#062152]"
                                >
                                  Nilai
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setKpiModal({ ...k, isNew: false })}
                                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDelete({
                                      label: `Hapus KPI "${k.namaKpi}" milik ${k.staffNama}?`,
                                      onConfirm: async () => {
                                        await deleteKpiRecord(k.id);
                                        onFeedback('ok', 'KPI dihapus.');
                                        await loadData();
                                      },
                                    })
                                  }
                                  className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-[#1F2937]">
                        <tr>
                          <td colSpan={3} className="py-2.5 px-3 text-right">TOTAL BOBOT &amp; NILAI KPI</td>
                          <td className="py-2.5 px-3 text-right tabular-nums">{totalBobot}%</td>
                          <td colSpan={3} className="py-2.5 px-3 text-[#093275] tabular-nums">
                            Total Nilai Tertimbang: {totalNilaiTertimbang}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
                <button
                  type="button"
                  onClick={() => setKpiDetailStaffId(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-[#374151] hover:bg-slate-100"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Tarik KPI Sebelumnya Modal */}
      {kpiPullModal && (() => {
        const searchQ = kpiPullModal.search.trim().toLowerCase();
        const visibleTemplates = uniqueKpiTemplates.filter((t) => {
          if (!searchQ) return true;
          return (
            t.namaKpi.toLowerCase().includes(searchQ) ||
            t.sasaran.toLowerCase().includes(searchQ) ||
            t.indikator.toLowerCase().includes(searchQ)
          );
        });
        const selectedTemplates = uniqueKpiTemplates.filter((t) => kpiPullModal.selectedKeys.includes(t.key));
        const selectedBobot = selectedTemplates.reduce((sum, t) => sum + t.bobot, 0);
        const existingStaffBobot = kpis
          .filter(
            (k) =>
              k.staffId === kpiPullModal.targetStaffId &&
              k.periodePenilaian.trim().toLowerCase() === kpiPullModal.periodePenilaian.trim().toLowerCase()
          )
          .reduce((sum, k) => sum + (Number(k.bobot) || 0), 0);

        return (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-3 sm:p-4"
            onClick={() => setKpiPullModal(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden text-xs"
            >
              <div className="bg-[#093275] text-white px-5 py-3.5 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-sm">Tarik KPI yang Sudah Pernah Dibuat</h3>
                  <p className="text-[11px] text-blue-100">
                    Pilih satu atau beberapa KPI yang sudah ada untuk diterapkan ke pegawai dan periode tertentu.
                  </p>
                </div>
                <button type="button" onClick={() => setKpiPullModal(null)}>
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!kpiPullModal.targetStaffId || !kpiPullModal.periodePenilaian.trim()) {
                    onFeedback('err', 'Pegawai tujuan dan periode penilaian wajib diisi.');
                    return;
                  }
                  if (selectedTemplates.length === 0) {
                    onFeedback('err', 'Pilih minimal satu KPI untuk ditarik.');
                    return;
                  }
                  setSaving(true);
                  try {
                    for (const tpl of selectedTemplates) {
                      await saveKpiRecord(
                        {
                          namaKpi: tpl.namaKpi,
                          sasaran: tpl.sasaran,
                          indikator: tpl.indikator,
                          targetNilai: tpl.targetNilai,
                          satuanTarget: tpl.satuanTarget,
                          bobot: tpl.bobot,
                          periodePenilaian: kpiPullModal.periodePenilaian.trim(),
                          periodId: kpiPullModal.periodId,
                          staffId: kpiPullModal.targetStaffId,
                          penilaiId: kpiPullModal.penilaiId || 'ADMIN',
                          petunjukPengisian: tpl.petunjukPengisian,
                          statusAktif: 'Aktif',
                        },
                        true
                      );
                    }
                    setKpiPullModal(null);
                    onFeedback('ok', `${selectedTemplates.length} KPI berhasil ditarik untuk pegawai terpilih.`);
                    await loadData();
                  } catch (err) {
                    onFeedback('err', err instanceof Error ? err.message : 'Gagal menarik KPI.');
                  } finally {
                    setSaving(false);
                  }
                }}
                className="p-5 space-y-3 overflow-y-auto flex-1"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-bold mb-1">Pegawai Tujuan *</label>
                    <select
                      required
                      value={kpiPullModal.targetStaffId}
                      onChange={(e) => {
                        const nextStaffId = e.target.value;
                        setKpiPullModal({
                          ...kpiPullModal,
                          targetStaffId: nextStaffId,
                          penilaiId: accessMap[nextStaffId]?.verifikatorId || 'ADMIN',
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    >
                      {activeStaff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.namaLengkap} ({s.jabatan})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Periode Penilaian *</label>
                    <input
                      type="text"
                      required
                      value={kpiPullModal.periodePenilaian}
                      onChange={(e) => setKpiPullModal({ ...kpiPullModal, periodePenilaian: e.target.value })}
                      placeholder="Misal: Januari 2027"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Penilai yang Ditunjuk</label>
                    <select
                      value={kpiPullModal.penilaiId}
                      onChange={(e) => setKpiPullModal({ ...kpiPullModal, penilaiId: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    >
                      <option value="ADMIN">Administrator</option>
                      {activeStaff
                        .filter((s) => s.id !== kpiPullModal.targetStaffId)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.namaLengkap}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={kpiPullModal.search}
                      onChange={(e) => setKpiPullModal({ ...kpiPullModal, search: e.target.value })}
                      placeholder="Cari nama KPI, sasaran, atau indikator..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setKpiPullModal({
                          ...kpiPullModal,
                          selectedKeys: Array.from(new Set([...kpiPullModal.selectedKeys, ...visibleTemplates.map((t) => t.key)])),
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold hover:bg-slate-100"
                    >
                      Pilih Semua
                    </button>
                    <button
                      type="button"
                      onClick={() => setKpiPullModal({ ...kpiPullModal, selectedKeys: [] })}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold hover:bg-slate-100"
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl max-h-64 overflow-y-auto divide-y divide-slate-100">
                  {visibleTemplates.length === 0 ? (
                    <p className="text-center text-[#6B7280] py-6">Tidak ada KPI yang cocok dengan pencarian.</p>
                  ) : (
                    visibleTemplates.map((t, idx) => {
                      const checked = kpiPullModal.selectedKeys.includes(t.key);
                      return (
                        <label
                          key={t.key}
                          className={`flex items-start gap-3 p-3 cursor-pointer hover:bg-slate-50 ${checked ? 'bg-blue-50/60' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...kpiPullModal.selectedKeys, t.key]
                                : kpiPullModal.selectedKeys.filter((k) => k !== t.key);
                              setKpiPullModal({ ...kpiPullModal, selectedKeys: next });
                            }}
                            className="mt-1 rounded border-slate-300 text-[#093275]"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-[#1F2937]">{idx + 1}. {t.namaKpi}</span>
                              <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#093275] font-bold tabular-nums">
                                Bobot {t.bobot}% · Target {t.targetNilai} {t.satuanTarget}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#4B5563] mt-0.5">Sasaran: {t.sasaran}</p>
                            <p className="text-[11px] text-[#6B7280] whitespace-pre-line break-words">Indikator: {t.indikator}</p>
                            {t.petunjukPengisian && (
                              <p className="text-[11px] text-[#093275] mt-0.5">Catatan: {t.petunjukPengisian}</p>
                            )}
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                  <div className="text-[11px] text-[#4B5563] space-y-0.5">
                    <div>
                      Dipilih: <strong>{selectedTemplates.length} KPI</strong> (Bobot dipilih: <strong>{selectedBobot}%</strong>)
                    </div>
                    <div>
                      Bobot KPI pegawai pada periode ini: <strong>{existingStaffBobot}%</strong> → Total proyeksi:{' '}
                      <strong className={existingStaffBobot + selectedBobot === 100 ? 'text-emerald-700' : 'text-[#093275]'}>
                        {existingStaffBobot + selectedBobot}%
                      </strong>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setKpiPullModal(null)}
                      className="px-4 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={saving || selectedTemplates.length === 0}
                      className="px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold disabled:opacity-50 inline-flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {saving ? 'Menarik KPI...' : `Tarik ${selectedTemplates.length} KPI Terpilih`}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Berita Acara Modal */}
      {baModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden text-xs">
            <div className="bg-[#093275] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-bold text-sm">{baModal.isNew ? 'Tambah Berita Acara' : 'Edit Berita Acara'}</h3>
              <button type="button" onClick={() => setBaModal(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSaving(true);
                try {
                  await saveBeritaAcara(baModal, baModal.isNew);
                  setBaModal(null);
                  onFeedback('ok', 'Berita Acara berhasil disimpan.');
                  await loadData();
                } catch (err) {
                  onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan Berita Acara.');
                } finally {
                  setSaving(false);
                }
              }}
              className="p-5 space-y-3 overflow-y-auto"
            >
              <div>
                <label className="block font-bold mb-1">Pegawai Terkait *</label>
                <select
                  required
                  value={baModal.staffId || ''}
                  onChange={(e) => setBaModal({ ...baModal, staffId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                >
                  <option value="">-- Pilih Pegawai --</option>
                  {activeStaff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.namaLengkap} ({s.jabatan || '-'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Tanggal Berita Acara *</label>
                <input
                  type="date"
                  required
                  value={baModal.tanggal || ''}
                  onChange={(e) => setBaModal({ ...baModal, tanggal: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Kegiatan / Perihal *</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Pemanggilan SP 1 / Perpanjangan Kontrak Kerja / Pemecatan"
                  value={baModal.kegiatan || ''}
                  onChange={(e) => setBaModal({ ...baModal, kegiatan: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Keterangan Tambahan</label>
                <textarea
                  rows={2}
                  placeholder="Ringkasan atau catatan berita acara (opsional)"
                  value={baModal.keterangan || ''}
                  onChange={(e) => setBaModal({ ...baModal, keterangan: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">Berkas Berita Acara (Upload PDF / Foto atau Link)</label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 text-[#093275] border border-blue-200 hover:bg-blue-100 font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingBaFile ? 'Mengunggah...' : 'Upload Berkas'}</span>
                    <input
                      type="file"
                      accept=".pdf,image/png,image/jpeg,image/webp"
                      className="hidden"
                      disabled={uploadingBaFile || saving}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setUploadingBaFile(true);
                        try {
                          const url = await uploadStaffDocument(file, 'kinerja');
                          setBaModal((prev) => (prev ? { ...prev, berkasUrl: url } : prev));
                          onFeedback('ok', 'Berkas berita acara berhasil diunggah.');
                        } catch (err) {
                          onFeedback('err', err instanceof Error ? err.message : 'Gagal mengunggah berkas.');
                        } finally {
                          setUploadingBaFile(false);
                        }
                      }}
                    />
                  </label>
                  {normalizeSafeDocUrl(baModal.berkasUrl) && (
                    <button
                      type="button"
                      onClick={() =>
                        setDocPreview({
                          title: baModal.kegiatan || 'Berkas Berita Acara',
                          url: normalizeSafeDocUrl(baModal.berkasUrl),
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-[#093275] hover:bg-slate-50 font-semibold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Pratinjau
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  placeholder="Atau tempel link berkas (https://...)"
                  value={baModal.berkasUrl || ''}
                  onChange={(e) => setBaModal({ ...baModal, berkasUrl: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBaModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingBaFile}
                  className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold hover:bg-[#062152] disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Berita Acara'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-red-700 font-bold text-sm">
              <AlertTriangle className="w-5 h-5" />
              <span>Konfirmasi Penghapusan</span>
            </div>
            <p className="text-[#374151]">{confirmDelete.label}</p>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setConfirmDelete(null)} className="px-3.5 py-2 rounded-xl border border-slate-200 font-semibold">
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
                className="px-3.5 py-2 rounded-xl bg-red-600 text-white font-bold"
              >
                {saving ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Kontrol Kerja Template Detail Modal */}
      {kkTemplateDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden text-xs">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="font-bold text-sm sm:text-base">{kkTemplateDetail.nama}</h3>
                <p className="text-[11px] text-blue-100 mt-0.5">
                  {formatKontrolScheduleSummary(kkTemplateDetail)} · Pukul {kkTemplateDetail.jamMulai}–{kkTemplateDetail.jamAkhir} WIB
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKkTemplateDetail(null)}
                className="p-1.5 rounded-lg hover:bg-white/15 text-white"
                title="Kembali"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(kkTemplateDetail.statusAktif)}`}>
                  {kkTemplateDetail.statusAktif}
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-[#374151] font-semibold text-[11px]">
                  {kkTemplateDetail.wajibCatatan ? 'Wajib Catatan' : 'Catatan Opsional'}
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-[#374151] font-semibold text-[11px]">
                  {kkTemplateDetail.wajibDokumentasi ? 'Wajib Dokumentasi' : 'Dokumentasi Opsional'}
                </span>
              </div>

              {(() => {
                const kpiIds = getTemplateKpiIds(kkTemplateDetail);
                const linkedItems = kpiIds
                  .map((kid) => {
                    const liveKpi = kpis.find((k) => k.id === kid);
                    const metaKpi = kkTemplateDetail.kpiMetaList?.find((m) => m.id === kid);
                    const namaRaw =
                      liveKpi?.namaKpi ||
                      metaKpi?.namaKpi ||
                      (kid === kkTemplateDetail.kpiId ? kkTemplateDetail.kpiNama : '');
                    if (!namaRaw) return null;
                    const nomor =
                      liveKpi?.nomorKpi ??
                      metaKpi?.nomorKpi ??
                      (kid === kkTemplateDetail.kpiId ? kkTemplateDetail.kpiNomor : undefined);
                    const target =
                      liveKpi?.targetNilai ??
                      metaKpi?.targetNilai ??
                      (kid === kkTemplateDetail.kpiId ? kkTemplateDetail.kpiTarget : undefined);
                    const satuan =
                      liveKpi?.satuanTarget ||
                      metaKpi?.satuanTarget ||
                      (kid === kkTemplateDetail.kpiId ? kkTemplateDetail.kpiSatuanTarget : '') ||
                      '';
                    const periode =
                      liveKpi?.periodePenilaian ||
                      metaKpi?.periodePenilaian ||
                      (kid === kkTemplateDetail.kpiId ? kkTemplateDetail.kpiPeriode : '');
                    const staffNama =
                      liveKpi?.staffNama ||
                      metaKpi?.staffNama ||
                      (kid === kkTemplateDetail.kpiId ? kkTemplateDetail.kpiStaffNama : '');
                    return {
                      id: kid,
                      label: formatKpiLabel(namaRaw, nomor),
                      meta: [
                        periode ? `Periode ${periode}` : '',
                        target !== undefined && target !== null ? `Target ${target}${satuan ? ` ${satuan}` : ''}` : '',
                        staffNama ? `KPI Pegawai: ${staffNama}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · '),
                    };
                  })
                  .filter((x): x is { id: string; label: string; meta: string } => Boolean(x));

                if (linkedItems.length > 0) {
                  return (
                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-[#093275] flex items-start gap-2.5">
                      <Target className="w-4 h-4 shrink-0 mt-0.5 text-[#093275]" />
                      <div className="space-y-1.5 flex-1 min-w-0">
                        <p className="font-semibold text-xs">
                          Terhubung dengan KPI{linkedItems.length > 1 ? ` (${linkedItems.length} KPI)` : ''}:
                        </p>
                        {linkedItems.map((item) => (
                          <div key={item.id} className="space-y-0.5">
                            <p className="font-bold text-xs">{item.label}</p>
                            {item.meta && <p className="text-[11px] text-[#1E4B94]">{item.meta}</p>}
                          </div>
                        ))}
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

              {kkTemplateDetail.deskripsi && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-100 text-[#1F2937]">
                  {kkTemplateDetail.deskripsi}
                </div>
              )}

              <div>
                {(() => {
                  const parsedDetail = parseKontrolTemplateChecklist(kkTemplateDetail.checklist);
                  if (parsedDetail.templateMode === 'table' && parsedDetail.table) {
                    return (
                      <>
                        <p className="font-bold text-[#093275] mb-1.5">
                          Tabel Kontrol Kerja Mode Excel ({parsedDetail.table.columns.length} kolom · {parsedDetail.table.rows.length} baris):
                        </p>
                        <KontrolTableTemplatePreview table={parsedDetail.table} />
                      </>
                    );
                  }
                  return (
                    <>
                      <p className="font-bold text-[#093275] mb-1.5">
                        Daftar Lengkap Kegiatan &amp; Checklist ({kkTemplateDetail.checklist.length} item):
                      </p>
                      <div className="overflow-x-auto border border-slate-300 rounded-xl">
                        <table className="w-full border-collapse text-xs text-left">
                          <thead className="bg-[#093275] text-white">
                            <tr>
                              <th className="py-2 px-3 w-12 text-center border border-[#1E4B94]">No</th>
                              <th className="py-2 px-3 border border-[#1E4B94]">Kegiatan</th>
                              <th className="py-2 px-3 border border-[#1E4B94]">Checklist</th>
                            </tr>
                          </thead>
                          <tbody>
                            {kkTemplateDetail.checklist.map((raw, idx) => {
                              const parsed = parseKontrolChecklistItem(raw);
                              const itemUrl = parsed.linkUrl || extractInlineHttpUrl(parsed.kegiatan);
                              return (
                                <tr key={idx} className={`${idx % 2 === 0 ? 'bg-white' : 'bg-slate-100'} hover:bg-blue-50/40 align-top`}>
                                  <td className="py-2 px-3 text-center font-mono-tabular text-[#4B5563] border border-slate-300">{idx + 1}</td>
                                  <td className="py-2 px-3 font-semibold text-[#1F2937] border border-slate-300 space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span>{parsed.kegiatan}</span>
                                      {itemUrl && (
                                        <button
                                          type="button"
                                          onClick={() => setDocPreview({ url: itemUrl, title: parsed.kegiatan })}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#093275] text-[10px] font-bold hover:bg-blue-100"
                                        >
                                          <Eye className="w-3 h-3" /> Preview Link
                                        </button>
                                      )}
                                    </div>
                                    {parsed.subItems.length > 0 && (
                                      <div className="grid grid-cols-1 gap-1 pt-0.5">
                                        {parsed.subItems.map((sub, sIdx) => {
                                          const sUrl = sub.linkUrl || extractInlineHttpUrl(sub.label);
                                          return (
                                            <div key={sIdx} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium flex items-center justify-between gap-2">
                                              <span>{sub.label}</span>
                                              {sUrl && (
                                                <button
                                                  type="button"
                                                  onClick={() => setDocPreview({ url: sUrl, title: `${parsed.kegiatan} — ${sub.label}` })}
                                                  className="inline-flex items-center gap-1 text-[#093275] text-[10px] font-bold hover:underline shrink-0"
                                                >
                                                  <Eye className="w-3 h-3" /> Preview
                                                </button>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 border border-slate-300">
                                    {parsed.mode === 'quantity' ? (
                                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-blue-50 text-[#093275] border border-blue-200 text-[11px] font-bold">
                                        Kuantitas: 0 s/d {parsed.maxQuantity}{parsed.satuan ? ` ${parsed.satuan}` : ''}
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                          {parsed.positifLabel}
                                        </span>
                                        <span className="text-slate-400">|</span>
                                        <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                                          {parsed.negatifLabel}
                                        </span>
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  );
                })()}
              </div>

              <div>
                <p className="font-bold text-[#093275] mb-1.5">
                  Pegawai Penanggung Jawab ({kkTemplateDetail.assignedStaffIds.length}):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {kkTemplateDetail.assignedStaffIds.map((sid) => {
                    const st = staffById.get(sid);
                    return (
                      <span
                        key={sid}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[#1F2937] text-[11px] font-semibold"
                      >
                        {st?.namaLengkap || sid}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const tpl = kkTemplateDetail;
                    const parsedTpl = parseKontrolTemplateChecklist(tpl.checklist);
                    const defTable = createDefaultKontrolTable();
                    setKkTemplateDetail(null);
                    setTplModal({
                      isNew: false,
                      id: tpl.id,
                      nama: tpl.nama,
                      deskripsi: tpl.deskripsi,
                      templateMode: parsedTpl.templateMode,
                      checklistRows:
                        parsedTpl.templateMode === 'standard' && parsedTpl.standardItems.length > 0
                          ? parsedTpl.standardItems
                          : [
                              {
                                mode: 'boolean',
                                kegiatan: '',
                                positifLabel: DEFAULT_CHECKLIST_POSITIF,
                                negatifLabel: DEFAULT_CHECKLIST_NEGATIF,
                                maxQuantity: 30,
                                satuan: 'santri',
                                linkUrl: '',
                                subItems: [],
                              },
                            ],
                      tableColumns: parsedTpl.table?.columns || defTable.columns,
                      tableRows: parsedTpl.table?.rows || defTable.rows,
                      assignedStaffIds: tpl.assignedStaffIds,
                      frekuensi: tpl.frekuensi,
                      hariPelaksanaan: tpl.hariPelaksanaan,
                      tanggalKhususMulai: tpl.tanggalKhususMulai,
                      tanggalKhususAkhir: tpl.tanggalKhususAkhir,
                      jamMulai: tpl.jamMulai,
                      jamAkhir: tpl.jamAkhir,
                      wajibCatatan: tpl.wajibCatatan,
                      wajibDokumentasi: tpl.wajibDokumentasi,
                      kpiId: tpl.kpiId,
                      kpiIdByStaff: buildKpiIdByStaff(tpl),
                      programKerjaId: tpl.programKerjaId,
                      statusAktif: tpl.statusAktif,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-semibold"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Form Kontrol
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tpl = kkTemplateDetail;
                    setKkTemplateDetail(null);
                    setConfirmDelete({
                      label: `Hapus Kontrol Kerja "${tpl.nama}" beserta riwayatnya?`,
                      onConfirm: async () => {
                        await deleteKontrolTemplate(tpl.id);
                        onFeedback('ok', 'Kontrol Kerja dihapus.');
                        await loadData();
                      },
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tpl = kkTemplateDetail;
                    const parsedTpl = parseKontrolTemplateChecklist(tpl.checklist);
                    const defTable = createDefaultKontrolTable();
                    setKkTemplateDetail(null);
                    setTplModal({
                      isNew: true,
                      nama: `${tpl.nama} (Salinan)`.slice(0, 140),
                      deskripsi: tpl.deskripsi,
                      templateMode: parsedTpl.templateMode,
                      checklistRows:
                        parsedTpl.templateMode === 'standard' && parsedTpl.standardItems.length > 0
                          ? parsedTpl.standardItems
                          : [
                              {
                                mode: 'boolean',
                                kegiatan: '',
                                positifLabel: DEFAULT_CHECKLIST_POSITIF,
                                negatifLabel: DEFAULT_CHECKLIST_NEGATIF,
                                maxQuantity: 30,
                                satuan: 'santri',
                                linkUrl: '',
                                subItems: [],
                              },
                            ],
                      tableColumns: parsedTpl.table?.columns || defTable.columns,
                      tableRows: parsedTpl.table?.rows || defTable.rows,
                      assignedStaffIds: [...tpl.assignedStaffIds],
                      frekuensi: tpl.frekuensi,
                      hariPelaksanaan: [...tpl.hariPelaksanaan],
                      tanggalKhususMulai: tpl.tanggalKhususMulai,
                      tanggalKhususAkhir: tpl.tanggalKhususAkhir,
                      jamMulai: tpl.jamMulai,
                      jamAkhir: tpl.jamAkhir,
                      wajibCatatan: tpl.wajibCatatan,
                      wajibDokumentasi: tpl.wajibDokumentasi,
                      kpiId: tpl.kpiId,
                      kpiIdByStaff: buildKpiIdByStaff(tpl),
                      programKerjaId: tpl.programKerjaId,
                      statusAktif: tpl.statusAktif,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50 text-[#093275] hover:bg-blue-100 font-semibold"
                  title="Duplikat Kontrol Kerja Rutin ini menjadi baru"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Duplikat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tpl = kkTemplateDetail;
                    const targetMonthPrefix = `${filterKkYear}-${String(filterKkMonth).padStart(2, '0')}`;
                    const monthLabel = `${NAMA_BULAN[filterKkMonth - 1] || filterKkMonth} ${filterKkYear}`;
                    const linkedKpis = getTemplateKpiIds(tpl)
                      .map((kid) => kpis.find((k) => k.id === kid))
                      .filter((k): k is KpiRecord => Boolean(k));
                    const linkedKpi = linkedKpis[0] || null;
                    const logsInMonth = kontrolLogs
                      .filter((l) => l.templateId === tpl.id && l.tanggal.startsWith(targetMonthPrefix))
                      .sort((a, b) => b.tanggal.localeCompare(a.tanggal));
                    void downloadKontrolKerjaDetailPdf({
                      schoolName,
                      template: tpl,
                      staffList,
                      linkedKpi,
                      linkedKpis,
                      logsInMonth,
                      monthLabel,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
                </button>
              </div>
              <button
                type="button"
                onClick={() => setKkTemplateDetail(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-[#374151] hover:bg-slate-100"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rekap Kontrol Kerja Detail Modal per Pegawai */}
      {kkDetailStaffId && (() => {
        const staffObj = staffById.get(kkDetailStaffId);
        const targetMonthPrefix = `${filterKkYear}-${String(filterKkMonth).padStart(2, '0')}`;
        const monthLabel = `${NAMA_BULAN[filterKkMonth - 1] || filterKkMonth} ${filterKkYear}`;

        const allStaffLogs = kontrolLogs
          .filter((l) => l.staffId === kkDetailStaffId && l.tanggal.startsWith(targetMonthPrefix))
          .sort((a, b) => b.tanggal.localeCompare(a.tanggal));

        const assignedTpls = kontrolTemplates.filter((t) => t.assignedStaffIds.includes(kkDetailStaffId));
        const loggedTplIds = new Set(allStaffLogs.map((l) => l.templateId));
        const extraLoggedTpls = kontrolTemplates.filter(
          (t) => loggedTplIds.has(t.id) && !assignedTpls.some((at) => at.id === t.id)
        );
        const staffTpls = [...assignedTpls, ...extraLoggedTpls];

        const staffName = staffObj?.namaLengkap || allStaffLogs[0]?.staffNama || kkDetailStaffId;
        const staffJabatan = staffObj?.jabatan || '-';

        const filteredStaffLogs =
          kkDetailSelectedTplId === 'ALL'
            ? allStaffLogs
            : allStaffLogs.filter((l) => l.templateId === kkDetailSelectedTplId);

        const activeTpl =
          kkDetailSelectedTplId !== 'ALL'
            ? staffTpls.find((t) => t.id === kkDetailSelectedTplId)
            : undefined;

        const submittedStaffLogs = filteredStaffLogs.filter((l) => l.status !== 'Draft');
        const completedCount = submittedStaffLogs.filter((l) => l.status === 'Selesai' || l.status === 'Sudah Diisi').length;
        const avgPct =
          submittedStaffLogs.length > 0
            ? Math.round(
                submittedStaffLogs.reduce((acc, l) => acc + (Number(l.persentase) || 0), 0) /
                  submittedStaffLogs.length
              )
            : 0;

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
                    <th className="py-1.5 px-2.5 w-40 text-center border border-slate-300">Isian Pegawai</th>
                    <th className="py-1.5 px-2.5 w-44 border border-slate-300">Catatan</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((raw, idx) => {
                    const parsed = parseKontrolChecklistItem(raw);
                    const rowClass = idx % 2 === 0 ? 'bg-white' : 'bg-slate-50';
                    const itemNote = log.itemNotes?.[idx] || '';
                    const itemUrl = parsed.linkUrl || extractInlineHttpUrl(parsed.kegiatan);
                    const renderKegiatanBoxes = () => (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold">{parsed.kegiatan}</span>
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
                                <div
                                  key={sIdx}
                                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[10px] flex items-center justify-between gap-2"
                                >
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
                          <td className="py-1.5 px-2.5 font-medium text-[#1F2937] border border-slate-300">{renderKegiatanBoxes()}</td>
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
                        <td className="py-1.5 px-2.5 font-medium text-[#1F2937] border border-slate-300">{renderKegiatanBoxes()}</td>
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
            onClick={() => setKkDetailStaffId(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden text-xs"
            >
              <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
                <div>
                  <h3 className="font-bold text-sm sm:text-base">Rekap Kontrol Kerja — {staffName}</h3>
                  <p className="text-[11px] text-blue-100 mt-0.5">
                    {staffJabatan} · {monthLabel} · {staffTpls.length} tugas · {allStaffLogs.length} pengisian
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setKkDetailStaffId(null)}
                  className="p-1.5 rounded-lg hover:bg-white/15 text-white"
                  title="Tutup"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[#6B7280] block">Jumlah Pengisian ({monthLabel})</span>
                    <strong className="text-base text-[#093275] tabular-nums">{submittedStaffLogs.length} Kali</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                    <span className="text-emerald-800 block">Status Selesai / Sudah Diisi</span>
                    <strong className="text-base text-emerald-700 tabular-nums">{completedCount} Kali</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                    <span className="text-[#093275] block">Rata-rata Ketercapaian</span>
                    <strong className="text-base text-[#093275] tabular-nums">{avgPct}%</strong>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
                  <p className="font-bold text-[#093275]">Filter Form Kontrol Kerja:</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setKkDetailSelectedTplId('ALL');
                        setKkExpandedLogId(null);
                      }}
                      className={`px-3 py-1.5 rounded-xl border font-semibold text-[11px] transition-colors ${
                        kkDetailSelectedTplId === 'ALL'
                          ? 'bg-[#093275] text-white border-[#093275]'
                          : 'bg-white text-[#1F2937] border-slate-200 hover:bg-blue-50'
                      }`}
                    >
                      Semua Kontrol Kerja ({allStaffLogs.length})
                    </button>
                    {staffTpls.map((t) => {
                      const tplLogs = allStaffLogs.filter((l) => l.templateId === t.id);
                      const active = kkDetailSelectedTplId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setKkDetailSelectedTplId(t.id);
                            setKkExpandedLogId(tplLogs[0]?.id || null);
                          }}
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
                          {(() => {
                            const staffLinkedKpi = getTemplateKpiIds(t)
                              .map((kid) => kpis.find((k) => k.id === kid && k.staffId === kkDetailStaffId))
                              .find(Boolean);
                            if (!staffLinkedKpi) return null;
                            const kLabel = formatKpiLabel(staffLinkedKpi.namaKpi, staffLinkedKpi.nomorKpi);
                            return (
                              <span className={`text-[10px] block mt-0.5 font-semibold ${active ? 'text-blue-100' : 'text-[#093275]'}`}>
                                Terhubung KPI: {kLabel}
                              </span>
                            );
                          })()}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {filteredStaffLogs.length === 0 ? (
                  <div className="py-8 text-center text-[#6B7280] bg-slate-50 rounded-xl border border-slate-200">
                    Pegawai ini belum mengisi{' '}
                    {kkDetailSelectedTplId === 'ALL' ? 'Kontrol Kerja' : activeTpl?.nama || 'Kontrol Kerja ini'} pada bulan{' '}
                    {monthLabel}.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredStaffLogs.map((l) => {
                      const tpl = kontrolTemplates.find((t) => t.id === l.templateId);
                      const safeDoc = normalizeSafeDocUrl(l.dokumentasiUrl);
                      const isExpanded = kkDetailSelectedTplId !== 'ALL' || kkExpandedLogId === l.id;
                      return (
                        <div key={l.id} className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50/40">
                          <div className="p-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-xs text-[#1F2937]">{tpl?.nama || l.templateId}</span>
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
                                {formatTanggalID(l.tanggal)} · Submit {l.submittedAt || '-'} · Capaian{' '}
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
                                      title: `Dokumentasi Kontrol Kerja — ${staffName} (${tpl?.nama || l.templateId})`,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-[#093275] font-semibold hover:bg-blue-100 text-[11px]"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  Dokumentasi
                                </button>
                              )}
                              {kkDetailSelectedTplId === 'ALL' && (
                                <button
                                  type="button"
                                  onClick={() => setKkExpandedLogId(isExpanded ? null : l.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#093275] hover:bg-[#062152] text-white font-semibold text-[11px]"
                                >
                                  <Eye className="w-3 h-3" />
                                  {isExpanded ? 'Tutup Isian' : 'Cek Isian'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  const parsedTpl = parseKontrolTemplateChecklist(tpl?.checklist || []);
                                  setKkLogEditModal({
                                    log: l,
                                    tpl,
                                    tanggal: l.tanggal,
                                    checkedItems: [...l.checkedItems],
                                    itemValues: [...(l.itemValues || l.checkedItems.map(() => null))],
                                    itemNotes: l.checkedItems.map((_, i) => l.itemNotes?.[i] || ''),
                                    tableResponses:
                                      parsedTpl.templateMode === 'table' && parsedTpl.table
                                        ? parsedTpl.table.rows.map((_, i) => parseTableRowResponse(l.itemNotes?.[i]))
                                        : undefined,
                                    subItemChecks: (tpl?.checklist || l.checkedItems.map(() => '')).map((raw, i) => {
                                      const parsed = parseKontrolChecklistItem(raw);
                                      return parsed.subItems.map((_, si) => Boolean(l.subItemChecks?.[i]?.[si]));
                                    }),
                                    catatan: l.catatan || '',
                                    dokumentasiUrl: l.dokumentasiUrl || '',
                                    isTerlambat: Boolean(l.isTerlambat),
                                  });
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[#374151] font-semibold text-[11px]"
                                title="Edit isian kontrol kerja"
                              >
                                <Edit3 className="w-3 h-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDelete({
                                    label: `Hapus isian Kontrol Kerja "${tpl?.nama || l.templateId}" milik ${staffName} tanggal ${formatTanggalID(l.tanggal)}?`,
                                    onConfirm: async () => {
                                      await deleteKontrolLog(l.id);
                                      onFeedback('ok', 'Catatan Kontrol Kerja dihapus.');
                                      await loadData();
                                    },
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 font-semibold text-[11px]"
                                title="Hapus isian kontrol kerja"
                              >
                                <Trash2 className="w-3 h-3" />
                                Hapus
                              </button>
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
                  onClick={() =>
                    void downloadKontrolKerjaRekapPdf({
                      schoolName,
                      staff: {
                        namaLengkap: staffName,
                        jabatan: staffJabatan,
                        jenisPegawai: staffObj?.jenisPegawai,
                        niy: staffObj?.niy,
                      },
                      periodLabel: monthLabel,
                      templates: kkDetailSelectedTplId === 'ALL' ? staffTpls : activeTpl ? [activeTpl] : staffTpls,
                      logs: filteredStaffLogs,
                      kpis,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF Rekap
                </button>
                <button
                  type="button"
                  onClick={() => setKkDetailStaffId(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-[#374151] hover:bg-slate-100"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Edit Kontrol Kerja Log Modal */}
      {kkLogEditModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-3 sm:p-4"
          onClick={() => setKkLogEditModal(null)}
        >
              <div
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden text-xs"
              >
                <div className="bg-[#093275] text-white px-5 py-3.5 flex items-center justify-between shrink-0">
                  <div>
                    <h3 className="font-bold text-sm">Edit Isian Kontrol Kerja</h3>
                    <p className="text-[11px] text-blue-100">
                      {kkLogEditModal.log.staffNama} · {kkLogEditModal.tpl?.nama || kkLogEditModal.log.templateId}
                    </p>
                  </div>
                  <button type="button" onClick={() => setKkLogEditModal(null)}>
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSaving(true);
                    try {
                      const editParsedTpl = parseKontrolTemplateChecklist(kkLogEditModal.tpl?.checklist || []);
                      const finalItemNotes =
                        editParsedTpl.templateMode === 'table' &&
                        editParsedTpl.table &&
                        kkLogEditModal.tableResponses
                          ? editParsedTpl.table.rows.map((_, rIdx) =>
                              serializeTableRowResponse(kkLogEditModal.tableResponses?.[rIdx] || {})
                            )
                          : kkLogEditModal.itemNotes;
                      await updateKontrolLog(kkLogEditModal.log.id, {
                        tanggal: kkLogEditModal.tanggal,
                        checkedItems: kkLogEditModal.checkedItems,
                        itemValues: kkLogEditModal.itemValues,
                        itemNotes: finalItemNotes,
                        subItemChecks: kkLogEditModal.subItemChecks,
                        catatan: kkLogEditModal.catatan,
                        dokumentasiUrl: kkLogEditModal.dokumentasiUrl,
                        isTerlambat: kkLogEditModal.isTerlambat,
                      });
                      setKkLogEditModal(null);
                      onFeedback('ok', 'Catatan Kontrol Kerja berhasil diperbarui.');
                      await loadData();
                    } catch (err) {
                      onFeedback('err', err instanceof Error ? err.message : 'Gagal memperbarui catatan Kontrol Kerja.');
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="p-5 space-y-3 overflow-y-auto flex-1"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold mb-1">Tanggal Pengisian</label>
                      <input
                        type="date"
                        required
                        value={kkLogEditModal.tanggal}
                        onChange={(e) => setKkLogEditModal({ ...kkLogEditModal, tanggal: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300"
                      />
                    </div>
                    <div className="flex items-end pb-1">
                      <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 w-full cursor-pointer">
                        <input
                          type="checkbox"
                          checked={kkLogEditModal.isTerlambat}
                          onChange={(e) => setKkLogEditModal({ ...kkLogEditModal, isTerlambat: e.target.checked })}
                        />
                        <span className="font-semibold text-[#374151]">Tandai Terlambat</span>
                      </label>
                    </div>
                  </div>

                  {(() => {
                    const editParsedTpl = parseKontrolTemplateChecklist(kkLogEditModal.tpl?.checklist || []);
                    if (editParsedTpl.templateMode === 'table' && editParsedTpl.table) {
                      const currentResponses =
                        kkLogEditModal.tableResponses ||
                        editParsedTpl.table.rows.map((_, i) => parseTableRowResponse(kkLogEditModal.itemNotes?.[i]));
                      return (
                        <KontrolTableFiller
                          table={editParsedTpl.table}
                          responses={currentResponses}
                          onChange={(rIdx, colId, value) => {
                            const nextResp = editParsedTpl.table!.rows.map((_, idx) => ({
                              ...(currentResponses[idx] || {}),
                            }));
                            nextResp[rIdx] = { ...(nextResp[rIdx] || {}), [colId]: value };
                            setKkLogEditModal({ ...kkLogEditModal, tableResponses: nextResp });
                          }}
                        />
                      );
                    }
                    return (
                  <div className="border border-slate-300 rounded-xl overflow-x-auto">
                    <table className="w-full min-w-[600px] border-collapse text-[11px] text-left">
                      <thead className="bg-slate-200 text-[#1F2937]">
                        <tr>
                          <th className="py-2 px-2.5 w-8 text-center border border-slate-300">No</th>
                          <th className="py-2 px-2.5 border border-slate-300">Kegiatan &amp; Sub-Rincian</th>
                          <th className="py-2 px-2.5 text-center w-48 border border-slate-300">Checklist / Kuantitas</th>
                          <th className="py-2 px-2.5 w-48 border border-slate-300">Catatan</th>
                        </tr>
                      </thead>
                      <tbody>
                        {kkLogEditModal.checkedItems.map((checked, idx) => {
                          const rowBgClass = idx % 2 === 0 ? 'bg-white' : 'bg-slate-50';
                          const raw = kkLogEditModal.tpl?.checklist[idx] || `Kegiatan ${idx + 1}`;
                          const parsed = parseKontrolChecklistItem(raw);
                          const renderEditKegiatanCell = () => (
                            <div className="space-y-1.5">
                              <p className="font-medium text-[#1F2937]">{parsed.kegiatan}</p>
                              {parsed.subItems.length > 0 && (
                                <div className="grid grid-cols-1 gap-1">
                                  {parsed.subItems.map((sub, sIdx) => {
                                    const subOk = Boolean(kkLogEditModal.subItemChecks?.[idx]?.[sIdx]);
                                    return (
                                      <label
                                        key={sIdx}
                                        className="flex items-center gap-1.5 rounded border border-slate-200 bg-white px-2 py-1 text-[10px] cursor-pointer"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={subOk}
                                          onChange={(e) => {
                                            const nextSubs = kkLogEditModal.subItemChecks.map((r) => [...r]);
                                            while (nextSubs.length <= idx) nextSubs.push([]);
                                            const rowArr = [...(nextSubs[idx] || [])];
                                            while (rowArr.length < parsed.subItems.length) rowArr.push(false);
                                            rowArr[sIdx] = e.target.checked;
                                            nextSubs[idx] = rowArr;
                                            setKkLogEditModal({ ...kkLogEditModal, subItemChecks: nextSubs });
                                          }}
                                        />
                                        <span>{sub.label}</span>
                                      </label>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                          const renderEditNoteCell = () => (
                            <td className="py-2 px-2.5 border border-slate-300 align-top">
                              <textarea
                                rows={2}
                                value={kkLogEditModal.itemNotes?.[idx] || ''}
                                onChange={(e) => {
                                  const nextNotes = [...(kkLogEditModal.itemNotes || [])];
                                  while (nextNotes.length <= idx) nextNotes.push('');
                                  nextNotes[idx] = e.target.value;
                                  setKkLogEditModal({ ...kkLogEditModal, itemNotes: nextNotes });
                                }}
                                placeholder="Catatan..."
                                className="w-full px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px]"
                              />
                            </td>
                          );
                          if (parsed.mode === 'quantity') {
                            const qVal = Number(kkLogEditModal.itemValues?.[idx] ?? 0);
                            const qtyOpts =
                              parsed.maxQuantity <= 500
                                ? Array.from({ length: parsed.maxQuantity + 1 }, (_, n) => n)
                                : null;
                            return (
                              <tr key={idx} className={`${rowBgClass} align-top`}>
                                <td className="py-2 px-2.5 text-center font-mono-tabular text-[#4B5563] border border-slate-300">{idx + 1}</td>
                                <td className="py-2 px-2.5 border border-slate-300">{renderEditKegiatanCell()}</td>
                                <td className="py-2 px-2.5 text-center border border-slate-300">
                                  {qtyOpts ? (
                                    <select
                                      value={String(Math.max(0, Math.min(parsed.maxQuantity, qVal)))}
                                      onChange={(e) => {
                                        const num = Number(e.target.value);
                                        const nextVals = [...kkLogEditModal.itemValues];
                                        const nextChecked = [...kkLogEditModal.checkedItems];
                                        nextVals[idx] = num;
                                        nextChecked[idx] = num >= parsed.maxQuantity;
                                        setKkLogEditModal({
                                          ...kkLogEditModal,
                                          itemValues: nextVals,
                                          checkedItems: nextChecked,
                                        });
                                      }}
                                      className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold"
                                    >
                                      {qtyOpts.map((n) => (
                                        <option key={n} value={String(n)}>
                                          {n}/{parsed.maxQuantity}{parsed.satuan ? ` ${parsed.satuan}` : ''}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <div className="inline-flex items-center gap-1">
                                      <input
                                        type="number"
                                        min={0}
                                        max={parsed.maxQuantity}
                                        value={qVal}
                                        onChange={(e) => {
                                          const num = Math.max(0, Math.min(parsed.maxQuantity, Math.round(Number(e.target.value) || 0)));
                                          const nextVals = [...kkLogEditModal.itemValues];
                                          const nextChecked = [...kkLogEditModal.checkedItems];
                                          nextVals[idx] = num;
                                          nextChecked[idx] = num >= parsed.maxQuantity;
                                          setKkLogEditModal({
                                            ...kkLogEditModal,
                                            itemValues: nextVals,
                                            checkedItems: nextChecked,
                                          });
                                        }}
                                        className="w-16 px-2 py-1 rounded-lg border border-slate-300 text-center font-bold"
                                      />
                                      <span className="font-bold">/ {parsed.maxQuantity} {parsed.satuan}</span>
                                    </div>
                                  )}
                                </td>
                                {renderEditNoteCell()}
                              </tr>
                            );
                          }
                          return (
                            <tr key={idx} className={`${rowBgClass} align-top`}>
                              <td className="py-2 px-2.5 text-center font-mono-tabular text-[#4B5563] border border-slate-300">{idx + 1}</td>
                              <td className="py-2 px-2.5 border border-slate-300">{renderEditKegiatanCell()}</td>
                              <td className="py-2 px-2.5 border border-slate-300">
                                <div className="grid grid-cols-2 gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = [...kkLogEditModal.checkedItems];
                                      next[idx] = true;
                                      setKkLogEditModal({ ...kkLogEditModal, checkedItems: next });
                                    }}
                                    className={`px-2 py-1 rounded-lg border font-bold text-[10px] ${
                                      checked
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : 'bg-white text-[#4B5563] border-slate-200 hover:bg-emerald-50'
                                    }`}
                                  >
                                    {parsed.positifLabel}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = [...kkLogEditModal.checkedItems];
                                      next[idx] = false;
                                      setKkLogEditModal({ ...kkLogEditModal, checkedItems: next });
                                    }}
                                    className={`px-2 py-1 rounded-lg border font-bold text-[10px] ${
                                      !checked
                                        ? 'bg-rose-600 text-white border-rose-600'
                                        : 'bg-white text-[#4B5563] border-slate-200 hover:bg-rose-50'
                                    }`}
                                  >
                                    {parsed.negatifLabel}
                                  </button>
                                </div>
                              </td>
                              {renderEditNoteCell()}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                    );
                  })()}

                  <div>
                    <label className="block font-bold mb-1">Catatan Pelaksanaan secara umum.</label>
                    <textarea
                      rows={2}
                      value={kkLogEditModal.catatan}
                      onChange={(e) => setKkLogEditModal({ ...kkLogEditModal, catatan: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>

              <div>
                <label className="block font-bold mb-1">Tautan Dokumentasi (Opsional)</label>
                <input
                  type="text"
                  value={kkLogEditModal.dokumentasiUrl}
                  onChange={(e) => setKkLogEditModal({ ...kkLogEditModal, dokumentasiUrl: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setKkLogEditModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Berita Acara Signature Inspect Modal */}
      {baSigInspect && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 short-landscape:p-2 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden text-xs">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-sm">Bukti TTD Berita Acara</h3>
              <button type="button" onClick={() => setBaSigInspect(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 short-landscape:p-4 space-y-3 overflow-y-auto">
              <p><strong>Pegawai:</strong> {baSigInspect.staffNama}</p>
              <p><strong>Perihal / Kegiatan:</strong> {baSigInspect.kegiatan}</p>
              <p><strong>Tanggal Berita Acara:</strong> {formatTanggalID(baSigInspect.tanggal)}</p>
              <p><strong>Waktu TTD:</strong> {baSigInspect.signedAt || '-'}</p>
              {baSigInspect.signatureDataUrl && (
                <div className="border border-slate-200 rounded-xl p-2 bg-white text-center">
                  <img
                    src={baSigInspect.signatureDataUrl}
                    alt={`TTD ${baSigInspect.staffNama}`}
                    className="max-h-44 mx-auto object-contain"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dokumentasi Preview Modal */}
      <DokumentasiModal doc={docPreview} onClose={() => setDocPreview(null)} />
    </div>
  );
};
