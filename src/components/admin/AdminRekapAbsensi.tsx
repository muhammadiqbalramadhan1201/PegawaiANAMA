import React, { useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { downloadRekapAbsensiPdf } from '../../lib/pdf';
import {
  getAttendancePeriodDates,
  getDayKeyFromIsoDate,
  getJakartaDateParts,
  NAMA_BULAN,
} from '../../lib/utils';
import type { AttendanceRecord, CutiRequest, IzinRequest, StaffProfile } from '../../types/app';

interface AdminRekapAbsensiProps {
  schoolName: string;
  staffList: StaffProfile[];
  attendanceList: AttendanceRecord[];
  izinList: IzinRequest[];
  cutiList: CutiRequest[];
  onRefresh: () => Promise<void>;
  loading: boolean;
}

export const AdminRekapAbsensi: React.FC<AdminRekapAbsensiProps> = ({
  schoolName,
  staffList,
  attendanceList,
  izinList,
  cutiList,
  onRefresh,
  loading,
}) => {
  const now = getJakartaDateParts();
  const [bulan, setBulan] = useState(now.month);
  const [tahun, setTahun] = useState(now.year);

  const dates = useMemo(() => getAttendancePeriodDates(bulan, tahun), [bulan, tahun]);

  const formatJamDot = (raw?: string): string => {
    const v = String(raw || '').trim();
    if (!v) return '-';
    return v.slice(0, 5).replace(':', '.');
  };

  const rows = useMemo(() => {
    const activeStaff = staffList.filter((s) => s.statusPegawai === 'Aktif');
    return activeStaff.map((s) => {
      let totalHadir = 0;
      const cells = dates.map((d) => {
        const att = attendanceList.find((a) => a.staffId === s.id && a.tanggal === d);
        if (att) {
          totalHadir++;
          const isHolidayIn = att.statusMasuk === 'Masuk Hari Libur' || Boolean(att.alasanMasukLibur);
          const code = att.statusMasuk === 'Terlambat' ? 'T' : isHolidayIn ? 'HL' : 'H';
          return {
            code,
            checkIn: formatJamDot(att.jamCheckIn),
            checkOut: formatJamDot(att.jamCheckOut),
          };
        }
        const cuti = cutiList.find(
          (c) => c.staffId === s.id && c.statusAkhir === 'DISETUJUI' && c.tanggalMulai <= d && c.tanggalBerakhir >= d
        );
        if (cuti) return { code: 'C', checkIn: '', checkOut: '' };
        const izin = izinList.find((i) => i.staffId === s.id && i.status === 'DISETUJUI' && i.tanggal === d);
        if (izin) return { code: 'I', checkIn: '', checkOut: '' };

        const dayKey = getDayKeyFromIsoDate(d);
        const sched = s.jadwalKerja?.[dayKey];
        if (!sched || !sched.jamMasuk || !sched.jamPulang) return { code: '-', checkIn: '', checkOut: '' };
        if (d > now.isoDate) return { code: '-', checkIn: '', checkOut: '' };
        return { code: 'A', checkIn: '', checkOut: '' };
      });
      return { staff: s, cells, totalHadir };
    });
  }, [staffList, dates, attendanceList, cutiList, izinList, now.isoDate]);

  const codeClass = (c: string) => {
    if (c === 'H') return 'bg-emerald-50 text-emerald-700 font-bold';
    if (c === 'HL') return 'bg-teal-50 text-teal-700 font-bold';
    if (c === 'T') return 'bg-amber-50 text-amber-700 font-bold';
    if (c === 'I' || c === 'C') return 'bg-blue-50 text-blue-700 font-bold';
    if (c === 'A') return 'bg-red-50 text-red-700 font-bold';
    return 'text-slate-400';
  };

  const timeTextClass = (c: string) => {
    if (c === 'T') return 'text-amber-700';
    if (c === 'HL') return 'text-teal-700';
    return 'text-emerald-700';
  };

  return (
    <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F2937]">Rekap Absensi Pegawai</h2>
          <p className="text-xs text-[#6B7280]">
            Periode 26 {NAMA_BULAN[bulan === 1 ? 11 : bulan - 2]} s/d 25 {NAMA_BULAN[bulan - 1]} {tahun}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={bulan}
            onChange={(e) => setBulan(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
          >
            {NAMA_BULAN.map((m, idx) => (
              <option key={m} value={idx + 1}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={tahun}
            onChange={(e) => setTahun(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
          >
            {[now.year - 1, now.year, now.year + 1].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() =>
              downloadRekapAbsensiPdf({
                schoolName,
                bulan,
                tahun,
                dates,
                rows: rows.map((r) => ({
                  nama: r.staff.namaLengkap,
                  jabatan: r.staff.jabatan,
                  codes: r.cells.map((c) =>
                    c.code === 'H' || c.code === 'T' || c.code === 'HL'
                      ? `${c.code}\n${c.checkIn}\n${c.checkOut}`
                      : c.code
                  ),
                  totalHadir: r.totalHadir,
                })),
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#093275] text-white text-xs font-semibold hover:bg-[#062152] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200 rounded-2xl">
        <table className="w-full text-[11px] text-center border-collapse">
          <thead className="bg-[#093275] text-white">
            <tr>
              <th className="py-2.5 px-2.5 text-left sticky left-0 bg-[#093275] z-10 min-w-[150px]">Nama Pegawai</th>
              {dates.map((d) => (
                <th key={d} className="py-2.5 px-1 font-mono-tabular min-w-[34px]">
                  {d.slice(8, 10)}
                </th>
              ))}
              <th className="py-2.5 px-2.5 font-bold">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((r) => (
              <tr key={r.staff.id} className="hover:bg-slate-50">
                <td className="py-2 px-2.5 text-left font-semibold text-[#1F2937] sticky left-0 bg-white border-r border-slate-200">
                  {r.staff.namaLengkap}
                </td>
                {r.cells.map((cell, idx) => (
                  <td key={idx} className={`py-1.5 px-1 font-mono-tabular align-top ${codeClass(cell.code)}`}>
                    <div className="flex flex-col items-center leading-tight">
                      <span>{cell.code}</span>
                      {(cell.code === 'H' || cell.code === 'T' || cell.code === 'HL') && (
                        <div className={`mt-0.5 text-[9px] font-normal leading-[1.15] ${timeTextClass(cell.code)}`}>
                          <div>{cell.checkIn}</div>
                          <div>{cell.checkOut}</div>
                        </div>
                      )}
                    </div>
                  </td>
                ))}
                <td className="py-2 px-2.5 font-bold font-mono-tabular text-[#093275]">{r.totalHadir}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] text-[#6B7280]">
        Kode: <strong>H</strong> = Hadir Tepat Waktu · <strong>T</strong> = Terlambat · <strong>HL</strong> = Masuk Hari Libur ·{' '}
        <strong>I</strong> = Izin · <strong>C</strong> = Cuti · <strong>A</strong> = Alpa · <strong>-</strong> = Libur sesuai jadwal kerja
      </p>
    </div>
  );
};
