import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, RefreshCw } from 'lucide-react';
import { downloadCsvFile } from '../../lib/exportCsv';
import { downloadRekapAbsensiPdf } from '../../lib/pdf';
import {
  formatTanggalID,
  getAttendancePeriodDates,
  getCurrentAttendancePeriod,
  getDayKeyFromIsoDate,
  getDayShortLabelID,
  getEffectiveStatusMasuk,
  getJakartaDateParts,
  NAMA_BULAN,
} from '../../lib/utils';
import type { AttendanceRecord, CutiRequest, IzinRequest, StaffProfile, TanggalPentingItem } from '../../types/app';

interface AdminRekapAbsensiProps {
  schoolName: string;
  staffList: StaffProfile[];
  attendanceList: AttendanceRecord[];
  izinList: IzinRequest[];
  cutiList: CutiRequest[];
  tanggalPentingList?: TanggalPentingItem[];
  onRefresh: () => Promise<void>;
  loading: boolean;
}

function formatCoordPair(lat?: number, lng?: number): string {
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return '-';
  }
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

function formatDeviceText(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '-';
  // Seeded CSV rows already hold short model names like "SM-A566B", "iPhone", "CPH2591"
  if (s.length <= 40 && !s.includes('Mozilla/')) return s;

  // Extract readable model/OS from full browser User-Agent strings
  if (/iPhone/i.test(s)) {
    const iosMatch = s.match(/OS\s+([\d_]+)/i);
    return iosMatch ? `iPhone (iOS ${iosMatch[1].replace(/_/g, '.')})` : 'iPhone';
  }
  if (/iPad/i.test(s)) {
    const iosMatch = s.match(/OS\s+([\d_]+)/i);
    return iosMatch ? `iPad (iOS ${iosMatch[1].replace(/_/g, '.')})` : 'iPad';
  }
  const androidBuildMatch = s.match(/Android\s+([\d.]+)?[^;)]*;\s*([^;)]+?)\s*(?:Build\/|\))/i);
  if (androidBuildMatch) {
    const ver = androidBuildMatch[1] ? `Android ${androidBuildMatch[1]}` : 'Android';
    const model = androidBuildMatch[2]?.trim();
    if (model && model !== 'K' && model.toLowerCase() !== 'wv') {
      return `${model} (${ver})`;
    }
    return ver;
  }
  if (/Windows NT/i.test(s)) return 'Komputer Windows';
  if (/Macintosh|Mac OS X/i.test(s)) return 'Komputer Mac';
  if (/Linux/i.test(s)) return 'Perangkat Linux';
  return s.slice(0, 80);
}

interface AttendanceTextLogEntry {
  key: string;
  tanggal: string;
  jam: string;
  sortKey: string;
  textLine: string;
}

