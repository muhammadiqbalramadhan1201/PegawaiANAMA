import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  FileText,
  LogIn,
  LogOut,
  PenTool,
  RefreshCw,
  Search,
  User,
  XCircle,
} from 'lucide-react';
import { reviewCutiStage1Admin, reviewIzinRequest } from '../../lib/apiService';
import {
  formatRupiah,
  formatTanggalID,
  getJakartaDateParts,
  getStatusBadgeClass,
  sanitizeSafeUrl,
} from '../../lib/utils';
import type {
  Activity,
  ActivityAction,
  AttendanceRecord,
  CutiRequest,
  IzinRequest,
  PayrollRecord,
  PayrollSignature,
  StaffProfile,
  TeachingJournal,
} from '../../types/app';

interface AdminStatusHarianProps {
  staffList: StaffProfile[];
  attendanceList: AttendanceRecord[];
  izinList: IzinRequest[];
  cutiList: CutiRequest[];
  payrollList: PayrollRecord[];
  activities: Activity[];
  activityActions: ActivityAction[];
  signatures: PayrollSignature[];
  journals: TeachingJournal[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

type FeedCategory = 'ALL' | 'absensi' | 'perizinan' | 'ttd' | 'jurnal' | 'pending';
type FeedRange = 'today' | '7days' | 'all';

interface ActivityFeedItem {
  id: string;
  staffId: string;
  staffNama: string;
  staffJabatan: string;
  fotoProfilUrl?: string;
  category: 'absensi' | 'perizinan' | 'ttd' | 'jurnal';
  actionTitle: string;
  detailText: string;
  extraWarning?: string;
  badgeLabel: string;
  badgeStyle?: string;
  isoDate: string;
  timeLabel: string;
  sortKey: number;
  iconKind: 'checkin' | 'checkout' | 'izin' | 'cuti' | 'ttd_kegiatan' | 'ttd_mukafaah' | 'jurnal';
  pendingIzin?: IzinRequest;
  pendingCuti?: CutiRequest;
}

function parseTimestampToJakarta(
  raw: unknown,
  fallbackIsoDate?: string,
  fallbackTime = '00:00'
): { isoDate: string; timeLabel: string; sortKey: number } {
  const safeDate =
    fallbackIsoDate && /^\d{4}-\d{2}-\d{2}$/.test(fallbackIsoDate)
      ? fallbackIsoDate
      : getJakartaDateParts().isoDate;

  if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    // Format DD/MM/YYYY HH:mm or DD/MM/YYYY
    const dmyMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[,\s]+(\d{2}:\d{2}))?/);
    if (dmyMatch) {
      const iso = `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
      const hhmm = dmyMatch[4] || fallbackTime;
      const ms = Date.parse(`${iso}T${hhmm}:00+07:00`);
      return {
        isoDate: iso,
        timeLabel: hhmm,
        sortKey: Number.isFinite(ms) ? ms : 0,
      };
    }

    // ISO timestamp
    const parsedMs = Date.parse(trimmed);
    if (Number.isFinite(parsedMs)) {
      const jp = getJakartaDateParts(new Date(parsedMs));
      return {
        isoDate: jp.isoDate,
        timeLabel: jp.hhmm,
        sortKey: parsedMs,
      };
    }
  }

  const cleanTime = /^\d{2}:\d{2}/.test(fallbackTime) ? fallbackTime.slice(0, 5) : '00:00';
  const fallbackMs = Date.parse(`${safeDate}T${cleanTime}:00+07:00`);
  return {
    isoDate: safeDate,
    timeLabel: cleanTime,
    sortKey: Number.isFinite(fallbackMs) ? fallbackMs : 0,
  };
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export const AdminStatusHarian: React.FC<AdminStatusHarianProps> = ({
  staffList,
  attendanceList,
  izinList,
  cutiList,
  payrollList,
  activities,
  activityActions,
  signatures,
  journals,
  loading,
  onRefresh,
  onFeedback,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<FeedCategory>('ALL');
  const [range, setRange] = useState<FeedRange>('today');
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const now = getJakartaDateParts();
  const todayIso = now.isoDate;
  const sevenDaysAgoIso = useMemo(() => addDaysIso(todayIso, -6), [todayIso]);

  const staffById = useMemo(() => {
    const map = new Map<string, StaffProfile>();
    for (const s of staffList) map.set(s.id, s);
    return map;
  }, [staffList]);

  const activityById = useMemo(() => {
    const map = new Map<string, Activity>();
    for (const a of activities) map.set(a.id, a);
    return map;
  }, [activities]);

  const allEvents = useMemo<ActivityFeedItem[]>(() => {
    const list: ActivityFeedItem[] = [];

    // 1. Attendance Check In & Check Out
    for (const att of attendanceList) {
      const st = staffById.get(att.staffId);
      const nama = st?.namaLengkap || att.staffNama;
      const jabatan = st?.jabatan || 'Pegawai';
      const foto = st?.fotoProfilUrl;

      if (att.jamCheckIn) {
        const ts = parseTimestampToJakarta(undefined, att.tanggal, att.jamCheckIn);
        list.push({
          id: `att_in_${att.id}`,
          staffId: att.staffId,
          staffNama: nama,
          staffJabatan: jabatan,
          fotoProfilUrl: foto,
          category: 'absensi',
          actionTitle: 'cek in',
          detailText: `${att.lokasiMasukNama || 'Lokasi absensi'}${
            att.jarakMasukMeter ? ` (${att.jarakMasukMeter}m)` : ''
          }${att.materiPengajaran ? ` · Materi: ${att.materiPengajaran}` : ''}`,
          extraWarning: att.suspiciousFlag ? att.suspiciousReason : undefined,
          badgeLabel: att.statusMasuk || 'Check In',
          badgeStyle: getStatusBadgeClass(att.statusMasuk || 'Tepat Waktu'),
          isoDate: att.tanggal,
          timeLabel: att.jamCheckIn,
          sortKey: ts.sortKey,
          iconKind: 'checkin',
        });
      }

      if (att.jamCheckOut) {
        const ts = parseTimestampToJakarta(undefined, att.tanggal, att.jamCheckOut);
        list.push({
          id: `att_out_${att.id}`,
          staffId: att.staffId,
          staffNama: nama,
          staffJabatan: jabatan,
          fotoProfilUrl: foto,
          category: 'absensi',
          actionTitle: 'cek out',
          detailText: `${att.lokasiPulangNama || att.lokasiMasukNama || 'Lokasi absensi'}${
            att.jarakPulangMeter ? ` (${att.jarakPulangMeter}m)` : ''
          }`,
          badgeLabel: att.statusPulang || 'Sudah Check Out',
          badgeStyle: getStatusBadgeClass(att.statusPulang || 'Sudah Check Out'),
          isoDate: att.tanggal,
          timeLabel: att.jamCheckOut,
          sortKey: ts.sortKey,
          iconKind: 'checkout',
        });
      }
    }

    // 2. Pengajuan Izin Tidak Masuk
    for (const iz of izinList) {
      const st = staffById.get(iz.staffId);
      const nama = st?.namaLengkap || iz.nama;
      const jabatan = st?.jabatan || 'Pegawai';
      const foto = st?.fotoProfilUrl;
      const isPending = iz.status === 'MENUNGGU';
      const ts = parseTimestampToJakarta(iz.createdAt, iz.tanggal, '07:00');

      list.push({
        id: `izin_req_${iz.id}`,
        staffId: iz.staffId,
        staffNama: nama,
        staffJabatan: jabatan,
        fotoProfilUrl: foto,
        category: 'perizinan',
        actionTitle: 'pengajuan izin',
        detailText: `${iz.jenisIzin} tanggal ${formatTanggalID(iz.tanggal)} · "${iz.alasan}" · Pengganti: ${
          iz.penggantiNama || '-'
        }`,
        badgeLabel: isPending ? 'MENUNGGU ACC ADMIN' : `IZIN ${iz.status}`,
        badgeStyle: getStatusBadgeClass(iz.status),
        isoDate: ts.isoDate,
        timeLabel: ts.timeLabel,
        sortKey: ts.sortKey,
        iconKind: 'izin',
        pendingIzin: isPending ? iz : undefined,
      });

      if (!isPending && iz.reviewedAt) {
        const revTs = parseTimestampToJakarta(iz.reviewedAt, iz.tanggal, '08:00');
        list.push({
          id: `izin_rev_${iz.id}`,
          staffId: iz.staffId,
          staffNama: nama,
          staffJabatan: jabatan,
          fotoProfilUrl: foto,
          category: 'perizinan',
          actionTitle: iz.status === 'DISETUJUI' ? 'izin disetujui admin' : 'izin ditolak admin',
          detailText: `${iz.jenisIzin} (${formatTanggalID(iz.tanggal)})${
            iz.catatanAdmin ? ` · Catatan: ${iz.catatanAdmin}` : ''
          }`,
          badgeLabel: iz.status,
          badgeStyle: getStatusBadgeClass(iz.status),
          isoDate: revTs.isoDate,
          timeLabel: revTs.timeLabel,
          sortKey: revTs.sortKey,
          iconKind: 'izin',
        });
      }
    }

    // 3. Pengajuan Cuti (Tahap 1 Kepala Unit -> Tahap 2 Admin)
    for (const ct of cutiList) {
      const st = staffById.get(ct.staffId);
      const nama = st?.namaLengkap || ct.nama;
      const jabatan = st?.jabatan || 'Pegawai';
      const foto = st?.fotoProfilUrl;
      const waitingAdmin = ct.statusKepalaUnit === 'DISETUJUI' && ct.statusAdmin === 'MENUNGGU';
      const ts = parseTimestampToJakarta(ct.createdAt, ct.tanggalMulai, '07:00');

      list.push({
        id: `cuti_req_${ct.id}`,
        staffId: ct.staffId,
        staffNama: nama,
        staffJabatan: jabatan,
        fotoProfilUrl: foto,
        category: 'perizinan',
        actionTitle: 'pengajuan cuti',
        detailText: `${ct.jenisCuti} (${ct.jumlahHari} hari: ${formatTanggalID(ct.tanggalMulai)} s/d ${formatTanggalID(
          ct.tanggalBerakhir
        )}) · Kepala Unit: ${ct.statusKepalaUnit} · Admin: ${ct.statusAdmin}`,
        badgeLabel: waitingAdmin
          ? 'MENUNGGU ACC ADMIN'
          : ct.statusAkhir === 'MENUNGGU'
            ? 'MENUNGGU KEPALA UNIT'
            : `CUTI ${ct.statusAkhir}`,
        badgeStyle: getStatusBadgeClass(waitingAdmin ? 'MENUNGGU' : ct.statusAkhir),
        isoDate: ts.isoDate,
        timeLabel: ts.timeLabel,
        sortKey: ts.sortKey,
        iconKind: 'cuti',
        pendingCuti: waitingAdmin && !ct.kepalaUnitReviewedAt ? ct : undefined,
      });

      if (ct.kepalaUnitReviewedAt && ct.statusKepalaUnit !== 'MENUNGGU') {
        const kuTs = parseTimestampToJakarta(ct.kepalaUnitReviewedAt, ct.tanggalMulai, '08:00');
        list.push({
          id: `cuti_ku_${ct.id}`,
          staffId: ct.staffId,
          staffNama: nama,
          staffJabatan: jabatan,
          fotoProfilUrl: foto,
          category: 'perizinan',
          actionTitle:
            ct.statusKepalaUnit === 'DISETUJUI'
              ? 'cuti disetujui kepala unit'
              : 'cuti ditolak kepala unit',
          detailText: `${ct.jenisCuti} (${formatTanggalID(ct.tanggalMulai)} s/d ${formatTanggalID(
            ct.tanggalBerakhir
          )}) · oleh ${ct.kepalaUnitNama}`,
          badgeLabel: waitingAdmin ? 'MENUNGGU ACC ADMIN' : `TAHAP 1: ${ct.statusKepalaUnit}`,
          badgeStyle: getStatusBadgeClass(waitingAdmin ? 'MENUNGGU' : ct.statusKepalaUnit),
          isoDate: kuTs.isoDate,
          timeLabel: kuTs.timeLabel,
          sortKey: kuTs.sortKey,
          iconKind: 'cuti',
          pendingCuti: waitingAdmin ? ct : undefined,
        });
      }

      if (ct.adminReviewedAt && ct.statusAdmin !== 'MENUNGGU') {
        const admTs = parseTimestampToJakarta(ct.adminReviewedAt, ct.tanggalMulai, '09:00');
        list.push({
          id: `cuti_adm_${ct.id}`,
          staffId: ct.staffId,
          staffNama: nama,
          staffJabatan: jabatan,
          fotoProfilUrl: foto,
          category: 'perizinan',
          actionTitle:
            ct.statusAdmin === 'DISETUJUI' ? 'cuti disetujui admin' : 'cuti ditolak admin',
          detailText: `${ct.jenisCuti} (${formatTanggalID(ct.tanggalMulai)} s/d ${formatTanggalID(
            ct.tanggalBerakhir
          )})${ct.catatanAdmin ? ` · Catatan: ${ct.catatanAdmin}` : ''}`,
          badgeLabel: ct.statusAkhir,
          badgeStyle: getStatusBadgeClass(ct.statusAkhir),
          isoDate: admTs.isoDate,
          timeLabel: admTs.timeLabel,
          sortKey: admTs.sortKey,
          iconKind: 'cuti',
        });
      }
    }

    // 4. TTD / Izin Kegiatan
    for (const actAction of activityActions) {
      const st = staffById.get(actAction.staffId);
      const nama = st?.namaLengkap || actAction.nama;
      const jabatan = st?.jabatan || 'Pegawai';
      const foto = st?.fotoProfilUrl;
      const act = activityById.get(actAction.activityId);
      const actName = act?.namaKegiatan || 'Kegiatan Sekolah';
      const ts = parseTimestampToJakarta(actAction.actedAt || actAction.createdAt, act?.tanggal, '08:00');

      list.push({
        id: `act_action_${actAction.id}`,
        staffId: actAction.staffId,
        staffNama: nama,
        staffJabatan: jabatan,
        fotoProfilUrl: foto,
        category: 'ttd',
        actionTitle: actAction.tipeAksi === 'TTD' ? 'sudah ttd kegiatan' : 'izin tidak ikut kegiatan',
        detailText: `${actName}${act?.lokasi ? ` · ${act.lokasi}` : ''}${
          actAction.alasanIzin ? ` · Alasan: ${actAction.alasanIzin}` : ''
        }`,
        badgeLabel: actAction.tipeAksi === 'TTD' ? 'TTD KEGIATAN' : 'IZIN KEGIATAN',
        badgeStyle:
          actAction.tipeAksi === 'TTD'
            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
            : 'bg-blue-50 text-blue-700 border border-blue-200',
        isoDate: ts.isoDate,
        timeLabel: ts.timeLabel,
        sortKey: ts.sortKey,
        iconKind: 'ttd_kegiatan',
      });
    }

    // 5. TTD Mukafaah / Slip Gaji
    const seenPayrollIds = new Set<string>();
    for (const sig of signatures) {
      seenPayrollIds.add(sig.payrollId);
      const st = staffById.get(sig.staffId);
      const nama = st?.namaLengkap || sig.nama;
      const jabatan = st?.jabatan || 'Pegawai';
      const foto = st?.fotoProfilUrl;
      const ts = parseTimestampToJakarta(sig.signedAt || sig.createdAt, todayIso, '09:00');

      list.push({
        id: `sig_pay_${sig.id}`,
        staffId: sig.staffId,
        staffNama: nama,
        staffJabatan: jabatan,
        fotoProfilUrl: foto,
        category: 'ttd',
        actionTitle: 'sudah ttd mukafaah',
        detailText: `${sig.periodeLabel} · Nominal ${formatRupiah(sig.totalMukafaah)}`,
        badgeLabel: 'TTD MUKAFAAH',
        badgeStyle: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
        isoDate: ts.isoDate,
        timeLabel: ts.timeLabel,
        sortKey: ts.sortKey,
        iconKind: 'ttd_mukafaah',
      });
    }

    for (const p of payrollList) {
      if (!p.isSigned || seenPayrollIds.has(p.id)) continue;
      const st = staffById.get(p.staffId);
      const nama = st?.namaLengkap || p.nama;
      const jabatan = st?.jabatan || p.jabatan || 'Pegawai';
      const foto = st?.fotoProfilUrl;
      const ts = parseTimestampToJakarta(p.signedAt || p.updatedAt, todayIso, '09:00');

      list.push({
        id: `pay_signed_${p.id}`,
        staffId: p.staffId,
        staffNama: nama,
        staffJabatan: jabatan,
        fotoProfilUrl: foto,
        category: 'ttd',
        actionTitle: 'sudah ttd mukafaah',
        detailText: `${p.periodeLabel} · Nominal ${formatRupiah(p.totalMukafaah)}`,
        badgeLabel: 'TTD MUKAFAAH',
        badgeStyle: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
        isoDate: ts.isoDate,
        timeLabel: ts.timeLabel,
        sortKey: ts.sortKey,
        iconKind: 'ttd_mukafaah',
      });
    }

    // 6. Jurnal Mengajar
    for (const jrn of journals) {
      const st = staffById.get(jrn.staffId);
      const nama = st?.namaLengkap || jrn.namaPengajar;
      const jabatan = st?.jabatan || 'Pengajar';
      const foto = st?.fotoProfilUrl;
      const ts = parseTimestampToJakarta(jrn.createdAt, jrn.tanggalMengajar, '10:00');

      list.push({
        id: `jrn_${jrn.id}`,
        staffId: jrn.staffId,
        staffNama: nama,
        staffJabatan: jabatan,
        fotoProfilUrl: foto,
        category: 'jurnal',
        actionTitle: 'mengisi jurnal mengajar',
        detailText: `${jrn.mataPelajaran} (Jam ke-${jrn.jamMulai} s/d ${jrn.jamSelesai}) · ${jrn.materiPelajaran}`,
        badgeLabel: 'JURNAL MENGAJAR',
        badgeStyle: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
        isoDate: jrn.tanggalMengajar || ts.isoDate,
        timeLabel: ts.timeLabel,
        sortKey: ts.sortKey,
        iconKind: 'jurnal',
      });
    }

    return list.sort((a, b) => b.sortKey - a.sortKey);
  }, [
    attendanceList,
    izinList,
    cutiList,
    activityActions,
    activities,
    signatures,
    payrollList,
    journals,
    staffById,
    activityById,
    todayIso,
  ]);

  const todayStats = useMemo(() => {
    const checkInToday = allEvents.filter((e) => e.isoDate === todayIso && e.iconKind === 'checkin').length;
    const checkOutToday = allEvents.filter((e) => e.isoDate === todayIso && e.iconKind === 'checkout').length;
    const pendingAdminCount = allEvents.filter((e) => Boolean(e.pendingIzin || e.pendingCuti)).length;
    const ttdAndJurnalToday = allEvents.filter(
      (e) => e.isoDate === todayIso && (e.category === 'ttd' || e.category === 'jurnal')
    ).length;
    return { checkInToday, checkOutToday, pendingAdminCount, ttdAndJurnalToday };
  }, [allEvents, todayIso]);

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEvents.filter((ev) => {
      if (category === 'pending') {
        if (!ev.pendingIzin && !ev.pendingCuti) return false;
      } else {
        if (range === 'today' && ev.isoDate !== todayIso) return false;
        if (range === '7days' && ev.isoDate < sevenDaysAgoIso) return false;
        if (category !== 'ALL' && ev.category !== category) return false;
      }
      if (q) {
        const hay = `${ev.staffNama} ${ev.staffJabatan} ${ev.actionTitle} ${ev.detailText} ${ev.badgeLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allEvents, category, range, search, todayIso, sevenDaysAgoIso]);

