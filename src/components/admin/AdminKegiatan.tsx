import React, { useMemo, useState } from 'react';
import { Download, Edit3, Eye, MessageCircle, Plus, Trash2, X } from 'lucide-react';
import { deleteActivity, saveActivity } from '../../lib/apiService';
import { downloadActivityReportPdf } from '../../lib/pdf';
import {
  formatTanggalID,
  generateId,
  getAcademicYearOptions,
  getCurrentAcademicYear,
  getJakartaDateParts,
  getStatusBadgeClass,
} from '../../lib/utils';
import type { Activity, ActivityAction, JenisPegawai, StaffProfile } from '../../types/app';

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
  const [saving, setSaving] = useState(false);

  const [namaKegiatan, setNamaKegiatan] = useState('');
  const [lokasi, setLokasi] = useState('');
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
    const msg = `Assalamu'alaikum. Undangan Kegiatan: *${act.namaKegiatan}*\nTanggal: ${formatTanggalID(act.tanggal)}\nWaktu: ${act.jamMulai} - ${act.jamSelesai} WIB\nLokasi: ${act.lokasi}\nMohon melakukan konfirmasi kehadiran/TTD di APP PEGAWAI.`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F2937]">Manajemen Kegiatan Pegawai</h2>
          <p className="text-xs text-[#6B7280]">Buat kegiatan, pilih target jenis pegawai, pantau TTD/Izin, dan unduh PDF</p>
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {activities.length === 0 ? (
          <div className="lg:col-span-2 bg-white rounded-2xl p-8 text-center text-xs text-[#6B7280] border border-slate-200">
            Belum ada kegiatan terdaftar.
          </div>
        ) : (
          activities.map((act) => {
            const actsForThis = activityActions.filter((a) => a.activityId === act.id);
            const ttdCount = actsForThis.filter((a) => a.tipeAksi === 'TTD').length;
            const izinCount = actsForThis.filter((a) => a.tipeAksi === 'IZIN').length;
            const belumCount = Math.max(0, (act.targetStaffIds?.length || 0) - actsForThis.length);
            const targetStaffObjs = staffList.filter((s) => act.targetStaffIds.includes(s.id));

            return (
              <div key={act.id} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-sm text-[#1F2937]">{act.namaKegiatan}</h3>
                    <p className="text-xs text-[#6B7280]">
                      {formatTanggalID(act.tanggal)} · {act.jamMulai}-{act.jamSelesai} WIB · {act.lokasi}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-bold">
                    TA {act.tahunAjaran}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                  <div>
                    <span className="text-[#6B7280] block text-[10px]">Sudah TTD</span>
                    <strong className="font-mono-tabular text-emerald-700">{ttdCount}</strong>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block text-[10px]">Izin</span>
                    <strong className="font-mono-tabular text-blue-700">{izinCount}</strong>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block text-[10px]">Belum Aksi</span>
                    <strong className="font-mono-tabular text-red-600">{belumCount}</strong>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setInspectActivity(act)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Peserta & TTD
                  </button>
                  <button
                    type="button"
                    onClick={() => shareWhatsApp(act)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Bagikan WA
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadActivityReportPdf(schoolName, act, targetStaffObjs, actsForThis)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0A3A82] text-white text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(act)}
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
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
                    className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                    title="Hapus"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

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
              <div>
                <label className="block font-bold mb-1">Lokasi Kegiatan *</label>
                <input
                  type="text"
                  value={lokasi}
                  onChange={(e) => setLokasi(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  required
                />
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
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#0A3A82] text-white font-bold"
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
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#0A3A82] to-[#062454] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-bold text-base">Daftar Peserta — {inspectActivity.namaKegiatan}</h3>
              <button type="button" onClick={() => setInspectActivity(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto text-xs space-y-2">
              {staffList
                .filter((s) => inspectActivity.targetStaffIds.includes(s.id))
                .map((s) => {
                  const act = activityActions.find(
                    (a) => a.activityId === inspectActivity.id && a.staffId === s.id
                  );
                  const status = act ? act.tipeAksi : 'BELUM';
                  return (
                    <div
                      key={s.id}
                      className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-bold text-[#1F2937]">{s.namaLengkap}</p>
                        <p className="text-[#6B7280]">
                          {s.jenisPegawai} {act?.alasanIzin ? `· Alasan: ${act.alasanIzin}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(status)}`}>
                          {status}
                        </span>
                        {act?.tipeAksi === 'TTD' && (act.signatureDataUrl || act.signatureStoragePath) && (
                          <button
                            type="button"
                            onClick={() => setInspectSigUrl(act.signatureDataUrl || act.signatureStoragePath || null)}
                            className="px-2 py-1 rounded-lg border border-slate-200 font-semibold hover:bg-slate-50"
                          >
                            Lihat TTD
                          </button>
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
    </div>
  );
};
