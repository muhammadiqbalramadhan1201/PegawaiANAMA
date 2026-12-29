import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  Paperclip,
  RefreshCw,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  deleteAttendanceRecord,
  deleteCutiRecord,
  deleteIzinRecord,
  reviewCutiStage1Admin,
  reviewIzinRequest,
  updateAttendanceRecord,
  updateCutiRecord,
  updateIzinRecord,
} from '../../lib/apiService';
import { downloadSuratCutiPdf, downloadSuratIzinPdf } from '../../lib/pdf';
import {
  formatTanggalID,
  getAcademicYearOptions,
  getAttendancePeriodDates,
  getCurrentAcademicYear,
  getJakartaDateParts,
  getStatusBadgeClass,
  NAMA_BULAN,
  sanitizeSafeUrl,
} from '../../lib/utils';
import type { AttendanceRecord, CutiRequest, IzinRequest, StaffProfile } from '../../types/app';
import { useRegisterBackOverlay } from '../../hooks/useDashboardBackNavigation';
import { DokumentasiModal, type DokumentasiPreviewItem } from '../DokumentasiModal';
import { SuratPerizinanModal, type SuratPerizinanTarget } from '../SuratPerizinanModal';

interface AdminRiwayatKehadiranProps {
  schoolName: string;
  schoolLogoUrl?: string;
  staffList: StaffProfile[];
  attendanceList: AttendanceRecord[];
  izinList: IzinRequest[];
  cutiList: CutiRequest[];
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

export const AdminRiwayatKehadiran: React.FC<AdminRiwayatKehadiranProps> = ({
  schoolName,
  schoolLogoUrl = '',
  staffList,
  attendanceList,
  izinList,
  cutiList,
  onRefresh,
  onFeedback,
}) => {
  const [selectedStaffId, setSelectedStaffId] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [riwayatTab, setRiwayatTab] = useState<'absensi' | 'perizinan'>('absensi');
  const [attTaFilter, setAttTaFilter] = useState<string>(getCurrentAcademicYear());
  const [attMonthFilter, setAttMonthFilter] = useState<number | 'ALL'>('ALL');
  const [refreshing, setRefreshing] = useState(false);

  const [editingAtt, setEditingAtt] = useState<AttendanceRecord | null>(null);
  const [editAttForm, setEditAttForm] = useState({
    tanggal: '',
    jamCheckIn: '',
    jamCheckOut: '',
    statusMasuk: 'Tepat Waktu',
    statusPulang: '',
    statusHari: 'Sudah Check Out',
    lokasiMasukNama: '',
    materiPengajaran: '',
  });
  const [savingAtt, setSavingAtt] = useState(false);
  const [confirmDeleteAtt, setConfirmDeleteAtt] = useState<AttendanceRecord | null>(null);
  const [deletingAtt, setDeletingAtt] = useState(false);

  const [editingIzin, setEditingIzin] = useState<IzinRequest | null>(null);
  const [editIzinForm, setEditIzinForm] = useState({
    tanggal: '',
    jenisIzin: 'Sakit',
    alasan: '',
    tugasDilimpahkan: '',
    status: 'MENUNGGU' as IzinRequest['status'],
    catatanAdmin: '',
  });
  const [savingIzin, setSavingIzin] = useState(false);
  const [confirmDeleteIzin, setConfirmDeleteIzin] = useState<IzinRequest | null>(null);
  const [deletingIzin, setDeletingIzin] = useState(false);

  const [editingCuti, setEditingCuti] = useState<CutiRequest | null>(null);
  const [editCutiForm, setEditCutiForm] = useState({
    tanggalMulai: '',
    tanggalBerakhir: '',
    jumlahHari: 1,
    jenisCuti: 'Cuti Tahunan',
    alasan: '',
    tugasDilimpahkan: '',
    statusKepalaUnit: 'MENUNGGU' as CutiRequest['statusKepalaUnit'],
    statusAdmin: 'MENUNGGU' as CutiRequest['statusAdmin'],
    catatanAdmin: '',
  });
  const [savingCuti, setSavingCuti] = useState(false);
  const [confirmDeleteCuti, setConfirmDeleteCuti] = useState<CutiRequest | null>(null);
  const [deletingCuti, setDeletingCuti] = useState(false);

  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);
  const [docPreview, setDocPreview] = useState<DokumentasiPreviewItem | null>(null);
  const [viewingPermitForm, setViewingPermitForm] = useState<SuratPerizinanTarget | null>(null);

  useRegisterBackOverlay(Boolean(viewingPermitForm), () => setViewingPermitForm(null));
  useRegisterBackOverlay(Boolean(editingAtt), () => setEditingAtt(null));
  useRegisterBackOverlay(Boolean(confirmDeleteAtt), () => setConfirmDeleteAtt(null));
  useRegisterBackOverlay(Boolean(editingIzin), () => setEditingIzin(null));
  useRegisterBackOverlay(Boolean(confirmDeleteIzin), () => setConfirmDeleteIzin(null));
  useRegisterBackOverlay(Boolean(editingCuti), () => setEditingCuti(null));
  useRegisterBackOverlay(Boolean(confirmDeleteCuti), () => setConfirmDeleteCuti(null));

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

