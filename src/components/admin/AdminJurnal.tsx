import React, { useMemo, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { formatTanggalID, getAcademicYearOptions, getCurrentAcademicYear } from '../../lib/utils';
import type { StaffProfile, TeachingJournal } from '../../types/app';

interface AdminJurnalProps {
  staffList: StaffProfile[];
  journals: TeachingJournal[];
}

export const AdminJurnal: React.FC<AdminJurnalProps> = ({ staffList, journals }) => {
  const [selectedStaffId, setSelectedStaffId] = useState<string>('ALL');
  const [tahunAjaran, setTahunAjaran] = useState(getCurrentAcademicYear());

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

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F2937]">Monitoring Jurnal Mengajar Pegawai</h2>
          <p className="text-xs text-[#6B7280]">Pilih pegawai dan tahun ajaran untuk meninjau catatan KBM</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedStaffId}
            onChange={(e) => setSelectedStaffId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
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
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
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
        <div className="py-10 text-center text-xs text-[#6B7280] flex flex-col items-center gap-2">
          <BookOpen className="w-8 h-8 text-slate-300" />
          <span>Belum ada jurnal mengajar pada filter ini.</span>
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#0A3A82] text-white">
              <tr>
                <th className="py-2.5 px-3">Tanggal</th>
                <th className="py-2.5 px-3">Pengajar</th>
                <th className="py-2.5 px-3">Mata Pelajaran</th>
                <th className="py-2.5 px-3">Materi</th>
                <th className="py-2.5 px-3">Jam</th>
                <th className="py-2.5 px-3">Santri Absen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((j) => (
                <tr key={j.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">
                    {formatTanggalID(j.tanggalMengajar)}
                  </td>
                  <td className="py-2.5 px-3 font-semibold">{j.namaPengajar}</td>
                  <td className="py-2.5 px-3 font-medium text-[#0A3A82]">{j.mataPelajaran}</td>
                  <td className="py-2.5 px-3">{j.materiPelajaran}</td>
                  <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">
                    Jam {j.jamMulai}-{j.jamSelesai}
                  </td>
                  <td className="py-2.5 px-3 text-[#6B7280]">{j.santriAbsen || 'Nihil'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
