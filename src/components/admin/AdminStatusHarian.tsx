import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
  Eye,
  FileText,
  History,
  MessageCircle,
  RefreshCw,
  User,
  X,
} from 'lucide-react';
import {
  reviewCutiStage1Admin,
  reviewIzinRequest,
  triggerWhatsAppNotification,
} from '../../lib/apiService';
import {
  computeDurationLabel,
  formatRupiah,
  formatTanggalID,
  getJakartaDateParts,
  getStatusBadgeClass,
  sanitizeSafeUrl,
} from '../../lib/utils';
import type {
  AttendanceRecord,
  CutiRequest,
  IzinRequest,
  PayrollRecord,
  StaffProfile,
  WhatsAppSettings,
} from '../../types/app';

interface AdminStatusHarianProps {
  staffList: StaffProfile[];
  attendanceList: AttendanceRecord[];
  izinList: IzinRequest[];
  cutiList: CutiRequest[];
  payrollList: PayrollRecord[];
  waSettings: WhatsAppSettings;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

type ModalKind = 'persetujuan' | 'profil' | 'gaji' | 'izin' | 'hadir' | null;

export const AdminStatusHarian: React.FC<AdminStatusHarianProps> = ({
  staffList,
  attendanceList,
  izinList,
  cutiList,
  payrollList,
  waSettings,
  loading,
  onRefresh,
  onFeedback,
}) => {
  const [selectedStaff, setSelectedStaff] = useState<StaffProfile | null>(null);
  const [modalKind, setModalKind] = useState<ModalKind>(null);
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const now = getJakartaDateParts();
  const todayIso = now.isoDate;

  const activeStaff = useMemo(
    () => staffList.filter((s) => s.statusPegawai === 'Aktif'),
    [staffList]
  );

  const openModal = (s: StaffProfile, kind: ModalKind) => {
    setSelectedStaff(s);
    setModalKind(kind);
  };

  const getDailyStatus = (s: StaffProfile) => {
    const att = attendanceList.find((a) => a.staffId === s.id && a.tanggal === todayIso);
    if (att) {
      return {
        status: att.statusHari,
        jamMasuk: att.jamCheckIn,
        jamPulang: att.jamCheckOut || '-',
        att,
      };
    }
    const approvedCuti = cutiList.find(
      (c) =>
        c.staffId === s.id &&
        c.statusAkhir === 'DISETUJUI' &&
        c.tanggalMulai <= todayIso &&
        c.tanggalBerakhir >= todayIso
    );
    if (approvedCuti) return { status: 'Cuti', jamMasuk: '-', jamPulang: '-', att: null };

    const approvedIzin = izinList.find(
      (i) => i.staffId === s.id && i.status === 'DISETUJUI' && i.tanggal === todayIso
    );
    if (approvedIzin) return { status: 'Izin', jamMasuk: '-', jamPulang: '-', att: null };

    const sched = s.jadwalKerja?.[now.dayKey];
    if (!sched || !sched.jamMasuk || !sched.jamPulang) {
      return { status: 'Libur', jamMasuk: '-', jamPulang: '-', att: null };
    }
    return { status: 'Belum Check In', jamMasuk: '-', jamPulang: '-', att: null };
  };

  const openWhatsApp = (s: StaffProfile) => {
    const clean = (s.noWa || '').replace(/[^0-9]/g, '');
    if (!clean) {
      onFeedback('err', `Nomor WhatsApp untuk ${s.namaLengkap} belum diisi.`);
      return;
    }
    const waNum = clean.startsWith('0') ? `62${clean.slice(1)}` : clean;
    const text = encodeURIComponent(`Assalamu'alaikum ${s.namaLengkap}, informasi kepegawaian hari ini (${now.formattedDate}).`);
    window.open(`https://wa.me/${waNum}?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F2937]">Status Harian Pegawai</h2>
          <p className="text-xs text-[#6B7280]">
            Tanggal {now.formattedDate} · {activeStaff.length} Pegawai Aktif
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0A3A82] text-white text-xs font-semibold hover:bg-[#062454] self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Data
        </button>
      </div>

      {activeStaff.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 text-center text-xs text-[#6B7280]">
          Belum ada pegawai aktif. Tambahkan pegawai melalui menu Master Data → Tambah Pegawai.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {activeStaff.map((s) => {
            const daily = getDailyStatus(s);
            const sched = s.jadwalKerja?.[now.dayKey];
            const jadwalLabel = sched?.jamMasuk && sched?.jamPulang ? `${sched.jamMasuk} - ${sched.jamPulang}` : 'Libur';
            const dur = computeDurationLabel(s.tanggalMulaiBekerja, s.tanggalAkhirKontrak);
            const pendingIzin = izinList.filter((i) => i.staffId === s.id && i.status === 'MENUNGGU').length;
            const pendingCuti = cutiList.filter((c) => c.staffId === s.id && c.statusAdmin === 'MENUNGGU').length;
            const pendingCount = pendingIzin + pendingCuti;

            return (
              <div
                key={s.id}
                className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-3 flex flex-col justify-between"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                      {sanitizeSafeUrl(s.fotoProfilUrl) ? (
                        <img
                          src={sanitizeSafeUrl(s.fotoProfilUrl)!}
                          alt={s.namaLengkap}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm text-[#1F2937] truncate">{s.namaLengkap}</h3>
                      <p className="text-xs text-[#6B7280] truncate">
                        {s.jabatan} · {s.jenisPegawai}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${getStatusBadgeClass(daily.status)}`}>
                      {daily.status}
                    </span>
                    {pendingCount > 0 && (
                      <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 text-[10px] font-bold">
                        {pendingCount} Menunggu Persetujuan
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                  <div>
                    <span className="text-[11px] text-[#6B7280] block">Jam Masuk</span>
                    <strong className="font-mono-tabular">{daily.jamMasuk}</strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-[#6B7280] block">Jam Pulang</span>
                    <strong className="font-mono-tabular">{daily.jamPulang}</strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-[#6B7280] block">Jadwal Hari Ini</span>
                    <strong className="font-mono-tabular">{jadwalLabel}</strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-[#6B7280] block">Kontrak Aktif</span>
                    <strong className="truncate block">{s.statusKontrak || dur.durasiKontrak}</strong>
                  </div>
                </div>

                {daily.att?.suspiciousFlag && (
                  <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Catatan GPS: {daily.att.suspiciousReason}</span>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => openWhatsApp(s)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px] font-semibold hover:bg-emerald-100"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => openModal(s, 'persetujuan')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-semibold hover:bg-amber-100"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    Persetujuan {pendingCount > 0 ? `(${pendingCount})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => openModal(s, 'profil')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-50"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Profil
                  </button>
                  <button
                    type="button"
                    onClick={() => openModal(s, 'gaji')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-50"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    Riwayat Gaji
                  </button>
                  <button
                    type="button"
                    onClick={() => openModal(s, 'izin')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-50"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Riwayat Izin
                  </button>
                  <button
                    type="button"
                    onClick={() => openModal(s, 'hadir')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-50"
                  >
                    <History className="w-3.5 h-3.5" />
                    Riwayat Hadir
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detail Action Modal */}
      {selectedStaff && modalKind && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#0A3A82] to-[#062454] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center overflow-hidden shrink-0">
                  {sanitizeSafeUrl(selectedStaff.fotoProfilUrl) ? (
                    <img
                      src={sanitizeSafeUrl(selectedStaff.fotoProfilUrl)!}
                      alt={selectedStaff.namaLengkap}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-5 h-5 text-white" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-base truncate">
                    {modalKind === 'persetujuan' && `Persetujuan Izin & Cuti — ${selectedStaff.namaLengkap}`}
                    {modalKind === 'profil' && `Profil Pegawai — ${selectedStaff.namaLengkap}`}
                    {modalKind === 'gaji' && `Riwayat Gaji — ${selectedStaff.namaLengkap}`}
                    {modalKind === 'izin' && `Riwayat Izin & Cuti — ${selectedStaff.namaLengkap}`}
                    {modalKind === 'hadir' && `Riwayat Kehadiran — ${selectedStaff.namaLengkap}`}
                  </h3>
                  <p className="text-xs text-blue-100 truncate">{selectedStaff.jabatan}</p>
                </div>
              </div>
              <button type="button" onClick={() => setModalKind(null)} className="shrink-0">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {modalKind === 'persetujuan' && (
                <>
                  <h4 className="font-bold text-[#1F2937]">Pengajuan Izin Menunggu</h4>
                  {izinList.filter((i) => i.staffId === selectedStaff.id && i.status === 'MENUNGGU').length === 0 ? (
                    <p className="text-[#6B7280]">Tidak ada pengajuan izin menunggu.</p>
                  ) : (
                    izinList
                      .filter((i) => i.staffId === selectedStaff.id && i.status === 'MENUNGGU')
                      .map((iz) => (
                        <div key={iz.id} className="p-3 rounded-xl border border-slate-200 space-y-2">
                          <div className="flex justify-between">
                            <strong>
                              {iz.jenisIzin} · {formatTanggalID(iz.tanggal)}
                            </strong>
                            <span>Pengganti: {iz.penggantiNama}</span>
                          </div>
                          <p className="text-[#6B7280]">{iz.alasan}</p>
                          <p className="text-[#6B7280]">Pelimpahan: {iz.tugasDilimpahkan}</p>
                          <input
                            type="text"
                            placeholder="Catatan admin (opsional)"
                            value={noteMap[iz.id] || ''}
                            onChange={(e) => setNoteMap((p) => ({ ...p, [iz.id]: e.target.value }))}
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await reviewIzinRequest(iz.id, 'DITOLAK', noteMap[iz.id] || '');
                                  if (waSettings.waEnabled && waSettings.waNotifyApproval && selectedStaff.noWa) {
                                    await triggerWhatsAppNotification(
                                      selectedStaff.noWa,
                                      `Pengajuan Izin (${formatTanggalID(iz.tanggal)}) DITOLAK. Catatan: ${noteMap[iz.id] || '-'}`
                                    );
                                  }
                                  onFeedback('ok', 'Pengajuan izin ditolak.');
                                  await onRefresh();
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold"
                            >
                              Tolak
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await reviewIzinRequest(iz.id, 'DISETUJUI', noteMap[iz.id] || '');
                                  if (waSettings.waEnabled && waSettings.waNotifyApproval && selectedStaff.noWa) {
                                    await triggerWhatsAppNotification(
                                      selectedStaff.noWa,
                                      `Pengajuan Izin (${formatTanggalID(iz.tanggal)}) DISETUJUI oleh Administrator.`
                                    );
                                  }
                                  onFeedback('ok', 'Pengajuan izin disetujui.');
                                  await onRefresh();
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                            >
                              Setujui
                            </button>
                          </div>
                        </div>
                      ))
                  )}

                  <h4 className="font-bold text-[#1F2937] pt-2">Pengajuan Cuti Menunggu Tahap 1 (Admin)</h4>
                  {cutiList.filter((c) => c.staffId === selectedStaff.id && c.statusAdmin === 'MENUNGGU').length === 0 ? (
                    <p className="text-[#6B7280]">Tidak ada pengajuan cuti menunggu persetujuan Admin.</p>
                  ) : (
                    cutiList
                      .filter((c) => c.staffId === selectedStaff.id && c.statusAdmin === 'MENUNGGU')
                      .map((ct) => (
                        <div key={ct.id} className="p-3 rounded-xl border border-slate-200 space-y-2">
                          <div className="flex justify-between">
                            <strong>
                              {ct.jenisCuti} ({ct.jumlahHari} hari)
                            </strong>
                            <span>
                              {formatTanggalID(ct.tanggalMulai)} s/d {formatTanggalID(ct.tanggalBerakhir)}
                            </span>
                          </div>
                          <p>{ct.alasan}</p>
                          <p className="text-[#6B7280]">
                            Kepala Unit: {ct.kepalaUnitNama} · Pengganti: {ct.penggantiNama}
                          </p>
                          <input
                            type="text"
                            placeholder="Catatan admin (opsional)"
                            value={noteMap[ct.id] || ''}
                            onChange={(e) => setNoteMap((p) => ({ ...p, [ct.id]: e.target.value }))}
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await reviewCutiStage1Admin(ct.id, 'DITOLAK', noteMap[ct.id] || '');
                                  onFeedback('ok', 'Pengajuan cuti ditolak di Tahap 1.');
                                  await onRefresh();
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold"
                            >
                              Tolak
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await reviewCutiStage1Admin(ct.id, 'DISETUJUI', noteMap[ct.id] || '');
                                  onFeedback('ok', 'Tahap 1 disetujui dan diteruskan ke Kepala Unit.');
                                  await onRefresh();
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                            >
                              Setujui Tahap 1
                            </button>
                          </div>
                        </div>
                      ))
                  )}
                </>
              )}

              {modalKind === 'profil' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                      {sanitizeSafeUrl(selectedStaff.fotoProfilUrl) ? (
                        <img
                          src={sanitizeSafeUrl(selectedStaff.fotoProfilUrl)!}
                          alt={selectedStaff.namaLengkap}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-7 h-7 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#1F2937]">{selectedStaff.namaLengkap}</div>
                      <div className="text-[11px] font-mono-tabular text-[#0A3A82]">@{selectedStaff.username || '-'}</div>
                      <div className="text-xs text-[#6B7280] mt-0.5">
                        {selectedStaff.jabatan} · {selectedStaff.jenisPegawai}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                    <div>
                      <span className="text-[#6B7280] block">Email</span>
                      <strong>{selectedStaff.email || '-'}</strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">No. WhatsApp</span>
                      <strong>{selectedStaff.noWa || '-'}</strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">NIY / Pendidikan</span>
                      <strong>
                        {selectedStaff.niy || '-'} · {selectedStaff.pendidikanTerakhir || '-'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">Mulai Bekerja</span>
                      <strong>{formatTanggalID(selectedStaff.tanggalMulaiBekerja)}</strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">Akhir Kontrak / Status</span>
                      <strong>
                        {formatTanggalID(selectedStaff.tanggalAkhirKontrak)} ({selectedStaff.statusKontrak || '-'})
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#6B7280] block">Rekening</span>
                      <strong>
                        {selectedStaff.namaBank || '-'} {selectedStaff.noRekening || ''}
                      </strong>
                    </div>
                    <div className="col-span-2">
                      <span className="text-[#6B7280] block">Alamat</span>
                      <strong>{selectedStaff.alamatRumah || '-'}</strong>
                    </div>
                  </div>
                </div>
              )}

              {modalKind === 'gaji' && (
                <div className="space-y-2">
                  {payrollList.filter((p) => p.staffId === selectedStaff.id).length === 0 ? (
                    <p className="text-[#6B7280]">Belum ada riwayat penggajian.</p>
                  ) : (
                    payrollList
                      .filter((p) => p.staffId === selectedStaff.id)
                      .map((p) => (
                        <div key={p.id} className="p-3 rounded-xl border border-slate-200 flex justify-between items-center">
                          <div>
                            <p className="font-bold">{p.periodeLabel}</p>
                            <p className="text-[#6B7280]">
                              Status: {p.statusPayroll} · {p.isSigned ? `Sudah TTD (${p.signedAt})` : 'Belum TTD'}
                            </p>
                          </div>
                          <strong className="font-mono-tabular text-sm text-[#0A3A82]">
                            {formatRupiah(p.totalMukafaah)}
                          </strong>
                        </div>
                      ))
                  )}
                </div>
              )}

              {modalKind === 'izin' && (
                <div className="space-y-3">
                  <div>
                    <h4 className="font-bold mb-1.5">Riwayat Cuti</h4>
                    {cutiList
                      .filter((c) => c.staffId === selectedStaff.id)
                      .map((c) => (
                        <div key={c.id} className="p-2.5 rounded-xl border border-slate-200 mb-1.5">
                          <div className="flex justify-between font-bold">
                            <span>
                              {c.jenisCuti} ({c.jumlahHari} hr)
                            </span>
                            <span>{c.statusAkhir}</span>
                          </div>
                          <p className="text-[#6B7280]">
                            {formatTanggalID(c.tanggalMulai)} - {formatTanggalID(c.tanggalBerakhir)} · Admin: {c.statusAdmin} ·
                            Kepala Unit: {c.statusKepalaUnit}
                          </p>
                        </div>
                      ))}
                  </div>
                  <div>
                    <h4 className="font-bold mb-1.5">Riwayat Izin</h4>
                    {izinList
                      .filter((i) => i.staffId === selectedStaff.id)
                      .map((i) => (
                        <div key={i.id} className="p-2.5 rounded-xl border border-slate-200 mb-1.5">
                          <div className="flex justify-between font-bold">
                            <span>
                              {i.jenisIzin} ({formatTanggalID(i.tanggal)})
                            </span>
                            <span>{i.status}</span>
                          </div>
                          <p className="text-[#6B7280]">{i.alasan}</p>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {modalKind === 'hadir' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 border-b">
                      <tr>
                        <th className="py-2 px-2">Tanggal</th>
                        <th className="py-2 px-2">Masuk</th>
                        <th className="py-2 px-2">Pulang</th>
                        <th className="py-2 px-2">Lokasi & Jarak</th>
                        <th className="py-2 px-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {attendanceList
                        .filter((a) => a.staffId === selectedStaff.id)
                        .slice(0, 31)
                        .map((a) => (
                          <tr key={a.id}>
                            <td className="py-2 px-2 font-mono-tabular">{formatTanggalID(a.tanggal)}</td>
                            <td className="py-2 px-2 font-mono-tabular">{a.jamCheckIn}</td>
                            <td className="py-2 px-2 font-mono-tabular">{a.jamCheckOut || '-'}</td>
                            <td className="py-2 px-2">
                              {a.lokasiMasukNama} ({a.jarakMasukMeter}m)
                              {a.suspiciousFlag && (
                                <span className="block text-[10px] text-amber-700 font-semibold">
                                  Audit: {a.suspiciousReason}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2">
                              <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(a.statusHari)}`}>
                                {a.statusHari}
                              </span>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
