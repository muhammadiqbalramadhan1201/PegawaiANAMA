import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Activity as ActivityIcon,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  Briefcase,
  Calendar,
  CalendarCheck,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Compass,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  Home,
  Image as ImageIcon,
  Info,
  KeyRound,
  ListTodo,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  MessageCircle,
  Moon,
  Paperclip,
  PenTool,
  RefreshCw,
  Search,
  Sun,
  Trash2,
  User,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  apiGet,
  apiPost,
  deleteTeachingJournal,
  getDashboardSummary,
  getEmployeeActivityFeed,
  listAttendancePublicByDate,
  listBeritaAcara,
  listIzinKeluar,
  listKepalaUnitCuti,
  listActivityActionsByActivity,
  listMyActivities,
  listMyActivityActions,
  listMyAttendance,
  listMyCuti,
  listMyIzin,
  listMyJournals,
  listMyPayrollSignatures,
  listMyPublishedPayrolls,
  listStaffDirectory,
  markKinerjaNotificationRead,
  reviewCutiStage2KepalaUnit,
  saveTeachingJournal,
  signBeritaAcara,
  signPayrollRecord,
  submitActivityAction,
  submitCutiRequest,
  submitIzinKeluar,
  submitIzinRequest,
  updateOwnProfile,
  uploadStaffDocument,
  type DashboardSummaryResponse,
} from '../lib/apiService';
import { collectClientDeviceInfo } from '../lib/deviceInfo';
import { downloadSlipGajiPdf } from '../lib/pdf';
import {
  ATTENDANCE_LATE_TOLERANCE_MINUTES,
  calculatePeriodWorkHours,
  computeDurationLabel,
  countLeaveDaysBySchedule,
  formatActivitySignLockedMessage,
  formatRupiah,
  formatTanggalHariID,
  formatTanggalID,
  formatTanggalRentangHariID,
  formatTanggalRentangID,
  formatWhatsAppUrl,
  generateId,
  getAcademicYearOptions,
  getAttendancePeriodDates,
  getCurrentAcademicYear,
  getDayKeyFromIsoDate,
  getEffectiveStatusMasuk,
  getJakartaDateParts,
  getStatusBadgeClass,
  HARI_LIST,
  hasActivityStarted,
  NAMA_BULAN,
  normalizeSafeDocUrl,
  parseJamToMinutes,
  parseLocationWithLink,
  sanitizeSafeUrl,
  toJournalTimeInputValue,
} from '../lib/utils';
import type {
  Activity,
  ActivityAction,
  AttendancePublicSummary,
  AttendanceRecord,
  BeritaAcaraRecord,
  CutiRequest,
  EmployeeActivityFeedItem,
  IzinKeluarRecord,
  IzinRequest,
  PayrollRecord,
  PayrollSignature,
  SchoolSettings,
  StaffDirectoryEntry,
  StaffProfile,
  TeachingJournal,
} from '../types/app';
import { ChangePasswordModal } from './ChangePasswordModal';
import { DokumentasiModal, type DokumentasiPreviewItem } from './DokumentasiModal';
import { SignaturePadModal } from './SignaturePadModal';
import { SlipGajiModal } from './SlipGajiModal';
import { SuratPerizinanModal, type SuratPerizinanTarget } from './SuratPerizinanModal';
import { KinerjaEmployeeView, type KinerjaEmployeeSubtab } from './kinerja/KinerjaEmployeeView';
import { AUTO_APP_VERSION } from '../lib/appVersion';
import { useTheme } from '../hooks/useTheme';
import { PWAInstallButton } from './PWAInstallButton';
import { PushNotificationButton } from './PushNotificationButton';
import {
  BackNavigationProvider,
  useBackNavigationContext,
  useDashboardBackNavigation,
  useRegisterBackOverlay,
} from '../hooks/useDashboardBackNavigation';

type EmpTab =
  | 'awal'
  | 'kinerja'
  | 'manajemen'
  | 'kegiatan'
  | 'profil'
  | 'ttd'
  | 'kontrol_kerja'
  | 'jurnal_mengajar'
  | 'kepala_unit'
  | 'riwayat';

interface EmployeeDashboardProps {
  staff: StaffProfile;
  school: SchoolSettings;
  isAdminPreview?: boolean;
  onRefreshProfile: () => Promise<void>;
  onLogout: () => Promise<void>;
}

