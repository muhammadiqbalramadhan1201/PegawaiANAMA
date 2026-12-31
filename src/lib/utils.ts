import type { DayKey, WeeklySchedule } from '../types/app';

export const NAMA_BULAN = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const HARI_LIST: { key: DayKey; label: string }[] = [
  { key: 'senin', label: 'Senin' },
  { key: 'selasa', label: 'Selasa' },
  { key: 'rabu', label: 'Rabu' },
  { key: 'kamis', label: 'Kamis' },
  { key: 'jumat', label: 'Jumat' },
  { key: 'sabtu', label: 'Sabtu' },
  { key: 'minggu', label: 'Minggu' },
];

export const KEPALA_UNIT_JABATAN = ['ketua yayasan', 'kepala sekolah', 'mudir'];

export function isKepalaUnitJabatan(jabatan: string): boolean {
  const norm = jabatan.trim().toLowerCase();
  return KEPALA_UNIT_JABATAN.some((k) => norm.includes(k));
}

export function createDefaultSchedule(): WeeklySchedule {
  return {
    senin: { jamMasuk: '07:00', jamPulang: '15:00' },
    selasa: { jamMasuk: '07:00', jamPulang: '15:00' },
    rabu: { jamMasuk: '07:00', jamPulang: '15:00' },
    kamis: { jamMasuk: '07:00', jamPulang: '15:00' },
    jumat: { jamMasuk: '07:00', jamPulang: '15:00' },
    sabtu: { jamMasuk: '', jamPulang: '' },
    minggu: { jamMasuk: '', jamPulang: '' },
  };
}

export function getJakartaDateParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hourStr = map.hour === '24' ? '00' : map.hour;
  const isoDate = `${map.year}-${map.month}-${map.day}`;
  const formattedDate = `${map.day}/${map.month}/${map.year}`;
  const hhmm = `${hourStr}:${map.minute}`;
  const hhmmss = `${hourStr}:${map.minute}:${map.second}`;

  const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jakarta', weekday: 'short' }).format(date);
  const dayMap: Record<string, DayKey> = {
    Mon: 'senin',
    Tue: 'selasa',
    Wed: 'rabu',
    Thu: 'kamis',
    Fri: 'jumat',
    Sat: 'sabtu',
    Sun: 'minggu',
  };

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    isoDate,
    formattedDate,
    hhmm,
    hhmmss,
    dayKey: dayMap[wd] || 'senin',
  };
}

