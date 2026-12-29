import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Activity as ActivityIcon,
  ArrowLeft,
  Award,
  BarChart3,
  Bell,
  Calendar,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Database,
  DollarSign,
  History,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PenTool,
  RefreshCw,
  ShieldAlert,
  UserCheck,
  Users,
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
import { AdminRiwayatGaji } from './admin/AdminRiwayatGaji';
import { AdminRiwayatKehadiran } from './admin/AdminRiwayatKehadiran';
import { AdminStatusHarian } from './admin/AdminStatusHarian';
import { AdminTambahPegawai } from './admin/AdminTambahPegawai';
import { AdminTtdGaji } from './admin/AdminTtdGaji';
import { KinerjaAdminView, type KinerjaAdminSubtab } from './kinerja/KinerjaAdminView';
import { PWAInstallButton } from './PWAInstallButton';
import { PushNotificationButton } from './PushNotificationButton';
import { ThemeToggleButton } from './ThemeToggleButton';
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
  | 'riwayat_kehadiran'
  | 'penggajian'
  | 'riwayat_gaji'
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('admin_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('admin_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // Ignore storage errors (private mode / quota)
      }
      return next;
    });
  }, []);
  const { overlayCount, closeAllOverlays, setDashboardHandler, setStepBackHandler, goBack } =
    useBackNavigationContext();
  useRegisterBackOverlay(mobileMenuOpen, () => setMobileMenuOpen(false));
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

  const scrollToTopInstant = useCallback(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, []);

  const navigateMenu = useCallback(
    (nextMenu: AdminMenu) => {
      const prev = menuRef.current;
      if (nextMenu === 'status_harian') {
        setMenuHistory([]);
      } else if (prev !== nextMenu) {
        setMenuHistory((hist) => (hist[hist.length - 1] === prev ? hist : [...hist, prev].slice(-12)));
      }
      setMenu(nextMenu);
      scrollToTopInstant();
    },
    [scrollToTopInstant]
  );

  const stepBackToPreviousMenu = useCallback(() => {
    const hist = menuHistoryRef.current;
    const prevMenu = hist.length > 0 ? hist[hist.length - 1] : 'status_harian';
    setMenuHistory(hist.slice(0, -1));
    setMenu(prevMenu);
    scrollToTopInstant();
  }, [scrollToTopInstant]);

  const isAtDashboard = menu === 'status_harian' && overlayCount === 0;
  const goToDashboard = useCallback(() => {
    closeAllOverlays();
    setMenuHistory([]);
    setMenu('status_harian');
    scrollToTopInstant();
  }, [closeAllOverlays, scrollToTopInstant]);

  useLayoutEffect(() => {
    scrollToTopInstant();
  }, [menu, scrollToTopInstant]);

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
        dashboardSummary.adminStats.pendingLpjCount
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
        { key: 'riwayat_kehadiran', label: 'Riwayat Kehadiran', shortLabel: 'Riwayat', icon: CalendarClock },
      ],
    },
    {
      title: 'Pegawai & Keuangan',
      items: [
        { key: 'pegawai', label: 'Pegawai', shortLabel: 'Pegawai', icon: Users, badge: pendingCounts.akun },
        { key: 'penggajian', label: 'Penggajian', shortLabel: 'Gaji', icon: DollarSign },
        { key: 'riwayat_gaji', label: 'Riwayat Gaji', shortLabel: 'Rw. Gaji', icon: History },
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
  const totalPendingBadge = pendingCounts.izinCuti + pendingCounts.akun + pendingCounts.kinerja;

  const openAdminMenu = (key: AdminMenu) => {
    setMobileMenuOpen(false);
    if (key === 'kegiatan') {
      setKegiatanInitialTab('kegiatan');
    }
    navigateMenu(key);
  };

  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const collapsed = !isMobileDrawer && sidebarCollapsed;
    return (
      <>
        <div
          className={`pt-4 pb-3 border-b border-white/10 shrink-0 ${
            collapsed
              ? 'px-2 flex flex-col items-center gap-2.5'
              : 'px-4 flex items-center justify-between gap-2.5'
          }`}
        >
          <div className={`flex items-center min-w-0 ${collapsed ? 'justify-center' : 'gap-2.5'}`}>
            <div
              className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center overflow-hidden shrink-0"
              title={collapsed ? 'PegawaiMAN · Panel Administrator' : undefined}
            >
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
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-sm font-bold tracking-tight text-white truncate">PegawaiMAN</div>
                <div className="text-[11px] text-blue-200/90 truncate">Panel Administrator</div>
              </div>
            )}
          </div>
          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              title="Minimize menu"
              aria-label="Minimize menu navigasi"
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white min-w-[40px] min-h-[40px] flex items-center justify-center transition-colors shrink-0"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title={collapsed ? 'Perluas menu' : 'Minimize menu'}
              aria-label={collapsed ? 'Perluas menu navigasi' : 'Minimize menu navigasi'}
              aria-expanded={!collapsed}
              className={`rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors shrink-0 ${
                collapsed ? 'w-10 h-9' : 'p-2 min-w-[36px] min-h-[36px]'
              }`}
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        <div
          className={`flex-1 overflow-y-auto py-3 no-scrollbar ${
            collapsed ? 'px-2 space-y-2.5' : 'px-3 space-y-4'
          }`}
        >
          {!collapsed && (
            <div className="px-2.5 text-[11px] font-bold uppercase tracking-wider text-blue-200/80">
              Navigasi
            </div>
          )}
          {navGroups.map((group, groupIdx) => (
            <div
              key={group.title}
              className={
                collapsed
                  ? groupIdx > 0
                    ? 'pt-2 border-t border-white/10 space-y-1'
                    : 'space-y-1'
                  : 'space-y-1'
              }
            >
              {!collapsed && (
                <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-blue-200/60">
                  {group.title}
                </p>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = menu === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => openAdminMenu(item.key)}
                      title={collapsed ? item.label : undefined}
                      aria-label={item.label}
                      aria-current={active ? 'page' : undefined}
                      className={`relative w-full min-h-[42px] py-2 rounded-xl text-[13px] font-semibold flex items-center transition-colors whitespace-nowrap ${
                        collapsed ? 'px-2 justify-center' : 'px-3 justify-between gap-2.5'
                      } ${
                        active
                          ? 'bg-white/20 text-white shadow-sm'
                          : 'text-blue-50/90 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className={`flex items-center min-w-0 ${collapsed ? 'justify-center' : 'gap-2.5'}`}>
                        <Icon className="w-4 h-4 shrink-0 text-white" />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {item.badge !== undefined && item.badge > 0 && (
                        collapsed ? (
                          <span className="absolute top-1 right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-red-500 text-white text-[9px] font-bold leading-none flex items-center justify-center tabular-nums shadow">
                            {item.badge > 99 ? '99+' : item.badge}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-bold leading-none tabular-nums shrink-0">
                            {item.badge}
                          </span>
                        )
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div
          className={`py-3 border-t border-white/10 bg-[#062152]/40 space-y-1.5 shrink-0 ${
            collapsed ? 'px-2' : 'px-3'
          }`}
        >
          {!collapsed && (
            <div className="px-2.5 py-1">
              <div className="text-xs font-semibold text-white truncate">{adminStaff.namaLengkap}</div>
              <div className="text-[10px] text-blue-200/80">Administrator</div>
            </div>
          )}
          <ThemeToggleButton variant="sidebar" collapsed={collapsed} />
          {onSwitchToEmployeeView && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onSwitchToEmployeeView();
              }}
              title={collapsed ? 'Mode Pegawai' : undefined}
              aria-label="Mode Pegawai"
              className={`w-full min-h-[40px] py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center transition-colors whitespace-nowrap ${
                collapsed ? 'px-2 justify-center' : 'px-3 gap-2.5'
              }`}
            >
              <UserCheck className="w-4 h-4 shrink-0" />
              {!collapsed && <span>Mode Pegawai</span>}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              void handleLogout();
            }}
            title={collapsed ? 'Logout' : undefined}
            aria-label="Logout"
            className={`w-full min-h-[40px] py-2 rounded-xl bg-red-600/80 hover:bg-red-600 text-white text-xs font-semibold flex items-center transition-colors whitespace-nowrap ${
              collapsed ? 'px-2 justify-center' : 'px-3 gap-2.5'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </>
    );
  };

  return (
    <div
      className={`min-h-dvh bg-app-pattern flex flex-col short-landscape:pl-0 pb-8 transition-[padding] duration-200 ease-out print:bg-white print:pl-0 print:pb-0 ${
        sidebarCollapsed ? 'md:pl-[72px]' : 'md:pl-60 lg:pl-64'
      }`}
    >
      {/* Desktop & Tablet Full-Height Frozen Edge-to-Edge Sidebar (auto-collapses on short phone landscape) */}
      <aside
        className={`print:hidden hidden md:flex short-landscape:hidden flex-col fixed inset-y-0 left-0 z-40 bg-gradient-to-b from-[#0B3B82] via-[#093275] to-[#062152] text-white border-r border-white/10 shadow-[4px_0_24px_rgba(6,33,82,0.22)] transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'w-[72px]' : 'w-60 lg:w-64'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile & Short-Landscape Slide-Out Navigation Drawer */}
      <div
        className={`print:hidden md:hidden short-landscape:block fixed inset-0 z-50 transition-opacity duration-200 ${
          mobileMenuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!mobileMenuOpen}
      >
        <div
          className="absolute inset-0 bg-black/50 backdrop-blur-[1px]"
          onClick={() => setMobileMenuOpen(false)}
        />
        <aside
          className={`relative w-72 max-w-[82vw] h-full bg-gradient-to-b from-[#0B3B82] via-[#093275] to-[#062152] text-white shadow-2xl flex flex-col transform transition-transform duration-200 ease-out ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {renderSidebarContent(true)}
        </aside>
      </div>

      {/* Top Corporate Brand Header */}
      <header className="print:hidden bg-gradient-to-br from-[#0B3B82] via-[#093275] to-[#062152] text-white shadow-[0_8px_24px_rgba(6,33,82,0.25)] sticky top-0 z-30">
        <div
          className={`mx-auto px-4 py-3 short-landscape:py-2 flex items-center justify-between gap-2.5 ${
            sidebarCollapsed ? 'max-w-[1600px]' : 'max-w-7xl'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="md:hidden short-landscape:flex w-9 h-9 short-landscape:w-8 short-landscape:h-8 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center overflow-hidden shrink-0">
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
                <span className="md:hidden short-landscape:inline">
                  PegawaiMAN · {navItems.find((n) => n.key === menu)?.label || 'Admin'}
                </span>
                <span className="hidden md:inline short-landscape:hidden">
                  {navItems.find((n) => n.key === menu)?.label || 'Panel Administrator'}
                </span>
              </div>
              <div className="text-[11px] text-blue-100 truncate">
                {school.namaSekolah} · {now.formattedDate} (WIB)
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <PushNotificationButton staffId={adminStaff.id} variant="header" onFeedback={handleFeedback} />
            <PWAInstallButton variant="header" />
            <ThemeToggleButton variant="icon" />
            <button
              type="button"
              onClick={() => void loadAllData()}
              disabled={loading}
              title="Muat ulang data"
              aria-label="Muat ulang data"
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white min-w-[38px] min-h-[38px] flex items-center justify-center transition-colors shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              title="Buka atau minimize menu"
              aria-label="Buka atau minimize menu"
              className="md:hidden short-landscape:flex relative p-2 rounded-xl bg-white/20 hover:bg-white/30 border border-white/25 text-white min-w-[40px] min-h-[40px] flex items-center justify-center transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" />
              {totalPendingBadge > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center shadow tabular-nums">
                  {totalPendingBadge}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div
        className={`w-full mx-auto px-4 py-4 flex-1 print:max-w-none print:p-0 ${
          sidebarCollapsed ? 'max-w-[1600px]' : 'max-w-7xl'
        }`}
      >
        <main className="w-full min-w-0 space-y-4 print:w-full print:p-0">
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
                      Pemantauan KPI, Kontrol Kerja, pengajuan Program Kerja/LPJ, dan agenda terdekat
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

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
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
            staffList={staffList}
            geofences={geofences}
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
            tanggalPentingList={dashboardSummary?.tanggalPenting || []}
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
            tanggalPentingList={dashboardSummary?.tanggalPenting || []}
            onFeedback={handleFeedback}
          />
        )}

        {menu === 'riwayat_kehadiran' && (
          <AdminRiwayatKehadiran
            schoolName={school.namaSekolah}
            schoolLogoUrl={school.logoHeaderUrl || school.logoLoginUrl}
            staffList={staffList}
            attendanceList={attendanceList}
            izinList={izinList}
            cutiList={cutiList}
            onRefresh={loadAllData}
            onFeedback={handleFeedback}
          />
        )}

        {menu === 'penggajian' && (
          <AdminPenggajian
            schoolName={school.namaSekolah}
            schoolLogoUrl={school.logoHeaderUrl || school.logoLoginUrl}
            staffList={staffList}
            attendanceList={attendanceList}
            payrollList={payrollList}
            journals={journals}
            onRefresh={loadAllData}
            onFeedback={handleFeedback}
          />
        )}

        {menu === 'riwayat_gaji' && (
          <AdminRiwayatGaji
            school={school}
            staffList={staffList}
            payrollList={payrollList}
            signatures={signatures}
            onRefresh={loadAllData}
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
            onRefresh={loadAllData}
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
            attendanceList={attendanceList}
            payrollList={payrollList}
            activities={activities}
            onRefresh={loadAllData}
            onFeedback={handleFeedback}
          />
        )}
        </main>
      </div>
    </div>
  );
};

export const AdminDashboard: React.FC<AdminDashboardProps> = (props) => (
  <BackNavigationProvider>
    <AdminDashboardContent {...props} />
  </BackNavigationProvider>
);
