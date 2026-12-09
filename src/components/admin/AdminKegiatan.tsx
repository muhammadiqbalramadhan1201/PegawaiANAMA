import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Camera,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  MapPin,
  MessageCircle,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { deleteActivity, saveActivity, uploadStaffDocument } from '../../lib/apiService';
import { downloadActivityReportPdf } from '../../lib/pdf';
import {
  formatTanggalID,
  generateId,
  getAcademicYearOptions,
  getCurrentAcademicYear,
  getJakartaDateParts,
  getStatusBadgeClass,
  parseLocationWithLink,
} from '../../lib/utils';
import type { Activity, ActivityAction, JenisPegawai, StaffProfile } from '../../types/app';
import { useRegisterBackOverlay } from '../../hooks/useDashboardBackNavigation';

interface AdminKegiatanProps {
  schoolName: string;
  staffList: StaffProfile[];
  activities: Activity[];
  activityActions: ActivityAction[];
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

const JENIS_OPTIONS: JenisPegawai[] = [
  'Pegawai Tetap',
  'Pegawai Kontrak 1',
  'Pegawai Kontrak 2',
  'Pegawai Freelance',
  'Training',
];

export const AdminKegiatan: React.FC<AdminKegiatanProps> = ({
  schoolName,
  staffList,
  activities,
  activityActions,
  onRefresh,
  onFeedback,
}) => {
  const now = getJakartaDateParts();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [inspectActivity, setInspectActivity] = useState<Activity | null>(null);
  const [inspectSigUrl, setInspectSigUrl] = useState<string | null>(null);
  const [previewFotoUrl, setPreviewFotoUrl] = useState<{ url: string; title: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  useRegisterBackOverlay(showForm, () => setShowForm(false));
  useRegisterBackOverlay(Boolean(inspectActivity), () => setInspectActivity(null));
  useRegisterBackOverlay(Boolean(inspectSigUrl), () => setInspectSigUrl(null));
  useRegisterBackOverlay(Boolean(previewFotoUrl), () => setPreviewFotoUrl(null));

  const [namaKegiatan, setNamaKegiatan] = useState('');
  const [lokasi, setLokasi] = useState('');
  const [lokasiUrl, setLokasiUrl] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const [tampilDiTanggalPenting, setTampilDiTanggalPenting] = useState(true);
  const [tanggal, setTanggal] = useState(now.isoDate);
  const [jamMulai, setJamMulai] = useState('08:00');
  const [jamSelesai, setJamSelesai] = useState('11:00');
  const [tahunAjaran, setTahunAjaran] = useState(getCurrentAcademicYear());
  const [selectedJenis, setSelectedJenis] = useState<string[]>([]);
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([]);

  const activeStaff = useMemo(
    () => staffList.filter((s) => s.statusPegawai === 'Aktif' && s.statusAkun === 'Aktif'),
    [staffList]
  );

  const openCreate = () => {
    setEditing(null);
    setNamaKegiatan('');
    setLokasi('');
    setLokasiUrl('');
    setFotoUrl('');
    setTampilDiTanggalPenting(true);
    setTanggal(now.isoDate);
    setJamMulai('08:00');
    setJamSelesai('11:00');
    setTahunAjaran(getCurrentAcademicYear());
    setSelectedJenis([]);
    setSelectedStaffIds([]);
    setShowForm(true);
  };

  const openEdit = (act: Activity) => {
    setEditing(act);
    setNamaKegiatan(act.namaKegiatan);
    setLokasi(act.lokasi);
    setLokasiUrl(act.lokasiUrl || '');
    setFotoUrl(act.fotoUrl || '');
    setTampilDiTanggalPenting(act.tampilDiTanggalPenting !== false);
    setTanggal(act.tanggal);
    setJamMulai(act.jamMulai);
    setJamSelesai(act.jamSelesai);
    setTahunAjaran(act.tahunAjaran);
    setSelectedJenis(act.targetJenisPegawai || []);
    setSelectedStaffIds(act.targetStaffIds || []);
    setShowForm(true);
  };

  const toggleJenis = (jenis: string) => {
    const next = selectedJenis.includes(jenis)
      ? selectedJenis.filter((j) => j !== jenis)
      : [...selectedJenis, jenis];
    setSelectedJenis(next);
    const matchingIds = activeStaff.filter((s) => next.includes(s.jenisPegawai)).map((s) => s.id);
    setSelectedStaffIds(matchingIds);
  };

  const toggleStaff = (id: string) => {
    setSelectedStaffIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const uploadedUrl = await uploadStaffDocument(file, 'activity_photo');
      setFotoUrl(uploadedUrl);
      onFeedback('ok', 'Foto kegiatan berhasil diunggah.');
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal mengunggah foto kegiatan.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedStaffIds.length === 0) {
      onFeedback('err', 'Pilih minimal satu pegawai sasaran kegiatan.');
      return;
    }
    setSaving(true);
    try {
      const [y, m] = tanggal.split('-').map(Number);
      const targetStaffUids = activeStaff
        .filter((s) => selectedStaffIds.includes(s.id) && s.uid)
        .map((s) => s.uid);

      await saveActivity(
        {
          id: editing ? editing.id : generateId('act'),
          namaKegiatan: namaKegiatan.trim(),
          lokasi: lokasi.trim(),
          lokasiUrl: lokasiUrl.trim() || undefined,
          fotoUrl: fotoUrl.trim() || undefined,
          tampilDiTanggalPenting,
          tanggal,
          bulan: m || now.month,
          tahun: y || now.year,
          jamMulai,
          jamSelesai,
          tahunAjaran,
          targetJenisPegawai: selectedJenis,
          targetStaffIds: selectedStaffIds,
          targetStaffUids,
        },
        !editing
      );
      setShowForm(false);
      await onRefresh();
      onFeedback('ok', `Kegiatan "${namaKegiatan}" berhasil disimpan.`);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan kegiatan.');
    } finally {
      setSaving(false);
    }
  };

  const shareWhatsApp = (act: Activity) => {
    const parsedLoc = parseLocationWithLink(act.lokasi, act.lokasiUrl);
    const locLine = parsedLoc.url
      ? parsedLoc.label && parsedLoc.label !== parsedLoc.url
        ? `${parsedLoc.label} (${parsedLoc.url})`
        : parsedLoc.url
      : parsedLoc.label;
    const msg = `Assalamu'alaikum. Undangan Kegiatan: *${act.namaKegiatan}*\nTanggal: ${formatTanggalID(act.tanggal)}\nWaktu: ${act.jamMulai} - ${act.jamSelesai} WIB\nLokasi: ${locLine}\nMohon melakukan konfirmasi kehadiran/TTD di APP PEGAWAI.`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F2937]">Manajemen Kegiatan Pegawai</h2>
          <p className="text-xs text-[#6B7280]">
            Buat kegiatan, unggah foto profil kegiatan, tautan lokasi, hubungkan ke Tanggal Penting, dan pantau TTD/Izin.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0A3A82] text-white text-xs font-bold hover:bg-[#062454]"
        >
          <Plus className="w-4 h-4" />
          Buat Kegiatan
        </button>
      </div>

      {/* Card Layout matching Slip Gaji TTD card aesthetic */}
      {activities.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 text-center text-xs text-[#6B7280]">
          Belum ada kegiatan terdaftar.
        </div>
      ) : (
        <div className="space-y-3">
          {activities.map((act) => {
            const actsForThis = activityActions.filter((a) => a.activityId === act.id);
            const ttdCount = actsForThis.filter((a) => a.tipeAksi === 'TTD').length;
            const izinCount = actsForThis.filter((a) => a.tipeAksi === 'IZIN').length;
            const saranCount = actsForThis.filter((a) => Boolean(a.saran && a.saran.trim())).length;
            const targetCount = act.targetStaffIds?.length || 0;
            const belumCount = Math.max(0, targetCount - actsForThis.length);
            const targetStaffObjs = staffList.filter((s) => act.targetStaffIds.includes(s.id));
            const parsedLoc = parseLocationWithLink(act.lokasi, act.lokasiUrl);

            return (
              <div
                key={act.id}
                className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  {act.fotoUrl ? (
                    <button
                      type="button"
                      onClick={() => setPreviewFotoUrl({ url: act.fotoUrl!, title: act.namaKegiatan })}
                      className="w-20 h-20 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0 hover:ring-2 hover:ring-[#0A3A82] transition-all"
                      title="Klik untuk memperbesar foto kegiatan"
                    >
                      <img
                        src={act.fotoUrl}
                        alt={act.namaKegiatan}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ) : (
                    <div className="w-20 h-20 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center text-slate-400 shrink-0">
                      <ImageIcon className="w-6 h-6" />
                      <span className="text-[9px] mt-1 font-semibold">Tanpa Foto</span>
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-sm text-[#1F2937]">{act.namaKegiatan}</h3>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                        TA {act.tahunAjaran}
                      </span>
                      {act.tampilDiTanggalPenting && (
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-[#093275] border border-blue-200 text-[10px] font-bold">
                          Terkoneksi Tanggal Penting
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4B5563]">
                      <span className="inline-flex items-center gap-1 font-medium text-[#1F2937]">
                        <Calendar className="w-3.5 h-3.5 text-[#093275]" />
                        {formatTanggalID(act.tanggal)}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-tabular">
                        <Clock className="w-3.5 h-3.5 text-[#093275]" />
                        {act.jamMulai}–{act.jamSelesai} WIB
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#374151]">
                      <MapPin className="w-3.5 h-3.5 text-[#093275] shrink-0" />
                      {parsedLoc.label && parsedLoc.label !== parsedLoc.url && (
                        <span>{parsedLoc.label}</span>
                      )}
                      {parsedLoc.url && (
                        <a
                          href={parsedLoc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 border border-blue-200 text-[#093275] font-semibold text-[11px] hover:bg-blue-100"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Buka Tautan Lokasi
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-mono-tabular">
                      <span className="text-[#4B5563]">
                        Peserta: <strong className="text-[#1F2937]">{targetCount}</strong>
                      </span>
                      <span className="text-emerald-700">
                        TTD: <strong>{ttdCount}</strong>
                      </span>
                      <span className="text-blue-700">
                        Izin: <strong>{izinCount}</strong>
                      </span>
                      <span className="text-red-600">
                        Belum: <strong>{belumCount}</strong>
                      </span>
                      {saranCount > 0 && (
                        <span className="text-[#093275]">
                          Saran: <strong>{saranCount}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                  <button
                    type="button"
                    onClick={() => setInspectActivity(act)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Peserta &amp; TTD
                  </button>
                  <button
                    type="button"
                    onClick={() => shareWhatsApp(act)}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100"
                    title="Bagikan ke WhatsApp"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WA
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadActivityReportPdf(schoolName, act, targetStaffObjs, actsForThis)}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-[#0A3A82] text-white text-xs font-semibold hover:bg-[#062454]"
                    title="Unduh Laporan PDF"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(act)}
                    className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50"
                    title="Edit"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteActivity(act.id);
                      await onRefresh();
                      onFeedback('ok', 'Kegiatan dihapus.');
                    }}
                    className="p-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50"
                    title="Hapus"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#0A3A82] to-[#062454] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-bold text-base">{editing ? 'Edit Kegiatan' : 'Buat Kegiatan Baru'}</h3>
              <button type="button" onClick={() => setShowForm(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3 overflow-y-auto text-xs">
              <div>
                <label className="block font-bold mb-1">Nama Kegiatan *</label>
                <input
                  type="text"
                  value={namaKegiatan}
                  onChange={(e) => setNamaKegiatan(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">Lokasi (Teks Biasa atau Paste Link) *</label>
                  <input
                    type="text"
                    value={lokasi}
                    onChange={(e) => setLokasi(e.target.value)}
                    placeholder="Misal: Aula MAN 1 atau paste URL Zoom/Maps"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Link Lokasi Khusus (Opsional)</label>
                  <input
                    type="url"
                    value={lokasiUrl}
                    onChange={(e) => setLokasiUrl(e.target.value)}
                    placeholder="https://maps.app.goo.gl/... atau link rapat"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              {/* Photo Upload */}
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <label className="block font-bold text-[#1F2937]">Foto Profil Kegiatan (Opsional)</label>
                <div className="flex flex-wrap items-center gap-3">
                  {fotoUrl ? (
                    <div className="relative w-20 h-20 rounded-xl overflow-hidden border border-slate-300 bg-white">
                      <img
                        src={fotoUrl}
                        alt="Preview kegiatan"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setFotoUrl('')}
                        className="absolute top-1 right-1 p-1 rounded-full bg-red-600 text-white shadow"
                        title="Hapus foto"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <div className="w-20 h-20 rounded-xl border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center text-slate-400">
                      <Camera className="w-5 h-5" />
                      <span className="text-[10px] mt-1">Belum ada</span>
                    </div>
                  )}

                  <div className="flex-1 min-w-[180px] space-y-1.5">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer font-semibold text-[#1F2937]">
                      <Camera className="w-3.5 h-3.5 text-[#0A3A82]" />
                      <span>{uploadingPhoto ? 'Mengunggah foto...' : fotoUrl ? 'Ganti Foto Kegiatan' : 'Unggah Foto Kegiatan'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingPhoto}
                        onChange={(e) => void handlePhotoUpload(e.target.files?.[0])}
                      />
                    </label>
                    <p className="text-[11px] text-[#6B7280]">
                      Foto ini menjadi gambar profil kegiatan yang dapat dilihat dan diperbesar oleh pegawai.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block font-bold mb-1">Tanggal *</label>
                  <input
                    type="date"
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Mulai *</label>
                  <input
                    type="time"
                    value={jamMulai}
                    onChange={(e) => setJamMulai(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Selesai *</label>
                  <input
                    type="time"
                    value={jamSelesai}
                    onChange={(e) => setJamSelesai(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Tahun Ajaran</label>
                  <select
                    value={tahunAjaran}
                    onChange={(e) => setTahunAjaran(e.target.value)}
                    className="w-full px-2 py-2 rounded-xl border border-slate-300"
                  >
                    {getAcademicYearOptions().map((ta) => (
                      <option key={ta} value={ta}>
                        {ta}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-blue-200 bg-blue-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tampilDiTanggalPenting}
                  onChange={(e) => setTampilDiTanggalPenting(e.target.checked)}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-bold text-[#093275] block">Hubungkan ke Tanggal Penting Dashboard</span>
                  <span className="text-[11px] text-[#4B5563]">
                    Otomatis menyinkronkan kegiatan ini ke daftar Tanggal Penting untuk peserta sasaran.
                  </span>
                </div>
              </label>

              <div>
                <label className="block font-bold mb-1.5">Pilih Cepat Berdasarkan Jenis Pegawai</label>
                <div className="flex flex-wrap gap-1.5">
                  {JENIS_OPTIONS.map((j) => (
                    <button
                      key={j}
                      type="button"
                      onClick={() => toggleJenis(j)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold ${
                        selectedJenis.includes(j)
                          ? 'bg-[#0A3A82] text-white border-[#0A3A82]'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {j}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1.5">
                  Pegawai yang Dituju ({selectedStaffIds.length} dipilih)
                </label>
                <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1">
                  {activeStaff.map((s) => (
                    <label key={s.id} className="flex items-center gap-2 p-1.5 rounded hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedStaffIds.includes(s.id)}
                        onChange={() => toggleStaff(s.id)}
                      />
                      <span className="font-semibold text-[#1F2937]">{s.namaLengkap}</span>
                      <span className="text-[#6B7280]">({s.jenisPegawai})</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingPhoto}
                  className="px-4 py-2 rounded-xl bg-[#0A3A82] text-white font-bold disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Kegiatan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inspect Participants & Signatures Modal */}
      {inspectActivity && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#0A3A82] to-[#062454] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">Daftar Peserta &amp; TTD — {inspectActivity.namaKegiatan}</h3>
                <p className="text-[11px] text-blue-100 mt-0.5">
                  {formatTanggalID(inspectActivity.tanggal)} · {inspectActivity.jamMulai}–{inspectActivity.jamSelesai} WIB
                </p>
              </div>
              <button type="button" onClick={() => setInspectActivity(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto text-xs space-y-2">
              {staffList
                .filter((s) => inspectActivity.targetStaffIds.includes(s.id))
                .map((s, idx) => {
                  const act = activityActions.find(
                    (a) => a.activityId === inspectActivity.id && a.staffId === s.id
                  );
                  const status = act ? act.tipeAksi : 'BELUM';
                  const sigUrl =
                    act?.tipeAksi === 'TTD' ? act.signatureDataUrl || act.signatureStoragePath || '' : '';
                  return (
                    <div
                      key={s.id}
                      className="p-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-bold text-[#1F2937]">
                          {idx + 1}. {s.namaLengkap}
                        </p>
                        <p className="text-[#6B7280]">
                          {s.jenisPegawai}
                          {act?.actedAt ? ` · ${act.actedAt}` : ''}
                          {act?.alasanIzin ? ` · Alasan: ${act.alasanIzin}` : ''}
                        </p>
                        {act?.saran && (
                          <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-blue-50/80 border border-blue-200 text-[#1F2937] text-[11px] leading-relaxed">
                            <span className="font-bold text-[#093275]">Saran: </span>
                            <span className="whitespace-pre-line break-words">{act.saran}</span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(status)}`}>
                          {status}
                        </span>
                        {sigUrl ? (
                          <button
                            type="button"
                            onClick={() => setInspectSigUrl(sigUrl)}
                            title="Perbesar tanda tangan"
                            className="bg-white border border-slate-200 rounded-lg p-1 hover:ring-2 hover:ring-[#0A3A82] transition-shadow"
                          >
                            <img
                              src={sigUrl}
                              alt={`TTD ${s.namaLengkap}`}
                              referrerPolicy="no-referrer"
                              className="h-11 w-28 object-contain"
                            />
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#6B7280] w-28 text-center">
                            {status === 'IZIN' ? 'Izin' : 'Belum TTD'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {inspectSigUrl && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-2xl p-4 max-w-sm w-full space-y-3">
            <div className="flex justify-between items-center">
              <strong className="text-sm">Gambar Tanda Tangan</strong>
              <button type="button" onClick={() => setInspectSigUrl(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <img src={inspectSigUrl} alt="Tanda tangan" referrerPolicy="no-referrer" className="w-full border rounded-xl" />
          </div>
        </div>
      )}

      {previewFotoUrl && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
          <div className="bg-white rounded-2xl p-4 max-w-lg w-full space-y-3">
            <div className="flex justify-between items-center gap-2">
              <strong className="text-sm text-[#1F2937] truncate">{previewFotoUrl.title}</strong>
              <button type="button" onClick={() => setPreviewFotoUrl(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewFotoUrl.url}
              alt={previewFotoUrl.title}
              referrerPolicy="no-referrer"
              className="w-full max-h-[70vh] object-contain rounded-xl border border-slate-200 bg-slate-50"
            />
          </div>
        </div>
      )}
    </div>
  );
};
