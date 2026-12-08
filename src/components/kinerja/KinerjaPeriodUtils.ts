import type { KinerjaPeriod, KinerjaPeriodModule, KontrolKerjaFrekuensi, RapotJenisPeriode } from '../../types/app';
import { getJakartaDateParts, NAMA_BULAN } from '../../lib/utils';
import { getKontrolPeriodKeyForTemplate } from '../../lib/kontrolSchedule';

export {
  buildKontrolScheduleTokens,
  formatKontrolScheduleSummary,
  isKontrolScheduledForDate,
  parseKontrolScheduleTokens,
} from '../../lib/kontrolSchedule';

export function getActivePeriodForModule(periods: KinerjaPeriod[], modul: KinerjaPeriodModule): KinerjaPeriod | null {
  const matching = periods.filter((p) => p.modul.includes(modul));
  if (matching.length === 0) return null;
  const open = matching.find((p) => p.computedStatus === 'Sedang Dibuka' || p.computedStatus === 'Hampir Ditutup');
  return open || matching[0];
}

export function isPeriodWritable(period: KinerjaPeriod | null): boolean {
  if (!period) return false;
  return period.computedStatus === 'Sedang Dibuka' || period.computedStatus === 'Hampir Ditutup';
}

export function getKontrolPeriodKey(
  frekuensi: KontrolKerjaFrekuensi,
  isoDate = getJakartaDateParts().isoDate,
  hariPelaksanaan: string[] = []
): string {
  return getKontrolPeriodKeyForTemplate(frekuensi, isoDate, hariPelaksanaan);
}

export function buildRapotPeriodPresets(jenis: RapotJenisPeriode, year: number, subIndex: number): {
  periodeKey: string;
  periodeLabel: string;
  startDate: string;
  endDate: string;
} {
  const lastDay = (y: number, m: number) => {
    const d = new Date(Date.UTC(y, m, 0));
    return `${y}-${String(m).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  };

  if (jenis === 'Bulanan') {
    const m = Math.max(1, Math.min(12, subIndex));
    const mm = String(m).padStart(2, '0');
    return {
      periodeKey: `${year}-${mm}`,
      periodeLabel: `${NAMA_BULAN[m - 1]} ${year}`,
      startDate: `${year}-${mm}-01`,
      endDate: lastDay(year, m),
    };
  }
  if (jenis === 'Triwulan') {
    const q = Math.max(1, Math.min(4, subIndex));
    const startM = (q - 1) * 3 + 1;
    const endM = startM + 2;
    const roman = ['I', 'II', 'III', 'IV'][q - 1];
    return {
      periodeKey: `${year}-Q${q}`,
      periodeLabel: `Triwulan ${roman} ${year}`,
      startDate: `${year}-${String(startM).padStart(2, '0')}-01`,
      endDate: lastDay(year, endM),
    };
  }
  if (jenis === 'Semester') {
    const s = subIndex === 2 ? 2 : 1;
    const startM = s === 1 ? 1 : 7;
    const endM = s === 1 ? 6 : 12;
    return {
      periodeKey: `${year}-S${s}`,
      periodeLabel: `Semester ${s} ${year}`,
      startDate: `${year}-${String(startM).padStart(2, '0')}-01`,
      endDate: lastDay(year, endM),
    };
  }
  return {
    periodeKey: String(year),
    periodeLabel: `Tahun ${year}`,
    startDate: `${year}-01-01`,
    endDate: `${year}-12-31`,
  };
}
