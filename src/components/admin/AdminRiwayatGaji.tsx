import React, { useMemo, useState } from 'react';
import { History, RefreshCw, Search } from 'lucide-react';
import { formatRupiah, getStatusBadgeClass } from '../../lib/utils';
import type { PayrollRecord, StaffProfile } from '../../types/app';

interface AdminRiwayatGajiProps {
  staffList: StaffProfile[];
  payrollList: PayrollRecord[];
  onRefresh?: () => Promise<void>;
}

export const AdminRiwayatGaji: React.FC<AdminRiwayatGajiProps> = ({
  staffList,
  payrollList,
  onRefresh,
}) => {
  const [selectedStaffId, setSelectedStaffId] = useState<string>('ALL');
  const [taFilter, setTaFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DRAFT' | 'DIPUBLIKASIKAN'>('ALL');
  const [ttdFilter, setTtdFilter] = useState<'ALL' | 'SIGNED' | 'UNSIGNED'>('ALL');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const sortedStaff = useMemo(
    () => [...staffList].sort((a, b) => a.namaLengkap.localeCompare(b.namaLengkap)),
    [staffList]
  );

  const staffById = useMemo(() => {
    const m = new Map<string, StaffProfile>();
    for (const s of staffList) m.set(s.id, s);
    return m;
  }, [staffList]);

  const selectedStaff = useMemo(
    () => (selectedStaffId === 'ALL' ? null : staffById.get(selectedStaffId) ?? null),
    [selectedStaffId, staffById]
  );

  const taOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of payrollList) {
      if (p.tahunAjaran) set.add(p.tahunAjaran);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [payrollList]);

  const filteredPayrolls = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payrollList
      .filter((p) => {
        if (selectedStaffId !== 'ALL' && p.staffId !== selectedStaffId) return false;
        if (taFilter !== 'ALL' && p.tahunAjaran !== taFilter) return false;
        if (statusFilter !== 'ALL' && p.statusPayroll !== statusFilter) return false;
        if (ttdFilter === 'SIGNED' && !p.isSigned) return false;
        if (ttdFilter === 'UNSIGNED' && p.isSigned) return false;
        if (q) {
          const st = staffById.get(p.staffId);
          const hay = `${st?.namaLengkap || p.nama || ''} ${st?.jabatan || ''} ${p.periodeLabel || ''} ${p.tahunAjaran || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const periodCmp = b.tahun * 100 + b.bulan - (a.tahun * 100 + a.bulan);
        if (periodCmp !== 0) return periodCmp;
        const nameA = staffById.get(a.staffId)?.namaLengkap || a.nama || '';
        const nameB = staffById.get(b.staffId)?.namaLengkap || b.nama || '';
        return nameA.localeCompare(nameB);
      });
  }, [payrollList, selectedStaffId, taFilter, statusFilter, ttdFilter, search, staffById]);

  const summary = useMemo(() => {
    let totalAmount = 0;
    let signedCount = 0;
    let unsignedCount = 0;
    for (const p of filteredPayrolls) {
      totalAmount += Number(p.totalMukafaah) || 0;
      if (p.isSigned) signedCount++;
      else unsignedCount++;
    }
    return {
      count: filteredPayrolls.length,
      totalAmount,
      signedCount,
      unsignedCount,
    };
  }, [filteredPayrolls]);

  const handleManualRefresh = async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-[#1F2937] flex items-center gap-2">
            <History className="w-4 h-4 text-[#093275] shrink-0" />
            <span>
              Riwayat Gaji
              {selectedStaff ? ` — ${selectedStaff.namaLengkap}` : ''}
            </span>
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            {selectedStaff
              ? `${selectedStaff.jabatan} · Rekam jejak slip mukafaah pegawai`
              : 'Rekam jejak slip mukafaah seluruh pegawai lintas periode'}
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

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="lg:col-span-2">
          <label className="block text-[10px] font-bold text-[#6B7280] uppercase mb-1">
            Pilih Pegawai
          </label>
          <select
            value={selectedStaffId}
            onChange={(e) => setSelectedStaffId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
          >
            <option value="ALL">Semua Pegawai ({staffList.length})</option>
            {sortedStaff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.namaLengkap} — {s.jabatan}
              </option>
            ))}
          </select>
        </div>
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
      </div>

      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama pegawai, jabatan, atau periode gaji..."
          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs"
        />
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <span className="text-[11px] text-[#6B7280] block">Jumlah Slip</span>
          <strong className="text-lg font-extrabold text-[#1F2937] font-mono-tabular">
            {summary.count}
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200">
          <span className="text-[11px] text-[#093275] block">Total Mukafaah</span>
          <strong className="text-base sm:text-lg font-extrabold text-[#093275] font-mono-tabular">
            {formatRupiah(summary.totalAmount)}
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
          <span className="text-[11px] text-emerald-800 block">Sudah TTD</span>
          <strong className="text-lg font-extrabold text-emerald-900 font-mono-tabular">
            {summary.signedCount}
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
          <span className="text-[11px] text-amber-800 block">Belum TTD</span>
          <strong className="text-lg font-extrabold text-amber-900 font-mono-tabular">
            {summary.unsignedCount}
          </strong>
        </div>
      </div>

      {/* List */}
      <div className="space-y-2.5 text-xs">
        {filteredPayrolls.length === 0 ? (
          <p className="text-center text-[#6B7280] py-10">
            Belum ada riwayat penggajian pada filter yang dipilih.
          </p>
        ) : (
          filteredPayrolls.map((p) => {
            const st = staffById.get(p.staffId);
            return (
              <div
                key={p.id}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-bold text-[#1F2937] text-sm">{p.periodeLabel}</span>
                    {selectedStaffId === 'ALL' && (
                      <span className="text-xs font-semibold text-[#093275]">
                        · {st?.namaLengkap || p.nama || '-'}
                        {st?.jabatan ? ` (${st.jabatan})` : ''}
                      </span>
                    )}
                  </div>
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
                <div className="text-left sm:text-right shrink-0">
                  <div className="text-[11px] text-[#6B7280]">Total Mukafaah</div>
                  <div className="text-base font-extrabold font-mono-tabular text-[#093275]">
                    {formatRupiah(p.totalMukafaah)}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