export const AdminRekapAbsensi: React.FC<AdminRekapAbsensiProps> = ({
  schoolName,
  staffList,
  attendanceList,
  izinList,
  cutiList,
  tanggalPentingList = [],
  onRefresh,
  loading,
}) => {
  const now = getJakartaDateParts();
  const defaultPeriod = useMemo(() => getCurrentAttendancePeriod(), []);
  const [bulan, setBulan] = useState(defaultPeriod.bulan);
  const [tahun, setTahun] = useState(defaultPeriod.tahun);

  const dates = useMemo(() => getAttendancePeriodDates(bulan, tahun), [bulan, tahun]);
  const periodDateSet = useMemo(() => new Set(dates), [dates]);

  const holidayMapByDate = useMemo(() => {
    const activeHolidays = tanggalPentingList.filter((t) => t.statusAktif === 'Aktif' && Boolean(t.isLibur));
    return (isoDate: string, staffId: string) =>
      activeHolidays.find(
        (h) =>
          h.tanggalMulai <= isoDate &&
          (h.tanggalSelesai || h.tanggalMulai) >= isoDate &&
          (h.targetStaffIds.length === 0 || h.targetStaffIds.includes(staffId))
      );
  }, [tanggalPentingList]);

  const staffById = useMemo(() => {
    const m = new Map<string, StaffProfile>();
    for (const s of staffList) m.set(s.id, s);
    return m;
  }, [staffList]);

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
          const effStatus = getEffectiveStatusMasuk(att, s.jadwalKerja);
          const isHolidayIn = effStatus === 'Masuk Hari Libur';
          const code = effStatus === 'Terlambat' ? 'T' : isHolidayIn ? 'HL' : 'H';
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

        if (holidayMapByDate(d, s.id)) return { code: '-', checkIn: '', checkOut: '' };

        const dayKey = getDayKeyFromIsoDate(d);
        const sched = s.jadwalKerja?.[dayKey];
        if (!sched || !sched.jamMasuk || !sched.jamPulang) return { code: '-', checkIn: '', checkOut: '' };
        if (d > now.isoDate) return { code: '-', checkIn: '', checkOut: '' };
        return { code: 'A', checkIn: '', checkOut: '' };
      });
      return { staff: s, cells, totalHadir };
    });
  }, [staffList, dates, attendanceList, cutiList, izinList, holidayMapByDate, now.isoDate]);

  const activityLogs = useMemo<AttendanceTextLogEntry[]>(() => {
    const entries: AttendanceTextLogEntry[] = [];
    for (const att of attendanceList) {
      if (!periodDateSet.has(att.tanggal)) continue;
      const st = staffById.get(att.staffId);
      const nama = st?.namaLengkap || att.staffNama || '-';
      const device = formatDeviceText(att.deviceInfo);
      const tglText = formatTanggalID(att.tanggal);

      if (att.jamCheckIn) {
        const parts: string[] = [
          `${tglText} ${att.jamCheckIn}`,
          'Check In',
          nama,
          `Status: ${getEffectiveStatusMasuk(att, st?.jadwalKerja) || 'Tepat Waktu'}`,
          `Lokasi: ${att.lokasiMasukNama || '-'}${att.jarakMasukMeter ? ` (${att.jarakMasukMeter}m)` : ''}`,
          `Koordinat: ${formatCoordPair(att.latMasuk, att.lngMasuk)}`,
        ];
        if (typeof att.akurasiMasukMeter === 'number' && Number.isFinite(att.akurasiMasukMeter)) {
          parts.push(`Akurasi GPS: ${att.akurasiMasukMeter}m`);
        }
        parts.push(`HP/Perangkat: ${device}`);
        if (att.alasanMasukLibur) parts.push(`Alasan Masuk Libur: ${att.alasanMasukLibur}`);
        if (att.alasanTerlambat) parts.push(`Alasan Terlambat: ${att.alasanTerlambat}`);
        if (att.materiPengajaran) parts.push(`Materi: ${att.materiPengajaran}`);
        if (att.suspiciousFlag && att.suspiciousReason) parts.push(`Catatan GPS: ${att.suspiciousReason}`);
        entries.push({
          key: `in_${att.id}`,
          tanggal: att.tanggal,
          jam: att.jamCheckIn,
          sortKey: `${att.tanggal}_${att.jamCheckIn.padStart(5, '0')}_1`,
          textLine: parts.join(' | '),
        });
      }

      if (att.jamCheckOut) {
        const parts: string[] = [
          `${tglText} ${att.jamCheckOut}`,
          'Check Out',
          nama,
          `Status: ${att.statusPulang || 'Sudah Check Out'}`,
          `Lokasi: ${att.lokasiPulangNama || '-'}${att.jarakPulangMeter ? ` (${att.jarakPulangMeter}m)` : ''}`,
          `Koordinat: ${formatCoordPair(att.latPulang, att.lngPulang)}`,
        ];
        if (typeof att.akurasiPulangMeter === 'number' && Number.isFinite(att.akurasiPulangMeter)) {
          parts.push(`Akurasi GPS: ${att.akurasiPulangMeter}m`);
        }
        parts.push(`HP/Perangkat: ${device}`);
        if (att.alasanPulangCepat) parts.push(`Alasan Pulang Cepat: ${att.alasanPulangCepat}`);
        entries.push({
          key: `out_${att.id}`,
          tanggal: att.tanggal,
          jam: att.jamCheckOut,
          sortKey: `${att.tanggal}_${att.jamCheckOut.padStart(5, '0')}_2`,
          textLine: parts.join(' | '),
        });
      }
    }

    entries.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
    return entries;
  }, [attendanceList, periodDateSet, staffById]);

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
              downloadCsvFile(
                `rekap_absensi_${tahun}_${String(bulan).padStart(2, '0')}.csv`,
                ['Nama Pegawai', 'Jabatan', ...dates.map((d) => `${d.slice(8, 10)} (${getDayShortLabelID(d)})`), 'Total Hadir'],
                rows.map((r) => [
                  r.staff.namaLengkap,
                  r.staff.jabatan,
                  ...r.cells.map((c) =>
                    c.code === 'H' || c.code === 'T' || c.code === 'HL'
                      ? `${c.code} (${c.checkIn}-${c.checkOut})`
                      : c.code
                  ),
                  r.totalHadir,
                ])
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export CSV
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
              {dates.map((d) => {
                const dayShort = getDayShortLabelID(d);
                const isWeekend = dayShort === 'Sab' || dayShort === 'Min';
                return (
                  <th key={d} className="py-2 px-1 font-mono-tabular min-w-[36px] align-middle">
                    <div className="flex flex-col items-center leading-tight">
                      <span>{d.slice(8, 10)}</span>
                      <span
                        className={`text-[9px] font-sans font-semibold mt-0.5 ${
                          isWeekend ? 'text-amber-300' : 'text-blue-200'
                        }`}
                      >
                        {dayShort}
                      </span>
                    </div>
                  </th>
                );
              })}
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
        <strong>I</strong> = Izin · <strong>C</strong> = Cuti · <strong>A</strong> = Alpa · <strong>-</strong> = Libur jadwal / Tanggal Penting libur
      </p>

      <div className="pt-3 border-t border-slate-200 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#1F2937]">Log Aktivitas Absensi</h3>
          <span className="text-[11px] text-[#6B7280] font-mono-tabular">
            {activityLogs.length} catatan pada periode ini
          </span>
        </div>

        {activityLogs.length === 0 ? (
          <p className="text-xs text-[#6B7280] py-3">Belum ada log aktivitas absensi pada periode ini.</p>
        ) : (
          <div className="max-h-96 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 divide-y divide-slate-200 font-mono text-[11px] leading-relaxed text-[#1F2937]">
            {activityLogs.map((log) => (
              <div key={log.key} className="px-3 py-2 break-words whitespace-pre-wrap">
                {log.textLine}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
