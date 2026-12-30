import React, { useCallback, useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { EmployeeDashboard } from './components/EmployeeDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PublicPermitView } from './components/PublicPermitView';
import { ThemeProvider } from './hooks/useTheme';
import {
  getCurrentSession,
  getPublicSettings,
  logoutSession,
  setAdminViewAsStaffId,
  type AuthSessionResponse,
} from './lib/apiService';
import { AUTO_APP_VERSION } from './lib/appVersion';
import type { SchoolSettings, StaffProfile } from './types/app';

const DEFAULT_SCHOOL: SchoolSettings = {
  id: 'school',
  namaSekolah: "Ma'had An-Nama'",
  logoLoginUrl: '',
  logoHeaderUrl: '',
  versiAplikasi: AUTO_APP_VERSION,
  visi: '',
  misi: '',
};

function AppContent() {
  const [school, setSchool] = useState<SchoolSettings>(DEFAULT_SCHOOL);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [fonnteConfigured, setFonnteConfigured] = useState<boolean | undefined>(undefined);
  const [adminWaPhone, setAdminWaPhone] = useState<string>('');
  const [authLoading, setAuthLoading] = useState(true);
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [viewMode, setViewMode] = useState<'admin' | 'employee'>('admin');
  const [impersonatedStaff, setImpersonatedStaff] = useState<StaffProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [publicPermitToken, setPublicPermitToken] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('berkas')?.trim() || '';
  });

  const refreshSchool = useCallback(async () => {
    try {
      const pub = await getPublicSettings();
      if (pub?.school && typeof pub.school.namaSekolah === 'string') {
        setSchool(pub.school);
      }
      if (typeof pub?.needsBootstrap === 'boolean') {
        setNeedsBootstrap(pub.needsBootstrap);
      }
      if (typeof pub?.fonnteConfigured === 'boolean') {
        setFonnteConfigured(pub.fonnteConfigured);
      }
      if (typeof pub?.adminWaPhone === 'string') {
        setAdminWaPhone(pub.adminWaPhone);
      }
    } catch {
      // Keep current school defaults if offline momentarily
    }
  }, []);

  const syncSession = useCallback(async () => {
    setAuthLoading(true);
    try {
      await refreshSchool();
      const res = await getCurrentSession();
      if (!res || !res.staff) {
        setStaff(null);
        setIsAdmin(false);
      } else {
        setAuthError(null);
        setStaff(res.staff);
        setIsAdmin(res.isAdmin);
        if (res.school && typeof res.school.namaSekolah === 'string') {
          setSchool(res.school);
        }
        setViewMode(res.isAdmin ? 'admin' : 'employee');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Gagal memverifikasi sesi pengguna.');
      setStaff(null);
      setIsAdmin(false);
    } finally {
      setAuthLoading(false);
    }
  }, [refreshSchool]);

  useEffect(() => {
    void syncSession();
  }, [syncSession]);

  const handleAuthSuccess = (session: AuthSessionResponse) => {
    setAdminViewAsStaffId(null);
    setImpersonatedStaff(null);
    setAuthError(null);
    setNeedsBootstrap(false);
    setStaff(session.staff);
    setIsAdmin(session.isAdmin);
    if (session.school && typeof session.school.namaSekolah === 'string') {
      setSchool(session.school);
    }
    setViewMode(session.isAdmin ? 'admin' : 'employee');
  };

  const handleLogout = async () => {
    setAdminViewAsStaffId(null);
    setImpersonatedStaff(null);
    await logoutSession();
    setStaff(null);
    setIsAdmin(false);
    setAuthError(null);
    await refreshSchool();
  };

  const handleOpenEmployeeView = (targetStaff?: StaffProfile) => {
    if (targetStaff && staff && targetStaff.id !== staff.id) {
      setAdminViewAsStaffId(targetStaff.id);
      setImpersonatedStaff(targetStaff);
    } else {
      setAdminViewAsStaffId(null);
      setImpersonatedStaff(null);
    }
    setViewMode('employee');
    void refreshSchool();
  };

  const handleBackToAdmin = () => {
    setAdminViewAsStaffId(null);
    setImpersonatedStaff(null);
    setViewMode('admin');
  };

  const handleExitPublicPermit = () => {
    setPublicPermitToken('');
    if (typeof window !== 'undefined') {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete('berkas');
      window.history.replaceState({}, '', `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
    }
  };

  if (publicPermitToken) {
    return <PublicPermitView token={publicPermitToken} onExitToApp={handleExitPublicPermit} />;
  }

  if (authLoading) {
    return (
      <div
        className="min-h-dvh w-full bg-gradient-to-b from-[#F3F7FF] via-[#E8F1FD] to-[#E2ECFA] dark:from-[#162032] dark:via-[#1B273B] dark:to-[#111827] flex flex-col items-center justify-center p-6"
        role="status"
        aria-label="Memuat aplikasi"
      >
        <div className="flex flex-col items-center gap-5 animate-soft-fade">
          <div className="w-16 h-16 rounded-2xl bg-white shadow-[0_10px_28px_rgba(9,50,117,0.12)] border border-white/90 overflow-hidden flex items-center justify-center">
            <img
              src={school.logoLoginUrl || '/pwa-192x192.png'}
              alt={school.namaSekolah || "Ma'had An-Nama'"}
              referrerPolicy="no-referrer"
              className={
                school.logoLoginUrl
                  ? 'w-full h-full object-contain p-2 bg-white'
                  : 'w-full h-full object-cover'
              }
            />
          </div>
          <div className="w-6 h-6 rounded-full border-[2.5px] border-[#093275]/15 border-t-[#093275] dark:border-sky-300/20 dark:border-t-sky-300 animate-spin" />
        </div>
      </div>
    );
  }

  if (!staff) {
    return (
      <LoginView
        school={school}
        needsBootstrap={needsBootstrap}
        fonnteConfigured={fonnteConfigured}
        adminWaPhone={adminWaPhone}
        externalError={authError}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  }

  if (isAdmin && viewMode === 'admin') {
    return (
      <AdminDashboard
        adminStaff={staff}
        school={school}
        onRefreshSchool={refreshSchool}
        onSwitchToEmployeeView={(target) => handleOpenEmployeeView(target)}
        onLogout={handleLogout}
      />
    );
  }

  const activeEmployeeStaff = impersonatedStaff || staff;

  return (
    <div>
      {isAdmin && (
        <div className="bg-[#062152] text-white px-4 py-1.5 short-landscape:py-1 text-xs flex items-center justify-between gap-2">
          <span className="truncate">
            {impersonatedStaff
              ? `Meninjau Tampilan Pegawai: ${impersonatedStaff.namaLengkap} (${impersonatedStaff.jabatan})`
              : 'Sedang meninjau Mode Pegawai (Akun Administrator)'}
          </span>
          <button
            type="button"
            onClick={handleBackToAdmin}
            className="px-2.5 py-1 rounded-lg bg-white text-[#093275] font-bold text-[11px] whitespace-nowrap shrink-0"
          >
            Kembali ke Panel Admin
          </button>
        </div>
      )}
      <EmployeeDashboard
        key={activeEmployeeStaff.id}
        staff={activeEmployeeStaff}
        school={school}
        isAdminPreview={isAdmin}
        onRefreshProfile={syncSession}
        onLogout={handleLogout}
      />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ErrorBoundary>
        <AppContent />
        <OfflineIndicator />
      </ErrorBoundary>
    </ThemeProvider>
  );
}
