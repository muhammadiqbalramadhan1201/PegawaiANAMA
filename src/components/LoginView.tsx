import React, { useState } from 'react';
import { AlertCircle, Lock, LogIn, ShieldCheck, User } from 'lucide-react';
import {
  bootstrapFirstAdmin,
  loginWithUsernamePassword,
  type AuthSessionResponse,
} from '../lib/apiService';
import type { SchoolSettings } from '../types/app';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginViewProps {
  school?: SchoolSettings | null;
  needsBootstrap: boolean;
  externalError?: string | null;
  onAuthSuccess: (session: AuthSessionResponse) => void;
}

const FALLBACK_SCHOOL: SchoolSettings = {
  id: 'school',
  namaSekolah: "Ma'had An-Nama'",
  logoLoginUrl: '',
  logoHeaderUrl: '',
  versiAplikasi: '4.2.0',
};

export const LoginView: React.FC<LoginViewProps> = ({
  school,
  needsBootstrap,
  externalError,
  onAuthSuccess,
}) => {
  const safeSchool = school || FALLBACK_SCHOOL;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [namaLengkap, setNamaLengkap] = useState('');
  const [namaSekolah, setNamaSekolah] = useState(safeSchool.namaSekolah || "Ma'had An-Nama'");
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser || !password) {
      setError('Username dan password wajib diisi.');
      return;
    }

    setLoading(true);
    try {
      const session = await loginWithUsernamePassword(cleanUser, password);
      onAuthSuccess(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke aplikasi.');
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanUser = username.trim().toLowerCase();
    if (cleanUser.length < 3) {
      setError('Username Administrator minimal 3 karakter.');
      return;
    }
    if (password.length < 2) {
      setError('Password Administrator minimal 2 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }

    setLoading(true);
    try {
      const session = await bootstrapFirstAdmin({
        username: cleanUser,
        password,
        namaLengkap: namaLengkap.trim() || 'Administrator Utama',
        namaSekolah: namaSekolah.trim() || safeSchool.namaSekolah || "Ma'had An-Nama'",
      });
      onAuthSuccess(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat akun Administrator pertama.');
    } finally {
      setLoading(false);
    }
  };

  const displayError = error || externalError || '';

  return (
    <div className="min-h-screen bg-app-pattern flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-[24px] shadow-[0_10px_32px_rgba(6,33,82,0.28)] overflow-hidden">
        {/* Top Brand Banner */}
        <div className="bg-gradient-to-br from-[#0B3B82] via-[#093275] to-[#062152] px-6 py-7 text-center text-white rounded-b-[24px]">
          <div className="w-16 h-16 rounded-2xl bg-white/15 border border-white/25 mx-auto flex items-center justify-center overflow-hidden mb-3">
            {safeSchool.logoLoginUrl ? (
              <img
                src={safeSchool.logoLoginUrl}
                alt={safeSchool.namaSekolah || 'PegawaiMAN'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain p-1.5 bg-white"
              />
            ) : (
              <img
                src="/pwa-192x192.png"
                alt="PegawaiMAN"
                className="w-full h-full object-cover"
              />
            )}
          </div>
          <h1 className="text-xl font-extrabold tracking-tight">
            {needsBootstrap ? 'Setup Administrator Awal' : 'PegawaiMAN'}
          </h1>
          <p className="text-sm text-blue-100 mt-1 font-medium">{safeSchool.namaSekolah || "Ma'had An-Nama'"}</p>
        </div>

        <div className="p-6 space-y-5">
          {displayError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-700 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <p className="font-medium">{displayError}</p>
            </div>
          )}

          {needsBootstrap ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#093275] leading-relaxed">
                Belum ada akun Administrator terdaftar. Buat akun Administrator pertama untuk mulai mendaftarkan username dan password pegawai.
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">Nama Sekolah / Lembaga</label>
                <input
                  type="text"
                  value={namaSekolah}
                  onChange={(e) => setNamaSekolah(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#093275]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">Nama Lengkap Admin</label>
                <input
                  type="text"
                  value={namaLengkap}
                  onChange={(e) => setNamaLengkap(e.target.value)}
                  placeholder="Contoh: Ustadz Ahmad Fauzi"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#093275]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">Username Admin</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Contoh: admin"
                  autoComplete="username"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#093275]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">Password (min. 2 karakter)</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Buat password admin"
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#093275]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">Konfirmasi Password</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi password admin"
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#093275]"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50 min-h-[44px]"
              >
                <ShieldCheck className="w-4 h-4" />
                {loading ? 'Menyimpan...' : 'Buat Akun Admin & Masuk'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">Username</label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Masukkan username Anda"
                    autoComplete="username"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#093275]"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password Anda"
                    autoComplete="current-password"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#093275]"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50 min-h-[44px]"
              >
                <LogIn className="w-4 h-4" />
                {loading ? 'Memeriksa Akun...' : 'Masuk Aplikasi'}
              </button>

              <p className="text-[11px] text-[#6B7280] text-center leading-relaxed pt-1">
                Akun login (username &amp; password) didaftarkan dan dikelola langsung oleh Administrator.
              </p>
            </form>
          )}

          <PWAInstallButton variant="banner" />
        </div>
      </div>

      <p className="mt-5 text-xs text-white/90 font-medium text-center drop-shadow-sm">
        PegawaiMAN · Versi {safeSchool.versiAplikasi || '4.2.0'} · Zona Waktu Asia/Jakarta
      </p>
    </div>
  );
};
