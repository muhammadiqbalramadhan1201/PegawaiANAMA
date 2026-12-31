import React, { useEffect, useState } from 'react';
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
  X,
} from 'lucide-react';
import heroIllustration from '../assets/images/mahad_welcome_hero_v2_1798623435308.jpg';
import {
  bootstrapFirstAdmin,
  confirmForgotPassword,
  loginWithUsernamePassword,
  requestForgotPassword,
  type AuthSessionResponse,
} from '../lib/apiService';
import { AUTO_APP_VERSION } from '../lib/appVersion';
import { formatWhatsAppUrl } from '../lib/utils';
import type { SchoolSettings } from '../types/app';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggleButton } from './ThemeToggleButton';

interface LoginViewProps {
  school?: SchoolSettings | null;
  needsBootstrap: boolean;
  fonnteConfigured?: boolean;
  adminWaPhone?: string;
  externalError?: string | null;
  onAuthSuccess: (session: AuthSessionResponse) => void;
}

const FALLBACK_SCHOOL: SchoolSettings = {
  id: 'school',
  namaSekolah: "Ma'had An-Nama'",
  logoLoginUrl: '',
  logoHeaderUrl: '',
  versiAplikasi: AUTO_APP_VERSION,
};

type AuthViewMode = 'welcome' | 'login' | 'forgot_request' | 'forgot_confirm';

