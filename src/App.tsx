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
import type { SchoolSettings, StaffProfile } from './types/app';

const DEFAULT_SCHOOL: SchoolSettings = {
  id: 'school',
  namaSekolah: "Ma'had An-Nama'",
  logoLoginUrl: '',
  logoHeaderUrl: '',
  versiAplikasi: '4.2.0',
};

function AppContent() {
  const [school, setSchool] = useState<SchoolSettings>(DEFAULT_SCHOOL);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [fonnteConfigured, setFonnteConfigured] = useState<boolean | undefined>(undefined);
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
      <div className="min-h-dvh bg-app-pattern flex flex-col items-center justify-center p-6">
        <div className="w-10 h-10 rounded-full border-4 border-white/30 border-t-white animate-spin mb-3" />
        <p className="text-xs font-semibold text-white">Memuat PegawaiMAN...</p>
      </div>
    );
  }

  if (!staff) {
    return (
      <LoginView
        school={school}
        needsBootstrap={needsBootstrap}
        fonnteConfigured={fonnteConfigured}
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
