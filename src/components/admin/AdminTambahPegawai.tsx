import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Camera,
  CheckCircle2,
  ClipboardList,
  Copy,
  DollarSign,
  Download,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  MessageCircle,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import {
  deleteAttendanceRecord,
  deleteCutiRecord,
  deleteIzinRecord,
  deleteStaffRecord,
  resetStaffPassword,
  revealStaffPassword,
  reviewCutiStage1Admin,
  reviewIzinRequest,
  saveStaffRecord,
  updateAttendanceRecord,
  updateCutiRecord,
  updateIzinRecord,
  uploadStaffDocument,
} from '../../lib/apiService';
import { downloadSuratCutiPdf, downloadSuratIzinPdf } from '../../lib/pdf';
import {
  computeDurationLabel,
  createDefaultSchedule,
  formatRupiah,
  formatTanggalID,
  formatWhatsAppUrl,
  generateId,
  getAcademicYearOptions,
  getAttendancePeriodDates,
  getContractCountdownInfo,
  getCurrentAcademicYear,
  getJakartaDateParts,
  getStatusBadgeClass,
  HARI_LIST,
  isKepalaUnitJabatan,
  NAMA_BULAN,
  sanitizeSafeUrl,
} from '../../lib/utils';
import type {
  AttendanceRecord,
  CutiRequest,
  DayKey,
  GeofenceLocation,
  IzinRequest,
  JenisPegawai,
  PayrollRecord,
  StaffProfile,
  StaffRole,
  StatusAkun,
  StatusPegawai,
  WeeklySchedule,
} from '../../types/app';
import { useRegisterBackOverlay } from '../../hooks/useDashboardBackNavigation';
import { DokumentasiModal, type DokumentasiPreviewItem } from '../DokumentasiModal';
import { SuratPerizinanModal, type SuratPerizinanTarget } from '../SuratPerizinanModal';

