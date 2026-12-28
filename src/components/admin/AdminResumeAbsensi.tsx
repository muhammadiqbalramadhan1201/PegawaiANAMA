import React, { useEffect, useMemo, useState } from 'react';
import { Download, Edit3, Trash2, X } from 'lucide-react';
import {
  deleteResumeCorrection,
  listResumeCorrections,
  saveResumeCorrection,
} from '../../lib/apiService';
import { downloadResumeAbsensiPdf } from '../../lib/pdf';
import {
  getAttendancePeriodDates,
  getCurrentAttendancePeriod,
  getDayKeyFromIsoDate,
  getEffectiveStatusMasuk,
  getJakartaDateParts,
  NAMA_BULAN,
  sanitizeId,
} from '../../lib/utils';
import type { AttendanceRecord, CutiRequest, IzinRequest, ResumeCorrection, StaffProfile } from '../../types/app';
import { useRegisterBackOverlay } from '../../hooks/useDashboardBackNavigation';

interface AdminResumeAbsensiProps {
  schoolName: string;
  staffList: StaffProfile[];
  attendanceList: AttendanceRecord[];
  izinList: IzinRequest[];
  cutiList: CutiRequest[];
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

export const AdminResumeAbsensi: React.FC<AdminResumeAbsensiProps> = ({
  schoolName,
  staffList,
  attendanceList,
  izinList,
  cutiList,
  onFeedback,
}) => {
  const now = getJakartaDateParts();
  const defaultPeriod = useMemo(() => getCurrentAttendancePeriod(), []);
  const [bulan, setBulan] = useState(defaultPeriod.bulan);
  const [tahun, setTahun] = useState(defaultPeriod.tahun);
  const [corrections, setCorrections] = useState<ResumeCorrection[]>([]);
  const [editingRow, setEditingRow] = useState<{
    staff: StaffProfile;
    corr?: ResumeCorrection;
    baseTw: number;
    baseTelat: number;
    baseIzin: number;
    baseCuti: number;
    baseAlpa: number;
  } | null>(null);
  useRegisterBackOverlay(Boolean(editingRow), () => setEditingRow(null));
  const [hadirDelta, setHadirDelta] = useState(0);
  const [hDelta, setHDelta] = useState(0);
  const [tDelta, setTDelta] = useState(0);
  const [iDelta, setIDelta] = useState(0);
  const [cDelta, setCDelta] = useState(0);
  const [aDelta, setADelta] = useState(0);
  const [alasan, setAlasan] = useState('');
  const [saving, setSaving] = useState(false);

  const loadCorrections = async () => {
    const list = await listResumeCorrections(bulan, tahun);
    setCorrections(list);
  };

  useEffect(() => {
    void loadCorrections();
  }, [bulan, tahun]);

  const dates = useMemo(() => getAttendancePeriodDates(bulan, tahun), [bulan, tahun]);

  const rows = useMemo(() => {
    const activeStaff = staffList.filter((s) => s.statusPegawai === 'Aktif');
    return activeStaff.map((s) => {
      let tw = 0;
      let t = 0;
      let i = 0;
      let c = 0;
      let a = 0;

      for (const d of dates) {
        const att = attendanceList.find((x) => x.staffId === s.id && x.tanggal === d);
        if (att) {
          if (getEffectiveStatusMasuk(att, s.jadwalKerja) === 'Terlambat') t++;
          else tw++;
          continue;
        }
        const ct = cutiList.find(
          (x) => x.staffId === s.id && x.statusAkhir === 'DISETUJUI' && x.tanggalMulai <= d && x.tanggalBerakhir >= d
        );
        if (ct) {
          c++;
          continue;
        }
        const iz = izinList.find((x) => x.staffId === s.id && x.status === 'DISETUJUI' && x.tanggal === d);
        if (iz) {
          i++;
          continue;
        }
        const sched = s.jadwalKerja?.[getDayKeyFromIsoDate(d)];
        if (sched && sched.jamMasuk && sched.jamPulang && d <= now.isoDate) {
          a++;
        }
      }

      const corr = corrections.find((x) => x.staffId === s.id);
      const baseHadir = tw + t;
      const totalHadir = Math.max(0, baseHadir + (corr?.hadirDelta || 0));
      const tepatWaktu = Math.max(0, tw + (corr?.hDelta || 0));
      const terlambat = Math.max(0, t + (corr?.tDelta || 0));
      const izin = Math.max(0, i + (corr?.iDelta || 0));
      const cuti = Math.max(0, c + (corr?.cDelta || 0));
      const alpa = Math.max(0, a + (corr?.aDelta || 0));

      return {
        staff: s,
        baseTw: tw,
        baseTelat: t,
        baseIzin: i,
        baseCuti: c,
        baseAlpa: a,
        totalHadir,
        tepatWaktu,
        terlambat,
        izin,
        cuti,
        alpa,
        corr,
      };
    });
  }, [staffList, dates, attendanceList, cutiList, izinList, corrections, now.isoDate]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        hadir: acc.hadir + r.totalHadir,
        tw: acc.tw + r.tepatWaktu,
        t: acc.t + r.terlambat,
        i: acc.i + r.izin,
        c: acc.c + r.cuti,
        a: acc.a + r.alpa,
      }),
      { hadir: 0, tw: 0, t: 0, i: 0, c: 0, a: 0 }
    );
  }, [rows]);

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;
    setSaving(true);
    try {
      const id = sanitizeId(`corr_${editingRow.staff.id}_${tahun}_${bulan}`);
      await saveResumeCorrection({
        id,
        staffId: editingRow.staff.id,
        bulan,
        tahun,
        hadirDelta: Number(hadirDelta) || 0,
        hDelta: Number(hDelta) || 0,
        tDelta: Number(tDelta) || 0,
        iDelta: Number(iDelta) || 0,
        cDelta: Number(cDelta) || 0,
        aDelta: Number(aDelta) || 0,
        alasan: alasan.trim(),
        updatedBy: '',
      });
      setEditingRow(null);
      await loadCorrections();
      onFeedback('ok', 'Koreksi resume absensi tersimpan dan dicatat dalam audit log.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F2937]">Resume Absensi Pegawai</h2>
          <p className="text-xs text-[#6B7280]">Periode 26 s/d 25 · {NAMA_BULAN[bulan - 1]} {tahun}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
          <button
            type="button"
            onClick={() =>
              downloadResumeAbsensiPdf({
                schoolName,
                bulan,
                tahun,
                rows: rows.map((r) => ({
                  nama: r.staff.namaLengkap,
                  jabatan: r.staff.jabatan,
                  totalHadir: r.totalHadir,
                  tepatWaktu: r.tepatWaktu,
                  terlambat: r.terlambat,
                  izin: r.izin,
                  cuti: r.cuti,
                  alpa: r.alpa,
                  hasCorrection: Boolean(r.corr),
                })),
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#093275] text-white text-xs font-semibold hover:bg-[#062152] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF
          </button>
        </div>
      </div>

      {/* 6 Summary Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          ['Total Hadir', totals.hadir, 'text-[#093275]'],
          ['Tepat Waktu', totals.tw, 'text-emerald-700'],
          ['Terlambat', totals.t, 'text-amber-600'],
          ['Izin', totals.i, 'text-blue-700'],
          ['Cuti', totals.c, 'text-blue-700'],
          ['Alpa', totals.a, 'text-red-600'],
        ].map(([label, val, cls]) => (
          <div key={String(label)} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4">
            <p className="text-xs text-[#6B7280]">{label}</p>
            <p className={`text-2xl font-bold font-mono-tabular mt-1 ${cls}`}>{val}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#093275] text-white">
            <tr>
              <th className="py-3 px-3.5">No</th>
              <th className="py-3 px-3.5">Nama Pegawai</th>
              <th className="py-3 px-3.5">Jabatan</th>
              <th className="py-3 px-3.5 text-right">Hadir</th>
              <th className="py-3 px-3.5 text-right">TW</th>
              <th className="py-3 px-3.5 text-right">Terlambat</th>
              <th className="py-3 px-3.5 text-right">Izin</th>
              <th className="py-3 px-3.5 text-right">Cuti</th>
              <th className="py-3 px-3.5 text-right">Alpa</th>
              <th className="py-3 px-3.5">Koreksi</th>
              <th className="py-3 px-3.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, idx) => (
              <tr key={r.staff.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono-tabular">{idx + 1}</td>
                <td className="py-2.5 px-3 font-semibold text-[#1F2937]">{r.staff.namaLengkap}</td>
                <td className="py-2.5 px-3 text-[#6B7280]">{r.staff.jabatan}</td>
                <td className="py-2.5 px-3 text-right font-mono-tabular font-bold">{r.totalHadir}</td>
                <td className="py-2.5 px-3 text-right font-mono-tabular text-emerald-700">{r.tepatWaktu}</td>
                <td className="py-2.5 px-3 text-right font-mono-tabular text-amber-700">{r.terlambat}</td>
                <td className="py-2.5 px-3 text-right font-mono-tabular text-blue-700">{r.izin}</td>
                <td className="py-2.5 px-3 text-right font-mono-tabular text-blue-700">{r.cuti}</td>
                <td className="py-2.5 px-3 text-right font-mono-tabular text-red-600">{r.alpa}</td>
                <td className="py-2.5 px-3 text-[11px] text-[#6B7280]">
                  {r.corr ? (() => {
                    const fmtD = (n?: number, lbl?: string) => (n ? `${n > 0 ? '+' : ''}${n} ${lbl}` : '');
                    const tags = [
                      fmtD(r.corr.hadirDelta, 'Hadir'),
                      fmtD(r.corr.hDelta, 'TW'),
                      fmtD(r.corr.tDelta, 'Telat'),
                      fmtD(r.corr.iDelta, 'Izin'),
                      fmtD(r.corr.cDelta, 'Cuti'),
                      fmtD(r.corr.aDelta, 'Alpa'),
                    ].filter(Boolean);
                    return `${r.corr.alasan}${tags.length ? ` [${tags.join(', ')}]` : ''} (${r.corr.updatedBy})`;
                  })() : '-'}
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingRow({
                        staff: r.staff,
                        corr: r.corr,
                        baseTw: r.baseTw,
                        baseTelat: r.baseTelat,
                        baseIzin: r.baseIzin,
                        baseCuti: r.baseCuti,
                        baseAlpa: r.baseAlpa,
                      });
                      setHadirDelta(r.corr?.hadirDelta || 0);
                      setHDelta(r.corr?.hDelta || 0);
                      setTDelta(r.corr?.tDelta || 0);
                      setIDelta(r.corr?.iDelta || 0);
                      setCDelta(r.corr?.cDelta || 0);
                      setADelta(r.corr?.aDelta || 0);
                      setAlasan(r.corr?.alasan || '');
                    }}
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 mr-1"
                    title="Edit Koreksi"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  {r.corr && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteResumeCorrection(r.corr!.id);
                        await loadCorrections();
                        onFeedback('ok', 'Koreksi resume dihapus dan tercatat pada audit log.');
                      }}
                      className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                      title="Hapus Koreksi"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 short-landscape:p-2 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-base">Koreksi Resume — {editingRow.staff.namaLengkap}</h3>
              <button type="button" onClick={() => setEditingRow(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCorrection} className="p-5 short-landscape:p-4 space-y-3 text-xs overflow-y-auto">
              <p className="text-[#6B7280]">
                Masukkan selisih penyesuaian (+/-) yang akan dicatat dalam audit log. Setiap kolom berdiri sendiri: penyesuaian <strong>Hadir</strong> dan <strong>TW</strong> dihitung terpisah.
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {[
                  ['Hadir', hadirDelta, setHadirDelta],
                  ['TW', hDelta, setHDelta],
                  ['Telat', tDelta, setTDelta],
                  ['Izin', iDelta, setIDelta],
                  ['Cuti', cDelta, setCDelta],
                  ['Alpa', aDelta, setADelta],
                ].map(([lbl, val, setter]) => (
                  <div key={String(lbl)}>
                    <label className="block font-bold mb-1">{String(lbl)}</label>
                    <input
                      type="number"
                      value={Number(val)}
                      onChange={(e) => (setter as (n: number) => void)(Number(e.target.value))}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 font-mono-tabular"
                    />
                  </div>
                ))}
              </div>
              {(() => {
                const nextHadir = Math.max(0, editingRow.baseTw + editingRow.baseTelat + (Number(hadirDelta) || 0));
                const nextTw = Math.max(0, editingRow.baseTw + (Number(hDelta) || 0));
                const nextTelat = Math.max(0, editingRow.baseTelat + (Number(tDelta) || 0));
                const nextIzin = Math.max(0, editingRow.baseIzin + (Number(iDelta) || 0));
                const nextCuti = Math.max(0, editingRow.baseCuti + (Number(cDelta) || 0));
                const nextAlpa = Math.max(0, editingRow.baseAlpa + (Number(aDelta) || 0));
                return (
                  <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-[#4B5563]">
                    Hasil akhir:{' '}
                    <strong className="text-[#093275]">Hadir {nextHadir}</strong> · TW {nextTw} · Telat {nextTelat} · Izin {nextIzin} · Cuti {nextCuti} · Alpa {nextAlpa}
                  </div>
                );
              })()}
              <div>
                <label className="block font-bold mb-1">Alasan Koreksi *</label>
                <input
                  type="text"
                  value={alasan}
                  onChange={(e) => setAlasan(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRow(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Koreksi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
