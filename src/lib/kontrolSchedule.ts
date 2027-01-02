import type { DayKey, KontrolKerjaFrekuensi, KontrolKerjaTemplate } from '../types/app';
import { getJakartaDateParts, HARI_LIST, NAMA_BULAN } from './utils';

export interface ParsedKontrolSchedule {
  days: DayKey[];
  weeks: string[]; // '1' | '2' | '3' | '4' | 'last'
  doms: number[]; // 1..31
  months: number[]; // 1..12
}

const VALID_DAYS = new Set<string>(HARI_LIST.map((h) => h.key));
const DAY_LABEL_BY_KEY = new Map<string, string>(HARI_LIST.map((h) => [h.key, h.label]));

const WEEK_LABEL_BY_CODE: Record<string, string> = {
  '1': 'Pekan 1',
  '2': 'Pekan 2',
  '3': 'Pekan 3',
  '4': 'Pekan 4',
  last: 'Pekan Terakhir',
};

export function parseKontrolScheduleTokens(tokens?: string[]): ParsedKontrolSchedule {
  const days: DayKey[] = [];
  const weeks: string[] = [];
  const doms: number[] = [];
  const months: number[] = [];

  for (const raw of tokens || []) {
    const val = String(raw || '').trim().toLowerCase();
    if (!val) continue;
    if (VALID_DAYS.has(val) && !days.includes(val as DayKey)) {
      days.push(val as DayKey);
    } else if (val.startsWith('week:')) {
      const code = val.slice(5);
      if (['1', '2', '3', '4', 'last'].includes(code) && !weeks.includes(code)) {
        weeks.push(code);
      }
    } else if (val.startsWith('dom:')) {
      const n = Number(val.slice(4));
      if (Number.isInteger(n) && n >= 1 && n <= 31 && !doms.includes(n)) {
        doms.push(n);
      }
    } else if (val.startsWith('month:')) {
      const m = Number(val.slice(6));
      if (Number.isInteger(m) && m >= 1 && m <= 12 && !months.includes(m)) {
        months.push(m);
      }
    }
  }

  doms.sort((a, b) => a - b);
  months.sort((a, b) => a - b);
  return { days, weeks, doms, months };
}

export function buildKontrolScheduleTokens(parsed: ParsedKontrolSchedule): string[] {
  const out: string[] = [];
  for (const d of parsed.days) {
    if (VALID_DAYS.has(d)) out.push(d);
  }
  for (const w of parsed.weeks) {
    if (['1', '2', '3', '4', 'last'].includes(w)) out.push(`week:${w}`);
  }
  for (const d of parsed.doms) {
    if (Number.isInteger(d) && d >= 1 && d <= 31) out.push(`dom:${d}`);
  }
  for (const m of parsed.months) {
    if (Number.isInteger(m) && m >= 1 && m <= 12) out.push(`month:${m}`);
  }
  return out;
}

function getIsoWeekNumber(isoDate: string): { weekYear: number; weekNo: number } {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { weekYear: dt.getUTCFullYear(), weekNo };
}

