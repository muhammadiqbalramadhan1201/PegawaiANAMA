import React, { useMemo, useState } from 'react';
import { ArrowLeft, Download, Eye, FileText, X } from 'lucide-react';
import { downloadTtdGajiRecapPdf } from '../../lib/pdf';
import { formatRupiah, getAcademicYearOptions, getCurrentAcademicYear, getStatusBadgeClass, NAMA_BULAN } from '../../lib/utils';
import type { PayrollRecord, PayrollSignature, SchoolSettings, StaffProfile } from '../../types/app';
import { SlipGajiModal } from '../SlipGajiModal';
import { useRegisterBackOverlay } from '../../hooks/useDashboardBackNavigation';

interface AdminTtdGajiProps {
  school: SchoolSettings;
  staffList: StaffProfile[];
  payrollList: PayrollRecord[];
  signatures: PayrollSignature[];
}

export const AdminTtdGaji: React.FC<AdminTtdGajiProps> = ({
  school,
  staffList,
  payrollList,
  signatures,
}) => {
  const schoolName = school.namaSekolah;
  const [tahunAjaran, setTahunAjaran] = useState(getCurrentAcademicYear());
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [inspectSig, setInspectSig] = useState<{ payroll: PayrollRecord; sig?: PayrollSignature } | null>(null);
  const [inspectSlip, setInspectSlip] = useState<{ payroll: PayrollRecord; sig?: PayrollSignature } | null>(null);

  useRegisterBackOverlay(Boolean(selectedMonthKey), () => setSelectedMonthKey(null));
  useRegisterBackOverlay(Boolean(inspectSig), () => setInspectSig(null));
  useRegisterBackOverlay(Boolean(inspectSlip), () => setInspectSlip(null));

  const sigMap = useMemo(() => new Map(signatures.map((s) => [s.payrollId, s])), [signatures]);

  const rows = useMemo(
    () =>
      payrollList
        .filter((p) => p.statusPayroll === 'DIPUBLIKASIKAN' && p.tahunAjaran === tahunAjaran)
        .map((p) => ({ payroll: p, signature: sigMap.get(p.id) })),
    [payrollList, tahunAjaran, sigMap]
  );

  const monthGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        bulan: number;
        tahun: number;
        label: string;
        sortKey: number;
        rows: Array<{ payroll: PayrollRecord; signature?: PayrollSignature }>;
        signedCount: number;
        unsignedCount: number;
      }
    >();

    for (const r of rows) {
      const bulan = Number(r.payroll.bulan) || 1;
      const tahun = Number(r.payroll.tahun) || new Date().getFullYear();
      const key = `${tahun}-${String(bulan).padStart(2, '0')}`;
      const existing = groups.get(key);
      const label = `${NAMA_BULAN[bulan - 1] || r.payroll.periodeLabel} ${tahun}`;
      if (!existing) {
        groups.set(key, {
          key,
          bulan,
          tahun,
          label,
          sortKey: tahun * 100 + bulan,
          rows: [r],
          signedCount: r.payroll.isSigned ? 1 : 0,
          unsignedCount: r.payroll.isSigned ? 0 : 1,
        });
      } else {
        existing.rows.push(r);
        if (r.payroll.isSigned) existing.signedCount += 1;
        else existing.unsignedCount += 1;
      }
    }

    return Array.from(groups.values())
      .map((g) => ({
        ...g,
        rows: [...g.rows].sort((a, b) => a.payroll.nama.localeCompare(b.payroll.nama, 'id')),
      }))
      .sort((a, b) => b.sortKey - a.sortKey);
  }, [rows]);

  const activeMonth = useMemo(
    () => monthGroups.find((g) => g.key === selectedMonthKey) || null,
    [monthGroups, selectedMonthKey]
  );

  return (
    <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
      {!activeMonth ? (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1F2937]">Rekap Tanda Tangan Gaji</h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Pantau status tanda tangan slip mukafaah per bulan yang telah dipublikasikan
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={tahunAjaran}
                onChange={(e) => {
                  setTahunAjaran(e.target.value);
                  setSelectedMonthKey(null);
                }}
                className="min-h-[38px] px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
              >
                {getAcademicYearOptions().map((ta) => (
                  <option key={ta} value={ta}>
                    TA {ta}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={rows.length === 0}
                onClick={() => void downloadTtdGajiRecapPdf(schoolName, `TA ${tahunAjaran}`, rows)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-[#093275] text-white text-xs font-semibold hover:bg-[#062152] disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#093275] text-white">
                <tr>
                  <th className="py-3 px-3.5 w-12">No</th>
                  <th className="py-3 px-3.5">Bulan</th>
                  <th className="py-3 px-3.5">Status</th>
                  <th className="py-3 px-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthGroups.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-[#6B7280]">
                      Belum ada payroll yang dipublikasikan untuk tahun ajaran {tahunAjaran}.
                    </td>
                  </tr>
                ) : (
                  monthGroups.map((g, idx) => (
                    <tr key={g.key} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-3.5 font-mono-tabular">{idx + 1}</td>
                      <td className="py-3 px-3.5 font-bold text-[#1F2937]">{g.label}</td>
                      <td className="py-3 px-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                            {g.signedCount} sudah TTD
                          </span>
                          <span className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
                            {g.unsignedCount} belum TTD
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedMonthKey(g.key)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-semibold whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Lihat Detail
                          </button>
                          <button
                            type="button"
                            onClick={() => void downloadTtdGajiRecapPdf(schoolName, g.label, g.rows)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-[#093275] font-semibold whitespace-nowrap"
                            title={`Unduh PDF ${g.label}`}
                          >
                            <Download className="w-3.5 h-3.5" />
                            PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-start gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setSelectedMonthKey(null)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#093275] text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Kembali
              </button>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#1F2937] truncate">
                  Rekap TTD Gaji — {activeMonth.label}
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                  {activeMonth.signedCount} sudah TTD · {activeMonth.unsignedCount} belum TTD (Total{' '}
                  {activeMonth.rows.length} pegawai)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void downloadTtdGajiRecapPdf(schoolName, activeMonth.label, activeMonth.rows)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-semibold whitespace-nowrap self-start sm:self-auto"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#093275] text-white">
                <tr>
                  <th className="py-3 px-3.5 w-12">No</th>
                  <th className="py-3 px-3.5">Nama Pegawai</th>
                  <th className="py-3 px-3.5 text-right">Nominal Mukafaah</th>
                  <th className="py-3 px-3.5">TTD</th>
                  <th className="py-3 px-3.5">Tgl &amp; Waktu TTD</th>
                  <th className="py-3 px-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeMonth.rows.map((r, idx) => {
                  const sigImg = r.signature?.signatureDataUrl || r.signature?.signatureStoragePath;
                  const signedAtText = r.signature?.signedAt || r.payroll.signedAt || '-';
                  return (
                    <tr key={r.payroll.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-3.5 font-mono-tabular">{idx + 1}</td>
                      <td className="py-3 px-3.5">
                        <p className="font-semibold text-[#1F2937]">{r.payroll.nama}</p>
                        {r.payroll.jabatan && (
                          <p className="text-[11px] text-[#6B7280]">{r.payroll.jabatan}</p>
                        )}
                      </td>
                      <td className="py-3 px-3.5 text-right font-mono-tabular font-bold text-[#093275]">
                        {formatRupiah(r.payroll.totalMukafaah)}
                      </td>
                      <td className="py-3 px-3.5">
                        {r.payroll.isSigned ? (
                          sigImg ? (
                            <button
                              type="button"
                              onClick={() => setInspectSig({ payroll: r.payroll, sig: r.signature })}
                              className="inline-block border border-slate-200 rounded-xl bg-white p-1 hover:border-[#093275] transition-colors"
                              title="Perbesar tanda tangan"
                            >
                              <img
                                src={sigImg}
                                alt={`TTD ${r.payroll.nama}`}
                                referrerPolicy="no-referrer"
                                className="h-9 w-24 object-contain"
                              />
                            </button>
                          ) : (
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass('Sudah TTD')}`}
                            >
                              Sudah TTD
                            </span>
                          )
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass('Belum TTD')}`}
                          >
                            Belum TTD
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3.5 font-mono-tabular text-[#6B7280]">
                        {signedAtText}
                      </td>
                      <td className="py-3 px-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectSlip({ payroll: r.payroll, sig: r.signature })}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-blue-200 bg-blue-50 text-[#093275] hover:bg-blue-100 font-semibold whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Slip
                          </button>
                          {r.payroll.isSigned && (
                            <button
                              type="button"
                              onClick={() => setInspectSig({ payroll: r.payroll, sig: r.signature })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-[#1F2937] font-semibold whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              TTD
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {inspectSig && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 short-landscape:p-2 overflow-y-auto"
          onClick={() => setInspectSig(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden"
          >
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-base">Bukti Tanda Tangan Digital</h3>
              <button type="button" onClick={() => setInspectSig(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 short-landscape:p-4 space-y-3 text-xs overflow-y-auto">
              <p>
                <strong>Nama:</strong> {inspectSig.payroll.nama}
              </p>
              <p>
                <strong>Periode:</strong> {inspectSig.payroll.periodeLabel} ·{' '}
                <strong className="font-mono-tabular">{formatRupiah(inspectSig.payroll.totalMukafaah)}</strong>
              </p>
              <p>
                <strong>Tgl &amp; Waktu TTD:</strong> {inspectSig.sig?.signedAt || inspectSig.payroll.signedAt}
              </p>
              {inspectSig.sig?.pernyataan && (
                <p className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-slate-700 leading-relaxed">
                  {inspectSig.sig.pernyataan}
                </p>
              )}
              {(inspectSig.sig?.signatureDataUrl || inspectSig.sig?.signatureStoragePath) && (
                <div className="border border-slate-200 rounded-xl p-2 bg-white text-center">
                  <img
                    src={inspectSig.sig.signatureDataUrl || inspectSig.sig.signatureStoragePath}
                    alt={`TTD ${inspectSig.payroll.nama}`}
                    referrerPolicy="no-referrer"
                    className="max-h-44 mx-auto object-contain"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <SlipGajiModal
        payroll={inspectSlip?.payroll || null}
        school={school}
        signature={inspectSlip?.sig || null}
        employeeEmail={
          inspectSlip
            ? inspectSlip.payroll.email ||
              staffList.find((s) => s.id === inspectSlip.payroll.staffId)?.email ||
              ''
            : ''
        }
        employeePendidikan={
          inspectSlip
            ? inspectSlip.payroll.pendidikan ||
              staffList.find((s) => s.id === inspectSlip.payroll.staffId)?.pendidikanTerakhir ||
              ''
            : ''
        }
        onClose={() => setInspectSlip(null)}
      />
    </div>
  );
};