interface AdminTambahPegawaiProps {
  schoolName?: string;
  schoolLogoUrl?: string;
  staffList: StaffProfile[];
  geofences: GeofenceLocation[];
  attendanceList?: AttendanceRecord[];
  payrollList?: PayrollRecord[];
  izinList?: IzinRequest[];
  cutiList?: CutiRequest[];
  onOpenEmployeeView?: (staff: StaffProfile) => void;
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

const JENIS_PEGAWAI_LIST: JenisPegawai[] = [
  'Pegawai Tetap',
  'Pegawai Kontrak 1',
  'Pegawai Kontrak 2',
  'Pegawai Freelance',
  'Training',
];

const INITIAL_FORM = () => ({
  id: generateId('stf'),
  uid: '',
  username: '',
  namaLengkap: '',
  email: '',
  noWa: '',
  niy: '',
  tempatLahir: '',
  tanggalLahir: '',
  alamatRumah: '',
  pendidikanTerakhir: 'S1',
  jabatan: '',
  jenisPegawai: 'Pegawai Tetap' as JenisPegawai,
  statusPegawai: 'Aktif' as StatusPegawai,
  statusAkun: 'Aktif' as StatusAkun,
  role: 'Pegawai' as StaffRole,
  isKepalaUnit: false,
  mustChangePassword: true,
  tanggalMulaiBekerja: getJakartaDateParts().isoDate,
  tanggalAkhirKontrak: '',
  statusKontrak: 'Tetap',
  dokumenSpkUrl: '',
  dokumenPedomanUrl: '',
  dokumenPendukungUrl: '',
  fotoProfilUrl: '',
  jadwalKerja: createDefaultSchedule(),
  noRekening: '',
  namaBank: '',
  catatanProfil: '',
  cutiJatahTahunan: 12,
  gajiPokokDefault: 0,
  tunjanganPendidikanDefault: 0,
  tunjanganJabatanDefault: 0,
  tarifKehadiranDefault: 0,
  tarifFreelanceDefault: 0,
  tarifLemburDefault: 0,
  fasilitasNonTunaiDefault: 0,
  allowedGeofenceIds: [] as string[],
});

export const AdminTambahPegawai: React.FC<AdminTambahPegawaiProps> = ({
  schoolName = "Ma'had An-Nama'",
  schoolLogoUrl = '',
  staffList,
  geofences,
  attendanceList = [],
  payrollList = [],
  izinList = [],
  cutiList = [],
  onOpenEmployeeView,
  onRefresh,
  onFeedback,
}) => {
  const [search, setSearch] = useState('');
  const [filterJenis, setFilterJenis] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');

  const [showForm, setShowForm] = useState(false);
  const [isNew, setIsNew] = useState(true);
  const [form, setForm] = useState(INITIAL_FORM);
  const [tempPassword, setTempPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [viewProfile, setViewProfile] = useState<StaffProfile | null>(null);
  const [viewSalaryStaff, setViewSalaryStaff] = useState<StaffProfile | null>(null);
  const [viewRiwayatStaff, setViewRiwayatStaff] = useState<StaffProfile | null>(null);
  const [riwayatTab, setRiwayatTab] = useState<'absensi' | 'perizinan'>('absensi');
  const [attTaFilter, setAttTaFilter] = useState<string>(getCurrentAcademicYear());
  const [attMonthFilter, setAttMonthFilter] = useState<number | 'ALL'>('ALL');
  const [editingAtt, setEditingAtt] = useState<AttendanceRecord | null>(null);
  const [editAttForm, setEditAttForm] = useState({
    tanggal: '',
    jamCheckIn: '',
    jamCheckOut: '',
    statusMasuk: 'Tepat Waktu',
    statusPulang: '',
    statusHari: 'Sudah Check Out',
    lokasiMasukNama: '',
    materiPengajaran: '',
  });
  const [savingAtt, setSavingAtt] = useState(false);
  const [confirmDeleteAtt, setConfirmDeleteAtt] = useState<AttendanceRecord | null>(null);
  const [deletingAtt, setDeletingAtt] = useState(false);
  const [editingIzin, setEditingIzin] = useState<IzinRequest | null>(null);
  const [editIzinForm, setEditIzinForm] = useState({
    tanggal: '',
    jenisIzin: 'Sakit',
    alasan: '',
    tugasDilimpahkan: '',
    status: 'MENUNGGU' as IzinRequest['status'],
    catatanAdmin: '',
  });
  const [savingIzin, setSavingIzin] = useState(false);
  const [confirmDeleteIzin, setConfirmDeleteIzin] = useState<IzinRequest | null>(null);
  const [deletingIzin, setDeletingIzin] = useState(false);
  const [editingCuti, setEditingCuti] = useState<CutiRequest | null>(null);
  const [editCutiForm, setEditCutiForm] = useState({
    tanggalMulai: '',
    tanggalBerakhir: '',
    jumlahHari: 1,
    jenisCuti: 'Cuti Tahunan',
    alasan: '',
    tugasDilimpahkan: '',
    statusKepalaUnit: 'MENUNGGU' as CutiRequest['statusKepalaUnit'],
    statusAdmin: 'MENUNGGU' as CutiRequest['statusAdmin'],
    catatanAdmin: '',
  });
  const [savingCuti, setSavingCuti] = useState(false);
  const [confirmDeleteCuti, setConfirmDeleteCuti] = useState<CutiRequest | null>(null);
  const [deletingCuti, setDeletingCuti] = useState(false);
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);
  const [docPreview, setDocPreview] = useState<DokumentasiPreviewItem | null>(null);
  const [viewingPermitForm, setViewingPermitForm] = useState<SuratPerizinanTarget | null>(null);
  const [confirmDeleteStaff, setConfirmDeleteStaff] = useState<StaffProfile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [revealedPasswords, setRevealedPasswords] = useState<
    Record<string, { loading?: boolean; visible: boolean; value: string | null; note?: string }>
  >({});
  const [showAllPasswordsModal, setShowAllPasswordsModal] = useState(false);
  const [allPwdSearch, setAllPwdSearch] = useState('');
  const [passwordModalStaff, setPasswordModalStaff] = useState<StaffProfile | null>(null);
  const [resetPwdValue, setResetPwdValue] = useState('');
  const [resetPwdMustChange, setResetPwdMustChange] = useState(true);
  const [showResetPwdInput, setShowResetPwdInput] = useState(true);
  const [savingResetPwd, setSavingResetPwd] = useState(false);

  const closeFormModal = () => {
    setShowForm(false);
    setShowFormPassword(false);
    setRevealedPasswords({});
  };

  const closeAllPasswordsModal = () => {
    setShowAllPasswordsModal(false);
    setAllPwdSearch('');
    setRevealedPasswords({});
  };

  const closePasswordModal = () => {
    setPasswordModalStaff(null);
    setResetPwdValue('');
    if (!showAllPasswordsModal) {
      setRevealedPasswords({});
    }
  };

  useRegisterBackOverlay(showForm, closeFormModal);
  useRegisterBackOverlay(showAllPasswordsModal, closeAllPasswordsModal);
  useRegisterBackOverlay(Boolean(passwordModalStaff), closePasswordModal);
  useRegisterBackOverlay(Boolean(viewProfile), () => setViewProfile(null));
  useRegisterBackOverlay(Boolean(viewSalaryStaff), () => setViewSalaryStaff(null));
  useRegisterBackOverlay(Boolean(viewRiwayatStaff), () => setViewRiwayatStaff(null));
  useRegisterBackOverlay(Boolean(viewingPermitForm), () => setViewingPermitForm(null));
  useRegisterBackOverlay(Boolean(editingAtt), () => setEditingAtt(null));
  useRegisterBackOverlay(Boolean(confirmDeleteAtt), () => setConfirmDeleteAtt(null));
  useRegisterBackOverlay(Boolean(editingIzin), () => setEditingIzin(null));
  useRegisterBackOverlay(Boolean(confirmDeleteIzin), () => setConfirmDeleteIzin(null));
  useRegisterBackOverlay(Boolean(editingCuti), () => setEditingCuti(null));
  useRegisterBackOverlay(Boolean(confirmDeleteCuti), () => setConfirmDeleteCuti(null));
  useRegisterBackOverlay(Boolean(confirmDeleteStaff), () => setConfirmDeleteStaff(null));

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staffList.filter((s) => {
      if (filterJenis !== 'ALL' && s.jenisPegawai !== filterJenis) return false;
      if (filterStatus !== 'ALL' && s.statusPegawai !== filterStatus && s.statusAkun !== filterStatus) return false;
      if (!q) return true;
      return (
        s.namaLengkap.toLowerCase().includes(q) ||
        (s.username || '').toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.niy || '').toLowerCase().includes(q) ||
        s.jabatan.toLowerCase().includes(q)
      );
    });
  }, [staffList, search, filterJenis, filterStatus]);

  const contractSummary = useMemo(
    () => computeDurationLabel(form.tanggalMulaiBekerja, form.tanggalAkhirKontrak),
    [form.tanggalMulaiBekerja, form.tanggalAkhirKontrak]
  );

  const openAddForm = () => {
    setIsNew(true);
    setForm(INITIAL_FORM());
    setTempPassword('');
    setShowFormPassword(false);
    setRevealedPasswords({});
    setShowForm(true);
  };

  const openEditForm = (s: StaffProfile) => {
    setIsNew(false);
    setForm({
      id: s.id,
      uid: s.uid || '',
      username: s.username || '',
      namaLengkap: s.namaLengkap,
      email: s.email || '',
      noWa: s.noWa || '',
      niy: s.niy || '',
      tempatLahir: s.tempatLahir || '',
      tanggalLahir: s.tanggalLahir || '',
      alamatRumah: s.alamatRumah || '',
      pendidikanTerakhir: s.pendidikanTerakhir || 'S1',
      jabatan: s.jabatan,
      jenisPegawai: s.jenisPegawai,
      statusPegawai: s.statusPegawai,
      statusAkun: s.statusAkun,
      role: s.role,
      isKepalaUnit: Boolean(s.isKepalaUnit),
      mustChangePassword: Boolean(s.mustChangePassword),
      tanggalMulaiBekerja: s.tanggalMulaiBekerja || '',
      tanggalAkhirKontrak: s.tanggalAkhirKontrak || '',
      statusKontrak: s.statusKontrak || 'Tetap',
      dokumenSpkUrl: s.dokumenSpkUrl || '',
      dokumenPedomanUrl: s.dokumenPedomanUrl || '',
      dokumenPendukungUrl: s.dokumenPendukungUrl || '',
      fotoProfilUrl: s.fotoProfilUrl || '',
      jadwalKerja: s.jadwalKerja ? { ...createDefaultSchedule(), ...s.jadwalKerja } : createDefaultSchedule(),
      noRekening: s.noRekening || '',
      namaBank: s.namaBank || '',
      catatanProfil: s.catatanProfil || '',
      cutiJatahTahunan: Number(s.cutiJatahTahunan ?? 12),
      gajiPokokDefault: Number(s.gajiPokokDefault ?? 0),
      tunjanganPendidikanDefault: Number(s.tunjanganPendidikanDefault ?? 0),
      tunjanganJabatanDefault: Number(s.tunjanganJabatanDefault ?? 0),
      tarifKehadiranDefault: Number(s.tarifKehadiranDefault ?? 0),
      tarifFreelanceDefault: Number(s.tarifFreelanceDefault ?? 0),
      tarifLemburDefault: Number(s.tarifLemburDefault ?? 0),
      fasilitasNonTunaiDefault: Number(s.fasilitasNonTunaiDefault ?? 0),
      allowedGeofenceIds: s.allowedGeofenceIds || [],
    });
    setTempPassword('');
    setShowFormPassword(false);
    setRevealedPasswords({});
    setShowForm(true);
  };

  const handleToggleRevealPassword = async (staffId: string) => {
    const current = revealedPasswords[staffId];
    if (current?.loading) return;
    if (current?.visible) {
      setRevealedPasswords((prev) => ({
        ...prev,
        [staffId]: { ...prev[staffId], visible: false },
      }));
      return;
    }
    if (current && current.value !== null && !current.note) {
      setRevealedPasswords((prev) => ({
        ...prev,
        [staffId]: { ...prev[staffId], visible: true },
      }));
      return;
    }
    setRevealedPasswords((prev) => ({
      ...prev,
      [staffId]: { loading: true, visible: false, value: null },
    }));
    try {
      const res = await revealStaffPassword(staffId);
      setRevealedPasswords((prev) => ({
        ...prev,
        [staffId]: {
          loading: false,
          visible: true,
          value: res.password,
          note: res.available ? undefined : res.message || 'Password belum tersimpan.',
        },
      }));
    } catch (err) {
      setRevealedPasswords((prev) => ({
        ...prev,
        [staffId]: { loading: false, visible: false, value: null },
      }));
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menampilkan password pegawai.');
    }
  };

  const handleCopyPassword = async (pwd: string, nama: string) => {
    try {
      await navigator.clipboard.writeText(pwd);
      onFeedback('ok', `Password ${nama} berhasil disalin.`);
    } catch {
      onFeedback('err', 'Browser tidak mengizinkan salin otomatis. Silakan blok dan salin manual.');
    }
  };

  const openResetPasswordModal = (s: StaffProfile) => {
    setPasswordModalStaff(s);
    setResetPwdValue('');
    setResetPwdMustChange(Boolean(s.mustChangePassword ?? true));
    setShowResetPwdInput(true);
  };

  const generateQuickPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      out += chars[bytes[i] % chars.length];
    }
    setResetPwdValue(out);
    setShowResetPwdInput(true);
  };

  const handleSubmitQuickResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordModalStaff) return;
    if (resetPwdValue.length < 2) {
      onFeedback('err', 'Password baru minimal 2 karakter.');
      return;
    }
    setSavingResetPwd(true);
    try {
      const target = passwordModalStaff;
      await resetStaffPassword(target.id, resetPwdValue, resetPwdMustChange);
      setRevealedPasswords((prev) => ({
        ...prev,
        [target.id]: { loading: false, visible: true, value: resetPwdValue },
      }));
      setResetPwdValue('');
      await onRefresh();
      onFeedback('ok', `Password ${target.namaLengkap} (@${target.username}) berhasil direset dan tersimpan.`);
      setPasswordModalStaff(null);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal mereset password pegawai.');
    } finally {
      setSavingResetPwd(false);
    }
  };

  const handleScheduleChange = (day: DayKey, field: 'jamMasuk' | 'jamPulang', value: string) => {
    setForm((prev) => ({
      ...prev,
      jadwalKerja: {
        ...prev.jadwalKerja,
        [day]: {
          ...prev.jadwalKerja[day],
          [field]: value,
        },
      },
    }));
  };

  const applyStandardSchedule = () => {
    setForm((prev) => ({
      ...prev,
      jadwalKerja: createDefaultSchedule(),
    }));
  };

  const handleUploadDoc = async (
    file: File | undefined,
    field: 'fotoProfilUrl'
  ) => {
    if (!file) return;
    setUploadingField(field);
    try {
      const folder = 'profile_photo';
      const url = await uploadStaffDocument(file, folder);
      setForm((prev) => ({ ...prev, [field]: url }));
      onFeedback('ok', `Foto profil ${file.name} berhasil diunggah (terkompres).`);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal mengunggah foto profil.');
    } finally {
      setUploadingField(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUsername = form.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (!form.namaLengkap.trim() || !cleanUsername || !form.jabatan.trim()) {
      onFeedback('err', 'Nama lengkap, username login, dan jabatan wajib diisi.');
      return;
    }
    if (cleanUsername.length < 3) {
      onFeedback('err', 'Username login minimal 3 karakter (huruf kecil, angka, titik, atau underscore).');
      return;
    }
    if (isNew && tempPassword.length < 2) {
      onFeedback('err', 'Password awal pegawai wajib diisi minimal 2 karakter.');
      return;
    }
    if (!isNew && tempPassword.length > 0 && tempPassword.length < 2) {
      onFeedback('err', 'Password baru minimal 2 karakter.');
      return;
    }

    setSaving(true);
    try {
      await saveStaffRecord(
        {
          id: form.id,
          uid: form.uid || form.id,
          username: cleanUsername,
          namaLengkap: form.namaLengkap.trim(),
          email: form.email.trim().toLowerCase(),
          noWa: form.noWa.trim(),
          niy: form.niy.trim(),
          tempatLahir: form.tempatLahir.trim(),
          tanggalLahir: form.tanggalLahir,
          alamatRumah: form.alamatRumah.trim(),
          pendidikanTerakhir: form.pendidikanTerakhir.trim(),
          jabatan: form.jabatan.trim(),
          jenisPegawai: form.jenisPegawai,
          statusPegawai: form.statusPegawai,
          statusAkun: form.statusAkun,
          role: form.role,
          isKepalaUnit: Boolean(form.isKepalaUnit),
          mustChangePassword: form.mustChangePassword,
          tanggalMulaiBekerja: form.tanggalMulaiBekerja,
          tanggalAkhirKontrak: form.tanggalAkhirKontrak,
          statusKontrak: form.statusKontrak.trim() || form.jenisPegawai,
          dokumenSpkUrl: form.dokumenSpkUrl,
          dokumenPedomanUrl: form.dokumenPedomanUrl,
          dokumenPendukungUrl: form.dokumenPendukungUrl,
          fotoProfilUrl: form.fotoProfilUrl.trim(),
          jadwalKerja: form.jadwalKerja as WeeklySchedule,
          noRekening: form.noRekening.trim(),
          namaBank: form.namaBank.trim(),
          catatanProfil: form.catatanProfil.trim(),
          cutiJatahTahunan: Number.isFinite(Number(form.cutiJatahTahunan))
            ? Math.max(0, Math.min(60, Math.floor(Number(form.cutiJatahTahunan))))
            : 12,
          gajiPokokDefault: Number(form.gajiPokokDefault) || 0,
          tunjanganPendidikanDefault: Number(form.tunjanganPendidikanDefault) || 0,
          tunjanganJabatanDefault: Number(form.tunjanganJabatanDefault) || 0,
          tarifKehadiranDefault: Number(form.tarifKehadiranDefault) || 0,
          tarifFreelanceDefault: Number(form.tarifFreelanceDefault) || 0,
          tarifLemburDefault: Number(form.tarifLemburDefault) || 0,
          fasilitasNonTunaiDefault: Number(form.fasilitasNonTunaiDefault) || 0,
          allowedGeofenceIds: form.allowedGeofenceIds,
        },
        isNew,
        tempPassword || undefined
      );

      setShowForm(false);
      setTempPassword('');
      await onRefresh();
      onFeedback(
        'ok',
        `Data pegawai ${form.namaLengkap} (@${cleanUsername}) berhasil ${isNew ? 'didaftarkan' : 'diperbarui'}.`
      );
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan data pegawai.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (s: StaffProfile) => {
    const activating = s.statusAkun !== 'Aktif' || s.statusPegawai !== 'Aktif';
    setSaving(true);
    try {
      await saveStaffRecord(
        {
          id: s.id,
          uid: s.uid,
          username: s.username,
          namaLengkap: s.namaLengkap,
          email: s.email,
          noWa: s.noWa,
          niy: s.niy,
          tempatLahir: s.tempatLahir,
          tanggalLahir: s.tanggalLahir,
          alamatRumah: s.alamatRumah,
          pendidikanTerakhir: s.pendidikanTerakhir,
          jabatan: s.jabatan,
          jenisPegawai: s.jenisPegawai,
          statusPegawai: activating ? 'Aktif' : 'Tidak Aktif',
          statusAkun: activating ? 'Aktif' : 'Tidak Aktif',
          role: s.role,
          isKepalaUnit: Boolean(s.isKepalaUnit),
          mustChangePassword: s.mustChangePassword,
          tanggalMulaiBekerja: s.tanggalMulaiBekerja,
          tanggalAkhirKontrak: s.tanggalAkhirKontrak,
          statusKontrak: s.statusKontrak,
          dokumenSpkUrl: s.dokumenSpkUrl,
          dokumenPedomanUrl: s.dokumenPedomanUrl,
          dokumenPendukungUrl: s.dokumenPendukungUrl,
          fotoProfilUrl: s.fotoProfilUrl || '',
          jadwalKerja: s.jadwalKerja,
          noRekening: s.noRekening,
          namaBank: s.namaBank,
          catatanProfil: s.catatanProfil,
          cutiJatahTahunan: s.cutiJatahTahunan,
          gajiPokokDefault: s.gajiPokokDefault,
          tunjanganPendidikanDefault: s.tunjanganPendidikanDefault,
          tunjanganJabatanDefault: s.tunjanganJabatanDefault,
          tarifKehadiranDefault: s.tarifKehadiranDefault,
          tarifFreelanceDefault: s.tarifFreelanceDefault,
          tarifLemburDefault: s.tarifLemburDefault,
          fasilitasNonTunaiDefault: s.fasilitasNonTunaiDefault,
          allowedGeofenceIds: s.allowedGeofenceIds,
        },
        false
      );
      await onRefresh();
      onFeedback(
        'ok',
        activating
          ? `Pegawai ${s.namaLengkap} telah diaktifkan kembali.`
          : `Pegawai ${s.namaLengkap} dinonaktifkan (seluruh riwayat tetap tersimpan).`
      );
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal mengubah status pegawai.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteStaff = async () => {
    if (!confirmDeleteStaff) return;
    setDeleting(true);
    try {
      await deleteStaffRecord(confirmDeleteStaff.id);
      const deletedName = confirmDeleteStaff.namaLengkap;
      setConfirmDeleteStaff(null);
      if (viewProfile?.id === confirmDeleteStaff.id) {
        setViewProfile(null);
      }
      await onRefresh();
      onFeedback('ok', `Profil pegawai ${deletedName} berhasil dihapus.`);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menghapus profil pegawai.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {showAllPasswordsModal ? (
        <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-start gap-2.5 min-w-0">
              <button
                type="button"
                onClick={closeAllPasswordsModal}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#093275] text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Kembali
              </button>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#1F2937] flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#093275] shrink-0" />
                  <span>Reset &amp; Lihat Password Semua Pegawai</span>
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Klik ikon mata untuk melihat password akun pegawai, menyalin, atau mereset password baru.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={allPwdSearch}
                onChange={(e) => setAllPwdSearch(e.target.value)}
                placeholder="Cari nama, username, atau jabatan pegawai..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
            </div>
            <span className="text-xs text-[#6B7280] shrink-0 px-1 tabular-nums">
              Total:{' '}
              <strong className="text-[#1F2937]">
                {
                  staffList.filter((s) => {
                    const q = allPwdSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      s.namaLengkap.toLowerCase().includes(q) ||
                      (s.username || '').toLowerCase().includes(q) ||
                      s.jabatan.toLowerCase().includes(q)
                    );
                  }).length
                }
              </strong>{' '}
              pegawai
            </span>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#093275] text-white">
                <tr>
                  <th className="py-3 px-3.5">Pegawai</th>
                  <th className="py-3 px-3.5">Username</th>
                  <th className="py-3 px-3.5">Password Saat Ini</th>
                  <th className="py-3 px-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffList
                  .filter((s) => {
                    const q = allPwdSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      s.namaLengkap.toLowerCase().includes(q) ||
                      (s.username || '').toLowerCase().includes(q) ||
                      s.jabatan.toLowerCase().includes(q)
                    );
                  })
                  .map((s) => {
                    const entry = revealedPasswords[s.id];
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-3.5">
                          <div className="font-semibold text-[#1F2937]">{s.namaLengkap}</div>
                          <div className="text-[11px] text-[#6B7280]">{s.jabatan}</div>
                        </td>
                        <td className="py-3 px-3.5 font-mono-tabular text-[#093275] font-semibold">
                          @{s.username || '-'}
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {entry?.visible ? (
                              entry.value !== null ? (
                                <span className="px-2 py-1 rounded-lg bg-indigo-50 border border-indigo-200 font-mono-tabular font-bold text-indigo-900 select-all">
                                  {entry.value}
                                </span>
                              ) : (
                                <span className="text-[11px] text-amber-700 font-medium">
                                  {entry.note || 'Belum tersimpan — reset dulu'}
                                </span>
                              )
                            ) : s.hasSavedPassword === false ? (
                              <span className="text-[11px] text-amber-700">
                                Belum tersimpan (reset untuk melihat)
                              </span>
                            ) : (
                              <span className="font-mono-tabular tracking-widest text-slate-400">••••••••</span>
                            )}

                            <button
                              type="button"
                              onClick={() => void handleToggleRevealPassword(s.id)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-[#093275] inline-flex items-center gap-1 whitespace-nowrap"
                              title={entry?.visible ? 'Sembunyikan password' : 'Lihat password'}
                            >
                              {entry?.visible ? (
                                <>
                                  <EyeOff className="w-3 h-3" /> Tutup
                                </>
                              ) : (
                                <>
                                  <Eye className="w-3 h-3" /> {entry?.loading ? '...' : 'Lihat'}
                                </>
                              )}
                            </button>

                            {entry?.visible && entry.value && (
                              <button
                                type="button"
                                onClick={() => void handleCopyPassword(entry.value!, s.namaLengkap)}
                                className="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <Copy className="w-3 h-3" /> Salin
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => openResetPasswordModal(s)}
                            className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#093275] border border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <KeyRound className="w-3 h-3" /> Reset Password
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      ) : viewRiwayatStaff ? (() => {
        const staffAttAll = attendanceList
          .filter((a) => a.staffId === viewRiwayatStaff.id)
          .sort((a, b) => b.tanggal.localeCompare(a.tanggal));
        const [startYearStr, endYearStr] = attTaFilter.split('/');
        const startYear = Number(startYearStr) || getJakartaDateParts().year;
        const endYear = Number(endYearStr) || startYear + 1;

        let filteredAtt: AttendanceRecord[] = [];
        let periodDescription = '';
        if (attMonthFilter === 'ALL') {
          const minIso = `${startYear}-07-01`;
          const maxIso = `${endYear}-06-30`;
          filteredAtt = staffAttAll.filter((a) => a.tanggal >= minIso && a.tanggal <= maxIso);
          periodDescription = `Tahun Ajaran ${attTaFilter} (Juli ${startYear} – Juni ${endYear})`;
        } else {
          const targetYear = attMonthFilter >= 7 ? startYear : endYear;
          const periodSet = new Set(getAttendancePeriodDates(attMonthFilter, targetYear));
          filteredAtt = staffAttAll.filter((a) => periodSet.has(a.tanggal));
          const prevMonthName = NAMA_BULAN[attMonthFilter === 1 ? 11 : attMonthFilter - 2];
          const currMonthName = NAMA_BULAN[attMonthFilter - 1];
          periodDescription = `Periode 26 ${prevMonthName} s/d 25 ${currMonthName} ${targetYear}`;
        }

        const totalTepat = filteredAtt.filter((a) => a.statusMasuk === 'Tepat Waktu').length;
        const totalTelat = filteredAtt.filter((a) => a.statusMasuk === 'Terlambat').length;

        const staffCuti = cutiList
          .filter((c) => c.staffId === viewRiwayatStaff.id)
          .sort((a, b) => b.tanggalMulai.localeCompare(a.tanggalMulai));
        const staffIzin = izinList
          .filter((i) => i.staffId === viewRiwayatStaff.id)
          .sort((a, b) => b.tanggal.localeCompare(a.tanggal));

        return (
          <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-start gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setViewRiwayatStaff(null)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#093275] text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Kembali
                </button>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#1F2937] flex items-center gap-2 truncate">
                    <CalendarClock className="w-4 h-4 text-[#093275] shrink-0" />
                    <span className="truncate">Riwayat Kehadiran &amp; Perizinan — {viewRiwayatStaff.namaLengkap}</span>
                  </h3>
                  <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                    {viewRiwayatStaff.jabatan} · {filteredAtt.length} absensi · {staffCuti.length + staffIzin.length} perizinan
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setRiwayatTab('absensi')}
                className={`flex-1 min-w-[160px] py-2.5 px-3.5 rounded-xl text-xs font-bold transition-colors ${
                  riwayatTab === 'absensi'
                    ? 'bg-[#093275] text-white shadow-sm'
                    : 'bg-slate-50 text-[#1F2937] border border-slate-200 hover:bg-slate-100'
                }`}
              >
                Riwayat Absensi ({filteredAtt.length})
              </button>
              <button
                type="button"
                onClick={() => setRiwayatTab('perizinan')}
                className={`flex-1 min-w-[160px] py-2.5 px-3.5 rounded-xl text-xs font-bold transition-colors ${
                  riwayatTab === 'perizinan'
                    ? 'bg-[#093275] text-white shadow-sm'
                    : 'bg-slate-50 text-[#1F2937] border border-slate-200 hover:bg-slate-100'
                }`}
              >
                Riwayat Perizinan ({staffCuti.length + staffIzin.length})
              </button>
            </div>

            <div className="text-xs space-y-4">
              {riwayatTab === 'absensi' ? (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                    <div className="grid grid-cols-2 gap-2.5 flex-1">
                      <div>
                        <label className="block text-[10px] font-bold text-[#6B7280] uppercase mb-1">
                          Tahun Ajaran
                        </label>
                        <select
                          value={attTaFilter}
                          onChange={(e) => setAttTaFilter(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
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
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                        >
                          <option value="ALL">Semua Bulan</option>
                          {NAMA_BULAN.map((m, idx) => (
                            <option key={m} value={idx + 1}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pt-1 sm:pt-4">
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-[11px] tabular-nums">
                        TW: {totalTepat}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-bold text-[11px] tabular-nums">
                        Telat: {totalTelat}
                      </span>
                    </div>
                  </div>

                  <p className="text-[11px] font-semibold text-[#093275]">{periodDescription}</p>

                  {filteredAtt.length === 0 ? (
                    <p className="text-center text-[#6B7280] py-8">Belum ada catatan absensi pada periode yang dipilih.</p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-[#093275] text-white">
                          <tr>
                            <th className="py-3 px-3.5">Tanggal</th>
                            <th className="py-3 px-3.5">Masuk</th>
                            <th className="py-3 px-3.5">Pulang</th>
                            <th className="py-3 px-3.5">Lokasi</th>
                            <th className="py-3 px-3.5">Status</th>
                            <th className="py-3 px-3.5 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredAtt.map((a) => (
                            <tr key={a.id} className="hover:bg-slate-50/80 transition-colors">
                              <td className="py-3 px-3.5 font-mono-tabular font-semibold">{formatTanggalID(a.tanggal)}</td>
                              <td className="py-3 px-3.5 font-mono-tabular">
                                <div>{a.jamCheckIn || '-'}</div>
                                <div className="text-[10px] text-[#6B7280]">{a.statusMasuk || '-'}</div>
                                {a.alasanMasukLibur && (
                                  <div className="text-[10px] text-blue-700 mt-0.5 font-sans">
                                    Alasan: {a.alasanMasukLibur}
                                  </div>
                                )}
                                {a.alasanTerlambat && (
                                  <div className="text-[10px] text-amber-700 mt-0.5 font-sans">
                                    Alasan terlambat: {a.alasanTerlambat}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3.5 font-mono-tabular">
                                <div>{a.jamCheckOut || '-'}</div>
                                {a.statusPulang && (
                                  <div className="text-[10px] text-[#6B7280] font-sans">{a.statusPulang}</div>
                                )}
                                {a.alasanPulangCepat && (
                                  <div className="text-[10px] text-rose-700 mt-0.5 font-sans">
                                    Alasan pulang cepat: {a.alasanPulangCepat}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3.5">
                                <div>{a.lokasiMasukNama || '-'}</div>
                                {a.jarakMasukMeter > 0 && (
                                  <div className="text-[10px] text-[#6B7280] tabular-nums">{a.jarakMasukMeter}m</div>
                                )}
                              </td>
                              <td className="py-3 px-3.5">
                                <span
                                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(
                                    a.statusHari
                                  )}`}
                                >
                                  {a.statusHari}
                                </span>
                              </td>
                              <td className="py-3 px-3.5 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingAtt(a);
                                      setEditAttForm({
                                        tanggal: a.tanggal,
                                        jamCheckIn: a.jamCheckIn || '',
                                        jamCheckOut: a.jamCheckOut || '',
                                        statusMasuk: a.statusMasuk || 'Tepat Waktu',
                                        statusPulang: a.statusPulang || '',
                                        statusHari: a.statusHari || 'Sudah Check Out',
                                        lokasiMasukNama: a.lokasiMasukNama || '',
                                        materiPengajaran: a.materiPengajaran || '',
                                      });
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#093275] hover:bg-blue-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <Edit3 className="w-3 h-3" /> Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteAtt(a)}
                                    className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <Trash2 className="w-3 h-3" /> Hapus
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-5">
                  <div>
                    <h4 className="font-bold text-[#1F2937] mb-2">Pengajuan Cuti (2 Tahap Persetujuan)</h4>
                    {staffCuti.length === 0 ? (
                      <p className="text-center text-[#6B7280] bg-slate-50 py-6 rounded-2xl border border-slate-200">
                        Belum ada pengajuan cuti.
                      </p>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                        <table className="w-full text-left border-collapse">
                          <thead className="bg-[#093275] text-white">
                            <tr>
                              <th className="py-3 px-3.5">Tanggal</th>
                              <th className="py-3 px-3.5">Jenis &amp; Alasan</th>
                              <th className="py-3 px-3.5">Pengganti</th>
                              <th className="py-3 px-3.5">Persetujuan</th>
                              <th className="py-3 px-3.5">Status</th>
                              <th className="py-3 px-3.5 text-right">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {staffCuti.map((c) => {
                              const waitingAdmin = c.statusKepalaUnit === 'DISETUJUI' && c.statusAdmin === 'MENUNGGU';
                              return (
                                <tr key={c.id} className="hover:bg-slate-50/80 transition-colors align-top">
                                  <td className="py-3 px-3.5 font-mono-tabular whitespace-nowrap">
                                    <div className="font-semibold text-[#1F2937]">
                                      {formatTanggalID(c.tanggalMulai)} s/d {formatTanggalID(c.tanggalBerakhir)}
                                    </div>
                                    <div className="text-[10px] text-[#6B7280] font-sans">{c.jumlahHari} hari</div>
                                  </td>
                                  <td className="py-3 px-3.5">
                                    <div className="font-bold text-[#1F2937]">{c.jenisCuti}</div>
                                    <div className="text-[11px] text-[#6B7280] mt-0.5">{c.alasan}</div>
                                  </td>
                                  <td className="py-3 px-3.5">
                                    <div className="font-semibold text-[#1F2937]">{c.penggantiNama || '-'}</div>
                                    {c.tugasDilimpahkan && (
                                      <div className="text-[10px] text-[#6B7280] mt-0.5">{c.tugasDilimpahkan}</div>
                                    )}
                                  </td>
                                  <td className="py-3 px-3.5 text-[11px] text-[#6B7280]">
                                    <div>
                                      Tahap 1 ({c.kepalaUnitNama}): <strong className="text-[#1F2937]">{c.statusKepalaUnit}</strong>
                                    </div>
                                    <div>
                                      Tahap 2 (Admin): <strong className="text-[#1F2937]">{c.statusAdmin}</strong>
                                    </div>
                                  </td>
                                  <td className="py-3 px-3.5 whitespace-nowrap">
                                    <span
                                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(
                                        c.statusAkhir
                                      )}`}
                                    >
                                      {c.statusAkhir}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3.5 text-right">
                                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                      {waitingAdmin && (
                                        <>
                                          <button
                                            type="button"
                                            disabled={reviewBusyId === c.id}
                                            onClick={async () => {
                                              setReviewBusyId(c.id);
                                              try {
                                                await reviewCutiStage1Admin(c.id, 'DISETUJUI', '');
                                                onFeedback('ok', `Cuti ${c.nama} disetujui.`);
                                                await onRefresh();
                                              } catch (err) {
                                                onFeedback('err', err instanceof Error ? err.message : 'Gagal menyetujui cuti.');
                                              } finally {
                                                setReviewBusyId(null);
                                              }
                                            }}
                                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                                          >
                                            <CheckCircle2 className="w-3 h-3" /> Setujui
                                          </button>
                                          <button
                                            type="button"
                                            disabled={reviewBusyId === c.id}
                                            onClick={async () => {
                                              setReviewBusyId(c.id);
                                              try {
                                                await reviewCutiStage1Admin(c.id, 'DITOLAK', '');
                                                onFeedback('ok', `Cuti ${c.nama} ditolak.`);
                                                await onRefresh();
                                              } catch (err) {
                                                onFeedback('err', err instanceof Error ? err.message : 'Gagal menolak cuti.');
                                              } finally {
                                                setReviewBusyId(null);
                                              }
                                            }}
                                            className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                                          >
                                            <XCircle className="w-3 h-3" /> Tolak
                                          </button>
                                        </>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => setViewingPermitForm({ kind: 'cuti', data: c })}
                                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#1F2937] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                      >
                                        <Eye className="w-3 h-3" /> Lihat Form
                                      </button>
                                      {sanitizeSafeUrl(c.lampiranUrl) && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setDocPreview({
                                              url: sanitizeSafeUrl(c.lampiranUrl)!,
                                              title: `Lampiran Cuti · ${c.nama}`,
                                            })
                                          }
                                          className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#093275] hover:bg-blue-100 border border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                        >
                                          <Paperclip className="w-3 h-3" /> Lampiran
                                        </button>
                                      )}
                                      {c.statusAkhir === 'DISETUJUI' && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void downloadSuratCutiPdf(
                                              schoolName,
                                              c,
                                              staffList,
                                              viewRiwayatStaff,
                                              { schoolLogoUrl: sanitizeSafeUrl(schoolLogoUrl) || undefined }
                                            )
                                          }
                                          className="px-2.5 py-1 rounded-lg bg-[#093275] hover:bg-[#062152] text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                        >
                                          <Download className="w-3 h-3" /> Unduh PDF
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingCuti(c);
                                          setEditCutiForm({
                                            tanggalMulai: c.tanggalMulai,
                                            tanggalBerakhir: c.tanggalBerakhir,
                                            jumlahHari: c.jumlahHari,
                                            jenisCuti: c.jenisCuti,
                                            alasan: c.alasan,
                                            tugasDilimpahkan: c.tugasDilimpahkan,
                                            statusKepalaUnit: c.statusKepalaUnit,
                                            statusAdmin: c.statusAdmin,
                                            catatanAdmin: c.catatanAdmin || '',
                                          });
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#093275] hover:bg-blue-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                      >
                                        <Edit3 className="w-3 h-3" /> Edit
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteCuti(c)}
                                        className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                      >
                                        <Trash2 className="w-3 h-3" /> Hapus
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 className="font-bold text-[#1F2937] mb-2">Pengajuan Izin Tidak Masuk</h4>
                    {staffIzin.length === 0 ? (
                      <p className="text-center text-[#6B7280] bg-slate-50 py-6 rounded-2xl border border-slate-200">
                        Belum ada pengajuan izin.
                      </p>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                        <table className="w-full text-left border-collapse">
                          <thead className="bg-[#093275] text-white">
                            <tr>
                              <th className="py-3 px-3.5">Tanggal</th>
                              <th className="py-3 px-3.5">Jenis &amp; Alasan</th>
                              <th className="py-3 px-3.5">Pengganti</th>
                              <th className="py-3 px-3.5">Status</th>
                              <th className="py-3 px-3.5 text-right">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {staffIzin.map((i) => (
                              <tr key={i.id} className="hover:bg-slate-50/80 transition-colors align-top">
                                <td className="py-3 px-3.5 font-mono-tabular font-semibold whitespace-nowrap">
                                  {formatTanggalID(i.tanggal)}
                                </td>
                                <td className="py-3 px-3.5">
                                  <div className="font-bold text-[#1F2937]">{i.jenisIzin}</div>
                                  <div className="text-[11px] text-[#6B7280] mt-0.5">{i.alasan}</div>
                                </td>
                                <td className="py-3 px-3.5">
                                  <div className="font-semibold text-[#1F2937]">{i.penggantiNama || '-'}</div>
                                  {i.tugasDilimpahkan && (
                                    <div className="text-[10px] text-[#6B7280] mt-0.5">{i.tugasDilimpahkan}</div>
                                  )}
                                </td>
                                <td className="py-3 px-3.5 whitespace-nowrap">
                                  <span
                                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(
                                      i.status
                                    )}`}
                                  >
                                    {i.status}
                                  </span>
                                  {i.catatanAdmin && (
                                    <div className="text-[10px] text-[#6B7280] mt-1 whitespace-normal">
                                      {i.catatanAdmin}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3 px-3.5 text-right">
                                  <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                    {i.status === 'MENUNGGU' && (
                                      <>
                                        <button
                                          type="button"
                                          disabled={reviewBusyId === i.id}
                                          onClick={async () => {
                                            setReviewBusyId(i.id);
                                            try {
                                              await reviewIzinRequest(i.id, 'DISETUJUI', '');
                                              onFeedback('ok', `Izin ${i.nama} disetujui.`);
                                              await onRefresh();
                                            } catch (err) {
                                              onFeedback('err', err instanceof Error ? err.message : 'Gagal menyetujui izin.');
                                            } finally {
                                              setReviewBusyId(null);
                                            }
                                          }}
                                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                                        >
                                          <CheckCircle2 className="w-3 h-3" /> Setujui
                                        </button>
                                        <button
                                          type="button"
                                          disabled={reviewBusyId === i.id}
                                          onClick={async () => {
                                            setReviewBusyId(i.id);
                                            try {
                                              await reviewIzinRequest(i.id, 'DITOLAK', '');
                                              onFeedback('ok', `Izin ${i.nama} ditolak.`);
                                              await onRefresh();
                                            } catch (err) {
                                              onFeedback('err', err instanceof Error ? err.message : 'Gagal menolak izin.');
                                            } finally {
                                              setReviewBusyId(null);
                                            }
                                          }}
                                          className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                                        >
                                          <XCircle className="w-3 h-3" /> Tolak
                                        </button>
                                      </>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setViewingPermitForm({ kind: 'izin', data: i })}
                                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#1F2937] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <Eye className="w-3 h-3" /> Lihat Form
                                    </button>
                                    {sanitizeSafeUrl(i.lampiranUrl) && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setDocPreview({
                                            url: sanitizeSafeUrl(i.lampiranUrl)!,
                                            title: `Lampiran Izin · ${i.nama}`,
                                          })
                                        }
                                        className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#093275] hover:bg-blue-100 border border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                      >
                                        <Paperclip className="w-3 h-3" /> Lampiran Bukti
                                      </button>
                                    )}
                                    {i.status === 'DISETUJUI' && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void downloadSuratIzinPdf(
                                            schoolName,
                                            i,
                                            staffList,
                                            viewRiwayatStaff,
                                            { schoolLogoUrl: sanitizeSafeUrl(schoolLogoUrl) || undefined }
                                          )
                                        }
                                        className="px-2.5 py-1 rounded-lg bg-[#093275] hover:bg-[#062152] text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                      >
                                        <Download className="w-3 h-3" /> Unduh PDF
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingIzin(i);
                                        setEditIzinForm({
                                          tanggal: i.tanggal,
                                          jenisIzin: i.jenisIzin,
                                          alasan: i.alasan,
                                          tugasDilimpahkan: i.tugasDilimpahkan,
                                          status: i.status,
                                          catatanAdmin: i.catatanAdmin || '',
                                        });
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#093275] hover:bg-blue-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <Edit3 className="w-3 h-3" /> Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteIzin(i)}
                                      className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <Trash2 className="w-3 h-3" /> Hapus
                                    </button>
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
          </div>
        );
      })() : (
        <>
          {/* Header & Controls */}
          <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#1F2937]">Tambah &amp; Kelola Data Pegawai</h3>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Kelola identitas, kontrak, jadwal Senin–Minggu, komponen payroll default, dan akses login pegawai.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setRevealedPasswords({});
                  setAllPwdSearch('');
                  setShowAllPasswordsModal(true);
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#093275] text-xs font-semibold flex items-center justify-center gap-2 min-h-[38px] whitespace-nowrap"
              >
                <KeyRound className="w-4 h-4" />
                Reset &amp; Lihat Password
              </button>
              <button
                type="button"
                onClick={openAddForm}
                className="px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-semibold flex items-center justify-center gap-2 min-h-[38px] whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" />
                Tambah Pegawai Baru
              </button>
            </div>
          </div>

          {/* Add / Edit Form (Sections A–F) */}
          {showForm && (
            <form onSubmit={handleSubmit} className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h4 className="text-sm font-bold text-[#093275]">
                    {isNew ? 'Formulir Pegawai Baru (Bagian A–F)' : `Edit Data Pegawai: ${form.namaLengkap}`}
                  </h4>
                  <p className="text-[11px] text-[#6B7280]">
                    Lengkapi data kepegawaian dengan benar. Perubahan status tidak menghapus histori absensi maupun gaji.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="p-2 rounded-lg hover:bg-slate-100 text-[#6B7280]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Section A: Identitas Pegawai */}
              <div className="space-y-3">
                <h5 className="text-xs font-bold uppercase tracking-wider text-[#093275] bg-blue-50 px-3 py-1.5 rounded-lg inline-block">
                  A. Identitas Pegawai
                </h5>
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                {sanitizeSafeUrl(form.fotoProfilUrl) ? (
                  <img
                    src={sanitizeSafeUrl(form.fotoProfilUrl)!}
                    alt={form.namaLengkap || 'Foto Pegawai'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-7 h-7 text-slate-400" />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <div>
                  <p className="text-xs font-bold text-[#1F2937]">Foto Profil Pegawai</p>
                  <p className="text-[11px] text-[#6B7280]">
                    Foto otomatis dikompres agar hemat ruang penyimpanan dan tampil di profil pegawai serta Status Harian.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#093275] hover:bg-[#062152] text-white text-[11px] font-semibold cursor-pointer">
                    <Camera className="w-3.5 h-3.5" />
                    <span>
                      {uploadingField === 'fotoProfilUrl'
                        ? 'Mengompres & Mengunggah...'
                        : form.fotoProfilUrl
                        ? 'Ganti Foto Profil'
                        : 'Unggah Foto Profil'}
                    </span>
                    <input
                      type="file"
                      className="hidden"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={uploadingField === 'fotoProfilUrl'}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        void handleUploadDoc(file, 'fotoProfilUrl');
                      }}
                    />
                  </label>
                  {form.fotoProfilUrl && (
                    <button
                      type="button"
                      disabled={uploadingField === 'fotoProfilUrl'}
                      onClick={() => setForm((prev) => ({ ...prev, fotoProfilUrl: '' }))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 text-[11px] font-semibold"
                    >
                      <Trash2 className="w-3 h-3" />
                      Hapus Foto
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={form.fotoProfilUrl}
                  onChange={(e) => setForm({ ...form, fotoProfilUrl: e.target.value })}
                  placeholder="Atau tempel URL foto profil pegawai (opsional)..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-[11px] bg-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Nama Lengkap *</label>
                <input
                  type="text"
                  required
                  value={form.namaLengkap}
                  onChange={(e) => setForm({ ...form, namaLengkap: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  placeholder="Contoh: Ustadz Ahmad Fauzi"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Username Login (Unik) *</label>
                <input
                  type="text"
                  required
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '') })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                  placeholder="ahmad.fauzi"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Email (Opsional)</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  placeholder="ahmad@sekolah.sch.id"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">No. WhatsApp</label>
                <input
                  type="text"
                  value={form.noWa}
                  onChange={(e) => setForm({ ...form, noWa: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                  placeholder="081234567890"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">NIY / ID Pegawai</label>
                <input
                  type="text"
                  value={form.niy}
                  onChange={(e) => setForm({ ...form, niy: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                  placeholder="NIY-2026-001"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Tempat Lahir</label>
                <input
                  type="text"
                  value={form.tempatLahir}
                  onChange={(e) => setForm({ ...form, tempatLahir: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Tanggal Lahir</label>
                <input
                  type="date"
                  value={form.tanggalLahir}
                  onChange={(e) => setForm({ ...form, tanggalLahir: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Pendidikan Terakhir</label>
                <input
                  type="text"
                  value={form.pendidikanTerakhir}
                  onChange={(e) => setForm({ ...form, pendidikanTerakhir: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  placeholder="S1 Pendidikan Agama Islam"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Alamat Rumah</label>
                <input
                  type="text"
                  value={form.alamatRumah}
                  onChange={(e) => setForm({ ...form, alamatRumah: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Section B: Status Kepegawaian & Peran */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#093275] bg-blue-50 px-3 py-1.5 rounded-lg inline-block">
              B. Status Kepegawaian & Peran
            </h5>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Jabatan *</label>
                <input
                  type="text"
                  required
                  value={form.jabatan}
                  onChange={(e) => {
                    const nextJabatan = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      jabatan: nextJabatan,
                      isKepalaUnit: isNew ? isKepalaUnitJabatan(nextJabatan) : prev.isKepalaUnit,
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  placeholder="Guru Tahfidz / Kepala Sekolah"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Jenis Pegawai</label>
                <select
                  value={form.jenisPegawai}
                  onChange={(e) => setForm({ ...form, jenisPegawai: e.target.value as JenisPegawai })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                >
                  {JENIS_PEGAWAI_LIST.map((j) => (
                    <option key={j} value={j}>
                      {j}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Peran Aplikasi</label>
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value as StaffRole })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                >
                  <option value="Pegawai">Pegawai</option>
                  <option value="Admin">Administrator</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Penunjukan Kepala Unit</label>
                <select
                  value={form.isKepalaUnit ? 'YA' : 'TIDAK'}
                  onChange={(e) => setForm({ ...form, isKepalaUnit: e.target.value === 'YA' })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                >
                  <option value="TIDAK">Tidak (Pegawai Biasa)</option>
                  <option value="YA">Ya (Kepala Unit — ACC Cuti Tahap 1)</option>
                </select>
                {form.isKepalaUnit && (
                  <p className="text-[10px] text-emerald-700 font-semibold mt-1">
                    Aktif sebagai Kepala Unit (Persetujuan Cuti Tahap 1 &amp; Menu Kepala Unit).
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Status Pegawai</label>
                <select
                  value={form.statusPegawai}
                  onChange={(e) => setForm({ ...form, statusPegawai: e.target.value as StatusPegawai })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Tidak Aktif">Tidak Aktif</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Status Akun Login</label>
                <select
                  value={form.statusAkun}
                  onChange={(e) => setForm({ ...form, statusAkun: e.target.value as StatusAkun })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Pending">Pending (Diblokir s.d. Disetujui)</option>
                  <option value="Tidak Aktif">Tidak Aktif (Diblokir)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Jatah Cuti Tahunan (Hari)</label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={form.cutiJatahTahunan}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const parsed = raw === '' ? 0 : Number(raw);
                    setForm({
                      ...form,
                      cutiJatahTahunan: Number.isFinite(parsed)
                        ? Math.max(0, Math.min(60, Math.floor(parsed)))
                        : 0,
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                />
              </div>
            </div>
          </div>

          {/* Section C: Data Kontrak Pegawai */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#093275] bg-blue-50 px-3 py-1.5 rounded-lg inline-block">
              C. Data Kontrak Pegawai
            </h5>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Tanggal Mulai Bekerja</label>
                <input
                  type="date"
                  value={form.tanggalMulaiBekerja}
                  onChange={(e) => setForm({ ...form, tanggalMulaiBekerja: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Tanggal Akhir Kontrak</label>
                <input
                  type="date"
                  value={form.tanggalAkhirKontrak}
                  onChange={(e) => setForm({ ...form, tanggalAkhirKontrak: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] space-y-0.5">
                <div>Masa Kerja: <span className="font-bold text-[#1F2937]">{contractSummary.masaKerja}</span></div>
                <div>Durasi Kontrak: <span className="font-bold text-[#1F2937]">{contractSummary.durasiKontrak}</span></div>
                <div>Sisa Kontrak: <span className="font-bold text-[#093275]">{contractSummary.sisaKontrak}</span></div>
              </div>
            </div>
          </div>

          {/* Section D: Jadwal Kerja Mingguan */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="text-xs font-bold uppercase tracking-wider text-[#093275] bg-blue-50 px-3 py-1.5 rounded-lg inline-block">
                D. Jadwal Kerja Mingguan (Senin – Minggu)
              </h5>
              <button
                type="button"
                onClick={applyStandardSchedule}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-[11px] font-semibold hover:bg-slate-50"
              >
                Isi Standar Sen–Jum (07.00 - 15.00)
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {HARI_LIST.map((h) => {
                const slot = form.jadwalKerja[h.key];
                const isLibur = !slot.jamMasuk && !slot.jamPulang;
                return (
                  <div key={h.key} className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#1F2937]">{h.label}</span>
                      <button
                        type="button"
                        onClick={() => {
                          handleScheduleChange(h.key, 'jamMasuk', '');
                          handleScheduleChange(h.key, 'jamPulang', '');
                        }}
                        className="text-[10px] text-[#6B7280] hover:text-red-600"
                      >
                        {isLibur ? 'Libur' : 'Set Libur'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="time"
                        value={slot.jamMasuk}
                        onChange={(e) => handleScheduleChange(h.key, 'jamMasuk', e.target.value)}
                        className="px-2 py-1 rounded-lg border border-slate-300 text-xs bg-white font-mono-tabular"
                      />
                      <input
                        type="time"
                        value={slot.jamPulang}
                        onChange={(e) => handleScheduleChange(h.key, 'jamPulang', e.target.value)}
                        className="px-2 py-1 rounded-lg border border-slate-300 text-xs bg-white font-mono-tabular"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section E: Rekening Bank & Komponen Payroll Default */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#093275] bg-blue-50 px-3 py-1.5 rounded-lg inline-block">
              E. Rekening Bank & Default Mukafaah
            </h5>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Nama Bank</label>
                <input
                  type="text"
                  value={form.namaBank}
                  onChange={(e) => setForm({ ...form, namaBank: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  placeholder="BSI / Muamalat / BRI"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Nomor Rekening</label>
                <input
                  type="text"
                  value={form.noRekening}
                  onChange={(e) => setForm({ ...form, noRekening: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Gaji Pokok Default</label>
                <input
                  type="number"
                  value={form.gajiPokokDefault}
                  onChange={(e) => setForm({ ...form, gajiPokokDefault: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Tarif Kehadiran (per TW)</label>
                <input
                  type="number"
                  value={form.tarifKehadiranDefault}
                  onChange={(e) => setForm({ ...form, tarifKehadiranDefault: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Tunjangan Pendidikan</label>
                <input
                  type="number"
                  value={form.tunjanganPendidikanDefault}
                  onChange={(e) => setForm({ ...form, tunjanganPendidikanDefault: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Tunjangan Jabatan</label>
                <input
                  type="number"
                  value={form.tunjanganJabatanDefault}
                  onChange={(e) => setForm({ ...form, tunjanganJabatanDefault: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Tarif Freelance (per Sesi)</label>
                <input
                  type="number"
                  value={form.tarifFreelanceDefault}
                  onChange={(e) => setForm({ ...form, tarifFreelanceDefault: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Fasilitas Non Tunai</label>
                <input
                  type="number"
                  value={form.fasilitasNonTunaiDefault}
                  onChange={(e) => setForm({ ...form, fasilitasNonTunaiDefault: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1F2937] mb-1">Catatan Tambahan Profil</label>
              <input
                type="text"
                value={form.catatanProfil}
                onChange={(e) => setForm({ ...form, catatanProfil: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                placeholder="Catatan internal kepegawaian (opsional)"
              />
            </div>
          </div>

          {/* Section F: Pengaturan Akun Login & Lokasi Khusus */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#093275] bg-blue-50 px-3 py-1.5 rounded-lg inline-block">
              F. Pengaturan Akun Login & Lokasi Absensi
            </h5>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                <div className="font-semibold text-xs text-[#1F2937] flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#093275]" />
                  {isNew ? 'Password Awal Akun Pegawai *' : 'Reset Password Pegawai (Opsional)'}
                </div>

                {!isNew && form.id && (
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#6B7280]">Password Saat Ini:</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleRevealPassword(form.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-[#093275]"
                        >
                          {revealedPasswords[form.id]?.visible ? (
                            <>
                              <EyeOff className="w-3 h-3" /> Sembunyikan
                            </>
                          ) : (
                            <>
                              <Eye className="w-3 h-3" />{' '}
                              {revealedPasswords[form.id]?.loading ? 'Memuat...' : 'Lihat Password'}
                            </>
                          )}
                        </button>
                        {revealedPasswords[form.id]?.visible && revealedPasswords[form.id]?.value && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyPassword(
                                revealedPasswords[form.id].value!,
                                form.namaLengkap || form.username
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-700"
                          >
                            <Copy className="w-3 h-3" /> Salin
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="text-xs font-mono-tabular font-bold text-[#1F2937]">
                      {revealedPasswords[form.id]?.visible ? (
                        revealedPasswords[form.id]?.value !== null ? (
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-900 select-all">
                            {revealedPasswords[form.id]?.value}
                          </span>
                        ) : (
                          <span className="text-[11px] font-sans font-normal text-amber-700">
                            {revealedPasswords[form.id]?.note ||
                              'Password belum tersimpan. Isi password baru di bawah untuk menyimpannya.'}
                          </span>
                        )
                      ) : (
                        <span className="tracking-widest text-slate-400">••••••••</span>
                      )}
                    </div>
                  </div>
                )}

                <div className="relative">
                  <input
                    type={showFormPassword ? 'text' : 'password'}
                    required={isNew}
                    value={tempPassword}
                    onChange={(e) => setTempPassword(e.target.value)}
                    className="w-full pl-3 pr-9 py-2 rounded-lg border border-slate-300 text-xs bg-white font-mono-tabular"
                    placeholder={isNew ? 'Minimal 2 karakter (wajib)' : 'Kosongkan jika password tidak diubah'}
                  />
                  <button
                    type="button"
                    onClick={() => setShowFormPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#093275]"
                    title={showFormPassword ? 'Sembunyikan password' : 'Lihat password'}
                  >
                    {showFormPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-[#6B7280]">
                  Login dikelola langsung oleh Admin menggunakan Username (@{form.username || 'username'}) dan Password yang di-hash aman di server.
                </p>

                <label className="flex items-center gap-2 text-xs text-[#1F2937] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={form.mustChangePassword}
                    onChange={(e) => setForm({ ...form, mustChangePassword: e.target.checked })}
                  />
                  Anjurkan pegawai ganti password setelah masuk
                </label>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <div className="text-xs font-semibold text-[#1F2937]">
                  Lokasi Absensi Khusus Pegawai (Opsional)
                </div>
                <p className="text-[11px] text-[#6B7280]">
                  Pegawai otomatis dapat absen di lokasi dengan cakupan SEMUA, serta lokasi berikut:
                </p>
                <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto">
                  {geofences.map((g) => {
                    const checked = form.allowedGeofenceIds.includes(g.id);
                    return (
                      <label
                        key={g.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setForm((prev) => ({
                              ...prev,
                              allowedGeofenceIds: e.target.checked
                                ? [...prev.allowedGeofenceIds, g.id]
                                : prev.allowedGeofenceIds.filter((id) => id !== g.id),
                            }));
                          }}
                        />
                        {g.namaLokasi}
                      </label>
                    );
                  })}
                  {geofences.length === 0 && (
                    <span className="text-[11px] text-amber-700">Belum ada titik lokasi absensi.</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={closeFormModal}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Menyimpan...' : isNew ? 'Simpan Pegawai Baru' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      )}

      {/* Direktori Pegawai */}
      <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#1F2937]">
              Direktori Pegawai ({filteredStaff.length} dari {staffList.length})
            </h3>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Kelola profil, status akun, riwayat gaji, dan jadwal kerja seluruh pegawai.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama / username / NIY..."
                className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs w-56 focus:outline-none focus:ring-2 focus:ring-[#093275]/20 focus:border-[#093275]"
              />
            </div>
            <select
              value={filterJenis}
              onChange={(e) => setFilterJenis(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
            >
              <option value="ALL">Semua Jenis</option>
              {JENIS_PEGAWAI_LIST.map((j) => (
                <option key={j} value={j}>
                  {j}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
            >
              <option value="ALL">Semua Status</option>
              <option value="Aktif">Aktif</option>
              <option value="Pending">Pending</option>
              <option value="Tidak Aktif">Tidak Aktif</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-2xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#093275] text-white">
                <th className="py-3.5 px-4 font-bold">Pegawai</th>
                <th className="py-3.5 px-4 font-bold">NIY / Jabatan</th>
                <th className="py-3.5 px-4 font-bold">Jenis &amp; Peran</th>
                <th className="py-3.5 px-4 font-bold">Status</th>
                <th className="py-3.5 px-4 font-bold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStaff.map((s) => {
                const contractInfo = getContractCountdownInfo(s.tanggalMulaiBekerja, s.tanggalAkhirKontrak);
                const contractBadgeClass =
                  contractInfo.status === 'expired' || contractInfo.status === 'today'
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : contractInfo.status === 'expiring_soon'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : contractInfo.status === 'active'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : contractInfo.status === 'permanent'
                    ? 'bg-sky-50 text-[#093275] border-sky-200'
                    : 'bg-slate-50 text-slate-600 border-slate-200';
                const isTetap = s.jenisPegawai === 'Pegawai Tetap';

                return (
                <tr key={s.id} className="hover:bg-slate-50/80 transition-colors align-top">
                  <td className="py-3.5 px-4">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                        {sanitizeSafeUrl(s.fotoProfilUrl) ? (
                          <img
                            src={sanitizeSafeUrl(s.fotoProfilUrl)!}
                            alt={s.namaLengkap}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="font-bold text-[#1F2937] leading-snug">{s.namaLengkap}</div>
                        <div className="text-[11px] text-[#093275] font-mono-tabular">@{s.username || '-'}</div>
                        {s.email && <div className="text-[11px] text-[#6B7280] break-all">{s.email}</div>}
                        <div className="pt-0.5 space-y-0.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold font-mono-tabular ${contractBadgeClass}`}
                          >
                            <CalendarClock className="w-3 h-3 shrink-0" />
                            <span>{contractInfo.headline}</span>
                          </span>
                          {contractInfo.subline && (
                            <div className="text-[10px] text-[#6B7280] font-mono-tabular">
                              {contractInfo.subline}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-mono-tabular font-bold text-[#1F2937]">{s.niy || '-'}</div>
                    <div className="text-[11px] text-[#6B7280] mt-0.5">{s.jabatan || '-'}</div>
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                        isTetap
                          ? 'bg-sky-100 text-[#093275] border border-sky-200'
                          : 'bg-slate-100 text-[#1F2937] border border-slate-200'
                      }`}
                    >
                      {s.jenisPegawai}
                    </span>
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                        {s.role}
                      </span>
                      {s.isKepalaUnit && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-[#093275] font-semibold">
                          Kepala Unit
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex flex-col gap-1 items-start">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap ${getStatusBadgeClass(s.statusAkun)}`}>
                        Akun: {s.statusAkun}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap ${getStatusBadgeClass(s.statusPegawai)}`}>
                        Status: {s.statusPegawai}
                      </span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex flex-wrap gap-1.5 max-w-[330px]">
                      {onOpenEmployeeView && (
                        <button
                          type="button"
                          onClick={() => onOpenEmployeeView(s)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#093275] text-white hover:bg-[#062152] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                          title={`Masuk ke tampilan pegawai ${s.namaLengkap}`}
                        >
                          <LogIn className="w-3 h-3" /> Masuk
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setViewProfile(s)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[#1F2937] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Eye className="w-3 h-3" /> Profil
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditForm(s)}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-[#093275] hover:bg-blue-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Edit3 className="w-3 h-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewSalaryStaff(s)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[#1F2937] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <DollarSign className="w-3 h-3" /> Riwayat Gaji
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRiwayatTab('absensi');
                          setAttTaFilter(getCurrentAcademicYear());
                          setAttMonthFilter('ALL');
                          setViewRiwayatStaff(s);
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[#1F2937] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <ClipboardList className="w-3 h-3" /> Riwayat Kehadiran
                      </button>
                      <button
                        type="button"
                        onClick={() => openResetPasswordModal(s)}
                        className="px-2.5 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                        title={`Lihat atau reset password ${s.namaLengkap}`}
                      >
                        <KeyRound className="w-3 h-3" /> Reset Password
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleToggleActive(s)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 border transition-colors ${
                          s.statusAkun === 'Aktif' && s.statusPegawai === 'Aktif'
                            ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {s.statusAkun === 'Aktif' && s.statusPegawai === 'Aktif' ? (
                          <>
                            <UserX className="w-3 h-3" /> Nonaktifkan
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3 h-3" /> Aktifkan
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={saving || deleting}
                        onClick={() => setConfirmDeleteStaff(s)}
                        className="px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                        title="Hapus Profil Pegawai"
                      >
                        <Trash2 className="w-3 h-3" /> Hapus
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })}
              {filteredStaff.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-[#6B7280]">
                    Tidak ada pegawai yang cocok dengan filter pencarian.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {/* View Profile Modal (Synced with Employee Profil Lengkap Pegawai) */}
      {viewProfile && (() => {
        const pDuration = computeDurationLabel(viewProfile.tanggalMulaiBekerja, viewProfile.tanggalAkhirKontrak);
        const safePhoto = sanitizeSafeUrl(viewProfile.fotoProfilUrl);
        const isTetap = viewProfile.jenisPegawai === 'Pegawai Tetap';
        const waUrl = formatWhatsAppUrl(viewProfile.noWa);

        return (
          <div
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
            onClick={() => setViewProfile(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setViewProfile(null)}
                    title="Kembali"
                    className="p-1.5 rounded-lg hover:bg-white/15 transition-colors shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold truncate">Profil Lengkap Pegawai</h3>
                    <p className="text-xs text-blue-100 truncate">{viewProfile.namaLengkap}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewProfile(null)}
                  className="p-1.5 rounded-lg hover:bg-white/15 shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto space-y-4 text-xs">
                {/* Foto Profil di atas Identitas Pegawai */}
                <div
                  className={`flex flex-col items-center text-center p-4 rounded-2xl border ${
                    isTetap ? 'bg-sky-50 border-sky-200' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="w-24 h-24 rounded-2xl bg-white border border-slate-200 shadow-sm flex items-center justify-center overflow-hidden">
                    {safePhoto ? (
                      <img
                        src={safePhoto}
                        alt={viewProfile.namaLengkap}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-10 h-10 text-slate-400" />
                    )}
                  </div>
                  <h4 className="font-bold text-sm text-[#1F2937] mt-2.5">{viewProfile.namaLengkap}</h4>
                  <p className="text-[11px] text-[#6B7280]">{viewProfile.jabatan || '-'}</p>
                  <span
                    className={`mt-1.5 inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${
                      isTetap
                        ? 'bg-sky-100 text-[#093275] border-sky-200'
                        : 'bg-white text-[#1F2937] border-slate-200'
                    }`}
                  >
                    {viewProfile.jenisPegawai} ({viewProfile.statusPegawai})
                  </span>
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
                      <strong className="text-[#1F2937]">{viewProfile.namaLengkap}</strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">Username / NIY</span>
                      <strong className="font-mono-tabular text-[#1F2937]">
                        @{viewProfile.username || '-'} · {viewProfile.niy || '-'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">Jabatan</span>
                      <strong className="text-[#1F2937]">{viewProfile.jabatan || '-'}</strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">Jenis Pegawai</span>
                      <strong className={isTetap ? 'text-[#093275]' : 'text-[#1F2937]'}>
                        {viewProfile.jenisPegawai} ({viewProfile.statusPegawai})
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">Tanggal Mulai Bekerja</span>
                      <strong className="text-[#1F2937]">{formatTanggalID(viewProfile.tanggalMulaiBekerja)}</strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">Masa Kerja</span>
                      <strong className="text-[#093275]">{pDuration.masaKerja}</strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">Tempat, Tgl Lahir</span>
                      <strong className="text-[#1F2937]">
                        {viewProfile.tempatLahir || '-'}, {formatTanggalID(viewProfile.tanggalLahir)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">Email</span>
                      <strong className="text-[#1F2937] break-all">{viewProfile.email || '-'}</strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">No. WhatsApp</span>
                      {waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-mono-tabular font-bold text-emerald-700 hover:text-emerald-800 underline"
                          title="Ketuk untuk langsung chat via WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{viewProfile.noWa}</span>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 no-underline">
                            Chat WA
                          </span>
                        </a>
                      ) : (
                        <strong className="font-mono-tabular text-[#1F2937]">-</strong>
                      )}
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">Pendidikan Terakhir</span>
                      <strong className="text-[#1F2937]">{viewProfile.pendidikanTerakhir || '-'}</strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">Sisa Kontrak Kerja</span>
                      <strong className="text-[#1F2937]">{pDuration.sisaKontrak}</strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">Rekening</span>
                      <strong className="font-mono-tabular text-[#1F2937]">
                        {viewProfile.namaBank || '-'} {viewProfile.noRekening || ''}
                      </strong>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-[#6B7280] block">Alamat Rumah</span>
                      <strong className="text-[#1F2937]">{viewProfile.alamatRumah || '-'}</strong>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="font-bold text-[#093275] uppercase tracking-wider text-[11px] mb-2 flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5" />
                    Jadwal Kerja Pegawai (Senin – Minggu)
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {HARI_LIST.map((h) => {
                      const slot = viewProfile.jadwalKerja?.[h.key];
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
              </div>
            </div>
          </div>
        );
      })()}

      {/* Delete Staff Confirmation Modal */}
      {confirmDeleteStaff && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 short-landscape:p-2 overflow-y-auto">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200">
            <div className="bg-red-600 text-white px-5 py-4 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                <h3 className="text-sm font-bold">Hapus Profil Pegawai</h3>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteStaff(null)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 short-landscape:p-4 space-y-3 text-xs text-[#1F2937] overflow-y-auto">
              <p className="leading-relaxed">
                Anda yakin ingin menghapus profil pegawai <strong>{confirmDeleteStaff.namaLengkap}</strong>{' '}
                (<span className="font-mono-tabular">@{confirmDeleteStaff.username || '-'}</span>)?
              </p>
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px] leading-relaxed">
                Akun login dan profil pegawai ini akan dihapus permanen. Jika Anda masih membutuhkan data aktif tanpa menghapusnya, gunakan tombol <strong>Nonaktifkan</strong>.
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmDeleteStaff(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDeleteStaff()}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deleting ? 'Menghapus...' : 'Ya, Hapus Permanen'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Riwayat Gaji Modal */}
      {viewSalaryStaff && (() => {
        const staffPayrolls = payrollList
          .filter((p) => p.staffId === viewSalaryStaff.id)
          .sort((a, b) => (b.tahun * 100 + b.bulan) - (a.tahun * 100 + a.bulan));
        return (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="w-full max-w-2xl bg-white rounded-2xl shadow-xl overflow-hidden max-h-[88vh] flex flex-col">
              <div className="bg-[#093275] text-white px-5 py-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <DollarSign className="w-5 h-5 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold truncate">Riwayat Gaji — {viewSalaryStaff.namaLengkap}</h3>
                    <p className="text-xs text-blue-100 truncate">{viewSalaryStaff.jabatan}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewSalaryStaff(null)}
                  className="p-1.5 rounded-lg hover:bg-white/15 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto space-y-2.5 text-xs">
                {staffPayrolls.length === 0 ? (
                  <p className="text-center text-[#6B7280] py-8">Belum ada riwayat penggajian untuk pegawai ini.</p>
                ) : (
                  staffPayrolls.map((p) => (
                    <div
                      key={p.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="font-bold text-[#1F2937] text-sm">{p.periodeLabel}</div>
                        <div className="text-[11px] text-[#6B7280]">
                          Hadir: {p.jumlahHadir || 0} · Tepat Waktu: {p.jumlahTepatWaktu || 0} · Tahun Ajaran:{' '}
                          {p.tahunAjaran}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${getStatusBadgeClass(p.statusPayroll)}`}>
                            {p.statusPayroll}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              p.isSigned
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {p.isSigned ? `Sudah TTD (${p.signedAt || '-'})` : 'Belum TTD'}
                          </span>
                        </div>
                      </div>
                      <div className="text-left sm:text-right">
                        <div className="text-[11px] text-[#6B7280]">Total Mukafaah</div>
                        <div className="text-base font-extrabold font-mono-tabular text-[#093275]">
                          {formatRupiah(p.totalMukafaah)}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Edit Attendance Modal */}
      {editingAtt && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingAtt(true);
              try {
                await updateAttendanceRecord(editingAtt.id, editAttForm);
                setEditingAtt(null);
                await onRefresh();
                onFeedback('ok', `Data absensi tanggal ${formatTanggalID(editAttForm.tanggal)} berhasil diperbarui.`);
              } catch (err) {
                onFeedback('err', err instanceof Error ? err.message : 'Gagal memperbarui data absensi.');
              } finally {
                setSavingAtt(false);
              }
            }}
            className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden border border-slate-200"
          >
            <div className="bg-[#093275] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-bold">Edit Absensi — {editingAtt.staffNama}</h3>
              <button type="button" onClick={() => setEditingAtt(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Tanggal *</label>
                <input
                  type="date"
                  required
                  value={editAttForm.tanggal}
                  onChange={(e) => setEditAttForm((p) => ({ ...p, tanggal: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Jam Check In *</label>
                  <input
                    type="time"
                    required
                    value={editAttForm.jamCheckIn}
                    onChange={(e) => setEditAttForm((p) => ({ ...p, jamCheckIn: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Jam Check Out</label>
                  <input
                    type="time"
                    value={editAttForm.jamCheckOut}
                    onChange={(e) => setEditAttForm((p) => ({ ...p, jamCheckOut: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Status Masuk</label>
                  <select
                    value={editAttForm.statusMasuk}
                    onChange={(e) => setEditAttForm((p) => ({ ...p, statusMasuk: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="Tepat Waktu">Tepat Waktu</option>
                    <option value="Terlambat">Terlambat</option>
                    <option value="Masuk Hari Libur">Masuk Hari Libur</option>
                    <option value="Izin">Izin</option>
                    <option value="Cuti">Cuti</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Status Hari</label>
                  <select
                    value={editAttForm.statusHari}
                    onChange={(e) => setEditAttForm((p) => ({ ...p, statusHari: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="Sudah Check Out">Sudah Check Out</option>
                    <option value="Sudah Check In">Sudah Check In</option>
                    <option value="Izin">Izin</option>
                    <option value="Cuti">Cuti</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Lokasi Absensi</label>
                <input
                  type="text"
                  value={editAttForm.lokasiMasukNama}
                  onChange={(e) => setEditAttForm((p) => ({ ...p, lokasiMasukNama: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Materi / Catatan (Opsional)</label>
                <input
                  type="text"
                  value={editAttForm.materiPengajaran}
                  onChange={(e) => setEditAttForm((p) => ({ ...p, materiPengajaran: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingAtt}
                  onClick={() => setEditingAtt(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingAtt}
                  className="px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-semibold disabled:opacity-50"
                >
                  {savingAtt ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Attendance Modal */}
      {confirmDeleteAtt && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 short-landscape:p-2 overflow-y-auto">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200">
            <div className="bg-red-600 text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                <h3 className="text-sm font-bold">Hapus Catatan Absensi</h3>
              </div>
              <button type="button" disabled={deletingAtt} onClick={() => setConfirmDeleteAtt(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs text-[#1F2937] overflow-y-auto">
              <p>
                Hapus catatan absensi <strong>{confirmDeleteAtt.staffNama}</strong> pada tanggal{' '}
                <strong className="font-mono-tabular">{formatTanggalID(confirmDeleteAtt.tanggal)}</strong> (Masuk{' '}
                {confirmDeleteAtt.jamCheckIn})?
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deletingAtt}
                  onClick={() => setConfirmDeleteAtt(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingAtt}
                  onClick={async () => {
                    setDeletingAtt(true);
                    try {
                      await deleteAttendanceRecord(confirmDeleteAtt.id);
                      setConfirmDeleteAtt(null);
                      await onRefresh();
                      onFeedback('ok', 'Data absensi berhasil dihapus.');
                    } catch (err) {
                      onFeedback('err', err instanceof Error ? err.message : 'Gagal menghapus data absensi.');
                    } finally {
                      setDeletingAtt(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
                >
                  {deletingAtt ? 'Menghapus...' : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Izin Modal */}
      {editingIzin && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 short-landscape:p-2 overflow-y-auto">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingIzin(true);
              try {
                await updateIzinRecord(editingIzin.id, editIzinForm);
                setEditingIzin(null);
                await onRefresh();
                onFeedback('ok', `Data izin tanggal ${formatTanggalID(editIzinForm.tanggal)} berhasil diperbarui.`);
              } catch (err) {
                onFeedback('err', err instanceof Error ? err.message : 'Gagal memperbarui data izin.');
              } finally {
                setSavingIzin(false);
              }
            }}
            className="w-full max-w-md bg-white rounded-2xl shadow-xl max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200"
          >
            <div className="bg-[#093275] text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold">Edit Izin — {editingIzin.nama}</h3>
              <button type="button" onClick={() => setEditingIzin(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Tanggal *</label>
                  <input
                    type="date"
                    required
                    value={editIzinForm.tanggal}
                    onChange={(e) => setEditIzinForm((p) => ({ ...p, tanggal: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Status</label>
                  <select
                    value={editIzinForm.status}
                    onChange={(e) =>
                      setEditIzinForm((p) => ({ ...p, status: e.target.value as IzinRequest['status'] }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="MENUNGGU">MENUNGGU</option>
                    <option value="DISETUJUI">DISETUJUI</option>
                    <option value="DITOLAK">DITOLAK</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Jenis Izin *</label>
                <input
                  type="text"
                  required
                  value={editIzinForm.jenisIzin}
                  onChange={(e) => setEditIzinForm((p) => ({ ...p, jenisIzin: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Alasan *</label>
                <textarea
                  rows={2}
                  required
                  value={editIzinForm.alasan}
                  onChange={(e) => setEditIzinForm((p) => ({ ...p, alasan: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Tugas Dilimpahkan</label>
                <input
                  type="text"
                  value={editIzinForm.tugasDilimpahkan}
                  onChange={(e) => setEditIzinForm((p) => ({ ...p, tugasDilimpahkan: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Catatan Admin</label>
                <input
                  type="text"
                  value={editIzinForm.catatanAdmin}
                  onChange={(e) => setEditIzinForm((p) => ({ ...p, catatanAdmin: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingIzin}
                  onClick={() => setEditingIzin(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingIzin}
                  className="px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-semibold disabled:opacity-50"
                >
                  {savingIzin ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Izin Modal */}
      {confirmDeleteIzin && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 short-landscape:p-2 overflow-y-auto">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200">
            <div className="bg-red-600 text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                <h3 className="text-sm font-bold">Hapus Pengajuan Izin</h3>
              </div>
              <button type="button" disabled={deletingIzin} onClick={() => setConfirmDeleteIzin(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs text-[#1F2937] overflow-y-auto">
              <p>
                Hapus pengajuan izin <strong>{confirmDeleteIzin.nama}</strong> ({confirmDeleteIzin.jenisIzin}) pada tanggal{' '}
                <strong className="font-mono-tabular">{formatTanggalID(confirmDeleteIzin.tanggal)}</strong>?
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deletingIzin}
                  onClick={() => setConfirmDeleteIzin(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingIzin}
                  onClick={async () => {
                    setDeletingIzin(true);
                    try {
                      await deleteIzinRecord(confirmDeleteIzin.id);
                      setConfirmDeleteIzin(null);
                      await onRefresh();
                      onFeedback('ok', 'Data izin berhasil dihapus.');
                    } catch (err) {
                      onFeedback('err', err instanceof Error ? err.message : 'Gagal menghapus data izin.');
                    } finally {
                      setDeletingIzin(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
                >
                  {deletingIzin ? 'Menghapus...' : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Cuti Modal */}
      {editingCuti && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 short-landscape:p-2 overflow-y-auto">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingCuti(true);
              try {
                await updateCutiRecord(editingCuti.id, editCutiForm);
                setEditingCuti(null);
                await onRefresh();
                onFeedback('ok', 'Data cuti berhasil diperbarui.');
              } catch (err) {
                onFeedback('err', err instanceof Error ? err.message : 'Gagal memperbarui data cuti.');
              } finally {
                setSavingCuti(false);
              }
            }}
            className="w-full max-w-md bg-white rounded-2xl shadow-xl max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200"
          >
            <div className="bg-[#093275] text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold">Edit Cuti — {editingCuti.nama}</h3>
              <button type="button" onClick={() => setEditingCuti(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Tanggal Mulai *</label>
                  <input
                    type="date"
                    required
                    value={editCutiForm.tanggalMulai}
                    onChange={(e) => setEditCutiForm((p) => ({ ...p, tanggalMulai: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Tanggal Berakhir *</label>
                  <input
                    type="date"
                    required
                    value={editCutiForm.tanggalBerakhir}
                    onChange={(e) => setEditCutiForm((p) => ({ ...p, tanggalBerakhir: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Jenis Cuti *</label>
                  <input
                    type="text"
                    required
                    value={editCutiForm.jenisCuti}
                    onChange={(e) => setEditCutiForm((p) => ({ ...p, jenisCuti: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Lama Cuti (Hari) *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={editCutiForm.jumlahHari}
                    onChange={(e) => setEditCutiForm((p) => ({ ...p, jumlahHari: Number(e.target.value) || 1 }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Status Tahap 1 (Kepala Unit)</label>
                  <select
                    value={editCutiForm.statusKepalaUnit}
                    onChange={(e) =>
                      setEditCutiForm((p) => ({
                        ...p,
                        statusKepalaUnit: e.target.value as CutiRequest['statusKepalaUnit'],
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="MENUNGGU">MENUNGGU</option>
                    <option value="DISETUJUI">DISETUJUI</option>
                    <option value="DITOLAK">DITOLAK</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Status Tahap 2 (Admin)</label>
                  <select
                    value={editCutiForm.statusAdmin}
                    onChange={(e) =>
                      setEditCutiForm((p) => ({
                        ...p,
                        statusAdmin: e.target.value as CutiRequest['statusAdmin'],
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="MENUNGGU">MENUNGGU</option>
                    <option value="DISETUJUI">DISETUJUI</option>
                    <option value="DITOLAK">DITOLAK</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Alasan *</label>
                <textarea
                  rows={2}
                  required
                  value={editCutiForm.alasan}
                  onChange={(e) => setEditCutiForm((p) => ({ ...p, alasan: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Tugas Pelimpahan</label>
                <input
                  type="text"
                  value={editCutiForm.tugasDilimpahkan}
                  onChange={(e) => setEditCutiForm((p) => ({ ...p, tugasDilimpahkan: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Catatan Admin</label>
                <input
                  type="text"
                  value={editCutiForm.catatanAdmin}
                  onChange={(e) => setEditCutiForm((p) => ({ ...p, catatanAdmin: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingCuti}
                  onClick={() => setEditingCuti(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingCuti}
                  className="px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-semibold disabled:opacity-50"
                >
                  {savingCuti ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Cuti Modal */}
      {confirmDeleteCuti && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 short-landscape:p-2 overflow-y-auto">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200">
            <div className="bg-red-600 text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                <h3 className="text-sm font-bold">Hapus Pengajuan Cuti</h3>
              </div>
              <button type="button" disabled={deletingCuti} onClick={() => setConfirmDeleteCuti(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs text-[#1F2937] overflow-y-auto">
              <p>
                Hapus pengajuan cuti <strong>{confirmDeleteCuti.nama}</strong> ({confirmDeleteCuti.jenisCuti},{' '}
                {formatTanggalID(confirmDeleteCuti.tanggalMulai)} s/d {formatTanggalID(confirmDeleteCuti.tanggalBerakhir)})?
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deletingCuti}
                  onClick={() => setConfirmDeleteCuti(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingCuti}
                  onClick={async () => {
                    setDeletingCuti(true);
                    try {
                      await deleteCutiRecord(confirmDeleteCuti.id);
                      setConfirmDeleteCuti(null);
                      await onRefresh();
                      onFeedback('ok', 'Data cuti berhasil dihapus.');
                    } catch (err) {
                      onFeedback('err', err instanceof Error ? err.message : 'Gagal menghapus data cuti.');
                    } finally {
                      setDeletingCuti(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
                >
                  {deletingCuti ? 'Menghapus...' : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Reset & Lihat Password Pegawai Individual */}
      {passwordModalStaff && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 short-landscape:p-2 overflow-y-auto">
          <form
            onSubmit={handleSubmitQuickResetPassword}
            className="w-full max-w-md bg-white rounded-2xl shadow-xl max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200"
          >
            <div className="bg-[#093275] text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <KeyRound className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">Reset &amp; Lihat Password</h3>
                  <p className="text-[11px] text-blue-100 truncate">
                    {passwordModalStaff.namaLengkap} (@{passwordModalStaff.username})
                  </p>
                </div>
              </div>
              <button type="button" disabled={savingResetPwd} onClick={closePasswordModal}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4 text-xs text-[#1F2937] overflow-y-auto">
              {/* Password Saat Ini */}
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#1F2937]">Password Saat Ini</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleToggleRevealPassword(passwordModalStaff.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-[#093275]"
                    >
                      {revealedPasswords[passwordModalStaff.id]?.visible ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" /> Sembunyikan
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />{' '}
                          {revealedPasswords[passwordModalStaff.id]?.loading ? 'Memuat...' : 'Tampilkan'}
                        </>
                      )}
                    </button>
                    {revealedPasswords[passwordModalStaff.id]?.visible &&
                      revealedPasswords[passwordModalStaff.id]?.value && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyPassword(
                              revealedPasswords[passwordModalStaff.id].value!,
                              passwordModalStaff.namaLengkap
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-700"
                        >
                          <Copy className="w-3.5 h-3.5" /> Salin
                        </button>
                      )}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-white border border-slate-200 font-mono-tabular text-sm font-bold">
                  {revealedPasswords[passwordModalStaff.id]?.visible ? (
                    revealedPasswords[passwordModalStaff.id]?.value !== null ? (
                      <span className="text-indigo-900 select-all">
                        {revealedPasswords[passwordModalStaff.id]?.value}
                      </span>
                    ) : (
                      <span className="text-xs font-sans font-normal text-amber-700">
                        {revealedPasswords[passwordModalStaff.id]?.note ||
                          'Password belum tersimpan. Atur password baru di bawah ini agar tersimpan & dapat dilihat.'}
                      </span>
                    )
                  ) : (
                    <span className="tracking-widest text-slate-400">••••••••</span>
                  )}
                </div>
              </div>

              {/* Input Reset Password Baru */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-semibold text-[#1F2937]">Password Baru *</label>
                  <button
                    type="button"
                    onClick={generateQuickPassword}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#093275] text-[11px] font-semibold"
                  >
                    <RefreshCw className="w-3 h-3" /> Buat Acak
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showResetPwdInput ? 'text' : 'password'}
                    required
                    value={resetPwdValue}
                    onChange={(e) => setResetPwdValue(e.target.value)}
                    placeholder="Masukkan password baru (min 2 karakter)"
                    className="w-full pl-3 pr-9 py-2.5 rounded-xl border border-slate-300 font-mono-tabular text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPwdInput((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#093275]"
                  >
                    {showResetPwdInput ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <label className="flex items-center gap-2 text-xs text-[#1F2937] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={resetPwdMustChange}
                    onChange={(e) => setResetPwdMustChange(e.target.checked)}
                  />
                  Anjurkan pegawai ganti password setelah masuk
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingResetPwd}
                  onClick={closePasswordModal}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={savingResetPwd || resetPwdValue.length < 2}
                  className="px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-semibold disabled:opacity-50"
                >
                  {savingResetPwd ? 'Menyimpan...' : 'Simpan Password Baru'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <DokumentasiModal doc={docPreview} onClose={() => setDocPreview(null)} />

      <SuratPerizinanModal
        target={viewingPermitForm}
        school={{ namaSekolah: schoolName, logoHeaderUrl: schoolLogoUrl }}
        directory={staffList}
        currentStaff={viewRiwayatStaff ?? undefined}
        canDownload={true}
        onClose={() => setViewingPermitForm(null)}
      />
    </div>
  );
};