export function formatTanggalID(isoDate?: string): string {
  if (!isoDate) return '-';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatRupiah(amount: number): string {
  const val = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(val);
}

export function formatRibuan(amount: number): string {
  const val = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(val);
}

export function formatTanggalPanjangID(dateInput?: string): string {
  if (dateInput) {
    const isoMatch = dateInput.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      const y = Number(isoMatch[1]);
      const m = Number(isoMatch[2]);
      const d = Number(isoMatch[3]);
      const monthName = NAMA_BULAN[m - 1] || '';
      if (monthName) return `${d} ${monthName} ${y}`;
    }
    const idMatch = dateInput.match(/(\d{1,2})\/(\d{2})\/(\d{4})/);
    if (idMatch) {
      const d = Number(idMatch[1]);
      const m = Number(idMatch[2]);
      const y = Number(idMatch[3]);
      const monthName = NAMA_BULAN[m - 1] || '';
      if (monthName) return `${d} ${monthName} ${y}`;
    }
  }
  const now = getJakartaDateParts();
  return `${now.day} ${NAMA_BULAN[now.month - 1] || ''} ${now.year}`;
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

/**
 * Attendance period: 26th of previous month through 25th of selected month.
 */
export function getAttendancePeriodDates(bulan: number, tahun: number): string[] {
  const prevMonth = bulan === 1 ? 12 : bulan - 1;
  const prevYear = bulan === 1 ? tahun - 1 : tahun;
  const start = new Date(Date.UTC(prevYear, prevMonth - 1, 26));
  const end = new Date(Date.UTC(tahun, bulan - 1, 25));
  const dates: string[] = [];
  const cur = new Date(start.getTime());
  while (cur <= end) {
    const y = cur.getUTCFullYear();
    const m = String(cur.getUTCMonth() + 1).padStart(2, '0');
    const d = String(cur.getUTCDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

export function getPayrollCutoffPeriodLabel(
  bulan?: number,
  tahun?: number,
  periodeLabel?: string
): string {
  let b = Number(bulan);
  let y = Number(tahun);
  if (!Number.isInteger(b) || b < 1 || b > 12 || !Number.isInteger(y) || y < 1900) {
    const raw = String(periodeLabel || '').trim();
    const yearMatch = /\b(19\d{2}|20\d{2}|21\d{2})\b/.exec(raw);
    if (yearMatch) y = Number(yearMatch[1]);
    const lower = raw.toLowerCase();
    const idx = NAMA_BULAN.findIndex((m) => lower.includes(m.toLowerCase()));
    if (idx >= 0) b = idx + 1;
  }
  if (!Number.isInteger(b) || b < 1 || b > 12 || !Number.isInteger(y) || y < 1900) {
    return '';
  }
  const prevMonth = b === 1 ? 12 : b - 1;
  const prevYear = b === 1 ? y - 1 : y;
  return `Periode Cut Off: 26 ${NAMA_BULAN[prevMonth - 1]} ${prevYear} s/d 25 ${NAMA_BULAN[b - 1]} ${y}`;
}

export function getCurrentAttendancePeriod(date = new Date()): { bulan: number; tahun: number } {
  const now = getJakartaDateParts(date);
  if (now.day >= 26) {
    return {
      bulan: now.month === 12 ? 1 : now.month + 1,
      tahun: now.month === 12 ? now.year + 1 : now.year,
    };
  }
  return { bulan: now.month, tahun: now.year };
}

export function getDayKeyFromIsoDate(isoDate: string): DayKey {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const map: DayKey[] = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'];
  return map[dt.getUTCDay()];
}

export function getDayShortLabelID(isoDate: string): string {
  const shortMap: Record<DayKey, string> = {
    senin: 'Sen',
    selasa: 'Sel',
    rabu: 'Rab',
    kamis: 'Kam',
    jumat: 'Jum',
    sabtu: 'Sab',
    minggu: 'Min',
  };
  return shortMap[getDayKeyFromIsoDate(isoDate)] || '';
}

export function countLeaveDaysBySchedule(startIso: string, endIso: string, jadwal?: WeeklySchedule): number {
  if (!startIso || !endIso || endIso < startIso) return 0;
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const start = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));

  const hasCustomSchedule =
    jadwal &&
    HARI_LIST.some((h) => Boolean(jadwal[h.key]?.jamMasuk && jadwal[h.key]?.jamPulang));

  let count = 0;
  const cur = new Date(start.getTime());
  let guard = 0;
  while (cur <= end && guard < 366) {
    guard++;
    const dayIdx = cur.getUTCDay();
    if (hasCustomSchedule && jadwal) {
      const map: DayKey[] = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'];
      const slot = jadwal[map[dayIdx]];
      if (slot && slot.jamMasuk && slot.jamPulang) count++;
    } else {
      // Default Monday (1) to Friday (5)
      if (dayIdx >= 1 && dayIdx <= 5) count++;
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return count;
}

export function getAcademicYearOptions(): string[] {
  const nowYear = getJakartaDateParts().year;
  const years: string[] = [];
  for (let y = nowYear - 2; y <= nowYear + 2; y++) {
    years.push(`${y}/${y + 1}`);
  }
  return years;
}

export function getCurrentAcademicYear(): string {
  const { year, month } = getJakartaDateParts();
  return month >= 7 ? `${year}/${year + 1}` : `${year - 1}/${year}`;
}

export function computeDurationLabel(startIso?: string, endIso?: string): {
  masaKerja: string;
  durasiKontrak: string;
  sisaKontrak: string;
} {
  const today = getJakartaDateParts().isoDate;
  const calcDiff = (fromIso: string, toIso: string) => {
    const [fy, fm, fd] = fromIso.split('-').map(Number);
    const [ty, tm, td] = toIso.split('-').map(Number);
    const from = new Date(Date.UTC(fy, fm - 1, fd));
    const to = new Date(Date.UTC(ty, tm - 1, td));
    const diffDays = Math.floor((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays < 0) return { days: diffDays, label: 'Berakhir' };
    const years = Math.floor(diffDays / 365);
    const months = Math.floor((diffDays % 365) / 30);
    const days = (diffDays % 365) % 30;
    const parts: string[] = [];
    if (years > 0) parts.push(`${years} thn`);
    if (months > 0) parts.push(`${months} bln`);
    if (parts.length === 0 || days > 0) parts.push(`${days} hr`);
    return { days: diffDays, label: parts.join(' ') };
  };

  const masaKerja = startIso && startIso <= today ? calcDiff(startIso, today).label : '-';
  const durasiKontrak = startIso && endIso && endIso >= startIso ? calcDiff(startIso, endIso).label : '-';
  let sisaKontrak = '-';
  if (endIso) {
    const rem = calcDiff(today, endIso);
    sisaKontrak = rem.days < 0 ? `Lewat ${Math.abs(rem.days)} hari` : rem.label;
  }
  return { masaKerja, durasiKontrak, sisaKontrak };
}

export function formatCalendarDiffID(fromIso: string, toIso: string): string {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return '-';

  let years = ty - fy;
  let months = tm - fm;
  let days = td - fd;

  if (days < 0) {
    const prevMonthDays = new Date(Date.UTC(ty, tm - 1, 0)).getUTCDate();
    days += prevMonthDays;
    months -= 1;
  }
  if (months < 0) {
    months += 12;
    years -= 1;
  }

  const parts: string[] = [];
  if (years > 0) parts.push(`${years} tahun`);
  if (months > 0) parts.push(`${months} bulan`);
  if (days > 0 || parts.length === 0) parts.push(`${days} hari`);
  return parts.join(' ');
}

export function getContractCountdownInfo(startIso?: string, endIso?: string): {
  status: 'none' | 'permanent' | 'active' | 'expiring_soon' | 'today' | 'expired';
  headline: string;
  subline?: string;
} {
  const today = getJakartaDateParts().isoDate;
  const cleanStart = (startIso || '').trim();
  const cleanEnd = (endIso || '').trim();

  const totalDurasi =
    cleanStart && cleanEnd && cleanEnd >= cleanStart ? formatCalendarDiffID(cleanStart, cleanEnd) : '';

  if (!cleanEnd) {
    if (cleanStart && cleanStart <= today) {
      return {
        status: 'permanent',
        headline: `Masa kerja ${formatCalendarDiffID(cleanStart, today)}`,
        subline: 'Tanpa batas akhir kontrak',
      };
    }
    return {
      status: 'none',
      headline: 'Durasi kontrak belum diatur',
    };
  }

  if (cleanEnd < today) {
    const overdue = formatCalendarDiffID(cleanEnd, today);
    return {
      status: 'expired',
      headline: `Kontrak berakhir · lewat ${overdue}`,
      subline: totalDurasi ? `Durasi ${totalDurasi} · s/d ${formatTanggalID(cleanEnd)}` : `s/d ${formatTanggalID(cleanEnd)}`,
    };
  }

  if (cleanEnd === today) {
    return {
      status: 'today',
      headline: 'Kontrak berakhir hari ini',
      subline: totalDurasi ? `Durasi ${totalDurasi} · s/d ${formatTanggalID(cleanEnd)}` : `s/d ${formatTanggalID(cleanEnd)}`,
    };
  }

  const [fy, fm, fd] = today.split('-').map(Number);
  const [ty, tm, td] = cleanEnd.split('-').map(Number);
  const diffDays = Math.floor(
    (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / (1000 * 60 * 60 * 24)
  );
  const remainingText = formatCalendarDiffID(today, cleanEnd);

  return {
    status: diffDays <= 30 ? 'expiring_soon' : 'active',
    headline: `Kontrak kurang ${remainingText}`,
    subline: totalDurasi ? `Durasi ${totalDurasi} · s/d ${formatTanggalID(cleanEnd)}` : `s/d ${formatTanggalID(cleanEnd)}`,
  };
}

export function computePayrollTotal(row: {
  gajiPokok: number;
  tarifKehadiran: number;
  jumlahTepatWaktu: number;
  tunjanganPendidikan: number;
  tunjanganJabatan: number;
  tarifFreelance: number;
  jumlahFreelance: number;
  kasbon: number;
  tarifLembur: number;
  jumlahLembur: number;
}) {
  const tunjanganKehadiran = (Number(row.tarifKehadiran) || 0) * (Number(row.jumlahTepatWaktu) || 0);
  const pengajarFreelance = (Number(row.tarifFreelance) || 0) * (Number(row.jumlahFreelance) || 0);
  const lembur = (Number(row.tarifLembur) || 0) * (Number(row.jumlahLembur) || 0);
  const totalMukafaah =
    (Number(row.gajiPokok) || 0) +
    tunjanganKehadiran +
    (Number(row.tunjanganPendidikan) || 0) +
    (Number(row.tunjanganJabatan) || 0) +
    pengajarFreelance -
    (Number(row.kasbon) || 0) +
    lembur;

  return {
    tunjanganKehadiran,
    pengajarFreelance,
    lembur,
    totalMukafaah,
  };
}

export function haversineDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getStatusBadgeClass(status: string): string {
  const s = String(status || '').toLowerCase().trim();
  if (
    s.includes('tidak hadir') ||
    s === 'alpha' ||
    s === 'alpa' ||
    s === 'a' ||
    s.includes('ditolak')
  ) {
    return 'bg-red-50 text-red-700 border border-red-200';
  }
  if (
    s.includes('terlambat') ||
    s.includes('telat') ||
    s.includes('pulang cepat') ||
    s.includes('menunggu') ||
    s === 'pending' ||
    s === 'draft' ||
    s === 'diajukan' ||
    s === 'sebagian tercapai' ||
    s === 'perlu revisi' ||
    s === 'hampir ditutup'
  ) {
    return 'bg-amber-50 text-amber-800 border border-amber-200';
  }
  if (
    s.includes('cuti') ||
    s.includes('izin') ||
    s === 'libur' ||
    s.includes('hari libur') ||
    s === 'belum dibuka' ||
    s === 'belum dinilai'
  ) {
    return 'bg-blue-50 text-blue-700 border border-blue-200';
  }
  if (
    s.includes('tepat waktu') ||
    s === 'hadir' ||
    s.includes('sudah check in') ||
    s.includes('disetujui') ||
    s.includes('sudah ttd') ||
    s === 'ttd' ||
    s === 'aktif' ||
    s === 'sudah check out' ||
    s === 'dipublikasikan' ||
    s === 'tercapai' ||
    s === 'selesai' ||
    s.includes('sudah diisi') ||
    s === 'sedang dibuka'
  ) {
    return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
  }
  return 'bg-red-50 text-red-700 border border-red-200';
}

export function sanitizeSafeUrl(raw?: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/files/') || trimmed.startsWith('/downloads/')) return trimmed;
  if (trimmed.startsWith('api/files/') || trimmed.startsWith('downloads/')) return `/${trimmed}`;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function normalizeSafeDocUrl(raw?: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const direct = sanitizeSafeUrl(trimmed);
  if (direct) return direct;
  if (!trimmed.includes(' ') && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+/.test(trimmed)) {
    return sanitizeSafeUrl(`https://${trimmed}`);
  }
  return '';
}

export function formatWhatsAppUrl(raw?: string): string {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (digits.length < 8) return '';
  const normalized = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('8')
    ? `62${digits}`
    : digits;
  return `https://wa.me/${normalized}`;
}

export function formatTanggalRentangID(startIso?: string, endIso?: string): string {
  if (!startIso) return '-';
  if (!endIso || endIso === startIso) return formatTanggalID(startIso);
  return `${formatTanggalID(startIso)} s/d ${formatTanggalID(endIso)}`;
}

export function formatTanggalHariID(isoDate?: string): string {
  if (!isoDate) return '-';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return formatTanggalID(isoDate);
  const key = getDayKeyFromIsoDate(isoDate);
  const dayLabel = HARI_LIST.find((h) => h.key === key)?.label || '';
  const dateStr = formatTanggalID(isoDate);
  return dayLabel ? `${dayLabel}, ${dateStr}` : dateStr;
}

export function formatTanggalRentangHariID(startIso?: string, endIso?: string): string {
  if (!startIso) return '-';
  if (!endIso || endIso === startIso) return formatTanggalHariID(startIso);
  return `${formatTanggalHariID(startIso)} s/d ${formatTanggalHariID(endIso)}`;
}

export function parseLocationWithLink(
  lokasiRaw?: string,
  lokasiUrlRaw?: string
): { label: string; url: string } {
  const text = String(lokasiRaw || '').trim();
  const explicitUrl = normalizeSafeDocUrl(lokasiUrlRaw);
  if (explicitUrl) {
    return {
      label: text || explicitUrl,
      url: explicitUrl,
    };
  }
  const direct = normalizeSafeDocUrl(text);
  if (direct) {
    return {
      label: text,
      url: direct,
    };
  }
  // Check if text contains an inline http(s) URL
  const urlMatch = text.match(/https?:\/\/[^\s)]+/i);
  if (urlMatch) {
    const extracted = normalizeSafeDocUrl(urlMatch[0]);
    if (extracted) {
      const cleanedLabel = text.replace(urlMatch[0], '').replace(/[:\s-]+$/g, '').trim();
      return {
        label: cleanedLabel || extracted,
        url: extracted,
      };
    }
  }
  return {
    label: text || '-',
    url: '',
  };
}

function parseHhmmToMinutes(hhmm?: string): number | null {
  const s = String(hhmm || '').trim();
  const match = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function formatMinutesToDurationLabel(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins} mnt`;
  if (mins === 0) return `${hours} jam`;
  return `${hours} jam ${mins} mnt`;
}

export function calculatePeriodWorkHours(params: {
  attendance: Array<{ tanggal: string; jamCheckIn?: string; jamCheckOut?: string }>;
  jadwalKerja?: WeeklySchedule;
  periodDateList: string[];
  todayIso: string;
  currentHhmm: string;
}): {
  workedMinutes: number;
  targetMinutes: number;
  percentage: number;
  hasScheduleTarget: boolean;
  workedLabel: string;
  targetLabel: string;
  completedShiftsCount: number;
  ongoingToday: boolean;
  missingCheckOutCount: number;
  periodRangeLabel: string;
} {
  const periodSet = new Set(params.periodDateList);
  const nowMinutes = parseHhmmToMinutes(params.currentHhmm);
  let workedMinutes = 0;
  let completedShiftsCount = 0;
  let ongoingToday = false;
  let missingCheckOutCount = 0;

  for (const rec of params.attendance) {
    if (!periodSet.has(rec.tanggal)) continue;
    const inMin = parseHhmmToMinutes(rec.jamCheckIn);
    if (inMin === null) continue;
    const outMin = parseHhmmToMinutes(rec.jamCheckOut);
    if (outMin !== null) {
      if (outMin > inMin) {
        workedMinutes += outMin - inMin;
        completedShiftsCount++;
      }
    } else if (rec.tanggal === params.todayIso && nowMinutes !== null && nowMinutes > inMin) {
      workedMinutes += nowMinutes - inMin;
      ongoingToday = true;
    } else if (rec.tanggal < params.todayIso) {
      missingCheckOutCount++;
    }
  }

  let targetMinutes = 0;
  for (const iso of params.periodDateList) {
    const dk = getDayKeyFromIsoDate(iso);
    const slot = params.jadwalKerja?.[dk];
    if (!slot?.jamMasuk || !slot?.jamPulang) continue;
    const sIn = parseHhmmToMinutes(slot.jamMasuk);
    const sOut = parseHhmmToMinutes(slot.jamPulang);
    if (sIn !== null && sOut !== null && sOut > sIn) {
      targetMinutes += sOut - sIn;
    }
  }

  const hasScheduleTarget = targetMinutes > 0;
  const percentage = hasScheduleTarget
    ? Math.round((workedMinutes / targetMinutes) * 1000) / 10
    : workedMinutes > 0
    ? 100
    : 0;

  const firstIso = params.periodDateList[0] || '';
  const lastIso = params.periodDateList[params.periodDateList.length - 1] || '';
  const periodRangeLabel = firstIso && lastIso ? `${formatTanggalID(firstIso)} s/d ${formatTanggalID(lastIso)}` : '-';

  return {
    workedMinutes,
    targetMinutes,
    percentage,
    hasScheduleTarget,
    workedLabel: formatMinutesToDurationLabel(workedMinutes),
    targetLabel: hasScheduleTarget ? formatMinutesToDurationLabel(targetMinutes) : 'Jadwal Fleksibel',
    completedShiftsCount,
    ongoingToday,
    missingCheckOutCount,
    periodRangeLabel,
  };
}

export function getGoogleDriveEmbedInfo(rawUrl?: string): {
  isGoogleDrive: boolean;
  embedUrl: string | null;
  label: string;
} {
  const safe = normalizeSafeDocUrl(rawUrl);
  if (!safe) return { isGoogleDrive: false, embedUrl: null, label: '' };
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('drive.google.com')) {
      const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      const fileId = fileMatch?.[1] || parsed.searchParams.get('id');
      if (fileId) {
        return {
          isGoogleDrive: true,
          embedUrl: `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`,
          label: 'Google Drive File',
        };
      }
      const folderMatch = parsed.pathname.match(/\/folders\/([a-zA-Z0-9_-]+)/);
      if (folderMatch?.[1]) {
        return {
          isGoogleDrive: true,
          embedUrl: `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderMatch[1])}#list`,
          label: 'Folder Google Drive',
        };
      }
      return { isGoogleDrive: true, embedUrl: null, label: 'Google Drive' };
    }
    if (host.includes('docs.google.com')) {
      const docMatch = parsed.pathname.match(/\/(document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]+)/);
      if (docMatch) {
        return {
          isGoogleDrive: true,
          embedUrl: `https://docs.google.com/${docMatch[1]}/d/${encodeURIComponent(docMatch[2])}/preview`,
          label: `Google ${docMatch[1] === 'spreadsheets' ? 'Sheets' : docMatch[1] === 'presentation' ? 'Slides' : 'Docs'}`,
        };
      }
      const formMatch = parsed.pathname.match(/\/forms\/d\/(e\/)?([a-zA-Z0-9_-]+)/);
      if (formMatch) {
        return {
          isGoogleDrive: true,
          embedUrl: `https://docs.google.com/forms/d/${formMatch[1] || ''}${encodeURIComponent(formMatch[2])}/viewform?embedded=true`,
          label: 'Google Forms',
        };
      }
      return { isGoogleDrive: true, embedUrl: null, label: 'Google Docs' };
    }
    return { isGoogleDrive: false, embedUrl: null, label: '' };
  } catch {
    return { isGoogleDrive: false, embedUrl: null, label: '' };
  }
}