export const LoginView: React.FC<LoginViewProps> = ({
  school,
  needsBootstrap,
  fonnteConfigured,
  adminWaPhone,
  externalError,
  onAuthSuccess,
}) => {
  const safeSchool = school || FALLBACK_SCHOOL;
  const [viewMode, setViewMode] = useState<AuthViewMode>(
    needsBootstrap || externalError ? 'login' : 'welcome'
  );
  const [waHint, setWaHint] = useState(false);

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

  useEffect(() => {
    if (needsBootstrap || viewMode === 'welcome') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        switchMode('welcome');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [needsBootstrap, viewMode, loading]);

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
  const showAuthModal = activeMode !== 'welcome';
  const schoolName = safeSchool.namaSekolah || "Ma'had An-Nama'";
  const appVersion = safeSchool.versiAplikasi || AUTO_APP_VERSION;
  const logoSrc = safeSchool.logoLoginUrl || '/pwa-192x192.png';
  const baseWaUrl = formatWhatsAppUrl(adminWaPhone);
  const adminWaHref = baseWaUrl
    ? `${baseWaUrl}?text=${encodeURIComponent(
        `Assalamu'alaikum Admin ${schoolName}, saya ingin bertanya terkait Aplikasi Pegawai.`
      )}`
    : '';

  const modalTitle = needsBootstrap
    ? 'Setup Administrator Awal'
    : activeMode === 'forgot_request'
    ? 'Lupa Password'
    : activeMode === 'forgot_confirm'
    ? 'Atur Ulang Password'
    : 'Masuk ke Akun';

  const modalSubtitle = needsBootstrap
    ? 'Buat akun Administrator pertama'
    : activeMode === 'forgot_request'
    ? 'Pemulihan password mandiri'
    : activeMode === 'forgot_confirm'
    ? 'Masukkan kode OTP WhatsApp Anda'
    : schoolName;

  return (
    <div className="relative min-h-dvh w-full bg-gradient-to-b from-[#EFF5FF] via-[#E4EEFC] to-[#DCE8FA] dark:from-[#162032] dark:via-[#1B273B] dark:to-[#111827] flex items-stretch lg:items-center justify-center lg:p-6 overflow-hidden animate-soft-fade">
      <div className="fixed top-3.5 right-3.5 z-30">
        <ThemeToggleButton variant="floating" />
      </div>

      {/* Unified Welcome Canvas (always stays as background behind login modal) */}
      <div
        className={`relative w-full min-h-dvh lg:min-h-[600px] lg:max-h-[88dvh] lg:max-w-[980px] flex flex-col lg:grid lg:grid-cols-12 bg-gradient-to-b from-[#F3F7FF] via-[#E8F1FD] to-[#E2ECFA] dark:from-[#1E293B] dark:via-[#1A2536] dark:to-[#162032] lg:rounded-[32px] lg:shadow-[0_24px_64px_rgba(6,33,82,0.18)] lg:overflow-hidden lg:border lg:border-white/70 dark:lg:border-slate-700/60 transition-transform duration-300 ${
          showAuthModal ? 'scale-[0.99]' : 'scale-100'
        }`}
        aria-hidden={showAuthModal ? true : undefined}
      >
        {/* Top / Left Text Section */}
        <div className="relative z-20 px-7 pt-8 pb-3 sm:px-10 sm:pt-11 lg:col-span-6 lg:px-12 lg:py-12 lg:flex lg:flex-col lg:justify-between">
          <div>
            {/* App Logo Icon */}
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white shadow-[0_8px_24px_rgba(9,50,117,0.12)] border border-white/90 overflow-hidden flex items-center justify-center mb-5 sm:mb-7">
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
            <h1 className="text-[31px] sm:text-[38px] lg:text-[42px] font-extrabold leading-[1.12] tracking-[-0.025em] text-[#0B1B3B] dark:text-white">
              <span className="block">Aplikasi Pegawai</span>
              <span className="block text-[#1D4ED8] dark:text-sky-300 mt-0.5">
                Ma&apos;had An-Nama&apos;
              </span>
            </h1>

            {/* Subtitle */}
            <p className="mt-3 text-[12.5px] sm:text-[14px] text-slate-600 dark:text-slate-300 leading-[1.55] max-w-[380px] sm:max-w-[430px] lg:max-w-[440px] font-medium">
              Fitur aplikasi : Absensi, Slip Gaji, TTD Kegiatan, KPI, Kontrol kerja, Pengumuman Tanggal-Tanggal Penting, Berita Acara, Profil Pegawai, Surat Perjanjian Kerja, Perizinan, Cuti, Rapot Pegawai, dll.
            </p>
          </div>

          {/* Desktop CTA */}
          <div className="hidden lg:block pt-8">
            <div className="flex items-center gap-3 w-full max-w-[400px]">
              <button
                type="button"
                tabIndex={showAuthModal ? -1 : 0}
                onClick={() => switchMode('login')}
                className="flex-1 min-w-0 min-h-[54px] px-6 rounded-full bg-[#093275] hover:bg-[#062152] active:scale-[0.985] text-white text-[15px] font-bold flex items-center justify-center gap-2 shadow-[0_12px_28px_rgba(9,50,117,0.28)] transition-all cursor-pointer"
              >
                <span>Log In</span>
                <ArrowRight className="w-4.5 h-4.5 shrink-0" />
              </button>
              {adminWaHref ? (
                <a
                  href={adminWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  tabIndex={showAuthModal ? -1 : 0}
                  className="shrink-0 min-h-[54px] px-5 rounded-full bg-white hover:bg-emerald-50 border border-emerald-200 dark:bg-slate-800 dark:hover:bg-slate-700/80 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[14px] font-bold flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(16,185,129,0.12)] transition-all whitespace-nowrap"
                >
                  <MessageCircle className="w-4.5 h-4.5 shrink-0" />
                  <span>Tanya Admin</span>
                </a>
              ) : (
                <button
                  type="button"
                  tabIndex={showAuthModal ? -1 : 0}
                  onClick={() => setWaHint(true)}
                  className="shrink-0 min-h-[54px] px-5 rounded-full bg-white hover:bg-emerald-50 border border-emerald-200 dark:bg-slate-800 dark:hover:bg-slate-700/80 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[14px] font-bold flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(16,185,129,0.12)] transition-all whitespace-nowrap cursor-pointer"
                >
                  <MessageCircle className="w-4.5 h-4.5 shrink-0" />
                  <span>Tanya Admin</span>
                </button>
              )}
            </div>
            {waHint && !adminWaHref && (
              <p className="mt-2.5 text-xs text-amber-700 dark:text-amber-300 font-medium">
                Nomor WhatsApp Admin belum diatur di Pengaturan Master Data.
              </p>
            )}
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 font-semibold tracking-[0.01em]">
              Kokoh Aqidahnya, Tepat Ibadahnya, Mulia Akhlaknya
            </p>
            <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500 font-semibold font-mono-tabular">
              Versi Aplikasi V.{appVersion}
            </p>
          </div>
        </div>

        {/* Middle / Right Seamless 3D Illustration */}
        <div className="relative flex-1 flex flex-col justify-end lg:col-span-6 lg:h-full overflow-hidden -mt-12 lg:mt-0">
          <div className="relative w-full max-w-[540px] lg:max-w-none mx-auto aspect-[3/4] lg:aspect-auto lg:h-full">
            <img
              src={heroIllustration}
              alt={`Ilustrasi Pegawai ${schoolName}`}
              className="w-full h-full object-cover object-bottom lg:object-center select-none dark:brightness-90"
            />
            {/* Soft top fade so sky blends seamlessly into headline backdrop */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#EDF3FE] via-[#EDF3FE]/75 to-transparent dark:from-[#1B2638] dark:via-[#1B2638]/80 lg:hidden" />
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
            <div className="bg-white dark:bg-[#1E293B] px-5 sm:px-7 pt-3 pb-7 sm:pb-8 flex flex-col items-center">
              <div className="flex items-center gap-2.5 w-full max-w-sm">
                <button
                  type="button"
                  tabIndex={showAuthModal ? -1 : 0}
                  onClick={() => switchMode('login')}
                  className="flex-1 min-w-0 min-h-[52px] px-4 rounded-full bg-[#093275] hover:bg-[#062152] active:scale-[0.985] text-white text-[14.5px] font-bold flex items-center justify-center gap-2 shadow-[0_12px_28px_rgba(9,50,117,0.26)] transition-all cursor-pointer"
                >
                  <span>Log In</span>
                  <ArrowRight className="w-4.5 h-4.5 shrink-0" />
                </button>
                {adminWaHref ? (
                  <a
                    href={adminWaHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    tabIndex={showAuthModal ? -1 : 0}
                    className="shrink-0 min-h-[52px] px-4 sm:px-5 rounded-full bg-white hover:bg-emerald-50 border border-emerald-200 dark:bg-slate-800 dark:hover:bg-slate-700/80 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[13.5px] sm:text-[14px] font-bold flex items-center justify-center gap-1.5 shadow-[0_6px_18px_rgba(16,185,129,0.12)] transition-all whitespace-nowrap"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>Tanya Admin</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    tabIndex={showAuthModal ? -1 : 0}
                    onClick={() => setWaHint(true)}
                    className="shrink-0 min-h-[52px] px-4 sm:px-5 rounded-full bg-white hover:bg-emerald-50 border border-emerald-200 dark:bg-slate-800 dark:hover:bg-slate-700/80 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[13.5px] sm:text-[14px] font-bold flex items-center justify-center gap-1.5 shadow-[0_6px_18px_rgba(16,185,129,0.12)] transition-all whitespace-nowrap cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>Tanya Admin</span>
                  </button>
                )}
              </div>
              {waHint && !adminWaHref && (
                <p className="mt-2.5 text-[11px] text-amber-700 dark:text-amber-300 font-medium text-center">
                  Nomor WhatsApp Admin belum diatur di Pengaturan Master Data.
                </p>
              )}
              <p className="mt-4 text-[11.5px] text-slate-500 dark:text-slate-400 font-semibold text-center tracking-[0.01em]">
                Kokoh Aqidahnya, Tepat Ibadahnya, Mulia Akhlaknya
              </p>
              <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500 font-semibold text-center font-mono-tabular">
                Versi Aplikasi V.{appVersion}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Login / Forgot Password / Bootstrap Modal Overlay IN FRONT of Welcome Screen */}
      {showAuthModal && (
        <div
          className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-3 sm:p-6 bg-[#0B1B3B]/35 dark:bg-[#070E1A]/60 backdrop-blur-[6px] animate-soft-fade"
          onClick={(e) => {
            if (e.target === e.currentTarget && !needsBootstrap && !loading) {
              switchMode('welcome');
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={modalTitle}
            className="w-full max-w-[420px] max-h-[90dvh] overflow-y-auto bg-white rounded-[28px] shadow-[0_24px_64px_rgba(6,33,82,0.28)] border border-white/80 dark:border-slate-600/50 animate-modal-rise"
          >
            {/* Clean Modal Header */}
            <div className="px-6 pt-6 pb-4 flex items-start justify-between gap-3 border-b border-slate-100">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-slate-50 border border-slate-200/80 overflow-hidden flex items-center justify-center shrink-0">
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
                <div className="min-w-0">
                  <h2 className="text-[17px] font-extrabold text-[#0B1B3B] tracking-tight truncate">
                    {modalTitle}
                  </h2>
                  <p className="text-xs text-[#6B7280] font-medium truncate mt-0.5">
                    {modalSubtitle}
                  </p>
                </div>
              </div>
              {!needsBootstrap && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => switchMode('welcome')}
                  aria-label="Tutup jendela login"
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-700 flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="p-6 space-y-4">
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
                className="w-full py-3 rounded-full bg-[#093275] hover:bg-[#062152] active:scale-[0.99] text-white text-sm font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-50 min-h-[48px] shadow-[0_8px_20px_rgba(9,50,117,0.22)] cursor-pointer"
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
                className="w-full py-3 rounded-full bg-[#093275] hover:bg-[#062152] active:scale-[0.99] text-white text-sm font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-50 min-h-[48px] shadow-[0_8px_20px_rgba(9,50,117,0.22)] cursor-pointer"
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
                className="w-full py-3 rounded-full bg-[#093275] hover:bg-[#062152] active:scale-[0.99] text-white text-sm font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-50 min-h-[48px] shadow-[0_8px_20px_rgba(9,50,117,0.22)] cursor-pointer"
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
                className="w-full py-3 rounded-full bg-[#093275] hover:bg-[#062152] active:scale-[0.99] text-white text-sm font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-50 min-h-[48px] shadow-[0_8px_20px_rgba(9,50,117,0.22)] cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                {loading ? 'Memeriksa Akun...' : 'Masuk Aplikasi'}
              </button>

              <p className="text-[11px] text-[#6B7280] text-center leading-relaxed pt-1">
                Akun login didaftarkan oleh Administrator. Gunakan <strong>Lupa Password?</strong> jika lupa kata sandi.
              </p>
              <p className="text-[11px] text-slate-400 text-center font-semibold font-mono-tabular">
                Versi Aplikasi V.{appVersion}
              </p>
            </form>
          )}

          <PWAInstallButton variant="banner" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
