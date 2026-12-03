import React, { useCallback, useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { EmployeeDashboard } from './components/EmployeeDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  getCurrentSession,
  getPublicSettings,
  logoutSession,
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
  const [authLoading, setAuthLoading] = useState(true);
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [viewMode, setViewMode] = useState<'admin' | 'employee'>('admin');
  const [authError, setAuthError] = useState<string | null>(null);

  const refreshSchool = useCallback(async () => {
    try {
      const pub = await getPublicSettings();
      setSchool(pub.school);
      setNeedsBootstrap(pub.needsBootstrap);
    } catch {
      // Keep current school defaults if offline momentarily
    }
  }, []);

  const syncSession = useCallback(async () => {
    setAuthLoading(true);
    try {
      await refreshSchool();
      const res = await getCurrentSession();
      if (!res) {
        setStaff(null);
        setIsAdmin(false);
      } else {
        setAuthError(null);
        setStaff(res.staff);
        setIsAdmin(res.isAdmin);
        setSchool(res.school);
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
    setAuthError(null);
    setNeedsBootstrap(false);
    setStaff(session.staff);
    setIsAdmin(session.isAdmin);
    setSchool(session.school);
    setViewMode(session.isAdmin ? 'admin' : 'employee');
  };

  const handleLogout = async () => {
    await logoutSession();
    setStaff(null);
    setIsAdmin(false);
    setAuthError(null);
    await refreshSchool();
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-app-pattern flex flex-col items-center justify-center p-6">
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
        onSwitchToEmployeeView={() => setViewMode('employee')}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <div>
      {isAdmin && (
        <div className="bg-[#062152] text-white px-4 py-1.5 text-xs flex items-center justify-between">
          <span>Sedang meninjau Mode Pegawai (Akun Administrator)</span>
          <button
            type="button"
            onClick={() => setViewMode('admin')}
            className="px-2.5 py-1 rounded-lg bg-white text-[#093275] font-bold text-[11px]"
          >
            Kembali ke Panel Admin
          </button>
        </div>
      )}
      <EmployeeDashboard
        staff={staff}
        school={school}
        onRefreshProfile={syncSession}
        onLogout={handleLogout}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