  const groupedByDate = useMemo(() => {
    const groups: Array<{ isoDate: string; items: ActivityFeedItem[] }> = [];
    for (const item of filteredEvents) {
      const last = groups[groups.length - 1];
      if (!last || last.isoDate !== item.isoDate) {
        groups.push({ isoDate: item.isoDate, items: [item] });
      } else {
        last.items.push(item);
      }
    }
    return groups;
  }, [filteredEvents]);

  const renderEventIcon = (kind: ActivityFeedItem['iconKind']) => {
    switch (kind) {
      case 'checkin':
        return (
          <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <LogIn className="w-3.5 h-3.5" />
          </span>
        );
      case 'checkout':
        return (
          <span className="w-7 h-7 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0">
            <LogOut className="w-3.5 h-3.5" />
          </span>
        );
      case 'izin':
        return (
          <span className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
            <FileText className="w-3.5 h-3.5" />
          </span>
        );
      case 'cuti':
        return (
          <span className="w-7 h-7 rounded-lg bg-blue-100 text-[#093275] flex items-center justify-center shrink-0">
            <CalendarCheck className="w-3.5 h-3.5" />
          </span>
        );
      case 'ttd_kegiatan':
        return (
          <span className="w-7 h-7 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
            <FileCheck2 className="w-3.5 h-3.5" />
          </span>
        );
      case 'ttd_mukafaah':
        return (
          <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <PenTool className="w-3.5 h-3.5" />
          </span>
        );
      case 'jurnal':
        return (
          <span className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
            <BookOpen className="w-3.5 h-3.5" />
          </span>
        );
    }
  };

