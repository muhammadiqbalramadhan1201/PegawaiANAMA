import React, { useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, FileText, History, RefreshCw, Search } from 'lucide-react';
import { useRegisterBackOverlay } from '../../hooks/useDashboardBackNavigation';
import { formatRupiah, getStatusBadgeClass } from '../../lib/utils';
import type { PayrollRecord, PayrollSignature, SchoolSettings, StaffProfile } from '../../types/app';
import { SlipGajiModal } from '../SlipGajiModal';

interface AdminRiwayatGajiProps {
  school: SchoolSettings;
  staffList: StaffProfile[];
  payrollList: PayrollRecord[];
  signatures?: PayrollSignature[];
  onRefresh?: () => Promise<void>;
}

export const AdminRiwayatGaji: React.FC<AdminRiwayatGajiProps> = ({
  school,
  staffList,
  payrollList,
  signatures = [],
  onRefresh,
}) => {
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
  const [selectedSlip, setSelectedSlip] = useState<PayrollRecord | null>(null);
  const [staffSearch, setStaffSearch] = useState('');
  const [staffStatusFilter, setStaffStatusFilter] = useState<'ALL' | 'Aktif' | 'Nonaktif'>('ALL');

  const [taFilter, setTaFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DRAFT' | 'DIPUBLIKASIKAN'>('ALL');
  const [ttdFilter, setTtdFilter] = useState<'ALL' | 'SIGNED' | 'UNSIGNED'>('ALL');
  const [detailSearch, setDetailSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const staffById = useMemo(() => {
    const m = new Map<string, StaffProfile>();
    for (const s of staffList) m.set(s.id, s);
    return m;
  }, [staffList]);

  const selectedStaff = useMemo(
    () => (selectedStaffId ? staffById.get(selectedStaffId) ?? null : null),
    [selectedStaffId, staffById]
  );

  useRegisterBackOverlay(Boolean(selectedSlip), () => setSelectedSlip(null));
  useRegisterBackOverlay(Boolean(selectedStaff), () => {
    setSelectedStaffId(null);
    setDetailSearch('');
  });

  const sigByPayrollId = useMemo(() => {
    const m = new Map<string, PayrollSignature>();
    for (const sig of signatures) {
      if (sig.payrollId) m.set(sig.payrollId, sig);
    }
    return m;
  }, [signatures]);

  const payrollStatsByStaff = useMemo(() => {
    const map = new Map<
      string,
      { count: number; total: number; signed: number; unsigned: number; latestLabel: string; latestKey: number }
    >();
    for (const p of payrollList) {
      const cur = map.get(p.staffId) ?? {
        count: 0,
        total: 0,
        signed: 0,
        unsigned: 0,
        latestLabel: '-',
        latestKey: 0,
      };
      cur.count += 1;
      cur.total += Number(p.totalMukafaah) || 0;
      if (p.isSigned) cur.signed += 1;
      else cur.unsigned += 1;
      const key = p.tahun * 100 + p.bulan;
      if (key >= cur.latestKey) {
        cur.latestKey = key;
        cur.latestLabel = p.periodeLabel || '-';
      }
      map.set(p.staffId, cur);
    }
    return map;
  }, [payrollList]);

  const directoryRows = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return [...staffList]
      .filter((s) => {
        if (staffStatusFilter !== 'ALL' && s.statusPegawai !== staffStatusFilter) return false;
        if (q) {
          const hay = `${s.namaLengkap} ${s.jabatan} ${s.jenisPegawai}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.namaLengkap.localeCompare(b.namaLengkap))
      .map((staff) => ({
        staff,
        stats: payrollStatsByStaff.get(staff.id) ?? {
          count: 0,
          total: 0,
          signed: 0,
          unsigned: 0,
          latestLabel: '-',
          latestKey: 0,
        },
      }));
  }, [staffList, staffSearch, staffStatusFilter, payrollStatsByStaff]);

  const overallSummary = useMemo(() => {
    let totalSlips = 0;
    let totalAmount = 0;
    let signed = 0;
    let unsigned = 0;
    for (const row of directoryRows) {
      totalSlips += row.stats.count;
      totalAmount += row.stats.total;
      signed += row.stats.signed;
      unsigned += row.stats.unsigned;
    }
    return {
      staffCount: directoryRows.length,
      totalSlips,
      totalAmount,
      signed,
      unsigned,
    };
  }, [directoryRows]);

  const taOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of payrollList) {
      if (selectedStaff && p.staffId !== selectedStaff.id) continue;
      if (p.tahunAjaran) set.add(p.tahunAjaran);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [payrollList, selectedStaff]);

  const filteredStaffPayrolls = useMemo(() => {
    if (!selectedStaff) return [];
    const q = detailSearch.trim().toLowerCase();
    return payrollList
      .filter((p) => {
        if (p.staffId !== selectedStaff.id) return false;
        if (taFilter !== 'ALL' && p.tahunAjaran !== taFilter) return false;
        if (statusFilter !== 'ALL' && p.statusPayroll !== statusFilter) return false;
        if (ttdFilter === 'SIGNED' && !p.isSigned) return false;
        if (ttdFilter === 'UNSIGNED' && p.isSigned) return false;
        if (q) {
          const hay = `${p.periodeLabel || ''} ${p.tahunAjaran || ''} ${p.statusPayroll || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.tahun * 100 + b.bulan - (a.tahun * 100 + a.bulan));
  }, [payrollList, selectedStaff, taFilter, statusFilter, ttdFilter, detailSearch]);

  const detailSummary = useMemo(() => {
    let totalAmount = 0;
    let signedCount = 0;
    let unsignedCount = 0;
    for (const p of filteredStaffPayrolls) {
      totalAmount += Number(p.totalMukafaah) || 0;
      if (p.isSigned) signedCount++;
      else unsignedCount++;
    }
    return {
      count: filteredStaffPayrolls.length,
      totalAmount,
      signedCount,
      unsignedCount,
    };
  }, [filteredStaffPayrolls]);

  const handleManualRefresh = async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const openStaffDetail = (staffId: string) => {
    setTaFilter('ALL');
    setStatusFilter('ALL');
    setTtdFilter('ALL');
    setDetailSearch('');
    setSelectedStaffId(staffId);
  };

  if (selectedStaff) {
    return (
      <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-start gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedStaffId(null);
                setDetailSearch('');
              }}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#093275] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Kembali
            </button>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#1F2937] flex items-center gap-2 truncate">
                <History className="w-4 h-4 text-[#093275] shrink-0" />
                <span className="truncate">Riwayat Gaji — {selectedStaff.namaLengkap}</span>
              </h2>
              <p className="text-xs text-[#6B7280] mt-0.5 truncate">
                {selectedStaff.jabatan} · {selectedStaff.jenisPegawai}
              </p>
            </div>
          </div>
          {onRefresh && (
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1F2937] self-start sm:self-auto shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-[10px] font-bold text-[#6B7280] uppercase mb-1">
              Tahun Ajaran
            </label>
            <select
              value={taFilter}
              onChange={(e) => setTaFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
            >
              <option value="ALL">Semua TA</option>
              {taOptions.map((ta) => (
                <option key={ta} value={ta}>
                  {ta}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#6B7280] uppercase mb-1">
              Status Payroll
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'DRAFT' | 'DIPUBLIKASIKAN')}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
            >
              <option value="ALL">Semua Status</option>
              <option value="DIPUBLIKASIKAN">Dipublikasikan</option>
              <option value="DRAFT">Draft</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#6B7280] uppercase mb-1">
              Status TTD
            </label>
            <select
              value={ttdFilter}
              onChange={(e) => setTtdFilter(e.target.value as 'ALL' | 'SIGNED' | 'UNSIGNED')}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
            >
              <option value="ALL">Semua</option>
              <option value="SIGNED">Sudah TTD</option>
              <option value="UNSIGNED">Belum TTD</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#6B7280] uppercase mb-1">
              Cari Periode
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={detailSearch}
                onChange={(e) => setDetailSearch(e.target.value)}
                placeholder="Cari bulan / TA..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[11px] text-[#6B7280] block">Jumlah Slip</span>
            <strong className="text-lg font-extrabold text-[#1F2937] font-mono-tabular">
              {detailSummary.count}
            </strong>
          </div>
          <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200">
            <span className="text-[11px] text-[#093275] block">Total Mukafaah</span>
            <strong className="text-base sm:text-lg font-extrabold text-[#093275] font-mono-tabular">
              {formatRupiah(detailSummary.totalAmount)}
            </strong>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <span className="text-[11px] text-emerald-800 block">Sudah TTD</span>
            <strong className="text-lg font-extrabold text-emerald-900 font-mono-tabular">
              {detailSummary.signedCount}
            </strong>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
            <span className="text-[11px] text-amber-800 block">Belum TTD</span>
            <strong className="text-lg font-extrabold text-amber-900 font-mono-tabular">
              {detailSummary.unsignedCount}
            </strong>
          </div>
        </div>

        {/* Slips List */}
        <div className="space-y-2.5 text-xs">
          {filteredStaffPayrolls.length === 0 ? (
            <p className="text-center text-[#6B7280] py-10">
              Belum ada riwayat penggajian untuk pegawai ini pada filter yang dipilih.
            </p>
          ) : (
            filteredStaffPayrolls.map((p) => (
              <div
                key={p.id}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="font-bold text-[#1F2937] text-sm">{p.periodeLabel}</div>
                  <div className="text-[11px] text-[#6B7280]">
                    Hadir: {p.jumlahHadir || 0} · Tepat Waktu: {p.jumlahTepatWaktu || 0} · Tahun Ajaran:{' '}
                    {p.tahunAjaran}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${getStatusBadgeClass(p.statusPayroll)}`}>
                      {p.statusPayroll}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                        p.isSigned
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {p.isSigned ? `Sudah TTD (${p.signedAt || '-'})` : 'Belum TTD'}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col sm:items-end gap-2 shrink-0">
                  <div className="text-left sm:text-right">
                    <div className="text-[11px] text-[#6B7280]">Total Mukafaah</div>
                    <div className="text-base font-extrabold font-mono-tabular text-[#093275]">
                      {formatRupiah(p.totalMukafaah)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedSlip(p)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#093275] hover:bg-[#062152] text-white text-[11px] font-semibold whitespace-nowrap transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Lihat Slip Gaji
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <SlipGajiModal
          payroll={selectedSlip}
          school={school}
          signature={selectedSlip ? sigByPayrollId.get(selectedSlip.id) || null : null}
          employeeEmail={selectedSlip ? selectedSlip.email || selectedStaff.email || '' : ''}
          employeePendidikan={selectedSlip ? selectedSlip.pendidikan || selectedStaff.pendidikanTerakhir || '' : ''}
          onClose={() => setSelectedSlip(null)}
        />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-[#1F2937] flex items-center gap-2">
            <History className="w-4 h-4 text-[#093275] shrink-0" />
            <span>Riwayat Gaji Pegawai</span>
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Klik nama pegawai untuk membuka rincian riwayat slip mukafaah
          </p>
        </div>
        {onRefresh && (
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1F2937] self-start sm:self-auto shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        )}
      </div>

      {/* Directory Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="sm:col-span-2 relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={staffSearch}
            onChange={(e) => setStaffSearch(e.target.value)}
            placeholder="Cari nama pegawai, jabatan, atau jenis pegawai..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs"
          />
        </div>
        <select
          value={staffStatusFilter}
          onChange={(e) => setStaffStatusFilter(e.target.value as 'ALL' | 'Aktif' | 'Nonaktif')}
          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
        >
          <option value="ALL">Semua Status Pegawai</option>
          <option value="Aktif">Aktif</option>
          <option value="Nonaktif">Nonaktif</option>
        </select>
      </div>

      {/* Compact Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <span className="text-[11px] text-[#6B7280] block">Total Pegawai</span>
          <strong className="text-lg font-extrabold text-[#1F2937] font-mono-tabular">
            {overallSummary.staffCount}
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200">
          <span className="text-[11px] text-[#093275] block">Total Slip Tercatat</span>
          <strong className="text-lg font-extrabold text-[#093275] font-mono-tabular">
            {overallSummary.totalSlips}
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
          <span className="text-[11px] text-emerald-800 block">Sudah TTD</span>
          <strong className="text-lg font-extrabold text-emerald-900 font-mono-tabular">
            {overallSummary.signed}
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
          <span className="text-[11px] text-amber-800 block">Belum TTD</span>
          <strong className="text-lg font-extrabold text-amber-900 font-mono-tabular">
            {overallSummary.unsigned}
          </strong>
        </div>
      </div>

      {/* Employee Directory Table */}
      <div className="overflow-x-auto border border-slate-200 rounded-2xl text-xs">
        <table className="w-full text-left border-collapse">
          <thead className="bg-[#093275] text-white">
            <tr>
              <th className="py-3 px-3.5 w-10 text-center">No</th>
              <th className="py-3 px-3.5">Nama Pegawai</th>
              <th className="py-3 px-3.5">Jabatan</th>
              <th className="py-3 px-3.5 text-center">Jumlah Slip</th>
              <th className="py-3 px-3.5 text-center">TTD</th>
              <th className="py-3 px-3.5">Periode Terakhir</th>
              <th className="py-3 px-3.5 text-right">Total Mukafaah</th>
              <th className="py-3 px-3.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {directoryRows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-[#6B7280]">
                  Tidak ada pegawai yang sesuai pencarian.
                </td>
              </tr>
            ) : (
              directoryRows.map(({ staff, stats }, idx) => (
                <tr
                  key={staff.id}
                  onClick={() => openStaffDetail(staff.id)}
                  className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                >
                  <td className="py-3 px-3.5 text-center font-mono-tabular text-[#6B7280]">{idx + 1}</td>
                  <td className="py-3 px-3.5">
                    <div className="font-bold text-[#1F2937]">{staff.namaLengkap}</div>
                    <div className="text-[10px] text-[#6B7280]">{staff.jenisPegawai}</div>
                  </td>
                  <td className="py-3 px-3.5 text-[#374151]">{staff.jabatan}</td>
                  <td className="py-3 px-3.5 text-center font-mono-tabular font-semibold text-[#1F2937]">
                    {stats.count}
                  </td>
                  <td className="py-3 px-3.5 text-center whitespace-nowrap">
                    {stats.count === 0 ? (
                      <span className="text-[#6B7280]">-</span>
                    ) : (
                      <span className="font-mono-tabular text-[11px]">
                        <span className="font-bold text-emerald-700">{stats.signed}</span>
                        <span className="text-[#6B7280]"> / {stats.count}</span>
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3.5 text-[#374151] whitespace-nowrap">{stats.latestLabel}</td>
                  <td className="py-3 px-3.5 text-right font-mono-tabular font-bold text-[#093275] whitespace-nowrap">
                    {formatRupiah(stats.total)}
                  </td>
                  <td className="py-3 px-3.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openStaffDetail(staff.id);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#093275] text-[11px] font-semibold transition-colors"
                    >
                      Buka
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
