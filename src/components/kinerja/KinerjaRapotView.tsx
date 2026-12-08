import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Download, Lock, Printer, RefreshCw, Save, Unlock, User } from 'lucide-react';
import { finalizeRapotEvaluation, getRapotBundle, saveRapotEvaluation } from '../../lib/apiService';
import { downloadRapotKinerjaPdf } from '../../lib/pdf';
import { formatRupiah, formatTanggalID, getJakartaDateParts, getStatusBadgeClass, NAMA_BULAN, sanitizeSafeUrl } from '../../lib/utils';
import type { RapotBundle, RapotEvaluation, RapotJenisPeriode, StaffDirectoryEntry } from '../../types/app';
import { buildRapotPeriodPresets } from './KinerjaPeriodUtils';

interface KinerjaRapotViewProps {
  schoolName: string;
  currentStaffId: string;
  isAdmin: boolean;
  selectableStaff: StaffDirectoryEntry[];
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

function getPredikatKinerja(score: number): { huruf: string; label: string; badgeClass: string } {
  if (score >= 90) return { huruf: 'A', label: 'Sangat Baik', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
  if (score >= 75) return { huruf: 'B', label: 'Baik', badgeClass: 'bg-blue-50 text-[#093275] border-blue-200' };
  if (score >= 60) return { huruf: 'C', label: 'Cukup', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' };
  return { huruf: 'D', label: 'Perlu Pembinaan', badgeClass: 'bg-red-50 text-red-800 border-red-200' };
}

export const KinerjaRapotView: React.FC<KinerjaRapotViewProps> = ({
  schoolName,
  currentStaffId,
  isAdmin,
  selectableStaff,
  onFeedback,
}) => {
  const now = getJakartaDateParts();
  const [selectedStaffId, setSelectedStaffId] = useState<string>(() =>
    selectableStaff.some((s) => s.id === currentStaffId) ? currentStaffId : selectableStaff[0]?.id || currentStaffId
  );
  const [jenisPeriode, setJenisPeriode] = useState<RapotJenisPeriode>('Bulanan');
  const [tahun, setTahun] = useState<number>(now.year);
  const [subIndex, setSubIndex] = useState<number>(now.month);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bundle, setBundle] = useState<RapotBundle | null>(null);

  // Editable evaluation fields
  const [kelebihan, setKelebihan] = useState('');
  const [perluDitingkatkan, setPerluDitingkatkan] = useState('');
  const [catatanEvaluator, setCatatanEvaluator] = useState('');
  const [rekomendasi, setRekomendasi] = useState('');
  const [statusEvaluasi, setStatusEvaluasi] = useState<RapotEvaluation['statusEvaluasi']>('Draft');

  const preset = useMemo(() => buildRapotPeriodPresets(jenisPeriode, tahun, subIndex), [jenisPeriode, tahun, subIndex]);

  const loadRapot = useCallback(async () => {
    if (!selectedStaffId) return;
    setLoading(true);
    try {
      const res = await getRapotBundle({
        staffId: selectedStaffId,
        jenisPeriode,
        periodeKey: preset.periodeKey,
        periodeLabel: preset.periodeLabel,
        startDate: preset.startDate,
        endDate: preset.endDate,
      });
      setBundle(res);
      setKelebihan(res.evaluation.kelebihan || '');
      setPerluDitingkatkan(res.evaluation.perluDitingkatkan || '');
      setCatatanEvaluator(res.evaluation.catatanEvaluator || '');
      setRekomendasi(res.evaluation.rekomendasi || '');
      setStatusEvaluasi(res.evaluation.statusEvaluasi || 'Draft');
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal memuat Rapot Kinerja.');
    } finally {
      setLoading(false);
    }
  }, [selectedStaffId, jenisPeriode, preset, onFeedback]);

  useEffect(() => {
    void loadRapot();
  }, [loadRapot]);

  const canEvaluate = isAdmin || (selectedStaffId !== currentStaffId && selectableStaff.some((s) => s.id === selectedStaffId));
  const isFinalized = Boolean(bundle?.evaluation.isFinalized);

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    setSaving(true);
    try {
      await saveRapotEvaluation({
        staffId: selectedStaffId,
        jenisPeriode,
        periodeKey: preset.periodeKey,
        periodeLabel: preset.periodeLabel,
        startDate: preset.startDate,
        endDate: preset.endDate,
        kelebihan,
        perluDitingkatkan,
        catatanEvaluator,
        rekomendasi,
        statusEvaluasi,
      });
      onFeedback('ok', 'Evaluasi Rapot Kinerja berhasil disimpan.');
      await loadRapot();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan evaluasi rapot.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFinalize = async (finalize: boolean) => {
    setSaving(true);
    try {
      await finalizeRapotEvaluation({
        staffId: selectedStaffId,
        jenisPeriode,
        periodeKey: preset.periodeKey,
        periodeLabel: preset.periodeLabel,
        startDate: preset.startDate,
        endDate: preset.endDate,
        finalize,
      });
      onFeedback('ok', finalize ? 'Rapot Kinerja berhasil difinalisasi.' : 'Finalisasi Rapot Kinerja dibuka kembali.');
      await loadRapot();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal mengubah status finalisasi.');
    } finally {
      setSaving(false);
    }
  };

  const predikat = bundle ? getPredikatKinerja(bundle.kpiNilaiAkhir) : null;
  const evalValues = bundle
    ? {
        kelebihan: canEvaluate && (!isFinalized || isAdmin) ? kelebihan : bundle.evaluation.kelebihan,
        perluDitingkatkan: canEvaluate && (!isFinalized || isAdmin) ? perluDitingkatkan : bundle.evaluation.perluDitingkatkan,
        catatanEvaluator: canEvaluate && (!isFinalized || isAdmin) ? catatanEvaluator : bundle.evaluation.catatanEvaluator,
        rekomendasi: canEvaluate && (!isFinalized || isAdmin) ? rekomendasi : bundle.evaluation.rekomendasi,
      }
    : { kelebihan: '', perluDitingkatkan: '', catatanEvaluator: '', rekomendasi: '' };

  return (
    <div className="space-y-4">
      {/* Filter Bar (Hidden saat Print) */}
      <div className="print:hidden bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 flex-1 text-xs">
          {selectableStaff.length > 1 && (
            <div>
              <label className="block font-semibold text-[#6B7280] mb-1">Pegawai</label>
              <select
                value={selectedStaffId}
                onChange={(e) => setSelectedStaffId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold text-[#1F2937]"
              >
                {selectableStaff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.namaLengkap} ({s.jabatan})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block font-semibold text-[#6B7280] mb-1">Jenis Periode</label>
            <select
              value={jenisPeriode}
              onChange={(e) => {
                const next = e.target.value as RapotJenisPeriode;
                setJenisPeriode(next);
                setSubIndex(1);
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold text-[#1F2937]"
            >
              <option value="Bulanan">Bulanan</option>
              <option value="Triwulan">Triwulan</option>
              <option value="Semester">Semester</option>
              <option value="Tahunan">Tahunan</option>
            </select>
          </div>

          {jenisPeriode !== 'Tahunan' && (
            <div>
              <label className="block font-semibold text-[#6B7280] mb-1">
                {jenisPeriode === 'Bulanan' ? 'Bulan' : jenisPeriode === 'Triwulan' ? 'Triwulan' : 'Semester'}
              </label>
              <select
                value={subIndex}
                onChange={(e) => setSubIndex(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold text-[#1F2937]"
              >
                {jenisPeriode === 'Bulanan' &&
                  NAMA_BULAN.map((m, idx) => (
                    <option key={m} value={idx + 1}>
                      {m}
                    </option>
                  ))}
                {jenisPeriode === 'Triwulan' &&
                  ['Triwulan I (Jan-Mar)', 'Triwulan II (Apr-Jun)', 'Triwulan III (Jul-Sep)', 'Triwulan IV (Okt-Des)'].map(
                    (lbl, idx) => (
                      <option key={lbl} value={idx + 1}>
                        {lbl}
                      </option>
                    )
                  )}
                {jenisPeriode === 'Semester' && (
                  <>
                    <option value={1}>Semester 1 (Jan-Jun)</option>
                    <option value={2}>Semester 2 (Jul-Des)</option>
                  </>
                )}
              </select>
            </div>
          )}

          <div>
            <label className="block font-semibold text-[#6B7280] mb-1">Tahun</label>
            <select
              value={tahun}
              onChange={(e) => setTahun(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold text-[#1F2937]"
            >
              {[now.year - 1, now.year, now.year + 1, now.year + 2].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadRapot()}
            disabled={loading}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#1F2937] hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>
          {bundle && (
            <>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3.5 py-2 rounded-xl border border-[#093275] text-[#093275] hover:bg-blue-50 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak Rapot
              </button>
              <button
                type="button"
                onClick={() => void downloadRapotKinerjaPdf(schoolName, bundle, evalValues)}
                className="px-3.5 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh PDF Rapot
              </button>
            </>
          )}
        </div>
      </div>

      {!bundle ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-[#6B7280]">
          {loading ? 'Menyusun Rapot Kinerja...' : 'Pilih pegawai dan periode untuk melihat Rapot Kinerja.'}
        </div>
      ) : (
        <article className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-7 space-y-5 print:border-none print:shadow-none print:rounded-none print:p-0">
          {/* Kop Resmi Rapot */}
          <header className="border-b-2 border-[#093275] pb-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#093275]">{schoolName}</p>
              <h2 className="text-base sm:text-lg font-extrabold text-[#111827] tracking-tight">
                RAPOT EVALUASI KINERJA PEGAWAI
              </h2>
              <p className="text-xs text-[#4B5563]">
                Periode {bundle.evaluation.jenisPeriode}: <strong>{bundle.evaluation.periodeLabel}</strong> (
                {formatTanggalID(bundle.evaluation.startDate)} – {formatTanggalID(bundle.evaluation.endDate)})
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${getStatusBadgeClass(
                  bundle.evaluation.isFinalized ? 'Disetujui' : bundle.evaluation.statusEvaluasi
                )}`}
              >
                {bundle.evaluation.isFinalized ? `FINAL · ${bundle.evaluation.finalizedAt}` : `STATUS: ${bundle.evaluation.statusEvaluasi.toUpperCase()}`}
              </span>
              {isAdmin && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleToggleFinalize(!isFinalized)}
                  className={`print:hidden px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
                    isFinalized
                      ? 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  {isFinalized ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  {isFinalized ? 'Buka Finalisasi' : 'Finalisasi Rapot'}
                </button>
              )}
            </div>
          </header>

          {/* A. Identitas Pegawai & Ringkasan Nilai */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#093275] flex items-center gap-1.5">
              <Award className="w-4 h-4" />
              A. Identitas Pegawai &amp; Predikat Kinerja
            </h3>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
              <div className="lg:col-span-2 flex items-stretch gap-3 overflow-hidden border border-slate-300 rounded-xl print:rounded-none">
                <div className="w-20 sm:w-24 bg-slate-50 border-r border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                  {sanitizeSafeUrl(bundle.staff.fotoProfilUrl) ? (
                    <img
                      src={sanitizeSafeUrl(bundle.staff.fotoProfilUrl)!}
                      alt={bundle.staff.namaLengkap}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-8 h-8 text-slate-400" />
                  )}
                </div>
                <table className="w-full text-xs flex-1">
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="bg-slate-50 font-semibold text-[#4B5563] px-3 py-2 w-32 border-r border-slate-200">Nama Pegawai</td>
                      <td className="px-3 py-2 font-bold text-[#111827] border-r border-slate-200">{bundle.staff.namaLengkap}</td>
                      <td className="bg-slate-50 font-semibold text-[#4B5563] px-3 py-2 w-28 border-r border-slate-200">NIY</td>
                      <td className="px-3 py-2 font-mono-tabular text-[#111827]">{bundle.staff.niy || '-'}</td>
                    </tr>
                    <tr>
                      <td className="bg-slate-50 font-semibold text-[#4B5563] px-3 py-2 border-r border-slate-200">Jabatan</td>
                      <td className="px-3 py-2 font-semibold text-[#111827] border-r border-slate-200">{bundle.staff.jabatan}</td>
                      <td className="bg-slate-50 font-semibold text-[#4B5563] px-3 py-2 border-r border-slate-200">Unit / Jenis</td>
                      <td className="px-3 py-2 text-[#111827]">{bundle.staff.jenisPegawai}</td>
                    </tr>
                    <tr>
                      <td className="bg-slate-50 font-semibold text-[#4B5563] px-3 py-2 border-r border-slate-200">Periode</td>
                      <td className="px-3 py-2 font-semibold text-[#093275] border-r border-slate-200">{bundle.evaluation.periodeLabel}</td>
                      <td className="bg-slate-50 font-semibold text-[#4B5563] px-3 py-2 border-r border-slate-200">Verifikator / Penilai</td>
                      <td className="px-3 py-2 text-[#111827]">{bundle.evaluation.evaluatorName || '-'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {predikat && (
                <div className={`rounded-xl border p-3.5 flex flex-col justify-center items-center text-center print:rounded-none ${predikat.badgeClass}`}>
                  <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">Nilai Akhir KPI &amp; Predikat</span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-3xl font-extrabold tabular-nums">{bundle.kpiNilaiAkhir}</span>
                    <span className="text-lg font-extrabold">({predikat.huruf})</span>
                  </div>
                  <span className="text-xs font-bold mt-0.5">{predikat.label}</span>
                  <span className="text-[10px] opacity-80 mt-0.5">Total Bobot KPI: {bundle.kpiTotalBobot}%</span>
                </div>
              )}
            </div>
          </section>

          {/* B. Capaian Indikator Kinerja Utama (KPI) */}
          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#093275]">
                B. Capaian Indikator Kinerja Utama (KPI)
              </h3>
              <span className="text-[11px] text-[#6B7280]">Rumus: Nilai Tertimbang = Skor × Bobot / 100</span>
            </div>

            {bundle.kpis.length === 0 ? (
              <div className="border border-slate-200 rounded-xl p-4 text-xs text-[#6B7280] text-center">
                Belum ada KPI aktif yang ditetapkan untuk pegawai ini.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-300 rounded-xl print:rounded-none">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-[#0A3A82] text-white">
                    <tr>
                      <th className="py-2 px-2.5 text-center w-9">No</th>
                      <th className="py-2 px-2.5">Indikator Kinerja (KPI) &amp; Sasaran</th>
                      <th className="py-2 px-2.5">Target</th>
                      <th className="py-2 px-2.5">Realisasi</th>
                      <th className="py-2 px-2.5 text-right">Bobot</th>
                      <th className="py-2 px-2.5 text-right">Skor</th>
                      <th className="py-2 px-2.5 text-right">Nilai</th>
                      <th className="py-2 px-2.5">Status &amp; Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {bundle.kpis.map((k, idx) => (
                      <tr key={k.id} className="align-top">
                        <td className="py-2 px-2.5 text-center font-mono-tabular text-[#4B5563]">{idx + 1}</td>
                        <td className="py-2 px-2.5">
                          <div className="font-bold text-[#111827]">{k.namaKpi}</div>
                          <div className="text-[11px] text-[#4B5563]">{k.sasaran}</div>
                        </td>
                        <td className="py-2 px-2.5 tabular-nums whitespace-nowrap">
                          {k.targetNilai} {k.satuanTarget}
                        </td>
                        <td className="py-2 px-2.5">{k.realisasi || '-'}</td>
                        <td className="py-2 px-2.5 text-right tabular-nums">{k.bobot}%</td>
                        <td className="py-2 px-2.5 text-right font-bold tabular-nums">{k.skor ?? '-'}</td>
                        <td className="py-2 px-2.5 text-right font-bold text-[#093275] tabular-nums">{k.nilaiTertimbang}</td>
                        <td className="py-2 px-2.5">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${getStatusBadgeClass(k.statusPenilaian)}`}>
                            {k.statusPenilaian}
                          </span>
                          {k.catatanPenilai && <p className="text-[11px] text-[#4B5563] mt-1">{k.catatanPenilai}</p>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-bold text-[#111827]">
                    <tr>
                      <td colSpan={4} className="py-2 px-2.5 text-right">
                        TOTAL CAPAIAN KPI
                      </td>
                      <td className="py-2 px-2.5 text-right tabular-nums">{bundle.kpiTotalBobot}%</td>
                      <td className="py-2 px-2.5 text-right">-</td>
                      <td className="py-2 px-2.5 text-right text-[#093275] tabular-nums">{bundle.kpiNilaiAkhir}</td>
                      <td className="py-2 px-2.5 text-[#093275]">{predikat ? `${predikat.huruf} (${predikat.label})` : ''}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          {/* C. Ringkasan Aspek Pendukung */}
          <section className="space-y-2 break-inside-avoid">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#093275]">
              C. Ringkasan Aspek Kinerja Pendukung
            </h3>
            <div className="overflow-x-auto border border-slate-300 rounded-xl print:rounded-none">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-[#1F2937] border-b border-slate-300">
                  <tr>
                    <th className="py-2 px-3 w-48">Aspek Kinerja</th>
                    <th className="py-2 px-3">Capaian &amp; Rincian</th>
                    <th className="py-2 px-3 w-44 text-right">Ringkasan / Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-2 px-3 font-bold text-[#111827]">1. Kontrol Kerja Rutin</td>
                    <td className="py-2 px-3 text-[#374151]">
                      Selesai: <strong>{bundle.kontrolKerja.selesai}</strong> dari <strong>{bundle.kontrolKerja.totalTugas}</strong> tugas · Belum:{' '}
                      {bundle.kontrolKerja.belumSelesai} · Terlambat: {bundle.kontrolKerja.terlambat} kali
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-[#093275] tabular-nums">{bundle.kontrolKerja.persentase}% Selesai</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-bold text-[#111827]">2. Program Kerja</td>
                    <td className="py-2 px-3 text-[#374151]">
                      Disetujui: <strong>{bundle.programKerja.disetujui}</strong> dari <strong>{bundle.programKerja.total}</strong> program · Belum LPJ:{' '}
                      {bundle.programKerja.belumTerlaksana}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-[#093275] tabular-nums">
                      {bundle.programKerja.disetujui}/{bundle.programKerja.total} Disetujui
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-bold text-[#111827]">3. Laporan Pertanggungjawaban (LPJ)</td>
                    <td className="py-2 px-3 text-[#374151]">
                      LPJ Disetujui: <strong>{bundle.lpj.disetujui}</strong> dari <strong>{bundle.lpj.total}</strong> laporan
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-emerald-700 tabular-nums">
                      {bundle.lpj.disetujui}/{bundle.lpj.total} Disetujui
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-bold text-[#111827]">4. Rencana Anggaran Biaya (RAB)</td>
                    <td className="py-2 px-3 text-[#374151]">
                      {bundle.rab.totalPengajuan} item · Total Diajukan: {formatRupiah(bundle.rab.totalBiayaDiajukan)}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-emerald-700 tabular-nums">
                      Disetujui {formatRupiah(bundle.rab.totalBiayaDisetujui)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-bold text-[#111827]">5. Rekap Kehadiran (Absensi)</td>
                    <td className="py-2 px-3 text-[#374151]">
                      Hari Kerja: {bundle.kehadiran.hariKerja} · Hadir: <strong>{bundle.kehadiran.hadir}</strong> (TW:{' '}
                      {bundle.kehadiran.tepatWaktu}, Telat: {bundle.kehadiran.terlambat}) · Izin/Sakit/Cuti:{' '}
                      {bundle.kehadiran.izin}/{bundle.kehadiran.sakit}/{bundle.kehadiran.cuti} · Alpa: {bundle.kehadiran.tanpaKeterangan}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-[#093275] tabular-nums">
                      {bundle.kehadiran.hariKerja > 0
                        ? `${Math.round((bundle.kehadiran.hadir / bundle.kehadiran.hariKerja) * 100)}% Hadir`
                        : `${bundle.kehadiran.hadir} Hadir`}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-bold text-[#111827]">6. Keaktifan Mengikuti Kegiatan</td>
                    <td className="py-2 px-3 text-[#374151]">
                      Hadir (TTD): <strong>{bundle.kegiatan?.hadir ?? 0}</strong> dari <strong>{bundle.kegiatan?.total ?? 0}</strong> kegiatan · Izin:{' '}
                      {bundle.kegiatan?.izin ?? 0} · Belum Respon: {bundle.kegiatan?.belumRespon ?? 0}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-[#093275] tabular-nums">
                      {(bundle.kegiatan?.total ?? 0) > 0
                        ? `${bundle.kegiatan?.persentase ?? 0}% (${bundle.kegiatan?.hadir ?? 0}/${bundle.kegiatan?.total ?? 0})`
                        : '0 Kegiatan'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* D. Evaluasi Akhir & Rekomendasi */}
          <section className="space-y-2.5 text-xs break-inside-avoid">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#093275]">
                D. Catatan Evaluasi &amp; Rekomendasi Tindak Lanjut
              </h3>
              {bundle.evaluation.evaluatorName && (
                <span className="text-[11px] text-[#4B5563]">Verifikator / Penilai: {bundle.evaluation.evaluatorName}</span>
              )}
            </div>

            {canEvaluate && (!isFinalized || isAdmin) && (
              <form onSubmit={handleSaveEvaluation} className="print:hidden space-y-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Kelebihan / Capaian Pegawai</label>
                    <textarea
                      rows={2}
                      value={kelebihan}
                      onChange={(e) => setKelebihan(e.target.value)}
                      placeholder="Tuliskan kelebihan atau pencapaian menonjol..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Hal yang Perlu Ditingkatkan</label>
                    <textarea
                      rows={2}
                      value={perluDitingkatkan}
                      onChange={(e) => setPerluDitingkatkan(e.target.value)}
                      placeholder="Tuliskan area perbaikan..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Catatan Evaluator</label>
                    <textarea
                      rows={2}
                      value={catatanEvaluator}
                      onChange={(e) => setCatatanEvaluator(e.target.value)}
                      placeholder="Catatan tambahan evaluator..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Rekomendasi Tindak Lanjut</label>
                    <textarea
                      rows={2}
                      value={rekomendasi}
                      onChange={(e) => setRekomendasi(e.target.value)}
                      placeholder="Rekomendasi pelatihan, pembinaan, atau target berikutnya..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <label className="font-semibold">Status Evaluasi:</label>
                    <select
                      value={statusEvaluasi}
                      onChange={(e) => setStatusEvaluasi(e.target.value as RapotEvaluation['statusEvaluasi'])}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-semibold"
                    >
                      <option value="Draft">Draft</option>
                      <option value="Perlu Revisi">Perlu Revisi</option>
                      <option value="Selesai">Selesai</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold inline-flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Menyimpan...' : 'Simpan Evaluasi Rapot'}
                  </button>
                </div>
              </form>
            )}

            {/* Printable & Read-Only Systematic Table */}
            <div className={`${canEvaluate && (!isFinalized || isAdmin) ? 'hidden print:block' : 'block'} overflow-hidden border border-slate-300 rounded-xl print:rounded-none`}>
              <table className="w-full text-xs">
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="bg-slate-50 font-semibold text-[#4B5563] px-3 py-2.5 w-48 border-r border-slate-200 align-top">
                      Kelebihan / Capaian
                    </td>
                    <td className="px-3 py-2.5 text-[#111827] whitespace-pre-line">{evalValues.kelebihan || '-'}</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 font-semibold text-[#4B5563] px-3 py-2.5 border-r border-slate-200 align-top">
                      Hal Perlu Ditingkatkan
                    </td>
                    <td className="px-3 py-2.5 text-[#111827] whitespace-pre-line">{evalValues.perluDitingkatkan || '-'}</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 font-semibold text-[#4B5563] px-3 py-2.5 border-r border-slate-200 align-top">
                      Catatan Evaluator
                    </td>
                    <td className="px-3 py-2.5 text-[#111827] whitespace-pre-line">{evalValues.catatanEvaluator || '-'}</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 font-semibold text-[#4B5563] px-3 py-2.5 border-r border-slate-200 align-top">
                      Rekomendasi Tindak Lanjut
                    </td>
                    <td className="px-3 py-2.5 text-[#111827] whitespace-pre-line">{evalValues.rekomendasi || '-'}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {bundle.evaluation.isFinalized && (
              <div className="flex items-center gap-2 text-emerald-700 font-semibold pt-1">
                <CheckCircle2 className="w-4 h-4" />
                <span>Rapot ini telah difinalisasi oleh {bundle.evaluation.finalizedBy} pada {bundle.evaluation.finalizedAt}.</span>
              </div>
            )}
          </section>

          {/* E. Pengesahan / Kolom Tanda Tangan */}
          <section className="pt-4 border-t border-slate-200 break-inside-avoid">
            <div className="grid grid-cols-2 gap-6 text-xs text-center">
              <div className="space-y-14">
                <div>
                  <p className="text-[#4B5563]">Pegawai yang Dinilai,</p>
                </div>
                <div>
                  <p className="font-bold text-[#111827] underline underline-offset-4">{bundle.staff.namaLengkap}</p>
                  <p className="text-[11px] text-[#6B7280]">{bundle.staff.jabatan}</p>
                </div>
              </div>
              <div className="space-y-14">
                <div>
                  <p className="text-[#4B5563]">Dicetak tanggal {formatTanggalID(now.isoDate)}</p>
                  <p className="font-semibold text-[#111827]">Verifikator / Penilai (Khusus KPI),</p>
                </div>
                <div>
                  <p className="font-bold text-[#111827] underline underline-offset-4">
                    {bundle.evaluation.evaluatorName || bundle.evaluation.finalizedBy || '________________________'}
                  </p>
                  <p className="text-[11px] text-[#6B7280]">{schoolName}</p>
                </div>
              </div>
            </div>
          </section>
        </article>
      )}
    </div>
  );
};