  const handleReviewIzin = async (iz: IzinRequest, decision: 'DISETUJUI' | 'DITOLAK') => {
    setBusyId(iz.id);
    try {
      await reviewIzinRequest(iz.id, decision, noteMap[iz.id] || '');
      onFeedback('ok', `Pengajuan izin ${iz.nama} ${decision === 'DISETUJUI' ? 'disetujui' : 'ditolak'}.`);
      await onRefresh();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal memproses pengajuan izin.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewCuti = async (ct: CutiRequest, decision: 'DISETUJUI' | 'DITOLAK') => {
    setBusyId(ct.id);
    try {
      await reviewCutiStage1Admin(ct.id, decision, noteMap[ct.id] || '');
      onFeedback(
        'ok',
        `Pengajuan cuti ${ct.nama} ${decision === 'DISETUJUI' ? 'disetujui (Tahap 2 selesai)' : 'ditolak'}.`
      );
      await onRefresh();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal memproses pengajuan cuti.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F2937]">Status Harian — Log Aktivitas Pegawai</h2>
          <p className="text-xs text-[#6B7280]">
            Linimasa real-time check in, check out, pengajuan izin/cuti, TTD kegiatan, TTD mukafaah, dan jurnal mengajar ·{' '}
            {now.formattedDate}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0A3A82] text-white text-xs font-semibold hover:bg-[#062454] self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Log
        </button>
      </div>

      {/* Quick Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <button
          type="button"
          onClick={() => {
            setRange('today');
            setCategory('absensi');
          }}
          className="bg-white rounded-2xl border border-slate-200 p-3.5 text-left hover:border-emerald-400 transition-colors shadow-sm"
        >
          <span className="text-[11px] text-[#6B7280] block">Check In Hari Ini</span>
          <strong className="text-xl font-extrabold text-emerald-700 font-mono-tabular">
            {todayStats.checkInToday}
          </strong>
        </button>

        <button
          type="button"
          onClick={() => {
            setRange('today');
            setCategory('absensi');
          }}
          className="bg-white rounded-2xl border border-slate-200 p-3.5 text-left hover:border-[#0A3A82] transition-colors shadow-sm"
        >
          <span className="text-[11px] text-[#6B7280] block">Sudah Check Out Hari Ini</span>
          <strong className="text-xl font-extrabold text-[#0A3A82] font-mono-tabular">
            {todayStats.checkOutToday}
          </strong>
        </button>

        <button
          type="button"
          onClick={() => setCategory('pending')}
          className={`rounded-2xl border p-3.5 text-left transition-colors shadow-sm ${
            todayStats.pendingAdminCount > 0
              ? 'bg-amber-50 border-amber-300 hover:border-amber-500'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <span className="text-[11px] text-amber-800 block font-semibold">Perlu Persetujuan Admin</span>
          <strong className="text-xl font-extrabold text-amber-900 font-mono-tabular">
            {todayStats.pendingAdminCount}
          </strong>
        </button>

        <button
          type="button"
          onClick={() => {
            setRange('today');
            setCategory('ttd');
          }}
          className="bg-white rounded-2xl border border-slate-200 p-3.5 text-left hover:border-[#0A3A82] transition-colors shadow-sm"
        >
          <span className="text-[11px] text-[#6B7280] block">TTD &amp; Jurnal Hari Ini</span>
          <strong className="text-xl font-extrabold text-[#1F2937] font-mono-tabular">
            {todayStats.ttdAndJurnalToday}
          </strong>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama pegawai, aktivitas (cek in, izin, ttd mukafaah)..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={range}
            onChange={(e) => setRange(e.target.value as FeedRange)}
            disabled={category === 'pending'}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white disabled:opacity-60"
          >
            <option value="today">Hari Ini ({now.formattedDate})</option>
            <option value="7days">7 Hari Terakhir</option>
            <option value="all">Semua Riwayat Log</option>
          </select>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as FeedCategory)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
          >
            <option value="ALL">Semua Aktivitas</option>
            <option value="absensi">Absensi (Cek In / Cek Out)</option>
            <option value="perizinan">Pengajuan Izin &amp; Cuti</option>
            <option value="ttd">TTD Kegiatan &amp; Mukafaah</option>
            <option value="jurnal">Jurnal Mengajar</option>
            <option value="pending">Perlu ACC Admin ({todayStats.pendingAdminCount})</option>
          </select>
        </div>
      </div>

      {/* Activity Feed List */}
      {groupedByDate.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 text-center text-xs text-[#6B7280]">
          Belum ada log aktivitas pegawai yang sesuai dengan filter yang dipilih.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map((group) => (
            <div key={group.isoDate} className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 flex items-center justify-between text-xs">
                <span className="font-bold text-[#093275] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  {group.isoDate === todayIso ? `Hari Ini · ${formatTanggalID(group.isoDate)}` : formatTanggalID(group.isoDate)}
                </span>
                <span className="text-[11px] font-semibold text-[#6B7280]">{group.items.length} aktivitas</span>
              </div>

              <div className="divide-y divide-slate-100">
                {group.items.map((ev) => (
                  <div key={ev.id} className="p-3.5 sm:px-4 hover:bg-slate-50/70 transition-colors space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="relative shrink-0">
                          <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden">
                            {sanitizeSafeUrl(ev.fotoProfilUrl) ? (
                              <img
                                src={sanitizeSafeUrl(ev.fotoProfilUrl)!}
                                alt={ev.staffNama}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <User className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                        </div>

                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {renderEventIcon(ev.iconKind)}
                            <p className="text-xs sm:text-[13px] text-[#1F2937] leading-snug">
                              <strong className="font-bold text-[#093275]">{ev.staffNama}</strong>{' '}
                              <span className="font-semibold text-[#111827]">{ev.actionTitle}</span>
                            </p>
                          </div>
                          <p className="text-[11px] text-[#6B7280] leading-relaxed pl-9">{ev.detailText}</p>
                          {ev.extraWarning && (
                            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 mt-1 ml-9 inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              {ev.extraWarning}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1 shrink-0 text-right">
                        <span className="text-[11px] font-bold font-mono-tabular text-[#1F2937]">
                          {ev.timeLabel} WIB
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                            ev.badgeStyle || getStatusBadgeClass(ev.badgeLabel)
                          }`}
                        >
                          {ev.badgeLabel}
                        </span>
                      </div>
                    </div>

                    {/* Inline Admin Approval for Pending Izin */}
                    {ev.pendingIzin && (
                      <div className="ml-0 sm:ml-13 p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row sm:items-center gap-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-900 shrink-0">
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          ACC Admin:
                        </div>
                        <input
                          type="text"
                          placeholder="Catatan admin (opsional)"
                          value={noteMap[ev.pendingIzin.id] || ''}
                          onChange={(e) =>
                            setNoteMap((p) => ({ ...p, [ev.pendingIzin!.id]: e.target.value }))
                          }
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs"
                        />
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyId === ev.pendingIzin.id}
                            onClick={() => void handleReviewIzin(ev.pendingIzin!, 'DITOLAK')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Tolak
                          </button>
                          <button
                            type="button"
                            disabled={busyId === ev.pendingIzin.id}
                            onClick={() => void handleReviewIzin(ev.pendingIzin!, 'DISETUJUI')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Setujui
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Inline Admin Approval for Stage 2 Cuti */}
                    {ev.pendingCuti && (
                      <div className="ml-0 sm:ml-13 p-2.5 rounded-xl bg-blue-50/80 border border-blue-200 flex flex-col sm:flex-row sm:items-center gap-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#093275] shrink-0">
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          ACC Tahap 2 (Admin):
                        </div>
                        <input
                          type="text"
                          placeholder="Catatan admin (opsional)"
                          value={noteMap[ev.pendingCuti.id] || ''}
                          onChange={(e) =>
                            setNoteMap((p) => ({ ...p, [ev.pendingCuti!.id]: e.target.value }))
                          }
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-blue-300 bg-white text-xs"
                        />
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyId === ev.pendingCuti.id}
                            onClick={() => void handleReviewCuti(ev.pendingCuti!, 'DITOLAK')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Tolak
                          </button>
                          <button
                            type="button"
                            disabled={busyId === ev.pendingCuti.id}
                            onClick={() => void handleReviewCuti(ev.pendingCuti!, 'DISETUJUI')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Setujui Tahap 2
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
