import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Copy,
  CreditCard,
  Download,
  FileSpreadsheet,
  Lock,
  RefreshCw,
  Save,
  Search,
  Send,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  getPayrollLocks,
  listResumeCorrections,
  savePayrollBatch,
  setPayrollLock,
} from '../../lib/apiService';
import { downloadCsvFile } from '../../lib/exportCsv';
import { downloadPayrollPembayaranPdf, downloadPayrollRecapPdf } from '../../lib/pdf';
import {
  computePayrollTotal,
  formatRupiah,
  formatTanggalID,
  getAcademicYearOptions,
  getAttendancePeriodDates,
  getCurrentAcademicYear,
  getCurrentAttendancePeriod,
  getEffectiveStatusMasuk,
  getJakartaDateParts,
  getStatusBadgeClass,
  NAMA_BULAN,
  sanitizeId,
} from '../../lib/utils';
import type {
  AttendanceRecord,
  PayrollRecord,
  ResumeCorrection,
  StaffProfile,
  TeachingJournal,
} from '../../types/app';

interface AdminPenggajianProps {
  schoolName: string;
  schoolLogoUrl?: string;
  staffList: StaffProfile[];
  attendanceList: AttendanceRecord[];
  payrollList: PayrollRecord[];
  journals: TeachingJournal[];
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

const NumInput: React.FC<{
  value: number;
  onChange: (val: number) => void;
  className?: string;
  title?: string;
}> = ({ value, onChange, className = '', title }) => (
  <input
    type="number"
    min={0}
    value={value === 0 ? '' : value}
    placeholder="0"
    title={title}
    onFocus={(e) => e.target.select()}
    onChange={(e) => {
      const raw = e.target.value;
      if (raw === '') {
        onChange(0);
        return;
      }
      const parsed = Number(raw);
      onChange(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
    }}
    className={className}
  />
);

function parseStartWorkMs(raw?: string): number {
  const s = String(raw || '').trim();
  if (!s) return Number.POSITIVE_INFINITY;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (isoMatch) {
    return Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  }
  const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dmyMatch) {
    return Date.UTC(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]));
  }
  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
}