export function getKontrolPeriodKeyForTemplate(
  frekuensi: KontrolKerjaFrekuensi,
  isoDate = getJakartaDateParts().isoDate,
  hariPelaksanaan: string[] = []
): string {
  const parsed = parseKontrolScheduleTokens(hariPelaksanaan);
  const hasMultiSlotInWeek = parsed.days.length > 1;
  const hasSpecificSlotInMonth = parsed.weeks.length > 0 || parsed.doms.length > 0 || parsed.days.length > 0;

  if (frekuensi === 'Bulanan') {
    return hasSpecificSlotInMonth ? isoDate : isoDate.slice(0, 7);
  }
  if (frekuensi === 'Pekanan' || frekuensi === 'Beberapa Kali Sepekan') {
    if (hasMultiSlotInWeek) return isoDate;
    const { weekYear, weekNo } = getIsoWeekNumber(isoDate);
    return `${weekYear}-W${String(weekNo).padStart(2, '0')}`;
  }
  if (frekuensi === 'Dua Pekanan') {
    if (hasMultiSlotInWeek) return isoDate;
    const { weekYear, weekNo } = getIsoWeekNumber(isoDate);
    const biWeekNo = Math.ceil(weekNo / 2);
    return `${weekYear}-2W${String(biWeekNo).padStart(2, '0')}`;
  }
  if (frekuensi === 'Triwulan') {
    if (hasSpecificSlotInMonth) return isoDate;
    const [y, m] = isoDate.split('-').map(Number);
    const q = Math.ceil((m || 1) / 3);
    return `${y}-Q${q}`;
  }
  if (frekuensi === 'Semester') {
    if (hasSpecificSlotInMonth) return isoDate;
    const [y, m] = isoDate.split('-').map(Number);
    const s = (m || 1) <= 6 ? 1 : 2;
    return `${y}-S${s}`;
  }
  if (frekuensi === 'Tahunan') {
    if (hasSpecificSlotInMonth || parsed.months.length > 1) return isoDate;
    return isoDate.slice(0, 4);
  }
  return isoDate;
}

export function isKontrolScheduledForDate(
  tpl: Pick<KontrolKerjaTemplate, 'frekuensi' | 'hariPelaksanaan' | 'tanggalKhususMulai' | 'tanggalKhususAkhir' | 'createdAt'>,
  isoDate = getJakartaDateParts().isoDate,
  dayKey = getJakartaDateParts().dayKey
): boolean {
  const [year, month, dayOfMonth] = isoDate.split('-').map(Number);
  if (!year || !month || !dayOfMonth) return true;

  const parsed = parseKontrolScheduleTokens(tpl.hariPelaksanaan);
  const weekOfMonth = Math.ceil(dayOfMonth / 7); // 1..5
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const isLastWeekOfMonth = dayOfMonth + 7 > daysInMonth;

  const matchesDay = parsed.days.length === 0 || parsed.days.includes(dayKey);
  const matchesWeek =
    parsed.weeks.length === 0 ||
    parsed.weeks.includes(String(weekOfMonth)) ||
    (parsed.weeks.includes('last') && isLastWeekOfMonth);
  const matchesDom = parsed.doms.length === 0 || parsed.doms.includes(dayOfMonth);
  const matchesMonthSlot =
    parsed.doms.length > 0
      ? matchesDom
      : parsed.weeks.length > 0
      ? matchesWeek && matchesDay
      : matchesDay;

  switch (tpl.frekuensi) {
    case 'Harian':
      return matchesDay;
    case 'Pekanan':
    case 'Beberapa Kali Sepekan':
      return matchesDay;
    case 'Dua Pekanan': {
      const { weekNo } = getIsoWeekNumber(isoDate);
      let anchorParity = weekNo % 2;
      if (tpl.createdAt && /^\d{4}-\d{2}-\d{2}/.test(tpl.createdAt)) {
        anchorParity = getIsoWeekNumber(tpl.createdAt.slice(0, 10)).weekNo % 2;
      }
      return weekNo % 2 === anchorParity && matchesDay;
    }
    case 'Bulanan':
      return matchesMonthSlot;
    case 'Triwulan': {
      const allowedMonths = parsed.months.length > 0 ? parsed.months : [1, 4, 7, 10];
      return allowedMonths.includes(month) && matchesMonthSlot;
    }
    case 'Semester': {
      const allowedMonths = parsed.months.length > 0 ? parsed.months : [1, 7];
      return allowedMonths.includes(month) && matchesMonthSlot;
    }
    case 'Tahunan': {
      const allowedMonths = parsed.months.length > 0 ? parsed.months : [1];
      return allowedMonths.includes(month) && matchesMonthSlot;
    }
    case 'Periode Khusus': {
      if (tpl.tanggalKhususMulai && isoDate < tpl.tanggalKhususMulai) return false;
      if (tpl.tanggalKhususAkhir && isoDate > tpl.tanggalKhususAkhir) return false;
      return matchesDay;
    }
    default:
      return true;
  }
}