const EmployeeDashboardContent: React.FC<EmployeeDashboardProps> = ({
  staff,
  school,
  isAdminPreview = false,
  onRefreshProfile,
  onLogout,
}) => {
  const [tab, setTab] = useState<EmpTab>('awal');
  const [tabHistory, setTabHistory] = useState<EmpTab[]>([]);
  const [kepalaUnitSection, setKepalaUnitSection] = useState<'cuti' | 'penilaian_kpi' | 'pelihat'>('cuti');
  const [kinerjaSubtabActive, setKinerjaSubtabActive] = useState<KinerjaEmployeeSubtab | null>(null);
  const [kinerjaInitialSubtab, setKinerjaInitialSubtab] = useState<KinerjaEmployeeSubtab | undefined>(undefined);
  const [kinerjaResetKey, setKinerjaResetKey] = useState(0);
  const { overlayCount, closeAllOverlays, setDashboardHandler, setStepBackHandler } =
    useBackNavigationContext();
  const [clock, setClock] = useState(() => getJakartaDateParts());
  const isFreelance = staff.jenisPegawai === 'Pegawai Freelance';
  const { isDark, toggleTheme } = useTheme();
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [dismissedPhotoReminder, setDismissedPhotoReminder] = useState(false);
  const statusFeedBodyRef = useRef<HTMLDivElement | null>(null);
  const colleaguesBodyRef = useRef<HTMLDivElement | null>(null);

  // Data state
  const [myAttendance, setMyAttendance] = useState<AttendanceRecord[]>([]);
  const [myIzin, setMyIzin] = useState<IzinRequest[]>([]);
  const [myCuti, setMyCuti] = useState<CutiRequest[]>([]);
  const [kepalaUnitQueue, setKepalaUnitQueue] = useState<CutiRequest[]>([]);
  const [myPayrolls, setMyPayrolls] = useState<PayrollRecord[]>([]);
  const [myPayrollSigs, setMyPayrollSigs] = useState<PayrollSignature[]>([]);
  const [myActivities, setMyActivities] = useState<Activity[]>([]);
  const [myActivityActions, setMyActivityActions] = useState<ActivityAction[]>([]);
  const [myJournals, setMyJournals] = useState<TeachingJournal[]>([]);
  const [directory, setDirectory] = useState<StaffDirectoryEntry[]>([]);
  const [colleaguePublicAtt, setColleaguePublicAtt] = useState<AttendancePublicSummary[]>([]);
  const [myBeritaAcara, setMyBeritaAcara] = useState<BeritaAcaraRecord[]>([]);
  const [myIzinKeluar, setMyIzinKeluar] = useState<IzinKeluarRecord[]>([]);
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummaryResponse | null>(null);

  // Modals & Interactive states
  const [showChangePwd, setShowChangePwd] = useState(Boolean(staff.mustChangePassword) && !isAdminPreview);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showVisiMisiModal, setShowVisiMisiModal] = useState(false);
  const [showTugasModal, setShowTugasModal] = useState(false);
  const [showStatusFeedModal, setShowStatusFeedModal] = useState(false);
  const [showColleaguesModal, setShowColleaguesModal] = useState(false);
  const [colleagueSearch, setColleagueSearch] = useState('');
  const [showTanggalPentingModal, setShowTanggalPentingModal] = useState(false);
  const [returnToTanggalPenting, setReturnToTanggalPenting] = useState(false);
  const [selectedColleagueProfile, setSelectedColleagueProfile] = useState<StaffDirectoryEntry | null>(null);
  const [showIzinModal, setShowIzinModal] = useState(false);
  const [showIzinKeluarModal, setShowIzinKeluarModal] = useState(false);
  const [showIzinKeluarHistory, setShowIzinKeluarHistory] = useState(false);
  const [showCutiModal, setShowCutiModal] = useState(false);
  const [statusFeedItems, setStatusFeedItems] = useState<EmployeeActivityFeedItem[]>([]);
  const [statusFeedLoading, setStatusFeedLoading] = useState(false);
  const [viewingPermitForm, setViewingPermitForm] = useState<{
    target: SuratPerizinanTarget;
    canDownload: boolean;
  } | null>(null);
  const [copiedPermitKey, setCopiedPermitKey] = useState<string | null>(null);
  const [sentPermitMap, setSentPermitMap] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(`permit_wa_sent_${staff.id}`);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const toggleSentPermitKey = (key: string, nextVal: boolean) => {
    setSentPermitMap((prev) => {
      const updated = { ...prev, [key]: nextVal };
      try {
        localStorage.setItem(`permit_wa_sent_${staff.id}`, JSON.stringify(updated));
      } catch {
        // ignore storage errors
      }
      return updated;
    });
  };
  const [showCheckOutConfirm, setShowCheckOutConfirm] = useState(false);
  const [showForceCheckOutConfirm, setShowForceCheckOutConfirm] = useState(false);
  const [earlyOutReason, setEarlyOutReason] = useState('');
  const [showLateCheckInModal, setShowLateCheckInModal] = useState(false);
  const [lateReason, setLateReason] = useState('');
  const [showHolidayCheckInModal, setShowHolidayCheckInModal] = useState(false);
  const [holidayReason, setHolidayReason] = useState('');
  const [riwayatTab, setRiwayatTab] = useState<'absensi' | 'perizinan'>('absensi');
  const [seenAttMap, setSeenAttMap] = useState<Record<string, string>>({});
  const [seenTgpKeys, setSeenTgpKeys] = useState<string[]>([]);
  const [seenActivityKeys, setSeenActivityKeys] = useState<string[]>([]);
  const [showJournalModal, setShowJournalModal] = useState(false);
  const [editingJournal, setEditingJournal] = useState<TeachingJournal | null>(null);
  const [selectedPayrollSlip, setSelectedPayrollSlip] = useState<PayrollRecord | null>(null);
  const [signingPayroll, setSigningPayroll] = useState<PayrollRecord | null>(null);
  const [signingBeritaAcara, setSigningBeritaAcara] = useState<BeritaAcaraRecord | null>(null);
  const [baDocPreview, setBaDocPreview] = useState<DokumentasiPreviewItem | null>(null);
  const [signingActivity, setSigningActivity] = useState<Activity | null>(null);
  const [izinActivityTarget, setIzinActivityTarget] = useState<Activity | null>(null);
  const [activityIzinReason, setActivityIzinReason] = useState('');
  const [activitySaran, setActivitySaran] = useState('');
  const [saranActivityTarget, setSaranActivityTarget] = useState<{ activity: Activity; saran: string } | null>(null);
  const [previewActivityPhoto, setPreviewActivityPhoto] = useState<{ url: string; title: string } | null>(null);
  const [kegiatanPage, setKegiatanPage] = useState(1);
  const [kuCutiFilter, setKuCutiFilter] = useState<'ALL' | 'MENUNGGU' | 'SELESAI'>('ALL');
  const [inspectActivity, setInspectActivity] = useState<Activity | null>(null);
  const [inspectActivityActions, setInspectActivityActions] = useState<ActivityAction[]>([]);
  const [inspectActivityLoading, setInspectActivityLoading] = useState(false);
  const [inspectActivityError, setInspectActivityError] = useState<string | null>(null);
  const [inspectActivitySearch, setInspectActivitySearch] = useState('');
  const [inspectActivitySigUrl, setInspectActivitySigUrl] = useState<string | null>(null);
  const kegiatanSectionRef = useRef<HTMLElement | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Filters
  const [payrollYearFilter, setPayrollYearFilter] = useState(getCurrentAcademicYear());
  const [journalYearFilter, setJournalYearFilter] = useState(getCurrentAcademicYear());
  const [attAcademicYearFilter, setAttAcademicYearFilter] = useState(getCurrentAcademicYear());
  const [attMonthFilter, setAttMonthFilter] = useState<number | 'ALL'>(() => {
    const j = getJakartaDateParts();
    return j.day >= 26 ? (j.month === 12 ? 1 : j.month + 1) : j.month;
  });

  // Profile editable fields
  const [editNoWa, setEditNoWa] = useState(staff.noWa || '');
  const [editAlamat, setEditAlamat] = useState(staff.alamatRumah || '');
  const [editPendidikan, setEditPendidikan] = useState(staff.pendidikanTerakhir || '');
  const [editFotoUrl, setEditFotoUrl] = useState(staff.fotoProfilUrl || '');
  const [uploadingFoto, setUploadingFoto] = useState(false);

  useEffect(() => {
    setEditNoWa(staff.noWa || '');
    setEditAlamat(staff.alamatRumah || '');
    setEditPendidikan(staff.pendidikanTerakhir || '');
    setEditFotoUrl(staff.fotoProfilUrl || '');
  }, [staff.noWa, staff.alamatRumah, staff.pendidikanTerakhir, staff.fotoProfilUrl]);

  // Izin form
  const [izinTanggal, setIzinTanggal] = useState(getJakartaDateParts().isoDate);
  const [izinJenis, setIzinJenis] = useState('Sakit');
  const [izinAlasan, setIzinAlasan] = useState('');
  const [izinPenggantiId, setIzinPenggantiId] = useState('');
  const [izinTugas, setIzinTugas] = useState('');
  const [izinLampiranUrl, setIzinLampiranUrl] = useState('');
  const [uploadingIzinLampiran, setUploadingIzinLampiran] = useState(false);
  const [izinSetuju, setIzinSetuju] = useState(false);

  // Cuti form
  const [cutiMulai, setCutiMulai] = useState(getJakartaDateParts().isoDate);
  const [cutiAkhir, setCutiAkhir] = useState(getJakartaDateParts().isoDate);
  const [cutiJenis, setCutiJenis] = useState('Cuti Tahunan');
  const [cutiAlasan, setCutiAlasan] = useState('');
  const [cutiKepalaId, setCutiKepalaId] = useState('');
  const [cutiPenggantiId, setCutiPenggantiId] = useState('');
  const [cutiTugas, setCutiTugas] = useState('');
  const [cutiLampiranUrl, setCutiLampiranUrl] = useState('');
  const [uploadingCutiLampiran, setUploadingCutiLampiran] = useState(false);
  const [cutiSetuju, setCutiSetuju] = useState(false);

  // Journal form
  const [jrnTanggal, setJrnTanggal] = useState(getJakartaDateParts().isoDate);
  const [jrnMapel, setJrnMapel] = useState('');
  const [jrnSantriKelas, setJrnSantriKelas] = useState('');
  const [jrnMateri, setJrnMateri] = useState('');
  const [jrnAbsen, setJrnAbsen] = useState('');
  const [jrnJamMulai, setJrnJamMulai] = useState('07:30');
  const [jrnJamSelesai, setJrnJamSelesai] = useState('09:00');
  const [jrnTahunAjaran, setJrnTahunAjaran] = useState(getCurrentAcademicYear());

  // Izin Keluar Ma'had form
  const [izkTanggal, setIzkTanggal] = useState(getJakartaDateParts().isoDate);
  const [izkKeperluan, setIzkKeperluan] = useState('');
  const [izkJamMulai, setIzkJamMulai] = useState('08:00');
  const [izkJamSelesai, setIzkJamSelesai] = useState('09:00');
  const [izkPelimpahan, setIzkPelimpahan] = useState('');

  // Kepala Unit note
  const [kuNoteMap, setKuNoteMap] = useState<Record<string, string>>({});

  // Live clock synced with Asia/Jakarta
  useEffect(() => {
    const id = setInterval(() => setClock(getJakartaDateParts()), 1000);
    return () => clearInterval(id);
  }, []);

  // Register all modal/form/detail overlays for single-step Back to Dashboard
  useRegisterBackOverlay(showIzinModal, () => setShowIzinModal(false));
  useRegisterBackOverlay(showIzinKeluarModal, () => setShowIzinKeluarModal(false));
  useRegisterBackOverlay(showCutiModal, () => setShowCutiModal(false));
  useRegisterBackOverlay(showStatusFeedModal, () => {
    setSelectedColleagueProfile(null);
    setShowStatusFeedModal(false);
  });
  useRegisterBackOverlay(showColleaguesModal, () => {
    setSelectedColleagueProfile(null);
    setShowColleaguesModal(false);
  });
  useRegisterBackOverlay(showTanggalPentingModal, () => setShowTanggalPentingModal(false));
  useRegisterBackOverlay(showProfileModal, () => setShowProfileModal(false));
  useRegisterBackOverlay(showVisiMisiModal, () => setShowVisiMisiModal(false));
  useRegisterBackOverlay(showTugasModal, () => setShowTugasModal(false));
  useRegisterBackOverlay(showJournalModal, () => {
    setShowJournalModal(false);
    setEditingJournal(null);
  });
  useRegisterBackOverlay(Boolean(selectedPayrollSlip), () => setSelectedPayrollSlip(null));
  useRegisterBackOverlay(Boolean(signingPayroll), () => setSigningPayroll(null));
  useRegisterBackOverlay(Boolean(signingBeritaAcara), () => setSigningBeritaAcara(null));
  useRegisterBackOverlay(Boolean(baDocPreview), () => setBaDocPreview(null));
  useRegisterBackOverlay(Boolean(viewingPermitForm), () => setViewingPermitForm(null));
  useRegisterBackOverlay(Boolean(signingActivity), () => {
    setSigningActivity(null);
    setActivitySaran('');
    setReturnToTanggalPenting(false);
  });
  useRegisterBackOverlay(Boolean(izinActivityTarget), () => {
    setIzinActivityTarget(null);
    setActivitySaran('');
    setReturnToTanggalPenting(false);
  });
  useRegisterBackOverlay(Boolean(saranActivityTarget), () => {
    setSaranActivityTarget(null);
    setReturnToTanggalPenting(false);
  });
  useRegisterBackOverlay(Boolean(previewActivityPhoto), () => {
    setPreviewActivityPhoto(null);
    setReturnToTanggalPenting(false);
  });
  useRegisterBackOverlay(Boolean(inspectActivitySigUrl), () => setInspectActivitySigUrl(null));
  useRegisterBackOverlay(Boolean(inspectActivity), () => {
    setInspectActivity(null);
    setInspectActivitySearch('');
    setInspectActivityError(null);
  });
  useRegisterBackOverlay(showCheckOutConfirm, () => setShowCheckOutConfirm(false));
  useRegisterBackOverlay(showForceCheckOutConfirm, () => setShowForceCheckOutConfirm(false));
  useRegisterBackOverlay(showLateCheckInModal, () => setShowLateCheckInModal(false));
  useRegisterBackOverlay(showHolidayCheckInModal, () => setShowHolidayCheckInModal(false));
  useRegisterBackOverlay(showChangePwd && !Boolean(staff.mustChangePassword), () => setShowChangePwd(false));

  const tabRef = useRef<EmpTab>(tab);
  tabRef.current = tab;
  const tabHistoryRef = useRef<EmpTab[]>(tabHistory);
  tabHistoryRef.current = tabHistory;

  const scrollToTopInstant = useCallback(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, []);

  const navigateTab = useCallback(
    (nextTab: EmpTab) => {
      const prev = tabRef.current;
      if (nextTab === 'awal') {
        setTabHistory([]);
      } else if (prev !== nextTab) {
        setTabHistory((hist) => (hist[hist.length - 1] === prev ? hist : [...hist, prev].slice(-12)));
      }
      setTab(nextTab);
      if (nextTab !== 'kinerja') {
        setKinerjaSubtabActive(null);
      }
      scrollToTopInstant();
    },
    [scrollToTopInstant]
  );

  const stepBackToPreviousTab = useCallback(() => {
    const hist = tabHistoryRef.current;
    const prevTab = hist.length > 0 ? hist[hist.length - 1] : 'awal';
    setTabHistory(hist.slice(0, -1));
    setTab(prevTab);
    if (prevTab !== 'kinerja') {
      setKinerjaSubtabActive(null);
    }
    scrollToTopInstant();
  }, [scrollToTopInstant]);

  const isAtDashboard = tab === 'awal' && overlayCount === 0;
  const goToDashboard = useCallback(() => {
    closeAllOverlays();
    setTabHistory([]);
    setTab('awal');
    setKinerjaSubtabActive(null);
    scrollToTopInstant();
  }, [closeAllOverlays, scrollToTopInstant]);

  useLayoutEffect(() => {
    scrollToTopInstant();
  }, [tab, riwayatTab, scrollToTopInstant]);

  useLayoutEffect(() => {
    if (statusFeedBodyRef.current) {
      statusFeedBodyRef.current.scrollTop = 0;
    }
    if (colleaguesBodyRef.current) {
      colleaguesBodyRef.current.scrollTop = 0;
    }
  }, [showStatusFeedModal, showColleaguesModal, selectedColleagueProfile]);

  useEffect(() => {
    setDashboardHandler(goToDashboard);
    setStepBackHandler(stepBackToPreviousTab);
  }, [setDashboardHandler, goToDashboard, setStepBackHandler, stepBackToPreviousTab]);

  useDashboardBackNavigation({
    isAtDashboard,
    onStepBack: stepBackToPreviousTab,
    onReturnToDashboard: goToDashboard,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const serverTime = await apiGet<{ isoDate: string }>('/api/server-time').catch(() => null);
      const todayIso = serverTime?.isoDate || getJakartaDateParts().isoDate;

      const [
        att,
        izin,
        cuti,
        payrolls,
        sigs,
        acts,
        actActions,
        journals,
        dir,
        pubAtt,
        baList,
        dashSum,
      ] = await Promise.all([
        listMyAttendance(staff.uid),
        listMyIzin(staff.uid),
        listMyCuti(staff.uid),
        listMyPublishedPayrolls(staff.uid),
        listMyPayrollSignatures(staff.uid),
        listMyActivities(staff.uid),
        listMyActivityActions(staff.uid),
        listMyJournals(staff.uid),
        listStaffDirectory(),
        listAttendancePublicByDate(todayIso),
        listBeritaAcara(false).catch(() => [] as BeritaAcaraRecord[]),
        getDashboardSummary().catch(() => null),
      ]);

      setMyAttendance(att);
      setMyIzin(izin);
      setMyCuti(cuti);
      setMyPayrolls(payrolls);
      setMyPayrollSigs(sigs);
      setMyActivities(acts);
      setMyActivityActions(actActions);
      setMyJournals(journals);
      setDirectory(dir);
      setColleaguePublicAtt(pubAtt);
      setMyBeritaAcara(baList);
      setDashboardSummary(dashSum);

      if (dashSum?.mySummary?.izinKeluarAllowed) {
        const izkList = await listIzinKeluar(false).catch(() => [] as IzinKeluarRecord[]);
        setMyIzinKeluar(izkList);
      } else {
        setMyIzinKeluar([]);
      }

      if (staff.isKepalaUnit) {
        const kuList = await listKepalaUnitCuti(staff.uid);
        setKepalaUnitQueue(kuList);
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal memuat data.' });
    } finally {
      setLoading(false);
    }
  }, [staff.uid, staff.isKepalaUnit]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Derived Today State
  const todayIso = clock.isoDate;
  const todaySchedule = staff.jadwalKerja?.[clock.dayKey];
  const isScheduleLiburToday = !todaySchedule || !todaySchedule.jamMasuk || !todaySchedule.jamPulang;
  const todayHolidayTanggalPenting = useMemo(() => {
    const tgpList = dashboardSummary?.tanggalPenting || [];
    return (
      tgpList.find(
        (item) =>
          item.statusAktif === 'Aktif' &&
          Boolean(item.isLibur) &&
          item.tanggalMulai <= todayIso &&
          (item.tanggalSelesai || item.tanggalMulai) >= todayIso
      ) || null
    );
  }, [dashboardSummary, todayIso]);
  const isLiburToday = isScheduleLiburToday || Boolean(todayHolidayTanggalPenting);
  const todayAttendance = useMemo(() => {
    const todayRows = myAttendance.filter((a) => a.tanggal === todayIso);
    return todayRows.find((a) => !a.jamCheckOut) || todayRows[0] || null;
  }, [myAttendance, todayIso]);

  const seenAttStorageKey = `app_pegawai_seen_att_${staff.id}_${todayIso}`;
  const seenTgpStorageKey = `app_pegawai_seen_tgp_${staff.id}`;
  const seenActStorageKey = `app_pegawai_seen_act_${staff.id}`;

  useEffect(() => {
    try {
      const rawAtt = localStorage.getItem(seenAttStorageKey);
      setSeenAttMap(rawAtt ? (JSON.parse(rawAtt) as Record<string, string>) : {});
    } catch {
      setSeenAttMap({});
    }
  }, [seenAttStorageKey]);

  useEffect(() => {
    try {
      const rawTgp = localStorage.getItem(seenTgpStorageKey);
      setSeenTgpKeys(rawTgp ? (JSON.parse(rawTgp) as string[]) : []);
    } catch {
      setSeenTgpKeys([]);
    }
  }, [seenTgpStorageKey]);

  useEffect(() => {
    try {
      const rawAct = localStorage.getItem(seenActStorageKey);
      setSeenActivityKeys(rawAct ? (JSON.parse(rawAct) as string[]) : []);
    } catch {
      setSeenActivityKeys([]);
    }
  }, [seenActStorageKey]);

  // Background refresh for colleague attendance, activities, payrolls & kinerja signals
  useEffect(() => {
    const refreshSignals = async () => {
      try {
        const [pubAtt, dashSum, payrolls, sigs, acts, actActions, baList] = await Promise.all([
          listAttendancePublicByDate(todayIso),
          getDashboardSummary().catch(() => null),
          listMyPublishedPayrolls(staff.uid).catch(() => null),
          listMyPayrollSignatures(staff.uid).catch(() => null),
          listMyActivities(staff.uid).catch(() => null),
          listMyActivityActions(staff.uid).catch(() => null),
          listBeritaAcara(false).catch(() => null),
        ]);
        setColleaguePublicAtt(pubAtt);
        if (dashSum) setDashboardSummary(dashSum);
        if (payrolls) setMyPayrolls(payrolls);
        if (sigs) setMyPayrollSigs(sigs);
        if (acts) setMyActivities(acts);
        if (actActions) setMyActivityActions(actActions);
        if (baList) setMyBeritaAcara(baList);
      } catch {
        // silent background check
      }
    };
    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') void refreshSignals();
    }, 45000);
    const onFocus = () => void refreshSignals();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
    };
  }, [todayIso, staff.uid]);

  const buildAttFingerprint = (rec: AttendancePublicSummary) =>
    `${rec.jamCheckIn || ''}|${rec.jamCheckOut || ''}|${rec.statusMasuk || ''}|${rec.statusHari || ''}|${rec.statusIzinCuti || ''}`;

  const colleagueUpdateCount = useMemo(() => {
    let count = 0;
    for (const rec of colleaguePublicAtt) {
      if (rec.staffId === staff.id) continue;
      if (!rec.jamCheckIn && !rec.jamCheckOut && !rec.statusIzinCuti) continue;
      if (seenAttMap[rec.staffId] !== buildAttFingerprint(rec)) {
        count++;
      }
    }
    return count;
  }, [colleaguePublicAtt, seenAttMap, staff.id]);

  const importantDates = useMemo(
    () => dashboardSummary?.tanggalPenting || [],
    [dashboardSummary]
  );

  const getTgpSignature = (item: { id: string; tanggalMulai: string; updatedAt?: unknown; createdAt?: unknown }) =>
    `${item.id}:${String(item.updatedAt || item.createdAt || item.tanggalMulai)}`;

  const newImportantDatesCount = useMemo(() => {
    const seenSet = new Set(seenTgpKeys);
    return importantDates.filter((item) => !seenSet.has(getTgpSignature(item))).length;
  }, [importantDates, seenTgpKeys]);

  const getActivitySignature = (act: Activity) =>
    `${act.id}:${String(act.updatedAt || act.createdAt || act.tanggal)}`;

  const openColleaguesModal = () => {
    const nextMap: Record<string, string> = { ...seenAttMap };
    for (const rec of colleaguePublicAtt) {
      if (rec.staffId === staff.id) continue;
      if (!rec.jamCheckIn && !rec.jamCheckOut && !rec.statusIzinCuti) continue;
      nextMap[rec.staffId] = buildAttFingerprint(rec);
    }
    setSeenAttMap(nextMap);
    try {
      localStorage.setItem(seenAttStorageKey, JSON.stringify(nextMap));
    } catch {
      // ignore storage quota errors
    }
    setColleagueSearch('');
    setSelectedColleagueProfile(null);
    setShowColleaguesModal(true);
  };

  const openStatusFeedModal = useCallback(async () => {
    setSelectedColleagueProfile(null);
    setShowStatusFeedModal(true);
    setStatusFeedLoading(true);
    try {
      const items = await getEmployeeActivityFeed();
      setStatusFeedItems(items);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal memuat status harian pegawai.' });
    } finally {
      setStatusFeedLoading(false);
    }
  }, []);

  const markNotificationsByMenus = useCallback(
    (menus: string[]) => {
      const menuSet = new Set(menus.map((m) => m.toLowerCase()));
      const toMark = (dashboardSummary?.notifications || []).filter(
        (n) => !n.isRead && menuSet.has(String(n.targetMenu || '').toLowerCase())
      );
      if (toMark.length === 0) return;
      const readIds = new Set(toMark.map((n) => n.id));
      for (const n of toMark) {
        void markKinerjaNotificationRead(n.id).catch(() => {});
      }
      setDashboardSummary((prev) =>
        prev
          ? {
              ...prev,
              notifications: prev.notifications.map((n) =>
                readIds.has(n.id) ? { ...n, isRead: true } : n
              ),
            }
          : prev
      );
    },
    [dashboardSummary?.notifications]
  );

  const openTanggalPentingModal = useCallback(() => {
    if (isFreelance) {
      setFeedback({ type: 'err', text: 'Akses Tanggal Penting dibatasi untuk Pegawai Freelance.' });
      return;
    }
    const allSigs = Array.from(new Set([...seenTgpKeys, ...importantDates.map(getTgpSignature)]));
    setSeenTgpKeys(allSigs);
    try {
      localStorage.setItem(seenTgpStorageKey, JSON.stringify(allSigs));
    } catch {
      // ignore storage quota errors
    }
    markNotificationsByMenus(['tanggal_penting']);
    setShowTanggalPentingModal(true);
  }, [isFreelance, seenTgpKeys, importantDates, seenTgpStorageKey, markNotificationsByMenus]);

  const openKinerjaFromAlert = useCallback(
    (subtab?: KinerjaEmployeeSubtab) => {
      if (isFreelance) {
        setFeedback({ type: 'err', text: 'Menu Kinerja terkunci untuk Pegawai Freelance.' });
        return;
      }
      if (subtab) {
        setKinerjaInitialSubtab(subtab);
      } else {
        setKinerjaInitialSubtab(undefined);
        setKinerjaResetKey((k) => k + 1);
      }
      navigateTab('kinerja');
      scrollToTopInstant();
    },
    [isFreelance, navigateTab, scrollToTopInstant]
  );

  const openKegiatanTab = useCallback(() => {
    const allActSigs = Array.from(new Set([...seenActivityKeys, ...myActivities.map(getActivitySignature)]));
    setSeenActivityKeys(allActSigs);
    try {
      localStorage.setItem(seenActStorageKey, JSON.stringify(allActSigs));
    } catch {
      // ignore storage quota errors
    }
    markNotificationsByMenus(['kegiatan']);
    navigateTab('kegiatan');
    scrollToTopInstant();
  }, [seenActivityKeys, myActivities, seenActStorageKey, markNotificationsByMenus, navigateTab, scrollToTopInstant]);

  const openRiwayatTab = useCallback(
    (preferredSubtab?: 'absensi' | 'perizinan') => {
      if (isFreelance) {
        setFeedback({ type: 'err', text: 'Akses Riwayat dibatasi untuk Pegawai Freelance.' });
        return;
      }
      const unreadRiwayat = (dashboardSummary?.notifications || []).filter(
        (n) => !n.isRead && ['riwayat', 'absensi', 'perizinan'].includes(String(n.targetMenu || '').toLowerCase())
      );
      if (preferredSubtab) {
        setRiwayatTab(preferredSubtab);
      } else if (
        unreadRiwayat.some((n) =>
          `${n.title} ${n.message}`.toLowerCase().match(/\b(izin|cuti|pelimpahan)\b/)
        )
      ) {
        setRiwayatTab('perizinan');
      } else {
        setRiwayatTab('absensi');
      }
      markNotificationsByMenus(['riwayat', 'absensi', 'perizinan']);
      navigateTab('riwayat');
      scrollToTopInstant();
    },
    [isFreelance, dashboardSummary?.notifications, markNotificationsByMenus, navigateTab, scrollToTopInstant]
  );

  const openKontrolKerjaTab = useCallback(() => {
    if (isFreelance) {
      setFeedback({ type: 'err', text: 'Menu Kinerja & Kontrol Kerja terkunci untuk Pegawai Freelance.' });
      return;
    }
    markNotificationsByMenus(['kontrol_kerja']);
    navigateTab('kontrol_kerja');
    scrollToTopInstant();
  }, [isFreelance, markNotificationsByMenus, navigateTab, scrollToTopInstant]);

  const openTtdTab = useCallback(() => {
    markNotificationsByMenus(['ttd', 'payroll']);
    navigateTab('ttd');
    scrollToTopInstant();
  }, [markNotificationsByMenus, navigateTab, scrollToTopInstant]);

  const navigateFromPushMenu = useCallback(
    (rawMenu: string) => {
      const key = String(rawMenu || '').trim().toLowerCase();
      if (!key) return;
      closeAllOverlays();
      if (key === 'payroll' || key === 'ttd') {
        openTtdTab();
      } else if (key === 'berita_acara') {
        openKinerjaFromAlert('berita_acara');
      } else if (key === 'kegiatan') {
        openKegiatanTab();
      } else if (key === 'kontrol_kerja') {
        openKontrolKerjaTab();
      } else if (key === 'jurnal_mengajar') {
        navigateTab('jurnal_mengajar');
      } else if (
        key === 'kpi' ||
        key === 'program_kerja' ||
        key === 'lpj' ||
        key === 'rapot_kinerja'
      ) {
        openKinerjaFromAlert(key as KinerjaEmployeeSubtab);
      } else if (key === 'kinerja' || key === 'rab') {
        openKinerjaFromAlert();
      } else if (key === 'tanggal_penting') {
        openTanggalPentingModal();
      } else if (key === 'riwayat' || key === 'absensi') {
        openRiwayatTab('absensi');
      } else if (key === 'penilaian_kpi' || key === 'kepala_unit') {
        if (isFreelance) {
          navigateTab('awal');
          return;
        }
        markNotificationsByMenus(['penilaian_kpi', 'kepala_unit']);
        setKepalaUnitSection('penilaian_kpi');
        navigateTab('kepala_unit');
      } else if (key === 'perizinan') {
        if (isFreelance) {
          navigateTab('awal');
        } else if (staff.isKepalaUnit) {
          setKepalaUnitSection('cuti');
          navigateTab('kepala_unit');
        } else {
          openRiwayatTab('perizinan');
        }
      } else {
        navigateTab('awal');
      }
    },
    [
      isFreelance,
      closeAllOverlays,
      navigateTab,
      openKegiatanTab,
      openKinerjaFromAlert,
      openKontrolKerjaTab,
      openRiwayatTab,
      openTanggalPentingModal,
      openTtdTab,
      markNotificationsByMenus,
      staff.isKepalaUnit,
    ]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pushMenu = params.get('menu');
    if (pushMenu) {
      navigateFromPushMenu(pushMenu);
      params.delete('menu');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }

    if (!('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; menu?: string } | undefined;
      if (data?.type === 'PUSH_NAVIGATE' && data.menu) {
        navigateFromPushMenu(data.menu);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, [navigateFromPushMenu]);

  // Period Summary (26th prev month - 25th current month)
  const periodDateList = useMemo(() => {
    const m = clock.day >= 26 ? (clock.month === 12 ? 1 : clock.month + 1) : clock.month;
    const y = clock.day >= 26 && clock.month === 12 ? clock.year + 1 : clock.year;
    return getAttendancePeriodDates(m, y);
  }, [clock.day, clock.month, clock.year]);

  const periodDates = useMemo(() => new Set(periodDateList), [periodDateList]);

  const workHoursStats = useMemo(
    () =>
      calculatePeriodWorkHours({
        attendance: myAttendance,
        jadwalKerja: staff.jadwalKerja,
        periodDateList,
        todayIso,
        currentHhmm: clock.hhmm,
      }),
    [myAttendance, staff.jadwalKerja, periodDateList, todayIso, clock.hhmm]
  );

  const summaryStats = useMemo(() => {
    let tepatWaktu = 0;
    let terlambat = 0;
    for (const a of myAttendance) {
      if (!periodDates.has(a.tanggal)) continue;
      const effStatus = getEffectiveStatusMasuk(a, staff.jadwalKerja);
      if (effStatus === 'Tepat Waktu' || effStatus === 'Masuk Hari Libur') tepatWaktu++;
      else if (effStatus === 'Terlambat') terlambat++;
    }
    const izinDisetujui = myIzin.filter((i) => i.status === 'DISETUJUI' && periodDates.has(i.tanggal)).length;
    const cutiDisetujuiPeriod = myCuti.filter(
      (c) => c.statusAkhir === 'DISETUJUI' && periodDates.has(c.tanggalMulai)
    ).length;

    const currentYear = String(clock.year);
    const cutiTahunanTerpakai = myCuti
      .filter((c) => c.statusAkhir === 'DISETUJUI' && c.jenisCuti === 'Cuti Tahunan' && c.tanggalMulai.startsWith(currentYear))
      .reduce((acc, c) => acc + (c.jumlahHari || 0), 0);
    const rawJatah = dashboardSummary?.mySummary?.cutiJatahTahunan ?? staff.cutiJatahTahunan ?? 12;
    const jatahCuti = Number.isFinite(Number(rawJatah)) ? Math.max(0, Math.floor(Number(rawJatah))) : 12;
    const sisaCuti = Math.max(0, jatahCuti - cutiTahunanTerpakai);

    return {
      tepatWaktu,
      terlambat,
      izinCuti: izinDisetujui + cutiDisetujuiPeriod,
      jatahCuti,
      cutiTahunanTerpakai,
      sisaCuti,
    };
  }, [
    myAttendance,
    myIzin,
    myCuti,
    periodDates,
    clock.year,
    staff.cutiJatahTahunan,
    dashboardSummary?.mySummary?.cutiJatahTahunan,
    staff.jadwalKerja,
  ]);

  // Badges & partitioned unread notifications
  const unreadNotifs = useMemo(
    () => (dashboardSummary?.notifications || []).filter((n) => !n.isRead),
    [dashboardSummary?.notifications]
  );

  const riwayatUnreadNotifs = useMemo(
    () => unreadNotifs.filter((n) => ['riwayat', 'absensi', 'perizinan'].includes(String(n.targetMenu || '').toLowerCase())),
    [unreadNotifs]
  );
  const perizinanUnreadCount = useMemo(
    () =>
      riwayatUnreadNotifs.filter((n) => {
        const tm = String(n.targetMenu || '').toLowerCase();
        if (tm === 'perizinan') return true;
        return Boolean(`${n.title} ${n.message}`.toLowerCase().match(/\b(izin|cuti|pelimpahan|acc)\b/));
      }).length,
    [riwayatUnreadNotifs]
  );
  const absensiUnreadCount = Math.max(0, riwayatUnreadNotifs.length - perizinanUnreadCount);
  const tgpUnreadNotifs = useMemo(
    () => unreadNotifs.filter((n) => String(n.targetMenu || '').toLowerCase() === 'tanggal_penting'),
    [unreadNotifs]
  );
  const kontrolUnreadNotifs = useMemo(
    () => unreadNotifs.filter((n) => String(n.targetMenu || '').toLowerCase() === 'kontrol_kerja'),
    [unreadNotifs]
  );
  const kinerjaUnreadNotifs = useMemo(
    () =>
      unreadNotifs.filter((n) =>
        ['kinerja', 'kpi', 'program_kerja', 'lpj', 'rapot_kinerja', 'berita_acara', 'periode_kinerja'].includes(
          String(n.targetMenu || '').toLowerCase()
        )
      ),
    [unreadNotifs]
  );

  const unsignedPayrollsCount = useMemo(() => myPayrolls.filter((p) => !p.isSigned).length, [myPayrolls]);
  const unsignedBeritaAcaraCount = useMemo(() => myBeritaAcara.filter((b) => !b.isSigned).length, [myBeritaAcara]);
  const gajiBadgeCount = unsignedPayrollsCount;

  const pendingActivitiesCount = useMemo(() => {
    const actedIds = new Set(myActivityActions.map((a) => a.activityId));
    return myActivities.filter((act) => !actedIds.has(act.id)).length;
  }, [myActivities, myActivityActions]);
  const updatedActivitiesCount = useMemo(() => {
    const actedIds = new Set(myActivityActions.map((a) => a.activityId));
    const seenSet = new Set(seenActivityKeys);
    return myActivities.filter(
      (act) =>
        actedIds.has(act.id) &&
        Boolean(act.updatedAt && act.createdAt && act.updatedAt !== act.createdAt) &&
        !seenSet.has(getActivitySignature(act))
    ).length;
  }, [myActivities, myActivityActions, seenActivityKeys]);
  const kegiatanUnreadNotifs = useMemo(
    () => unreadNotifs.filter((n) => String(n.targetMenu || '').toLowerCase() === 'kegiatan'),
    [unreadNotifs]
  );
  const kepalaUnitUnreadNotifs = useMemo(
    () => unreadNotifs.filter((n) => ['penilaian_kpi', 'kepala_unit'].includes(String(n.targetMenu || '').toLowerCase())),
    [unreadNotifs]
  );
  const activityBadgeCount = Math.max(pendingActivitiesCount + updatedActivitiesCount, kegiatanUnreadNotifs.length);

  const effectiveTanggalPentingBadge = Math.max(newImportantDatesCount, tgpUnreadNotifs.length);
  const riwayatBadgeCount = riwayatUnreadNotifs.length;

  const kepalaUnitPendingCount = useMemo(
    () => kepalaUnitQueue.filter((c) => c.statusKepalaUnit === 'MENUNGGU' && c.statusAkhir === 'MENUNGGU').length,
    [kepalaUnitQueue]
  );
  const isPenilaiKpi = Boolean(dashboardSummary?.supervisoryAccess?.isPenilai);
  const pendingPenilaianKpiCount = dashboardSummary?.supervisoryAccess?.pendingPenilaianKpiCount || 0;
  const effectivePenilaianKpiBadge = Math.max(pendingPenilaianKpiCount, kepalaUnitUnreadNotifs.length);
  const pelihatModulesCount = dashboardSummary?.supervisoryAccess?.pelihatModulesCount || 0;
  const hasKepalaUnitAccess = Boolean(staff.isKepalaUnit || isPenilaiKpi || pelihatModulesCount > 0);
  const kepalaUnitBadgeTotal =
    (staff.isKepalaUnit ? kepalaUnitPendingCount : 0) + (isPenilaiKpi ? effectivePenilaianKpiBadge : 0);

  const kepalaUnitSections = useMemo(() => {
    const sections: {
      key: 'cuti' | 'penilaian_kpi' | 'pelihat';
      label: string;
      subtitle: string;
      badge?: number;
    }[] = [];
    if (staff.isKepalaUnit) {
      sections.push({
        key: 'cuti',
        label: 'Persetujuan Cuti',
        subtitle: 'ACC Cuti Tahap 1',
        badge: kepalaUnitPendingCount,
      });
    }
    if (isPenilaiKpi) {
      sections.push({
        key: 'penilaian_kpi',
        label: 'Verifikator KPI',
        subtitle: 'Penilaian KPI Pegawai',
        badge: effectivePenilaianKpiBadge,
      });
    }
    if (pelihatModulesCount > 0) {
      sections.push({
        key: 'pelihat',
        label: 'Pelihat Data',
        subtitle: `${pelihatModulesCount} modul pantauan`,
      });
    }
    return sections;
  }, [staff.isKepalaUnit, kepalaUnitPendingCount, isPenilaiKpi, effectivePenilaianKpiBadge, pelihatModulesCount]);

  const effectiveKuSection: 'cuti' | 'penilaian_kpi' | 'pelihat' = kepalaUnitSections.some(
    (s) => s.key === kepalaUnitSection
  )
    ? kepalaUnitSection
    : kepalaUnitSections[0]?.key || 'cuti';

  const kontrolPendingCount = dashboardSummary?.mySummary?.kontrolPendingToday || 0;
  const kontrolBadgeCount = kontrolPendingCount;
  const rapotUnreadCount = useMemo(
    () => kinerjaUnreadNotifs.filter((n) => String(n.targetMenu || '').toLowerCase() === 'rapot_kinerja').length,
    [kinerjaUnreadNotifs]
  );
  const kinerjaBadgeCount = useMemo(() => {
    if (isFreelance || !dashboardSummary) return 0;
    const s = dashboardSummary.mySummary;
    return (
      (s?.kpiPendingOpen || 0) +
      (s?.prokerPendingOpen || 0) +
      (s?.lpjPendingOpen || 0) +
      unsignedBeritaAcaraCount +
      rapotUnreadCount
    );
  }, [isFreelance, dashboardSummary, unsignedBeritaAcaraCount, rapotUnreadCount]);

  type TugasItem =
    | {
        id: string;
        kind: 'payroll';
        badgeLabel: string;
        badgeClass: string;
        title: string;
        subtitle: string;
        payroll: PayrollRecord;
      }
    | {
        id: string;
        kind: 'berita_acara';
        badgeLabel: string;
        badgeClass: string;
        title: string;
        subtitle: string;
        beritaAcara: BeritaAcaraRecord;
      }
    | {
        id: string;
        kind: 'kegiatan';
        badgeLabel: string;
        badgeClass: string;
        title: string;
        subtitle: string;
        activity: Activity;
      }
    | {
        id: string;
        kind: 'kinerja';
        badgeLabel: string;
        badgeClass: string;
        title: string;
        subtitle: string;
        deadlineLabel?: string;
        modul: 'kontrol_kerja' | 'kpi' | 'program_kerja' | 'lpj';
      }
    | {
        id: string;
        kind: 'kepala_unit_cuti';
        badgeLabel: string;
        badgeClass: string;
        title: string;
        subtitle: string;
      }
    | {
        id: string;
        kind: 'penilaian_kpi';
        badgeLabel: string;
        badgeClass: string;
        title: string;
        subtitle: string;
      };

  const tugasItems = useMemo<TugasItem[]>(() => {
    const items: TugasItem[] = [];
    const actedIds = new Set(myActivityActions.map((a) => a.activityId));

    for (const p of myPayrolls) {
      if (p.isSigned) continue;
      items.push({
        id: `tugas_payroll_${p.id}`,
        kind: 'payroll',
        badgeLabel: 'TTD Slip Gaji',
        badgeClass: 'bg-blue-50 text-[#093275] border-blue-200',
        title: `Slip Gaji ${p.periodeLabel}`,
        subtitle: `Mukafaah ${formatRupiah(p.totalMukafaah)} · Menunggu tanda tangan Anda`,
        payroll: p,
      });
    }

    for (const b of myBeritaAcara) {
      if (b.isSigned) continue;
      items.push({
        id: `tugas_ba_${b.id}`,
        kind: 'berita_acara',
        badgeLabel: 'TTD Berita Acara',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        title: b.kegiatan,
        subtitle: `${formatTanggalHariID(b.tanggal)}${b.keterangan ? ` · ${b.keterangan}` : ''}`,
        beritaAcara: b,
      });
    }

    for (const act of myActivities) {
      if (actedIds.has(act.id)) continue;
      items.push({
        id: `tugas_act_${act.id}`,
        kind: 'kegiatan',
        badgeLabel: 'TTD Kegiatan',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        title: act.namaKegiatan,
        subtitle: `${formatTanggalRentangID(act.tanggal, act.tanggalSelesai)}${
          act.jamMulai ? ` · ${act.jamMulai}${act.jamSelesai ? `-${act.jamSelesai}` : ''} WIB` : ''
        }`,
        activity: act,
      });
    }

    if (!isFreelance && dashboardSummary?.pendingTasks) {
      const modulLabelMap: Record<'kontrol_kerja' | 'kpi' | 'program_kerja' | 'lpj', string> = {
        kontrol_kerja: 'Kontrol Kerja',
        kpi: 'Pengisian KPI',
        program_kerja: 'Program Kerja',
        lpj: 'Laporan LPJ',
      };
      const modulClassMap: Record<'kontrol_kerja' | 'kpi' | 'program_kerja' | 'lpj', string> = {
        kontrol_kerja: 'bg-indigo-50 text-indigo-800 border-indigo-200',
        kpi: 'bg-purple-50 text-purple-800 border-purple-200',
        program_kerja: 'bg-sky-50 text-sky-800 border-sky-200',
        lpj: 'bg-rose-50 text-rose-800 border-rose-200',
      };
      for (const task of dashboardSummary.pendingTasks) {
        items.push({
          id: `tugas_${task.id}`,
          kind: 'kinerja',
          badgeLabel: modulLabelMap[task.modul],
          badgeClass: modulClassMap[task.modul],
          title: task.title,
          subtitle: task.subtitle,
          deadlineLabel: task.deadlineLabel,
          modul: task.modul,
        });
      }
    }

    if (!isFreelance && staff.isKepalaUnit) {
      for (const c of kepalaUnitQueue) {
        if (c.statusKepalaUnit === 'MENUNGGU' && c.statusAkhir === 'MENUNGGU') {
          items.push({
            id: `tugas_ku_cuti_${c.id}`,
            kind: 'kepala_unit_cuti',
            badgeLabel: 'Persetujuan Cuti',
            badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
            title: `ACC Cuti: ${c.nama}`,
            subtitle: `${c.jenisCuti} (${formatTanggalID(c.tanggalMulai)} s/d ${formatTanggalID(c.tanggalBerakhir)})`,
          });
        }
      }
    }

    if (!isFreelance && isPenilaiKpi && pendingPenilaianKpiCount > 0) {
      items.push({
        id: 'tugas_penilai_kpi',
        kind: 'penilaian_kpi',
        badgeLabel: 'Verifikator KPI',
        badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
        title: `Penilaian KPI Pegawai (${pendingPenilaianKpiCount} KPI)`,
        subtitle: 'Terdapat realisasi KPI pegawai yang menunggu penilaian atau verifikasi Anda',
      });
    }

    return items;
  }, [
    myPayrolls,
    myBeritaAcara,
    myActivities,
    myActivityActions,
    isFreelance,
    dashboardSummary?.pendingTasks,
    staff.isKepalaUnit,
    kepalaUnitQueue,
    isPenilaiKpi,
    pendingPenilaianKpiCount,
  ]);
  const totalTugasCount = tugasItems.length;

  // Active colleagues & Kepala Unit choices
  const activeColleagues = useMemo(
    () => directory.filter((d) => d.statusPegawai === 'Aktif' && d.statusAkun === 'Aktif' && d.id !== staff.id),
    [directory, staff.id]
  );
  const kepalaUnitChoices = useMemo(
    () =>
      directory.filter(
        (d) =>
          d.statusPegawai === 'Aktif' &&
          d.statusAkun === 'Aktif' &&
          d.isKepalaUnit &&
          d.uid &&
          d.id !== staff.id
      ),
    [directory, staff.id]
  );

  // GPS Helper
  const acquireGps = (): Promise<{ lat: number; lng: number; accuracy: number }> =>
    new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Perangkat Anda tidak mendukung akses lokasi GPS.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          });
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            reject(new Error('Izin akses lokasi ditolak. Silakan izinkan akses lokasi pada browser Anda.'));
          } else if (err.code === err.POSITION_UNAVAILABLE) {
            reject(new Error('GPS belum aktif. Silakan aktifkan lokasi perangkat Anda.'));
          } else {
            reject(new Error('Gagal mengambil koordinat GPS tepat waktu. Silakan coba kembali.'));
          }
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    });

  const executeCheckIn = async (alasanMasukLibur?: string, alasanTerlambat?: string) => {
    setFeedback(null);
    setSubmitting(true);
    try {
      const [gps, deviceInfo] = await Promise.all([acquireGps(), collectClientDeviceInfo()]);
      const res = await apiPost<{ ok: boolean; message: string }>('/api/attendance/check-in', {
        lat: gps.lat,
        lng: gps.lng,
        accuracy: gps.accuracy,
        deviceInfo,
        alasanMasukLibur: alasanMasukLibur?.trim() || undefined,
        alasanTerlambat: alasanTerlambat?.trim() || undefined,
      });

      setFeedback({ type: 'ok', text: res.message });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Check In gagal.' });
    } finally {
      setSubmitting(false);
    }
  };

  const executeCheckOut = async (alasanPulangCepat?: string) => {
    setFeedback(null);
    setSubmitting(true);
    try {
      const [gps, deviceInfo] = await Promise.all([acquireGps(), collectClientDeviceInfo()]);
      const res = await apiPost<{ ok: boolean; message: string }>('/api/attendance/check-out', {
        lat: gps.lat,
        lng: gps.lng,
        accuracy: gps.accuracy,
        deviceInfo,
        alasanPulangCepat: alasanPulangCepat?.trim() || undefined,
      });
      setFeedback({ type: 'ok', text: res.message });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Check Out gagal.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadIzinLampiran = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingIzinLampiran(true);
    try {
      const url = await uploadStaffDocument(file, 'izin_lampiran');
      setIzinLampiranUrl(url);
      setFeedback({ type: 'ok', text: 'Lampiran bukti izin berhasil diunggah.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal mengunggah lampiran izin.' });
    } finally {
      setUploadingIzinLampiran(false);
    }
  };

  const handleUploadCutiLampiran = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingCutiLampiran(true);
    try {
      const url = await uploadStaffDocument(file, 'cuti_lampiran');
      setCutiLampiranUrl(url);
      setFeedback({ type: 'ok', text: 'Lampiran berkas cuti berhasil diunggah.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal mengunggah lampiran cuti.' });
    } finally {
      setUploadingCutiLampiran(false);
    }
  };

  const handleSubmitIzin = async (e: React.FormEvent) => {
    e.preventDefault();
    const pengganti = activeColleagues.find((c) => c.id === izinPenggantiId);
    if (!pengganti) {
      setFeedback({ type: 'err', text: 'Silakan pilih pegawai pengganti yang aktif.' });
      return;
    }
    if (!izinSetuju) {
      setFeedback({ type: 'err', text: 'Anda wajib menyetujui pernyataan tanggung jawab.' });
      return;
    }
    setSubmitting(true);
    try {
      await submitIzinRequest({
        staffId: staff.id,
        staffUid: staff.uid,
        nama: staff.namaLengkap,
        email: staff.email,
        noWa: staff.noWa,
        tanggal: izinTanggal,
        jenisIzin: izinJenis,
        alasan: izinAlasan.trim(),
        penggantiId: pengganti.id,
        penggantiNama: pengganti.namaLengkap,
        tugasDilimpahkan: izinTugas.trim(),
        pernyataanDisetujui: true,
        lampiranUrl: izinLampiranUrl || undefined,
      });
      setShowIzinModal(false);
      setIzinAlasan('');
      setIzinTugas('');
      setIzinLampiranUrl('');
      setIzinSetuju(false);
      setFeedback({ type: 'ok', text: 'Pengajuan izin berhasil dikirim dan menunggu persetujuan Administrator.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal mengirim izin.' });
    } finally {
      setSubmitting(false);
    }
  };

  const openIzinKeluarModal = async () => {
    setIzkTanggal(getJakartaDateParts().isoDate);
    setShowIzinKeluarHistory(false);
    setShowIzinKeluarModal(true);
    try {
      const list = await listIzinKeluar(false);
      setMyIzinKeluar(list);
    } catch {
      // ignore initial history load error
    }
  };

  const computedIzkDurationLabel = useMemo(() => {
    if (!/^\d{2}:\d{2}$/.test(izkJamMulai) || !/^\d{2}:\d{2}$/.test(izkJamSelesai)) return '';
    const [sh, sm] = izkJamMulai.split(':').map(Number);
    const [eh, em] = izkJamSelesai.split(':').map(Number);
    const diff = eh * 60 + em - (sh * 60 + sm);
    if (diff <= 0) return '';
    const jam = Math.floor(diff / 60);
    const menit = diff % 60;
    if (jam > 0 && menit > 0) return `${jam} jam ${menit} menit`;
    if (jam > 0) return `${jam} jam`;
    return `${menit} menit`;
  }, [izkJamMulai, izkJamSelesai]);

  const handleSubmitIzinKeluar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!izkKeperluan.trim()) {
      setFeedback({ type: 'err', text: "Keperluan keluar Ma'had wajib diisi dengan jujur." });
      return;
    }
    if (!computedIzkDurationLabel) {
      setFeedback({ type: 'err', text: 'Jam selesai keluar harus lebih besar dari jam mulai.' });
      return;
    }
    if (!izkPelimpahan.trim()) {
      setFeedback({ type: 'err', text: 'Pelimpahan tugas wajib diisi.' });
      return;
    }
    setSubmitting(true);
    try {
      await submitIzinKeluar({
        tanggal: izkTanggal,
        keperluan: izkKeperluan.trim(),
        jamMulai: izkJamMulai,
        jamSelesai: izkJamSelesai,
        pelimpahanTugas: izkPelimpahan.trim(),
      });
      setIzkKeperluan('');
      setIzkPelimpahan('');
      setFeedback({ type: 'ok', text: "Laporan Izin Keluar Ma'had berhasil dikirim." });
      const updatedList = await listIzinKeluar(false).catch(() => []);
      setMyIzinKeluar(updatedList);
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal mengirim laporan izin keluar.' });
    } finally {
      setSubmitting(false);
    }
  };

  const computedCutiDays = useMemo(
    () => countLeaveDaysBySchedule(cutiMulai, cutiAkhir, staff.jadwalKerja),
    [cutiMulai, cutiAkhir, staff.jadwalKerja]
  );

  const cutiQuotaForSelectedYear = useMemo(() => {
    const selectedYear = (cutiMulai || clock.isoDate).slice(0, 4);
    const approved = myCuti
      .filter(
        (c) =>
          c.statusAkhir === 'DISETUJUI' &&
          c.jenisCuti === 'Cuti Tahunan' &&
          c.tanggalMulai.startsWith(selectedYear)
      )
      .reduce((acc, c) => acc + (c.jumlahHari || 0), 0);
    const pending = myCuti
      .filter(
        (c) =>
          c.statusAkhir === 'MENUNGGU' &&
          c.jenisCuti === 'Cuti Tahunan' &&
          c.tanggalMulai.startsWith(selectedYear)
      )
      .reduce((acc, c) => acc + (c.jumlahHari || 0), 0);
    const jatah = summaryStats.jatahCuti;
    const sisa = Math.max(0, jatah - approved - pending);
    return { year: selectedYear, jatah, approved, pending, sisa };
  }, [cutiMulai, clock.isoDate, myCuti, summaryStats.jatahCuti]);

  const handleSubmitCuti = async (e: React.FormEvent) => {
    e.preventDefault();
    const ku = kepalaUnitChoices.find((k) => k.id === cutiKepalaId);
    const pengganti = activeColleagues.find((c) => c.id === cutiPenggantiId);
    if (!ku) {
      setFeedback({ type: 'err', text: 'Silakan pilih Kepala Unit yang berwenang.' });
      return;
    }
    if (!pengganti) {
      setFeedback({ type: 'err', text: 'Silakan pilih pegawai pengganti yang aktif.' });
      return;
    }
    if (computedCutiDays <= 0) {
      setFeedback({ type: 'err', text: 'Rentang tanggal tidak mengandung hari kerja aktif sesuai jadwal Anda.' });
      return;
    }
    if (cutiJenis === 'Cuti Tahunan' && computedCutiDays > cutiQuotaForSelectedYear.sisa) {
      setFeedback({
        type: 'err',
        text:
          cutiQuotaForSelectedYear.pending > 0
            ? `Pengajuan ${computedCutiDays} hari melebihi sisa kuota cuti tahunan ${cutiQuotaForSelectedYear.year} (${cutiQuotaForSelectedYear.sisa} hari tersisa; ${cutiQuotaForSelectedYear.approved} disetujui, ${cutiQuotaForSelectedYear.pending} menunggu).`
            : `Pengajuan ${computedCutiDays} hari melebihi sisa jatah cuti tahunan ${cutiQuotaForSelectedYear.year} Anda (${cutiQuotaForSelectedYear.sisa} hari).`,
      });
      return;
    }
    if (!cutiSetuju) {
      setFeedback({ type: 'err', text: 'Anda wajib menyetujui pernyataan kejujuran dan tanggung jawab.' });
      return;
    }
    setSubmitting(true);
    try {
      await submitCutiRequest({
        staffId: staff.id,
        staffUid: staff.uid,
        nama: staff.namaLengkap,
        tanggalMulai: cutiMulai,
        tanggalBerakhir: cutiAkhir,
        jumlahHari: computedCutiDays,
        jenisCuti: cutiJenis,
        alasan: cutiAlasan.trim(),
        kepalaUnitId: ku.id,
        kepalaUnitUid: ku.uid,
        kepalaUnitNama: ku.namaLengkap,
        penggantiId: pengganti.id,
        penggantiNama: pengganti.namaLengkap,
        penggantiNiy: pengganti.niy || '-',
        penggantiJabatan: pengganti.jabatan,
        tugasDilimpahkan: cutiTugas.trim(),
        pernyataanDisetujui: true,
        lampiranUrl: cutiLampiranUrl || undefined,
      });
      setShowCutiModal(false);
      setCutiAlasan('');
      setCutiTugas('');
      setCutiLampiranUrl('');
      setCutiSetuju(false);
      setFeedback({
        type: 'ok',
        text: 'Pengajuan cuti berhasil dikirim. Tahap 1 menunggu Kepala Unit, Tahap 2 dilanjutkan ke Administrator.',
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal mengirim cuti.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jrnJamMulai || !jrnJamSelesai) {
      setFeedback({ type: 'err', text: 'Jam mulai dan jam selesai mengajar wajib diisi.' });
      return;
    }
    if (jrnJamSelesai < jrnJamMulai) {
      setFeedback({ type: 'err', text: 'Jam selesai mengajar tidak boleh lebih awal dari jam mulai.' });
      return;
    }
    setSubmitting(true);
    try {
      await saveTeachingJournal(
        {
          id: editingJournal ? editingJournal.id : generateId('jrn'),
          staffId: staff.id,
          staffUid: staff.uid,
          namaPengajar: staff.namaLengkap,
          tanggalMengajar: jrnTanggal,
          mataPelajaran: jrnMapel.trim(),
          materiPelajaran: jrnMateri.trim(),
          santriKelas: jrnSantriKelas.trim(),
          santriAbsen: jrnAbsen.trim(),
          jamMulai: jrnJamMulai,
          jamSelesai: jrnJamSelesai,
          tahunAjaran: jrnTahunAjaran,
        },
        !editingJournal
      );
      setShowJournalModal(false);
      setEditingJournal(null);
      setJrnMapel('');
      setJrnSantriKelas('');
      setJrnMateri('');
      setJrnAbsen('');
      setFeedback({ type: 'ok', text: 'Jurnal mengajar berhasil disimpan.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menyimpan jurnal.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteJournal = async (id: string) => {
    setSubmitting(true);
    try {
      await deleteTeachingJournal(id);
      setFeedback({ type: 'ok', text: 'Jurnal mengajar berhasil dihapus.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menghapus jurnal.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmPayrollSignature = async (dataUrl: string) => {
    if (!signingPayroll) return;
    setSubmitting(true);
    try {
      const stmt = `Saya ${staff.namaLengkap} menyatakan telah menerima mukafaah periode ${signingPayroll.periodeLabel} sebesar ${formatRupiah(signingPayroll.totalMukafaah)} dengan benar.`;
      await signPayrollRecord(signingPayroll, dataUrl, stmt);
      setSigningPayroll(null);
      markNotificationsByMenus(['ttd', 'payroll']);
      setFeedback({ type: 'ok', text: 'Tanda tangan slip gaji berhasil disimpan.' });
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menandatangani slip gaji.';
      setFeedback({ type: 'err', text: msg });
      throw new Error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmBeritaAcaraSignature = async (dataUrl: string) => {
    if (!signingBeritaAcara) return;
    setSubmitting(true);
    try {
      await signBeritaAcara(signingBeritaAcara.id, dataUrl);
      setSigningBeritaAcara(null);
      markNotificationsByMenus(['berita_acara']);
      setFeedback({ type: 'ok', text: 'Tanda tangan Berita Acara berhasil disimpan.' });
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menandatangani Berita Acara.';
      setFeedback({ type: 'err', text: msg });
      throw new Error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmActivitySignature = async (dataUrl: string) => {
    if (!signingActivity) return;
    if (!hasActivityStarted(signingActivity.tanggal, signingActivity.jamMulai, clock.isoDate, clock.hhmm)) {
      const msg = `${formatActivitySignLockedMessage(signingActivity.tanggal, signingActivity.jamMulai)}. Untuk izin, silakan gunakan tombol Izin.`;
      setSigningActivity(null);
      setFeedback({ type: 'err', text: msg });
      throw new Error(msg);
    }
    setSubmitting(true);
    try {
      await submitActivityAction({
        activityId: signingActivity.id,
        staffId: staff.id,
        nama: staff.namaLengkap,
        tipeAksi: 'TTD',
        signatureDataUrl: dataUrl,
        saran: activitySaran.trim() || undefined,
      });
      setSigningActivity(null);
      setActivitySaran('');
      if (returnToTanggalPenting) {
        setReturnToTanggalPenting(false);
        setShowTanggalPentingModal(true);
      }
      setFeedback({ type: 'ok', text: 'Kehadiran kegiatan berhasil ditandatangani.' });
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menandatangani kegiatan.';
      setFeedback({ type: 'err', text: msg });
      throw new Error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitActivityIzin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!izinActivityTarget || activityIzinReason.trim().length < 3) return;
    setSubmitting(true);
    try {
      await submitActivityAction({
        activityId: izinActivityTarget.id,
        staffId: staff.id,
        nama: staff.namaLengkap,
        tipeAksi: 'IZIN',
        alasanIzin: activityIzinReason.trim(),
        saran: activitySaran.trim() || undefined,
      });
      setIzinActivityTarget(null);
      setActivityIzinReason('');
      setActivitySaran('');
      if (returnToTanggalPenting) {
        setReturnToTanggalPenting(false);
        setShowTanggalPentingModal(true);
      }
      setFeedback({ type: 'ok', text: 'Izin kegiatan berhasil dicatat.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal mengirim izin kegiatan.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveActivitySaran = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saranActivityTarget) return;
    setSubmitting(true);
    try {
      await submitActivityAction({
        activityId: saranActivityTarget.activity.id,
        staffId: staff.id,
        nama: staff.namaLengkap,
        saran: saranActivityTarget.saran.trim(),
        updateSaranOnly: true,
      });
      setSaranActivityTarget(null);
      if (returnToTanggalPenting) {
        setReturnToTanggalPenting(false);
        setShowTanggalPentingModal(true);
      }
      setFeedback({ type: 'ok', text: 'Saran kegiatan berhasil disimpan.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menyimpan saran kegiatan.' });
    } finally {
      setSubmitting(false);
    }
  };

  const openActivityParticipants = async (act: Activity) => {
    setInspectActivity(act);
    setInspectActivitySearch('');
    setInspectActivityError(null);
    setInspectActivityActions([]);
    setInspectActivityLoading(true);
    try {
      const rows = await listActivityActionsByActivity(act.id);
      setInspectActivityActions(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setInspectActivityError(
        err instanceof Error ? err.message : 'Gagal memuat daftar peserta & tanda tangan kegiatan.'
      );
    } finally {
      setInspectActivityLoading(false);
    }
  };

  const durationInfo = useMemo(
    () => computeDurationLabel(staff.tanggalMulaiBekerja, staff.tanggalAkhirKontrak),
    [staff.tanggalMulaiBekerja, staff.tanggalAkhirKontrak]
  );

  const filteredPayrolls = useMemo(
    () => myPayrolls.filter((p) => p.tahunAjaran === payrollYearFilter),
    [myPayrolls, payrollYearFilter]
  );

  const filteredJournals = useMemo(
    () => myJournals.filter((j) => j.tahunAjaran === journalYearFilter),
    [myJournals, journalYearFilter]
  );

  const activityActionMap = useMemo(
    () => new Map(myActivityActions.map((a) => [a.activityId, a])),
    [myActivityActions]
  );

  const payrollSigMap = useMemo(
    () => new Map(myPayrollSigs.map((s) => [s.payrollId, s])),
    [myPayrollSigs]
  );

  const handleLogout = async () => {
    await onLogout();
  };

  const headerDateLong = useMemo(() => {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(new Date());
  }, [clock.isoDate]);

  const headerClockDotted = clock.hhmmss.replace(/:/g, '.');
  const safeOwnPhotoUrl = sanitizeSafeUrl(staff.fotoProfilUrl);

  return (
    <div className="min-h-dvh bg-app-pattern pb-24 short-landscape:pb-20 print:bg-white print:pb-0">
      {/* Hero Navy Rounded Bottom Header matching theme */}
      <header className="print:hidden bg-gradient-to-br from-[#0B3B82] via-[#093275] to-[#062152] text-white rounded-b-[28px] short-landscape:rounded-b-[20px] shadow-[0_8px_24px_rgba(6,33,82,0.35)]">
        <div className="max-w-6xl mx-auto px-5 pt-5 pb-6 short-landscape:px-4 short-landscape:py-2.5 flex items-end short-landscape:items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-0.5 short-landscape:space-y-0">
            <p className="text-xs sm:text-sm short-landscape:text-[11px] font-bold text-blue-100/95">Selamat Datang Ustadz</p>
            <h1 className="text-xl sm:text-2xl short-landscape:text-base font-extrabold leading-tight tracking-tight break-words">
              {staff.namaLengkap}
            </h1>
            <p className="text-xs short-landscape:text-[11px] font-medium text-blue-100/90 leading-snug break-words">
              {staff.jabatan || '-'} - Sisa Kontrak: {durationInfo.sisaKontrak}
            </p>
            <p className="text-xs short-landscape:text-[11px] font-medium text-blue-100/95 truncate">
              {school.namaSekolah} (V.{school.versiAplikasi || AUTO_APP_VERSION})
            </p>

            <div className="pt-3 short-landscape:pt-1 short-landscape:flex short-landscape:items-baseline short-landscape:gap-2.5">
              <p className="text-xs sm:text-sm short-landscape:text-[11px] font-medium text-blue-100/95 capitalize">{headerDateLong}</p>
              <p className="text-3xl sm:text-[38px] short-landscape:text-xl font-extrabold tabular-nums tracking-tight leading-none mt-0.5 short-landscape:mt-0">
                {headerClockDotted}
              </p>
            </div>

            {school.runningText && (
              <div className="pt-2 short-landscape:pt-1 max-w-xl">
                <div className="overflow-hidden rounded-xl bg-white/10 border border-white/20 px-3 py-1.5 short-landscape:py-1 backdrop-blur-sm">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-amber-400 text-[#093275] text-[10px] font-extrabold shrink-0 uppercase tracking-wide">
                      Info
                    </span>
                    <div className="overflow-hidden whitespace-nowrap w-full">
                      <p className="inline-block text-xs font-semibold text-blue-50 animate-[marquee_18s_linear_infinite]">
                        {school.runningText}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Profile Avatar (moves theme, notif, install, password & logout into Profil tab) */}
          <div className="shrink-0 flex items-center justify-end">
            <button
              type="button"
              onClick={() => navigateTab('profil')}
              title={
                safeOwnPhotoUrl
                  ? 'Buka Profil & Pengaturan'
                  : 'Foto profil masih default. Ketuk untuk membuka Profil & Pengaturan.'
              }
              className="group relative w-[76px] h-[76px] sm:w-20 sm:h-20 short-landscape:w-16 short-landscape:h-16 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/25 backdrop-blur-sm flex flex-col items-center justify-center overflow-hidden shadow-inner transition-colors cursor-pointer"
            >
              {safeOwnPhotoUrl ? (
                <img
                  src={safeOwnPhotoUrl}
                  alt={staff.namaLengkap}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : school.logoHeaderUrl ? (
                <img
                  src={school.logoHeaderUrl}
                  alt={school.namaSekolah}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain bg-white/95 p-1.5"
                />
              ) : (
                <User className="w-9 h-9 text-blue-100/95" />
              )}
              {!safeOwnPhotoUrl && (
                <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded-full bg-amber-400 text-[#062152] text-[9px] font-extrabold shadow flex items-center gap-0.5">
                  <AlertCircle className="w-2.5 h-2.5" />
                </span>
              )}
              <span className="absolute bottom-1 inset-x-1 rounded-md bg-[#062152]/80 text-[9px] font-bold text-blue-100 py-0.5 text-center">
                Profil
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-4 short-landscape:py-3 space-y-4 print:max-w-none print:p-0 print:space-y-0">
        {/* Default Profile Photo Notification Banner */}
        {!safeOwnPhotoUrl && !dismissedPhotoReminder && (
          <div className="print:hidden p-3.5 rounded-2xl border border-amber-300 bg-amber-50 text-amber-950 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-amber-200/80 text-amber-900 flex items-center justify-center shrink-0">
                <Camera className="w-4 h-4" />
              </span>
              <div className="min-w-0 text-xs">
                <p className="font-extrabold text-amber-950 leading-snug">
                  Foto Profil Anda Masih Default
                </p>
                <p className="text-[11px] text-amber-900/90 mt-0.5 leading-relaxed">
                  Anda belum mengubah foto profil. Silakan unggah foto profil pribadi agar mudah dikenali pada Daftar Pegawai dan Status Harian.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold shadow-sm transition-colors whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5" />
                Ubah Foto Profil
              </button>
              <button
                type="button"
                onClick={() => setDismissedPhotoReminder(true)}
                aria-label="Tutup pemberitahuan foto profil"
                className="p-1.5 rounded-lg text-amber-800/75 hover:text-amber-950 hover:bg-amber-200/60 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`print:hidden p-3.5 rounded-2xl border flex items-start justify-between gap-3 text-xs font-medium shadow-sm ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="shrink-0 opacity-70 hover:opacity-100">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Page Title Label (hardware/gesture back handles returning to previous screen) */}
        {tab !== 'awal' && !(tab === 'kinerja' && kinerjaSubtabActive !== null) && (
          <div className="print:hidden flex items-center justify-start">
            <span className="text-[11px] font-semibold text-white bg-[#062152]/80 px-3 py-1 rounded-xl">
              {tab === 'ttd'
                ? 'TTD Slip Gaji'
                : tab === 'manajemen'
                ? 'Manajemen'
                : tab === 'profil'
                ? 'Profil & Pengaturan'
                : tab === 'kegiatan'
                ? 'Daftar Kegiatan'
                : tab === 'kontrol_kerja'
                ? 'Kontrol Kerja'
                : tab === 'jurnal_mengajar'
                ? 'Jurnal Mengajar'
                : tab === 'kinerja'
                ? 'Menu Kinerja'
                : tab === 'riwayat'
                ? 'Riwayat & Perizinan'
                : 'Kepala Unit'}
            </span>
          </div>
        )}

        {/* TAB: AWAL */}
        {tab === 'awal' && (isFreelance ? (
          <div className="space-y-4">
            <section className="bg-white rounded-[24px] shadow-[0_6px_24px_rgba(6,33,82,0.18)] p-4 sm:p-5">
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={openColleaguesModal}
                  className="p-4 rounded-2xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#093275] text-left transition-colors min-h-[76px] shadow-sm flex flex-col justify-between"
                >
                  <Users className="w-5 h-5 text-[#093275] mb-2" />
                  <div>
                    <span className="block text-sm font-bold leading-tight">Daftar Pegawai</span>
                    <span className="block text-[11px] text-[#4B5563] mt-0.5">
                      Lihat profil &amp; masa kerja
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigateTab('jurnal_mengajar')}
                  className="p-4 rounded-2xl bg-[#093275] hover:bg-[#062152] text-white text-left transition-colors min-h-[76px] shadow-sm flex flex-col justify-between"
                >
                  <BookOpen className="w-5 h-5 text-blue-200 mb-2" />
                  <div>
                    <span className="block text-sm font-bold leading-tight">Jurnal Mengajar</span>
                    <span className="block text-[11px] text-blue-100/80 mt-0.5">
                      {myJournals.length > 0 ? `${myJournals.length} catatan mengajar` : 'Catatan KBM harian'}
                    </span>
                  </div>
                </button>
              </div>
            </section>
          </div>
        ) : (
          <div className="grid grid-cols-1 landscape-wide:grid-cols-12 lg:grid-cols-12 gap-4 items-start">
            {/* Card 1: Notif Izin/Cuti ACC + Status Hari Ini (+ Check In/Out) + Jam Masuk/Pulang + Tugas + Jadwal + Status & Daftar Pegawai */}
            <section className="landscape-wide:col-span-6 lg:col-span-6 bg-white rounded-[24px] shadow-[0_6px_24px_rgba(6,33,82,0.18)] p-4 sm:p-5 space-y-4">
              {/* Peringatan Kirim Berkas Izin / Cuti yang Sudah Di-ACC ke Grup WhatsApp Ma'had An-Nama' */}
              {(() => {
                const originBase =
                  typeof window !== 'undefined' && window.location.origin
                    ? window.location.origin
                    : 'https://pegawaiman.web.id';
                const approvedIzinAlerts = myIzin
                  .filter((i) => i.status === 'DISETUJUI' && i.tanggal >= todayIso)
                  .map((i) => {
                    const publicLink = i.shareToken
                      ? `${originBase}/?berkas=${encodeURIComponent(i.shareToken)}`
                      : '';
                    const isToday = i.tanggal === todayIso;
                    const bodyLine = isToday
                      ? `Bismillah, afwan saya hari ini (${formatTanggalID(i.tanggal)}) izin ${i.jenisIzin}, alasan ${i.alasan}`
                      : `Bismillah, afwan saya pada tanggal ${formatTanggalID(i.tanggal)} izin ${i.jenisIzin}, alasan ${i.alasan}`;
                    const message = publicLink ? `${bodyLine}\nlink : ${publicLink}` : bodyLine;
                    return {
                      key: `izin_${i.id}`,
                      kind: 'izin' as const,
                      kindLabel: 'Izin',
                      titleDate: formatTanggalID(i.tanggal),
                      jenis: i.jenisIzin,
                      sortDate: i.tanggal,
                      publicLink,
                      message,
                      target: { kind: 'izin', data: i } as SuratPerizinanTarget,
                    };
                  });

                const approvedCutiAlerts = myCuti
                  .filter(
                    (c) =>
                      c.statusAkhir === 'DISETUJUI' &&
                      c.statusAdmin === 'DISETUJUI' &&
                      c.statusKepalaUnit === 'DISETUJUI' &&
                      c.tanggalBerakhir >= todayIso
                  )
                  .map((c) => {
                    const publicLink = c.shareToken
                      ? `${originBase}/?berkas=${encodeURIComponent(c.shareToken)}`
                      : '';
                    const dateRange =
                      c.tanggalMulai === c.tanggalBerakhir
                        ? formatTanggalID(c.tanggalMulai)
                        : `${formatTanggalID(c.tanggalMulai)} s/d ${formatTanggalID(c.tanggalBerakhir)}`;
                    const coversToday = c.tanggalMulai <= todayIso && c.tanggalBerakhir >= todayIso;
                    const bodyLine = coversToday
                      ? `Bismillah, afwan saya hari ini (${dateRange}) cuti ${c.jenisCuti}, alasan ${c.alasan}`
                      : `Bismillah, afwan saya pada tanggal ${dateRange} cuti ${c.jenisCuti}, alasan ${c.alasan}`;
                    const message = publicLink ? `${bodyLine}\nlink : ${publicLink}` : bodyLine;
                    return {
                      key: `cuti_${c.id}`,
                      kind: 'cuti' as const,
                      kindLabel: 'Cuti',
                      titleDate: dateRange,
                      jenis: c.jenisCuti,
                      sortDate: c.tanggalMulai,
                      publicLink,
                      message,
                      target: { kind: 'cuti', data: c } as SuratPerizinanTarget,
                    };
                  });

                const approvedAlerts = [...approvedIzinAlerts, ...approvedCutiAlerts].sort((a, b) =>
                  a.sortDate.localeCompare(b.sortDate)
                );

                if (approvedAlerts.length === 0) return null;

                return (
                  <div className="space-y-2.5">
                    {approvedAlerts.map((item) => {
                      const isCollapsed = Boolean(sentPermitMap[item.key]);
                      const waUrl = `https://wa.me/?text=${encodeURIComponent(item.message)}`;
                      const isCopied = copiedPermitKey === item.key;

                      if (isCollapsed) {
                        return (
                          <div
                            key={item.key}
                            className="rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-emerald-950"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span className="font-bold truncate">
                                Berkas {item.kindLabel} ({item.titleDate}) telah disetujui · Sudah ditandai terkirim
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleSentPermitKey(item.key, false)}
                              className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 font-bold text-[11px] shrink-0"
                            >
                              Tampilkan
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={item.key}
                          className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3.5 space-y-2.5 shadow-sm"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-xl bg-amber-200/90 text-amber-900 flex items-center justify-center shrink-0">
                                <AlertTriangle className="w-4 h-4" />
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-extrabold text-amber-950 leading-snug">
                                  PERINGATAN: Kirim Berkas {item.kindLabel} ke Grup WhatsApp Ma&apos;had An-Nama&apos;
                                </p>
                                <p className="text-[11px] text-amber-900 mt-0.5 leading-snug">
                                  Pengajuan {item.kindLabel.toLowerCase()} ({item.jenis} · {item.titleDate}) sudah di-ACC. Segera kirimkan pesan &amp; link berkas berikut:
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleSentPermitKey(item.key, true)}
                              title="Tandai sudah dikirim ke grup WhatsApp"
                              className="px-2 py-1 rounded-lg border border-amber-300 bg-white/80 hover:bg-white text-[10px] font-bold text-amber-900 whitespace-nowrap shrink-0"
                            >
                              Sudah Dikirim
                            </button>
                          </div>

                          <div className="rounded-xl border border-amber-200 bg-white px-3 py-2 text-[11px] text-[#1F2937] whitespace-pre-wrap break-all leading-relaxed font-medium select-all">
                            {item.message}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm transition-colors text-center"
                            >
                              <MessageCircle className="w-4 h-4 shrink-0" />
                              <span>Kirim ke Grup WhatsApp Ma&apos;had An-Nama&apos;</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                  void navigator.clipboard.writeText(item.message).then(() => {
                                    setCopiedPermitKey(item.key);
                                    setTimeout(() => {
                                      setCopiedPermitKey((curr) => (curr === item.key ? null : curr));
                                    }, 2200);
                                  });
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-bold transition-colors whitespace-nowrap"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                                  <span>Tersalin</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Salin Pesan</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setViewingPermitForm({ target: item.target, canDownload: true })}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold transition-colors whitespace-nowrap"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Lihat Berkas</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Top Status Banner + Compact Check In / Check Out on the right side */}
              {(() => {
                const todayApprovedCuti = myCuti.some(
                  (c) => c.statusAkhir === 'DISETUJUI' && c.tanggalMulai <= todayIso && c.tanggalBerakhir >= todayIso
                );
                const todayApprovedIzin = myIzin.some((i) => i.status === 'DISETUJUI' && i.tanggal === todayIso);
                const todayEffectiveStatus = todayAttendance
                  ? getEffectiveStatusMasuk(todayAttendance, staff.jadwalKerja)
                  : '';
                const isLateToday = todayEffectiveStatus.toLowerCase().includes('terlambat');
                const isHolidayCheckIn = todayEffectiveStatus === 'Masuk Hari Libur';

                let bannerClass = 'bg-red-50 border-red-200 text-red-900';
                let mainStatusText = 'Belum Check In';
                let badgeRightText = 'BELUM';

                if (todayApprovedCuti) {
                  bannerClass = 'bg-blue-50 border-blue-200 text-blue-900';
                  mainStatusText = 'Cuti Disetujui';
                  badgeRightText = 'CUTI';
                } else if (todayApprovedIzin) {
                  bannerClass = 'bg-blue-50 border-blue-200 text-blue-900';
                  mainStatusText = 'Izin Disetujui';
                  badgeRightText = 'IZIN';
                } else if (todayAttendance) {
                  bannerClass = isHolidayCheckIn
                    ? 'bg-blue-50 border-blue-200 text-blue-900'
                    : isLateToday
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-[#D7FBE6] border-[#9CE8BD] text-[#065F46]';
                  mainStatusText = `Check In - ${todayEffectiveStatus}`;
                  badgeRightText = isHolidayCheckIn ? 'HARI LIBUR' : isLateToday ? 'TELAT' : 'TEPAT WAKTU';
                } else if (isLiburToday) {
                  bannerClass = 'bg-blue-50 border-blue-200 text-blue-900';
                  mainStatusText = todayHolidayTanggalPenting
                    ? `Libur - ${todayHolidayTanggalPenting.namaKegiatan}`
                    : 'Libur Sesuai Jadwal';
                  badgeRightText = 'LIBUR';
                }

                const schedInMin = parseJamToMinutes(todaySchedule?.jamMasuk);
                const nowMin = parseJamToMinutes(clock.hhmm);
                const isPastScheduleIn = schedInMin !== null && nowMin !== null && nowMin > schedInMin;
                const isBeforeScheduleOut = !isLiburToday && clock.hhmm < (todaySchedule?.jamPulang || '15:00');

                return (
                  <div className={`rounded-2xl border px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2.5 ${bannerClass}`}>
                    <div className="min-w-0">
                      <p className="text-[10px] sm:text-[11px] font-bold tracking-wider uppercase opacity-80">
                        STATUS HARI INI
                      </p>
                      <p className="text-sm sm:text-base font-extrabold leading-snug truncate">{mainStatusText}</p>
                      {todayAttendance?.alasanMasukLibur && (
                        <p className="text-[11px] opacity-90 mt-0.5 truncate">
                          Alasan masuk: {todayAttendance.alasanMasukLibur}
                        </p>
                      )}
                      {todayAttendance?.alasanTerlambat && (
                        <p className="text-[11px] opacity-90 mt-0.5 truncate">
                          Alasan terlambat: {todayAttendance.alasanTerlambat}
                        </p>
                      )}
                      {todayAttendance?.alasanPulangCepat && (
                        <p className="text-[11px] opacity-90 mt-0.5 truncate">
                          Alasan pulang cepat: {todayAttendance.alasanPulangCepat}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0">
                      {todayApprovedCuti || todayApprovedIzin ? (
                        <span className="text-xs font-extrabold uppercase tracking-wide">{badgeRightText}</span>
                      ) : !todayAttendance ? (
                        isLiburToday ? (
                          <button
                            type="button"
                            onClick={() => {
                              setHolidayReason('');
                              setShowHolidayCheckInModal(true);
                            }}
                            disabled={submitting}
                            className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 inline-flex items-center justify-center gap-1.5 text-xs font-extrabold whitespace-nowrap transition-colors disabled:opacity-50 shadow-sm"
                          >
                            <Calendar className="w-3.5 h-3.5 shrink-0" />
                            <span>{submitting ? 'Memvalidasi...' : 'Check In Libur'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (isPastScheduleIn) {
                                setLateReason('');
                                setShowLateCheckInModal(true);
                              } else {
                                void executeCheckIn();
                              }
                            }}
                            disabled={submitting}
                            className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 inline-flex items-center justify-center gap-1.5 text-xs font-extrabold whitespace-nowrap transition-colors disabled:opacity-50 shadow-sm"
                          >
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            <span>{submitting ? 'Memvalidasi...' : 'Check In'}</span>
                          </button>
                        )
                      ) : !todayAttendance.jamCheckOut ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (isBeforeScheduleOut) {
                              setEarlyOutReason('');
                              setShowForceCheckOutConfirm(true);
                            } else {
                              setShowCheckOutConfirm(true);
                            }
                          }}
                          disabled={submitting}
                          className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3 py-2 inline-flex items-center justify-center gap-1.5 text-xs font-extrabold whitespace-nowrap transition-colors disabled:opacity-50 shadow-sm"
                        >
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {submitting
                              ? 'Memvalidasi...'
                              : isBeforeScheduleOut
                              ? 'Check Out Paksa'
                              : 'Check Out'}
                          </span>
                        </button>
                      ) : (
                        <span className="rounded-xl bg-white/80 border border-[#9CE8BD] text-[#065F46] px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-extrabold whitespace-nowrap">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Sudah Check Out</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Baris 1: Jam Masuk | Jam Pulang | Tugas (tetap sejajar HP & Laptop) */}
              <div className="grid grid-cols-[1fr_1fr_1.35fr] sm:grid-cols-3 gap-2 sm:gap-3 items-stretch">
                <div className="bg-[#F7F9FC] rounded-2xl py-2 px-2 sm:px-3 text-center border border-slate-100 flex flex-col justify-center">
                  <span className="text-[10px] sm:text-[11px] font-semibold text-[#6B7280] leading-tight block">
                    Jam Masuk Hari Ini
                  </span>
                  <span className="mt-1 block font-extrabold text-base sm:text-xl text-[#111827] tabular-nums">
                    {todayAttendance?.jamCheckIn || '--:--'}
                  </span>
                </div>
                <div className="bg-[#F7F9FC] rounded-2xl py-2 px-2 sm:px-3 text-center border border-slate-100 flex flex-col justify-center">
                  <span className="text-[10px] sm:text-[11px] font-semibold text-[#6B7280] leading-tight block">
                    Jam Pulang Hari Ini
                  </span>
                  <span className="mt-1 block font-extrabold text-base sm:text-xl text-[#111827] tabular-nums">
                    {todayAttendance?.jamCheckOut || '--:--'}
                  </span>
                </div>
                <div className="flex">
                  <button
                    type="button"
                    onClick={() => setShowTugasModal(true)}
                    className="relative w-full min-h-[54px] sm:min-h-[58px] rounded-2xl bg-[#093275] hover:bg-[#062152] text-white px-2.5 py-2 flex flex-col items-center justify-center text-center gap-0.5 transition-colors shadow-sm"
                  >
                    {totalTugasCount > 0 && (
                      <span
                        title={`${totalTugasCount} tugas perlu diselesaikan`}
                        className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow ring-2 ring-white tabular-nums"
                      >
                        {totalTugasCount}
                      </span>
                    )}
                    <ListTodo className="w-4 h-4 shrink-0 text-blue-200" />
                    <span className="text-[11px] sm:text-xs font-extrabold leading-tight">Tugas</span>
                    <span className="text-[9.5px] font-medium text-blue-100/85 leading-none">
                      {totalTugasCount > 0 ? `${totalTugasCount} perlu aksi` : 'Semua selesai'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Baris 2: Jadwal Masuk | Jadwal Pulang | Status & Daftar Pegawai (tetap sejajar HP & Laptop) */}
              <div className="grid grid-cols-[1fr_1fr_1.35fr] sm:grid-cols-3 gap-2 sm:gap-3 items-stretch">
                <div className="py-1.5 px-1 text-center flex flex-col justify-center">
                  <span className="text-[10px] sm:text-[11px] font-semibold text-[#6B7280] leading-tight block">
                    Jadwal Masuk Hari Ini
                  </span>
                  <span className="mt-1 block text-base sm:text-lg font-extrabold text-[#093275] tabular-nums">
                    {isLiburToday ? 'Libur' : todaySchedule.jamMasuk}
                  </span>
                </div>
                <div className="py-1.5 px-1 text-center flex flex-col justify-center">
                  <span className="text-[10px] sm:text-[11px] font-semibold text-[#6B7280] leading-tight block">
                    Jadwal Pulang Hari Ini
                  </span>
                  <span className="mt-1 block text-base sm:text-lg font-extrabold text-[#093275] tabular-nums">
                    {isLiburToday ? 'Libur' : todaySchedule.jamPulang}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void openStatusFeedModal()}
                    title="Status Harian Aktivitas Pegawai"
                    className="w-full min-h-[54px] sm:min-h-[58px] rounded-2xl bg-[#093275] hover:bg-[#062152] text-white px-1.5 py-1.5 sm:px-2.5 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 shadow-sm transition-colors text-center"
                  >
                    <ActivityIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-300 shrink-0" />
                    <span className="text-[9.5px] sm:text-[11px] font-bold leading-[1.1]">
                      Status
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={openColleaguesModal}
                    title="Daftar Semua Pegawai"
                    className="w-full min-h-[54px] sm:min-h-[58px] rounded-2xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#093275] px-1.5 py-1.5 sm:px-2.5 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 shadow-sm transition-colors text-center"
                  >
                    <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#093275] shrink-0" />
                    <span className="text-[9.5px] sm:text-[11px] font-bold leading-[1.1]">
                      Daftar Pegawai
                    </span>
                  </button>
                </div>
              </div>

              {todayAttendance && (
                <div className="text-xs text-[#4B5563] bg-blue-50/70 border border-blue-100 rounded-2xl px-3.5 py-2.5 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#093275] shrink-0" />
                  <span>
                    Lokasi Check In: <strong className="text-[#111827]">{todayAttendance.lokasiMasukNama}</strong> (
                    {todayAttendance.jarakMasukMeter} m)
                    {todayAttendance.lokasiPulangNama && (
                      <>
                        {' '}
                        · Check Out: <strong className="text-[#111827]">{todayAttendance.lokasiPulangNama}</strong> (
                        {todayAttendance.jarakPulangMeter} m)
                      </>
                    )}
                  </span>
                </div>
              )}
            </section>

            {/* Card 2: Aktivitas & Kinerja Pegawai */}
            <section className="landscape-wide:col-span-6 lg:col-span-6 bg-white rounded-[24px] shadow-[0_6px_24px_rgba(6,33,82,0.18)] p-4 sm:p-5 space-y-4">
              <h2 className="text-base font-extrabold text-[#111827]">Aktivitas &amp; Kinerja Pegawai</h2>

              {/* Left: Vertical Stats (Green, Red, Purple) | Right: Circular Chart */}
              {(() => {
                const total = summaryStats.tepatWaktu + summaryStats.terlambat + summaryStats.izinCuti;
                const radius = 38;
                const circumference = 2 * Math.PI * radius;
                const segments = [
                  { key: 'tepatWaktu', value: summaryStats.tepatWaktu, color: '#16A34A' },
                  { key: 'terlambat', value: summaryStats.terlambat, color: '#DC2626' },
                  { key: 'izinCuti', value: summaryStats.izinCuti, color: '#7C3AED' },
                ].filter((s) => s.value > 0);
                let cumulativeLen = 0;

                return (
                  <div className="grid grid-cols-12 gap-3 items-center bg-[#F7F9FC] rounded-2xl p-3 sm:p-4 border border-slate-100">
                    <div className="col-span-7 space-y-2">
                      <div className="flex items-center justify-between gap-2 bg-white rounded-xl px-3 py-2 border border-slate-100">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 shrink-0" />
                          <span className="text-xs font-semibold text-[#1F2937] truncate">Tepat Waktu</span>
                        </div>
                        <span className="text-base font-extrabold text-emerald-700 tabular-nums shrink-0">
                          {summaryStats.tepatWaktu}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 bg-white rounded-xl px-3 py-2 border border-slate-100">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-full bg-red-600 shrink-0" />
                          <span className="text-xs font-semibold text-[#1F2937] truncate">Terlambat</span>
                        </div>
                        <span className="text-base font-extrabold text-red-700 tabular-nums shrink-0">
                          {summaryStats.terlambat}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 bg-white rounded-xl px-3 py-2 border border-slate-100">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-purple-600 shrink-0" />
                            <span className="text-xs font-semibold text-[#1F2937] truncate">Izin / Cuti</span>
                          </div>
                          <p className="text-[10px] font-medium text-[#6B7280] pl-4.5 mt-0.5">
                            Sisa Cuti: {summaryStats.sisaCuti}
                          </p>
                        </div>
                        <span className="text-base font-extrabold text-purple-700 tabular-nums shrink-0">
                          {summaryStats.izinCuti}
                        </span>
                      </div>
                    </div>

                    <div className="col-span-5 flex flex-col items-center justify-center">
                      <div className="relative w-28 h-28 sm:w-32 sm:h-32 flex items-center justify-center">
                        <svg viewBox="0 0 110 110" className="w-full h-full" role="img" aria-label="Grafik Aktivitas Pegawai">
                          <circle
                            cx="55"
                            cy="55"
                            r={radius}
                            fill="transparent"
                            stroke="#E2E8F0"
                            strokeWidth="18"
                          />
                          {total > 0 && (
                            <g transform="rotate(-90 55 55)">
                              {segments.map((seg) => {
                                const segLen = (seg.value / total) * circumference;
                                const dashOffset = -cumulativeLen;
                                cumulativeLen += segLen;
                                return (
                                  <circle
                                    key={seg.key}
                                    cx="55"
                                    cy="55"
                                    r={radius}
                                    fill="transparent"
                                    stroke={seg.color}
                                    strokeWidth="18"
                                    strokeDasharray={`${segLen} ${circumference - segLen}`}
                                    strokeDashoffset={dashOffset}
                                  />
                                );
                              })}
                            </g>
                          )}
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                          <span className="text-lg font-extrabold text-[#111827] tabular-nums leading-none">{total}</span>
                          <span className="text-[10px] font-semibold text-[#6B7280] mt-0.5">Total</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Informasi Tambahan: Total Jam Kerja Periode 26 - 25 & Persentase */}
              <div className="bg-[#F7F9FC] rounded-2xl p-3.5 border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#1F2937]">
                      <Clock className="w-3.5 h-3.5 text-[#093275]" />
                      <span>Total Jam Kerja Periode ({workHoursStats.periodRangeLabel})</span>
                    </div>
                    <p className="text-[11px] text-[#6B7280] mt-0.5">
                      {workHoursStats.completedShiftsCount} shift tercatat
                      {workHoursStats.ongoingToday ? ' (termasuk hari ini berjalan)' : ''}
                      {workHoursStats.hasScheduleTarget
                        ? ` · Target jadwal: ${workHoursStats.targetLabel}`
                        : ' · Belum ada target jadwal kerja'}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="text-sm sm:text-base font-extrabold text-[#093275]">
                      {workHoursStats.workedLabel}
                    </span>
                    {workHoursStats.hasScheduleTarget && (
                      <span className="ml-2 px-2 py-0.5 rounded-lg bg-blue-50 border border-blue-200 text-[#093275] text-xs font-extrabold">
                        {workHoursStats.percentage}%
                      </span>
                    )}
                  </div>
                </div>
                {workHoursStats.hasScheduleTarget && (
                  <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        workHoursStats.percentage >= 100
                          ? 'bg-emerald-600'
                          : workHoursStats.percentage >= 75
                          ? 'bg-[#093275]'
                          : 'bg-amber-500'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, workHoursStats.percentage))}%` }}
                    />
                  </div>
                )}
                {workHoursStats.missingCheckOutCount > 0 && (
                  <p className="text-[10px] text-amber-700 font-medium">
                    * {workHoursStats.missingCheckOutCount} riwayat absensi tanpa jam Check Out belum terhitung durasinya.
                  </p>
                )}
              </div>

              {/* Primary Permit & Profile Action Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 landscape-wide:grid-cols-2 xl:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowIzinModal(true)}
                  className="p-3 rounded-2xl bg-[#093275] hover:bg-[#062152] text-white text-left transition-colors min-h-[48px] shadow-sm"
                >
                  <FileText className="w-4 h-4 text-blue-200 mb-1" />
                  <span className="block text-xs font-bold">Izin Tidak Masuk</span>
                  <span className="block text-[10px] text-blue-100/80">Ajukan &amp; pelimpahan</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowCutiModal(true)}
                  className="p-3 rounded-2xl bg-[#093275] hover:bg-[#062152] text-white text-left transition-colors min-h-[48px] shadow-sm"
                >
                  <CalendarCheck className="w-4 h-4 text-blue-200 mb-1" />
                  <span className="block text-xs font-bold">Pengajuan Cuti</span>
                  <span className="block text-[10px] text-blue-100/80">Sisa {summaryStats.sisaCuti} hari kerja</span>
                </button>

                <button
                  type="button"
                  onClick={() => openRiwayatTab()}
                  className="relative p-3 rounded-2xl border border-slate-200 bg-[#F7F9FC] hover:border-[#093275] hover:bg-blue-50/40 text-left transition-colors min-h-[48px]"
                >
                  {riwayatBadgeCount > 0 && (
                    <span
                      title={`${riwayatBadgeCount} pembaruan riwayat kehadiran atau perizinan`}
                      className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow ring-2 ring-white tabular-nums"
                    >
                      {riwayatBadgeCount}
                    </span>
                  )}
                  <div className="flex items-center gap-1.5 mb-1">
                    <Clock className="w-4 h-4 text-emerald-700" />
                    <ClipboardList className="w-4 h-4 text-[#093275]" />
                  </div>
                  <span className="block text-xs font-bold text-[#111827]">Riwayat Kehadiran &amp; Izin</span>
                  <span className="block text-[10px] text-[#6B7280]">
                    {myAttendance.length} absensi · {myIzin.length + myCuti.length} izin/cuti
                  </span>
                </button>

                <button
                  type="button"
                  onClick={openTanggalPentingModal}
                  className="relative p-3 rounded-2xl border border-slate-200 bg-[#F7F9FC] hover:border-[#093275] hover:bg-blue-50/40 text-left transition-colors min-h-[48px]"
                >
                  {effectiveTanggalPentingBadge > 0 && (
                    <span
                      title={`${effectiveTanggalPentingBadge} agenda Tanggal Penting baru`}
                      className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow ring-2 ring-white tabular-nums"
                    >
                      {effectiveTanggalPentingBadge}
                    </span>
                  )}
                  <Calendar className="w-4 h-4 text-[#093275] mb-1" />
                  <span className="block text-xs font-bold text-[#111827]">Tanggal Penting</span>
                  <span className="block text-[10px] text-[#6B7280]">
                    {importantDates.length > 0 ? `${importantDates.length} agenda terjadwal` : 'Agenda & informasi'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={openKontrolKerjaTab}
                  className="relative p-3 rounded-2xl bg-[#093275] hover:bg-[#062152] text-white text-left transition-colors min-h-[48px] shadow-sm"
                >
                  {kontrolBadgeCount > 0 && (
                    <span
                      title={`${kontrolBadgeCount} kontrol kerja perlu diperhatikan`}
                      className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow ring-2 ring-white tabular-nums"
                    >
                      {kontrolBadgeCount}
                    </span>
                  )}
                  <ClipboardCheck className="w-4 h-4 text-blue-200 mb-1" />
                  <span className="block text-xs font-bold">Kontrol Kerja</span>
                  <span className="block text-[10px] text-blue-100/80">
                    {kontrolPendingCount > 0
                      ? `${kontrolPendingCount} tugas belum selesai`
                      : kontrolUnreadNotifs.length > 0
                      ? `${kontrolUnreadNotifs.length} pembaruan baru`
                      : 'Checklist tugas harian'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateTab('jurnal_mengajar')}
                  className="p-3 rounded-2xl bg-[#093275] hover:bg-[#062152] text-white text-left transition-colors min-h-[48px] shadow-sm"
                >
                  <BookOpen className="w-4 h-4 text-blue-200 mb-1" />
                  <span className="block text-xs font-bold">Jurnal Mengajar</span>
                  <span className="block text-[10px] text-blue-100/80">
                    {myJournals.length > 0 ? `${myJournals.length} catatan mengajar` : 'Catatan KBM harian'}
                  </span>
                </button>
              </div>
            </section>
          </div>
        ))}

        {/* TAB: GAJI (Slip Gaji) */}
        {tab === 'ttd' && (
          <div className="space-y-4">
            <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#1F2937]">Slip Gaji</h2>
                  <p className="text-xs text-[#6B7280]">Daftar slip mukafaah yang telah dipublikasikan Administrator</p>
                </div>
                <select
                  value={payrollYearFilter}
                  onChange={(e) => setPayrollYearFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-[#1F2937]"
                >
                  {getAcademicYearOptions().map((ta) => (
                    <option key={ta} value={ta}>
                      TA {ta}
                    </option>
                  ))}
                </select>
              </div>

              {filteredPayrolls.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#6B7280]">
                  Belum ada slip gaji yang dipublikasikan untuk tahun ajaran {payrollYearFilter}.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse border border-slate-300">
                    <thead className="bg-[#093275] text-white">
                      <tr>
                        <th className="py-2.5 px-3 border border-[#062152] font-bold">No</th>
                        <th className="py-2.5 px-3 border border-[#062152] font-bold">Periode</th>
                        <th className="py-2.5 px-3 border border-[#062152] font-bold text-right">Total Mukafaah</th>
                        <th className="py-2.5 px-3 border border-[#062152] font-bold text-center">Status TTD</th>
                        <th className="py-2.5 px-3 border border-[#062152] font-bold">Waktu TTD</th>
                        <th className="py-2.5 px-3 border border-[#062152] font-bold text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPayrolls.map((p, idx) => {
                        const sig = payrollSigMap.get(p.id) || null;
                        return (
                          <tr key={p.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 border border-slate-300 font-mono-tabular text-center text-[#6B7280]">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-3 border border-slate-300 font-bold text-[#1F2937]">
                              {p.periodeLabel}
                            </td>
                            <td className="py-2.5 px-3 border border-slate-300 text-right font-bold text-[#093275] font-mono-tabular whitespace-nowrap">
                              {formatRupiah(p.totalMukafaah)}
                            </td>
                            <td className="py-2.5 px-3 border border-slate-300 text-center whitespace-nowrap">
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${getStatusBadgeClass(
                                  p.isSigned ? 'Sudah TTD' : 'Belum TTD'
                                )}`}
                              >
                                {p.isSigned ? 'Sudah TTD' : 'Belum TTD'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 border border-slate-300 font-mono-tabular text-[#4B5563] whitespace-nowrap">
                              {p.isSigned ? p.signedAt || '-' : '-'}
                            </td>
                            <td className="py-2.5 px-3 border border-slate-300 text-center whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedPayrollSlip(p)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-[#1F2937] hover:bg-slate-100"
                                >
                                  Lihat Slip
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void downloadSlipGajiPdf(school.namaSekolah, p, sig, {
                                      schoolLogoUrl:
                                        sanitizeSafeUrl(school.logoHeaderUrl) ||
                                        sanitizeSafeUrl(school.logoLoginUrl) ||
                                        undefined,
                                      employeeEmail: staff.email,
                                      employeePendidikan: staff.pendidikanTerakhir,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-[#1F2937] hover:bg-slate-100"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  PDF
                                </button>
                                {!p.isSigned && (
                                  <button
                                    type="button"
                                    onClick={() => setSigningPayroll(p)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#093275] text-white text-xs font-semibold hover:bg-[#062152]"
                                  >
                                    <PenTool className="w-3.5 h-3.5" />
                                    TTD
                                  </button>
                                )}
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
          </div>
        )}

        {/* TAB: KEGIATAN (Card Layout, 10 per page with pagination & Peserta & TTD) */}
        {tab === 'kegiatan' && (() => {
          const KEGIATAN_PER_PAGE = 10;
          const totalKegiatan = myActivities.length;
          const totalPages = Math.max(1, Math.ceil(totalKegiatan / KEGIATAN_PER_PAGE));
          const safePage = Math.min(Math.max(1, kegiatanPage), totalPages);
          const startIdx = (safePage - 1) * KEGIATAN_PER_PAGE;
          const pagedActivities = myActivities.slice(startIdx, startIdx + KEGIATAN_PER_PAGE);

          const goToKegiatanPage = (nextPage: number) => {
            const clamped = Math.min(Math.max(1, nextPage), totalPages);
            setKegiatanPage(clamped);
            kegiatanSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          };

          const pageNumbers: number[] = [];
          for (let p = 1; p <= totalPages; p += 1) pageNumbers.push(p);

          return (
            <section
              ref={kegiatanSectionRef}
              className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#1F2937]">Daftar Kegiatan Pegawai</h2>
                  <p className="text-xs text-[#6B7280]">
                    Kegiatan yang ditujukan kepada Anda. Ketuk foto untuk memperbesar, lihat peserta &amp; TTD, lalu lakukan tanda tangan atau ajukan izin.
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
                  {pendingActivitiesCount > 0 && (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold whitespace-nowrap tabular-nums">
                      {pendingActivitiesCount} belum TTD
                    </span>
                  )}
                  {totalKegiatan > 0 && (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 text-[#1F2937] text-[11px] font-bold whitespace-nowrap tabular-nums">
                      Total {totalKegiatan} kegiatan
                    </span>
                  )}
                </div>
              </div>

              {totalKegiatan === 0 ? (
                <div className="p-8 text-center text-xs text-[#6B7280]">Belum ada kegiatan yang ditujukan kepada Anda.</div>
              ) : (
                <>
                  <div className="space-y-3">
                    {pagedActivities.map((act) => {
                      const action = activityActionMap.get(act.id);
                      const statusLabel = action ? action.tipeAksi : 'BELUM';
                      const parsedLoc = parseLocationWithLink(act.lokasi, act.lokasiUrl);
                      const canSign = hasActivityStarted(act.tanggal, act.jamMulai, clock.isoDate, clock.hhmm);
                      const signLockNote = !canSign && !action ? formatActivitySignLockedMessage(act.tanggal, act.jamMulai) : '';
                      const targetCount = act.targetStaffIds?.length || 0;
                      return (
                        <div
                          key={act.id}
                          className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
                        >
                          <div className="flex items-start gap-3.5 min-w-0 flex-1">
                            {act.fotoUrl ? (
                              <button
                                type="button"
                                onClick={() => setPreviewActivityPhoto({ url: act.fotoUrl!, title: act.namaKegiatan })}
                                className="w-20 h-20 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0 hover:ring-2 hover:ring-[#093275] transition-all"
                                title="Ketuk untuk melihat foto kegiatan"
                              >
                                <img
                                  src={act.fotoUrl}
                                  alt={act.namaKegiatan}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ) : (
                              <div className="w-20 h-20 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center text-slate-400 shrink-0">
                                <ImageIcon className="w-6 h-6" />
                                <span className="text-[9px] mt-1 font-semibold">Kegiatan</span>
                              </div>
                            )}

                            <div className="space-y-1 min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-sm text-[#1F2937]">{act.namaKegiatan}</span>
                                <span
                                  className={`px-2 py-0.5 rounded-lg text-[11px] font-bold ${
                                    !action
                                      ? 'bg-red-600 text-white'
                                      : getStatusBadgeClass(statusLabel)
                                  }`}
                                >
                                  {!action ? 'Belum TTD' : statusLabel}
                                </span>
                                {act.tampilDiTanggalPenting && (
                                  <span className="px-2 py-0.5 rounded-lg bg-blue-50 text-[#093275] border border-blue-200 text-[10px] font-bold">
                                    Tanggal Penting
                                  </span>
                                )}
                              </div>

                              <p className="text-xs font-semibold text-[#093275] font-mono-tabular">
                                {formatTanggalRentangHariID(act.tanggal, act.tanggalSelesai)} · {act.jamMulai}–{act.jamSelesai} WIB
                              </p>

                              <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5563]">
                                <MapPin className="w-3.5 h-3.5 text-[#093275] shrink-0" />
                                {parsedLoc.label && parsedLoc.label !== parsedLoc.url && (
                                  <span>{parsedLoc.label}</span>
                                )}
                                {parsedLoc.url && (
                                  <a
                                    href={parsedLoc.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[#093275] font-semibold text-[11px] hover:bg-blue-100"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    Buka Lokasi
                                  </a>
                                )}
                                {targetCount > 0 && (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-[#6B7280] tabular-nums">
                                    <Users className="w-3 h-3" />
                                    {targetCount} peserta
                                  </span>
                                )}
                              </div>

                              {action && (
                                <div className="space-y-1">
                                  <p className="text-[11px] text-[#6B7280]">
                                    Tercatat pada {action.actedAt}
                                    {action.alasanIzin ? ` · Alasan: ${action.alasanIzin}` : ''}
                                  </p>
                                  {action.saran && (
                                    <p className="text-[11px] text-[#374151] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 break-words">
                                      <strong>Saran Anda:</strong> {action.saran}
                                    </p>
                                  )}
                                </div>
                              )}
                              {signLockNote && (
                                <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 inline-flex items-center gap-1.5">
                                  <Lock className="w-3 h-3 shrink-0" />
                                  <span>{signLockNote} (Izin tetap bisa diajukan sekarang)</span>
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void openActivityParticipants(act)}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-xs font-semibold text-[#093275]"
                            >
                              <Users className="w-3.5 h-3.5" />
                              Peserta &amp; TTD
                            </button>
                            {act.fotoUrl && (
                              <button
                                type="button"
                                onClick={() => setPreviewActivityPhoto({ url: act.fotoUrl!, title: act.namaKegiatan })}
                                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#1F2937] hover:bg-slate-50"
                              >
                                Lihat Foto
                              </button>
                            )}
                            {!action ? (
                              <>
                                <button
                                  type="button"
                                  disabled={!canSign}
                                  title={signLockNote || 'Tanda tangan kehadiran kegiatan'}
                                  onClick={() => {
                                    if (!canSign) return;
                                    setActivitySaran('');
                                    setSigningActivity(act);
                                  }}
                                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold ${
                                    canSign
                                      ? 'bg-[#093275] text-white hover:bg-[#062152]'
                                      : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                  }`}
                                >
                                  {canSign ? <PenTool className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                                  {canSign ? 'Tanda Tangan' : 'TTD Belum Dibuka'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActivityIzinReason('');
                                    setActivitySaran('');
                                    setIzinActivityTarget(act);
                                  }}
                                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100"
                                >
                                  Izin
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setSaranActivityTarget({ activity: act, saran: action.saran || '' })}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-blue-200 bg-blue-50/70 text-[#093275] text-xs font-semibold hover:bg-blue-100"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                {action.saran ? 'Edit Saran' : 'Tulis Saran'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Pagination Bar */}
                  <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-[11px] text-[#6B7280] tabular-nums">
                      Menampilkan <strong>{startIdx + 1}–{Math.min(startIdx + KEGIATAN_PER_PAGE, totalKegiatan)}</strong> dari{' '}
                      <strong>{totalKegiatan}</strong> kegiatan (Halaman {safePage} dari {totalPages})
                    </p>
                    {totalPages > 1 && (
                      <div className="flex items-center gap-1 flex-wrap">
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => goToKegiatanPage(safePage - 1)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#1F2937] hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                          Sebelumnya
                        </button>
                        {pageNumbers.map((num) => (
                          <button
                            key={num}
                            type="button"
                            onClick={() => goToKegiatanPage(num)}
                            className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-bold tabular-nums border transition-colors ${
                              num === safePage
                                ? 'bg-[#093275] text-white border-[#093275]'
                                : 'bg-white text-[#1F2937] border-slate-200 hover:bg-blue-50 hover:border-blue-200'
                            }`}
                          >
                            {num}
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() => goToKegiatanPage(safePage + 1)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#1F2937] hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          Berikutnya
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          );
        })()}

        {/* TAB: KINERJA / KONTROL KERJA / JURNAL MENGAJAR */}
        {(tab === 'kinerja' || tab === 'kontrol_kerja') && isFreelance && (
          <div className="space-y-4">
            <section className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-3">
              <div>
                <h2 className="text-base font-extrabold text-[#111827]">Kinerja Pegawai</h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Akses KPI dan Rapot Kinerja khusus untuk Pegawai Tetap &amp; Kontrak. Anda tetap dapat membaca dan menandatangani Berita Acara di bawah ini.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
                <div className="px-4 py-3.5 flex items-center gap-3.5 bg-slate-50/60 opacity-75">
                  <span className="w-10 h-10 rounded-2xl bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center shrink-0">
                    <Lock className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-600">KPI</p>
                    <p className="text-xs text-[#6B7280]">Khusus Pegawai Tetap &amp; Kontrak</p>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-slate-200/80 text-slate-600 text-[10px] font-bold shrink-0">
                    Terkunci
                  </span>
                </div>
                <div className="px-4 py-3.5 flex items-center gap-3.5 bg-slate-50/60 opacity-75">
                  <span className="w-10 h-10 rounded-2xl bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center shrink-0">
                    <Award className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-600">Rapot Kinerja</p>
                    <p className="text-xs text-[#6B7280]">Khusus Pegawai Tetap &amp; Kontrak</p>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-slate-200/80 text-slate-600 text-[10px] font-bold shrink-0">
                    Terkunci
                  </span>
                </div>
                <div className="px-4 py-3.5 flex items-center gap-3.5 bg-white">
                  <span className="w-10 h-10 rounded-2xl bg-blue-50 border border-blue-200 text-[#093275] flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#111827]">Berita Acara</p>
                    <p className="text-xs text-[#6B7280]">
                      {myBeritaAcara.length > 0
                        ? `${myBeritaAcara.length} catatan resmi tersedia`
                        : 'Belum ada berita acara'}
                    </p>
                  </div>
                  {unsignedBeritaAcaraCount > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-red-600 text-white text-[10px] font-bold tabular-nums shrink-0">
                      {unsignedBeritaAcaraCount} belum TTD
                    </span>
                  )}
                </div>
              </div>
            </section>

            {myBeritaAcara.length > 0 && (
              <section className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-extrabold text-[#111827]">Daftar Berita Acara</h3>
                <div className="space-y-2.5">
                  {myBeritaAcara.map((ba) => {
                    const safeDoc = normalizeSafeDocUrl(ba.berkasUrl);
                    return (
                      <div
                        key={ba.id}
                        className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-bold text-[#111827]">{ba.kegiatan}</p>
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                                ba.isSigned
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {ba.isSigned ? 'Sudah TTD' : 'Belum TTD'}
                            </span>
                          </div>
                          <p className="text-xs text-[#6B7280]">
                            {formatTanggalID(ba.tanggal)}
                            {ba.keterangan ? ` · ${ba.keterangan}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {safeDoc && (
                            <button
                              type="button"
                              onClick={() =>
                                setBaDocPreview({
                                  title: `Berkas Berita Acara — ${ba.kegiatan} (${formatTanggalID(ba.tanggal)})`,
                                  url: safeDoc,
                                })
                              }
                              className="px-3 py-1.5 rounded-xl bg-white hover:bg-blue-50 border border-slate-200 text-[#093275] text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Berkas
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSigningBeritaAcara(ba)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
                              ba.isSigned
                                ? 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                                : 'bg-[#093275] hover:bg-[#062152] text-white'
                            }`}
                          >
                            <PenTool className="w-3.5 h-3.5" />
                            {ba.isSigned ? 'TTD Ulang' : 'Tandatangani'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {((tab === 'kinerja' || tab === 'kontrol_kerja') && !isFreelance || tab === 'jurnal_mengajar') && (
          <KinerjaEmployeeView
            staff={staff}
            school={school}
            directory={directory}
            journals={myJournals}
            initialSubtab={tab === 'kinerja' ? kinerjaInitialSubtab : undefined}
            resetMenuKey={kinerjaResetKey}
            standaloneModule={
              tab === 'kontrol_kerja'
                ? 'kontrol_kerja'
                : tab === 'jurnal_mengajar'
                ? 'jurnal_mengajar'
                : null
            }
            onSubtabChange={setKinerjaSubtabActive}
            onOpenKontrolKerja={openKontrolKerjaTab}
            journalYearFilter={journalYearFilter}
            onChangeJournalYearFilter={setJournalYearFilter}
            onOpenNewJournal={() => {
              setEditingJournal(null);
              setJrnTanggal(todayIso);
              setJrnMapel('');
              setJrnSantriKelas('');
              setJrnMateri('');
              setJrnAbsen('');
              setJrnJamMulai('07:30');
              setJrnJamSelesai('09:00');
              setJrnTahunAjaran(journalYearFilter);
              setShowJournalModal(true);
            }}
            onEditJournal={(j) => {
              setEditingJournal(j);
              setJrnTanggal(j.tanggalMengajar);
              setJrnMapel(j.mataPelajaran);
              setJrnSantriKelas(j.santriKelas || '');
              setJrnMateri(j.materiPelajaran);
              setJrnAbsen(j.santriAbsen || '');
              setJrnJamMulai(toJournalTimeInputValue(j.jamMulai, '07:30'));
              setJrnJamSelesai(toJournalTimeInputValue(j.jamSelesai, '09:00'));
              setJrnTahunAjaran(j.tahunAjaran);
              setShowJournalModal(true);
            }}
            onDeleteJournal={handleDeleteJournal}
            onFeedback={(type, text) => setFeedback({ type, text })}
            onDataChanged={loadAll}
          />
        )}

        {/* TAB: KEPALA UNIT (ACC Cuti + Verifikator KPI + Pelihat Data) */}
        {tab === 'kepala_unit' && hasKepalaUnitAccess && (() => {
          const pendingCutiItems = kepalaUnitQueue.filter(
            (c) => c.statusKepalaUnit === 'MENUNGGU' && c.statusAkhir === 'MENUNGGU'
          );
          const doneCutiItems = kepalaUnitQueue.filter(
            (c) => !(c.statusKepalaUnit === 'MENUNGGU' && c.statusAkhir === 'MENUNGGU')
          );
          const sortedKuCuti = [...kepalaUnitQueue].sort((a, b) => {
            const aPending = a.statusKepalaUnit === 'MENUNGGU' && a.statusAkhir === 'MENUNGGU' ? 0 : 1;
            const bPending = b.statusKepalaUnit === 'MENUNGGU' && b.statusAkhir === 'MENUNGGU' ? 0 : 1;
            return aPending - bPending;
          });
          const filteredKuCuti =
            kuCutiFilter === 'MENUNGGU'
              ? pendingCutiItems
              : kuCutiFilter === 'SELESAI'
              ? doneCutiItems
              : sortedKuCuti;

          return (
            <div className="space-y-4">
              <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-extrabold text-[#1F2937]">Menu Kepala Unit</h2>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      Pilih tugas di bawah ini sesuai penugasan Anda ({staff.jabatan}). Angka merah menandakan ada tugas yang menunggu tindakan Anda.
                    </p>
                  </div>
                  {kepalaUnitBadgeTotal > 0 ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold self-start whitespace-nowrap">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {kepalaUnitBadgeTotal} menunggu tindakan
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold self-start whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Tidak ada antrean mendesak
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {kepalaUnitSections.map((sec) => {
                    const active = effectiveKuSection === sec.key;
                    const Icon =
                      sec.key === 'cuti' ? CalendarCheck : sec.key === 'penilaian_kpi' ? Award : Eye;
                    const roleHint =
                      sec.key === 'cuti'
                        ? sec.badge && sec.badge > 0
                          ? `${sec.badge} cuti perlu disetujui`
                          : 'ACC pengajuan cuti Tahap 1'
                        : sec.key === 'penilaian_kpi'
                        ? sec.badge && sec.badge > 0
                          ? `${sec.badge} KPI perlu dinilai`
                          : 'Nilai capaian KPI binaan'
                        : sec.subtitle;
                    return (
                      <button
                        key={sec.key}
                        type="button"
                        onClick={() => {
                          if (sec.key === 'penilaian_kpi') {
                            markNotificationsByMenus(['penilaian_kpi', 'kepala_unit']);
                          }
                          setKepalaUnitSection(sec.key);
                        }}
                        className={`relative flex items-center gap-3 px-3.5 py-3 rounded-xl border text-left transition-all ${
                          active
                            ? 'bg-[#093275] text-white border-[#093275] shadow-sm'
                            : 'bg-slate-50 text-[#1F2937] border-slate-200 hover:bg-blue-50/60 hover:border-blue-200'
                        }`}
                      >
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            active ? 'bg-white/15 text-white' : 'bg-blue-100 text-[#093275]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <span className="block text-xs font-bold truncate">{sec.label}</span>
                          <span
                            className={`block text-[11px] truncate ${
                              active ? 'text-blue-100' : 'text-[#6B7280]'
                            }`}
                          >
                            {roleHint}
                          </span>
                        </div>
                        {sec.badge !== undefined && sec.badge > 0 && (
                          <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                            {sec.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>

              {effectiveKuSection === 'cuti' && staff.isKepalaUnit && (
                <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-[#1F2937]">Persetujuan Cuti Pegawai (Tahap 1)</h3>
                      <p className="text-xs text-[#6B7280] mt-0.5">
                        Periksa alasan dan pengganti tugas. Jika Anda setujui, pengajuan otomatis diteruskan ke Administrator (Tahap 2).
                      </p>
                    </div>
                  </div>

                  {/* Filter Tabs */}
                  {kepalaUnitQueue.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pb-1">
                      {[
                        { key: 'ALL' as const, label: 'Semua', count: kepalaUnitQueue.length },
                        { key: 'MENUNGGU' as const, label: 'Perlu Tindakan', count: pendingCutiItems.length },
                        { key: 'SELESAI' as const, label: 'Sudah Diputuskan', count: doneCutiItems.length },
                      ].map((f) => (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => setKuCutiFilter(f.key)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors tabular-nums ${
                            kuCutiFilter === f.key
                              ? 'bg-[#093275] text-white border-[#093275]'
                              : 'bg-white text-[#374151] border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {f.label} ({f.count})
                        </button>
                      ))}
                    </div>
                  )}

                  {filteredKuCuti.length === 0 ? (
                    <div className="p-8 text-center rounded-xl bg-slate-50 border border-slate-200 text-xs text-[#6B7280]">
                      {kepalaUnitQueue.length === 0
                        ? 'Belum ada pengajuan cuti yang ditujukan kepada Anda.'
                        : kuCutiFilter === 'MENUNGGU'
                        ? 'Semua pengajuan cuti sudah Anda putuskan.'
                        : 'Belum ada riwayat keputusan cuti.'}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredKuCuti.map((c) => {
                        const isReadyStage1 = c.statusKepalaUnit === 'MENUNGGU' && c.statusAkhir === 'MENUNGGU';
                        return (
                          <div
                            key={c.id}
                            className={`rounded-xl border p-4 space-y-3 ${
                              isReadyStage1
                                ? 'border-amber-300 bg-amber-50/20'
                                : 'border-slate-200 bg-white'
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className="font-bold text-sm text-[#1F2937]">{c.nama}</p>
                                  {isReadyStage1 && (
                                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                                      Perlu Keputusan Anda
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs font-medium text-[#093275] mt-0.5">
                                  {c.jenisCuti} · {formatTanggalID(c.tanggalMulai)} s/d {formatTanggalID(c.tanggalBerakhir)} ({c.jumlahHari} hari)
                                </p>
                              </div>
                              <span
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${getStatusBadgeClass(
                                  c.statusAkhir
                                )}`}
                              >
                                Status Akhir: {c.statusAkhir}
                              </span>
                            </div>

                            {/* Visual 2-step approval flow */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                                <span className="font-semibold text-[#374151]">1. Kepala Unit (Anda)</span>
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${getStatusBadgeClass(c.statusKepalaUnit)}`}>
                                  {c.statusKepalaUnit}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                                <span className="font-semibold text-[#374151]">2. Administrator</span>
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${getStatusBadgeClass(c.statusAdmin)}`}>
                                  {c.statusAdmin}
                                </span>
                              </div>
                            </div>

                            <div className="text-xs text-[#1F2937] bg-slate-50/80 border border-slate-100 rounded-xl p-3 space-y-1.5">
                              <p>
                                <strong className="text-[#4B5563]">Alasan Cuti:</strong> {c.alasan}
                              </p>
                              <p>
                                <strong className="text-[#4B5563]">Pengganti Tugas:</strong> {c.penggantiNama} ({c.penggantiJabatan || '-'}) — {c.tugasDilimpahkan}
                              </p>
                              {c.catatanAdmin && (
                                <p>
                                  <strong className="text-[#4B5563]">Catatan Admin:</strong> {c.catatanAdmin}
                                </p>
                              )}
                              <div className="pt-1 flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setViewingPermitForm({
                                      target: { kind: 'cuti', data: c },
                                      canDownload:
                                        c.statusAkhir === 'DISETUJUI' &&
                                        c.statusAdmin === 'DISETUJUI' &&
                                        c.statusKepalaUnit === 'DISETUJUI',
                                    })
                                  }
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-[#1F2937] text-[11px] font-semibold hover:bg-slate-100"
                                >
                                  <Eye className="w-3 h-3" />
                                  Lihat Surat Cuti
                                </button>
                                {sanitizeSafeUrl(c.lampiranUrl) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setBaDocPreview({
                                        url: sanitizeSafeUrl(c.lampiranUrl)!,
                                        title: `Lampiran Cuti · ${c.nama}`,
                                      })
                                    }
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-blue-200 text-[#093275] text-[11px] font-semibold hover:bg-blue-50"
                                  >
                                    <Paperclip className="w-3 h-3" />
                                    Lihat Lampiran
                                  </button>
                                )}
                              </div>
                            </div>

                            {isReadyStage1 ? (
                              <div className="space-y-2 pt-1">
                                <input
                                  type="text"
                                  placeholder="Tulis catatan Kepala Unit jika perlu (opsional)"
                                  value={kuNoteMap[c.id] || ''}
                                  onChange={(e) => setKuNoteMap((prev) => ({ ...prev, [c.id]: e.target.value }))}
                                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                                />
                                <div className="flex flex-wrap items-center gap-2 justify-end">
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={async () => {
                                      setSubmitting(true);
                                      try {
                                        await reviewCutiStage2KepalaUnit(c.id, 'DITOLAK', kuNoteMap[c.id] || '');
                                        setFeedback({ type: 'ok', text: 'Pengajuan cuti ditolak.' });
                                        await loadAll();
                                      } finally {
                                        setSubmitting(false);
                                      }
                                    }}
                                    className="px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-60"
                                  >
                                    Tolak Pengajuan
                                  </button>
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={async () => {
                                      setSubmitting(true);
                                      try {
                                        await reviewCutiStage2KepalaUnit(c.id, 'DISETUJUI', kuNoteMap[c.id] || '');
                                        setFeedback({
                                          type: 'ok',
                                          text: 'Tahap 1 disetujui dan diteruskan ke Administrator (Tahap 2).',
                                        });
                                        await loadAll();
                                      } finally {
                                        setSubmitting(false);
                                      }
                                    }}
                                    className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-60"
                                  >
                                    Setujui &amp; Lanjut ke Admin
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <p className="text-[11px] text-[#6B7280]">
                                Diputuskan pada: <strong>{c.kepalaUnitReviewedAt || '-'}</strong>
                                {c.catatanKepalaUnit ? ` · Catatan Anda: "${c.catatanKepalaUnit}"` : ''}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

            {effectiveKuSection === 'penilaian_kpi' && isPenilaiKpi && (
              <KinerjaEmployeeView
                staff={staff}
                school={school}
                directory={directory}
                journals={myJournals}
                standaloneModule="penilaian_kpi"
                journalYearFilter={journalYearFilter}
                onChangeJournalYearFilter={setJournalYearFilter}
                onOpenNewJournal={() => {}}
                onEditJournal={() => {}}
                onDeleteJournal={handleDeleteJournal}
                onFeedback={(type, text) => setFeedback({ type, text })}
                onDataChanged={loadAll}
              />
            )}

            {effectiveKuSection === 'pelihat' && pelihatModulesCount > 0 && (
              <KinerjaEmployeeView
                staff={staff}
                school={school}
                directory={directory}
                journals={myJournals}
                standaloneModule="pelihat"
                journalYearFilter={journalYearFilter}
                onChangeJournalYearFilter={setJournalYearFilter}
                onOpenNewJournal={() => {}}
                onEditJournal={() => {}}
                onDeleteJournal={handleDeleteJournal}
                onFeedback={(type, text) => setFeedback({ type, text })}
                onDataChanged={loadAll}
              />
            )}
          </div>
          );
        })()}
        {/* TAB: RIWAYAT KEHADIRAN & PERIZINAN (Dedicated Sub-View) */}
        {tab === 'riwayat' && (() => {
          const [startYearStr, endYearStr] = attAcademicYearFilter.split('/');
          const startYear = Number(startYearStr) || clock.year;
          const endYear = Number(endYearStr) || startYear + 1;

          let filteredAttendance: AttendanceRecord[] = [];
          let periodDescription = '';
          let periodDatesList: string[] = [];
          if (attMonthFilter === 'ALL') {
            const minIso = `${startYear}-07-01`;
            const maxIso = `${endYear}-06-30`;
            filteredAttendance = myAttendance
              .filter((a) => a.tanggal >= minIso && a.tanggal <= maxIso)
              .sort((a, b) => b.tanggal.localeCompare(a.tanggal));
            periodDescription = `Tahun Ajaran ${attAcademicYearFilter} (Juli ${startYear} – Juni ${endYear})`;
            // Build dates from minIso up to min(maxIso, yesterday)
            const cursor = new Date(`${minIso}T00:00:00Z`);
            const endBound = maxIso < todayIso ? maxIso : todayIso;
            while (cursor.toISOString().slice(0, 10) <= endBound) {
              periodDatesList.push(cursor.toISOString().slice(0, 10));
              cursor.setUTCDate(cursor.getUTCDate() + 1);
            }
          } else {
            const targetYear = attMonthFilter >= 7 ? startYear : endYear;
            periodDatesList = getAttendancePeriodDates(attMonthFilter, targetYear);
            const periodSet = new Set(periodDatesList);
            filteredAttendance = myAttendance
              .filter((a) => periodSet.has(a.tanggal))
              .sort((a, b) => b.tanggal.localeCompare(a.tanggal));
            const prevMonthName = NAMA_BULAN[attMonthFilter === 1 ? 11 : attMonthFilter - 2];
            const currMonthName = NAMA_BULAN[attMonthFilter - 1];
            periodDescription = `Periode 26 ${prevMonthName} s/d 25 ${currMonthName} ${targetYear}`;
          }

          const activeHolidays = importantDates.filter(
            (t) => t.statusAktif === 'Aktif' && Boolean(t.isLibur)
          );
          const isHolidayDate = (isoDate: string) =>
            activeHolidays.some(
              (h) =>
                h.tanggalMulai <= isoDate &&
                (h.tanggalSelesai || h.tanggalMulai) >= isoDate &&
                (!h.targetStaffIds || h.targetStaffIds.length === 0 || h.targetStaffIds.includes(staff.id))
            );

          type RiwayatRow =
            | {
                kind: 'att';
                key: string;
                tanggal: string;
                data: AttendanceRecord;
              }
            | {
                kind: 'izin';
                key: string;
                tanggal: string;
                data: IzinRequest;
              }
            | {
                kind: 'cuti';
                key: string;
                tanggal: string;
                data: CutiRequest;
              }
            | {
                kind: 'alpha';
                key: string;
                tanggal: string;
              };

          const earliestKnownDate = [
            staff.tanggalMulaiBekerja || '',
            ...myAttendance.map((a) => a.tanggal),
            ...myIzin.map((i) => i.tanggal),
            ...myCuti.map((c) => c.tanggalMulai),
          ]
            .filter(Boolean)
            .sort()[0] || '';

          const riwayatRows: RiwayatRow[] = [];
          const seenDates = new Set<string>();
          let totalHadir = 0;
          let totalTelat = 0;
          let totalIzinCuti = 0;
          let totalAlpha = 0;

          for (const a of filteredAttendance) {
            seenDates.add(a.tanggal);
            riwayatRows.push({ kind: 'att', key: `att_${a.id}`, tanggal: a.tanggal, data: a });
            if (getEffectiveStatusMasuk(a, staff.jadwalKerja) === 'Terlambat') totalTelat++;
            else totalHadir++;
          }

          for (const d of periodDatesList) {
            if (seenDates.has(d)) continue;
            const approvedCuti = myCuti.find(
              (c) =>
                c.statusAkhir === 'DISETUJUI' &&
                c.tanggalMulai <= d &&
                c.tanggalBerakhir >= d
            );
            if (approvedCuti) {
              seenDates.add(d);
              totalIzinCuti++;
              riwayatRows.push({ kind: 'cuti', key: `cuti_${approvedCuti.id}_${d}`, tanggal: d, data: approvedCuti });
              continue;
            }
            const approvedIzin = myIzin.find((i) => i.status === 'DISETUJUI' && i.tanggal === d);
            if (approvedIzin) {
              seenDates.add(d);
              totalIzinCuti++;
              riwayatRows.push({ kind: 'izin', key: `izin_${approvedIzin.id}_${d}`, tanggal: d, data: approvedIzin });
              continue;
            }
            // Mark Alpha only for past scheduled workdays (before today) after employee start/earliest record
            if (d >= todayIso) continue;
            if (earliestKnownDate && d < earliestKnownDate) continue;
            if (isHolidayDate(d)) continue;
            const dayKey = getDayKeyFromIsoDate(d);
            const sched = staff.jadwalKerja?.[dayKey];
            if (!sched || !sched.jamMasuk || !sched.jamPulang) continue;
            seenDates.add(d);
            totalAlpha++;
            riwayatRows.push({ kind: 'alpha', key: `alpha_${d}`, tanggal: d });
          }

          riwayatRows.sort((a, b) => b.tanggal.localeCompare(a.tanggal));

          return (
            <section className="bg-white rounded-[24px] shadow-[0_6px_24px_rgba(6,33,82,0.18)] p-4 sm:p-5 space-y-4">
              <div>
                <h2 className="text-base font-extrabold text-[#111827]">Riwayat Kehadiran &amp; Perizinan</h2>
                <p className="text-xs text-[#6B7280]">Catatan absensi, cuti, dan izin tidak masuk Anda</p>
              </div>

              <div className="flex gap-2 p-1 rounded-xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => setRiwayatTab('absensi')}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-colors inline-flex items-center justify-center gap-1.5 ${
                    riwayatTab === 'absensi'
                      ? 'bg-[#093275] text-white shadow-sm'
                      : 'text-[#1F2937] hover:bg-white/70'
                  }`}
                >
                  <span>Riwayat Absensi ({riwayatRows.length})</span>
                  {absensiUnreadCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold inline-flex items-center justify-center tabular-nums">
                      {absensiUnreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setRiwayatTab('perizinan')}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-colors inline-flex items-center justify-center gap-1.5 ${
                    riwayatTab === 'perizinan'
                      ? 'bg-[#093275] text-white shadow-sm'
                      : 'text-[#1F2937] hover:bg-white/70'
                  }`}
                >
                  <span>Riwayat Perizinan ({myCuti.length + myIzin.length})</span>
                  {perizinanUnreadCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold inline-flex items-center justify-center tabular-nums">
                      {perizinanUnreadCount}
                    </span>
                  )}
                </button>
              </div>

              <div className="space-y-4 text-xs">
                {riwayatTab === 'absensi' ? (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#F7F9FC] p-3.5 rounded-2xl border border-slate-200">
                      <div className="grid grid-cols-2 gap-2 flex-1">
                        <div>
                          <label className="block text-[10px] font-bold text-[#6B7280] uppercase mb-1">
                            Tahun Ajaran
                          </label>
                          <select
                            value={attAcademicYearFilter}
                            onChange={(e) => setAttAcademicYearFilter(e.target.value)}
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                          >
                            {getAcademicYearOptions().map((ta) => (
                              <option key={ta} value={ta}>
                                {ta}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#6B7280] uppercase mb-1">
                            Bulan
                          </label>
                          <select
                            value={attMonthFilter}
                            onChange={(e) =>
                              setAttMonthFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                            }
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                          >
                            <option value="ALL">Semua Bulan</option>
                            {NAMA_BULAN.map((namaBulan, idx) => (
                              <option key={namaBulan} value={idx + 1}>
                                {namaBulan}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 sm:pt-4">
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-[11px] tabular-nums">
                          Hadir: {totalHadir}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-bold text-[11px] tabular-nums">
                          Telat: {totalTelat}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 font-bold text-[11px] tabular-nums">
                          Alpha: {totalAlpha}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 font-bold text-[11px] tabular-nums">
                          Izin/Cuti: {totalIzinCuti}
                        </span>
                      </div>
                    </div>

                    <p className="text-[11px] font-semibold text-[#093275]">{periodDescription}</p>

                    {riwayatRows.length === 0 ? (
                      <p className="text-center text-xs text-[#6B7280] py-8">
                        Belum ada catatan kehadiran pada periode yang dipilih.
                      </p>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-[#093275] text-white">
                            <tr>
                              <th className="py-2.5 px-3">Tanggal</th>
                              <th className="py-2.5 px-3">Masuk</th>
                              <th className="py-2.5 px-3">Pulang</th>
                              <th className="py-2.5 px-3">Lokasi</th>
                              <th className="py-2.5 px-3">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {riwayatRows.map((row) => {
                              if (row.kind === 'cuti') {
                                const c = row.data;
                                return (
                                  <tr key={row.key} className="bg-blue-50/25 hover:bg-blue-50/50">
                                    <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">{formatTanggalID(row.tanggal)}</td>
                                    <td className="py-2.5 px-3 text-blue-700 font-semibold">-</td>
                                    <td className="py-2.5 px-3 text-blue-700 font-semibold">-</td>
                                    <td className="py-2.5 px-3">
                                      <div className="font-semibold text-blue-800">{c.jenisCuti}</div>
                                      {c.alasan && (
                                        <div className="text-[10px] text-[#6B7280] mt-0.5">{c.alasan}</div>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 whitespace-nowrap">
                                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                        Cuti
                                      </span>
                                    </td>
                                  </tr>
                                );
                              }
                              if (row.kind === 'izin') {
                                const i = row.data;
                                return (
                                  <tr key={row.key} className="bg-blue-50/25 hover:bg-blue-50/50">
                                    <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">{formatTanggalID(row.tanggal)}</td>
                                    <td className="py-2.5 px-3 text-blue-700 font-semibold">-</td>
                                    <td className="py-2.5 px-3 text-blue-700 font-semibold">-</td>
                                    <td className="py-2.5 px-3">
                                      <div className="font-semibold text-blue-800">{i.jenisIzin}</div>
                                      {i.alasan && (
                                        <div className="text-[10px] text-[#6B7280] mt-0.5">{i.alasan}</div>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 whitespace-nowrap">
                                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                        Izin
                                      </span>
                                    </td>
                                  </tr>
                                );
                              }
                              if (row.kind === 'alpha') {
                                return (
                                  <tr key={row.key} className="bg-red-50/25 hover:bg-red-50/50">
                                    <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">{formatTanggalID(row.tanggal)}</td>
                                    <td className="py-2.5 px-3 text-red-700 font-semibold">-</td>
                                    <td className="py-2.5 px-3 text-red-700 font-semibold">-</td>
                                    <td className="py-2.5 px-3 text-red-700/80">Tidak ada catatan kehadiran</td>
                                    <td className="py-2.5 px-3 whitespace-nowrap">
                                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-red-50 text-red-700 border border-red-200">
                                        Alpha
                                      </span>
                                    </td>
                                  </tr>
                                );
                              }

                              const a = row.data;
                              const effectiveStatusMasuk = getEffectiveStatusMasuk(a, staff.jadwalKerja);
                              const isLate =
                                effectiveStatusMasuk === 'Terlambat' ||
                                effectiveStatusMasuk.toLowerCase().includes('telat');
                              const isHolidayIn = effectiveStatusMasuk === 'Masuk Hari Libur';
                              const statusMasukTextClass = isLate
                                ? 'text-amber-700 font-semibold'
                                : isHolidayIn
                                ? 'text-blue-700 font-semibold'
                                : 'text-emerald-700 font-semibold';
                              const badgeLabel = isLate
                                ? 'Terlambat'
                                : isHolidayIn
                                ? 'Masuk Hari Libur'
                                : a.statusHari && a.statusHari.toLowerCase().includes('izin')
                                ? 'Izin'
                                : a.statusHari && a.statusHari.toLowerCase().includes('cuti')
                                ? 'Cuti'
                                : a.statusHari &&
                                  (a.statusHari.toLowerCase().includes('alpha') ||
                                    a.statusHari.toLowerCase().includes('alpa') ||
                                    a.statusHari.toLowerCase().includes('tidak hadir'))
                                ? 'Alpha'
                                : 'Hadir';
                              const badgeClass = isLate
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : isHolidayIn || badgeLabel === 'Izin' || badgeLabel === 'Cuti'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : badgeLabel === 'Alpha'
                                ? 'bg-red-50 text-red-700 border border-red-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200';

                              return (
                                <tr key={row.key} className="hover:bg-slate-50/70">
                                  <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">{formatTanggalID(a.tanggal)}</td>
                                  <td className="py-2.5 px-3 font-mono-tabular">
                                    <div>{a.jamCheckIn || '-'}</div>
                                    {effectiveStatusMasuk && (
                                      <span className={`text-[10px] font-sans ${statusMasukTextClass}`}>
                                        {effectiveStatusMasuk}
                                      </span>
                                    )}
                                    {a.alasanMasukLibur && (
                                      <div className="text-[10px] text-blue-700 mt-0.5 font-sans">
                                        Alasan masuk libur: {a.alasanMasukLibur}
                                      </div>
                                    )}
                                    {a.alasanTerlambat && (
                                      <div className="text-[10px] text-amber-700 mt-0.5 font-sans">
                                        Alasan terlambat: {a.alasanTerlambat}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono-tabular">
                                    <div>{a.jamCheckOut || '-'}</div>
                                    {a.statusPulang && (
                                      <span className="text-[10px] text-[#6B7280] font-sans block">{a.statusPulang}</span>
                                    )}
                                    {a.alasanPulangCepat && (
                                      <div className="text-[10px] text-amber-700 mt-0.5 font-sans">
                                        Alasan pulang cepat: {a.alasanPulangCepat}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3">{a.lokasiMasukNama || '-'}</td>
                                  <td className="py-2.5 px-3 whitespace-nowrap">
                                    <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${badgeClass}`}>
                                      {badgeLabel}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-5">
                    <div>
                      <h4 className="font-bold text-[#1F2937] mb-2">Pengajuan Cuti (2 Tahap Persetujuan)</h4>
                      {myCuti.length === 0 ? (
                        <p className="text-center text-xs text-[#6B7280] py-6 border border-slate-200 rounded-2xl bg-[#F7F9FC]">
                          Belum ada pengajuan cuti.
                        </p>
                      ) : (
                        <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                          <table className="w-full text-xs text-left">
                            <thead className="bg-[#093275] text-white">
                              <tr>
                                <th className="py-2.5 px-3">Tanggal</th>
                                <th className="py-2.5 px-3">Jenis &amp; Alasan</th>
                                <th className="py-2.5 px-3">Pengganti</th>
                                <th className="py-2.5 px-3">Persetujuan</th>
                                <th className="py-2.5 px-3">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {myCuti.map((c) => (
                                <tr key={c.id} className="hover:bg-slate-50/70 align-top">
                                  <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">
                                    <div className="font-semibold text-[#111827]">
                                      {formatTanggalID(c.tanggalMulai)} s/d {formatTanggalID(c.tanggalBerakhir)}
                                    </div>
                                    <span className="text-[10px] text-[#6B7280] font-sans">{c.jumlahHari} hari</span>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="font-bold text-[#1F2937]">{c.jenisCuti}</div>
                                    <div className="text-[11px] text-[#6B7280] mt-0.5">{c.alasan}</div>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="font-semibold text-[#1F2937]">{c.penggantiNama || '-'}</div>
                                    {c.tugasDilimpahkan && (
                                      <div className="text-[10px] text-[#6B7280] mt-0.5">{c.tugasDilimpahkan}</div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-[11px] text-[#6B7280]">
                                    <div>
                                      Tahap 1 ({c.kepalaUnitNama}): <strong className="text-[#1F2937]">{c.statusKepalaUnit}</strong>
                                    </div>
                                    <div>
                                      Tahap 2 (Admin): <strong className="text-[#1F2937]">{c.statusAdmin}</strong>
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 whitespace-nowrap">
                                    <div className="flex flex-col items-start gap-1.5">
                                      <div className="flex flex-wrap items-center gap-1">
                                        <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                          Cuti
                                        </span>
                                        <span
                                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(
                                            c.statusAkhir
                                          )}`}
                                        >
                                          {c.statusAkhir}
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setViewingPermitForm({
                                            target: { kind: 'cuti', data: c },
                                            canDownload:
                                              c.statusAkhir === 'DISETUJUI' &&
                                              c.statusAdmin === 'DISETUJUI' &&
                                              c.statusKepalaUnit === 'DISETUJUI',
                                          })
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#1F2937] text-[11px] font-semibold whitespace-nowrap"
                                      >
                                        <Eye className="w-3 h-3" />
                                        Lihat Form
                                      </button>
                                      {sanitizeSafeUrl(c.lampiranUrl) && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setBaDocPreview({
                                              url: sanitizeSafeUrl(c.lampiranUrl)!,
                                              title: `Lampiran Cuti · ${formatTanggalID(c.tanggalMulai)}`,
                                            })
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-[#093275] text-[11px] font-semibold hover:bg-blue-50 whitespace-nowrap"
                                        >
                                          <Paperclip className="w-3 h-3" />
                                          Lihat Lampiran
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    <div>
                      <h4 className="font-bold text-[#1F2937] mb-2">Pengajuan Izin Tidak Masuk</h4>
                      {myIzin.length === 0 ? (
                        <p className="text-center text-xs text-[#6B7280] py-6 border border-slate-200 rounded-2xl bg-[#F7F9FC]">
                          Belum ada pengajuan izin.
                        </p>
                      ) : (
                        <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                          <table className="w-full text-xs text-left">
                            <thead className="bg-[#093275] text-white">
                              <tr>
                                <th className="py-2.5 px-3">Tanggal</th>
                                <th className="py-2.5 px-3">Jenis &amp; Alasan</th>
                                <th className="py-2.5 px-3">Pengganti</th>
                                <th className="py-2.5 px-3">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {myIzin.map((i) => (
                                <tr key={i.id} className="hover:bg-slate-50/70 align-top">
                                  <td className="py-2.5 px-3 font-mono-tabular font-semibold whitespace-nowrap">
                                    {formatTanggalID(i.tanggal)}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="font-bold text-[#1F2937]">{i.jenisIzin}</div>
                                    <div className="text-[11px] text-[#6B7280] mt-0.5">{i.alasan}</div>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="font-semibold text-[#1F2937]">{i.penggantiNama || '-'}</div>
                                    {i.tugasDilimpahkan && (
                                      <div className="text-[10px] text-[#6B7280] mt-0.5">{i.tugasDilimpahkan}</div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 whitespace-nowrap">
                                    <div className="flex flex-col items-start gap-1.5">
                                      <div className="flex flex-wrap items-center gap-1">
                                        <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                          Izin
                                        </span>
                                        <span
                                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(
                                            i.status
                                          )}`}
                                        >
                                          {i.status}
                                        </span>
                                      </div>
                                      {i.catatanAdmin && (
                                        <div className="text-[10px] text-[#6B7280] whitespace-normal">
                                          {i.catatanAdmin}
                                        </div>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setViewingPermitForm({
                                            target: { kind: 'izin', data: i },
                                            canDownload: i.status === 'DISETUJUI',
                                          })
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#1F2937] text-[11px] font-semibold whitespace-nowrap"
                                      >
                                        <Eye className="w-3 h-3" />
                                        Lihat Form
                                      </button>
                                      {sanitizeSafeUrl(i.lampiranUrl) && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setBaDocPreview({
                                              url: sanitizeSafeUrl(i.lampiranUrl)!,
                                              title: `Lampiran Izin · ${formatTanggalID(i.tanggal)}`,
                                            })
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-[#093275] text-[11px] font-semibold hover:bg-blue-50 whitespace-nowrap"
                                        >
                                          <Paperclip className="w-3 h-3" />
                                          Lihat Lampiran
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>
          );
        })()}
        {/* TAB: MANAJEMEN (Mendatar ke Bawah — Slip Gaji, Kepala Unit, Data Bawahan & Administrasi) */}
        {tab === 'manajemen' && (
          <div className="space-y-4">
            {/* Group 1: Keuangan & Tanda Tangan */}
            <section className="space-y-1.5">
              <h3 className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Keuangan &amp; Tanda Tangan
              </h3>
              <div className="bg-white rounded-[24px] shadow-sm border border-slate-200/80 overflow-hidden divide-y divide-slate-100">
                <button
                  type="button"
                  onClick={openTtdTab}
                  className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-blue-50/40 active:bg-slate-50 transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-2xl bg-blue-50 text-[#093275] border border-blue-200 flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#111827]">TTD Slip Gaji</p>
                    <p className="text-xs text-[#6B7280] truncate">
                      Lihat rincian &amp; tandatangani slip mukafaah
                    </p>
                  </div>
                  {gajiBadgeCount > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-red-600 text-white text-[10px] font-bold tabular-nums shrink-0">
                      {gajiBadgeCount} belum TTD
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              </div>
            </section>

            {/* Group 2: Kepala Unit & Pengawasan Tim */}
            <section className="space-y-1.5">
              <h3 className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {hasKepalaUnitAccess && !isFreelance ? 'Kepala Unit & Data Bawahan' : 'Data Kepegawaian'}
              </h3>
              <div className="bg-white rounded-[24px] shadow-sm border border-slate-200/80 overflow-hidden divide-y divide-slate-100">
                {hasKepalaUnitAccess &&
                  !isFreelance &&
                  kepalaUnitSections.map((sec) => {
                    const Icon =
                      sec.key === 'cuti' ? CalendarCheck : sec.key === 'penilaian_kpi' ? Award : Eye;
                    const tone =
                      sec.key === 'cuti'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : sec.key === 'penilaian_kpi'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-indigo-50 text-indigo-700 border-indigo-200';
                    const hint =
                      sec.key === 'cuti'
                        ? 'Setujui atau tolak pengajuan cuti pegawai'
                        : sec.key === 'penilaian_kpi'
                        ? 'Verifikasi & beri nilai capaian KPI binaan'
                        : sec.subtitle || 'Pantau data kinerja tim';
                    return (
                      <button
                        key={sec.key}
                        type="button"
                        onClick={() => {
                          if (sec.key === 'penilaian_kpi') {
                            markNotificationsByMenus(['penilaian_kpi', 'kepala_unit']);
                          }
                          setKepalaUnitSection(sec.key);
                          navigateTab('kepala_unit');
                        }}
                        className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-blue-50/40 active:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <span className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${tone}`}>
                          <Icon className="w-5 h-5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-[#111827]">{sec.label}</p>
                          <p className="text-xs text-[#6B7280] truncate">{hint}</p>
                        </div>
                        {sec.badge !== undefined && sec.badge > 0 && (
                          <span className="px-2 py-0.5 rounded-lg bg-red-600 text-white text-[10px] font-bold tabular-nums shrink-0">
                            {sec.badge} menunggu
                          </span>
                        )}
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>
                    );
                  })}

                <button
                  type="button"
                  onClick={openColleaguesModal}
                  className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-blue-50/40 active:bg-slate-50 transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-2xl bg-sky-50 text-sky-700 border border-sky-200 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#111827]">
                      {hasKepalaUnitAccess && !isFreelance ? 'Data Bawahan & Rekan Kerja' : 'Daftar Pegawai'}
                    </p>
                    <p className="text-xs text-[#6B7280] truncate">
                      Lihat direktori, jabatan &amp; status kehadiran pegawai
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              </div>
            </section>

            {/* Group 3: Administrasi & Aktivitas Kerja */}
            <section className="space-y-1.5">
              <h3 className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Administrasi &amp; Aktivitas
              </h3>
              <div className="bg-white rounded-[24px] shadow-sm border border-slate-200/80 overflow-hidden divide-y divide-slate-100">
                {!isFreelance && (
                  <button
                    type="button"
                    onClick={() => openRiwayatTab('absensi')}
                    className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-blue-50/40 active:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span className="w-10 h-10 rounded-2xl bg-violet-50 text-violet-700 border border-violet-200 flex items-center justify-center shrink-0">
                      <Calendar className="w-5 h-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#111827]">Riwayat Absensi, Izin &amp; Cuti</p>
                      <p className="text-xs text-[#6B7280] truncate">
                        Cek kehadiran, ajukan izin &amp; pantau status cuti
                      </p>
                    </div>
                    {riwayatBadgeCount > 0 && (
                      <span className="px-2 py-0.5 rounded-lg bg-red-600 text-white text-[10px] font-bold tabular-nums shrink-0">
                        {riwayatBadgeCount} {perizinanUnreadCount > 0 ? 'baru' : 'info'}
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                )}

                {!isFreelance && dashboardSummary?.mySummary?.izinKeluarAllowed && (
                  <button
                    type="button"
                    onClick={() => void openIzinKeluarModal()}
                    className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-blue-50/40 active:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
                      <LogOut className="w-5 h-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#111827]">Izin Keluar</p>
                      <p className="text-xs text-[#6B7280] truncate">
                        {myIzinKeluar.length > 0 ? `${myIzinKeluar.length} laporan keluar Ma'had` : "Laporan keluar sementara dari Ma'had"}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                )}

                {!isFreelance && (
                  <button
                    type="button"
                    onClick={openKontrolKerjaTab}
                    className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-blue-50/40 active:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span className="w-10 h-10 rounded-2xl bg-teal-50 text-teal-700 border border-teal-200 flex items-center justify-center shrink-0">
                      <ClipboardCheck className="w-5 h-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#111827]">Kontrol Kerja</p>
                      <p className="text-xs text-[#6B7280] truncate">
                        Checklist tugas harian &amp; pelaporan pekerjaan
                      </p>
                    </div>
                    {kontrolBadgeCount > 0 && (
                      <span className="px-2 py-0.5 rounded-lg bg-red-600 text-white text-[10px] font-bold tabular-nums shrink-0">
                        {kontrolBadgeCount} belum diisi
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => navigateTab('jurnal_mengajar')}
                  className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-blue-50/40 active:bg-slate-50 transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-2xl bg-orange-50 text-orange-700 border border-orange-200 flex items-center justify-center shrink-0">
                    <BookOpen className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#111827]">Jurnal Mengajar</p>
                    <p className="text-xs text-[#6B7280] truncate">
                      Catat kegiatan belajar mengajar harian Anda
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              </div>
            </section>
          </div>
        )}

        {/* TAB: PROFIL (Ala Pengaturan HP Android / Samsung One UI) */}
        {tab === 'profil' && (
          <div className="space-y-4">
            {/* Profile Hero Card */}
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="w-full bg-white rounded-[24px] shadow-sm border border-slate-200/80 p-4 flex items-center gap-4 text-left hover:bg-blue-50/30 active:bg-slate-50 transition-colors cursor-pointer"
            >
              <div className="relative w-16 h-16 rounded-2xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                {safeOwnPhotoUrl ? (
                  <img
                    src={safeOwnPhotoUrl}
                    alt={staff.namaLengkap}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-8 h-8 text-[#093275]/70" />
                )}
                {!safeOwnPhotoUrl && (
                  <span className="absolute bottom-0.5 right-0.5 w-5 h-5 rounded-full bg-amber-400 text-[#062152] flex items-center justify-center shadow">
                    <Camera className="w-3 h-3" />
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-base font-extrabold text-[#111827] truncate">{staff.namaLengkap}</p>
                <p className="text-xs font-semibold text-[#093275] truncate">{staff.jabatan || '-'}</p>
                <p className="text-[11px] text-[#6B7280] truncate">
                  {staff.jenisPegawai}
                  {staff.niy ? ` · NIY ${staff.niy}` : ''}
                </p>
              </div>
              <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
            </button>

            {/* Group: Tampilan & Perangkat */}
            <section className="space-y-1.5">
              <h3 className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Tampilan &amp; Perangkat
              </h3>
              <div className="bg-white rounded-[24px] shadow-sm border border-slate-200/80 overflow-hidden divide-y divide-slate-100">
                {/* Mode Gelap / Terang Switch Row */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={isDark}
                  onClick={toggleTheme}
                  className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
                >
                  <span
                    className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${
                      isDark
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        : 'bg-amber-50 text-amber-600 border-amber-200'
                    }`}
                  >
                    {isDark ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#111827]">Mode Gelap</p>
                    <p className="text-xs text-[#6B7280]">
                      {isDark ? 'Tampilan gelap aktif' : 'Tampilan terang aktif'}
                    </p>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                      isDark ? 'bg-blue-500' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`keep-light absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${
                        isDark ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>

                {/* Notifikasi HP */}
                <PushNotificationButton
                  staffId={staff.id}
                  variant="settings-row"
                  onFeedback={(t, msg) => setFeedback({ type: t, text: msg })}
                />

                {/* Pasang Aplikasi (PWA) */}
                <PWAInstallButton variant="settings-row" />
              </div>
            </section>

            {/* Group: Akun & Keamanan */}
            <section className="space-y-1.5">
              <h3 className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Akun &amp; Keamanan
              </h3>
              <div className="bg-white rounded-[24px] shadow-sm border border-slate-200/80 overflow-hidden divide-y divide-slate-100">
                <button
                  type="button"
                  onClick={() => setShowProfileModal(true)}
                  className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-2xl bg-blue-50 text-[#093275] border border-blue-200 flex items-center justify-center shrink-0">
                    <UserCog className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#111827]">Profil Saya &amp; Dokumen</p>
                    <p className="text-xs text-[#6B7280] truncate">
                      Foto, No. WA, alamat, SPK &amp; pedoman kerja
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowChangePwd(true)}
                  className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-700 border border-slate-200 flex items-center justify-center shrink-0">
                    <KeyRound className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#111827]">Ubah Kata Sandi</p>
                    <p className="text-xs text-[#6B7280] truncate">
                      Perbarui kata sandi masuk akun Anda
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              </div>
            </section>

            {/* Group: Tentang Aplikasi */}
            <section className="space-y-1.5">
              <h3 className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Informasi Aplikasi
              </h3>
              <div className="bg-white rounded-[24px] shadow-sm border border-slate-200/80 overflow-hidden divide-y divide-slate-100">
                <button
                  type="button"
                  onClick={() => setShowVisiMisiModal(true)}
                  className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
                    <Compass className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#111827]">Visi &amp; Misi</p>
                    <p className="text-xs text-[#6B7280] truncate">
                      Visi dan misi {school.namaSekolah || "Ma'had An-Nama'"}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
                <div className="px-4 py-3.5 flex items-center gap-3.5">
                  <span className="w-10 h-10 rounded-2xl bg-sky-50 text-sky-700 border border-sky-200 flex items-center justify-center shrink-0">
                    <Info className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#111827]">Versi Aplikasi</p>
                    <p className="text-xs text-[#6B7280]">Otomatis dari pembaruan sistem</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[#093275] text-[11px] font-mono-tabular font-bold shrink-0">
                    V.{school.versiAplikasi || AUTO_APP_VERSION}
                  </span>
                </div>
              </div>
            </section>

            {/* Logout Row */}
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full bg-white hover:bg-red-50 active:bg-red-100/70 rounded-[24px] shadow-sm border border-red-200/90 px-4 py-3.5 flex items-center gap-3.5 text-left transition-colors cursor-pointer"
            >
              <span className="w-10 h-10 rounded-2xl bg-red-50 text-red-600 border border-red-200 flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-red-700">Keluar dari Akun</p>
                <p className="text-xs text-red-600/80">Akhiri sesi login di perangkat ini</p>
              </div>
              <ChevronRight className="w-4 h-4 text-red-400 shrink-0" />
            </button>
          </div>
        )}
      </main>

      {/* Bottom Floating Detached Navigation Bar: Kinerja - Manajemen - Awal - Kegiatan - Profil */}
      {(() => {
        type NavItem = {
          id: EmpTab;
          label: string;
          icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
          badge: number;
          dot?: boolean;
          isActive: boolean;
        };
        const manajemenBadge =
          gajiBadgeCount +
          (!isFreelance ? kontrolBadgeCount + riwayatBadgeCount : 0) +
          (!isFreelance && hasKepalaUnitAccess ? kepalaUnitBadgeTotal : 0);
        const leftItems: NavItem[] = [
          {
            id: 'kinerja',
            label: 'Kinerja',
            icon: Award,
            badge: isFreelance ? unsignedBeritaAcaraCount : kinerjaBadgeCount,
            isActive: tab === 'kinerja',
          },
          {
            id: 'manajemen',
            label: 'Manajemen',
            icon: Briefcase,
            badge: manajemenBadge,
            isActive:
              tab === 'manajemen' ||
              tab === 'ttd' ||
              tab === 'kontrol_kerja' ||
              tab === 'kepala_unit' ||
              tab === 'riwayat' ||
              tab === 'jurnal_mengajar',
          },
        ];
        const rightItems: NavItem[] = [
          {
            id: 'kegiatan',
            label: 'Kegiatan',
            icon: ClipboardList,
            badge: activityBadgeCount,
            isActive: tab === 'kegiatan',
          },
          {
            id: 'profil',
            label: 'Profil',
            icon: User,
            badge: 0,
            dot: !safeOwnPhotoUrl,
            isActive: tab === 'profil',
          },
        ];
        const renderNavButton = (item: NavItem) => {
          const Icon = item.icon;
          const active = item.isActive;
          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.label}
              title={item.label}
              onClick={() => {
                if (item.id === 'kegiatan') {
                  openKegiatanTab();
                } else if (item.id === 'kinerja') {
                  if (isFreelance) {
                    navigateTab('kinerja');
                    scrollToTopInstant();
                  } else {
                    openKinerjaFromAlert();
                  }
                } else {
                  navigateTab(item.id);
                  scrollToTopInstant();
                }
              }}
              className={`relative w-12 h-11 min-h-[44px] mx-auto flex items-center justify-center rounded-full transition-all duration-150 cursor-pointer ${
                active
                  ? 'bg-white text-[#093275] shadow-sm'
                  : 'text-blue-100/90 hover:bg-white/15 hover:text-white'
              }`}
            >
              <div className="relative flex items-center justify-center">
                <Icon className="w-[22px] h-[22px] short-landscape:w-5 short-landscape:h-5" strokeWidth={active ? 2.4 : 1.9} />
                {item.badge > 0 ? (
                  <span className="absolute -top-2 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center shadow ring-2 ring-[#093275] tabular-nums">
                    {item.badge}
                  </span>
                ) : item.dot ? (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-[#093275]" />
                ) : null}
              </div>
            </button>
          );
        };
        const isAwalActive = tab === 'awal';
        return (
          <div className="print:hidden fixed bottom-[max(0.85rem,env(safe-area-inset-bottom))] short-landscape:bottom-[max(0.35rem,env(safe-area-inset-bottom))] left-4 right-4 z-40 pointer-events-none">
            <nav
              aria-label="Menu Utama Pegawai"
              className="pointer-events-auto relative max-w-md sm:max-w-lg landscape-wide:max-w-xl mx-auto overflow-visible [filter:drop-shadow(0_10px_24px_rgba(6,33,82,0.42))]"
            >
              {/* Smooth curved center dome seamlessly merged with blue floating pill */}
              <svg
                aria-hidden="true"
                viewBox="0 0 132 22"
                className="pointer-events-none absolute left-1/2 -translate-x-1/2 -top-[16px] short-landscape:-top-[13px] w-[132px] h-[22px] short-landscape:w-[116px] short-landscape:h-[19px] z-0"
              >
                <path
                  d="M0,19 C26,19 36,2 66,2 C96,2 106,19 132,19 L132,24 L0,24 Z"
                  className="fill-[#093275]"
                />
                <path
                  d="M0,19 C26,19 36,2 66,2 C96,2 106,19 132,19"
                  fill="none"
                  strokeWidth="1.2"
                  className="stroke-[#1E4B94]/80"
                />
              </svg>

              {/* Floating Blue Pill Body */}
              <div className="relative z-10 bg-[#093275] border border-[#1E4B94]/80 rounded-[32px] h-[64px] short-landscape:h-[52px] px-3 sm:px-5 flex items-center">
                {/* Tiny seamless cover over the top border inside the dome span */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 -translate-x-1/2 -top-[1px] w-[124px] short-landscape:w-[108px] h-[4px] bg-[#093275]"
                />

                <div className="relative z-10 w-full grid grid-cols-[1fr_auto_1fr] items-center gap-1">
                  <div className="grid grid-cols-2 items-center gap-1">
                    {leftItems.map(renderNavButton)}
                  </div>

                  {/* Prominent Circular Center Home Button (Icon Only) */}
                  <div className="px-2 flex items-center justify-center">
                    <button
                      type="button"
                      aria-label="Awal"
                      title="Awal"
                      onClick={() => navigateTab('awal')}
                      className={`relative -mt-4 short-landscape:-mt-3 w-[50px] h-[50px] short-landscape:w-[42px] short-landscape:h-[42px] rounded-full flex items-center justify-center transition-all duration-150 cursor-pointer ${
                        isAwalActive
                          ? 'bg-white text-[#093275] shadow-[0_6px_18px_rgba(0,0,0,0.28)] ring-4 ring-white/25 scale-105'
                          : 'bg-gradient-to-b from-[#2563EB] to-[#1D4ED8] text-white shadow-[0_6px_16px_rgba(37,99,235,0.45)] ring-4 ring-white/20 hover:brightness-110'
                      }`}
                    >
                      <Home
                        className="w-6 h-6 short-landscape:w-5 short-landscape:h-5"
                        strokeWidth={isAwalActive ? 2.4 : 2.1}
                      />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 items-center gap-1">
                    {rightItems.map(renderNavButton)}
                  </div>
                </div>
              </div>
            </nav>
          </div>
        );
      })()}

      {/* --- MODALS --- */}

      {/* Izin Tidak Masuk Modal */}
      {showIzinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowIzinModal(false)}
                  title="Kembali"
                  className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <h3 className="font-bold text-base">Formulir Izin Tidak Masuk</h3>
              </div>
              <button type="button" onClick={() => setShowIzinModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitIzin} className="p-5 space-y-3 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-100">
                <div>
                  <span className="text-[#6B7280] block">Nama Pegawai</span>
                  <strong className="text-[#1F2937]">{staff.namaLengkap}</strong>
                </div>
                <div>
                  <span className="text-[#6B7280] block">Email / No. WA</span>
                  <strong className="text-[#1F2937]">
                    {staff.email} · {staff.noWa || '-'}
                  </strong>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Tanggal Izin *</label>
                  <input
                    type="date"
                    value={izinTanggal}
                    onChange={(e) => setIzinTanggal(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Jenis Izin *</label>
                  <select
                    value={izinJenis}
                    onChange={(e) => setIzinJenis(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="Sakit">Sakit</option>
                    <option value="Keperluan Keluarga">Keperluan Keluarga</option>
                    <option value="Tugas Luar">Tugas Luar</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Keterangan / Alasan *</label>
                <textarea
                  rows={2}
                  value={izinAlasan}
                  onChange={(e) => setIzinAlasan(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  required
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Pegawai Pengganti (Aktif) *</label>
                <select
                  value={izinPenggantiId}
                  onChange={(e) => setIzinPenggantiId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  required
                >
                  <option value="">-- Pilih Pegawai Pengganti --</option>
                  {activeColleagues.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.namaLengkap} ({c.jabatan})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Tugas yang Dilimpahkan *</label>
                <textarea
                  rows={2}
                  value={izinTugas}
                  onChange={(e) => setIzinTugas(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  required
                />
              </div>

              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-[#1F2937] flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-[#093275]" />
                    Lampiran Bukti Pendukung (Opsional)
                  </label>
                  {izinLampiranUrl && (
                    <button
                      type="button"
                      onClick={() => setIzinLampiranUrl('')}
                      className="text-[11px] font-semibold text-red-600 hover:underline"
                    >
                      Hapus Lampiran
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-[#6B7280] leading-relaxed">
                  Contoh: sertakan foto surat dokter, foto ban bocor, foto berkas pendukung izin, dsb. (JPG/PNG/WEBP atau PDF maks. 500 KB).
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-blue-50 border border-slate-300 text-[#093275] font-semibold cursor-pointer transition-colors">
                    <Camera className="w-3.5 h-3.5" />
                    <span>
                      {uploadingIzinLampiran
                        ? 'Mengunggah...'
                        : izinLampiranUrl
                        ? 'Ganti Foto / Berkas'
                        : 'Pilih Foto / Berkas'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      disabled={uploadingIzinLampiran}
                      onChange={handleUploadIzinLampiran}
                      className="hidden"
                    />
                  </label>
                  {sanitizeSafeUrl(izinLampiranUrl) && (
                    <button
                      type="button"
                      onClick={() =>
                        setBaDocPreview({
                          url: sanitizeSafeUrl(izinLampiranUrl)!,
                          title: 'Pratinjau Lampiran Izin',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold hover:bg-emerald-100"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Lihat Lampiran Terunggah</span>
                    </button>
                  )}
                </div>
              </div>

              <label className="flex items-start gap-2 p-3 rounded-xl bg-blue-50 border border-blue-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={izinSetuju}
                  onChange={(e) => setIzinSetuju(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Saya menyatakan keterangan izin ini benar dan bertanggung jawab atas tugas yang telah dilimpahkan kepada pengganti.
                </span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowIzinModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2.5 rounded-xl bg-[#093275] text-white font-bold hover:bg-[#062152] disabled:opacity-50"
                >
                  {submitting ? 'Mengirim...' : 'Kirim Pengajuan Izin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Izin Keluar Ma'had Modal */}
      {showIzinKeluarModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowIzinKeluarModal(false)}
                  title="Kembali"
                  className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div>
                  <h3 className="font-bold text-base">Laporan Izin Keluar Ma&apos;had</h3>
                  <p className="text-[11px] text-blue-100">Isi laporan sebelum meninggalkan Ma&apos;had</p>
                </div>
              </div>
              <button type="button" onClick={() => setShowIzinKeluarModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              <form onSubmit={handleSubmitIzinKeluar} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-100">
                  <div>
                    <span className="text-[#6B7280] block">Nama Pegawai</span>
                    <strong className="text-[#1F2937]">{staff.namaLengkap}</strong>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block">Jabatan</span>
                    <strong className="text-[#1F2937]">{staff.jabatan || '-'}</strong>
                  </div>
                </div>
                <div>
                  <label className="block font-bold mb-1">Tanggal *</label>
                  <input
                    type="date"
                    value={izkTanggal}
                    onChange={(e) => setIzkTanggal(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Keperluan Keluar Ma&apos;had (isi dengan jujur) *</label>
                  <textarea
                    rows={2}
                    value={izkKeperluan}
                    onChange={(e) => setIzkKeperluan(e.target.value)}
                    placeholder="Tuliskan keperluan keluar Ma'had secara jujur dan jelas..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Durasi Keluar Ma&apos;had *</label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <span className="block text-[11px] text-[#6B7280] mb-1">Dari Jam</span>
                      <input
                        type="time"
                        value={izkJamMulai}
                        onChange={(e) => setIzkJamMulai(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular"
                        required
                      />
                    </div>
                    <div>
                      <span className="block text-[11px] text-[#6B7280] mb-1">Sampai Jam</span>
                      <input
                        type="time"
                        value={izkJamSelesai}
                        onChange={(e) => setIzkJamSelesai(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular"
                        required
                      />
                    </div>
                  </div>
                  {computedIzkDurationLabel ? (
                    <p className="mt-1.5 text-[11px] font-semibold text-[#093275]">
                      Durasi keluar: {izkJamMulai} – {izkJamSelesai} WIB ({computedIzkDurationLabel})
                    </p>
                  ) : (
                    <p className="mt-1.5 text-[11px] text-rose-600 font-semibold">
                      Jam selesai harus lebih besar dari jam mulai.
                    </p>
                  )}
                </div>
                <div>
                  <label className="block font-bold mb-1">Pelimpahan Tugas *</label>
                  <textarea
                    rows={2}
                    value={izkPelimpahan}
                    onChange={(e) => setIzkPelimpahan(e.target.value)}
                    placeholder="Misal: santri sakit, santri sedang absen, piket kelas digantikan ustadz ..., dsb."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowIzinKeluarModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2.5 rounded-xl bg-[#093275] text-white font-bold hover:bg-[#062152] disabled:opacity-50"
                  >
                    {submitting ? 'Mengirim...' : 'Kirim Laporan Izin Keluar'}
                  </button>
                </div>
              </form>

              <div className="pt-3 border-t border-slate-200 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowIzinKeluarHistory((prev) => !prev)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50/50 hover:border-blue-200 flex items-center justify-between gap-2 text-left transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <span className="p-1 rounded-md bg-white border border-slate-200 text-[#093275]">
                      {showIzinKeluarHistory ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <span className="font-bold text-[#1F2937]">
                      Riwayat Laporan Izin Keluar Saya ({myIzinKeluar.length})
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-[#093275]">
                    {showIzinKeluarHistory ? 'Sembunyikan' : 'Klik untuk lihat'}
                  </span>
                </button>

                {showIzinKeluarHistory && (
                  myIzinKeluar.length === 0 ? (
                    <p className="text-[11px] text-[#6B7280] py-3 text-center">
                      Belum ada laporan izin keluar yang dikirim.
                    </p>
                  ) : (
                    <div className="overflow-x-auto max-h-60 border border-slate-200 rounded-xl">
                      <table className="w-full text-[11px] text-left border-collapse">
                        <thead className="bg-[#093275] text-white sticky top-0">
                          <tr>
                            <th className="py-2 px-2.5 w-8 text-center">No</th>
                            <th className="py-2 px-2.5 whitespace-nowrap">Tanggal</th>
                            <th className="py-2 px-2.5 whitespace-nowrap">Jam &amp; Durasi</th>
                            <th className="py-2 px-2.5">Keperluan</th>
                            <th className="py-2 px-2.5">Pelimpahan Tugas</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {myIzinKeluar.map((item, idx) => {
                            const h = Math.floor(item.durasiMenit / 60);
                            const m = item.durasiMenit % 60;
                            const durText =
                              h > 0 && m > 0 ? `${h} jam ${m} menit` : h > 0 ? `${h} jam` : `${m} menit`;
                            return (
                              <tr key={item.id} className="hover:bg-slate-50 align-top">
                                <td className="py-2 px-2.5 text-center font-mono-tabular text-[#6B7280]">{idx + 1}</td>
                                <td className="py-2 px-2.5 whitespace-nowrap font-semibold text-[#1F2937]">
                                  {formatTanggalID(item.tanggal)}
                                </td>
                                <td className="py-2 px-2.5 whitespace-nowrap">
                                  <div className="font-bold text-[#093275] font-mono-tabular">
                                    {item.jamMulai} – {item.jamSelesai} WIB
                                  </div>
                                  <div className="text-[10px] text-[#6B7280]">({durText})</div>
                                </td>
                                <td className="py-2 px-2.5 text-[#1F2937] whitespace-pre-wrap">{item.keperluan}</td>
                                <td className="py-2 px-2.5 text-[#4B5563] whitespace-pre-wrap">{item.pelimpahanTugas}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cuti Modal */}
      {showCutiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowCutiModal(false)}
                  title="Kembali"
                  className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <h3 className="font-bold text-base">Formulir Pengajuan Cuti</h3>
              </div>
              <button type="button" onClick={() => setShowCutiModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitCuti} className="p-5 space-y-3 overflow-y-auto text-xs">
              <div className={`grid ${cutiQuotaForSelectedYear.pending > 0 ? 'grid-cols-4' : 'grid-cols-3'} gap-2 text-center bg-slate-50 p-2.5 rounded-xl border border-slate-200`}>
                <div>
                  <span className="text-[#6B7280] block">Jatah {cutiQuotaForSelectedYear.year}</span>
                  <strong className="text-sm font-mono-tabular">{cutiQuotaForSelectedYear.jatah} hr</strong>
                </div>
                <div>
                  <span className="text-[#6B7280] block">Terpakai</span>
                  <strong className="text-sm font-mono-tabular">{cutiQuotaForSelectedYear.approved} hr</strong>
                </div>
                {cutiQuotaForSelectedYear.pending > 0 && (
                  <div>
                    <span className="text-amber-700 block">Menunggu</span>
                    <strong className="text-sm font-mono-tabular text-amber-700">{cutiQuotaForSelectedYear.pending} hr</strong>
                  </div>
                )}
                <div>
                  <span className="text-[#6B7280] block">Sisa Kuota</span>
                  <strong className="text-sm font-mono-tabular text-[#093275]">{cutiQuotaForSelectedYear.sisa} hr</strong>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Tanggal Mulai *</label>
                  <input
                    type="date"
                    value={cutiMulai}
                    onChange={(e) => setCutiMulai(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Tanggal Berakhir *</label>
                  <input
                    type="date"
                    value={cutiAkhir}
                    onChange={(e) => setCutiAkhir(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
              </div>
              <div className="px-3 py-2 rounded-xl bg-blue-50 text-[#093275] font-semibold">
                Durasi terhitung sesuai jadwal kerja: {computedCutiDays} hari kerja
              </div>

              <div>
                <label className="block font-bold mb-1">Jenis Cuti *</label>
                <select
                  value={cutiJenis}
                  onChange={(e) => setCutiJenis(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                >
                  <option value="Cuti Tahunan">Cuti Tahunan</option>
                  <option value="Cuti Melahirkan">Cuti Melahirkan</option>
                  <option value="Cuti Haji / Umrah">Cuti Haji / Umrah</option>
                  <option value="Cuti Khusus">Cuti Khusus</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Alasan Cuti *</label>
                <textarea
                  rows={2}
                  value={cutiAlasan}
                  onChange={(e) => setCutiAlasan(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  required
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Kepala Unit (Persetujuan Tahap 1) *</label>
                <select
                  value={cutiKepalaId}
                  onChange={(e) => setCutiKepalaId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  required
                >
                  <option value="">-- Pilih Kepala Unit --</option>
                  {kepalaUnitChoices.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.namaLengkap} ({k.jabatan})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Pegawai Pengganti (Aktif) *</label>
                <select
                  value={cutiPenggantiId}
                  onChange={(e) => setCutiPenggantiId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  required
                >
                  <option value="">-- Pilih Pegawai Pengganti --</option>
                  {activeColleagues.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.namaLengkap} — NIY {c.niy || '-'} ({c.jabatan})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Tugas yang Dilimpahkan *</label>
                <textarea
                  rows={2}
                  value={cutiTugas}
                  onChange={(e) => setCutiTugas(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  required
                />
              </div>

              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-[#1F2937] flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-[#093275]" />
                    Lampiran Berkas Pendukung (Opsional)
                  </label>
                  {cutiLampiranUrl && (
                    <button
                      type="button"
                      onClick={() => setCutiLampiranUrl('')}
                      className="text-[11px] font-semibold text-red-600 hover:underline"
                    >
                      Hapus Lampiran
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-[#6B7280] leading-relaxed">
                  Contoh: surat dokter, undangan, atau berkas pendukung cuti lainnya (JPG/PNG/WEBP atau PDF maks. 500 KB).
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-blue-50 border border-slate-300 text-[#093275] font-semibold cursor-pointer transition-colors">
                    <Camera className="w-3.5 h-3.5" />
                    <span>
                      {uploadingCutiLampiran
                        ? 'Mengunggah...'
                        : cutiLampiranUrl
                        ? 'Ganti Foto / Berkas'
                        : 'Pilih Foto / Berkas'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      disabled={uploadingCutiLampiran}
                      onChange={handleUploadCutiLampiran}
                      className="hidden"
                    />
                  </label>
                  {sanitizeSafeUrl(cutiLampiranUrl) && (
                    <button
                      type="button"
                      onClick={() =>
                        setBaDocPreview({
                          url: sanitizeSafeUrl(cutiLampiranUrl)!,
                          title: 'Pratinjau Lampiran Cuti',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold hover:bg-emerald-100"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Lihat Lampiran Terunggah</span>
                    </button>
                  )}
                </div>
              </div>

              <label className="flex items-start gap-2 p-3 rounded-xl bg-blue-50 border border-blue-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cutiSetuju}
                  onChange={(e) => setCutiSetuju(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Saya menyatakan data pengajuan cuti ini benar dan bertanggung jawab penuh atas pelimpahan tugas selama cuti.
                </span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCutiModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2.5 rounded-xl bg-[#093275] text-white font-bold hover:bg-[#062152] disabled:opacity-50"
                >
                  {submitting ? 'Mengirim...' : 'Ajukan Cuti'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Status Harian Aktivitas Pegawai Card Modal (maksimal 2 hari: kemarin + hari ini) */}
      {showStatusFeedModal && (() => {
        const yesterdayIso = new Date(Date.parse(`${todayIso}T00:00:00Z`) - 86_400_000)
          .toISOString()
          .slice(0, 10);
        const recentFeedItems = statusFeedItems.filter(
          (item) => item.isoDate === todayIso || item.isoDate === yesterdayIso
        );
        const groups: Array<{ isoDate: string; items: EmployeeActivityFeedItem[] }> = [];
        for (const item of recentFeedItems) {
          const last = groups[groups.length - 1];
          if (!last || last.isoDate !== item.isoDate) {
            groups.push({ isoDate: item.isoDate, items: [item] });
          } else {
            last.items.push(item);
          }
        }

        const renderFeedIcon = (kind: EmployeeActivityFeedItem['iconKind']) => {
          switch (kind) {
            case 'checkin':
              return (
                <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <LogIn className="w-3.5 h-3.5" />
                </span>
              );
            case 'checkout':
              return (
                <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                  <LogOut className="w-3.5 h-3.5" />
                </span>
              );
            case 'izin':
              return (
                <span className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                  <FileText className="w-3.5 h-3.5" />
                </span>
              );
            case 'cuti':
              return (
                <span className="w-7 h-7 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                  <CalendarCheck className="w-3.5 h-3.5" />
                </span>
              );
            case 'ttd_kegiatan':
              return (
                <span className="w-7 h-7 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                  <FileCheck2 className="w-3.5 h-3.5" />
                </span>
              );
            case 'ttd_mukafaah':
              return (
                <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <PenTool className="w-3.5 h-3.5" />
                </span>
              );
            case 'jurnal':
              return (
                <span className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                  <BookOpen className="w-3.5 h-3.5" />
                </span>
              );
          }
        };

        const activeProfile = selectedColleagueProfile;
        const pDuration = activeProfile
          ? computeDurationLabel(activeProfile.tanggalMulaiBekerja, activeProfile.tanggalAkhirKontrak)
          : null;
        const safeProfilePhoto = activeProfile ? sanitizeSafeUrl(activeProfile.fotoProfilUrl) : null;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
            onClick={() => {
              setSelectedColleagueProfile(null);
              setShowStatusFeedModal(false);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (activeProfile) {
                        setSelectedColleagueProfile(null);
                      } else {
                        setShowStatusFeedModal(false);
                      }
                    }}
                    title={activeProfile ? 'Kembali ke Status Harian' : 'Kembali'}
                    className="p-1.5 rounded-lg hover:bg-white/15 transition-colors shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  {activeProfile ? (
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm sm:text-base truncate">Profil Lengkap Pegawai</h3>
                      <p className="text-[11px] text-blue-100 truncate">{activeProfile.namaLengkap}</p>
                    </div>
                  ) : (
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm sm:text-base truncate">Status Harian Aktivitas Pegawai</h3>
                      <p className="text-[11px] text-blue-100 truncate">
                        Hari ini &amp; kemarin (maks. 2 hari) · Ketuk foto atau nama untuk biodata
                      </p>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!activeProfile && (
                    <button
                      type="button"
                      disabled={statusFeedLoading}
                      onClick={() => void openStatusFeedModal()}
                      title="Muat Ulang"
                      className="p-1.5 rounded-lg hover:bg-white/15 transition-colors disabled:opacity-50"
                    >
                      <RefreshCw className={`w-4 h-4 ${statusFeedLoading ? 'animate-spin' : ''}`} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedColleagueProfile(null);
                      setShowStatusFeedModal(false);
                    }}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div ref={statusFeedBodyRef} className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
                {activeProfile && pDuration ? (() => {
                  const isTetap = activeProfile.jenisPegawai === 'Pegawai Tetap';
                  return (
                  <div className="space-y-4">
                    <div
                      className={`flex flex-col items-center text-center p-4 rounded-2xl border ${
                        isTetap ? 'bg-sky-50 border-sky-200' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="w-24 h-24 rounded-2xl bg-white border border-slate-200 shadow-sm flex items-center justify-center overflow-hidden">
                        {safeProfilePhoto ? (
                          <img src={safeProfilePhoto} alt={activeProfile.namaLengkap} className="w-full h-full object-cover" />
                        ) : (
                          <User className="w-10 h-10 text-slate-400" />
                        )}
                      </div>
                      <h4 className="font-bold text-sm text-[#1F2937] mt-2.5">{activeProfile.namaLengkap}</h4>
                      <p className="text-[11px] text-[#6B7280]">{activeProfile.jabatan || '-'}</p>
                      <span
                        className={`mt-1.5 inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${
                          isTetap
                            ? 'bg-sky-100 text-[#093275] border-sky-200'
                            : 'bg-white text-[#1F2937] border-slate-200'
                        }`}
                      >
                        {activeProfile.jenisPegawai} ({activeProfile.statusPegawai})
                      </span>
                    </div>

                    <div>
                      <h4 className="font-bold text-[#093275] uppercase tracking-wider text-[11px] mb-2">
                        Identitas Pegawai
                      </h4>
                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3.5 rounded-xl border ${
                          isTetap ? 'bg-sky-50/90 border-sky-200' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div>
                          <span className="text-[#6B7280] block">Nama Lengkap</span>
                          <strong className="text-[#1F2937]">{activeProfile.namaLengkap}</strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Username / NIY</span>
                          <strong className="font-mono-tabular text-[#1F2937]">
                            @{activeProfile.username || '-'} · {activeProfile.niy || '-'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Jabatan</span>
                          <strong className="text-[#1F2937]">{activeProfile.jabatan || '-'}</strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Jenis Pegawai</span>
                          <strong className={isTetap ? 'text-[#093275]' : 'text-[#1F2937]'}>
                            {activeProfile.jenisPegawai} ({activeProfile.statusPegawai})
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Tanggal Mulai Bekerja</span>
                          <strong className="text-[#1F2937]">{formatTanggalID(activeProfile.tanggalMulaiBekerja)}</strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Masa Kerja</span>
                          <strong className="text-[#093275]">{pDuration.masaKerja}</strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">No. WhatsApp</span>
                          {(() => {
                            const waUrl = formatWhatsAppUrl(activeProfile.noWa);
                            if (!waUrl) return <strong className="font-mono-tabular text-[#1F2937]">-</strong>;
                            return (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 font-mono-tabular font-bold text-emerald-700 hover:text-emerald-800 underline"
                                title="Ketuk untuk langsung chat via WhatsApp"
                              >
                                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>{activeProfile.noWa}</span>
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 no-underline">
                                  Chat WA
                                </span>
                              </a>
                            );
                          })()}
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Pendidikan Terakhir</span>
                          <strong className="text-[#1F2937]">{activeProfile.pendidikanTerakhir || '-'}</strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Tempat, Tgl Lahir</span>
                          <strong className="text-[#1F2937]">
                            {activeProfile.tempatLahir || '-'}, {formatTanggalID(activeProfile.tanggalLahir)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Email</span>
                          <strong className="text-[#1F2937]">{activeProfile.email || '-'}</strong>
                        </div>
                        <div className="sm:col-span-2">
                          <span className="text-[#6B7280] block">Alamat Rumah</span>
                          <strong className="text-[#1F2937]">{activeProfile.alamatRumah || '-'}</strong>
                        </div>
                      </div>
                    </div>
                    <div>
                      <h4 className="font-bold text-[#093275] uppercase tracking-wider text-[11px] mb-2">
                        Jadwal Kerja Pegawai (Senin – Minggu)
                      </h4>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {HARI_LIST.map((h) => {
                          const slot = activeProfile.jadwalKerja?.[h.key];
                          const libur = !slot || !slot.jamMasuk || !slot.jamPulang;
                          return (
                            <div
                              key={h.key}
                              className={`p-2 rounded-xl border ${
                                libur ? 'bg-blue-50/70 border-blue-200' : 'bg-slate-50 border-slate-200'
                              }`}
                            >
                              <div className="font-bold text-[#1F2937]">{h.label}</div>
                              <div className={`font-mono-tabular text-[11px] font-semibold ${libur ? 'text-blue-700' : 'text-[#093275]'}`}>
                                {libur ? 'Libur' : `${slot.jamMasuk} - ${slot.jamPulang}`}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  );
                })() : statusFeedLoading && statusFeedItems.length === 0 ? (
                  <div className="py-10 text-center text-[#6B7280]">Memuat status aktivitas pegawai...</div>
                ) : groups.length === 0 ? (
                  <div className="py-10 text-center text-[#6B7280]">Belum ada log aktivitas pegawai hari ini atau kemarin.</div>
                ) : (
                  groups.map((group) => (
                    <div key={group.isoDate} className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
                      <div className="bg-[#F7F9FC] border-b border-slate-200 px-4 py-2.5 flex items-center justify-between text-xs">
                        <span className="font-bold text-[#093275] flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" />
                          {group.isoDate === todayIso
                            ? `Hari Ini · ${formatTanggalHariID(group.isoDate)}`
                            : group.isoDate === yesterdayIso
                            ? `Kemarin · ${formatTanggalHariID(group.isoDate)}`
                            : formatTanggalHariID(group.isoDate)}
                        </span>
                        <span className="text-[11px] font-semibold text-[#6B7280] tabular-nums">
                          {group.items.length} aktivitas
                        </span>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {group.items.map((ev) => {
                          const matchedStaff =
                            directory.find(
                              (d) => d.id === ev.staffId || (ev.staffNama && d.namaLengkap === ev.staffNama)
                            ) ||
                            (ev.staffId === staff.id
                              ? {
                                  id: staff.id,
                                  uid: staff.uid,
                                  username: staff.username,
                                  namaLengkap: staff.namaLengkap,
                                  email: staff.email,
                                  noWa: staff.noWa,
                                  niy: staff.niy,
                                  tempatLahir: staff.tempatLahir,
                                  tanggalLahir: staff.tanggalLahir,
                                  alamatRumah: staff.alamatRumah,
                                  pendidikanTerakhir: staff.pendidikanTerakhir,
                                  jabatan: staff.jabatan,
                                  jenisPegawai: staff.jenisPegawai,
                                  statusPegawai: staff.statusPegawai,
                                  statusAkun: staff.statusAkun,
                                  isKepalaUnit: staff.isKepalaUnit,
                                  tanggalMulaiBekerja: staff.tanggalMulaiBekerja,
                                  tanggalAkhirKontrak: staff.tanggalAkhirKontrak,
                                  statusKontrak: staff.statusKontrak,
                                  fotoProfilUrl: staff.fotoProfilUrl,
                                  jadwalKerja: staff.jadwalKerja,
                                }
                              : null);

                          return (
                            <div key={ev.id} className="p-3.5 hover:bg-slate-50/70 transition-colors">
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-2.5 min-w-0">
                                  {matchedStaff ? (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedColleagueProfile(matchedStaff)}
                                      title={`Lihat biodata ${ev.staffNama}`}
                                      className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 hover:border-[#093275] hover:ring-2 hover:ring-[#093275]/20 flex items-center justify-center overflow-hidden shrink-0 transition-all"
                                    >
                                      {sanitizeSafeUrl(ev.fotoProfilUrl) ? (
                                        <img
                                          src={sanitizeSafeUrl(ev.fotoProfilUrl)!}
                                          alt={ev.staffNama}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <User className="w-4 h-4 text-slate-400" />
                                      )}
                                    </button>
                                  ) : (
                                    <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                                      {sanitizeSafeUrl(ev.fotoProfilUrl) ? (
                                        <img
                                          src={sanitizeSafeUrl(ev.fotoProfilUrl)!}
                                          alt={ev.staffNama}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <User className="w-4 h-4 text-slate-400" />
                                      )}
                                    </div>
                                  )}
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                      {renderFeedIcon(ev.iconKind)}
                                      <p className="text-xs text-[#1F2937] leading-snug">
                                        {matchedStaff ? (
                                          <button
                                            type="button"
                                            onClick={() => setSelectedColleagueProfile(matchedStaff)}
                                            title={`Lihat biodata ${ev.staffNama}`}
                                            className="font-bold text-[#093275] hover:underline text-left"
                                          >
                                            {ev.staffNama}
                                          </button>
                                        ) : (
                                          <strong className="font-bold text-[#093275]">{ev.staffNama}</strong>
                                        )}{' '}
                                        <span className="font-semibold text-[#111827]">{ev.actionTitle}</span>
                                      </p>
                                    </div>
                                    {ev.detailText && (
                                      <p className="text-[11px] text-[#6B7280] leading-relaxed pl-9">
                                        {ev.detailText}
                                      </p>
                                    )}
                                    {(ev.attachmentUrl || ev.izinRecord || ev.cutiRecord) && (
                                      <div className="pl-9 pt-1.5 flex flex-wrap items-center gap-1.5">
                                        {ev.attachmentUrl && sanitizeSafeUrl(ev.attachmentUrl) && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setBaDocPreview({
                                                url: sanitizeSafeUrl(ev.attachmentUrl)!,
                                                title: `Berkas Lampiran ${ev.iconKind === 'cuti' ? 'Cuti' : 'Izin'} · ${ev.staffNama}`,
                                                hideDownload: true,
                                              })
                                            }
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#093275] text-[11px] font-semibold transition-colors"
                                          >
                                            <Paperclip className="w-3.5 h-3.5 shrink-0" />
                                            Lihat Berkas Lampiran
                                          </button>
                                        )}
                                        {ev.izinRecord && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setViewingPermitForm({
                                                target: { kind: 'izin', data: ev.izinRecord! },
                                                canDownload: false,
                                              })
                                            }
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#374151] text-[11px] font-semibold transition-colors"
                                          >
                                            <Eye className="w-3.5 h-3.5 shrink-0" />
                                            Lihat Form Izin
                                          </button>
                                        )}
                                        {ev.cutiRecord && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setViewingPermitForm({
                                                target: { kind: 'cuti', data: ev.cutiRecord! },
                                                canDownload: false,
                                              })
                                            }
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#374151] text-[11px] font-semibold transition-colors"
                                          >
                                            <Eye className="w-3.5 h-3.5 shrink-0" />
                                            Lihat Form Cuti
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="flex flex-col items-end gap-1 shrink-0 text-right">
                                  <span className="text-[11px] font-bold font-mono-tabular text-[#1F2937]">
                                    {ev.timeLabel} WIB
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(
                                      ev.badgeLabel
                                    )}`}
                                  >
                                    {ev.badgeLabel}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Daftar Pegawai Card Modal (semua pegawai dalam bentuk tabel + masa kerja + lihat profil) */}
      {showColleaguesModal && (() => {
        const activeProfile = selectedColleagueProfile;
        const pDuration = activeProfile
          ? computeDurationLabel(activeProfile.tanggalMulaiBekerja, activeProfile.tanggalAkhirKontrak)
          : null;
        const safeProfilePhoto = activeProfile ? sanitizeSafeUrl(activeProfile.fotoProfilUrl) : null;

        const q = colleagueSearch.trim().toLowerCase();
        const sortedAllStaff = [...directory]
          .filter((d) => {
            if (!q) return true;
            return (
              d.namaLengkap.toLowerCase().includes(q) ||
              (d.jabatan || '').toLowerCase().includes(q) ||
              (d.niy || '').toLowerCase().includes(q) ||
              (d.jenisPegawai || '').toLowerCase().includes(q)
            );
          })
          .sort((a, b) => {
            const aActive = a.statusPegawai === 'Aktif' && a.statusAkun === 'Aktif' ? 0 : 1;
            const bActive = b.statusPegawai === 'Aktif' && b.statusAkun === 'Aktif' ? 0 : 1;
            if (aActive !== bActive) return aActive - bActive;
            return a.namaLengkap.localeCompare(b.namaLengkap, 'id');
          });

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4 overflow-y-auto"
            onClick={() => {
              setSelectedColleagueProfile(null);
              setShowColleaguesModal(false);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (activeProfile) {
                        setSelectedColleagueProfile(null);
                      } else {
                        setShowColleaguesModal(false);
                      }
                    }}
                    title={activeProfile ? 'Kembali ke Daftar Pegawai' : 'Kembali'}
                    className="p-1.5 rounded-lg hover:bg-white/15 transition-colors shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  {activeProfile ? (
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm sm:text-base truncate">Profil Lengkap Pegawai</h3>
                      <p className="text-[11px] text-blue-100 truncate">{activeProfile.namaLengkap}</p>
                    </div>
                  ) : (
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm sm:text-base truncate">
                        Daftar Pegawai ({directory.length} Pegawai)
                      </h3>
                      <p className="text-[11px] text-blue-100 truncate">
                        Ketuk nama pegawai untuk membuka profil &amp; jadwal kerja lengkap
                      </p>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!activeProfile && (
                    <button
                      type="button"
                      onClick={loadAll}
                      disabled={loading}
                      title="Refresh"
                      className="p-1.5 rounded-lg hover:bg-white/15 transition-colors disabled:opacity-50"
                    >
                      <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedColleagueProfile(null);
                      setShowColleaguesModal(false);
                    }}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div ref={colleaguesBodyRef} className="p-4 sm:p-5 overflow-y-auto space-y-3 text-xs">
                {activeProfile && pDuration ? (() => {
                  const isTetap = activeProfile.jenisPegawai === 'Pegawai Tetap';
                  return (
                  <div className="space-y-4">
                    <div
                      className={`flex flex-col items-center text-center p-4 rounded-2xl border ${
                        isTetap ? 'bg-sky-50 border-sky-200' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="w-24 h-24 rounded-2xl bg-white border border-slate-200 shadow-sm flex items-center justify-center overflow-hidden">
                        {safeProfilePhoto ? (
                          <img src={safeProfilePhoto} alt={activeProfile.namaLengkap} className="w-full h-full object-cover" />
                        ) : (
                          <User className="w-10 h-10 text-slate-400" />
                        )}
                      </div>
                      <h4 className="font-bold text-sm text-[#1F2937] mt-2.5">{activeProfile.namaLengkap}</h4>
                      <p className="text-[11px] text-[#6B7280]">{activeProfile.jabatan || '-'}</p>
                      <span
                        className={`mt-1.5 inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${
                          isTetap
                            ? 'bg-sky-100 text-[#093275] border-sky-200'
                            : 'bg-white text-[#1F2937] border-slate-200'
                        }`}
                      >
                        {activeProfile.jenisPegawai} ({activeProfile.statusPegawai})
                      </span>
                    </div>

                    <div>
                      <h4 className="font-bold text-[#093275] uppercase tracking-wider text-[11px] mb-2">
                        Identitas Pegawai
                      </h4>
                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3.5 rounded-xl border ${
                          isTetap ? 'bg-sky-50/90 border-sky-200' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div>
                          <span className="text-[#6B7280] block">Nama Lengkap</span>
                          <strong className="text-[#1F2937]">{activeProfile.namaLengkap}</strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Username / NIY</span>
                          <strong className="font-mono-tabular text-[#1F2937]">
                            @{activeProfile.username || '-'} · {activeProfile.niy || '-'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Jabatan</span>
                          <strong className="text-[#1F2937]">{activeProfile.jabatan || '-'}</strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Jenis Pegawai</span>
                          <strong className={isTetap ? 'text-[#093275]' : 'text-[#1F2937]'}>
                            {activeProfile.jenisPegawai} ({activeProfile.statusPegawai})
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Tanggal Mulai Bekerja</span>
                          <strong className="text-[#1F2937]">{formatTanggalID(activeProfile.tanggalMulaiBekerja)}</strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Masa Kerja</span>
                          <strong className="text-[#093275]">{pDuration.masaKerja}</strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">No. WhatsApp</span>
                          {(() => {
                            const waUrl = formatWhatsAppUrl(activeProfile.noWa);
                            if (!waUrl) return <strong className="font-mono-tabular text-[#1F2937]">-</strong>;
                            return (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 font-mono-tabular font-bold text-emerald-700 hover:text-emerald-800 underline"
                                title="Ketuk untuk langsung chat via WhatsApp"
                              >
                                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>{activeProfile.noWa}</span>
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 no-underline">
                                  Chat WA
                                </span>
                              </a>
                            );
                          })()}
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Pendidikan Terakhir</span>
                          <strong className="text-[#1F2937]">{activeProfile.pendidikanTerakhir || '-'}</strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Tempat, Tgl Lahir</span>
                          <strong className="text-[#1F2937]">
                            {activeProfile.tempatLahir || '-'}, {formatTanggalID(activeProfile.tanggalLahir)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#6B7280] block">Email</span>
                          <strong className="text-[#1F2937]">{activeProfile.email || '-'}</strong>
                        </div>
                        <div className="sm:col-span-2">
                          <span className="text-[#6B7280] block">Alamat Rumah</span>
                          <strong className="text-[#1F2937]">{activeProfile.alamatRumah || '-'}</strong>
                        </div>
                      </div>
                    </div>
                    <div>
                      <h4 className="font-bold text-[#093275] uppercase tracking-wider text-[11px] mb-2">
                        Jadwal Kerja Pegawai (Senin – Minggu)
                      </h4>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {HARI_LIST.map((h) => {
                          const slot = activeProfile.jadwalKerja?.[h.key];
                          const libur = !slot || !slot.jamMasuk || !slot.jamPulang;
                          return (
                            <div
                              key={h.key}
                              className={`p-2 rounded-xl border ${
                                libur ? 'bg-blue-50/70 border-blue-200' : 'bg-slate-50 border-slate-200'
                              }`}
                            >
                              <div className="font-bold text-[#1F2937]">{h.label}</div>
                              <div className={`font-mono-tabular text-[11px] font-semibold ${libur ? 'text-blue-700' : 'text-[#093275]'}`}>
                                {libur ? 'Libur' : `${slot.jamMasuk} - ${slot.jamPulang}`}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  );
                })() : (
                  <div className="space-y-3">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={colleagueSearch}
                        onChange={(e) => setColleagueSearch(e.target.value)}
                        placeholder="Cari nama, jabatan, atau NIY pegawai..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-[#093275] text-xs"
                      />
                    </div>

                    {sortedAllStaff.length === 0 ? (
                      <div className="py-10 text-center text-xs text-[#6B7280] border border-slate-200 rounded-2xl bg-slate-50">
                        Tidak ada pegawai yang sesuai dengan pencarian.
                      </div>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                        <table className="w-full text-xs text-left border-collapse">
                          <thead className="bg-[#093275] text-white">
                            <tr>
                              <th className="py-2.5 px-3 w-10 text-center">No</th>
                              <th className="py-2.5 px-3">Nama Pegawai</th>
                              <th className="py-2.5 px-3">Jabatan</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {sortedAllStaff.map((d, idx) => {
                              const safeColleaguePhoto = sanitizeSafeUrl(d.fotoProfilUrl);
                              const dDuration = computeDurationLabel(
                                d.tanggalMulaiBekerja,
                                d.tanggalAkhirKontrak
                              );
                              const isInactive = d.statusPegawai !== 'Aktif' || d.statusAkun !== 'Aktif';
                              return (
                                <tr
                                  key={d.id}
                                  onClick={() => setSelectedColleagueProfile(d)}
                                  className={`${
                                    idx % 2 === 1 ? 'bg-slate-50/80' : 'bg-white'
                                  } hover:bg-blue-50/60 transition-colors cursor-pointer`}
                                >
                                  <td className="py-2.5 px-3 text-center font-mono-tabular text-[#6B7280] font-semibold">
                                    {idx + 1}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedColleagueProfile(d);
                                      }}
                                      className="flex items-center gap-2.5 text-left group w-full"
                                    >
                                      <span className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 group-hover:border-[#093275] flex items-center justify-center shrink-0 overflow-hidden text-[#093275]">
                                        {safeColleaguePhoto ? (
                                          <img
                                            src={safeColleaguePhoto}
                                            alt={d.namaLengkap}
                                            className="w-full h-full object-cover"
                                          />
                                        ) : (
                                          <User className="w-4 h-4" />
                                        )}
                                      </span>
                                      <span className="min-w-0">
                                        <span className="font-bold text-[#1F2937] group-hover:text-[#093275] group-hover:underline block leading-tight">
                                          {d.namaLengkap}
                                        </span>
                                        <span className="text-[10px] text-[#6B7280] font-mono-tabular block mt-0.5">
                                          NIY: {d.niy || '-'}
                                          {isInactive ? ` · ${d.statusPegawai}` : ''}
                                        </span>
                                      </span>
                                    </button>
                                  </td>
                                  <td className="py-2.5 px-3 text-[#374151]">
                                    <span className="font-semibold block leading-tight text-[#1F2937]">
                                      {d.jabatan || '-'}
                                    </span>
                                    <span className="text-[11px] font-medium text-[#093275] block mt-0.5">
                                      Masa kerja: {dDuration.masaKerja}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Tanggal Penting Card Modal */}
      {showTanggalPentingModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          onClick={() => setShowTanggalPentingModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowTanggalPentingModal(false)}
                  title="Kembali"
                  className="p-1.5 rounded-lg hover:bg-white/15 transition-colors shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <h3 className="font-bold text-sm sm:text-base truncate">
                    Tanggal Penting ({importantDates.length} agenda)
                  </h3>
                  <p className="text-[11px] text-blue-100 truncate">
                    Agenda &amp; jadwal penting lembaga beserta tanda tangan kegiatan
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setShowTanggalPentingModal(false)} className="shrink-0">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 text-xs">
              {importantDates.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#F7F9FC] border border-slate-100 text-xs text-[#6B7280] text-center">
                  Belum ada agenda Tanggal Penting mendatang.
                </div>
              ) : (
                importantDates.map((item) => {
                  const isToday = item.tanggalMulai <= todayIso && (item.tanggalSelesai || item.tanggalMulai) >= todayIso;
                  const parsedLoc = parseLocationWithLink(item.lokasi || '', item.lokasiUrl);
                  const linkedActivity = item.activityId
                    ? myActivities.find((a) => a.id === item.activityId) || null
                    : null;
                  const linkedAction = linkedActivity ? activityActionMap.get(linkedActivity.id) : undefined;
                  const canSignLinked = linkedActivity
                    ? hasActivityStarted(linkedActivity.tanggal, linkedActivity.jamMulai, clock.isoDate, clock.hhmm)
                    : false;
                  const linkedSignLockNote =
                    linkedActivity && !linkedAction && !canSignLinked
                      ? formatActivitySignLockedMessage(linkedActivity.tanggal, linkedActivity.jamMulai)
                      : '';
                  const isLegacyAutoKet = Boolean(item.activityId && item.keterangan && /^Kegiatan\s*·/i.test(item.keterangan));
                  const displayKeterangan = isLegacyAutoKet
                    ? linkedActivity
                      ? `Waktu: ${linkedActivity.jamMulai}–${linkedActivity.jamSelesai} WIB`
                      : ''
                    : item.keterangan || '';

                  return (
                    <div
                      key={item.id}
                      className={`p-4 rounded-2xl border space-y-3 text-xs ${
                        isToday ? 'bg-amber-50/80 border-amber-300' : 'bg-[#F7F9FC] border-slate-200'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          <span className="font-bold text-sm text-[#1F2937] break-words">{item.namaKegiatan}</span>
                          {isToday && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-bold shrink-0">
                              Hari Ini
                            </span>
                          )}
                          {item.isLibur && (
                            <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold shrink-0">
                              Hari Libur
                            </span>
                          )}
                          {item.activityId && (
                            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#093275] border border-blue-200 text-[10px] font-bold shrink-0">
                              Kegiatan Pegawai
                            </span>
                          )}
                          {linkedActivity && (
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${getStatusBadgeClass(
                                linkedAction ? linkedAction.tipeAksi : 'BELUM'
                              )}`}
                            >
                              {linkedAction ? linkedAction.tipeAksi : 'BELUM'}
                            </span>
                          )}
                        </div>
                        <span className="inline-flex items-center self-start px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono-tabular font-bold text-[11px] text-[#093275] shrink-0">
                          {formatTanggalRentangHariID(item.tanggalMulai, item.tanggalSelesai)}
                        </span>
                      </div>

                      <div className="flex items-start gap-3 min-w-0">
                        {item.fotoUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowTanggalPentingModal(false);
                              setReturnToTanggalPenting(true);
                              setPreviewActivityPhoto({ url: item.fotoUrl!, title: item.namaKegiatan });
                            }}
                            className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-white shrink-0 hover:ring-2 hover:ring-[#093275] transition-all"
                            title="Ketuk untuk perbesar foto"
                          >
                            <img
                              src={item.fotoUrl}
                              alt={item.namaKegiatan}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        )}
                        <div className="space-y-1.5 min-w-0 flex-1">
                          {displayKeterangan && (
                            <p className="text-[#374151] font-medium whitespace-pre-line break-words">
                              {displayKeterangan}
                            </p>
                          )}
                          {(item.lokasi || item.lokasiUrl) && (
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#374151]">
                              <MapPin className="w-3.5 h-3.5 text-[#093275] shrink-0" />
                              {parsedLoc.label && parsedLoc.label !== parsedLoc.url && (
                                <span className="break-words">{parsedLoc.label}</span>
                              )}
                              {parsedLoc.url && (
                                <a
                                  href={parsedLoc.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-[#093275] font-semibold hover:bg-blue-50"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  Buka Lokasi
                                </a>
                              )}
                            </div>
                          )}
                          {linkedAction && (
                            <div className="space-y-1 pt-0.5">
                              <p className="text-[11px] text-[#6B7280]">
                                Tercatat pada {linkedAction.actedAt}
                                {linkedAction.alasanIzin ? ` · Alasan: ${linkedAction.alasanIzin}` : ''}
                              </p>
                              {linkedAction.saran && (
                                <p className="text-[11px] text-[#374151] bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 break-words">
                                  <strong>Saran Anda:</strong> {linkedAction.saran}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {linkedActivity && (
                        <div className="pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center justify-end gap-2">
                          {linkedSignLockNote && (
                            <span className="mr-auto text-[11px] font-medium text-amber-800 inline-flex items-center gap-1">
                              <Lock className="w-3 h-3 shrink-0" />
                              <span>{linkedSignLockNote}</span>
                            </span>
                          )}
                          {!linkedAction ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowTanggalPentingModal(false);
                                  setReturnToTanggalPenting(true);
                                  setActivityIzinReason('');
                                  setActivitySaran('');
                                  setIzinActivityTarget(linkedActivity);
                                }}
                                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-100 transition-colors"
                              >
                                Izin
                              </button>
                              <button
                                type="button"
                                disabled={!canSignLinked}
                                title={linkedSignLockNote || 'Tanda tangan kehadiran kegiatan'}
                                onClick={() => {
                                  if (!canSignLinked) return;
                                  setShowTanggalPentingModal(false);
                                  setReturnToTanggalPenting(true);
                                  setActivitySaran('');
                                  setSigningActivity(linkedActivity);
                                }}
                                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-semibold shadow-sm transition-colors ${
                                  canSignLinked
                                    ? 'bg-[#093275] text-white hover:bg-[#062152]'
                                    : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                }`}
                              >
                                {canSignLinked ? <PenTool className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                                {canSignLinked ? 'Tanda Tangan' : 'TTD Belum Dibuka'}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setShowTanggalPentingModal(false);
                                setReturnToTanggalPenting(true);
                                setSaranActivityTarget({
                                  activity: linkedActivity,
                                  saran: linkedAction.saran || '',
                                });
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-200 bg-white text-[#093275] font-semibold hover:bg-blue-50 transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              {linkedAction.saran ? 'Edit Saran' : 'Tulis Saran'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Profil Saya Modal */}
      {showProfileModal && (() => {
        const isTetap = staff.jenisPegawai === 'Pegawai Tetap';
        const displayPhotoUrl = sanitizeSafeUrl(editFotoUrl) || safeOwnPhotoUrl;

        return (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          onClick={() => setShowProfileModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowProfileModal(false)}
                  title="Kembali"
                  className="p-1.5 rounded-lg hover:bg-white/15 transition-colors shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <h3 className="font-bold text-base truncate">Profil Lengkap Pegawai</h3>
                  <p className="text-xs text-blue-100 truncate">{staff.namaLengkap}</p>
                </div>
              </div>
              <button type="button" onClick={() => setShowProfileModal(false)} className="shrink-0">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Foto Profil Pegawai di atas Identitas Pegawai */}
              <div
                className={`flex flex-col items-center text-center p-4 rounded-2xl border ${
                  isTetap ? 'bg-sky-50 border-sky-200' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="w-24 h-24 rounded-2xl bg-white border border-slate-200 shadow-sm flex items-center justify-center overflow-hidden">
                  {displayPhotoUrl ? (
                    <img
                      src={displayPhotoUrl}
                      alt={staff.namaLengkap}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-10 h-10 text-slate-400" />
                  )}
                </div>
                <h4 className="font-bold text-sm text-[#1F2937] mt-2.5">{staff.namaLengkap}</h4>
                <p className="text-[11px] text-[#6B7280]">{staff.jabatan || '-'}</p>
                <span
                  className={`mt-1.5 inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${
                    isTetap
                      ? 'bg-sky-100 text-[#093275] border-sky-200'
                      : 'bg-white text-[#1F2937] border-slate-200'
                  }`}
                >
                  {staff.jenisPegawai} ({staff.statusPegawai})
                </span>

                {!displayPhotoUrl && (
                  <div className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100/90 border border-amber-300 text-amber-950 text-[11px] font-semibold">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>Foto profil masih default — silakan unggah foto pribadi Anda.</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-semibold cursor-pointer text-[11px]">
                    <Camera className="w-3.5 h-3.5" />
                    <span>{uploadingFoto ? 'Mengompres...' : editFotoUrl ? 'Ganti Foto' : 'Unggah Foto'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      disabled={uploadingFoto || submitting}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setUploadingFoto(true);
                        try {
                          const url = await uploadStaffDocument(file, 'profile_photo');
                          setEditFotoUrl(url);
                          await updateOwnProfile(staff.id, {
                            noWa: editNoWa,
                            alamatRumah: editAlamat,
                            pendidikanTerakhir: editPendidikan,
                            fotoProfilUrl: url,
                          });
                          await onRefreshProfile();
                          setFeedback({ type: 'ok', text: 'Foto profil berhasil diperbarui.' });
                        } catch (err) {
                          setFeedback({
                            type: 'err',
                            text: err instanceof Error ? err.message : 'Gagal mengunggah foto profil.',
                          });
                        } finally {
                          setUploadingFoto(false);
                        }
                      }}
                    />
                  </label>
                  {editFotoUrl && (
                    <button
                      type="button"
                      disabled={uploadingFoto || submitting}
                      onClick={async () => {
                        setUploadingFoto(true);
                        try {
                          setEditFotoUrl('');
                          await updateOwnProfile(staff.id, {
                            noWa: editNoWa,
                            alamatRumah: editAlamat,
                            pendidikanTerakhir: editPendidikan,
                            fotoProfilUrl: '',
                          });
                          await onRefreshProfile();
                          setFeedback({ type: 'ok', text: 'Foto profil dihapus.' });
                        } catch (err) {
                          setFeedback({
                            type: 'err',
                            text: err instanceof Error ? err.message : 'Gagal menghapus foto profil.',
                          });
                        } finally {
                          setUploadingFoto(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-red-200 bg-white text-red-600 hover:bg-red-50 font-semibold text-[11px]"
                    >
                      <Trash2 className="w-3 h-3" />
                      Hapus Foto
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-[#6B7280] mt-1.5">Otomatis diperkecil agar hemat penyimpanan.</p>
              </div>

              <div>
                <h4 className="font-bold text-[#093275] uppercase tracking-wider text-[11px] mb-2">
                  Identitas Pegawai
                </h4>
                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl border ${
                    isTetap ? 'bg-sky-50/90 border-sky-200' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div>
                    <span className="text-[#6B7280] block">Nama Lengkap</span>
                    <strong>{staff.namaLengkap}</strong>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block">Username / NIY</span>
                    <strong className="font-mono-tabular">
                      @{staff.username || '-'} · {staff.niy || '-'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block">Jabatan</span>
                    <strong>{staff.jabatan}</strong>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block">Jenis Pegawai</span>
                    <strong className={isTetap ? 'text-[#093275]' : ''}>
                      {staff.jenisPegawai} ({staff.statusPegawai})
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block">Tanggal Mulai Bekerja</span>
                    <strong>{formatTanggalID(staff.tanggalMulaiBekerja)}</strong>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block">Masa Kerja</span>
                    <strong className="text-[#093275]">{durationInfo.masaKerja}</strong>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block">Tempat, Tgl Lahir</span>
                    <strong>
                      {staff.tempatLahir || '-'}, {formatTanggalID(staff.tanggalLahir)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block">Email</span>
                    <strong className="break-all">{staff.email || '-'}</strong>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block">No. WhatsApp</span>
                    {(() => {
                      const waUrl = formatWhatsAppUrl(staff.noWa);
                      if (!waUrl) return <strong className="font-mono-tabular text-[#1F2937]">-</strong>;
                      return (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-mono-tabular font-bold text-emerald-700 hover:text-emerald-800 underline"
                          title="Ketuk untuk langsung chat via WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{staff.noWa}</span>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 no-underline">
                            Chat WA
                          </span>
                        </a>
                      );
                    })()}
                  </div>
                  <div>
                    <span className="text-[#6B7280] block">Pendidikan Terakhir</span>
                    <strong>{staff.pendidikanTerakhir || '-'}</strong>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block">Sisa Kontrak Kerja</span>
                    <strong>{durationInfo.sisaKontrak}</strong>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block">Rekening</span>
                    <strong className="font-mono-tabular">
                      {staff.namaBank || '-'} {staff.noRekening || ''}
                    </strong>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-[#6B7280] block">Alamat Rumah</span>
                    <strong>{staff.alamatRumah || '-'}</strong>
                  </div>
                </div>
              </div>

              {/* Jadwal Kerja Mingguan Saya */}
              <div>
                <h4 className="font-bold text-[#093275] uppercase tracking-wider text-[11px] mb-2 flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5" />
                  Jadwal Kerja Saya (Senin – Minggu)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {HARI_LIST.map((h) => {
                    const slot = staff.jadwalKerja?.[h.key];
                    const libur = !slot || !slot.jamMasuk || !slot.jamPulang;
                    return (
                      <div
                        key={h.key}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl border ${
                          libur ? 'bg-blue-50/70 border-blue-200' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <span className="font-bold text-[#1F2937]">{h.label}</span>
                        <span className={`font-mono-tabular font-semibold ${libur ? 'text-blue-700' : 'text-[#093275]'}`}>
                          {libur ? 'Libur' : `${slot.jamMasuk} - ${slot.jamPulang}`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Supporting document (SPK & Pedoman removed per policy) */}
              {staff.dokumenPendukungUrl && (
                <div className="flex flex-wrap gap-2">
                  <a
                    href={staff.dokumenPendukungUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-blue-50 text-[#093275] font-semibold border border-blue-200"
                  >
                    Dokumen Pendukung
                  </a>
                </div>
              )}

              {/* Editable Permitted Fields */}
              <div className="space-y-3 border-t border-slate-200 pt-3">
                <p className="font-bold text-[#1F2937]">Pembaruan Data Pribadi</p>

                <div>
                  <label className="block font-semibold mb-1">Nomor WhatsApp</label>
                  <input
                    type="text"
                    value={editNoWa}
                    onChange={(e) => setEditNoWa(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Alamat Rumah</label>
                  <input
                    type="text"
                    value={editAlamat}
                    onChange={(e) => setEditAlamat(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Pendidikan Terakhir</label>
                  <input
                    type="text"
                    value={editPendidikan}
                    onChange={(e) => setEditPendidikan(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowChangePwd(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 font-semibold text-[#1F2937] hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      Ubah Password
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileModal(false);
                        void handleLogout();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 bg-red-50 font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap shrink-0"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Logout
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={submitting || uploadingFoto}
                    onClick={async () => {
                      setSubmitting(true);
                      try {
                        await updateOwnProfile(staff.id, {
                          noWa: editNoWa,
                          alamatRumah: editAlamat,
                          pendidikanTerakhir: editPendidikan,
                          fotoProfilUrl: editFotoUrl,
                        });
                        await onRefreshProfile();
                        setShowProfileModal(false);
                        setFeedback({ type: 'ok', text: 'Profil pribadi berhasil diperbarui.' });
                      } catch (err) {
                        setFeedback({
                          type: 'err',
                          text: err instanceof Error ? err.message : 'Gagal memperbarui profil.',
                        });
                      } finally {
                        setSubmitting(false);
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold hover:bg-[#062152]"
                  >
                    Simpan Profil
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Teaching Journal Modal */}
      {showJournalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 short-landscape:p-2 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowJournalModal(false);
                    setEditingJournal(null);
                  }}
                  title="Kembali"
                  className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <h3 className="font-bold text-base">{editingJournal ? 'Edit Jurnal Mengajar' : 'Absen Mengajar Baru'}</h3>
              </div>
              <button type="button" onClick={() => setShowJournalModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveJournal} className="p-5 short-landscape:p-4 space-y-3 text-xs overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Tanggal Mengajar *</label>
                  <input
                    type="date"
                    value={jrnTanggal}
                    onChange={(e) => setJrnTanggal(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Tahun Ajaran *</label>
                  <select
                    value={jrnTahunAjaran}
                    onChange={(e) => setJrnTahunAjaran(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    {getAcademicYearOptions().map((ta) => (
                      <option key={ta} value={ta}>
                        {ta}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Santri Kelas *</label>
                  <input
                    type="text"
                    value={jrnSantriKelas}
                    onChange={(e) => setJrnSantriKelas(e.target.value)}
                    placeholder="Contoh: Kelas 7A / IX Putra"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Mata Pelajaran *</label>
                  <input
                    type="text"
                    value={jrnMapel}
                    onChange={(e) => setJrnMapel(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Materi Pelajaran *</label>
                <textarea
                  rows={2}
                  value={jrnMateri}
                  onChange={(e) => setJrnMateri(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  required
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Siapa yang absen hari ini?</label>
                <input
                  type="text"
                  value={jrnAbsen}
                  onChange={(e) => setJrnAbsen(e.target.value)}
                  placeholder="Contoh: Ahmad (Sakit), atau Nihil"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Jam Mulai (Jam : Menit) *</label>
                  <input
                    type="time"
                    value={jrnJamMulai}
                    onChange={(e) => setJrnJamMulai(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Jam Selesai (Jam : Menit) *</label>
                  <input
                    type="time"
                    value={jrnJamSelesai}
                    onChange={(e) => setJrnJamSelesai(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular"
                    required
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowJournalModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2.5 rounded-xl bg-[#093275] text-white font-bold hover:bg-[#062152]"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Jurnal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tugas Pegawai Hub Modal */}
      {showTugasModal && (
        <div
          className="fixed inset-0 z-[45] flex items-center justify-center bg-black/50 p-3 sm:p-4 short-landscape:p-2 overflow-y-auto"
          onClick={() => setShowTugasModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden"
          >
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <ListTodo className="w-5 h-5 text-blue-200 shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-bold text-base truncate">Daftar Tugas Pegawai</h3>
                  <p className="text-[11px] text-blue-100 truncate">
                    {totalTugasCount > 0
                      ? `${totalTugasCount} tugas menunggu penyelesaian atau masih dalam periode pengisian`
                      : 'Semua tugas Anda telah selesai'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTugasModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 bg-[#F7F9FC]">
              {tugasItems.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                  <p className="text-sm font-bold text-[#1F2937]">Tidak Ada Tugas Tertunda</p>
                  <p className="text-xs text-[#6B7280]">
                    Seluruh tanda tangan, kontrol kerja, pengisian KPI, program kerja, dan LPJ Anda sudah lengkap atau periodenya telah berakhir.
                  </p>
                </div>
              ) : (
                tugasItems.map((item) => {
                  if (item.kind === 'kegiatan') {
                    const act = item.activity;
                    const linkedTgp = importantDates.find((tp) => tp.activityId === act.id) || null;
                    const isToday =
                      act.tanggal <= todayIso && (act.tanggalSelesai || act.tanggal) >= todayIso;
                    const fotoUrl = act.fotoUrl || linkedTgp?.fotoUrl || '';
                    const parsedLoc = parseLocationWithLink(
                      act.lokasi || linkedTgp?.lokasi || '',
                      act.lokasiUrl || linkedTgp?.lokasiUrl
                    );
                    const rawKet = linkedTgp?.keterangan || '';
                    const isLegacyAutoKet = Boolean(rawKet && /^Kegiatan\s*·/i.test(rawKet));
                    const displayKeterangan = isLegacyAutoKet ? '' : rawKet.trim();

                    return (
                      <div
                        key={item.id}
                        className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 shadow-xs ${
                          isToday
                            ? 'bg-amber-50/80 border-amber-300'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-lg border text-[10.5px] font-bold shrink-0 ${item.badgeClass}`}
                            >
                              {item.badgeLabel}
                            </span>
                            {isToday && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-bold shrink-0">
                                Hari Ini
                              </span>
                            )}
                            {linkedTgp?.isLibur && (
                              <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold shrink-0">
                                Hari Libur
                              </span>
                            )}
                            {(act.tampilDiTanggalPenting || linkedTgp) && (
                              <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#093275] border border-blue-200 text-[10px] font-bold shrink-0">
                                Tanggal Penting
                              </span>
                            )}
                          </div>
                          <span className="inline-flex items-center self-start px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono-tabular font-bold text-[11px] text-[#093275] shrink-0">
                            {formatTanggalRentangHariID(act.tanggal, act.tanggalSelesai)}
                          </span>
                        </div>

                        <div className="flex items-start gap-3 min-w-0">
                          {fotoUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewActivityPhoto({ url: fotoUrl, title: act.namaKegiatan })
                              }
                              className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-slate-200 bg-white shrink-0 hover:ring-2 hover:ring-[#093275] transition-all"
                              title="Ketuk untuk perbesar foto kegiatan"
                            >
                              <img
                                src={fotoUrl}
                                alt={act.namaKegiatan}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ) : (
                            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center text-slate-400 shrink-0">
                              <ImageIcon className="w-5 h-5 sm:w-6 sm:h-6" />
                              <span className="text-[9px] mt-1 font-semibold">Kegiatan</span>
                            </div>
                          )}

                          <div className="space-y-1.5 min-w-0 flex-1">
                            <p className="text-sm font-bold text-[#1F2937] leading-snug break-words">
                              {act.namaKegiatan}
                            </p>
                            {(act.jamMulai || act.tahunAjaran) && (
                              <p className="text-xs font-semibold text-[#093275] font-mono-tabular">
                                {act.jamMulai
                                  ? `Waktu: ${act.jamMulai}${act.jamSelesai ? `–${act.jamSelesai}` : ''} WIB`
                                  : ''}
                                {act.jamMulai && act.tahunAjaran ? ' · ' : ''}
                                {act.tahunAjaran ? `TA ${act.tahunAjaran}` : ''}
                              </p>
                            )}
                            {displayKeterangan && (
                              <p className="text-xs text-[#374151] font-medium whitespace-pre-line break-words">
                                {displayKeterangan}
                              </p>
                            )}
                            {(act.lokasi || act.lokasiUrl || linkedTgp?.lokasi || linkedTgp?.lokasiUrl) && (
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#374151]">
                                <MapPin className="w-3.5 h-3.5 text-[#093275] shrink-0" />
                                {parsedLoc.label && parsedLoc.label !== parsedLoc.url && (
                                  <span className="break-words">{parsedLoc.label}</span>
                                )}
                                {parsedLoc.url && (
                                  <a
                                    href={parsedLoc.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-[#093275] font-semibold hover:bg-blue-50"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    Buka Lokasi
                                  </a>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center justify-end gap-1.5">
                          {!hasActivityStarted(act.tanggal, act.jamMulai, clock.isoDate, clock.hhmm) && (
                            <span className="mr-auto text-[11px] font-medium text-amber-800 inline-flex items-center gap-1">
                              <Lock className="w-3 h-3 shrink-0" />
                              <span>{formatActivitySignLockedMessage(act.tanggal, act.jamMulai)}</span>
                            </span>
                          )}
                          {fotoUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewActivityPhoto({ url: fotoUrl, title: act.namaKegiatan })
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#1F2937] hover:bg-slate-50"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Lihat Foto
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setActivityIzinReason('');
                              setActivitySaran('');
                              setIzinActivityTarget(act);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold"
                          >
                            Izin
                          </button>
                          {(() => {
                            const canSignTugas = hasActivityStarted(act.tanggal, act.jamMulai, clock.isoDate, clock.hhmm);
                            const lockMsg = !canSignTugas
                              ? formatActivitySignLockedMessage(act.tanggal, act.jamMulai)
                              : '';
                            return (
                              <button
                                type="button"
                                disabled={!canSignTugas}
                                title={lockMsg || 'Tanda tangan hadir kegiatan'}
                                onClick={() => {
                                  if (!canSignTugas) return;
                                  setActivitySaran('');
                                  setSigningActivity(act);
                                }}
                                className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl text-xs font-bold shadow-sm ${
                                  canSignTugas
                                    ? 'bg-[#093275] hover:bg-[#062152] text-white'
                                    : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                }`}
                              >
                                {canSignTugas ? <PenTool className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                                {canSignTugas ? 'TTD Hadir' : 'TTD Belum Dibuka'}
                              </button>
                            );
                          })()}
                        </div>
                      </div>
                    );
                  }

                  return (
                  <div
                    key={item.id}
                    className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-lg border text-[10.5px] font-bold ${item.badgeClass}`}
                        >
                          {item.badgeLabel}
                        </span>
                        {item.kind === 'kinerja' && item.deadlineLabel && (
                          <span className="inline-block px-2 py-0.5 rounded-lg bg-slate-100 text-[#4B5563] text-[10.5px] font-semibold">
                            {item.deadlineLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-bold text-[#1F2937] leading-snug">{item.title}</p>
                      <p className="text-xs text-[#6B7280] leading-relaxed">{item.subtitle}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {item.kind === 'payroll' && (
                        <>
                          <button
                            type="button"
                            onClick={() => setSelectedPayrollSlip(item.payroll)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#1F2937] hover:bg-slate-50"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Lihat Slip
                          </button>
                          <button
                            type="button"
                            onClick={() => setSigningPayroll(item.payroll)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold"
                          >
                            <PenTool className="w-3.5 h-3.5" />
                            TTD
                          </button>
                        </>
                      )}

                      {item.kind === 'berita_acara' && (
                        <>
                          {normalizeSafeDocUrl(item.beritaAcara.berkasUrl) && (
                            <button
                              type="button"
                              onClick={() =>
                                setBaDocPreview({
                                  title: `Berkas Berita Acara — ${item.beritaAcara.kegiatan} (${formatTanggalID(
                                    item.beritaAcara.tanggal
                                  )})`,
                                  url: normalizeSafeDocUrl(item.beritaAcara.berkasUrl)!,
                                  lockPrintLayout: true,
                                })
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#1F2937] hover:bg-slate-50"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Lihat Berkas
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSigningBeritaAcara(item.beritaAcara)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold"
                          >
                            <PenTool className="w-3.5 h-3.5" />
                            Tanda Tangan
                          </button>
                        </>
                      )}

                      {item.kind === 'kinerja' && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowTugasModal(false);
                            if (item.modul === 'kontrol_kerja') {
                              openKontrolKerjaTab();
                            } else {
                              openKinerjaFromAlert(item.modul);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold"
                        >
                          <span>
                            {item.modul === 'kontrol_kerja'
                              ? 'Isi Kontrol Kerja'
                              : item.modul === 'kpi'
                              ? 'Isi KPI'
                              : item.modul === 'program_kerja'
                              ? 'Isi Program Kerja'
                              : 'Isi LPJ'}
                          </span>
                        </button>
                      )}

                      {item.kind === 'kepala_unit_cuti' && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowTugasModal(false);
                            setKepalaUnitSection('cuti');
                            navigateTab('kepala_unit');
                            scrollToTopInstant();
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold"
                        >
                          Proses Persetujuan
                        </button>
                      )}

                      {item.kind === 'penilaian_kpi' && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowTugasModal(false);
                            setKepalaUnitSection('penilaian_kpi');
                            navigateTab('kepala_unit');
                            scrollToTopInstant();
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold"
                        >
                          Nilai KPI
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Slip Gaji Preview Modal */}
      <SlipGajiModal
        payroll={selectedPayrollSlip}
        school={school}
        signature={selectedPayrollSlip ? payrollSigMap.get(selectedPayrollSlip.id) || null : null}
        employeeEmail={staff.email}
        employeePendidikan={staff.pendidikanTerakhir}
        onClose={() => setSelectedPayrollSlip(null)}
      />

      {/* Activity Izin Modal */}
      {izinActivityTarget && (
        <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/50 p-4 short-landscape:p-2 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 short-landscape:py-2.5 flex items-center justify-between gap-2 shrink-0">
              <h3 className="font-bold text-base truncate">Izin Kegiatan: {izinActivityTarget.namaKegiatan}</h3>
              <button
                type="button"
                onClick={() => {
                  setIzinActivityTarget(null);
                  setActivitySaran('');
                  if (returnToTanggalPenting) {
                    setReturnToTanggalPenting(false);
                    setShowTanggalPentingModal(true);
                  }
                }}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitActivityIzin} className="p-5 short-landscape:p-4 space-y-3 text-xs overflow-y-auto">
              <div>
                <label className="block font-bold mb-1">Alasan Tidak Dapat Hadir *</label>
                <textarea
                  rows={3}
                  value={activityIzinReason}
                  onChange={(e) => setActivityIzinReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  required
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Saran / Masukan Kegiatan (Opsional)</label>
                <textarea
                  rows={2}
                  maxLength={600}
                  value={activitySaran}
                  onChange={(e) => setActivitySaran(e.target.value)}
                  placeholder="Tulis saran atau masukan untuk kegiatan ini..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIzinActivityTarget(null);
                    setActivitySaran('');
                    if (returnToTanggalPenting) {
                      setReturnToTanggalPenting(false);
                      setShowTanggalPentingModal(true);
                    }
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold"
                >
                  Kirim Izin
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Activity Saran Modal */}
      {saranActivityTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 short-landscape:p-2 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 short-landscape:py-2.5 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="font-bold text-base truncate">Saran Kegiatan</h3>
                <p className="text-[11px] text-blue-100 truncate">{saranActivityTarget.activity.namaKegiatan}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSaranActivityTarget(null);
                  if (returnToTanggalPenting) {
                    setReturnToTanggalPenting(false);
                    setShowTanggalPentingModal(true);
                  }
                }}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveActivitySaran} className="p-5 short-landscape:p-4 space-y-3 text-xs overflow-y-auto">
              <div>
                <label className="block font-bold mb-1">Saran / Masukan Anda</label>
                <textarea
                  rows={4}
                  maxLength={600}
                  value={saranActivityTarget.saran}
                  onChange={(e) =>
                    setSaranActivityTarget((prev) => (prev ? { ...prev, saran: e.target.value } : null))
                  }
                  placeholder="Tulis saran atau masukan membangun untuk kegiatan ini..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSaranActivityTarget(null);
                    if (returnToTanggalPenting) {
                      setReturnToTanggalPenting(false);
                      setShowTanggalPentingModal(true);
                    }
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold hover:bg-[#062152]"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Saran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Signature Pad for Payroll */}
      <SignaturePadModal
        open={Boolean(signingPayroll)}
        title="Tanda Tangan Penerimaan Mukafaah"
        subtitle={signingPayroll ? `${signingPayroll.periodeLabel} · ${formatRupiah(signingPayroll.totalMukafaah)}` : ''}
        statement={
          signingPayroll
            ? `Saya ${staff.namaLengkap} menyatakan telah menerima mukafaah periode ${signingPayroll.periodeLabel} sebesar ${formatRupiah(signingPayroll.totalMukafaah)} dengan benar dan sah.`
            : undefined
        }
        onClose={() => setSigningPayroll(null)}
        onConfirm={handleConfirmPayrollSignature}
        submitting={submitting}
      />

      {/* Signature Pad for Activity */}
      <SignaturePadModal
        open={Boolean(signingActivity)}
        title="Tanda Tangan Kehadiran Kegiatan"
        subtitle={
          signingActivity
            ? `${signingActivity.namaKegiatan} · ${formatTanggalRentangID(signingActivity.tanggal, signingActivity.tanggalSelesai)}`
            : ''
        }
        noteLabel="Saran / Masukan Kegiatan (Opsional)"
        notePlaceholder="Tulis saran atau masukan Anda untuk kegiatan ini..."
        noteValue={activitySaran}
        onNoteChange={setActivitySaran}
        onClose={() => {
          setSigningActivity(null);
          setActivitySaran('');
          if (returnToTanggalPenting) {
            setReturnToTanggalPenting(false);
            setShowTanggalPentingModal(true);
          }
        }}
        onConfirm={handleConfirmActivitySignature}
        submitting={submitting}
      />

      {/* Standard / Holiday Check Out Confirmation Modal */}
      {showCheckOutConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 short-landscape:p-2 overflow-y-auto"
          onClick={() => !submitting && setShowCheckOutConfirm(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden"
          >
            <div className="bg-rose-600 text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-sm">Konfirmasi Check Out</h3>
              <button type="button" disabled={submitting} onClick={() => setShowCheckOutConfirm(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 short-landscape:p-4 space-y-4 text-xs text-[#1F2937] overflow-y-auto">
              <p className="leading-relaxed">
                Apakah Anda yakin ingin melakukan <strong>Check Out</strong> sekarang pada pukul{' '}
                <strong>{clock.hhmm} WIB</strong>?
                {todayAttendance?.jamCheckIn ? (
                  <>
                    {' '}
                    Waktu Check In Anda hari ini tercatat pukul{' '}
                    <strong>{todayAttendance.jamCheckIn} WIB</strong>.
                  </>
                ) : null}
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowCheckOutConfirm(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setShowCheckOutConfirm(false);
                    void executeCheckOut();
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50"
                >
                  Ya, Check Out
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Force Check Out Confirmation Modal */}
      {showForceCheckOutConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 short-landscape:p-2 overflow-y-auto"
          onClick={() => !submitting && setShowForceCheckOutConfirm(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden"
          >
            <div className="bg-rose-600 text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-sm">Konfirmasi Check Out Paksa</h3>
              <button type="button" disabled={submitting} onClick={() => setShowForceCheckOutConfirm(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = earlyOutReason.trim();
                if (!trimmed) {
                  setFeedback({
                    type: 'err',
                    text: 'Mohon isi alasan pulang cepat terlebih dahulu.',
                  });
                  return;
                }
                setShowForceCheckOutConfirm(false);
                void executeCheckOut(trimmed);
              }}
              className="p-5 short-landscape:p-4 space-y-3 text-xs text-[#1F2937] overflow-y-auto"
            >
              <p className="leading-relaxed">
                Waktu saat ini (<strong>{clock.hhmm} WIB</strong>) masih lebih awal dari jadwal pulang Anda (
                <strong>{todaySchedule?.jamPulang || '15:00'} WIB</strong>). Status pulang akan tercatat sebagai{' '}
                <strong>Pulang Cepat</strong>.
              </p>
              <div>
                <label className="block font-bold text-sm text-[#1F2937] mb-1.5">
                  Alasan Pulang Cepat *
                </label>
                <textarea
                  rows={3}
                  required
                  value={earlyOutReason}
                  onChange={(e) => setEarlyOutReason(e.target.value)}
                  placeholder="Contoh: Ada keperluan keluarga mendesak, kondisi kurang sehat, tugas luar..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-rose-500/25 focus:border-rose-600"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowForceCheckOutConfirm(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || !earlyOutReason.trim()}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50"
                >
                  Ya, Check Out Paksa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Late Check In (past scheduled jamMasuk) Reason Modal */}
      {showLateCheckInModal && (() => {
        const modalSchedMin = parseJamToMinutes(todaySchedule?.jamMasuk);
        const modalNowMin = parseJamToMinutes(clock.hhmm);
        const modalLateMin =
          modalSchedMin !== null && modalNowMin !== null ? Math.max(0, modalNowMin - modalSchedMin) : 0;
        const isWithinGrace = modalLateMin > 0 && modalLateMin <= ATTENDANCE_LATE_TOLERANCE_MINUTES;
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 short-landscape:p-2 overflow-y-auto"
            onClick={() => !submitting && setShowLateCheckInModal(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden"
            >
              <div className="bg-amber-600 text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-100" />
                  <h3 className="font-bold text-sm">Konfirmasi Check In Melewati Jadwal</h3>
                </div>
                <button type="button" disabled={submitting} onClick={() => setShowLateCheckInModal(false)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = lateReason.trim();
                  if (!trimmed) {
                    setFeedback({
                      type: 'err',
                      text: 'Mohon isi alasan terlambat terlebih dahulu.',
                    });
                    return;
                  }
                  setShowLateCheckInModal(false);
                  void executeCheckIn(undefined, trimmed);
                }}
                className="p-5 short-landscape:p-4 space-y-3 text-xs text-[#1F2937] overflow-y-auto"
              >
                <div
                  className={`p-3 rounded-xl border leading-relaxed ${
                    isWithinGrace
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                  }`}
                >
                  Jadwal masuk Anda pukul <strong>{todaySchedule?.jamMasuk || '-'} WIB</strong>, sedangkan waktu saat ini{' '}
                  <strong>{clock.hhmm} WIB</strong>
                  {modalLateMin > 0 ? ` (lewat ${modalLateMin} menit)` : ''}.{' '}
                  {isWithinGrace
                    ? `Karena masih dalam toleransi ${ATTENDANCE_LATE_TOLERANCE_MINUTES} menit, di rekap absensi tetap terhitung Tepat Waktu (hijau), namun mohon isi alasan keterlambatan Anda.`
                    : `Karena melewati toleransi ${ATTENDANCE_LATE_TOLERANCE_MINUTES} menit, di rekap absensi terhitung Terlambat. Mohon isi alasan keterlambatan Anda.`}
                </div>
                <div>
                  <label className="block font-bold text-sm text-[#1F2937] mb-1.5">
                    Alasan Terlambat *
                  </label>
                <textarea
                  rows={3}
                  required
                  value={lateReason}
                  onChange={(e) => setLateReason(e.target.value)}
                  placeholder="Contoh: Macet di perjalanan, kendala kendaraan, keperluan keluarga mendadak..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/25 focus:border-amber-600"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowLateCheckInModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || !lateReason.trim()}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold disabled:opacity-50"
                >
                  Lanjutkan Check In
                </button>
              </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Holiday Check In Reason Modal */}
      {showHolidayCheckInModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 short-landscape:p-2 overflow-y-auto"
          onClick={() => !submitting && setShowHolidayCheckInModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden"
          >
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-200" />
                <h3 className="font-bold text-sm">Check In Hari Libur</h3>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowHolidayCheckInModal(false)}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = holidayReason.trim();
                if (!trimmed) {
                  setFeedback({
                    type: 'err',
                    text: 'Silakan isi alasan mengapa Anda masuk pada hari libur terlebih dahulu.',
                  });
                  return;
                }
                setShowHolidayCheckInModal(false);
                void executeCheckIn(trimmed);
              }}
              className="p-5 short-landscape:p-4 space-y-3 text-xs text-[#1F2937] overflow-y-auto"
            >
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900">
                {todayHolidayTanggalPenting ? (
                  <>
                    Hari ini ditetapkan sebagai <strong>hari libur ({todayHolidayTanggalPenting.namaKegiatan})</strong>. Silakan lengkapi keterangan di bawah ini sebelum melakukan Check In.
                  </>
                ) : (
                  <>
                    Hari ini terdaftar sebagai <strong>jadwal libur</strong> Anda. Silakan lengkapi keterangan di bawah ini sebelum melakukan Check In.
                  </>
                )}
              </div>
              <div>
                <label className="block font-bold text-sm text-[#1F2937] mb-1.5">
                  Kenapa anda hari ini masuk ? *
                </label>
                <textarea
                  rows={3}
                  required
                  value={holidayReason}
                  onChange={(e) => setHolidayReason(e.target.value)}
                  placeholder="Contoh: Lembur persiapan akreditasi, piket acara lembaga, menggantikan rekan..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#093275]/25 focus:border-[#093275]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowHolidayCheckInModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || !holidayReason.trim()}
                  className="px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold disabled:opacity-50"
                >
                  Lanjutkan Check In
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Signature Pad for Berita Acara */}
      <SignaturePadModal
        open={Boolean(signingBeritaAcara)}
        title="Tanda Tangan Berita Acara"
        subtitle={
          signingBeritaAcara
            ? `${signingBeritaAcara.kegiatan} · ${formatTanggalID(signingBeritaAcara.tanggal)}`
            : ''
        }
        statement={
          signingBeritaAcara
            ? `Saya ${staff.namaLengkap} menyatakan telah membaca dan menandatangani Berita Acara "${signingBeritaAcara.kegiatan}" tertanggal ${formatTanggalID(signingBeritaAcara.tanggal)}.`
            : undefined
        }
        onClose={() => setSigningBeritaAcara(null)}
        onConfirm={handleConfirmBeritaAcaraSignature}
        submitting={submitting}
      />

      {/* Berita Acara & Lampiran Dokumentasi Modal */}
      <DokumentasiModal doc={baDocPreview} onClose={() => setBaDocPreview(null)} />

      {/* Formal Surat Izin / Cuti Preview Modal */}
      <SuratPerizinanModal
        target={viewingPermitForm?.target ?? null}
        school={school}
        directory={directory}
        currentStaff={staff}
        canDownload={viewingPermitForm?.canDownload ?? true}
        onClose={() => setViewingPermitForm(null)}
      />

      {/* Activity Photo Preview Modal */}
      {previewActivityPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 short-landscape:p-2 overflow-y-auto"
          onClick={() => {
            setPreviewActivityPhoto(null);
            if (returnToTanggalPenting) {
              setReturnToTanggalPenting(false);
              setShowTanggalPentingModal(true);
            }
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl p-4 max-w-lg w-full max-h-[92dvh] flex flex-col space-y-3 shadow-xl overflow-hidden"
          >
            <div className="flex justify-between items-center gap-2 shrink-0">
              <strong className="text-sm text-[#1F2937] truncate">{previewActivityPhoto.title}</strong>
              <button
                type="button"
                onClick={() => {
                  setPreviewActivityPhoto(null);
                  if (returnToTanggalPenting) {
                    setReturnToTanggalPenting(false);
                    setShowTanggalPentingModal(true);
                  }
                }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewActivityPhoto.url}
              alt={previewActivityPhoto.title}
              referrerPolicy="no-referrer"
              className="w-full max-h-[70dvh] object-contain rounded-xl border border-slate-200 bg-slate-50"
            />
          </div>
        </div>
      )}

      {/* Activity Participants & Signatures Modal (Employee View) */}
      {inspectActivity && (() => {
        const targetIdSet = new Set(inspectActivity.targetStaffIds || []);
        const targetUidSet = new Set(inspectActivity.targetStaffUids || []);
        const targetStaffObjs = directory
          .filter((s) => targetIdSet.has(s.id) || (s.uid && targetUidSet.has(s.uid)))
          .sort((a, b) => a.namaLengkap.localeCompare(b.namaLengkap, 'id'));
        const ttdCount = targetStaffObjs.filter((s) =>
          inspectActivityActions.some((a) => (a.staffId === s.id || (s.uid && a.staffUid === s.uid)) && a.tipeAksi === 'TTD')
        ).length;
        const izinCount = targetStaffObjs.filter((s) =>
          inspectActivityActions.some((a) => (a.staffId === s.id || (s.uid && a.staffUid === s.uid)) && a.tipeAksi === 'IZIN')
        ).length;
        const belumCount = Math.max(0, targetStaffObjs.length - ttdCount - izinCount);
        const searchQ = inspectActivitySearch.trim().toLowerCase();
        const filteredParticipants = searchQ
          ? targetStaffObjs.filter(
              (s) =>
                s.namaLengkap.toLowerCase().includes(searchQ) ||
                String(s.jabatan || '').toLowerCase().includes(searchQ) ||
                String(s.jenisPegawai || '').toLowerCase().includes(searchQ)
            )
          : targetStaffObjs;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 overflow-y-auto"
            onClick={() => {
              setInspectActivity(null);
              setInspectActivitySearch('');
              setInspectActivityError(null);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-2xl w-full max-h-[90dvh] flex flex-col overflow-hidden shadow-xl border border-slate-200"
            >
              <div className="px-4 py-3.5 bg-[#093275] text-white flex items-start justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h3 className="font-bold text-sm sm:text-base truncate">
                    Peserta &amp; TTD — {inspectActivity.namaKegiatan}
                  </h3>
                  <p className="text-[11px] text-blue-100 tabular-nums mt-0.5">
                    {formatTanggalRentangHariID(inspectActivity.tanggal, inspectActivity.tanggalSelesai)} ·{' '}
                    {inspectActivity.jamMulai}–{inspectActivity.jamSelesai} WIB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInspectActivity(null);
                    setInspectActivitySearch('');
                    setInspectActivityError(null);
                  }}
                  className="p-1 rounded-lg hover:bg-white/15 shrink-0"
                  aria-label="Tutup"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 space-y-3 overflow-y-auto flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-[#1F2937] font-semibold">
                    Peserta: {targetStaffObjs.length}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold">
                    TTD: {ttdCount}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[#093275] font-bold">
                    Izin: {izinCount}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-600 font-bold">
                    Belum: {belumCount}
                  </span>
                </div>

                {targetStaffObjs.length > 5 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={inspectActivitySearch}
                      onChange={(e) => setInspectActivitySearch(e.target.value)}
                      placeholder="Cari nama atau jabatan peserta..."
                      className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                )}

                {inspectActivityLoading ? (
                  <div className="py-10 text-center text-xs text-[#6B7280]">Memuat daftar peserta &amp; TTD...</div>
                ) : inspectActivityError ? (
                  <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                    {inspectActivityError}
                  </div>
                ) : filteredParticipants.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#6B7280]">
                    {targetStaffObjs.length === 0
                      ? 'Belum ada data peserta pada kegiatan ini.'
                      : 'Tidak ada peserta yang cocok dengan pencarian.'}
                  </div>
                ) : (
                  <div className="space-y-2 text-xs">
                    {filteredParticipants.map((s, idx) => {
                      const act = inspectActivityActions.find(
                        (a) => a.staffId === s.id || (s.uid && a.staffUid === s.uid)
                      );
                      const status = act ? act.tipeAksi : 'BELUM';
                      const sigUrl =
                        act?.tipeAksi === 'TTD' ? act.signatureDataUrl || act.signatureStoragePath || '' : '';
                      return (
                        <div
                          key={s.id}
                          className="p-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="font-bold text-[#1F2937]">
                              {idx + 1}. {s.namaLengkap}
                            </p>
                            <p className="text-[11px] text-[#6B7280]">
                              {s.jabatan || s.jenisPegawai}
                              {act?.actedAt ? ` · ${act.actedAt}` : ''}
                              {act?.alasanIzin ? ` · Alasan: ${act.alasanIzin}` : ''}
                            </p>
                            {act?.saran && (
                              <p className="text-[11px] text-[#374151] bg-blue-50/70 border border-blue-200 rounded-lg px-2.5 py-1.5 mt-1 whitespace-pre-line break-words">
                                <strong className="text-[#093275]">Saran: </strong>
                                {act.saran}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(status)}`}>
                              {status}
                            </span>
                            {sigUrl ? (
                              <button
                                type="button"
                                onClick={() => setInspectActivitySigUrl(sigUrl)}
                                title="Perbesar tanda tangan"
                                className="bg-white border border-slate-200 rounded-lg p-1 hover:ring-2 hover:ring-[#093275]"
                              >
                                <img
                                  src={sigUrl}
                                  alt={`TTD ${s.namaLengkap}`}
                                  referrerPolicy="no-referrer"
                                  className="h-10 w-24 object-contain"
                                />
                              </button>
                            ) : (
                              <span className="text-[11px] text-[#6B7280] w-24 text-center">
                                {status === 'IZIN' ? 'Izin' : 'Belum TTD'}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {inspectActivitySigUrl && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setInspectActivitySigUrl(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl p-4 max-w-sm w-full space-y-3 shadow-xl border border-slate-200"
          >
            <div className="flex justify-between items-center">
              <strong className="text-sm text-[#1F2937]">Gambar Tanda Tangan</strong>
              <button type="button" onClick={() => setInspectActivitySigUrl(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={inspectActivitySigUrl}
              alt="Tanda tangan"
              referrerPolicy="no-referrer"
              className="w-full border border-slate-200 rounded-xl bg-white"
            />
          </div>
        </div>
      )}

      {/* Visi & Misi Modal */}
      {showVisiMisiModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          onClick={() => setShowVisiMisiModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-[28px] shadow-xl border border-slate-200 w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden animate-modal-rise"
          >
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Compass className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-bold text-base leading-tight truncate">Visi &amp; Misi</h3>
                  <p className="text-[11px] text-blue-100/90 truncate">
                    {school.namaSekolah || "Ma'had An-Nama'"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowVisiMisiModal(false)}
                aria-label="Tutup Visi & Misi"
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="rounded-2xl bg-blue-50/70 border border-blue-200 p-4 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#093275]">Visi</p>
                {school.visi && school.visi.trim() ? (
                  <p className="text-sm font-semibold text-[#111827] leading-relaxed whitespace-pre-line">
                    {school.visi}
                  </p>
                ) : (
                  <p className="text-sm font-semibold text-[#111827] leading-relaxed">
                    Kokoh Aqidahnya, Tepat Ibadahnya, Mulia Akhlaknya.
                  </p>
                )}
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#093275]">Misi</p>
                {school.misi && school.misi.trim() ? (
                  <ul className="space-y-2">
                    {school.misi
                      .split(/\r?\n/)
                      .map((line) => line.trim())
                      .filter(Boolean)
                      .map((line, idx) => (
                        <li key={idx} className="flex items-start gap-2.5 text-xs text-[#1F2937] leading-relaxed">
                          <span className="w-5 h-5 rounded-full bg-[#093275] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            {idx + 1}
                          </span>
                          <span>{line.replace(/^\d+[\.\)]\s*/, '')}</span>
                        </li>
                      ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#6B7280] leading-relaxed">
                    Rincian misi resmi lembaga belum diatur oleh Administrator. Silakan hubungi Admin untuk memperbarui data Visi &amp; Misi di menu Master Data → Sekolah &amp; WA.
                  </p>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70">
              <button
                type="button"
                onClick={() => setShowVisiMisiModal(false)}
                className="w-full py-2.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      <ChangePasswordModal
        open={showChangePwd}
        staff={staff}
        forced={Boolean(staff.mustChangePassword)}
        onClose={() => setShowChangePwd(false)}
        onSuccess={async () => {
          setShowChangePwd(false);
          await onRefreshProfile();
          setFeedback({ type: 'ok', text: 'Password berhasil diperbarui.' });
        }}
      />
    </div>
  );
};

export const EmployeeDashboard: React.FC<EmployeeDashboardProps> = (props) => (
  <BackNavigationProvider>
    <EmployeeDashboardContent {...props} />
  </BackNavigationProvider>
);