export const AdminPenggajian: React.FC<AdminPenggajianProps> = ({
  schoolName,
  schoolLogoUrl,
  staffList,
  attendanceList,
  payrollList,
  journals,
  onRefresh,
  onFeedback,
}) => {
  const now = getJakartaDateParts();
  const defaultPeriod = useMemo(() => getCurrentAttendancePeriod(), []);
  const [bulan, setBulan] = useState(defaultPeriod.bulan);
  const [tahun, setTahun] = useState(defaultPeriod.tahun);
  const [tahunAjaran, setTahunAjaran] = useState(getCurrentAcademicYear());
  const [includeAdmin, setIncludeAdmin] = useState(true);
  const [drafts, setDrafts] = useState<PayrollRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [syncTick, setSyncTick] = useState(0);
  const [pembayaranMode, setPembayaranMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DRAFT' | 'DIPUBLIKASIKAN'>('ALL');
  const [jenisFilter, setJenisFilter] = useState('ALL');
  const [lockedKeys, setLockedKeys] = useState<string[]>([]);
  const [togglingLock, setTogglingLock] = useState(false);
  const [journalModalStaff, setJournalModalStaff] = useState<{
    nama: string;
    items: TeachingJournal[];
  } | null>(null);
  const [correctionsState, setCorrectionsState] = useState<{
    key: string;
    items: ResumeCorrection[];
  }>({ key: '', items: [] });
  const syncingRef = useRef(false);
  const pendingForceSyncRef = useRef(false);

  const periodKey = `${tahun}-${bulan}`;
  const isPeriodLocked = useMemo(() => lockedKeys.includes(periodKey), [lockedKeys, periodKey]);
  const periodDateList = useMemo(() => getAttendancePeriodDates(bulan, tahun), [bulan, tahun]);
  const periodDates = useMemo(() => new Set(periodDateList), [periodDateList]);
  const activeCorrections = useMemo(
    () => (correctionsState.key === periodKey ? correctionsState.items : []),
    [correctionsState, periodKey]
  );

  useEffect(() => {
    let cancelled = false;
    getPayrollLocks()
      .then((res) => {
        if (!cancelled) setLockedKeys(Array.isArray(res.lockedKeys) ? res.lockedKeys : []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    listResumeCorrections(bulan, tahun)
      .then((items) => {
        if (!cancelled) {
          setCorrectionsState({ key: periodKey, items });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCorrectionsState({ key: periodKey, items: [] });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [bulan, tahun, periodKey]);

  const buildRows = useCallback(
    (forceAutoSync: boolean, currentDrafts?: PayrollRecord[]): PayrollRecord[] => {
      const prevBulan = bulan === 1 ? 12 : bulan - 1;
      const prevTahun = bulan === 1 ? tahun - 1 : tahun;

      const eligibleStaff = staffList.filter(
        (s) => s.statusPegawai === 'Aktif' && (includeAdmin || s.role !== 'Admin')
      );

      return eligibleStaff.map((s) => {
        const existing = payrollList.find((p) => p.staffId === s.id && p.bulan === bulan && p.tahun === tahun);
        const prev = payrollList.find((p) => p.staffId === s.id && p.bulan === prevBulan && p.tahun === prevTahun);
        const currentRow = currentDrafts?.find((d) => d.staffId === s.id);

        // Hitung H & TW persis seperti Resume Absensi (termasuk koreksi terpisah Hadir & TW)
        let tw = 0;
        let t = 0;
        for (const d of periodDateList) {
          const att = attendanceList.find((x) => x.staffId === s.id && x.tanggal === d);
          if (att) {
            if (getEffectiveStatusMasuk(att, s.jadwalKerja) === 'Terlambat') t++;
            else tw++;
          }
        }
        const corr = activeCorrections.find((x) => x.staffId === s.id);
        const hCount = Math.max(0, tw + t + (corr?.hadirDelta || 0));
        const twCount = Math.max(0, tw + (corr?.hDelta || 0));

        // Hitung jumlah sesi freelance dari Jurnal Mengajar pada periode absensi
        const freelanceCount = journals.filter((j) => {
          const matchStaff = j.staffId === s.id || (Boolean(s.uid) && j.staffUid === s.uid);
          const tgl = String(j.tanggalMengajar || '').slice(0, 10);
          return matchStaff && periodDates.has(tgl);
        }).length;

        const autoPendidikan = s.pendidikanTerakhir || prev?.pendidikan || '';
        const autoJabatan = s.jabatan || prev?.jabatan || '';
        const autoGajiPokok = (s.gajiPokokDefault && s.gajiPokokDefault > 0 ? s.gajiPokokDefault : prev?.gajiPokok) || 0;
        const autoTarifKehadiran =
          (s.tarifKehadiranDefault && s.tarifKehadiranDefault > 0 ? s.tarifKehadiranDefault : prev?.tarifKehadiran) || 0;
        const autoTunjPendidikan =
          (s.tunjanganPendidikanDefault && s.tunjanganPendidikanDefault > 0
            ? s.tunjanganPendidikanDefault
            : prev?.tunjanganPendidikan) || 0;
        const autoTunjJabatan =
          (s.tunjanganJabatanDefault && s.tunjanganJabatanDefault > 0
            ? s.tunjanganJabatanDefault
            : prev?.tunjanganJabatan) || 0;
        const autoTarifFreelance =
          (s.tarifFreelanceDefault && s.tarifFreelanceDefault > 0 ? s.tarifFreelanceDefault : prev?.tarifFreelance) || 0;
        const autoTarifLembur =
          (s.tarifLemburDefault && s.tarifLemburDefault > 0 ? s.tarifLemburDefault : prev?.tarifLembur) || 0;
        const autoFasilitasNonTunai =
          (s.fasilitasNonTunaiDefault && s.fasilitasNonTunaiDefault > 0
            ? s.fasilitasNonTunaiDefault
            : prev?.fasilitasNonTunai) || 0;

        const isProtectedPublished = Boolean(
          existing && (existing.statusPayroll === 'DIPUBLIKASIKAN' || existing.isSigned)
        );
        if (existing && (!forceAutoSync || isProtectedPublished)) {
          const isDraft = existing.statusPayroll === 'DRAFT';
          const mergedH = isDraft && (existing.jumlahHadir ?? 0) === 0 && hCount > 0 ? hCount : existing.jumlahHadir ?? 0;
          const mergedTw =
            isDraft && (existing.jumlahTepatWaktu ?? 0) === 0 && twCount > 0 ? twCount : existing.jumlahTepatWaktu ?? 0;
          const mergedFreelance =
            isDraft && (existing.jumlahFreelance ?? 0) === 0 && freelanceCount > 0
              ? freelanceCount
              : existing.jumlahFreelance ?? 0;
          const mergedGajiPokok = isDraft ? existing.gajiPokok || autoGajiPokok : existing.gajiPokok;
          const mergedTarifKehadiran = isDraft ? existing.tarifKehadiran || autoTarifKehadiran : existing.tarifKehadiran;
          const mergedTunjPendidikan = isDraft ? existing.tunjanganPendidikan || autoTunjPendidikan : existing.tunjanganPendidikan;
          const mergedTunjJabatan = isDraft ? existing.tunjanganJabatan || autoTunjJabatan : existing.tunjanganJabatan;
          const mergedTarifFreelance = isDraft ? existing.tarifFreelance || autoTarifFreelance : existing.tarifFreelance;
          const mergedTarifLembur = isDraft ? existing.tarifLembur || autoTarifLembur : existing.tarifLembur;
          const mergedFasilitas = isDraft ? existing.fasilitasNonTunai || autoFasilitasNonTunai : existing.fasilitasNonTunai;

          const baseExisting: PayrollRecord = {
            ...existing,
            staffUid: s.uid || existing.staffUid || '',
            nama: s.namaLengkap || existing.nama,
            email: s.email || existing.email || '',
            pendidikan: existing.pendidikan || autoPendidikan,
            jabatan: existing.jabatan || autoJabatan,
            noRekening: s.noRekening || existing.noRekening || '',
            namaBank: s.namaBank || existing.namaBank || '',
            jumlahHadir: mergedH,
            jumlahTepatWaktu: mergedTw,
            gajiPokok: mergedGajiPokok,
            tarifKehadiran: mergedTarifKehadiran,
            tunjanganPendidikan: mergedTunjPendidikan,
            tunjanganJabatan: mergedTunjJabatan,
            tarifFreelance: mergedTarifFreelance,
            jumlahFreelance: mergedFreelance,
            tarifLembur: mergedTarifLembur,
            fasilitasNonTunai: mergedFasilitas,
          };

          if (isDraft) {
            const calc = computePayrollTotal({
              gajiPokok: baseExisting.gajiPokok,
              tarifKehadiran: baseExisting.tarifKehadiran,
              jumlahTepatWaktu: baseExisting.jumlahTepatWaktu || 0,
              tunjanganPendidikan: baseExisting.tunjanganPendidikan,
              tunjanganJabatan: baseExisting.tunjanganJabatan,
              tarifFreelance: baseExisting.tarifFreelance,
              jumlahFreelance: baseExisting.jumlahFreelance,
              kasbon: baseExisting.kasbon,
              tarifLembur: baseExisting.tarifLembur,
              jumlahLembur: baseExisting.jumlahLembur,
            });
            return { ...baseExisting, ...calc };
          }
          return baseExisting;
        }

        const sourceManual = currentRow || existing;
        const base: PayrollRecord = {
          id: existing?.id || sanitizeId(`${s.id}_${tahun}_${bulan}`),
          staffId: s.id,
          staffUid: s.uid || '',
          nama: s.namaLengkap,
          email: s.email,
          pendidikan: autoPendidikan,
          jabatan: autoJabatan,
          bulan,
          tahun,
          tahunAjaran,
          periodeLabel: `${NAMA_BULAN[bulan - 1]} ${tahun}`,
          waktuKerja: `${s.jenisPegawai}`,
          jumlahHadir: hCount,
          jumlahTepatWaktu: twCount,
          gajiPokok: autoGajiPokok,
          tarifKehadiran: autoTarifKehadiran,
          tunjanganKehadiran: 0,
          tunjanganPendidikan: autoTunjPendidikan,
          tunjanganJabatan: autoTunjJabatan,
          tarifFreelance: autoTarifFreelance,
          jumlahFreelance: freelanceCount,
          pengajarFreelance: 0,
          kasbon: sourceManual?.kasbon ?? 0,
          fasilitasNonTunai: autoFasilitasNonTunai,
          tarifLembur: sourceManual ? (sourceManual.tarifLembur ?? 0) : autoTarifLembur,
          jumlahLembur: sourceManual?.jumlahLembur ?? 0,
          lembur: 0,
          totalMukafaah: 0,
          noRekening: s.noRekening || '',
          namaBank: s.namaBank || '',
          statusPayroll: existing?.statusPayroll || 'DRAFT',
          publishedAt: existing?.publishedAt || '',
          isSigned: existing?.isSigned || false,
          signedAt: existing?.signedAt || '',
          signatureId: existing?.signatureId || '',
          createdBy: existing?.createdBy || '',
        };
        const calc = computePayrollTotal({
          gajiPokok: base.gajiPokok,
          tarifKehadiran: base.tarifKehadiran,
          jumlahTepatWaktu: base.jumlahTepatWaktu || 0,
          tunjanganPendidikan: base.tunjanganPendidikan,
          tunjanganJabatan: base.tunjanganJabatan,
          tarifFreelance: base.tarifFreelance,
          jumlahFreelance: base.jumlahFreelance,
          kasbon: base.kasbon,
          tarifLembur: base.tarifLembur,
          jumlahLembur: base.jumlahLembur,
        });
        return { ...base, ...calc };
      });
    },
    [
      bulan,
      tahun,
      tahunAjaran,
      includeAdmin,
      staffList,
      payrollList,
      attendanceList,
      journals,
      periodDateList,
      periodDates,
      activeCorrections,
    ]
  );

  // Build rows from saved period, or auto-populate H, TW (Resume Absensi), Freelance (Jurnal), GAPOK & defaults
  useEffect(() => {
    if (syncingRef.current) return;
    if (pendingForceSyncRef.current) {
      pendingForceSyncRef.current = false;
      setDrafts((prev) => buildRows(true, prev));
      return;
    }
    setDrafts(buildRows(false));
  }, [buildRows, syncTick]);

  const handleAutoSyncAll = async () => {
    if (isPeriodLocked) {
      onFeedback('err', 'Periode payroll ini sedang dikunci. Buka kunci terlebih dahulu sebelum menyinkronkan data.');
      return;
    }
    syncingRef.current = true;
    setSyncing(true);
    try {
      const [freshCorrections] = await Promise.all([
        listResumeCorrections(bulan, tahun),
        onRefresh(),
      ]);
      const skippedProtected = drafts.filter((r) => r.statusPayroll === 'DIPUBLIKASIKAN' || r.isSigned).length;
      syncingRef.current = false;
      pendingForceSyncRef.current = true;
      setCorrectionsState({ key: periodKey, items: freshCorrections });
      setSyncTick((n) => n + 1);
      setSyncing(false);
      onFeedback(
        'ok',
        `Data H & TW (acuan Resume Absensi), Jml Freelance (Jurnal Mengajar periode ${NAMA_BULAN[bulan - 1]} ${tahun}), Gaji Pokok, dan tunjangan default berhasil disinkronkan. Kolom Lembur (Tarif × Jml) tetap dipertahankan sebagai isian manual.${
          skippedProtected > 0 ? ` ${skippedProtected} baris yang sudah dipublikasikan/ditandatangani tetap dilindungi.` : ''
        }`
      );
    } catch (err) {
      syncingRef.current = false;
      pendingForceSyncRef.current = false;
      setSyncing(false);
      onFeedback(
        'err',
        err instanceof Error ? err.message : 'Gagal menarik data terbaru dari Resume Absensi dan Jurnal Mengajar.'
      );
    }
  };

  const handleToggleLock = async () => {
    setTogglingLock(true);
    try {
      const nextLocked = !isPeriodLocked;
      const res = await setPayrollLock(bulan, tahun, nextLocked);
      setLockedKeys(res.lockedKeys || []);
      onFeedback(
        'ok',
        nextLocked
          ? `Periode payroll ${NAMA_BULAN[bulan - 1]} ${tahun} berhasil dikunci.`
          : `Kunci periode payroll ${NAMA_BULAN[bulan - 1]} ${tahun} dibuka.`
      );
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal mengubah status kunci periode.');
    } finally {
      setTogglingLock(false);
    }
  };

  const handleCopyFromPrevMonth = () => {
    if (isPeriodLocked) {
      onFeedback('err', 'Periode sedang dikunci. Buka kunci terlebih dahulu.');
      return;
    }
    const prevBulan = bulan === 1 ? 12 : bulan - 1;
    const prevTahun = bulan === 1 ? tahun - 1 : tahun;
    let copied = 0;
    let skipped = 0;
    setDrafts((prev) =>
      prev.map((row) => {
        if (row.statusPayroll === 'DIPUBLIKASIKAN' || row.isSigned) {
          skipped++;
          return row;
        }
        const prevRec = payrollList.find(
          (p) => p.staffId === row.staffId && p.bulan === prevBulan && p.tahun === prevTahun
        );
        if (!prevRec) return row;
        copied++;
        const updated: PayrollRecord = {
          ...row,
          pendidikan: prevRec.pendidikan || row.pendidikan,
          jabatan: prevRec.jabatan || row.jabatan,
          gajiPokok: prevRec.gajiPokok ?? row.gajiPokok,
          tarifKehadiran: prevRec.tarifKehadiran ?? row.tarifKehadiran,
          tunjanganPendidikan: prevRec.tunjanganPendidikan ?? row.tunjanganPendidikan,
          tunjanganJabatan: prevRec.tunjanganJabatan ?? row.tunjanganJabatan,
          tarifFreelance: prevRec.tarifFreelance ?? row.tarifFreelance,
          fasilitasNonTunai: prevRec.fasilitasNonTunai ?? row.fasilitasNonTunai,
        };
        const calc = computePayrollTotal({
          gajiPokok: updated.gajiPokok,
          tarifKehadiran: updated.tarifKehadiran,
          jumlahTepatWaktu: updated.jumlahTepatWaktu || 0,
          tunjanganPendidikan: updated.tunjanganPendidikan,
          tunjanganJabatan: updated.tunjanganJabatan,
          tarifFreelance: updated.tarifFreelance,
          jumlahFreelance: updated.jumlahFreelance,
          kasbon: updated.kasbon,
          tarifLembur: updated.tarifLembur,
          jumlahLembur: updated.jumlahLembur,
        });
        return { ...updated, ...calc };
      })
    );
    if (copied === 0) {
      onFeedback('err', `Tidak ada data payroll bulan ${NAMA_BULAN[prevBulan - 1]} ${prevTahun} untuk disalin.`);
    } else {
      onFeedback(
        'ok',
        `Tarif & tunjangan dari ${NAMA_BULAN[prevBulan - 1]} ${prevTahun} disalin ke ${copied} pegawai draft${
          skipped > 0 ? ` (${skipped} baris dipublikasikan dilewati)` : ''
        }. Lembur tetap manual.`
      );
    }
  };

  const getJournalsForStaff = useCallback(
    (staffId: string, staffUid?: string) =>
      journals
        .filter((j) => {
          const matchStaff = j.staffId === staffId || (Boolean(staffUid) && j.staffUid === staffUid);
          const tgl = String(j.tanggalMengajar || '').slice(0, 10);
          return matchStaff && periodDates.has(tgl);
        })
        .sort((a, b) => String(b.tanggalMengajar || '').localeCompare(String(a.tanggalMengajar || ''))),
    [journals, periodDates]
  );

  const filteredDrafts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return drafts.filter((r) => {
      if (statusFilter !== 'ALL' && r.statusPayroll !== statusFilter) return false;
      if (jenisFilter !== 'ALL' && r.waktuKerja !== jenisFilter) return false;
      if (q) {
        const hay = `${r.nama} ${r.email} ${r.jabatan}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [drafts, searchQuery, statusFilter, jenisFilter]);

  const staffById = useMemo(() => {
    const map = new Map<string, StaffProfile>();
    for (const s of staffList) {
      map.set(s.id, s);
    }
    return map;
  }, [staffList]);

  const pembayaranDrafts = useMemo(() => {
    return [...filteredDrafts].sort((a, b) => {
      const staffA = staffById.get(a.staffId);
      const staffB = staffById.get(b.staffId);
      const jenisA = String(staffA?.jenisPegawai || a.waktuKerja || '').toLowerCase();
      const jenisB = String(staffB?.jenisPegawai || b.waktuKerja || '').toLowerCase();
      const isFreelanceA = jenisA.includes('freelance') ? 1 : 0;
      const isFreelanceB = jenisB.includes('freelance') ? 1 : 0;
      if (isFreelanceA !== isFreelanceB) return isFreelanceA - isFreelanceB;

      const startA = parseStartWorkMs(staffA?.tanggalMulaiBekerja);
      const startB = parseStartWorkMs(staffB?.tanggalMulaiBekerja);
      if (startA !== startB) return startA - startB;

      return String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
    });
  }, [filteredDrafts, staffById]);

  const handleExportCsv = () => {
    if (pembayaranMode) {
      downloadCsvFile(
        `pembayaran_payroll_${tahun}_${String(bulan).padStart(2, '0')}.csv`,
        ['Periode', 'Nama', 'Email', 'H', 'TW', 'Total Gaji', 'Bank', 'No Rekening', 'Status'],
        pembayaranDrafts.map((r) => [
          r.periodeLabel,
          r.nama,
          r.email || '',
          r.jumlahHadir ?? 0,
          r.jumlahTepatWaktu ?? 0,
          r.totalMukafaah,
          r.namaBank || '',
          r.noRekening || '',
          r.statusPayroll,
        ])
      );
    } else {
      downloadCsvFile(
        `rekap_payroll_${tahun}_${String(bulan).padStart(2, '0')}.csv`,
        [
          'No', 'Periode', 'Nama', 'Email', 'Waktu Kerja', 'H', 'TW', 'Pendidikan', 'Jabatan',
          'Gaji Pokok', 'Tarif Kehadiran', 'Tunj Kehadiran', 'Tunj Pendidikan', 'Tunj Jabatan',
          'Tarif Freelance', 'Jml Freelance', 'Nominal Freelance', 'Kasbon', 'Fasilitas Non Tunai',
          'Tarif Lembur', 'Jml Lembur', 'Nominal Lembur', 'Total Mukafaah', 'Bank', 'No Rekening', 'Status',
        ],
        filteredDrafts.map((r, idx) => [
          idx + 1,
          r.periodeLabel,
          r.nama,
          r.email || '',
          r.waktuKerja,
          r.jumlahHadir ?? 0,
          r.jumlahTepatWaktu ?? 0,
          r.pendidikan || '',
          r.jabatan || '',
          r.gajiPokok,
          r.tarifKehadiran,
          r.tunjanganKehadiran,
          r.tunjanganPendidikan,
          r.tunjanganJabatan,
          r.tarifFreelance,
          r.jumlahFreelance,
          r.pengajarFreelance,
          r.kasbon,
          r.fasilitasNonTunai,
          r.tarifLembur,
          r.jumlahLembur,
          r.lembur,
          r.totalMukafaah,
          r.namaBank || '',
          r.noRekening || '',
          r.statusPayroll,
        ])
      );
    }
  };

  const summaryTotals = useMemo(() => {
    return filteredDrafts.reduce(
      (acc, r) => ({
        totalPegawai: acc.totalPegawai + 1,
        publishedCount: acc.publishedCount + (r.statusPayroll === 'DIPUBLIKASIKAN' ? 1 : 0),
        totalH: acc.totalH + (Number(r.jumlahHadir) || 0),
        totalTw: acc.totalTw + (Number(r.jumlahTepatWaktu) || 0),
        totalGajiPokok: acc.totalGajiPokok + (Number(r.gajiPokok) || 0),
        totalTunjKehadiran: acc.totalTunjKehadiran + (Number(r.tunjanganKehadiran) || 0),
        totalTunjPendidikan: acc.totalTunjPendidikan + (Number(r.tunjanganPendidikan) || 0),
        totalTunjJabatan: acc.totalTunjJabatan + (Number(r.tunjanganJabatan) || 0),
        totalFreelance: acc.totalFreelance + (Number(r.pengajarFreelance) || 0),
        totalKasbon: acc.totalKasbon + (Number(r.kasbon) || 0),
        totalFasilitasNonTunai: acc.totalFasilitasNonTunai + (Number(r.fasilitasNonTunai) || 0),
        totalLembur: acc.totalLembur + (Number(r.lembur) || 0),
        totalMukafaah: acc.totalMukafaah + (Number(r.totalMukafaah) || 0),
      }),
      {
        totalPegawai: 0,
        publishedCount: 0,
        totalH: 0,
        totalTw: 0,
        totalGajiPokok: 0,
        totalTunjKehadiran: 0,
        totalTunjPendidikan: 0,
        totalTunjJabatan: 0,
        totalFreelance: 0,
        totalKasbon: 0,
        totalFasilitasNonTunai: 0,
        totalLembur: 0,
        totalMukafaah: 0,
      }
    );
  }, [filteredDrafts]);

  const updateRowField = (staffId: string, field: keyof PayrollRecord, value: number) => {
    setDrafts((prev) =>
      prev.map((row) => {
        if (row.staffId !== staffId) return row;
        const updated = { ...row, [field]: Number.isFinite(value) ? value : 0 };
        const calc = computePayrollTotal({
          gajiPokok: updated.gajiPokok,
          tarifKehadiran: updated.tarifKehadiran,
          jumlahTepatWaktu: updated.jumlahTepatWaktu || 0,
          tunjanganPendidikan: updated.tunjanganPendidikan,
          tunjanganJabatan: updated.tunjanganJabatan,
          tarifFreelance: updated.tarifFreelance,
          jumlahFreelance: updated.jumlahFreelance,
          kasbon: updated.kasbon,
          tarifLembur: updated.tarifLembur,
          jumlahLembur: updated.jumlahLembur,
        });
        return { ...updated, ...calc };
      })
    );
  };

  const updateRowTextField = (staffId: string, field: 'pendidikan' | 'jabatan', value: string) => {
    setDrafts((prev) =>
      prev.map((row) => (row.staffId === staffId ? { ...row, [field]: value } : row))
    );
  };

  const handleSave = async (publish: boolean) => {
    if (drafts.length === 0) {
      onFeedback('err', 'Tidak ada data pegawai aktif untuk disimpan.');
      return;
    }
    setSaving(true);
    try {
      await savePayrollBatch(
        drafts.map((d) => ({ ...d, tahunAjaran })),
        publish
      );
      await onRefresh();
      onFeedback(
        'ok',
        publish
          ? `Payroll ${NAMA_BULAN[bulan - 1]} ${tahun} berhasil dipublikasikan ke akun pegawai!`
          : `Draft payroll ${NAMA_BULAN[bulan - 1]} ${tahun} berhasil disimpan.`
      );
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan payroll.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F2937]">Penggajian Pegawai (Mukafaah)</h2>
          <p className="text-xs text-[#6B7280]">
            Periode {NAMA_BULAN[bulan - 1]} {tahun} · Fasilitas Non Tunai dicatat terpisah dari Total Mukafaah
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-[#1F2937] cursor-pointer">
            <input
              type="checkbox"
              checked={includeAdmin}
              onChange={(e) => setIncludeAdmin(e.target.checked)}
            />
            <Users className="w-3.5 h-3.5 text-[#093275]" />
            Sertakan Admin
          </label>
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
          <button
            type="button"
            disabled={saving || syncing || isPeriodLocked || drafts.length === 0}
            onClick={handleCopyFromPrevMonth}
            title="Salin Gaji Pokok, tarif & tunjangan dari bulan sebelumnya ke baris draft"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-[#1F2937] text-xs font-semibold hover:bg-slate-100 disabled:opacity-50"
          >
            <Copy className="w-3.5 h-3.5 text-[#093275]" />
            Salin Bulan Lalu
          </button>
          <button
            type="button"
            disabled={saving || syncing || isPeriodLocked || drafts.length === 0}
            onClick={() => void handleAutoSyncAll()}
            title="Tarik ulang H & TW (acuan Resume Absensi), Jml Freelance (Jurnal Mengajar periode absensi), & default. Baris Dipublikasikan & Lembur (Tarif × Jml) tetap terlindungi."
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-[#1F2937] text-xs font-bold hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#093275] ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Menyinkronkan...' : 'Ambil Data Otomatis'}
          </button>
          <button
            type="button"
            disabled={saving || isPeriodLocked || drafts.length === 0}
            onClick={() => handleSave(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#093275] text-[#093275] text-xs font-bold hover:bg-blue-50 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            Simpan
          </button>
          <button
            type="button"
            disabled={saving || isPeriodLocked || drafts.length === 0}
            onClick={() => handleSave(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#093275] text-white text-xs font-bold hover:bg-[#062152] disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            Payroll (Publikasikan)
          </button>
          <button
            type="button"
            disabled={togglingLock}
            onClick={() => void handleToggleLock()}
            title={isPeriodLocked ? 'Buka kunci agar periode ini bisa diedit kembali' : 'Kunci periode ini agar tidak berubah tidak sengaja'}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 ${
              isPeriodLocked
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'border border-slate-300 bg-white text-[#1F2937] hover:bg-slate-50'
            }`}
          >
            {isPeriodLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            {isPeriodLocked ? 'Buka Kunci' : 'Kunci Periode'}
          </button>
          <button
            type="button"
            disabled={drafts.length === 0}
            onClick={() => setPembayaranMode((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 ${
              pembayaranMode
                ? 'bg-amber-500 text-white hover:bg-amber-600 shadow-sm'
                : 'border border-amber-500 text-amber-700 bg-amber-50 hover:bg-amber-100'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            Pembayaran
          </button>
          <button
            type="button"
            disabled={filteredDrafts.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-bold hover:bg-emerald-100 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            disabled={filteredDrafts.length === 0 || downloadingPdf}
            onClick={async () => {
              setDownloadingPdf(true);
              try {
                if (pembayaranMode) {
                  await downloadPayrollPembayaranPdf(schoolName, bulan, tahun, pembayaranDrafts, { schoolLogoUrl });
                } else {
                  await downloadPayrollRecapPdf(schoolName, bulan, tahun, filteredDrafts, { schoolLogoUrl });
                }
              } finally {
                setDownloadingPdf(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
          >
            <Download className={`w-3.5 h-3.5 ${downloadingPdf ? 'animate-pulse' : ''}`} />
            {downloadingPdf ? 'Membuat...' : 'PDF'}
          </button>
        </div>
      </div>

      {isPeriodLocked && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-2.5 text-xs text-amber-800 flex items-center gap-2 font-medium">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            Periode <strong>{NAMA_BULAN[bulan - 1]} {tahun}</strong> sedang <strong>dikunci</strong>. Data tidak dapat diubah atau disinkronkan sampai kunci dibuka.
          </span>
        </div>
      )}

      {drafts.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-xs">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, email, atau jabatan..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'DRAFT' | 'DIPUBLIKASIKAN')}
            className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold"
          >
            <option value="ALL">Semua Status</option>
            <option value="DRAFT">Draft</option>
            <option value="DIPUBLIKASIKAN">Dipublikasikan</option>
          </select>
          <select
            value={jenisFilter}
            onChange={(e) => setJenisFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold"
          >
            <option value="ALL">Semua Jenis Pegawai</option>
            <option value="Pegawai Tetap">Pegawai Tetap</option>
            <option value="Pegawai Kontrak">Pegawai Kontrak</option>
            <option value="Pegawai Freelance">Pegawai Freelance</option>
          </select>
          {(searchQuery || statusFilter !== 'ALL' || jenisFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
                setJenisFilter('ALL');
              }}
              className="text-[11px] font-semibold text-[#093275] hover:underline px-2"
            >
              Reset filter ({filteredDrafts.length}/{drafts.length})
            </button>
          )}
        </div>
      )}

      {drafts.length === 0 ? (
        <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-8 text-center text-xs text-[#6B7280]">
          Belum ada pegawai aktif yang terdaftar. Tambahkan pegawai di menu Master Data → Tambah Pegawai atau centang "Sertakan Admin".
        </div>
      ) : pembayaranMode ? (
        <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#093275] text-white">
              <tr>
                <th className="py-3 px-3">Periode</th>
                <th className="py-3 px-3">Nama</th>
                <th className="py-3 px-3">Email</th>
                <th className="py-3 px-3 text-right">H</th>
                <th className="py-3 px-3 text-right">TW</th>
                <th className="py-3 px-3 text-right">Total gaji</th>
                <th className="py-3 px-3">Rekening</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pembayaranDrafts.map((r) => {
                const periodeText = r.periodeLabel.toLowerCase().startsWith('mukafaah')
                  ? r.periodeLabel
                  : `Mukafaah ${r.periodeLabel}`;
                const rekeningText = `${r.namaBank || ''} ${r.noRekening || ''}`.trim() || '-';
                return (
                  <tr key={r.staffId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-medium text-[#1F2937]">{periodeText}</td>
                    <td className="py-2.5 px-3 font-bold text-[#1F2937]">{r.nama}</td>
                    <td className="py-2.5 px-3 text-[#6B7280]">{r.email || '-'}</td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular">{r.jumlahHadir ?? 0}</td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular">{r.jumlahTepatWaktu ?? 0}</td>
                    <td className="py-2.5 px-3 text-right font-bold font-mono-tabular text-[#093275]">
                      {formatRupiah(r.totalMukafaah)}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-[#374151]">{rekeningText}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 border-t-2 border-slate-300 font-bold text-[#1F2937]">
                <td colSpan={3} className="py-3 px-3">
                  TOTAL ({summaryTotals.totalPegawai} Pegawai)
                </td>
                <td className="py-3 px-3 text-right font-mono-tabular">{summaryTotals.totalH}</td>
                <td className="py-3 px-3 text-right font-mono-tabular">{summaryTotals.totalTw}</td>
                <td className="py-3 px-3 text-right font-mono-tabular text-[#093275]">
                  {formatRupiah(summaryTotals.totalMukafaah)}
                </td>
                <td className="py-3 px-3" />
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <>
          {/* Mobile & Tablet Friendly Card View */}
          <div className="grid grid-cols-1 gap-3 lg:hidden">
            {filteredDrafts.map((r, idx) => (
              <div key={r.staffId} className="bg-white rounded-[22px] shadow-sm border border-slate-200 p-4 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div>
                    <div className="font-bold text-sm text-[#1F2937]">
                      {idx + 1}. {r.nama}
                    </div>
                    <div className="text-[11px] text-[#6B7280]">
                      {r.pendidikan ? `${r.pendidikan} · ` : ''}
                      {r.jabatan} · H: {r.jumlahHadir} · TW: {r.jumlahTepatWaktu}
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(r.statusPayroll)}`}>
                    {r.statusPayroll}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">Pendidikan</label>
                    <input
                      type="text"
                      value={r.pendidikan || ''}
                      placeholder="S1 / S2 / ..."
                      onChange={(e) => updateRowTextField(r.staffId, 'pendidikan', e.target.value)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">Jabatan</label>
                    <input
                      type="text"
                      value={r.jabatan || ''}
                      placeholder="Jabatan..."
                      onChange={(e) => updateRowTextField(r.staffId, 'jabatan', e.target.value)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">H (Hari Hadir)</label>
                    <NumInput
                      value={r.jumlahHadir || 0}
                      onChange={(v) => updateRowField(r.staffId, 'jumlahHadir', v)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-mono-tabular text-right"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">TW (Tepat Waktu)</label>
                    <NumInput
                      value={r.jumlahTepatWaktu || 0}
                      onChange={(v) => updateRowField(r.staffId, 'jumlahTepatWaktu', v)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-mono-tabular text-right"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">Gaji Pokok (GAPOK)</label>
                    <NumInput
                      value={r.gajiPokok}
                      onChange={(v) => updateRowField(r.staffId, 'gajiPokok', v)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-mono-tabular text-right"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">Tarif Kehadiran (× TW)</label>
                    <NumInput
                      value={r.tarifKehadiran}
                      onChange={(v) => updateRowField(r.staffId, 'tarifKehadiran', v)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-mono-tabular text-right"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">Tunj. Pendidikan</label>
                    <NumInput
                      value={r.tunjanganPendidikan}
                      onChange={(v) => updateRowField(r.staffId, 'tunjanganPendidikan', v)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-mono-tabular text-right"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">Tunj. Jabatan</label>
                    <NumInput
                      value={r.tunjanganJabatan}
                      onChange={(v) => updateRowField(r.staffId, 'tunjanganJabatan', v)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-mono-tabular text-right"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">Kasbon (-)</label>
                    <NumInput
                      value={r.kasbon}
                      onChange={(v) => updateRowField(r.staffId, 'kasbon', v)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-mono-tabular text-right text-red-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">Tarif Freelance</label>
                    <NumInput
                      value={r.tarifFreelance}
                      onChange={(v) => updateRowField(r.staffId, 'tarifFreelance', v)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-mono-tabular text-right"
                    />
                  </div>
                  <div>
                    <label className="flex items-center justify-between text-[11px] font-semibold text-[#6B7280] mb-1">
                      <span>Jml Sesi Freelance</span>
                      <button
                        type="button"
                        onClick={() =>
                          setJournalModalStaff({ nama: r.nama, items: getJournalsForStaff(r.staffId, r.staffUid) })
                        }
                        className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#093275] hover:underline"
                      >
                        <BookOpen className="w-3 h-3" /> Jurnal
                      </button>
                    </label>
                    <NumInput
                      value={r.jumlahFreelance}
                      onChange={(v) => updateRowField(r.staffId, 'jumlahFreelance', v)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-mono-tabular text-right"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">Tarif Lembur</label>
                    <NumInput
                      value={r.tarifLembur}
                      onChange={(v) => updateRowField(r.staffId, 'tarifLembur', v)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-mono-tabular text-right"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">Jml Lembur</label>
                    <NumInput
                      value={r.jumlahLembur}
                      onChange={(v) => updateRowField(r.staffId, 'jumlahLembur', v)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-mono-tabular text-right"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">Fasilitas Non Tunai (Terpisah)</label>
                    <NumInput
                      value={r.fasilitasNonTunai}
                      onChange={(v) => updateRowField(r.staffId, 'fasilitasNonTunai', v)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-mono-tabular text-right bg-slate-50"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <span className="font-semibold text-[#6B7280]">Total Mukafaah</span>
                  <span className="text-base font-extrabold text-[#093275] font-mono-tabular">
                    {formatRupiah(r.totalMukafaah)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Full Spreadsheet Table */}
          <div className="hidden lg:block bg-white rounded-[24px] shadow-sm border border-slate-200 overflow-x-auto">
            <table className="w-full text-[11px] text-left whitespace-nowrap">
              <thead className="bg-[#093275] text-white">
                <tr>
                  <th className="py-2.5 px-2">No</th>
                  <th className="py-2.5 px-2">Periode</th>
                  <th className="py-2.5 px-2 sticky left-0 bg-[#093275] z-10">Nama</th>
                  <th className="py-2.5 px-2">Email</th>
                  <th className="py-2.5 px-2">Waktu</th>
                  <th className="py-2.5 px-2 text-right">H</th>
                  <th className="py-2.5 px-2 text-right">TW</th>
                  <th className="py-2.5 px-2">Pendidikan</th>
                  <th className="py-2.5 px-2">Jabatan</th>
                  <th className="py-2.5 px-2">Gaji Pokok</th>
                  <th className="py-2.5 px-2">Tarif Kehadiran × TW = Tunj. Kehadiran</th>
                  <th className="py-2.5 px-2">Tunj. Pendidikan</th>
                  <th className="py-2.5 px-2">Tunj. Jabatan</th>
                  <th className="py-2.5 px-2">Freelance (Tarif × Jml)</th>
                  <th className="py-2.5 px-2">Kasbon (-)</th>
                  <th className="py-2.5 px-2">Fasilitas Non Tunai</th>
                  <th className="py-2.5 px-2">Lembur (Tarif × Jml)</th>
                  <th className="py-2.5 px-2 text-right">Total</th>
                  <th className="py-2.5 px-2">Rekening</th>
                  <th className="py-2.5 px-2">Status Payroll</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDrafts.map((r, idx) => (
                  <tr key={r.staffId} className="hover:bg-slate-50">
                    <td className="py-2 px-2 font-mono-tabular">{idx + 1}</td>
                    <td className="py-2 px-2">{r.periodeLabel}</td>
                    <td className="py-2 px-2 font-bold text-[#1F2937] sticky left-0 bg-white border-r border-slate-100 z-10">
                      {r.nama}
                    </td>
                    <td className="py-2 px-2 text-[#6B7280]">{r.email}</td>
                    <td className="py-2 px-2">{r.waktuKerja}</td>
                    <td className="py-2 px-2 text-right font-mono-tabular">
                      <NumInput
                        value={r.jumlahHadir || 0}
                        onChange={(v) => updateRowField(r.staffId, 'jumlahHadir', v)}
                        className="w-14 px-1.5 py-1 border border-slate-300 rounded text-right font-mono-tabular"
                        title="Jumlah Hadir (H)"
                      />
                    </td>
                    <td className="py-2 px-2 text-right font-mono-tabular">
                      <NumInput
                        value={r.jumlahTepatWaktu || 0}
                        onChange={(v) => updateRowField(r.staffId, 'jumlahTepatWaktu', v)}
                        className="w-14 px-1.5 py-1 border border-slate-300 rounded text-right font-mono-tabular"
                        title="Jumlah Tepat Waktu (TW)"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="text"
                        value={r.pendidikan || ''}
                        placeholder="S1 / S2 / ..."
                        onChange={(e) => updateRowTextField(r.staffId, 'pendidikan', e.target.value)}
                        className="w-24 px-2 py-1 border border-slate-300 rounded text-[11px]"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="text"
                        value={r.jabatan || ''}
                        placeholder="Jabatan..."
                        onChange={(e) => updateRowTextField(r.staffId, 'jabatan', e.target.value)}
                        className="w-36 px-2 py-1 border border-slate-300 rounded text-[11px]"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <NumInput
                        value={r.gajiPokok}
                        onChange={(v) => updateRowField(r.staffId, 'gajiPokok', v)}
                        className="w-28 px-2 py-1 border border-slate-300 rounded text-right font-mono-tabular"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-1">
                        <NumInput
                          value={r.tarifKehadiran}
                          onChange={(v) => updateRowField(r.staffId, 'tarifKehadiran', v)}
                          className="w-24 px-1.5 py-1 border border-slate-300 rounded text-right font-mono-tabular"
                          title="Tarif Kehadiran"
                        />
                        <span className="font-mono-tabular text-emerald-700 font-semibold">
                          = {formatRupiah(r.tunjanganKehadiran)}
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-2">
                      <NumInput
                        value={r.tunjanganPendidikan}
                        onChange={(v) => updateRowField(r.staffId, 'tunjanganPendidikan', v)}
                        className="w-24 px-1.5 py-1 border border-slate-300 rounded text-right font-mono-tabular"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <NumInput
                        value={r.tunjanganJabatan}
                        onChange={(v) => updateRowField(r.staffId, 'tunjanganJabatan', v)}
                        className="w-24 px-1.5 py-1 border border-slate-300 rounded text-right font-mono-tabular"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-1">
                        <NumInput
                          value={r.tarifFreelance}
                          onChange={(v) => updateRowField(r.staffId, 'tarifFreelance', v)}
                          className="w-24 px-1.5 py-1 border border-slate-300 rounded text-right font-mono-tabular"
                          title="Tarif Freelance"
                        />
                        <span>×</span>
                        <NumInput
                          value={r.jumlahFreelance}
                          onChange={(v) => updateRowField(r.staffId, 'jumlahFreelance', v)}
                          className="w-14 px-1.5 py-1 border border-slate-300 rounded text-right font-mono-tabular"
                          title="Jumlah sesi freelance (dari Jurnal Mengajar pada periode absensi)"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setJournalModalStaff({ nama: r.nama, items: getJournalsForStaff(r.staffId, r.staffUid) })
                          }
                          title="Lihat rincian Jurnal Mengajar pada periode ini"
                          className="p-1 rounded border border-blue-200 bg-blue-50 text-[#093275] hover:bg-blue-100"
                        >
                          <BookOpen className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                    <td className="py-2 px-2">
                      <NumInput
                        value={r.kasbon}
                        onChange={(v) => updateRowField(r.staffId, 'kasbon', v)}
                        className="w-24 px-1.5 py-1 border border-slate-300 rounded text-right font-mono-tabular text-red-700"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <NumInput
                        value={r.fasilitasNonTunai}
                        onChange={(v) => updateRowField(r.staffId, 'fasilitasNonTunai', v)}
                        className="w-24 px-1.5 py-1 border border-slate-300 rounded text-right font-mono-tabular bg-slate-50"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-1">
                        <NumInput
                          value={r.tarifLembur}
                          onChange={(v) => updateRowField(r.staffId, 'tarifLembur', v)}
                          className="w-24 px-1.5 py-1 border border-slate-300 rounded text-right font-mono-tabular"
                          title="Tarif Lembur"
                        />
                        <span>×</span>
                        <NumInput
                          value={r.jumlahLembur}
                          onChange={(v) => updateRowField(r.staffId, 'jumlahLembur', v)}
                          className="w-14 px-1.5 py-1 border border-slate-300 rounded text-right font-mono-tabular"
                          title="Jumlah"
                        />
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right font-bold font-mono-tabular text-[#093275]">
                      {formatRupiah(r.totalMukafaah)}
                    </td>
                    <td className="py-2 px-2 font-mono-tabular">
                      {r.namaBank} {r.noRekening}
                    </td>
                    <td className="py-2 px-2">
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(r.statusPayroll)}`}>
                        {r.statusPayroll}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t-2 border-slate-300 font-bold text-[#1F2937]">
                  <td colSpan={2} className="py-2.5 px-2" />
                  <td className="py-2.5 px-2 sticky left-0 bg-slate-50 border-r border-slate-200 z-10">
                    TOTAL
                  </td>
                  <td colSpan={2} className="py-2.5 px-2 text-[#6B7280] font-semibold">
                    {summaryTotals.totalPegawai} pegawai
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-tabular">{summaryTotals.totalH}</td>
                  <td className="py-2.5 px-2 text-right font-mono-tabular">{summaryTotals.totalTw}</td>
                  <td colSpan={2} className="py-2.5 px-2" />
                  <td className="py-2.5 px-2 text-right font-mono-tabular">
                    {formatRupiah(summaryTotals.totalGajiPokok)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-tabular text-emerald-700">
                    {formatRupiah(summaryTotals.totalTunjKehadiran)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-tabular">
                    {formatRupiah(summaryTotals.totalTunjPendidikan)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-tabular">
                    {formatRupiah(summaryTotals.totalTunjJabatan)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-tabular">
                    {formatRupiah(summaryTotals.totalFreelance)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-tabular text-red-700">
                    {formatRupiah(summaryTotals.totalKasbon)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-tabular text-[#6B7280]">
                    {formatRupiah(summaryTotals.totalFasilitasNonTunai)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-tabular">
                    {formatRupiah(summaryTotals.totalLembur)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-extrabold font-mono-tabular text-[#093275]">
                    {formatRupiah(summaryTotals.totalMukafaah)}
                  </td>
                  <td colSpan={2} className="py-2.5 px-2" />
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}

      {drafts.length > 0 && (
        <div className="bg-[#093275] text-white rounded-[22px] shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-blue-100">
              Total Gaji Dibayarkan · {NAMA_BULAN[bulan - 1]} {tahun}
            </div>
            <div className="text-[11px] text-blue-100/85 mt-0.5">
              {summaryTotals.totalPegawai} pegawai · {summaryTotals.totalH} H · {summaryTotals.totalTw} TW
              {summaryTotals.publishedCount > 0 ? ` · ${summaryTotals.publishedCount} dipublikasikan` : ''}
            </div>
          </div>
          <div className="sm:text-right">
            <div className="text-xl sm:text-2xl font-extrabold font-mono-tabular">
              {formatRupiah(summaryTotals.totalMukafaah)}
            </div>
            {summaryTotals.totalFasilitasNonTunai > 0 && (
              <div className="text-[11px] text-blue-100/85 font-mono-tabular">
                Fasilitas Non Tunai (Terpisah): {formatRupiah(summaryTotals.totalFasilitasNonTunai)}
              </div>
            )}
          </div>
        </div>
      )}
      {journalModalStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[85dvh] flex flex-col overflow-hidden text-xs">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-3.5 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-sm">Rincian Jurnal Mengajar — {journalModalStaff.nama}</h3>
                <p className="text-[11px] text-blue-100">
                  Periode {NAMA_BULAN[bulan - 1]} {tahun} · {journalModalStaff.items.length} sesi tercatat
                </p>
              </div>
              <button type="button" onClick={() => setJournalModalStaff(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2">
              {journalModalStaff.items.length === 0 ? (
                <p className="text-center text-[#6B7280] py-6">
                  Belum ada catatan jurnal mengajar pada periode absensi ini.
                </p>
              ) : (
                journalModalStaff.items.map((j) => (
                  <div key={j.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#1F2937]">{j.mataPelajaran || 'Mata Pelajaran'}</span>
                      <span className="font-mono-tabular text-[11px] text-[#093275] font-semibold">
                        {formatTanggalID(j.tanggalMengajar)}
                      </span>
                    </div>
                    <p className="text-[#4B5563]">{j.materiPelajaran || '-'}</p>
                    <div className="text-[10px] text-[#6B7280] flex flex-wrap gap-2">
                      <span>Jam: {String(j.jamMulai)} – {String(j.jamSelesai)}</span>
                      {j.santriKelas && <span>· Kelas: {j.santriKelas}</span>}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