export function formatKontrolScheduleSummary(
  tpl: Pick<KontrolKerjaTemplate, 'frekuensi' | 'hariPelaksanaan' | 'tanggalKhususMulai' | 'tanggalKhususAkhir'>
): string {
  const parsed = parseKontrolScheduleTokens(tpl.hariPelaksanaan);
  const dayNames = parsed.days.map((d) => DAY_LABEL_BY_KEY.get(d) || d).join(', ');
  const weekNames = parsed.weeks.map((w) => WEEK_LABEL_BY_CODE[w] || `Pekan ${w}`).join(', ');
  const domNames = parsed.doms.map((d) => `Tgl ${d}`).join(', ');
  const monthNames = parsed.months.map((m) => NAMA_BULAN[m - 1] || String(m)).join(', ');

  if (tpl.frekuensi === 'Harian') {
    return dayNames ? `Setiap Hari (${dayNames})` : 'Setiap Hari';
  }
  if (tpl.frekuensi === 'Pekanan' || tpl.frekuensi === 'Beberapa Kali Sepekan') {
    return dayNames ? `Setiap Minggu · ${dayNames}` : tpl.frekuensi;
  }
  if (tpl.frekuensi === 'Dua Pekanan') {
    return dayNames ? `Setiap 2 Pekan · ${dayNames}` : 'Setiap 2 Pekan';
  }
  if (tpl.frekuensi === 'Bulanan') {
    if (domNames) return `Setiap Bulan · ${domNames}`;
    if (weekNames && dayNames) return `Setiap Bulan · ${weekNames} (${dayNames})`;
    if (weekNames) return `Setiap Bulan · ${weekNames}`;
    if (dayNames) return `Setiap Bulan · Hari ${dayNames}`;
    return 'Setiap Bulan';
  }
  if (tpl.frekuensi === 'Triwulan' || tpl.frekuensi === 'Semester' || tpl.frekuensi === 'Tahunan') {
    const parts: string[] = [tpl.frekuensi];
    if (monthNames) parts.push(monthNames);
    if (domNames) parts.push(domNames);
    else if (weekNames) parts.push(dayNames ? `${weekNames} (${dayNames})` : weekNames);
    else if (dayNames) parts.push(dayNames);
    return parts.join(' · ');
  }
  if (tpl.frekuensi === 'Periode Khusus') {
    const range =
      tpl.tanggalKhususMulai && tpl.tanggalKhususAkhir
        ? `${tpl.tanggalKhususMulai} s/d ${tpl.tanggalKhususAkhir}`
        : tpl.tanggalKhususMulai || tpl.tanggalKhususAkhir || 'Tanggal Khusus';
    return dayNames ? `Periode Khusus · ${range} (${dayNames})` : `Periode Khusus · ${range}`;
  }
  return tpl.frekuensi;
}

export interface HolidayDateEntry {
  namaKegiatan: string;
  tanggalMulai: string;
  tanggalSelesai?: string;
  targetStaffIds?: string[];
  isLibur?: boolean;
  statusAktif?: string;
}

export function findActiveHolidayForStaff(
  tanggalPenting: HolidayDateEntry[],
  staffId: string,
  isoDate = getJakartaDateParts().isoDate
): HolidayDateEntry | null {
  for (const item of tanggalPenting) {
    if (item.statusAktif && item.statusAktif !== 'Aktif') continue;
    if (!item.isLibur) continue;
    const start = String(item.tanggalMulai || '').slice(0, 10);
    const end = String(item.tanggalSelesai || item.tanggalMulai || '').slice(0, 10);
    if (!start || !end) continue;
    if (isoDate < start || isoDate > end) continue;
    const targets = Array.isArray(item.targetStaffIds) ? item.targetStaffIds : [];
    if (targets.length === 0 || targets.includes(staffId)) {
      return item;
    }
  }
  return null;
}