export function formatJournalTimeValue(val: string | number | undefined): string {
  const s = String(val ?? '').trim();
  if (!s) return '-';
  const hm = s.match(/^(\d{1,2}):(\d{2})$/);
  if (hm) {
    return `${hm[1].padStart(2, '0')}:${hm[2]}`;
  }
  return s;
}

export function formatJournalTimeRange(
  start: string | number | undefined,
  end: string | number | undefined
): string {
  const sStr = formatJournalTimeValue(start);
  const eStr = formatJournalTimeValue(end);
  if (/^\d{2}:\d{2}$/.test(sStr) && /^\d{2}:\d{2}$/.test(eStr)) {
    return `${sStr} – ${eStr} WIB`;
  }
  return `Jam ${sStr}-${eStr}`;
}

export function toJournalTimeInputValue(val: string | number | undefined, fallback: string): string {
  const s = String(val ?? '').trim();
  const hm = s.match(/^(\d{1,2}):(\d{2})$/);
  if (hm) {
    const h = Math.min(23, Math.max(0, Number(hm[1])));
    const m = Math.min(59, Math.max(0, Number(hm[2])));
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  return fallback;
}

export function formatKpiLabel(namaKpi?: string | null, nomorKpi?: number | null): string {
  const cleanName = String(namaKpi || '').trim();
  const num = Number(nomorKpi || 0);
  if (!cleanName) return '';
  if (num > 0) {
    const alreadyPrefixed = new RegExp(`^${num}\\s*[.)\\-]\\s+`).test(cleanName);
    return alreadyPrefixed ? cleanName : `${num}. ${cleanName}`;
  }
  return cleanName;
}

export function compareKpiByNomor(
  a: { nomorKpi?: number; bobot?: number; namaKpi: string },
  b: { nomorKpi?: number; bobot?: number; namaKpi: string }
): number {
  const bobotDiff = (Number(b.bobot) || 0) - (Number(a.bobot) || 0);
  if (bobotDiff !== 0) return bobotDiff;
  const numA = Number(a.nomorKpi || 0) > 0 ? Number(a.nomorKpi) : 999999;
  const numB = Number(b.nomorKpi || 0) > 0 ? Number(b.nomorKpi) : 999999;
  if (numA !== numB) return numA - numB;
  return a.namaKpi.localeCompare(b.namaKpi);
}

export function hasActivityStarted(
  tanggal?: string | null,
  jamMulai?: string | null,
  nowIsoDate?: string | null,
  nowHhmm?: string | null
): boolean {
  const startDate = String(tanggal || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return true;

  const refDate = String(nowIsoDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(refDate)) return true;

  if (refDate > startDate) return true;
  if (refDate < startDate) return false;

  const timeMatch = /^(\d{1,2}):(\d{2})/.exec(String(jamMulai || '').trim());
  const startHhmm = timeMatch ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}` : '00:00';

  const refMatch = /^(\d{1,2}):(\d{2})/.exec(String(nowHhmm || '').trim());
  const refHhmm = refMatch ? `${refMatch[1].padStart(2, '0')}:${refMatch[2]}` : '00:00';

  return refHhmm >= startHhmm;
}

export function formatActivitySignLockedMessage(
  tanggal?: string | null,
  jamMulai?: string | null
): string {
  const startDate = String(tanggal || '').trim().slice(0, 10);
  const timeMatch = /^(\d{1,2}):(\d{2})/.exec(String(jamMulai || '').trim());
  const startHhmm = timeMatch ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}` : '';
  const dateLabel = startDate ? formatTanggalID(startDate) : '';
  if (dateLabel && startHhmm) {
    return `TTD dibuka mulai ${dateLabel} pukul ${startHhmm} WIB`;
  }
  if (dateLabel) {
    return `TTD dibuka mulai ${dateLabel}`;
  }
  return 'TTD belum dibuka sebelum kegiatan dimulai';
}

export const ATTENDANCE_LATE_TOLERANCE_MINUTES = 5;

export function parseJamToMinutes(raw?: string | null): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(raw || '').trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function getEffectiveStatusMasuk(
  att: {
    tanggal?: string;
    jamCheckIn?: string;
    jadwalMasuk?: string;
    statusMasuk?: string;
    alasanMasukLibur?: string;
  },
  jadwalKerja?: WeeklySchedule
): string {
  const rawStatus = String(att.statusMasuk || '').trim();
  if (rawStatus === 'Masuk Hari Libur' || Boolean(String(att.alasanMasukLibur || '').trim())) {
    return 'Masuk Hari Libur';
  }

  const scheduledJam =
    String(att.jadwalMasuk || '').trim() ||
    (att.tanggal && /^\d{4}-\d{2}-\d{2}/.test(att.tanggal) && jadwalKerja
      ? String(jadwalKerja[getDayKeyFromIsoDate(att.tanggal)]?.jamMasuk || '').trim()
      : '');

  const schedInMin = parseJamToMinutes(scheduledJam);
  const checkInMin = parseJamToMinutes(att.jamCheckIn);
  if (schedInMin !== null && checkInMin !== null) {
    return checkInMin - schedInMin <= ATTENDANCE_LATE_TOLERANCE_MINUTES ? 'Tepat Waktu' : 'Terlambat';
  }

  return rawStatus || 'Tepat Waktu';
}
