import React, { useMemo, useState } from 'react';
import { BookOpen, Trash2, X } from 'lucide-react';
import { deleteTeachingJournal } from '../../lib/apiService';
import {
  formatJournalTimeRange,
  formatTanggalID,
  getAcademicYearOptions,
  getCurrentAcademicYear,
} from '../../lib/utils';
import type { StaffProfile, TeachingJournal } from '../../types/app';

interface AdminJurnalProps {
  staffList: StaffProfile[];
  journals: TeachingJournal[];
  onRefresh?: () => Promise<void> | void;
  onFeedback?: (type: 'ok' | 'err', text: string) => void;
}

export const AdminJurnal: React.FC<AdminJurnalProps> = ({
  staffList,
  journals,
  onRefresh,
  onFeedback,
}) => {
  const [selectedStaffId, setSelectedStaffId] = useState<string>('ALL');
  const [tahunAjaran, setTahunAjaran] = useState(getCurrentAcademicYear());
  const [confirmTarget, setConfirmTarget] = useState<TeachingJournal | null>(null);
  const [deleting, setDeleting] = useState(false);

  const activeStaff = useMemo(
    () => staffList.filter((s) => s.statusPegawai === 'Aktif'),
    [staffList]
  );

  const filtered = useMemo(
    () =>
      journals.filter((j) => {
        if (j.tahunAjaran !== tahunAjaran) return false;
        if (selectedStaffId !== 'ALL' && j.staffId !== selectedStaffId) return false;
        return true;
      }),
    [journals, selectedStaffId, tahunAjaran]
  );

  const handleConfirmDelete = async () => {
    if (!confirmTarget) return;
    setDeleting(true);
    try {
      await deleteTeachingJournal(confirmTarget.id);
      setConfirmTarget(null);
      onFeedback?.('ok', 'Jurnal mengajar berhasil dihapus.');
      if (onRefresh) {
        await onRefresh();
      }
    } catch (err) {
      onFeedback?.('err', err instanceof Error ? err.message : 'Gagal menghapus jurnal mengajar.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="bg-white rounded-[24px] shadow-sm border border-slate-200/80 p-4 sm:p-5 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F2937]">Monitoring Jurnal Mengajar Pegawai</h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Pilih pegawai dan tahun ajaran untuk meninjau atau menghapus catatan KBM
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedStaffId}
            onChange={(e) => setSelectedStaffId(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/60 text-xs font-semibold text-slate-700 focus:bg-white focus:border-[#093275] outline-none"
          >
            <option value="ALL">Semua Pegawai</option>
            {activeStaff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.namaLengkap}
              </option>
            ))}
          </select>
          <select
            value={tahunAjaran}
            onChange={(e) => setTahunAjaran(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/60 text-xs font-semibold text-slate-700 focus:bg-white focus:border-[#093275] outline-none"
          >
            {getAcademicYearOptions().map((ta) => (
              <option key={ta} value={ta}>
                TA {ta}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 text-center text-xs text-[#6B7280] bg-slate-50/50 rounded-2xl border border-dashed border-slate-200 flex flex-col items-center gap-2">
          <BookOpen className="w-8 h-8 text-slate-300" />
          <span>Belum ada jurnal mengajar pada filter ini.</span>
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-2xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#093275] text-white">
              <tr>
                <th className="py-3 px-3.5 font-semibold">Tanggal</th>
                <th className="py-3 px-3.5 font-semibold">Pengajar</th>
                <th className="py-3 px-3.5 font-semibold">Santri Kelas</th>
                <th className="py-3 px-3.5 font-semibold">Mata Pelajaran</th>
                <th className="py-3 px-3.5 font-semibold">Materi</th>
                <th className="py-3 px-3.5 font-semibold">Jam</th>
                <th className="py-3 px-3.5 font-semibold">Santri Absen</th>
                <th className="py-3 px-3.5 font-semibold text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((j) => (
                <tr key={j.id} className="hover:bg-slate-50/80 transition-colors align-top">
                  <td className="py-2.5 px-3.5 font-mono-tabular whitespace-nowrap text-slate-700">
                    {formatTanggalID(j.tanggalMengajar)}
                  </td>
                  <td className="py-2.5 px-3.5 font-semibold text-slate-800">{j.namaPengajar}</td>
                  <td className="py-2.5 px-3.5 font-medium text-slate-700 whitespace-nowrap">
                    {j.santriKelas || '-'}
                  </td>
                  <td className="py-2.5 px-3.5 font-semibold text-[#093275]">{j.mataPelajaran}</td>
                  <td className="py-2.5 px-3.5 text-slate-700 min-w-[160px]">{j.materiPelajaran}</td>
                  <td className="py-2.5 px-3.5 font-mono-tabular whitespace-nowrap text-slate-700">
                    {formatJournalTimeRange(j.jamMulai, j.jamSelesai)}
                  </td>
                  <td className="py-2.5 px-3.5 text-[#6B7280]">{j.santriAbsen || 'Nihil'}</td>
                  <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setConfirmTarget(j)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 font-semibold text-[11px] transition-colors"
                      title="Hapus jurnal mengajar"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 short-landscape:p-2 overflow-y-auto"
          onClick={() => !deleting && setConfirmTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm max-h-[92dvh] flex flex-col overflow-hidden text-xs"
          >
            <div className="bg-[#093275] text-white px-4 py-3 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-sm">Konfirmasi Hapus Jurnal</h3>
              <button type="button" disabled={deleting} onClick={() => setConfirmTarget(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto">
              <p className="text-[#374151]">
                Hapus jurnal mengajar <strong>{confirmTarget.mataPelajaran}</strong> oleh{' '}
                <strong>{confirmTarget.namaPengajar}</strong> tanggal{' '}
                <strong>{formatTanggalID(confirmTarget.tanggalMengajar)}</strong>?
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmTarget(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 font-semibold text-[#374151] hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold"
                >
                  {deleting ? 'Menghapus...' : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
