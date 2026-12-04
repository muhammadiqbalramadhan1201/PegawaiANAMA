import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  Camera,
  CheckCircle2,
  DollarSign,
  Edit3,
  Eye,
  FileUp,
  History,
  KeyRound,
  LogIn,
  MessageCircle,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import {
  deleteAttendanceRecord,
  deleteStaffRecord,
  saveStaffRecord,
  updateAttendanceRecord,
  uploadStaffDocument,
} from '../../lib/apiService';
import {
  computeDurationLabel,
  createDefaultSchedule,
  formatRupiah,
  formatTanggalID,
  generateId,
  getJakartaDateParts,
  getStatusBadgeClass,
  HARI_LIST,
  isKepalaUnitJabatan,
  NAMA_BULAN,
  sanitizeSafeUrl,
} from '../../lib/utils';
import type {
  AttendanceRecord,
  DayKey,
  GeofenceLocation,
  JenisPegawai,
  PayrollRecord,
  StaffProfile,
  StaffRole,
  StatusAkun,
  StatusPegawai,
  WeeklySchedule,
} from '../../types/app';

interface AdminTambahPegawaiProps {
  staffList: StaffProfile[];
  geofences: GeofenceLocation[];
  attendanceList?: AttendanceRecord[];
  payrollList?: PayrollRecord[];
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
  staffList,
  geofences,
  attendanceList = [],
  payrollList = [],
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
  const [viewAttendanceStaff, setViewAttendanceStaff] = useState<StaffProfile | null>(null);
  const [attFilterMonth, setAttFilterMonth] = useState<string>('ALL');
  const [attFilterYear, setAttFilterYear] = useState<string>('ALL');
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
  const [confirmDeleteStaff, setConfirmDeleteStaff] = useState<StaffProfile | null>(null);
  const [deleting, setDeleting] = useState(false);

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
    setShowForm(true);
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
    field: 'dokumenSpkUrl' | 'dokumenPedomanUrl' | 'dokumenPendukungUrl' | 'fotoProfilUrl'
  ) => {
    if (!file) return;
    setUploadingField(field);
    try {
      const folder = field === 'fotoProfilUrl' ? 'profile_photo' : `staff_${form.id}`;
      const url = await uploadStaffDocument(file, folder);
      setForm((prev) => ({ ...prev, [field]: url }));
      onFeedback(
        'ok',
        field === 'fotoProfilUrl'
          ? `Foto profil ${file.name} berhasil diunggah (terkompres).`
          : `Dokumen ${file.name} berhasil diunggah.`
      );
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal mengunggah dokumen.');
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
          cutiJatahTahunan: Number(form.cutiJatahTahunan) || 12,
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
      {/* Header & Controls */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#1F2937]">Tambah & Kelola Data Pegawai</h3>
          <p className="text-xs text-[#6B7280]">
            Kelola identitas, kontrak, jadwal Senin–Minggu, komponen payroll default, dan akses login pegawai.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddForm}
          className="px-4 py-2.5 rounded-xl bg-[#0A3A82] hover:bg-[#062454] text-white text-xs font-semibold flex items-center justify-center gap-2 min-h-[42px]"
        >
          <UserPlus className="w-4 h-4" />
          Tambah Pegawai Baru
        </button>
      </div>

      {/* Add / Edit Form (Sections A–F) */}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 md:p-5 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h4 className="text-sm font-bold text-[#0A3A82]">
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
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#0A3A82] bg-blue-50 px-3 py-1.5 rounded-lg inline-block">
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
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0A3A82] hover:bg-[#062454] text-white text-[11px] font-semibold cursor-pointer">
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
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#0A3A82] bg-blue-50 px-3 py-1.5 rounded-lg inline-block">
              B. Status Kepegawaian & Peran
            </h5>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Jabatan *</label>
                <input
                  type="text"
                  required
                  value={form.jabatan}
                  onChange={(e) => setForm({ ...form, jabatan: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  placeholder="Guru Tahfidz / Kepala Sekolah"
                />
                {isKepalaUnitJabatan(form.jabatan) && (
                  <p className="text-[10px] text-emerald-700 font-semibold mt-1">
                    Otomatis aktif sebagai Kepala Unit (Persetujuan Cuti Tahap 1).
                  </p>
                )}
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
                  onChange={(e) => setForm({ ...form, cutiJatahTahunan: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                />
              </div>
            </div>
          </div>

          {/* Section C: Data Kontrak & Dokumen */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#0A3A82] bg-blue-50 px-3 py-1.5 rounded-lg inline-block">
              C. Data Kontrak & Dokumen Pegawai
            </h5>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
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
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Status Kontrak</label>
                <input
                  type="text"
                  value={form.statusKontrak}
                  onChange={(e) => setForm({ ...form, statusKontrak: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  placeholder="Kontrak 1 / Tetap"
                />
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] space-y-0.5">
                <div>Masa Kerja: <span className="font-bold text-[#1F2937]">{contractSummary.masaKerja}</span></div>
                <div>Durasi Kontrak: <span className="font-bold text-[#1F2937]">{contractSummary.durasiKontrak}</span></div>
                <div>Sisa Kontrak: <span className="font-bold text-[#0A3A82]">{contractSummary.sisaKontrak}</span></div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                { key: 'dokumenSpkUrl' as const, label: 'Dokumen SPK / SK' },
                { key: 'dokumenPedomanUrl' as const, label: 'Pedoman Kerja' },
                { key: 'dokumenPendukungUrl' as const, label: 'Dokumen Pendukung Lain' },
              ].map((docItem) => (
                <div key={docItem.key} className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                  <label className="block text-xs font-semibold text-[#1F2937]">{docItem.label}</label>
                  <input
                    type="text"
                    value={form[docItem.key]}
                    onChange={(e) => setForm({ ...form, [docItem.key]: e.target.value })}
                    placeholder="URL dokumen atau unggah file..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-[11px] bg-white"
                  />
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-semibold cursor-pointer">
                    <FileUp className="w-3.5 h-3.5 text-[#0A3A82]" />
                    {uploadingField === docItem.key ? 'Mengunggah...' : 'Unggah File'}
                    <input
                      type="file"
                      className="hidden"
                      accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                      onChange={(e) => void handleUploadDoc(e.target.files?.[0], docItem.key)}
                    />
                  </label>
                </div>
              ))}
            </div>
          </div>

          {/* Section D: Jadwal Kerja Mingguan */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="text-xs font-bold uppercase tracking-wider text-[#0A3A82] bg-blue-50 px-3 py-1.5 rounded-lg inline-block">
                D. Jadwal Kerja Mingguan (Senin – Minggu)
              </h5>
              <button
                type="button"
                onClick={applyStandardSchedule}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-[11px] font-semibold hover:bg-slate-50"
              >
                Isi Standar Sen–Jum (07:15–15:30)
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
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#0A3A82] bg-blue-50 px-3 py-1.5 rounded-lg inline-block">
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
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#0A3A82] bg-blue-50 px-3 py-1.5 rounded-lg inline-block">
              F. Pengaturan Akun Login & Lokasi Absensi
            </h5>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                <div className="font-semibold text-xs text-[#1F2937] flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#0A3A82]" />
                  {isNew ? 'Password Awal Akun Pegawai *' : 'Reset Password Pegawai (Opsional)'}
                </div>
                <input
                  type="password"
                  required={isNew}
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  placeholder={isNew ? 'Minimal 2 karakter (wajib)' : 'Kosongkan jika password tidak diubah'}
                />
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
              onClick={() => setShowForm(false)}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-[#0A3A82] hover:bg-[#062454] text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Menyimpan...' : isNew ? 'Simpan Pegawai Baru' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      )}

      {/* Section G: Direktori Pegawai */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="text-sm font-bold text-[#1F2937]">
            G. Direktori Pegawai ({filteredStaff.length} dari {staffList.length})
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama / username / NIY..."
                className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs w-56"
              />
            </div>
            <select
              value={filterJenis}
              onChange={(e) => setFilterJenis(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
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
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
            >
              <option value="ALL">Semua Status</option>
              <option value="Aktif">Aktif</option>
              <option value="Pending">Pending</option>
              <option value="Tidak Aktif">Tidak Aktif</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 text-[#1F2937] border-b border-slate-200">
                <th className="p-2.5">Pegawai</th>
                <th className="p-2.5">NIY / Jabatan</th>
                <th className="p-2.5">Jenis & Peran</th>
                <th className="p-2.5">Status Akun</th>
                <th className="p-2.5">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStaff.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="p-2.5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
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
                      <div className="min-w-0">
                        <div className="font-semibold text-[#1F2937]">{s.namaLengkap}</div>
                        <div className="text-[11px] text-[#0A3A82] font-mono-tabular">@{s.username || '-'}</div>
                        {s.email && <div className="text-[10px] text-[#6B7280]">{s.email}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="p-2.5">
                    <div className="font-mono-tabular font-semibold">{s.niy || '-'}</div>
                    <div className="text-[11px] text-[#6B7280]">{s.jabatan}</div>
                  </td>
                  <td className="p-2.5">
                    <div>{s.jenisPegawai}</div>
                    <div className="flex flex-wrap gap-1 mt-0.5">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                        {s.role}
                      </span>
                      {s.isKepalaUnit && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-[#0A3A82] font-semibold">
                          Kepala Unit
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="p-2.5">
                    <div className="flex flex-col gap-1 items-start">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${getStatusBadgeClass(s.statusAkun)}`}>
                        Akun: {s.statusAkun}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${getStatusBadgeClass(s.statusPegawai)}`}>
                        Status: {s.statusPegawai}
                      </span>
                    </div>
                  </td>
                  <td className="p-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {onOpenEmployeeView && (
                        <button
                          type="button"
                          onClick={() => onOpenEmployeeView(s)}
                          className="px-2 py-1 rounded-lg bg-[#0A3A82] text-white hover:bg-[#062454] text-[11px] font-semibold inline-flex items-center gap-1"
                          title={`Masuk ke tampilan pegawai ${s.namaLengkap}`}
                        >
                          <LogIn className="w-3 h-3" /> Masuk
                        </button>
                      )}
                      {(() => {
                        const cleanWa = (s.noWa || '').replace(/[^0-9]/g, '');
                        const waNum = cleanWa.startsWith('0') ? `62${cleanWa.slice(1)}` : cleanWa;
                        const waText = encodeURIComponent(`Assalamu'alaikum ${s.namaLengkap}, informasi kepegawaian.`);
                        return waNum ? (
                          <a
                            href={`https://wa.me/${waNum}?text=${waText}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[11px] font-semibold inline-flex items-center gap-1"
                            title={`Hubungi ${s.namaLengkap} via WhatsApp`}
                          >
                            <MessageCircle className="w-3 h-3" /> WhatsApp
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onFeedback('err', `Nomor WhatsApp untuk ${s.namaLengkap} belum diisi.`)}
                            className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 text-[11px] font-semibold inline-flex items-center gap-1"
                            title="Nomor WhatsApp belum diisi"
                          >
                            <MessageCircle className="w-3 h-3" /> WhatsApp
                          </button>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => setViewProfile(s)}
                        className="px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3" /> Profil
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewSalaryStaff(s)}
                        className="px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <DollarSign className="w-3 h-3" /> Riwayat Gaji
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAttFilterMonth('ALL');
                          setAttFilterYear('ALL');
                          setViewAttendanceStaff(s);
                        }}
                        className="px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <History className="w-3 h-3" /> Riwayat Absensi
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditForm(s)}
                        className="px-2 py-1 rounded-lg bg-blue-50 text-[#0A3A82] hover:bg-blue-100 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3 h-3" /> Edit
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleToggleActive(s)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 ${
                          s.statusAkun === 'Aktif' && s.statusPegawai === 'Aktif'
                            ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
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
                        className="px-2 py-1 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 text-[11px] font-semibold inline-flex items-center gap-1"
                        title="Hapus Profil Pegawai"
                      >
                        <Trash2 className="w-3 h-3" /> Hapus
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredStaff.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-[#6B7280]">
                    Tidak ada pegawai yang cocok dengan filter pencarian.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View Profile Modal */}
      {viewProfile && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white rounded-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="bg-[#0A3A82] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center overflow-hidden shrink-0">
                  {sanitizeSafeUrl(viewProfile.fotoProfilUrl) ? (
                    <img
                      src={sanitizeSafeUrl(viewProfile.fotoProfilUrl)!}
                      alt={viewProfile.namaLengkap}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-6 h-6 text-white" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">{viewProfile.namaLengkap}</h3>
                  <p className="text-xs text-blue-100 truncate">
                    {viewProfile.jabatan} · {viewProfile.jenisPegawai}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setViewProfile(null)} className="p-1.5 rounded-lg hover:bg-white/15 shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div><span className="text-[#6B7280]">Username:</span> <span className="font-semibold font-mono-tabular">@{viewProfile.username || '-'}</span></div>
                <div><span className="text-[#6B7280]">Email:</span> <span className="font-semibold">{viewProfile.email || '-'}</span></div>
                <div><span className="text-[#6B7280]">NIY:</span> <span className="font-semibold font-mono-tabular">{viewProfile.niy || '-'}</span></div>
                <div><span className="text-[#6B7280]">WhatsApp:</span> <span className="font-semibold font-mono-tabular">{viewProfile.noWa || '-'}</span></div>
                <div><span className="text-[#6B7280]">Pendidikan:</span> <span className="font-semibold">{viewProfile.pendidikanTerakhir || '-'}</span></div>
                <div><span className="text-[#6B7280]">Mulai Kerja:</span> <span className="font-semibold">{formatTanggalID(viewProfile.tanggalMulaiBekerja)}</span></div>
                <div><span className="text-[#6B7280]">Akhir Kontrak:</span> <span className="font-semibold">{formatTanggalID(viewProfile.tanggalAkhirKontrak)}</span></div>
                <div><span className="text-[#6B7280]">Bank / Rek:</span> <span className="font-semibold font-mono-tabular">{viewProfile.namaBank || '-'} / {viewProfile.noRekening || '-'}</span></div>
                <div><span className="text-[#6B7280]">Gaji Pokok Default:</span> <span className="font-semibold font-mono-tabular">{formatRupiah(viewProfile.gajiPokokDefault || 0)}</span></div>
                <div className="sm:col-span-2"><span className="text-[#6B7280]">Alamat:</span> <span className="font-semibold">{viewProfile.alamatRumah || '-'}</span></div>
              </div>

              <div>
                <h4 className="font-bold text-[#1F2937] mb-2">Jadwal Kerja Mingguan</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {HARI_LIST.map((h) => {
                    const slot = viewProfile.jadwalKerja?.[h.key];
                    return (
                      <div key={h.key} className="p-2 rounded-lg border border-slate-200 bg-white">
                        <div className="font-semibold text-[#0A3A82]">{h.label}</div>
                        <div className="font-mono-tabular text-[11px]">
                          {slot?.jamMasuk && slot?.jamPulang ? `${slot.jamMasuk} - ${slot.jamPulang}` : 'Libur'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {(viewProfile.dokumenSpkUrl || viewProfile.dokumenPedomanUrl || viewProfile.dokumenPendukungUrl) && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {viewProfile.dokumenSpkUrl && (
                    <a
                      href={viewProfile.dokumenSpkUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-blue-50 text-[#0A3A82] font-semibold underline"
                    >
                      Buka Dokumen SPK
                    </a>
                  )}
                  {viewProfile.dokumenPedomanUrl && (
                    <a
                      href={viewProfile.dokumenPedomanUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-blue-50 text-[#0A3A82] font-semibold underline"
                    >
                      Buka Pedoman
                    </a>
                  )}
                  {viewProfile.dokumenPendukungUrl && (
                    <a
                      href={viewProfile.dokumenPendukungUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-blue-50 text-[#0A3A82] font-semibold underline"
                    >
                      Dokumen Pendukung
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Staff Confirmation Modal */}
      {confirmDeleteStaff && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden border border-slate-200">
            <div className="bg-red-600 text-white px-5 py-4 flex items-center justify-between">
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
            <div className="p-5 space-y-3 text-xs text-[#1F2937]">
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
              <div className="bg-[#0A3A82] text-white px-5 py-4 flex items-center justify-between gap-3">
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
                        <div className="text-base font-extrabold font-mono-tabular text-[#0A3A82]">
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

      {/* Riwayat Absensi Modal (with Edit & Delete) */}
      {viewAttendanceStaff && (() => {
        const staffAttAll = attendanceList
          .filter((a) => a.staffId === viewAttendanceStaff.id)
          .sort((a, b) => b.tanggal.localeCompare(a.tanggal));
        const yearChoices = Array.from(
          new Set(staffAttAll.map((a) => a.tanggal.slice(0, 4)).filter((y) => /^\d{4}$/.test(y)))
        ).sort((a, b) => b.localeCompare(a));
        const filteredAtt = staffAttAll.filter((a) => {
          if (attFilterYear !== 'ALL' && !a.tanggal.startsWith(attFilterYear)) return false;
          if (attFilterMonth !== 'ALL' && a.tanggal.slice(5, 7) !== attFilterMonth) return false;
          return true;
        });

        return (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="w-full max-w-4xl bg-white rounded-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
              <div className="bg-[#0A3A82] text-white px-5 py-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CalendarClock className="w-5 h-5 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold truncate">Riwayat Absensi — {viewAttendanceStaff.namaLengkap}</h3>
                    <p className="text-xs text-blue-100 truncate">
                      {viewAttendanceStaff.jabatan} · Total {filteredAtt.length} catatan ditampilkan
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewAttendanceStaff(null)}
                  className="p-1.5 rounded-lg hover:bg-white/15 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={attFilterMonth}
                    onChange={(e) => setAttFilterMonth(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                  >
                    <option value="ALL">Semua Bulan</option>
                    {NAMA_BULAN.map((m, idx) => (
                      <option key={m} value={String(idx + 1).padStart(2, '0')}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <select
                    value={attFilterYear}
                    onChange={(e) => setAttFilterYear(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                  >
                    <option value="ALL">Semua Tahun</option>
                    {yearChoices.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="text-[11px] text-[#6B7280]">
                  Gunakan tombol <strong>Edit</strong> atau <strong>Hapus</strong> untuk koreksi data absensi pegawai.
                </div>
              </div>

              <div className="p-4 overflow-y-auto flex-1 text-xs">
                {filteredAtt.length === 0 ? (
                  <p className="text-center text-[#6B7280] py-8">Belum ada catatan absensi yang cocok dengan filter.</p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-100 text-[#1F2937] border-b border-slate-200">
                        <tr>
                          <th className="p-2.5">Tanggal</th>
                          <th className="p-2.5">Masuk</th>
                          <th className="p-2.5">Pulang</th>
                          <th className="p-2.5">Lokasi</th>
                          <th className="p-2.5">Status</th>
                          <th className="p-2.5">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredAtt.map((a) => (
                          <tr key={a.id} className="hover:bg-slate-50">
                            <td className="p-2.5 font-mono-tabular font-semibold">{formatTanggalID(a.tanggal)}</td>
                            <td className="p-2.5 font-mono-tabular">
                              <div>{a.jamCheckIn || '-'}</div>
                              <div className="text-[10px] text-[#6B7280]">{a.statusMasuk || '-'}</div>
                            </td>
                            <td className="p-2.5 font-mono-tabular">
                              <div>{a.jamCheckOut || '-'}</div>
                              {a.statusPulang && (
                                <div className="text-[10px] text-[#6B7280]">{a.statusPulang}</div>
                              )}
                            </td>
                            <td className="p-2.5">
                              <div>{a.lokasiMasukNama || '-'}</div>
                              {a.jarakMasukMeter > 0 && (
                                <div className="text-[10px] text-[#6B7280]">{a.jarakMasukMeter}m</div>
                              )}
                            </td>
                            <td className="p-2.5">
                              <span
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(
                                  a.statusHari
                                )}`}
                              >
                                {a.statusHari}
                              </span>
                            </td>
                            <td className="p-2.5">
                              <div className="flex items-center gap-1.5">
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
                                  className="px-2 py-1 rounded-lg bg-blue-50 text-[#0A3A82] hover:bg-blue-100 text-[11px] font-semibold inline-flex items-center gap-1"
                                >
                                  <Edit3 className="w-3 h-3" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteAtt(a)}
                                  className="px-2 py-1 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 text-[11px] font-semibold inline-flex items-center gap-1"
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
          </div>
        );
      })()}

      {/* Edit Attendance Modal */}
      {editingAtt && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4">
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
            <div className="bg-[#0A3A82] text-white px-5 py-3.5 flex items-center justify-between">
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
                  className="px-4 py-2 rounded-xl bg-[#0A3A82] hover:bg-[#062454] text-white font-semibold disabled:opacity-50"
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
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl overflow-hidden border border-slate-200">
            <div className="bg-red-600 text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                <h3 className="text-sm font-bold">Hapus Catatan Absensi</h3>
              </div>
              <button type="button" disabled={deletingAtt} onClick={() => setConfirmDeleteAtt(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs text-[#1F2937]">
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
    </div>
  );
};
