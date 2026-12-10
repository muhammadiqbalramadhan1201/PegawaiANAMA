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
    <div className="bg-white rounded-[24px] shadow-sm border border-slate-200/80 p-4 sm:p-5 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F2937]">Monitoring Jurnal Mengajar Pegawai</h2>
          <p className="text-xs text-[#6B7280] mt-0.5">Pilih pegawai dan tahun ajaran untuk meninjau catatan KBM</p>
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
                <th className="py-3 px-3.5 font-semibold">Mata Pelajaran</th>
                <th className="py-3 px-3.5 font-semibold">Materi</th>
                <th className="py-3 px-3.5 font-semibold">Jam</th>
                <th className="py-3 px-3.5 font-semibold">Santri Absen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((j) => (
                <tr key={j.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-2.5 px-3.5 font-mono-tabular whitespace-nowrap text-slate-700">
                    {formatTanggalID(j.tanggalMengajar)}
                  </td>
                  <td className="py-2.5 px-3.5 font-semibold text-slate-800">{j.namaPengajar}</td>
                  <td className="py-2.5 px-3.5 font-semibold text-[#093275]">{j.mataPelajaran}</td>
                  <td className="py-2.5 px-3.5 text-slate-700">{j.materiPelajaran}</td>
                  <td className="py-2.5 px-3.5 font-mono-tabular whitespace-nowrap text-slate-700">
                    Jam {j.jamMulai}-{j.jamSelesai}
                  </td>
                  <td className="py-2.5 px-3.5 text-[#6B7280]">{j.santriAbsen || 'Nihil'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
