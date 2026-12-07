import React, { useEffect, useMemo, useState } from 'react';
import { CreditCard, Download, Save, Send, Users } from 'lucide-react';
import { savePayrollBatch } from '../../lib/apiService';
import { downloadPayrollPembayaranPdf, downloadPayrollRecapPdf } from '../../lib/pdf';
import {
  computePayrollTotal,
  formatRupiah,
  getAcademicYearOptions,
  getAttendancePeriodDates,
  getCurrentAcademicYear,
  getJakartaDateParts,
  getStatusBadgeClass,
  NAMA_BULAN,
  sanitizeId,
} from '../../lib/utils';
import type { AttendanceRecord, PayrollRecord, StaffProfile } from '../../types/app';

interface AdminPenggajianProps {
  schoolName: string;
  staffList: StaffProfile[];
  attendanceList: AttendanceRecord[];
  payrollList: PayrollRecord[];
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
  onRefresh,
  onFeedback,
}) => {
  const now = getJakartaDateParts();
  const [bulan, setBulan] = useState(now.month);
  const [tahun, setTahun] = useState(now.year);
  const [tahunAjaran, setTahunAjaran] = useState(getCurrentAcademicYear());
  const [includeAdmin, setIncludeAdmin] = useState(true);
  const [drafts, setDrafts] = useState<PayrollRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [pembayaranMode, setPembayaranMode] = useState(false);

  const periodDates = useMemo(() => new Set(getAttendancePeriodDates(bulan, tahun)), [bulan, tahun]);

  // Build rows from saved period, or carry over previous period draft, or staff defaults
  useEffect(() => {
    const prevBulan = bulan === 1 ? 12 : bulan - 1;
    const prevTahun = bulan === 1 ? tahun - 1 : tahun;

    const eligibleStaff = staffList.filter(
      (s) => s.statusPegawai === 'Aktif' && (includeAdmin || s.role !== 'Admin')
    );

    const rows: PayrollRecord[] = eligibleStaff.map((s) => {
      const existing = payrollList.find((p) => p.staffId === s.id && p.bulan === bulan && p.tahun === tahun);
      const prev = payrollList.find((p) => p.staffId === s.id && p.bulan === prevBulan && p.tahun === prevTahun);

      const attInPeriod = attendanceList.filter((a) => a.staffId === s.id && periodDates.has(a.tanggal));
      const hCount = attInPeriod.length;
      const twCount = attInPeriod.filter(
        (a) => a.statusMasuk === 'Tepat Waktu' || a.statusMasuk === 'Masuk Hari Libur'
      ).length;

      if (existing) {
        return {
          ...existing,
          staffUid: s.uid || existing.staffUid || '',
          email: s.email || existing.email || '',
          pendidikan: existing.pendidikan || prev?.pendidikan || s.pendidikanTerakhir || '',
          jabatan: existing.jabatan || s.jabatan || '',
          noRekening: s.noRekening || existing.noRekening || '',
          namaBank: s.namaBank || existing.namaBank || '',
        };
      }

      const base: PayrollRecord = {
        id: sanitizeId(`${s.id}_${tahun}_${bulan}`),
        staffId: s.id,
        staffUid: s.uid || '',
        nama: s.namaLengkap,
        email: s.email,
        pendidikan: prev?.pendidikan ?? s.pendidikanTerakhir ?? '',
        jabatan: prev?.jabatan ?? s.jabatan ?? '',
        bulan,
        tahun,
        tahunAjaran,
        periodeLabel: `${NAMA_BULAN[bulan - 1]} ${tahun}`,
        waktuKerja: `${s.jenisPegawai}`,
        jumlahHadir: hCount,
        jumlahTepatWaktu: twCount,
        gajiPokok: prev?.gajiPokok ?? s.gajiPokokDefault ?? 0,
        tarifKehadiran: prev?.tarifKehadiran ?? s.tarifKehadiranDefault ?? 0,
        tunjanganKehadiran: 0,
        tunjanganPendidikan: prev?.tunjanganPendidikan ?? s.tunjanganPendidikanDefault ?? 0,
        tunjanganJabatan: prev?.tunjanganJabatan ?? s.tunjanganJabatanDefault ?? 0,
        tarifFreelance: prev?.tarifFreelance ?? s.tarifFreelanceDefault ?? 0,
        jumlahFreelance: 0,
        pengajarFreelance: 0,
        kasbon: 0,
        fasilitasNonTunai: prev?.fasilitasNonTunai ?? s.fasilitasNonTunaiDefault ?? 0,
        tarifLembur: prev?.tarifLembur ?? s.tarifLemburDefault ?? 0,
        jumlahLembur: 0,
        lembur: 0,
        totalMukafaah: 0,
        noRekening: s.noRekening || '',
        namaBank: s.namaBank || '',
        statusPayroll: 'DRAFT',
        isSigned: false,
        createdBy: '',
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

    setDrafts(rows);
  }, [bulan, tahun, tahunAjaran, includeAdmin, staffList, payrollList, attendanceList, periodDates]);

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
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">Gaji Pokok</label>
                    <NumInput
                      value={r.gajiPokok}
                      onChange={(v) => updateRowField(r.staffId, 'gajiPokok', v)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-mono-tabular text-right"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B7280] mb-1">TW (Hari Tepat Waktu)</label>
                    <NumInput
                      value={r.jumlahTepatWaktu || 0}
                      onChange={(v) => updateRowField(r.staffId, 'jumlahTepatWaktu', v)}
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
                    <td className="py-2 px-2 text-right font-mono-tabular">{r.jumlahHadir}</td>
                    <td className="py-2 px-2 text-right font-mono-tabular">
                      <NumInput
                        value={r.jumlahTepatWaktu || 0}
                        onChange={(v) => updateRowField(r.staffId, 'jumlahTepatWaktu', v)}
                        className="w-14 px-1.5 py-1 border border-slate-300 rounded text-right font-mono-tabular"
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
                          title="Jumlah"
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
            </table>
          </div>
        </>
      )}
    </div>
  );
};