  const q = search.trim().toLowerCase();

  const { filteredAtt, periodDescription, totalTepat, totalTelat } = useMemo(() => {
    const [startYearStr, endYearStr] = attTaFilter.split('/');
    const startYear = Number(startYearStr) || getJakartaDateParts().year;
    const endYear = Number(endYearStr) || startYear + 1;

    let minIso = `${startYear}-07-01`;
    let maxIso = `${endYear}-06-30`;
    let periodSet: Set<string> | null = null;
    let desc = '';

    if (attMonthFilter === 'ALL') {
      desc = `Tahun Ajaran ${attTaFilter} (Juli ${startYear} – Juni ${endYear})`;
    } else {
      const targetYear = attMonthFilter >= 7 ? startYear : endYear;
      periodSet = new Set(getAttendancePeriodDates(attMonthFilter, targetYear));
      const prevMonthName = NAMA_BULAN[attMonthFilter === 1 ? 11 : attMonthFilter - 2];
      const currMonthName = NAMA_BULAN[attMonthFilter - 1];
      desc = `Periode 26 ${prevMonthName} s/d 25 ${currMonthName} ${targetYear}`;
    }

    const list = attendanceList
      .filter((a) => {
        if (selectedStaffId !== 'ALL' && a.staffId !== selectedStaffId) return false;
        if (periodSet) {
          if (!periodSet.has(a.tanggal)) return false;
        } else {
          if (a.tanggal < minIso || a.tanggal > maxIso) return false;
        }
        if (q) {
          const stName = (staffById.get(a.staffId)?.namaLengkap || a.staffNama || '').toLowerCase();
          const hay = `${stName} ${a.lokasiMasukNama || ''} ${a.statusMasuk || ''} ${a.materiPengajaran || ''} ${a.alasanTerlambat || ''} ${a.alasanMasukLibur || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const cmp = b.tanggal.localeCompare(a.tanggal);
        if (cmp !== 0) return cmp;
        return (b.jamCheckIn || '').localeCompare(a.jamCheckIn || '');
      });

    return {
      filteredAtt: list,
      periodDescription: desc,
      totalTepat: list.filter((a) => a.statusMasuk === 'Tepat Waktu').length,
      totalTelat: list.filter((a) => a.statusMasuk === 'Terlambat').length,
    };
  }, [attendanceList, attTaFilter, attMonthFilter, selectedStaffId, q, staffById]);

  const filteredCuti = useMemo(
    () =>
      cutiList
        .filter((c) => {
          if (selectedStaffId !== 'ALL' && c.staffId !== selectedStaffId) return false;
          if (q) {
            const stName = (staffById.get(c.staffId)?.namaLengkap || c.nama || '').toLowerCase();
            const hay = `${stName} ${c.jenisCuti || ''} ${c.alasan || ''} ${c.penggantiNama || ''} ${c.statusAkhir || ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .sort((a, b) => b.tanggalMulai.localeCompare(a.tanggalMulai)),
    [cutiList, selectedStaffId, q, staffById]
  );

  const filteredIzin = useMemo(
    () =>
      izinList
        .filter((i) => {
          if (selectedStaffId !== 'ALL' && i.staffId !== selectedStaffId) return false;
          if (q) {
            const stName = (staffById.get(i.staffId)?.namaLengkap || i.nama || '').toLowerCase();
            const hay = `${stName} ${i.jenisIzin || ''} ${i.alasan || ''} ${i.penggantiNama || ''} ${i.status || ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .sort((a, b) => b.tanggal.localeCompare(a.tanggal)),
    [izinList, selectedStaffId, q, staffById]
  );

  const handleManualRefresh = async () => {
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
            <CalendarClock className="w-4 h-4 text-[#093275] shrink-0" />
            <span>
              Riwayat Kehadiran &amp; Perizinan
              {selectedStaff ? ` — ${selectedStaff.namaLengkap}` : ''}
            </span>
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
            {selectedStaff ? `${selectedStaff.jabatan} · ` : 'Semua pegawai · '}
            {filteredAtt.length} absensi · {filteredCuti.length + filteredIzin.length} perizinan
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleManualRefresh()}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1F2937] self-start sm:self-auto shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Staff Selector & Search */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        <div>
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
            Cari Catatan
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama pegawai, lokasi, alasan, atau status..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setRiwayatTab('absensi')}
          className={`flex-1 min-w-[160px] py-2.5 px-3.5 rounded-xl text-xs font-bold transition-colors ${
            riwayatTab === 'absensi'
              ? 'bg-[#093275] text-white shadow-sm'
              : 'bg-slate-50 text-[#1F2937] border border-slate-200 hover:bg-slate-100'
          }`}
        >
          Riwayat Absensi ({filteredAtt.length})
        </button>
        <button
          type="button"
          onClick={() => setRiwayatTab('perizinan')}
          className={`flex-1 min-w-[160px] py-2.5 px-3.5 rounded-xl text-xs font-bold transition-colors ${
            riwayatTab === 'perizinan'
              ? 'bg-[#093275] text-white shadow-sm'
              : 'bg-slate-50 text-[#1F2937] border border-slate-200 hover:bg-slate-100'
          }`}
        >
          Riwayat Perizinan ({filteredCuti.length + filteredIzin.length})
        </button>
      </div>

      <div className="text-xs space-y-4">
        {riwayatTab === 'absensi' ? (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
              <div className="grid grid-cols-2 gap-2.5 flex-1">
                <div>
                  <label className="block text-[10px] font-bold text-[#6B7280] uppercase mb-1">
                    Tahun Ajaran
                  </label>
                  <select
                    value={attTaFilter}
                    onChange={(e) => setAttTaFilter(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                  >
                    {getAcademicYearOptions().map((ta) => (
                      <option key={ta} value={ta}>
                        {ta}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#6B7280] uppercase mb-1">
                    Bulan
                  </label>
                  <select
                    value={attMonthFilter}
                    onChange={(e) =>
                      setAttMonthFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                  >
                    <option value="ALL">Semua Bulan</option>
                    {NAMA_BULAN.map((m, idx) => (
                      <option key={m} value={idx + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1 sm:pt-4">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-[11px] tabular-nums">
                  TW: {totalTepat}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-bold text-[11px] tabular-nums">
                  Telat: {totalTelat}
                </span>
              </div>
            </div>

            <p className="text-[11px] font-semibold text-[#093275]">{periodDescription}</p>

            {filteredAtt.length === 0 ? (
              <p className="text-center text-[#6B7280] py-8">Belum ada catatan absensi pada filter yang dipilih.</p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[#093275] text-white">
                    <tr>
                      <th className="py-3 px-3.5">Tanggal</th>
                      {selectedStaffId === 'ALL' && <th className="py-3 px-3.5">Pegawai</th>}
                      <th className="py-3 px-3.5">Masuk</th>
                      <th className="py-3 px-3.5">Pulang</th>
                      <th className="py-3 px-3.5">Lokasi</th>
                      <th className="py-3 px-3.5">Status</th>
                      <th className="py-3 px-3.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAtt.map((a) => {
                      const st = staffById.get(a.staffId);
                      return (
                        <tr key={a.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-3.5 font-mono-tabular font-semibold whitespace-nowrap">
                            {formatTanggalID(a.tanggal)}
                          </td>
                          {selectedStaffId === 'ALL' && (
                            <td className="py-3 px-3.5">
                              <div className="font-semibold text-[#1F2937]">
                                {st?.namaLengkap || a.staffNama || '-'}
                              </div>
                              {st?.jabatan && (
                                <div className="text-[10px] text-[#6B7280]">{st.jabatan}</div>
                              )}
                            </td>
                          )}
                          <td className="py-3 px-3.5 font-mono-tabular">
                            <div>{a.jamCheckIn || '-'}</div>
                            <div className="text-[10px] text-[#6B7280] font-sans">{a.statusMasuk || '-'}</div>
                            {a.alasanMasukLibur && (
                              <div className="text-[10px] text-blue-700 mt-0.5 font-sans">
                                Alasan: {a.alasanMasukLibur}
                              </div>
                            )}
                            {a.alasanTerlambat && (
                              <div className="text-[10px] text-amber-700 mt-0.5 font-sans">
                                Alasan terlambat: {a.alasanTerlambat}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3.5 font-mono-tabular">
                            <div>{a.jamCheckOut || '-'}</div>
                            {a.statusPulang && (
                              <div className="text-[10px] text-[#6B7280] font-sans">{a.statusPulang}</div>
                            )}
                            {a.alasanPulangCepat && (
                              <div className="text-[10px] text-rose-700 mt-0.5 font-sans">
                                Alasan pulang cepat: {a.alasanPulangCepat}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3.5">
                            <div>{a.lokasiMasukNama || '-'}</div>
                            {a.jarakMasukMeter > 0 && (
                              <div className="text-[10px] text-[#6B7280] tabular-nums">{a.jarakMasukMeter}m</div>
                            )}
                          </td>
                          <td className="py-3 px-3.5 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(
                                a.statusHari
                              )}`}
                            >
                              {a.statusHari}
                            </span>
                          </td>
                          <td className="py-3 px-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAtt(a);
                                  setEditAttForm({
                                    tanggal: a.tanggal,
                                    jamCheckIn: a.jamCheckIn || '',
                                    jamCheckOut: a.jamCheckOut || '',
                                    statusMasuk: a.statusMasuk || 'Tepat Waktu',
                                    statusPulang: a.statusPulang || '',
                                    statusHari: a.statusHari || 'Sudah Check Out',
                                    lokasiMasukNama: a.lokasiMasukNama || '',
                                    materiPengajaran: a.materiPengajaran || '',
                                  });
                                }}
                                className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#093275] hover:bg-blue-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <Edit3 className="w-3 h-3" /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteAtt(a)}
                                className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <Trash2 className="w-3 h-3" /> Hapus
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-5">
            <div>
              <h3 className="font-bold text-[#1F2937] mb-2">Pengajuan Cuti (2 Tahap Persetujuan)</h3>
              {filteredCuti.length === 0 ? (
                <p className="text-center text-[#6B7280] bg-slate-50 py-6 rounded-2xl border border-slate-200">
                  Belum ada pengajuan cuti pada filter yang dipilih.
                </p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#093275] text-white">
                      <tr>
                        <th className="py-3 px-3.5">Tanggal</th>
                        {selectedStaffId === 'ALL' && <th className="py-3 px-3.5">Pegawai</th>}
                        <th className="py-3 px-3.5">Jenis &amp; Alasan</th>
                        <th className="py-3 px-3.5">Pengganti</th>
                        <th className="py-3 px-3.5">Persetujuan</th>
                        <th className="py-3 px-3.5">Status</th>
                        <th className="py-3 px-3.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredCuti.map((c) => {
                        const waitingAdmin = c.statusKepalaUnit === 'DISETUJUI' && c.statusAdmin === 'MENUNGGU';
                        const ownerStaff = staffById.get(c.staffId);
                        return (
                          <tr key={c.id} className="hover:bg-slate-50/80 transition-colors align-top">
                            <td className="py-3 px-3.5 font-mono-tabular whitespace-nowrap">
                              <div className="font-semibold text-[#1F2937]">
                                {formatTanggalID(c.tanggalMulai)} s/d {formatTanggalID(c.tanggalBerakhir)}
                              </div>
                              <div className="text-[10px] text-[#6B7280] font-sans">{c.jumlahHari} hari</div>
                            </td>
                            {selectedStaffId === 'ALL' && (
                              <td className="py-3 px-3.5">
                                <div className="font-semibold text-[#1F2937]">
                                  {ownerStaff?.namaLengkap || c.nama}
                                </div>
                                {ownerStaff?.jabatan && (
                                  <div className="text-[10px] text-[#6B7280]">{ownerStaff.jabatan}</div>
                                )}
                              </td>
                            )}
                            <td className="py-3 px-3.5">
                              <div className="font-bold text-[#1F2937]">{c.jenisCuti}</div>
                              <div className="text-[11px] text-[#6B7280] mt-0.5">{c.alasan}</div>
                            </td>
                            <td className="py-3 px-3.5">
                              <div className="font-semibold text-[#1F2937]">{c.penggantiNama || '-'}</div>
                              {c.tugasDilimpahkan && (
                                <div className="text-[10px] text-[#6B7280] mt-0.5">{c.tugasDilimpahkan}</div>
                              )}
                            </td>
                            <td className="py-3 px-3.5 text-[11px] text-[#6B7280]">
                              <div>
                                Tahap 1 ({c.kepalaUnitNama}):{' '}
                                <strong className="text-[#1F2937]">{c.statusKepalaUnit}</strong>
                              </div>
                              <div>
                                Tahap 2 (Admin): <strong className="text-[#1F2937]">{c.statusAdmin}</strong>
                              </div>
                            </td>
                            <td className="py-3 px-3.5 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(
                                  c.statusAkhir
                                )}`}
                              >
                                {c.statusAkhir}
                              </span>
                            </td>
                            <td className="py-3 px-3.5 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                {waitingAdmin && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={reviewBusyId === c.id}
                                      onClick={async () => {
                                        setReviewBusyId(c.id);
                                        try {
                                          await reviewCutiStage1Admin(c.id, 'DISETUJUI', '');
                                          onFeedback('ok', `Cuti ${c.nama} disetujui.`);
                                          await onRefresh();
                                        } catch (err) {
                                          onFeedback(
                                            'err',
                                            err instanceof Error ? err.message : 'Gagal menyetujui cuti.'
                                          );
                                        } finally {
                                          setReviewBusyId(null);
                                        }
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                                    >
                                      <CheckCircle2 className="w-3 h-3" /> Setujui
                                    </button>
                                    <button
                                      type="button"
                                      disabled={reviewBusyId === c.id}
                                      onClick={async () => {
                                        setReviewBusyId(c.id);
                                        try {
                                          await reviewCutiStage1Admin(c.id, 'DITOLAK', '');
                                          onFeedback('ok', `Cuti ${c.nama} ditolak.`);
                                          await onRefresh();
                                        } catch (err) {
                                          onFeedback(
                                            'err',
                                            err instanceof Error ? err.message : 'Gagal menolak cuti.'
                                          );
                                        } finally {
                                          setReviewBusyId(null);
                                        }
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                                    >
                                      <XCircle className="w-3 h-3" /> Tolak
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setViewingPermitForm({ kind: 'cuti', data: c })}
                                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#1F2937] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Eye className="w-3 h-3" /> Lihat Form
                                </button>
                                {sanitizeSafeUrl(c.lampiranUrl) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDocPreview({
                                        url: sanitizeSafeUrl(c.lampiranUrl)!,
                                        title: `Lampiran Cuti · ${c.nama}`,
                                      })
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#093275] hover:bg-blue-100 border border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <Paperclip className="w-3 h-3" /> Lampiran
                                  </button>
                                )}
                                {c.statusAkhir === 'DISETUJUI' && ownerStaff && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void downloadSuratCutiPdf(
                                        schoolName,
                                        c,
                                        staffList,
                                        ownerStaff,
                                        { schoolLogoUrl: sanitizeSafeUrl(schoolLogoUrl) || undefined }
                                      )
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-[#093275] hover:bg-[#062152] text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <Download className="w-3 h-3" /> Unduh PDF
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCuti(c);
                                    setEditCutiForm({
                                      tanggalMulai: c.tanggalMulai,
                                      tanggalBerakhir: c.tanggalBerakhir,
                                      jumlahHari: c.jumlahHari,
                                      jenisCuti: c.jenisCuti,
                                      alasan: c.alasan,
                                      tugasDilimpahkan: c.tugasDilimpahkan,
                                      statusKepalaUnit: c.statusKepalaUnit,
                                      statusAdmin: c.statusAdmin,
                                      catatanAdmin: c.catatanAdmin || '',
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#093275] hover:bg-blue-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Edit3 className="w-3 h-3" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCuti(c)}
                                  className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Trash2 className="w-3 h-3" /> Hapus
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div>
              <h3 className="font-bold text-[#1F2937] mb-2">Pengajuan Izin Tidak Masuk</h3>
              {filteredIzin.length === 0 ? (
                <p className="text-center text-[#6B7280] bg-slate-50 py-6 rounded-2xl border border-slate-200">
                  Belum ada pengajuan izin pada filter yang dipilih.
                </p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#093275] text-white">
                      <tr>
                        <th className="py-3 px-3.5">Tanggal</th>
                        {selectedStaffId === 'ALL' && <th className="py-3 px-3.5">Pegawai</th>}
                        <th className="py-3 px-3.5">Jenis &amp; Alasan</th>
                        <th className="py-3 px-3.5">Pengganti</th>
                        <th className="py-3 px-3.5">Status</th>
                        <th className="py-3 px-3.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredIzin.map((i) => {
                        const ownerStaff = staffById.get(i.staffId);
                        return (
                          <tr key={i.id} className="hover:bg-slate-50/80 transition-colors align-top">
                            <td className="py-3 px-3.5 font-mono-tabular font-semibold whitespace-nowrap">
                              {formatTanggalID(i.tanggal)}
                            </td>
                            {selectedStaffId === 'ALL' && (
                              <td className="py-3 px-3.5">
                                <div className="font-semibold text-[#1F2937]">
                                  {ownerStaff?.namaLengkap || i.nama}
                                </div>
                                {ownerStaff?.jabatan && (
                                  <div className="text-[10px] text-[#6B7280]">{ownerStaff.jabatan}</div>
                                )}
                              </td>
                            )}
                            <td className="py-3 px-3.5">
                              <div className="font-bold text-[#1F2937]">{i.jenisIzin}</div>
                              <div className="text-[11px] text-[#6B7280] mt-0.5">{i.alasan}</div>
                            </td>
                            <td className="py-3 px-3.5">
                              <div className="font-semibold text-[#1F2937]">{i.penggantiNama || '-'}</div>
                              {i.tugasDilimpahkan && (
                                <div className="text-[10px] text-[#6B7280] mt-0.5">{i.tugasDilimpahkan}</div>
                              )}
                            </td>
                            <td className="py-3 px-3.5 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(
                                  i.status
                                )}`}
                              >
                                {i.status}
                              </span>
                              {i.catatanAdmin && (
                                <div className="text-[10px] text-[#6B7280] mt-1 whitespace-normal">
                                  {i.catatanAdmin}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3.5 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                {i.status === 'MENUNGGU' && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={reviewBusyId === i.id}
                                      onClick={async () => {
                                        setReviewBusyId(i.id);
                                        try {
                                          await reviewIzinRequest(i.id, 'DISETUJUI', '');
                                          onFeedback('ok', `Izin ${i.nama} disetujui.`);
                                          await onRefresh();
                                        } catch (err) {
                                          onFeedback(
                                            'err',
                                            err instanceof Error ? err.message : 'Gagal menyetujui izin.'
                                          );
                                        } finally {
                                          setReviewBusyId(null);
                                        }
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                                    >
                                      <CheckCircle2 className="w-3 h-3" /> Setujui
                                    </button>
                                    <button
                                      type="button"
                                      disabled={reviewBusyId === i.id}
                                      onClick={async () => {
                                        setReviewBusyId(i.id);
                                        try {
                                          await reviewIzinRequest(i.id, 'DITOLAK', '');
                                          onFeedback('ok', `Izin ${i.nama} ditolak.`);
                                          await onRefresh();
                                        } catch (err) {
                                          onFeedback(
                                            'err',
                                            err instanceof Error ? err.message : 'Gagal menolak izin.'
                                          );
                                        } finally {
                                          setReviewBusyId(null);
                                        }
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                                    >
                                      <XCircle className="w-3 h-3" /> Tolak
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setViewingPermitForm({ kind: 'izin', data: i })}
                                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#1F2937] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Eye className="w-3 h-3" /> Lihat Form
                                </button>
                                {sanitizeSafeUrl(i.lampiranUrl) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDocPreview({
                                        url: sanitizeSafeUrl(i.lampiranUrl)!,
                                        title: `Lampiran Izin · ${i.nama}`,
                                      })
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#093275] hover:bg-blue-100 border border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <Paperclip className="w-3 h-3" /> Lampiran Bukti
                                  </button>
                                )}
                                {i.status === 'DISETUJUI' && ownerStaff && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void downloadSuratIzinPdf(
                                        schoolName,
                                        i,
                                        staffList,
                                        ownerStaff,
                                        { schoolLogoUrl: sanitizeSafeUrl(schoolLogoUrl) || undefined }
                                      )
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-[#093275] hover:bg-[#062152] text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <Download className="w-3 h-3" /> Unduh PDF
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingIzin(i);
                                    setEditIzinForm({
                                      tanggal: i.tanggal,
                                      jenisIzin: i.jenisIzin,
                                      alasan: i.alasan,
                                      tugasDilimpahkan: i.tugasDilimpahkan,
                                      status: i.status,
                                      catatanAdmin: i.catatanAdmin || '',
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#093275] hover:bg-blue-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Edit3 className="w-3 h-3" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteIzin(i)}
                                  className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Trash2 className="w-3 h-3" /> Hapus
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Edit Attendance Modal */}
      {editingAtt && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingAtt(true);
              try {
                await updateAttendanceRecord(editingAtt.id, editAttForm);
                setEditingAtt(null);
                await onRefresh();
                onFeedback('ok', `Data absensi tanggal ${formatTanggalID(editAttForm.tanggal)} berhasil diperbarui.`);
              } catch (err) {
                onFeedback('err', err instanceof Error ? err.message : 'Gagal memperbarui data absensi.');
              } finally {
                setSavingAtt(false);
              }
            }}
            className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden border border-slate-200"
          >
            <div className="bg-[#093275] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-bold">Edit Absensi — {editingAtt.staffNama}</h3>
              <button type="button" onClick={() => setEditingAtt(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Tanggal *</label>
                <input
                  type="date"
                  required
                  value={editAttForm.tanggal}
                  onChange={(e) => setEditAttForm((p) => ({ ...p, tanggal: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Jam Check In *</label>
                  <input
                    type="time"
                    required
                    value={editAttForm.jamCheckIn}
                    onChange={(e) => setEditAttForm((p) => ({ ...p, jamCheckIn: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Jam Check Out</label>
                  <input
                    type="time"
                    value={editAttForm.jamCheckOut}
                    onChange={(e) => setEditAttForm((p) => ({ ...p, jamCheckOut: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Status Masuk</label>
                  <select
                    value={editAttForm.statusMasuk}
                    onChange={(e) => setEditAttForm((p) => ({ ...p, statusMasuk: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="Tepat Waktu">Tepat Waktu</option>
                    <option value="Terlambat">Terlambat</option>
                    <option value="Masuk Hari Libur">Masuk Hari Libur</option>
                    <option value="Izin">Izin</option>
                    <option value="Cuti">Cuti</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Status Hari</label>
                  <select
                    value={editAttForm.statusHari}
                    onChange={(e) => setEditAttForm((p) => ({ ...p, statusHari: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="Sudah Check Out">Sudah Check Out</option>
                    <option value="Sudah Check In">Sudah Check In</option>
                    <option value="Izin">Izin</option>
                    <option value="Cuti">Cuti</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Lokasi Absensi</label>
                <input
                  type="text"
                  value={editAttForm.lokasiMasukNama}
                  onChange={(e) => setEditAttForm((p) => ({ ...p, lokasiMasukNama: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Materi / Catatan (Opsional)</label>
                <input
                  type="text"
                  value={editAttForm.materiPengajaran}
                  onChange={(e) => setEditAttForm((p) => ({ ...p, materiPengajaran: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingAtt}
                  onClick={() => setEditingAtt(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingAtt}
                  className="px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-semibold disabled:opacity-50"
                >
                  {savingAtt ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Attendance Modal */}
      {confirmDeleteAtt && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 short-landscape:p-2 overflow-y-auto">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200">
            <div className="bg-red-600 text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                <h3 className="text-sm font-bold">Hapus Catatan Absensi</h3>
              </div>
              <button type="button" disabled={deletingAtt} onClick={() => setConfirmDeleteAtt(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs text-[#1F2937] overflow-y-auto">
              <p>
                Hapus catatan absensi <strong>{confirmDeleteAtt.staffNama}</strong> pada tanggal{' '}
                <strong className="font-mono-tabular">{formatTanggalID(confirmDeleteAtt.tanggal)}</strong> (Masuk{' '}
                {confirmDeleteAtt.jamCheckIn})?
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deletingAtt}
                  onClick={() => setConfirmDeleteAtt(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingAtt}
                  onClick={async () => {
                    setDeletingAtt(true);
                    try {
                      await deleteAttendanceRecord(confirmDeleteAtt.id);
                      setConfirmDeleteAtt(null);
                      await onRefresh();
                      onFeedback('ok', 'Data absensi berhasil dihapus.');
                    } catch (err) {
                      onFeedback('err', err instanceof Error ? err.message : 'Gagal menghapus data absensi.');
                    } finally {
                      setDeletingAtt(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
                >
                  {deletingAtt ? 'Menghapus...' : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Izin Modal */}
      {editingIzin && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 short-landscape:p-2 overflow-y-auto">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingIzin(true);
              try {
                await updateIzinRecord(editingIzin.id, editIzinForm);
                setEditingIzin(null);
                await onRefresh();
                onFeedback('ok', `Data izin tanggal ${formatTanggalID(editIzinForm.tanggal)} berhasil diperbarui.`);
              } catch (err) {
                onFeedback('err', err instanceof Error ? err.message : 'Gagal memperbarui data izin.');
              } finally {
                setSavingIzin(false);
              }
            }}
            className="w-full max-w-md bg-white rounded-2xl shadow-xl max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200"
          >
            <div className="bg-[#093275] text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold">Edit Izin — {editingIzin.nama}</h3>
              <button type="button" onClick={() => setEditingIzin(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Tanggal *</label>
                  <input
                    type="date"
                    required
                    value={editIzinForm.tanggal}
                    onChange={(e) => setEditIzinForm((p) => ({ ...p, tanggal: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Status</label>
                  <select
                    value={editIzinForm.status}
                    onChange={(e) =>
                      setEditIzinForm((p) => ({ ...p, status: e.target.value as IzinRequest['status'] }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="MENUNGGU">MENUNGGU</option>
                    <option value="DISETUJUI">DISETUJUI</option>
                    <option value="DITOLAK">DITOLAK</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Jenis Izin *</label>
                <input
                  type="text"
                  required
                  value={editIzinForm.jenisIzin}
                  onChange={(e) => setEditIzinForm((p) => ({ ...p, jenisIzin: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Alasan *</label>
                <textarea
                  rows={2}
                  required
                  value={editIzinForm.alasan}
                  onChange={(e) => setEditIzinForm((p) => ({ ...p, alasan: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Tugas Dilimpahkan</label>
                <input
                  type="text"
                  value={editIzinForm.tugasDilimpahkan}
                  onChange={(e) => setEditIzinForm((p) => ({ ...p, tugasDilimpahkan: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Catatan Admin</label>
                <input
                  type="text"
                  value={editIzinForm.catatanAdmin}
                  onChange={(e) => setEditIzinForm((p) => ({ ...p, catatanAdmin: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingIzin}
                  onClick={() => setEditingIzin(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingIzin}
                  className="px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-semibold disabled:opacity-50"
                >
                  {savingIzin ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Izin Modal */}
      {confirmDeleteIzin && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 short-landscape:p-2 overflow-y-auto">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200">
            <div className="bg-red-600 text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                <h3 className="text-sm font-bold">Hapus Pengajuan Izin</h3>
              </div>
              <button type="button" disabled={deletingIzin} onClick={() => setConfirmDeleteIzin(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs text-[#1F2937] overflow-y-auto">
              <p>
                Hapus pengajuan izin <strong>{confirmDeleteIzin.nama}</strong> ({confirmDeleteIzin.jenisIzin}) pada
                tanggal <strong className="font-mono-tabular">{formatTanggalID(confirmDeleteIzin.tanggal)}</strong>?
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deletingIzin}
                  onClick={() => setConfirmDeleteIzin(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingIzin}
                  onClick={async () => {
                    setDeletingIzin(true);
                    try {
                      await deleteIzinRecord(confirmDeleteIzin.id);
                      setConfirmDeleteIzin(null);
                      await onRefresh();
                      onFeedback('ok', 'Data izin berhasil dihapus.');
                    } catch (err) {
                      onFeedback('err', err instanceof Error ? err.message : 'Gagal menghapus data izin.');
                    } finally {
                      setDeletingIzin(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
                >
                  {deletingIzin ? 'Menghapus...' : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Cuti Modal */}
      {editingCuti && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 short-landscape:p-2 overflow-y-auto">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingCuti(true);
              try {
                await updateCutiRecord(editingCuti.id, editCutiForm);
                setEditingCuti(null);
                await onRefresh();
                onFeedback('ok', 'Data cuti berhasil diperbarui.');
              } catch (err) {
                onFeedback('err', err instanceof Error ? err.message : 'Gagal memperbarui data cuti.');
              } finally {
                setSavingCuti(false);
              }
            }}
            className="w-full max-w-md bg-white rounded-2xl shadow-xl max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200"
          >
            <div className="bg-[#093275] text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold">Edit Cuti — {editingCuti.nama}</h3>
              <button type="button" onClick={() => setEditingCuti(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Tanggal Mulai *</label>
                  <input
                    type="date"
                    required
                    value={editCutiForm.tanggalMulai}
                    onChange={(e) => setEditCutiForm((p) => ({ ...p, tanggalMulai: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Tanggal Berakhir *</label>
                  <input
                    type="date"
                    required
                    value={editCutiForm.tanggalBerakhir}
                    onChange={(e) => setEditCutiForm((p) => ({ ...p, tanggalBerakhir: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Jenis Cuti *</label>
                  <input
                    type="text"
                    required
                    value={editCutiForm.jenisCuti}
                    onChange={(e) => setEditCutiForm((p) => ({ ...p, jenisCuti: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Lama Cuti (Hari) *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={editCutiForm.jumlahHari}
                    onChange={(e) => setEditCutiForm((p) => ({ ...p, jumlahHari: Number(e.target.value) || 1 }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Status Tahap 1 (Kepala Unit)</label>
                  <select
                    value={editCutiForm.statusKepalaUnit}
                    onChange={(e) =>
                      setEditCutiForm((p) => ({
                        ...p,
                        statusKepalaUnit: e.target.value as CutiRequest['statusKepalaUnit'],
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="MENUNGGU">MENUNGGU</option>
                    <option value="DISETUJUI">DISETUJUI</option>
                    <option value="DITOLAK">DITOLAK</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Status Tahap 2 (Admin)</label>
                  <select
                    value={editCutiForm.statusAdmin}
                    onChange={(e) =>
                      setEditCutiForm((p) => ({
                        ...p,
                        statusAdmin: e.target.value as CutiRequest['statusAdmin'],
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="MENUNGGU">MENUNGGU</option>
                    <option value="DISETUJUI">DISETUJUI</option>
                    <option value="DITOLAK">DITOLAK</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Alasan *</label>
                <textarea
                  rows={2}
                  required
                  value={editCutiForm.alasan}
                  onChange={(e) => setEditCutiForm((p) => ({ ...p, alasan: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Tugas Pelimpahan</label>
                <input
                  type="text"
                  value={editCutiForm.tugasDilimpahkan}
                  onChange={(e) => setEditCutiForm((p) => ({ ...p, tugasDilimpahkan: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Catatan Admin</label>
                <input
                  type="text"
                  value={editCutiForm.catatanAdmin}
                  onChange={(e) => setEditCutiForm((p) => ({ ...p, catatanAdmin: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingCuti}
                  onClick={() => setEditingCuti(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingCuti}
                  className="px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-semibold disabled:opacity-50"
                >
                  {savingCuti ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Cuti Modal */}
      {confirmDeleteCuti && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 short-landscape:p-2 overflow-y-auto">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200">
            <div className="bg-red-600 text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                <h3 className="text-sm font-bold">Hapus Pengajuan Cuti</h3>
              </div>
              <button type="button" disabled={deletingCuti} onClick={() => setConfirmDeleteCuti(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs text-[#1F2937] overflow-y-auto">
              <p>
                Hapus pengajuan cuti <strong>{confirmDeleteCuti.nama}</strong> ({confirmDeleteCuti.jenisCuti},{' '}
                {formatTanggalID(confirmDeleteCuti.tanggalMulai)} s/d {formatTanggalID(confirmDeleteCuti.tanggalBerakhir)})?
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deletingCuti}
                  onClick={() => setConfirmDeleteCuti(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingCuti}
                  onClick={async () => {
                    setDeletingCuti(true);
                    try {
                      await deleteCutiRecord(confirmDeleteCuti.id);
                      setConfirmDeleteCuti(null);
                      await onRefresh();
                      onFeedback('ok', 'Data cuti berhasil dihapus.');
                    } catch (err) {
                      onFeedback('err', err instanceof Error ? err.message : 'Gagal menghapus data cuti.');
                    } finally {
                      setDeletingCuti(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
                >
                  {deletingCuti ? 'Menghapus...' : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <DokumentasiModal doc={docPreview} onClose={() => setDocPreview(null)} />

      <SuratPerizinanModal
        target={viewingPermitForm}
        school={{ namaSekolah: schoolName, logoHeaderUrl: schoolLogoUrl }}
        directory={staffList}
        currentStaff={
          viewingPermitForm
            ? staffById.get(viewingPermitForm.data.staffId) ?? selectedStaff ?? undefined
            : selectedStaff ?? undefined
        }
        canDownload={true}
        onClose={() => setViewingPermitForm(null)}
      />
    </div>
  );
};
