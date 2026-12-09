import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity as ActivityIcon,
  ArrowLeft,
  Award,
  BarChart3,
  Bell,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Database,
  DollarSign,
  LayoutGrid,
  LogOut,
  PenTool,
  ShieldAlert,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  getDashboardSummary,
  getWhatsAppSettings,
  listAllActivities,
  listAllActivityActions,
  listAllAttendance,
  listAllCuti,
  listAllIzin,
  listAllJournals,
  listAllPayrolls,
  listAllPayrollSignatures,
  listAllStaff,
  listGeofences,
  type DashboardSummaryResponse,
} from '../lib/apiService';
import { formatTanggalRentangID, getJakartaDateParts } from '../lib/utils';
import type {
  Activity,
  ActivityAction,
  AttendanceRecord,
  CutiRequest,
  GeofenceLocation,
  IzinRequest,
  PayrollRecord,
  PayrollSignature,
  SchoolSettings,
  StaffProfile,
  TeachingJournal,
  WhatsAppSettings,
} from '../types/app';
import { AdminKegiatan } from './admin/AdminKegiatan';
import { AdminKontrolNotif } from './admin/AdminKontrolNotif';
import { AdminMasterData } from './admin/AdminMasterData';
import { AdminPenggajian } from './admin/AdminPenggajian';
import { AdminRekapAbsensi } from './admin/AdminRekapAbsensi';
import { AdminResumeAbsensi } from './admin/AdminResumeAbsensi';
import { AdminStatusHarian } from './admin/AdminStatusHarian';
import { AdminTambahPegawai } from './admin/AdminTambahPegawai';
import { AdminTtdGaji } from './admin/AdminTtdGaji';
import { KinerjaAdminView, type KinerjaAdminSubtab } from './kinerja/KinerjaAdminView';
import { PWAInstallButton } from './PWAInstallButton';
import { PushNotificationButton } from './PushNotificationButton';
import {
  BackNavigationProvider,
  useBackNavigationContext,
  useDashboardBackNavigation,
  useRegisterBackOverlay,
} from '../hooks/useDashboardBackNavigation';

export type AdminMenu =
  | 'status_harian'
  | 'pegawai'
  | 'rekap_absensi'
  | 'resume_absensi'
  | 'penggajian'
  | 'ttd_gaji'
  | 'kegiatan'
  | 'kinerja'
  | 'kontrol_notif'
  | 'master_data';

interface AdminDashboardProps {
  adminStaff: StaffProfile;
  school: SchoolSettings;
  onRefreshSchool: () => Promise<void>;
  onSwitchToEmployeeView?: (targetStaff?: StaffProfile) => void;
  onLogout: () => Promise<void>;
}

