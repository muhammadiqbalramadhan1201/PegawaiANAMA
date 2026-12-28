import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CreditCard, Download, RefreshCw, Save, Send, Users } from 'lucide-react';
import { listResumeCorrections, savePayrollBatch } from '../../lib/apiService';
import { downloadPayrollPembayaranPdf, downloadPayrollRecapPdf } from '../../lib/pdf';
import {
  computePayrollTotal,
  formatRupiah,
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

export const AdminPenggajian: React.FC<AdminPenggajianProps> = ({
  schoolName,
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
  const [syncTick, setSyncTick] = useState(0);
  const [pembayaranMode, setPembayaranMode] = useState(false);
  const [correctionsState, setCorrectionsState] = useState<{
    key: string;
    items: ResumeCorrection[];
  }>({ key: '', items: [] });
  const syncingRef = useRef(false);
  const pendingForceSyncRef = useRef(false);

  const periodKey = `${tahun}-${bulan}`;
  const periodDateList = useMemo(() => getAttendancePeriodDates(bulan, tahun), [bulan, tahun]);
  const periodDates = useMemo(() => new Set(periodDateList), [periodDateList]);
  const activeCorrections = useMemo(
    () => (correctionsState.key === periodKey ? correctionsState.items : []),
    [correctionsState, periodKey]
  );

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

        if (existing && !forceAutoSync) {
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
    syncingRef.current = true;
    setSyncing(true);
    try {
      const [freshCorrections] = await Promise.all([
        listResumeCorrections(bulan, tahun),
        onRefresh(),
      ]);
      syncingRef.current = false;
      pendingForceSyncRef.current = true;
      setCorrectionsState({ key: periodKey, items: freshCorrections });
      setSyncTick((n) => n + 1);
      setSyncing(false);
      onFeedback(
        'ok',
        `Data H & TW (acuan Resume Absensi), Jml Freelance (Jurnal Mengajar periode ${NAMA_BULAN[bulan - 1]} ${tahun}), Gaji Pokok, dan tunjangan default berhasil disinkronkan. Kolom Lembur (Tarif × Jml) tetap dipertahankan sebagai isian manual.`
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

  const summaryTotals = useMemo(() => {
    return drafts.reduce(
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
  }, [drafts]);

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
            disabled={saving || syncing || drafts.length === 0}
            onClick={() => void handleAutoSyncAll()}
            title="Tarik ulang H & TW (acuan Resume Absensi termasuk koreksi), Jml Freelance (Jurnal Mengajar periode absensi), serta Gaji Pokok/Tunjangan default. Kolom Lembur (Tarif × Jml) tidak diubah."
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-[#1F2937] text-xs font-bold hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#093275] ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Menyinkronkan...' : 'Ambil Data Otomatis'}
          </button>
          <button
            type="button"
            disabled={saving || drafts.length === 0}
            onClick={() => handleSave(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#093275] text-[#093275] text-xs font-bold hover:bg-blue-50 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            Simpan
          </button>
          <button
            type="button"
            disabled={saving || drafts.length === 0}
            onClick={() => handleSave(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#093275] text-white text-xs font-bold hover:bg-[#062152] disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            Payroll (Publikasikan)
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
            disabled={drafts.length === 0}
            onClick={() =>
              pembayaranMode
                ? downloadPayrollPembayaranPdf(schoolName, bulan, tahun, drafts)
                : downloadPayrollRecapPdf(schoolName, bulan, tahun, drafts)
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </button>
        </div>
      </div>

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
              {drafts.map((r) => {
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
            {drafts.map((r, idx) => (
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
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">Jml Sesi Freelance</label>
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
                {drafts.map((r, idx) => (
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
    </div>
  );
};
