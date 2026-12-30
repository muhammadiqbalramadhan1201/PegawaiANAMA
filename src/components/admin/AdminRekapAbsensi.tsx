import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Pin, RefreshCw, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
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

const DEVICE_MODEL_FALLBACK_RE =
  /\b(SM-[A-Z0-9]+|CPH\d{4}|RMX\d{4}|M\d{4}[A-Z0-9]+|2[1-9]\d{2}[A-Z0-9]{4,8}|V\d{4}[A-Z0-9]*|TECNO\s+[A-Z0-9-]+|Infinix\s+[A-Z0-9-]+|vivo\s+[A-Z0-9-]+|OPPO\s+[A-Z0-9-]+|Pixel\s+[0-9][A-Za-z0-9\s-]{0,12}|Redmi\s+[A-Za-z0-9\s+]{1,16}|POCO\s+[A-Za-z0-9\s+]{1,16}|itel\s+[A-Z0-9-]+|Realme\s+[A-Za-z0-9\s+]{1,14})\b/i;

function formatDeviceText(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '-';
  // Pre-formatted strings (seeded rows like "SM-A566B · IP: ..." or Client Hints like "SM-A566B (Android 14)")
  if (s.length <= 80 && !s.includes('Mozilla/')) return s;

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
    const rawModel = androidBuildMatch[2]?.trim() || '';
    const segments = rawModel
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean);
    const candidate = [...segments]
      .reverse()
      .find((part) => part.length >= 2 && part !== 'K' && part.toLowerCase() !== 'wv' && !/^[a-z]{2}[-_][a-z]{2}$/i.test(part));
    if (candidate) {
      return `${candidate} (${ver})`;
    }
    const codeMatch = s.match(DEVICE_MODEL_FALLBACK_RE);
    if (codeMatch && codeMatch[1]) {
      return `${codeMatch[1].trim()} (${ver})`;
    }
    if (/Android\s+10;\s*K\b/i.test(s)) {
      return `${ver} (Model disembunyikan browser)`;
    }
    return ver;
  }
  if (/Android/i.test(s)) {
    const codeMatch = s.match(DEVICE_MODEL_FALLBACK_RE);
    if (codeMatch && codeMatch[1]) return `${codeMatch[1].trim()} (Android)`;
    return 'Android';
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

interface ZoomPreset {
  pct: number;
  tableText: string;
  headerName: string;
  headerDate: string;
  headerTotal: string;
  dayText: string;
  nameCell: string;
  dataCell: string;
  timeText: string;
  totalCell: string;
}

const ZOOM_PRESETS: ZoomPreset[] = [
  {
    pct: 55,
    tableText: 'text-[8px]',
    headerName: 'py-1 px-1.5 min-w-[100px] text-[8px]',
    headerDate: 'py-1 px-0 min-w-[22px] text-[8px]',
    headerTotal: 'py-1 px-1 min-w-[30px] text-[8px]',
    dayText: 'text-[6px]',
    nameCell: 'py-1 px-1.5 text-[8px]',
    dataCell: 'py-0.5 px-0',
    timeText: 'text-[6px] leading-[1.05]',
    totalCell: 'py-1 px-1 text-[8px]',
  },
  {
    pct: 70,
    tableText: 'text-[9px]',
    headerName: 'py-1.5 px-2 min-w-[120px] text-[9px]',
    headerDate: 'py-1.5 px-0.5 min-w-[27px] text-[9px]',
    headerTotal: 'py-1.5 px-1.5 min-w-[36px] text-[9px]',
    dayText: 'text-[7px]',
    nameCell: 'py-1 px-2 text-[9px]',
    dataCell: 'py-1 px-0.5',
    timeText: 'text-[7px] leading-[1.1]',
    totalCell: 'py-1 px-1.5 text-[9px]',
  },
  {
    pct: 85,
    tableText: 'text-[10px]',
    headerName: 'py-2 px-2 min-w-[138px] text-[10px]',
    headerDate: 'py-1.5 px-0.5 min-w-[32px] text-[10px]',
    headerTotal: 'py-2 px-2 min-w-[42px] text-[10px]',
    dayText: 'text-[8px]',
    nameCell: 'py-1.5 px-2 text-[10px]',
    dataCell: 'py-1 px-0.5',
    timeText: 'text-[8px] leading-[1.1]',
    totalCell: 'py-1.5 px-2 text-[10px]',
  },
  {
    pct: 100,
    tableText: 'text-[11px]',
    headerName: 'py-2.5 px-2.5 min-w-[155px] text-[11px]',
    headerDate: 'py-2 px-1 min-w-[38px] text-[11px]',
    headerTotal: 'py-2.5 px-2.5 min-w-[48px] text-[11px]',
    dayText: 'text-[9px]',
    nameCell: 'py-2 px-2.5 text-[11px]',
    dataCell: 'py-1.5 px-1',
    timeText: 'text-[9px] leading-[1.15]',
    totalCell: 'py-2 px-2.5 text-[11px]',
  },
  {
    pct: 115,
    tableText: 'text-xs',
    headerName: 'py-2.5 px-3 min-w-[178px] text-xs',
    headerDate: 'py-2 px-1.5 min-w-[45px] text-xs',
    headerTotal: 'py-2.5 px-3 min-w-[54px] text-xs',
    dayText: 'text-[10px]',
    nameCell: 'py-2.5 px-3 text-xs',
    dataCell: 'py-2 px-1.5',
    timeText: 'text-[10px] leading-[1.15]',
    totalCell: 'py-2.5 px-3 text-xs',
  },
  {
    pct: 130,
    tableText: 'text-[13px]',
    headerName: 'py-3 px-3 min-w-[198px] text-[13px]',
    headerDate: 'py-2.5 px-2 min-w-[52px] text-[13px]',
    headerTotal: 'py-3 px-3 min-w-[60px] text-[13px]',
    dayText: 'text-[11px]',
    nameCell: 'py-3 px-3 text-[13px]',
    dataCell: 'py-2.5 px-2',
    timeText: 'text-[11px] leading-[1.2]',
    totalCell: 'py-3 px-3 text-[13px]',
  },
  {
    pct: 150,
    tableText: 'text-sm',
    headerName: 'py-3.5 px-3.5 min-w-[224px] text-sm',
    headerDate: 'py-3 px-2 min-w-[62px] text-sm',
    headerTotal: 'py-3.5 px-3.5 min-w-[68px] text-sm',
    dayText: 'text-xs',
    nameCell: 'py-3.5 px-3.5 text-sm',
    dataCell: 'py-3 px-2',
    timeText: 'text-xs leading-[1.2]',
    totalCell: 'py-3.5 px-3.5 text-sm',
  },
];

const DEFAULT_ZOOM_IDX = 3; // 100%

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
  const [zoomIdx, setZoomIdx] = useState<number>(() => {
    try {
      const raw = Number(window.localStorage.getItem('rekap_absensi_zoom_idx'));
      if (Number.isInteger(raw) && raw >= 0 && raw < ZOOM_PRESETS.length) return raw;
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_ZOOM_IDX;
  });
  const [freezeHeaders, setFreezeHeaders] = useState<boolean>(() => {
    try {
      const raw = window.localStorage.getItem('rekap_absensi_freeze');
      if (raw === '0') return false;
    } catch {
      // Ignore storage errors
    }
    return true;
  });
  const [selectedCell, setSelectedCell] = useState<{ staffId: string; dateIdx: number | null } | null>(null);

  const zoom = ZOOM_PRESETS[zoomIdx];

  const updateZoomIdx = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(ZOOM_PRESETS.length - 1, nextIdx));
    setZoomIdx(clamped);
    try {
      window.localStorage.setItem('rekap_absensi_zoom_idx', String(clamped));
    } catch {
      // Ignore storage errors
    }
  };

  const toggleFreezeHeaders = () => {
    setFreezeHeaders((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('rekap_absensi_freeze', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleCellClick = (staffId: string, dateIdx: number) => {
    setSelectedCell((prev) =>
      prev && prev.staffId === staffId && prev.dateIdx === dateIdx
        ? null
        : { staffId, dateIdx }
    );
  };

  const handleRowNameClick = (staffId: string) => {
    setSelectedCell((prev) =>
      prev && prev.staffId === staffId && prev.dateIdx === null
        ? null
        : { staffId, dateIdx: null }
    );
  };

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
            onChange={(e) => {
              setBulan(Number(e.target.value));
              setSelectedCell(null);
            }}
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
            onChange={(e) => {
              setTahun(Number(e.target.value));
              setSelectedCell(null);
            }}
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

      {/* Table View Controls: Zoom In/Out, Freeze Header/Name, Selected Highlight Info */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => updateZoomIdx(zoomIdx - 1)}
              disabled={zoomIdx <= 0}
              title="Perkecil tabel (Zoom Out)"
              aria-label="Zoom out tabel"
              className="p-1.5 rounded-lg text-[#1F2937] hover:bg-white dark:hover:bg-[#2B394E] disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-bold font-mono-tabular text-[#093275] min-w-[44px] text-center">
              {zoom.pct}%
            </span>
            <button
              type="button"
              onClick={() => updateZoomIdx(zoomIdx + 1)}
              disabled={zoomIdx >= ZOOM_PRESETS.length - 1}
              title="Perbesar tabel (Zoom In)"
              aria-label="Zoom in tabel"
              className="p-1.5 rounded-lg text-[#1F2937] hover:bg-white dark:hover:bg-[#2B394E] disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            {zoomIdx !== DEFAULT_ZOOM_IDX && (
              <button
                type="button"
                onClick={() => updateZoomIdx(DEFAULT_ZOOM_IDX)}
                title="Reset ukuran ke 100%"
                aria-label="Reset zoom ke 100%"
                className="p-1.5 ml-0.5 rounded-lg text-[#6B7280] hover:bg-white dark:hover:bg-[#2B394E] hover:text-[#093275] transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={toggleFreezeHeaders}
            aria-pressed={freezeHeaders}
            title="Bekukan baris judul tanggal dan kolom Nama Pegawai saat digulir"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
              freezeHeaders
                ? 'bg-sky-50 border-sky-300 text-sky-800 dark:bg-sky-900/40 dark:border-sky-500/60 dark:text-sky-200'
                : 'bg-white border-slate-200 text-[#4B5563] hover:bg-slate-50'
            }`}
          >
            <Pin className={`w-3.5 h-3.5 ${freezeHeaders ? 'fill-current' : ''}`} />
            {freezeHeaders ? 'Judul & Nama Dibekukan' : 'Bekukan Judul & Nama'}
          </button>
        </div>

        {selectedCell && (() => {
          const selRow = rows.find((r) => r.staff.id === selectedCell.staffId);
          if (!selRow) return null;
          const selDate = selectedCell.dateIdx !== null ? dates[selectedCell.dateIdx] : null;
          const selData = selectedCell.dateIdx !== null ? selRow.cells[selectedCell.dateIdx] : null;
          return (
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-sky-100 border border-sky-300 text-sky-900 dark:bg-[#1E4068] dark:border-sky-400/50 dark:text-sky-100 text-[11px] font-medium max-w-full">
              <span className="truncate">
                Sorotan: <strong>{selRow.staff.namaLengkap}</strong>
                {selDate && (
                  <>
                    {' · '}
                    {formatTanggalID(selDate)}
                    {selData && (
                      <>
                        {' '}
                        (<strong>{selData.code}</strong>
                        {(selData.code === 'H' || selData.code === 'T' || selData.code === 'HL')
                          ? ` ${selData.checkIn}–${selData.checkOut}`
                          : ''}
                        )
                      </>
                    )}
                  </>
                )}
              </span>
              <button
                type="button"
                onClick={() => setSelectedCell(null)}
                title="Hapus highlight"
                aria-label="Hapus highlight"
                className="p-0.5 rounded-md hover:bg-sky-200 dark:hover:bg-sky-700/60 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })()}
      </div>

      <div
        className={`relative border border-slate-200 rounded-2xl ${
          freezeHeaders ? 'overflow-auto max-h-[68vh]' : 'overflow-x-auto'
        }`}
      >
        <table className={`w-full text-center border-separate border-spacing-0 ${zoom.tableText}`}>
          <thead className="text-white">
            <tr>
              <th
                className={`${zoom.headerName} text-left bg-[#093275] border-b border-r border-white/20 ${
                  freezeHeaders
                    ? 'sticky top-0 left-0 z-30 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.28)]'
                    : ''
                }`}
              >
                Nama Pegawai
              </th>
              {dates.map((d, idx) => {
                const dayShort = getDayShortLabelID(d);
                const isWeekend = dayShort === 'Sab' || dayShort === 'Min';
                const isColSelected = selectedCell?.dateIdx === idx;
                return (
                  <th
                    key={d}
                    className={`${zoom.headerDate} font-mono-tabular align-middle border-b border-r border-white/10 transition-colors ${
                      isColSelected ? 'bg-sky-600' : 'bg-[#093275]'
                    } ${freezeHeaders ? 'sticky top-0 z-20' : ''}`}
                  >
                    <div className="flex flex-col items-center leading-tight">
                      <span>{d.slice(8, 10)}</span>
                      <span
                        className={`${zoom.dayText} font-sans font-semibold mt-0.5 ${
                          isWeekend
                            ? 'text-amber-300'
                            : isColSelected
                              ? 'text-white'
                              : 'text-blue-200'
                        }`}
                      >
                        {dayShort}
                      </span>
                    </div>
                  </th>
                );
              })}
              <th
                className={`${zoom.headerTotal} font-bold bg-[#093275] border-b border-white/10 ${
                  freezeHeaders ? 'sticky top-0 z-20' : ''
                }`}
              >
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isRowSelected = selectedCell?.staffId === r.staff.id;
              return (
                <tr
                  key={r.staff.id}
                  className={`transition-colors ${
                    isRowSelected
                      ? 'bg-sky-100 dark:bg-[#1E4068]'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-700/30'
                  }`}
                >
                  <td
                    onClick={() => handleRowNameClick(r.staff.id)}
                    title="Klik untuk menyorot baris pegawai"
                    className={`${zoom.nameCell} text-left font-semibold border-b border-r border-slate-200 cursor-pointer select-none transition-colors ${
                      freezeHeaders
                        ? 'sticky left-0 z-10 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]'
                        : ''
                    } ${
                      isRowSelected
                        ? 'bg-sky-200 text-sky-950 dark:bg-[#24538A] dark:text-sky-50'
                        : 'bg-white text-[#1F2937] hover:bg-sky-50 dark:hover:bg-[#324662]'
                    }`}
                  >
                    {r.staff.namaLengkap}
                  </td>
                  {r.cells.map((cell, idx) => {
                    const isCellSelected = isRowSelected && selectedCell?.dateIdx === idx;
                    const isColSelected = selectedCell?.dateIdx === idx;
                    const cellBgClass = isCellSelected
                      ? 'bg-sky-200 dark:bg-[#24538A] ring-2 ring-inset ring-sky-500 dark:ring-sky-300 font-bold'
                      : isRowSelected
                        ? 'bg-sky-100 dark:bg-[#1E4068] font-bold'
                        : isColSelected
                          ? 'bg-sky-50/75 dark:bg-sky-900/25'
                          : '';
                    const baseClass = codeClass(cell.code);
                    // Preserve text semantic color while letting row/cell blue highlight override cell fill cleanly
                    const textOnlyClass = baseClass
                      .split(' ')
                      .filter((cls) => !cls.startsWith('bg-'))
                      .join(' ');
                    return (
                      <td
                        key={idx}
                        onClick={() => handleCellClick(r.staff.id, idx)}
                        title={`${r.staff.namaLengkap} · ${formatTanggalID(dates[idx])} (${cell.code}) — Klik untuk highlight`}
                        className={`${zoom.dataCell} font-mono-tabular align-top border-b border-r border-slate-100 dark:border-slate-600/35 cursor-pointer select-none transition-colors ${
                          isRowSelected || isCellSelected || isColSelected
                            ? `${cellBgClass} ${textOnlyClass}`
                            : `${baseClass} hover:bg-sky-100/70 dark:hover:bg-sky-800/35`
                        }`}
                      >
                        <div className="flex flex-col items-center leading-tight">
                          <span>{cell.code}</span>
                          {(cell.code === 'H' || cell.code === 'T' || cell.code === 'HL') && (
                            <div className={`mt-0.5 ${zoom.timeText} font-normal ${timeTextClass(cell.code)}`}>
                              <div>{cell.checkIn}</div>
                              <div>{cell.checkOut}</div>
                            </div>
                          )}
                        </div>
                      </td>
                    );
                  })}
                  <td
                    className={`${zoom.totalCell} font-bold font-mono-tabular border-b border-slate-200 ${
                      isRowSelected
                        ? 'bg-sky-100 text-sky-950 dark:bg-[#1E4068] dark:text-sky-100'
                        : 'text-[#093275]'
                    }`}
                  >
                    {r.totalHadir}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] text-[#6B7280]">
        Kode: <strong>H</strong> = Hadir Tepat Waktu · <strong>T</strong> = Terlambat · <strong>HL</strong> = Masuk Hari Libur ·{' '}
        <strong>I</strong> = Izin · <strong>C</strong> = Cuti · <strong>A</strong> = Alpa · <strong>-</strong> = Libur jadwal / Tanggal Penting libur. Klik kotak absensi atau nama pegawai untuk menyorot baris.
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
