import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  MessageCircle,
  ShieldCheck,
  User,
} from 'lucide-react';
import heroIllustration from '../assets/images/mahad_welcome_hero_v2_1798623435308.jpg';
import {
  bootstrapFirstAdmin,
  confirmForgotPassword,
  loginWithUsernamePassword,
  requestForgotPassword,
  type AuthSessionResponse,
} from '../lib/apiService';
import type { SchoolSettings } from '../types/app';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggleButton } from './ThemeToggleButton';

interface LoginViewProps {
  school?: SchoolSettings | null;
  needsBootstrap: boolean;
  fonnteConfigured?: boolean;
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

type AuthViewMode = 'welcome' | 'login' | 'forgot_request' | 'forgot_confirm';

export const LoginView: React.FC<LoginViewProps> = ({
  school,
  needsBootstrap,
  fonnteConfigured,
  externalError,
  onAuthSuccess,
}) => {
  const safeSchool = school || FALLBACK_SCHOOL;
  const [viewMode, setViewMode] = useState<AuthViewMode>(
    needsBootstrap || externalError ? 'login' : 'welcome'
  );

  // Login & bootstrap state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginPwd, setShowLoginPwd] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [namaLengkap, setNamaLengkap] = useState('');
  const [namaSekolah, setNamaSekolah] = useState(safeSchool.namaSekolah || "Ma'had An-Nama'");

  // Forgot password state
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetNewPwd, setResetNewPwd] = useState('');
  const [resetConfirmPwd, setResetConfirmPwd] = useState('');
  const [showResetNewPwd, setShowResetNewPwd] = useState(false);

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  const switchMode = (nextMode: AuthViewMode) => {
    setError('');
    setNotice('');
    if (nextMode === 'forgot_request' && !resetIdentifier && username.trim()) {
      setResetIdentifier(username.trim());
    }
    setViewMode(nextMode);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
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
    setNotice('');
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

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const clean = resetIdentifier.trim();
    if (clean.length < 3) {
      setError('Masukkan username, email, atau nomor WhatsApp terdaftar Anda.');
      return;
    }

    setLoading(true);
    try {
      const res = await requestForgotPassword({
        identifier: clean,
        notifyAdminFallback: true,
      });
      setNotice(res.message);
      if (res.delivery === 'whatsapp') {
        setResetOtp('');
        setResetNewPwd('');
        setResetConfirmPwd('');
        setViewMode('forgot_confirm');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses permintaan reset password.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setError('');
    setNotice('');
    const clean = resetIdentifier.trim();
    if (clean.length < 3) {
      setError('Masukkan username, email, atau nomor WhatsApp terdaftar.');
      return;
    }
    setLoading(true);
    try {
      const res = await requestForgotPassword({
        identifier: clean,
        notifyAdminFallback: true,
      });
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim ulang OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const cleanId = resetIdentifier.trim();
    const cleanOtp = resetOtp.replace(/\D/g, '').trim();
    if (cleanId.length < 3) {
      setError('Username, email, atau nomor WhatsApp wajib diisi.');
      return;
    }
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError('Kode OTP harus berupa 6 digit angka.');
      return;
    }
    if (resetNewPwd.length < 4) {
      setError('Password baru minimal 4 karakter.');
      return;
    }
    if (resetNewPwd !== resetConfirmPwd) {
      setError('Konfirmasi password baru tidak cocok.');
      return;
    }

    setLoading(true);
    try {
      const res = await confirmForgotPassword({
        identifier: cleanId,
        otp: cleanOtp,
        newPassword: resetNewPwd,
      });
      if (!cleanId.includes('@') && !/^\+?\d+$/.test(cleanId)) {
        setUsername(cleanId.toLowerCase());
      }
      setPassword('');
      setResetOtp('');
      setResetNewPwd('');
      setResetConfirmPwd('');
      setViewMode('login');
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengatur ulang password.');
    } finally {
      setLoading(false);
    }
  };

  const displayError = error || externalError || '';
  const activeMode: AuthViewMode = needsBootstrap ? 'login' : viewMode;
  const schoolName = safeSchool.namaSekolah || "Ma'had An-Nama'";
  const logoSrc = safeSchool.logoLoginUrl || '/pwa-192x192.png';

  if (activeMode === 'welcome' && !externalError) {
    return (
      <div className="relative min-h-dvh w-full bg-gradient-to-b from-[#EFF5FF] via-[#E4EEFC] to-[#DCE8FA] dark:from-[#162032] dark:via-[#1B273B] dark:to-[#111827] flex items-stretch lg:items-center justify-center lg:p-6 overflow-hidden">
        <div className="fixed top-3.5 right-3.5 z-30">
          <ThemeToggleButton variant="floating" />
        </div>

        {/* Unified responsive welcome container: full-bleed arc on mobile/tablet, polished split showcase on desktop */}
        <div className="relative w-full min-h-dvh lg:min-h-[600px] lg:max-h-[88dvh] lg:max-w-[980px] flex flex-col lg:grid lg:grid-cols-12 bg-gradient-to-b from-[#F3F7FF] via-[#E8F1FD] to-[#E2ECFA] dark:from-[#1E293B] dark:via-[#1A2536] dark:to-[#162032] lg:rounded-[32px] lg:shadow-[0_24px_64px_rgba(6,33,82,0.18)] lg:overflow-hidden lg:border lg:border-white/70 dark:lg:border-slate-700/60">
          {/* Top / Left Text Section */}
          <div className="relative z-20 px-7 pt-9 pb-3 sm:px-10 sm:pt-12 lg:col-span-6 lg:px-12 lg:py-12 lg:flex lg:flex-col lg:justify-between">
            <div>
              {/* App Logo Icon */}
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white shadow-[0_8px_24px_rgba(9,50,117,0.12)] border border-white/90 overflow-hidden flex items-center justify-center mb-6 sm:mb-7">
                <img
                  src={logoSrc}
                  alt={schoolName}
                  referrerPolicy="no-referrer"
                  className={
                    safeSchool.logoLoginUrl
                      ? 'w-full h-full object-contain p-1.5 bg-white'
                      : 'w-full h-full object-cover'
                  }
                />
              </div>

              {/* Main Headline */}
              <h1 className="text-[32px] sm:text-[38px] lg:text-[42px] font-extrabold leading-[1.12] tracking-[-0.025em] text-[#0B1B3B] dark:text-white">
                <span className="block">Aplikasi Pegawai</span>
                <span className="block text-[#1D4ED8] dark:text-sky-300 mt-0.5">
                  Ma&apos;had An-Nama&apos;
                </span>
              </h1>

              {/* Subtitle */}
              <p className="mt-3.5 text-[14px] sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed max-w-[330px] font-medium">
                Absensi, Slip Gaji, TTD Kegiatan, KPI, Kontrol kerja dll.
              </p>
            </div>

            {/* Desktop CTA */}
            <div className="hidden lg:block pt-8">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full max-w-[300px] min-h-[54px] px-7 rounded-full bg-[#093275] hover:bg-[#062152] active:scale-[0.985] text-white text-[15px] font-bold flex items-center justify-center gap-2.5 shadow-[0_12px_28px_rgba(9,50,117,0.28)] transition-all cursor-pointer"
              >
                <span>Log In</span>
                <ArrowRight className="w-4.5 h-4.5" />
              </button>
              <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 font-medium">
                Versi {safeSchool.versiAplikasi || '4.2.0'}
              </p>
            </div>
          </div>

          {/* Middle / Right Seamless 3D Illustration */}
          <div className="relative flex-1 flex flex-col justify-end lg:col-span-6 lg:h-full overflow-hidden -mt-10 lg:mt-0">
            <div className="relative w-full max-w-[540px] lg:max-w-none mx-auto aspect-[3/4] lg:aspect-auto lg:h-full">
              <img
                src={heroIllustration}
                alt={`Ilustrasi Pegawai ${schoolName}`}
                className="w-full h-full object-cover object-bottom lg:object-center select-none dark:brightness-90"
              />
              {/* Soft top fade so sky blends seamlessly into headline backdrop */}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#EDF3FE] via-[#EDF3FE]/70 to-transparent dark:from-[#1B2638] dark:via-[#1B2638]/75 lg:hidden" />
              {/* Soft left fade on desktop to blend cleanly into text column */}
              <div className="pointer-events-none hidden lg:block absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-[#E8F1FD] to-transparent dark:from-[#1A2536]" />
            </div>

            {/* Mobile/Tablet sweeping white curved arc + Log In pill button */}
            <div className="relative z-20 -mt-20 sm:-mt-24 lg:hidden">
              <svg
                viewBox="0 0 1440 110"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="w-full h-11 sm:h-14 block -mb-px text-white dark:text-[#1E293B]"
              >
                <path
                  d="M0,96 C380,8 1060,8 1440,96 L1440,112 L0,112 Z"
                  fill="currentColor"
                />
              </svg>
              <div className="bg-white dark:bg-[#1E293B] px-7 pt-3 pb-7 sm:pb-8 flex flex-col items-center">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full max-w-sm min-h-[54px] px-7 rounded-full bg-[#093275] hover:bg-[#062152] active:scale-[0.985] text-white text-[15px] font-bold flex items-center justify-center gap-2.5 shadow-[0_12px_28px_rgba(9,50,117,0.28)] transition-all cursor-pointer"
                >
                  <span>Log In</span>
                  <ArrowRight className="w-4.5 h-4.5" />
                </button>
                <p className="mt-4 text-[11px] text-slate-400 dark:text-slate-400 font-medium text-center">
                  Versi {safeSchool.versiAplikasi || '4.2.0'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-dvh bg-app-pattern flex flex-col items-center justify-center p-4 short-landscape:p-2.5">
      <div className="fixed top-3 right-3 z-30">
        <ThemeToggleButton variant="floating" />
      </div>
      <div className="w-full max-w-md landscape-wide:max-w-3xl bg-white rounded-[24px] shadow-[0_10px_32px_rgba(6,33,82,0.28)] overflow-hidden landscape-wide:grid landscape-wide:grid-cols-12 landscape-wide:max-h-[92dvh]">
        {/* Brand Banner */}
        <div className="bg-gradient-to-br from-[#0B3B82] via-[#093275] to-[#062152] px-6 py-7 short-landscape:py-4 text-center text-white rounded-b-[24px] landscape-wide:rounded-b-none landscape-wide:rounded-r-[24px] landscape-wide:col-span-5 landscape-wide:flex landscape-wide:flex-col landscape-wide:justify-center">
          <div className="w-16 h-16 short-landscape:w-12 short-landscape:h-12 rounded-2xl bg-white/15 border border-white/25 mx-auto flex items-center justify-center overflow-hidden mb-3 short-landscape:mb-2">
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
          <h1 className="text-xl short-landscape:text-lg font-extrabold tracking-tight">
            {needsBootstrap
              ? 'Setup Administrator Awal'
              : viewMode !== 'login'
              ? 'Pemulihan Password Mandiri'
              : 'APP PegawaiMAN'}
          </h1>
          <p className="text-sm short-landscape:text-xs text-blue-100 mt-1 font-medium">{safeSchool.namaSekolah || "Ma'had An-Nama'"}</p>
        </div>

        <div className="p-6 short-landscape:p-4 space-y-5 short-landscape:space-y-3.5 landscape-wide:col-span-7 landscape-wide:overflow-y-auto">
          {displayError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-700 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <p className="font-medium">{displayError}</p>
            </div>
          )}

          {notice && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-800 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <p className="font-medium">{notice}</p>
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
          ) : viewMode === 'forgot_request' ? (
            <form onSubmit={handleForgotRequest} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#093275] leading-relaxed flex items-start gap-2.5">
                <MessageCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#093275]" />
                <p>
                  {fonnteConfigured === false
                    ? 'Pengiriman OTP WhatsApp otomatis belum diaktifkan. Masukkan akun Anda untuk mengirim permintaan reset password ke notifikasi Administrator.'
                    : 'Masukkan username, email, atau nomor WhatsApp terdaftar Anda. Kode OTP 6 digit akan dikirim ke WhatsApp Anda (berlaku 10 menit).'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">
                  Username / Email / No. WhatsApp
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={resetIdentifier}
                    onChange={(e) => setResetIdentifier(e.target.value)}
                    placeholder="Misal: ahmad atau 08123456789"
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
                <KeyRound className="w-4 h-4" />
                {loading
                  ? 'Memproses...'
                  : fonnteConfigured === false
                  ? 'Kirim Permintaan ke Admin'
                  : 'Kirim Kode OTP WhatsApp'}
              </button>

              <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1 font-semibold text-[#093275] hover:underline"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Kembali ke Login
                </button>
                {fonnteConfigured !== false && (
                  <button
                    type="button"
                    onClick={() => switchMode('forgot_confirm')}
                    className="font-semibold text-[#6B7280] hover:text-[#093275] hover:underline"
                  >
                    Sudah punya kode OTP?
                  </button>
                )}
              </div>
            </form>
          ) : viewMode === 'forgot_confirm' ? (
            <form onSubmit={handleForgotConfirm} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                  Username / Email / No. WhatsApp
                </label>
                <input
                  type="text"
                  value={resetIdentifier}
                  onChange={(e) => setResetIdentifier(e.target.value)}
                  placeholder="Akun terdaftar Anda"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#093275]"
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-[#1F2937]">Kode OTP (6 Digit)</label>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleResendOtp()}
                    className="text-[11px] font-semibold text-[#093275] hover:underline disabled:opacity-50"
                  >
                    Kirim Ulang OTP
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={resetOtp}
                  onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Masukkan 6 angka OTP"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono-tabular tracking-widest text-center font-bold text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#093275]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">
                  Password Baru (min. 4 karakter)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showResetNewPwd ? 'text' : 'password'}
                    value={resetNewPwd}
                    onChange={(e) => setResetNewPwd(e.target.value)}
                    placeholder="Buat password baru"
                    autoComplete="new-password"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#093275]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetNewPwd((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#093275]"
                    aria-label="Tampilkan password"
                  >
                    {showResetNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Konfirmasi Password Baru</label>
                <input
                  type={showResetNewPwd ? 'text' : 'password'}
                  value={resetConfirmPwd}
                  onChange={(e) => setResetConfirmPwd(e.target.value)}
                  placeholder="Ulangi password baru"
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
                <CheckCircle2 className="w-4 h-4" />
                {loading ? 'Menyimpan...' : 'Simpan Password Baru'}
              </button>

              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full py-2 text-xs font-semibold text-[#093275] hover:underline inline-flex items-center justify-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Kembali ke Login
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              {!needsBootstrap && (
                <button
                  type="button"
                  onClick={() => switchMode('welcome')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#093275] hover:underline -mt-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Kembali ke Beranda
                </button>
              )}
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
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-[#1F2937]">Password</label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot_request')}
                    className="text-xs font-semibold text-[#093275] hover:underline"
                  >
                    Lupa Password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showLoginPwd ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password Anda"
                    autoComplete="current-password"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#093275]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPwd((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#093275]"
                    aria-label="Tampilkan password"
                  >
                    {showLoginPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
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
                Akun login didaftarkan oleh Administrator. Gunakan <strong>Lupa Password?</strong> jika lupa kata sandi.
              </p>
            </form>
          )}

          <PWAInstallButton variant="banner" />
        </div>
      </div>

      <p className="mt-5 text-xs text-white/90 font-medium text-center drop-shadow-sm">
        Versi {safeSchool.versiAplikasi || '4.2.0'}
      </p>
    </div>
  );
};
