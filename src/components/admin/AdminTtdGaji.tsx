import React, { useMemo, useState } from 'react';
import { Download, Eye, FileText, X } from 'lucide-react';
import { downloadTtdGajiRecapPdf } from '../../lib/pdf';
import { formatRupiah, getAcademicYearOptions, getCurrentAcademicYear, getStatusBadgeClass } from '../../lib/utils';
import type { PayrollRecord, PayrollSignature, SchoolSettings, StaffProfile } from '../../types/app';
import { SlipGajiModal } from '../SlipGajiModal';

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
  const [inspectSig, setInspectSig] = useState<{ payroll: PayrollRecord; sig?: PayrollSignature } | null>(null);
  const [inspectSlip, setInspectSlip] = useState<{ payroll: PayrollRecord; sig?: PayrollSignature } | null>(null);

  const treasurerInfo = useMemo(() => {
    const found =
      staffList.find((s) => /bendahara/i.test(s.jabatan)) ||
      staffList.find((s) => /keuangan/i.test(s.jabatan));
    return {
      title: found?.jabatan || 'Bendahara Yayasan',
      name: found?.namaLengkap || school.namaSekolah,
      niy: found?.niy || '',
    };
  }, [staffList, school.namaSekolah]);

  const sigMap = useMemo(() => new Map(signatures.map((s) => [s.payrollId, s])), [signatures]);

  const rows = useMemo(
    () =>
      payrollList
        .filter((p) => p.statusPayroll === 'DIPUBLIKASIKAN' && p.tahunAjaran === tahunAjaran)
        .map((p) => ({ payroll: p, signature: sigMap.get(p.id) })),
    [payrollList, tahunAjaran, sigMap]
  );

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F2937]">Rekap Tanda Tangan Gaji</h2>
          <p className="text-xs text-[#6B7280]">Pantau status tanda tangan slip mukafaah yang telah dipublikasikan</p>
        </div>
        <div className="flex items-center gap-2">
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
            onClick={() => downloadTtdGajiRecapPdf(schoolName, tahunAjaran, rows)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0A3A82] text-white text-xs font-semibold hover:bg-[#062454]"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#0A3A82] text-white">
            <tr>
              <th className="py-2.5 px-3">No</th>
              <th className="py-2.5 px-3">Nama Pegawai</th>
              <th className="py-2.5 px-3">Periode</th>
              <th className="py-2.5 px-3 text-right">Total Mukafaah</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">Waktu TTD</th>
              <th className="py-2.5 px-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-[#6B7280]">
                  Belum ada payroll yang dipublikasikan untuk tahun ajaran {tahunAjaran}.
                </td>
              </tr>
            ) : (
              rows.map((r, idx) => (
                <tr key={r.payroll.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-mono-tabular">{idx + 1}</td>
                  <td className="py-2.5 px-3 font-semibold text-[#1F2937]">{r.payroll.nama}</td>
                  <td className="py-2.5 px-3">{r.payroll.periodeLabel}</td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-[#0A3A82]">
                    {formatRupiah(r.payroll.totalMukafaah)}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(
                        r.payroll.isSigned ? 'Sudah TTD' : 'Belum TTD'
                      )}`}
                    >
                      {r.payroll.isSigned ? 'Sudah TTD' : 'Belum TTD'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-mono-tabular text-[#6B7280]">
                    {r.signature?.signedAt || r.payroll.signedAt || '-'}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInspectSlip({ payroll: r.payroll, sig: r.signature })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 text-[#0A3A82] hover:bg-blue-100 font-semibold"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Slip
                      </button>
                      {r.payroll.isSigned && (
                        <button
                          type="button"
                          onClick={() => setInspectSig({ payroll: r.payroll, sig: r.signature })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 font-semibold"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          TTD
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {inspectSig && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="bg-gradient-to-r from-[#0A3A82] to-[#062454] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-bold text-base">Bukti Tanda Tangan Digital</h3>
              <button type="button" onClick={() => setInspectSig(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p>
                <strong>Nama:</strong> {inspectSig.payroll.nama}
              </p>
              <p>
                <strong>Periode:</strong> {inspectSig.payroll.periodeLabel} ·{' '}
                <strong className="font-mono-tabular">{formatRupiah(inspectSig.payroll.totalMukafaah)}</strong>
              </p>
              <p>
                <strong>Waktu TTD:</strong> {inspectSig.sig?.signedAt || inspectSig.payroll.signedAt}
              </p>
              {inspectSig.sig?.pernyataan && (
                <p className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-slate-700">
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
        signerTitle={treasurerInfo.title}
        signerName={treasurerInfo.name}
        signerNiy={treasurerInfo.niy || undefined}
        employeeEmail={
          inspectSlip
            ? inspectSlip.payroll.email ||
              staffList.find((s) => s.id === inspectSlip.payroll.staffId)?.email ||
              ''
            : ''
        }
        onClose={() => setInspectSlip(null)}
      />
    </div>
  );
};
