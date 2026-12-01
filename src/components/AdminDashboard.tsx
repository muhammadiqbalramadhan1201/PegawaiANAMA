import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity as ActivityIcon,
  BarChart3,
  BookOpen,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Database,
  DollarSign,
  LogOut,
  PenTool,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import {
  listAllActivities,
  listAllActivityActions,
  listAllAttendance,
  listAllCuti,
  listAllIzin,
  listAllJournals,
  listAllPayrolls,
  listAllPayrollSignatures,
  listAllStaff,
  listAppReleases,
  listAuditLogs,
  listGeofences,
  listSantri,
  getWhatsAppSettings,
} from '../lib/apiService';
import { getJakartaDateParts } from '../lib/utils';
import type {
  Activity,
  ActivityAction,
  AppRelease,
  AttendanceRecord,
  AuditLog,
  CutiRequest,
  GeofenceLocation,
  IzinRequest,
  PayrollRecord,
  PayrollSignature,
  SantriRecord,
  SchoolSettings,
  StaffProfile,
  TeachingJournal,
  WhatsAppSettings,
} from '../types/app';
import { AdminJurnal } from './admin/AdminJurnal';
import { AdminKegiatan } from './admin/AdminKegiatan';
import { AdminMasterData } from './admin/AdminMasterData';
import { AdminPenggajian } from './admin/AdminPenggajian';
import { AdminRekapAbsensi } from './admin/AdminRekapAbsensi';
import { AdminResumeAbsensi } from './admin/AdminResumeAbsensi';
import { AdminStatusHarian } from './admin/AdminStatusHarian';
import { AdminTtdGaji } from './admin/AdminTtdGaji';

export type AdminMenu =
  | 'status_harian'
  | 'rekap_absensi'
  | 'resume_absensi'
  | 'penggajian'
  | 'ttd_gaji'
  | 'kegiatan'
  | 'jurnal'
  | 'master_data';

interface AdminDashboardProps {
  adminStaff: StaffProfile;
  school: SchoolSettings;
  onRefreshSchool: () => Promise<void>;
  onSwitchToEmployeeView?: () => void;
  onLogout: () => Promise<void>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminStaff,
  school,
  onRefreshSchool,
  onSwitchToEmployeeView,
  onLogout,
}) => {
  const [menu, setMenu] = useState<AdminMenu>('status_harian');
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
  const [santriList, setSantriList] = useState<SantriRecord[]>([]);
  const [releases, setReleases] = useState<AppRelease[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [waSettings, setWaSettings] = useState<WhatsAppSettings>({
    id: 'whatsapp',
    waEnabled: false,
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
        sntRes,
        relRes,
        logRes,
        waRes,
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
        listSantri(),
        listAppReleases(),
        listAuditLogs(),
        getWhatsAppSettings(),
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
      setSantriList(sntRes);
      setReleases(relRes);
      setAuditLogs(logRes);
      setWaSettings(waRes);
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
    const pendingCuti = cutiList.filter((c) => c.statusAdmin === 'MENUNGGU').length;
    const pendingAkun = staffList.filter((s) => s.statusAkun === 'Pending').length;
    return {
      izinCuti: pendingIzin + pendingCuti,
      akun: pendingAkun,
    };
  }, [izinList, cutiList, staffList]);

  const handleLogout = async () => {
    await onLogout();
  };

  const navItems: { key: AdminMenu; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { key: 'status_harian', label: 'Status Harian', icon: ClipboardCheck, badge: pendingCounts.izinCuti },
    { key: 'rekap_absensi', label: 'Rekap Absensi', icon: CalendarDays },
    { key: 'resume_absensi', label: 'Resume Absensi', icon: BarChart3 },
    { key: 'penggajian', label: 'Penggajian', icon: DollarSign },
    { key: 'ttd_gaji', label: 'TTD Gaji', icon: PenTool },
    { key: 'kegiatan', label: 'Kegiatan', icon: ActivityIcon },
    { key: 'jurnal', label: 'Jurnal', icon: BookOpen },
    { key: 'master_data', label: 'Master Data', icon: Database, badge: pendingCounts.akun },
  ];

  return (
    <div className="min-h-screen bg-app-pattern flex flex-col pb-24 md:pb-8">
      {/* Top Corporate Brand Header matching theme */}
      <header className="bg-gradient-to-br from-[#0B3B82] via-[#093275] to-[#062152] text-white shadow-[0_8px_24px_rgba(6,33,82,0.3)] sticky top-0 z-30 rounded-b-[20px] md:rounded-none">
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
                <Building2 className="w-5 h-5 text-white" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight truncate">
                APP PEGAWAI · Panel Administrator
              </div>
              <div className="text-[11px] text-blue-100 truncate">
                {school.namaSekolah} · {now.formattedDate} (WIB)
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onSwitchToEmployeeView && (
              <button
                type="button"
                onClick={onSwitchToEmployeeView}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold flex items-center gap-1.5"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Mode Pegawai</span>
              </button>
            )}
            <div className="hidden md:block text-right px-2">
              <div className="text-xs font-semibold leading-tight">{adminStaff.namaLengkap}</div>
              <div className="text-[10px] text-blue-200">Administrator</div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="px-3 py-1.5 rounded-xl bg-red-600/90 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>

        {/* Desktop Menu Bar (8 module tabs + Logout in header = all 9 menus accessible) */}
        <div className="bg-[#062152]/70 border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 flex items-center gap-1 overflow-x-auto no-scrollbar py-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = menu === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setMenu(item.key)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition-colors relative ${
                    active ? 'bg-white text-[#093275] shadow-sm' : 'text-blue-100 hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold leading-none">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl w-full mx-auto px-4 py-4 space-y-4 flex-1">
        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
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

        {menu === 'status_harian' && (
          <AdminStatusHarian
            staffList={staffList}
            attendanceList={attendanceList}
            izinList={izinList}
            cutiList={cutiList}
            payrollList={payrollList}
            waSettings={waSettings}
            loading={loading}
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
            schoolName={school.namaSekolah}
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
            onRefresh={loadAllData}
            onFeedback={handleFeedback}
          />
        )}

        {menu === 'jurnal' && <AdminJurnal staffList={staffList} journals={journals} />}

        {menu === 'master_data' && (
          <AdminMasterData
            school={school}
            waSettings={waSettings}
            staffList={staffList}
            geofences={geofences}
            santriList={santriList}
            attendanceList={attendanceList}
            releases={releases}
            auditLogs={auditLogs}
            onRefresh={loadAllData}
            onFeedback={handleFeedback}
          />
        )}
      </main>

      {/* Solid Deep Navy Mobile Sticky Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-[#093275] text-white border-t border-[#062152] shadow-[0_-4px_20px_rgba(0,0,0,0.22)] z-30 flex items-center overflow-x-auto no-scrollbar px-1.5 py-1.5 gap-1 h-[68px]">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = menu === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setMenu(item.key)}
              className={`min-w-[72px] flex-1 h-full flex flex-col items-center justify-center py-1 px-1.5 rounded-xl text-[10px] font-semibold relative transition-colors ${
                active ? 'bg-[#062152] text-white shadow-inner' : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span className="truncate max-w-[68px]">{item.label}</span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="absolute top-1 right-2.5 w-4 h-4 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center shadow">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="min-w-[62px] h-full flex flex-col items-center justify-center py-1 px-1.5 rounded-xl text-[10px] font-semibold text-blue-100/90 hover:bg-red-600/80 hover:text-white transition-colors"
        >
          <LogOut className="w-4 h-4 mb-0.5" />
          <span>Logout</span>
        </button>
      </nav>
    </div>
  );
};
