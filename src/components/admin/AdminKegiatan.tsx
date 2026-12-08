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
  const [saving, setSaving] = useState(false);

  useRegisterBackOverlay(showForm, () => setShowForm(false));
  useRegisterBackOverlay(Boolean(inspectActivity), () => setInspectActivity(null));
  useRegisterBackOverlay(Boolean(inspectSigUrl), () => setInspectSigUrl(null));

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

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0A3A82] text-white">
              <tr>
                <th className="py-3 px-3">No</th>
                <th className="py-3 px-3">Nama Kegiatan</th>
                <th className="py-3 px-3">Tanggal &amp; Jam</th>
                <th className="py-3 px-3">Lokasi</th>
                <th className="py-3 px-3 text-right">Peserta</th>
                <th className="py-3 px-3 text-right">TTD</th>
                <th className="py-3 px-3 text-right">Izin</th>
                <th className="py-3 px-3 text-right">Belum</th>
                <th className="py-3 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activities.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-[#6B7280]">
                    Belum ada kegiatan terdaftar.
                  </td>
                </tr>
              ) : (
                activities.map((act, idx) => {
                  const actsForThis = activityActions.filter((a) => a.activityId === act.id);
                  const ttdCount = actsForThis.filter((a) => a.tipeAksi === 'TTD').length;
                  const izinCount = actsForThis.filter((a) => a.tipeAksi === 'IZIN').length;
                  const targetCount = act.targetStaffIds?.length || 0;
                  const belumCount = Math.max(0, targetCount - actsForThis.length);
                  const targetStaffObjs = staffList.filter((s) => act.targetStaffIds.includes(s.id));

                  return (
                    <tr key={act.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-tabular text-[#6B7280]">{idx + 1}</td>
                      <td className="py-2.5 px-3 whitespace-normal min-w-[200px]">
                        <div className="font-bold text-[#1F2937]">{act.namaKegiatan}</div>
                        <div className="text-[11px] text-[#6B7280]">TA {act.tahunAjaran}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-[#1F2937]">{formatTanggalID(act.tanggal)}</div>
                        <div className="text-[11px] text-[#6B7280]">
                          {act.jamMulai}-{act.jamSelesai} WIB
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[#374151] whitespace-normal min-w-[140px]">
                        {act.lokasi}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-[#1F2937]">
                        {targetCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-emerald-700">
                        {ttdCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-blue-700">
                        {izinCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-red-600">
                        {belumCount}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectActivity(act)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Peserta &amp; TTD
                          </button>
                          <button
                            type="button"
                            onClick={() => shareWhatsApp(act)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100"
                            title="Bagikan ke WhatsApp"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            WA
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadActivityReportPdf(schoolName, act, targetStaffObjs, actsForThis)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0A3A82] text-white text-xs font-semibold hover:bg-[#062454]"
                            title="Unduh Laporan PDF"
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
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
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
                      <div className="min-w-0">
                        <p className="font-bold text-[#1F2937]">
                          {idx + 1}. {s.namaLengkap}
                        </p>
                        <p className="text-[#6B7280]">
                          {s.jenisPegawai}
                          {act?.actedAt ? ` · ${act.actedAt}` : ''}
                          {act?.alasanIzin ? ` · Alasan: ${act.alasanIzin}` : ''}
                        </p>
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
    </div>
  );
};