const AdminDashboardContent: React.FC<AdminDashboardProps> = ({
  adminStaff,
  school,
  onRefreshSchool,
  onSwitchToEmployeeView,
  onLogout,
}) => {
  const [menu, setMenu] = useState<AdminMenu>('status_harian');
  const [menuHistory, setMenuHistory] = useState<AdminMenu[]>([]);
  const [kinerjaInitialSubtab, setKinerjaInitialSubtab] = useState<KinerjaAdminSubtab>('akses_periode');
  const [kegiatanInitialTab, setKegiatanInitialTab] = useState<'kegiatan' | 'tanggal_penting'>('kegiatan');
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const { overlayCount, closeAllOverlays, setDashboardHandler, setStepBackHandler, goBack } =
    useBackNavigationContext();
  useRegisterBackOverlay(showMoreMenu, () => setShowMoreMenu(false));
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [geofences, setGeofences] = useState<GeofenceLocation[]>([]);
  const [attendanceList, setAttendanceList] = useState<AttendanceRecord[]>([]);
  const [izinList, setIzinList] = useState<IzinRequest[]>([]);
  const [cutiList, setCutiList] = useState<CutiRequest[]>([]);
  const [payrollList, setPayrollList] = useState<PayrollRecord[]>([]);
  const [signatures, setSignatures] = useState<PayrollSignature[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [activityActions, setActivityActions] = useState<ActivityAction[]>([]);
  const [journals, setJournals] = useState<TeachingJournal[]>([]);
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummaryResponse | null>(null);
  const [waSettings, setWaSettings] = useState<WhatsAppSettings>({
    id: 'whatsapp',
    waEnabled: true,
    waAdminPhone: '',
    waNotifyCuti: true,
    waNotifyIzin: true,
    waNotifyApproval: true,
  });

  const now = getJakartaDateParts();

  const handleFeedback = useCallback((type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 6000);
  }, []);

  const menuRef = useRef<AdminMenu>(menu);
  menuRef.current = menu;
  const menuHistoryRef = useRef<AdminMenu[]>(menuHistory);
  menuHistoryRef.current = menuHistory;

  const navigateMenu = useCallback((nextMenu: AdminMenu) => {
    const prev = menuRef.current;
    if (nextMenu === 'status_harian') {
      setMenuHistory([]);
    } else if (prev !== nextMenu) {
      setMenuHistory((hist) => (hist[hist.length - 1] === prev ? hist : [...hist, prev].slice(-12)));
    }
    setMenu(nextMenu);
  }, []);

  const stepBackToPreviousMenu = useCallback(() => {
    const hist = menuHistoryRef.current;
    const prevMenu = hist.length > 0 ? hist[hist.length - 1] : 'status_harian';
    setMenuHistory(hist.slice(0, -1));
    setMenu(prevMenu);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const isAtDashboard = menu === 'status_harian' && overlayCount === 0;
  const goToDashboard = useCallback(() => {
    closeAllOverlays();
    setMenuHistory([]);
    setMenu('status_harian');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [closeAllOverlays]);

  useEffect(() => {
    setDashboardHandler(goToDashboard);
    setStepBackHandler(stepBackToPreviousMenu);
  }, [setDashboardHandler, goToDashboard, setStepBackHandler, stepBackToPreviousMenu]);

  useDashboardBackNavigation({
    isAtDashboard,
    onStepBack: stepBackToPreviousMenu,
    onReturnToDashboard: goToDashboard,
  });

  const navigateFromPushMenu = useCallback((rawMenu: string) => {
    const key = String(rawMenu || '').trim().toLowerCase();
    if (!key) return;
    closeAllOverlays();
    if (key === 'pegawai') {
      navigateMenu('pegawai');
    } else if (key === 'payroll' || key === 'penggajian') {
      navigateMenu('penggajian');
    } else if (key === 'kegiatan') {
      setKegiatanInitialTab('kegiatan');
      navigateMenu('kegiatan');
    } else if (key === 'kinerja') {
      navigateMenu('kinerja');
    } else if (key === 'tanggal_penting') {
      setKegiatanInitialTab('tanggal_penting');
      navigateMenu('kegiatan');
    } else if (key === 'kontrol_notif') {
      navigateMenu('kontrol_notif');
    } else {
      navigateMenu('status_harian');
    }
  }, [closeAllOverlays, navigateMenu]);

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

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        staffRes,
        geoRes,
        attRes,
        izinRes,
        cutiRes,
        payRes,
        sigRes,
        actRes,
        actActRes,
        jurRes,
        waRes,
        dashRes,
      ] = await Promise.all([
        listAllStaff(),
        listGeofences(),
        listAllAttendance(),
        listAllIzin(),
        listAllCuti(),
        listAllPayrolls(),
        listAllPayrollSignatures(),
        listAllActivities(),
        listAllActivityActions(),
        listAllJournals(),
        getWhatsAppSettings(),
        getDashboardSummary().catch(() => null),
      ]);

      setStaffList(staffRes);
      setGeofences(geoRes);
      setAttendanceList(attRes);
      setIzinList(izinRes);
      setCutiList(cutiRes);
      setPayrollList(payRes);
      setSignatures(sigRes);
      setActivities(actRes);
      setActivityActions(actActRes);
      setJournals(jurRes);
      setWaSettings(waRes);
      setDashboardSummary(dashRes);
      await onRefreshSchool();
    } catch (err) {
      handleFeedback('err', err instanceof Error ? err.message : 'Gagal memuat data admin.');
    } finally {
      setLoading(false);
    }
  }, [handleFeedback, onRefreshSchool]);

  useEffect(() => {
    void loadAllData();
  }, [loadAllData]);

  const pendingCounts = useMemo(() => {
    const pendingIzin = izinList.filter((i) => i.status === 'MENUNGGU').length;
    const pendingCuti = cutiList.filter(
      (c) => c.statusKepalaUnit === 'DISETUJUI' && c.statusAdmin === 'MENUNGGU'
    ).length;
    const pendingAkun = staffList.filter((s) => s.statusAkun === 'Pending').length;
    const pendingKinerja = dashboardSummary?.adminStats
      ? dashboardSummary.adminStats.pendingProgramCount +
        dashboardSummary.adminStats.pendingLpjCount +
        dashboardSummary.adminStats.pendingRabCount
      : 0;
    return {
      izinCuti: pendingIzin + pendingCuti,
      akun: pendingAkun,
      kinerja: pendingKinerja,
    };
  }, [izinList, cutiList, staffList, dashboardSummary]);

  const handleLogout = async () => {
    await onLogout();
  };

  type NavItemDef = {
    key: AdminMenu;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  };

  const navGroups: { title: string; items: NavItemDef[] }[] = [
    {
      title: 'Pemantauan & Absensi',
      items: [
        { key: 'status_harian', label: 'Status Harian', shortLabel: 'Harian', icon: ClipboardCheck, badge: pendingCounts.izinCuti },
        { key: 'rekap_absensi', label: 'Rekap Absensi', shortLabel: 'Absensi', icon: CalendarDays },
        { key: 'resume_absensi', label: 'Resume Absensi', shortLabel: 'Resume', icon: BarChart3 },
      ],
    },
    {
      title: 'Pegawai & Keuangan',
      items: [
        { key: 'pegawai', label: 'Pegawai', shortLabel: 'Pegawai', icon: Users, badge: pendingCounts.akun },
        { key: 'penggajian', label: 'Penggajian', shortLabel: 'Gaji', icon: DollarSign },
        { key: 'ttd_gaji', label: 'TTD Gaji', shortLabel: 'TTD Gaji', icon: PenTool },
      ],
    },
    {
      title: 'Agenda, Kinerja & Sistem',
      items: [
        { key: 'kegiatan', label: 'Kegiatan', shortLabel: 'Kegiatan', icon: ActivityIcon },
        { key: 'kinerja', label: 'Kinerja', shortLabel: 'Kinerja', icon: Award, badge: pendingCounts.kinerja },
        { key: 'kontrol_notif', label: 'Kontrol Notif', shortLabel: 'Notif', icon: Bell },
        { key: 'master_data', label: 'Master Data', shortLabel: 'Master', icon: Database },
      ],
    },
  ];

  const navItems: NavItemDef[] = navGroups.flatMap((g) => g.items);

  const primaryMobileKeys: AdminMenu[] = ['status_harian', 'pegawai', 'rekap_absensi', 'kinerja'];
  const primaryMobileItems = primaryMobileKeys
    .map((key) => navItems.find((item) => item.key === key))
    .filter((item): item is NavItemDef => Boolean(item));
  const secondaryMobileItems = navItems.filter((item) => !primaryMobileKeys.includes(item.key));

  const openAdminMenu = (key: AdminMenu) => {
    setShowMoreMenu(false);
    if (key === 'kegiatan') {
      setKegiatanInitialTab('kegiatan');
    }
    navigateMenu(key);
  };

  return (
    <div className="min-h-screen bg-app-pattern flex flex-col pb-24 md:pb-8 print:bg-white print:pb-0">
      {/* Top Corporate Brand Header matching theme */}
      <header className="print:hidden bg-gradient-to-br from-[#0B3B82] via-[#093275] to-[#062152] text-white shadow-[0_8px_24px_rgba(6,33,82,0.3)] sticky top-0 z-30 rounded-b-[20px] md:rounded-none">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center overflow-hidden shrink-0">
              {school.logoHeaderUrl ? (
                <img
                  src={school.logoHeaderUrl}
                  alt={school.namaSekolah}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain bg-white p-0.5"
                />
              ) : (
                <img
                  src="/pwa-192x192.png"
                  alt="PegawaiMAN"
                  className="w-full h-full object-cover"
                />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight truncate">
                PegawaiMAN · Panel Administrator
              </div>
              <div className="text-[11px] text-blue-100 truncate">
                {school.namaSekolah} · {now.formattedDate} (WIB)
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PushNotificationButton staffId={adminStaff.id} variant="header" onFeedback={handleFeedback} />
            <PWAInstallButton variant="header" />
            {onSwitchToEmployeeView && (
              <button
                type="button"
                onClick={() => onSwitchToEmployeeView()}
                className="hidden sm:inline-flex px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Mode Pegawai</span>
              </button>
            )}
            <div className="hidden md:block text-right px-2">
              <div className="text-xs font-semibold leading-tight">{adminStaff.namaLengkap}</div>
              <div className="text-[10px] text-blue-200">Administrator</div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="hidden sm:inline-flex px-3 py-1.5 rounded-xl bg-red-600/90 hover:bg-red-700 text-white text-xs font-semibold items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Desktop Left Sidebar + Main Content Shell */}
      <div className="max-w-7xl w-full mx-auto px-4 py-4 flex items-start gap-5 flex-1 print:max-w-none print:p-0 print:block">
        <aside className="print:hidden hidden md:flex flex-col w-64 shrink-0 bg-white rounded-2xl border border-slate-200 shadow-sm p-3 sticky top-20 space-y-4">
          {navGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              <p className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = menu === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => openAdminMenu(item.key)}
                      className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#093275] text-white shadow-sm'
                          : 'text-[#1F2937] hover:bg-slate-100 hover:text-[#093275]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#093275]'}`} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none tabular-nums shrink-0 ${
                            active ? 'bg-red-500 text-white' : 'bg-red-600 text-white'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 space-y-4 print:w-full print:p-0">
        {feedback && (
          <div
            className={`print:hidden p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {menu !== 'status_harian' && (() => {
          const prevMenu = menuHistory.length > 0 ? menuHistory[menuHistory.length - 1] : 'status_harian';
          return (
            <div className="print:hidden flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={goBack}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-blue-50 text-[#093275] border border-slate-200 shadow-sm text-xs font-bold transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{prevMenu !== 'status_harian' ? 'Kembali' : 'Kembali ke Dashboard'}</span>
              </button>
              <span className="text-[11px] font-semibold text-white bg-[#062152]/75 px-3 py-1 rounded-xl">
                {navItems.find((n) => n.key === menu)?.label || ''}
              </span>
            </div>
          );
        })()}

        {menu === 'status_harian' && (
          <div className="space-y-4">
            <PushNotificationButton staffId={adminStaff.id} variant="banner" onFeedback={handleFeedback} />
            {dashboardSummary?.adminStats && (
              <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#1F2937]">Ringkasan Kinerja &amp; Tanggal Penting</h2>
                    <p className="text-[11px] text-[#6B7280]">
                      Pemantauan KPI, Kontrol Kerja, pengajuan Program Kerja/LPJ/RAB, dan agenda terdekat
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setKegiatanInitialTab('tanggal_penting');
                      navigateMenu('kegiatan');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-[#093275] hover:bg-blue-50"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Kelola Tanggal Penting
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[11px] text-[#6B7280] block">Pegawai Aktif</span>
                    <strong className="text-lg font-extrabold text-[#1F2937] font-mono-tabular">
                      {dashboardSummary.adminStats.activeStaffCount}
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setKinerjaInitialSubtab('kpi');
                      navigateMenu('kinerja');
                    }}
                    className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-left hover:border-amber-400"
                  >
                    <span className="text-[11px] text-amber-800 block">Belum Isi KPI</span>
                    <strong className="text-lg font-extrabold text-amber-900 font-mono-tabular">
                      {dashboardSummary.adminStats.unfilledKpiStaffCount}
                    </strong>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setKinerjaInitialSubtab('kontrol_kerja');
                      navigateMenu('kinerja');
                    }}
                    className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-left hover:border-emerald-400"
                  >
                    <span className="text-[11px] text-emerald-800 block">Kontrol Kerja Hari Ini</span>
                    <strong className="text-lg font-extrabold text-emerald-900 font-mono-tabular">
                      {dashboardSummary.adminStats.kontrolCompletedToday}/
                      {dashboardSummary.adminStats.kontrolTotalAssignedToday}
                    </strong>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setKinerjaInitialSubtab('program_kerja');
                      navigateMenu('kinerja');
                    }}
                    className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-left hover:border-[#093275]"
                  >
                    <span className="text-[11px] text-[#093275] block">Proker Menunggu</span>
                    <strong className="text-lg font-extrabold text-[#093275] font-mono-tabular">
                      {dashboardSummary.adminStats.pendingProgramCount}
                    </strong>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setKinerjaInitialSubtab('lpj');
                      navigateMenu('kinerja');
                    }}
                    className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-left hover:border-[#093275]"
                  >
                    <span className="text-[11px] text-[#093275] block">LPJ Menunggu</span>
                    <strong className="text-lg font-extrabold text-[#093275] font-mono-tabular">
                      {dashboardSummary.adminStats.pendingLpjCount}
                    </strong>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setKinerjaInitialSubtab('rab');
                      navigateMenu('kinerja');
                    }}
                    className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-left hover:border-[#093275]"
                  >
                    <span className="text-[11px] text-[#093275] block">RAB Menunggu</span>
                    <strong className="text-lg font-extrabold text-[#093275] font-mono-tabular">
                      {dashboardSummary.adminStats.pendingRabCount}
                    </strong>
                  </button>
                </div>

                {dashboardSummary.tanggalPenting.length > 0 && (
                  <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-bold text-[#093275]">Tanggal Penting Terdekat:</span>
                    {dashboardSummary.tanggalPenting.slice(0, 3).map((tp) => (
                      <span key={tp.id} className="px-2.5 py-1 rounded-lg bg-slate-100 text-[#1F2937]">
                        <strong>{tp.namaKegiatan}</strong> ({formatTanggalRentangID(tp.tanggalMulai, tp.tanggalSelesai)})
                      </span>
                    ))}
                  </div>
                )}
              </section>
            )}

            <AdminStatusHarian
              staffList={staffList}
              attendanceList={attendanceList}
              izinList={izinList}
              cutiList={cutiList}
              payrollList={payrollList}
              activities={activities}
              activityActions={activityActions}
              signatures={signatures}
              journals={journals}
              loading={loading}
              onRefresh={loadAllData}
              onFeedback={handleFeedback}
            />
          </div>
        )}

        {menu === 'pegawai' && (
          <AdminTambahPegawai
            schoolName={school.namaSekolah}
            staffList={staffList}
            geofences={geofences}
            attendanceList={attendanceList}
            payrollList={payrollList}
            izinList={izinList}
            cutiList={cutiList}
            onOpenEmployeeView={onSwitchToEmployeeView}
            onRefresh={loadAllData}
            onFeedback={handleFeedback}
          />
        )}

        {menu === 'rekap_absensi' && (
          <AdminRekapAbsensi
            schoolName={school.namaSekolah}
            staffList={staffList}
            attendanceList={attendanceList}
            izinList={izinList}
            cutiList={cutiList}
            onRefresh={loadAllData}
            loading={loading}
          />
        )}

        {menu === 'resume_absensi' && (
          <AdminResumeAbsensi
            schoolName={school.namaSekolah}
            staffList={staffList}
            attendanceList={attendanceList}
            izinList={izinList}
            cutiList={cutiList}
            onFeedback={handleFeedback}
          />
        )}

        {menu === 'penggajian' && (
          <AdminPenggajian
            schoolName={school.namaSekolah}
            staffList={staffList}
            attendanceList={attendanceList}
            payrollList={payrollList}
            onRefresh={loadAllData}
            onFeedback={handleFeedback}
          />
        )}

        {menu === 'ttd_gaji' && (
          <AdminTtdGaji
            school={school}
            staffList={staffList}
            payrollList={payrollList}
            signatures={signatures}
          />
        )}

        {menu === 'kegiatan' && (
          <AdminKegiatan
            schoolName={school.namaSekolah}
            staffList={staffList}
            activities={activities}
            activityActions={activityActions}
            initialTab={kegiatanInitialTab}
            onRefresh={loadAllData}
            onFeedback={handleFeedback}
          />
        )}

        {menu === 'kinerja' && (
          <KinerjaAdminView
            adminStaff={adminStaff}
            schoolName={school.namaSekolah}
            staffList={staffList}
            journals={journals}
            initialSubtab={kinerjaInitialSubtab}
            onFeedback={handleFeedback}
          />
        )}

        {menu === 'kontrol_notif' && (
          <AdminKontrolNotif staffList={staffList} onFeedback={handleFeedback} />
        )}

        {menu === 'master_data' && (
          <AdminMasterData
            school={school}
            waSettings={waSettings}
            staffList={staffList}
            geofences={geofences}
            onRefresh={loadAllData}
            onFeedback={handleFeedback}
          />
        )}
        </main>
      </div>

      {/* Grouped 5-Slot Mobile Bottom Navigation Bar */}
      {(() => {
        const isSecondaryActive = secondaryMobileItems.some((item) => item.key === menu);
        const isMoreActive = showMoreMenu || isSecondaryActive;
        const secondaryBadgeCount = secondaryMobileItems.reduce((acc, item) => acc + (item.badge || 0), 0);

        return (
          <nav className="print:hidden md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#093275] text-white border-t border-[#062152] shadow-[0_-4px_20px_rgba(0,0,0,0.22)]">
            <div className="grid grid-cols-5 items-center h-16 px-1.5 py-1 gap-1">
              {primaryMobileItems.map((item) => {
                const Icon = item.icon;
                const active = !showMoreMenu && menu === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => openAdminMenu(item.key)}
                    className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                      active ? 'bg-[#062152] text-white shadow-inner' : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <div className="relative">
                      <Icon className="w-5 h-5" />
                      {item.badge !== undefined && item.badge > 0 && (
                        <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center shadow tabular-nums">
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-semibold truncate max-w-full">{item.shortLabel}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setShowMoreMenu((prev) => !prev)}
                className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                  isMoreActive
                    ? 'bg-[#062152] text-white shadow-inner'
                    : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                }`}
              >
                <div className="relative">
                  <LayoutGrid className="w-5 h-5" />
                  {secondaryBadgeCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center shadow tabular-nums">
                      {secondaryBadgeCount}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-semibold">Lainnya</span>
              </button>
            </div>
          </nav>
        );
      })()}

      {/* Admin "Menu Lainnya" Bottom Sheet Grid (Mobile) */}
      {showMoreMenu && (
        <div
          className="print:hidden md:hidden fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[1px]"
          onClick={() => setShowMoreMenu(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white rounded-t-3xl shadow-2xl border border-slate-200 overflow-hidden pb-6"
          >
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 mb-1" />
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#1F2937]">Menu Admin Lainnya</h3>
                <p className="text-[11px] text-[#6B7280]">{adminStaff.namaLengkap} · Administrator</p>
              </div>
              <button
                type="button"
                onClick={() => setShowMoreMenu(false)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 min-h-[40px] min-w-[40px] flex items-center justify-center"
                aria-label="Tutup menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 grid grid-cols-3 gap-2.5 text-xs">
              {secondaryMobileItems.map((item) => {
                const Icon = item.icon;
                const active = menu === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => openAdminMenu(item.key)}
                    className={`relative p-3 rounded-2xl border flex flex-col items-center justify-center text-center gap-1.5 min-h-[82px] transition-colors ${
                      active
                        ? 'bg-blue-50 border-[#093275] text-[#093275]'
                        : 'bg-slate-50 border-slate-200 text-[#1F2937] hover:bg-blue-50/50'
                    }`}
                  >
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {item.badge}
                      </span>
                    )}
                    <Icon className="w-5 h-5 text-[#093275]" />
                    <span className="font-semibold leading-tight">{item.label}</span>
                  </button>
                );
              })}

              {onSwitchToEmployeeView && (
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    onSwitchToEmployeeView();
                  }}
                  className="p-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 text-emerald-800 hover:bg-emerald-50 flex flex-col items-center justify-center text-center gap-1.5 min-h-[82px] transition-colors"
                >
                  <UserCheck className="w-5 h-5 text-emerald-700" />
                  <span className="font-semibold leading-tight">Mode Pegawai</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  void handleLogout();
                }}
                className="p-3 rounded-2xl border border-red-200 bg-red-50/60 text-red-700 hover:bg-red-50 flex flex-col items-center justify-center text-center gap-1.5 min-h-[82px] transition-colors"
              >
                <LogOut className="w-5 h-5 text-red-600" />
                <span className="font-semibold leading-tight">Logout</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminDashboard: React.FC<AdminDashboardProps> = (props) => (
  <BackNavigationProvider>
    <AdminDashboardContent {...props} />
  </BackNavigationProvider>
);
