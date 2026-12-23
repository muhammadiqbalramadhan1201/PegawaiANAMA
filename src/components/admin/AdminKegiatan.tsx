import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Camera,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  MapPin,
  MessageCircle,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteActivity,
  deleteTanggalPenting,
  listTanggalPenting,
  saveActivity,
  saveTanggalPenting,
  uploadStaffDocument,
} from '../../lib/apiService';
import { downloadActivityReportPdf } from '../../lib/pdf';
import {
  formatTanggalRentangHariID,
  formatTanggalRentangID,
  generateId,
  getAcademicYearOptions,
  getCurrentAcademicYear,
  getJakartaDateParts,
  getStatusBadgeClass,
  parseLocationWithLink,
} from '../../lib/utils';
import type { Activity, ActivityAction, JenisPegawai, StaffProfile, TanggalPentingItem } from '../../types/app';
import { useRegisterBackOverlay } from '../../hooks/useDashboardBackNavigation';

interface AdminKegiatanProps {
  schoolName: string;
  staffList: StaffProfile[];
  activities: Activity[];
  activityActions: ActivityAction[];
  initialTab?: 'kegiatan' | 'tanggal_penting';
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

const JENIS_OPTIONS: JenisPegawai[] = [
  'Pegawai Tetap',
  'Pegawai Kontrak 1',
  'Pegawai Kontrak 2',
  'Pegawai Freelance',
  'Training',
];

export const AdminKegiatan: React.FC<AdminKegiatanProps> = ({
  schoolName,
  staffList,
  activities,
  activityActions,
  initialTab = 'kegiatan',
  onRefresh,
  onFeedback,
}) => {
  const now = getJakartaDateParts();
  const [activeTab, setActiveTab] = useState<'kegiatan' | 'tanggal_penting'>(initialTab);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [inspectActivity, setInspectActivity] = useState<Activity | null>(null);
  const [inspectSigUrl, setInspectSigUrl] = useState<string | null>(null);
  const [previewFotoUrl, setPreviewFotoUrl] = useState<{ url: string; title: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null);

  // Tanggal Penting state (now managed inside Menu Kegiatan)
  const [tanggalPentingList, setTanggalPentingList] = useState<TanggalPentingItem[]>([]);
  const [loadingTgp, setLoadingTgp] = useState(false);
  const [tgpModal, setTgpModal] = useState<(Partial<TanggalPentingItem> & { isNew: boolean }) | null>(null);
  const [confirmDeleteTgp, setConfirmDeleteTgp] = useState<TanggalPentingItem | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const loadTanggalPenting = useCallback(async () => {
    setLoadingTgp(true);
    try {
      const rows = await listTanggalPenting(true);
      setTanggalPentingList(rows);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal memuat daftar Tanggal Penting.');
    } finally {
      setLoadingTgp(false);
    }
  }, [onFeedback]);

  useEffect(() => {
    void loadTanggalPenting();
  }, [loadTanggalPenting]);

  useRegisterBackOverlay(showForm, () => setShowForm(false));
  useRegisterBackOverlay(Boolean(inspectActivity), () => setInspectActivity(null));
  useRegisterBackOverlay(Boolean(inspectSigUrl), () => setInspectSigUrl(null));
  useRegisterBackOverlay(Boolean(previewFotoUrl), () => setPreviewFotoUrl(null));
  useRegisterBackOverlay(Boolean(tgpModal), () => setTgpModal(null));
  useRegisterBackOverlay(Boolean(confirmDeleteTgp), () => setConfirmDeleteTgp(null));

  const [namaKegiatan, setNamaKegiatan] = useState('');
  const [lokasi, setLokasi] = useState('');
  const [lokasiUrl, setLokasiUrl] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const [tampilDiTanggalPenting, setTampilDiTanggalPenting] = useState(true);
  const [tanggal, setTanggal] = useState(now.isoDate);
  const [tanggalSelesai, setTanggalSelesai] = useState(now.isoDate);
  const [jamMulai, setJamMulai] = useState('08:00');
  const [jamSelesai, setJamSelesai] = useState('11:00');
  const [tahunAjaran, setTahunAjaran] = useState(getCurrentAcademicYear());
  const [selectedJenis, setSelectedJenis] = useState<string[]>([]);
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([]);

  const activeStaff = useMemo(
    () => staffList.filter((s) => s.statusPegawai === 'Aktif' && s.statusAkun === 'Aktif'),
    [staffList]
  );

  const openCreate = () => {
    setEditing(null);
    setNamaKegiatan('');
    setLokasi('');
    setLokasiUrl('');
    setFotoUrl('');
    setTampilDiTanggalPenting(true);
    setTanggal(now.isoDate);
    setTanggalSelesai(now.isoDate);
    setJamMulai('08:00');
    setJamSelesai('11:00');
    setTahunAjaran(getCurrentAcademicYear());
    setSelectedJenis([]);
    setSelectedStaffIds([]);
    setShowForm(true);
  };

  const openEdit = (act: Activity) => {
    setEditing(act);
    setNamaKegiatan(act.namaKegiatan);
    setLokasi(act.lokasi);
    setLokasiUrl(act.lokasiUrl || '');
    setFotoUrl(act.fotoUrl || '');
    setTampilDiTanggalPenting(act.tampilDiTanggalPenting !== false);
    setTanggal(act.tanggal);
    setTanggalSelesai(act.tanggalSelesai || act.tanggal);
    setJamMulai(act.jamMulai);
    setJamSelesai(act.jamSelesai);
    setTahunAjaran(act.tahunAjaran);
    setSelectedJenis(act.targetJenisPegawai || []);
    setSelectedStaffIds(act.targetStaffIds || []);
    setShowForm(true);
  };

  const toggleJenis = (jenis: string) => {
    const next = selectedJenis.includes(jenis)
      ? selectedJenis.filter((j) => j !== jenis)
      : [...selectedJenis, jenis];
    setSelectedJenis(next);
    const matchingIds = activeStaff.filter((s) => next.includes(s.jenisPegawai)).map((s) => s.id);
    setSelectedStaffIds(matchingIds);
  };

  const toggleStaff = (id: string) => {
    setSelectedStaffIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const uploadedUrl = await uploadStaffDocument(file, 'activity_photo');
      setFotoUrl(uploadedUrl);
      onFeedback('ok', 'Foto kegiatan berhasil diunggah.');
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal mengunggah foto kegiatan.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedStaffIds.length === 0) {
      onFeedback('err', 'Pilih minimal satu pegawai sasaran kegiatan.');
      return;
    }
    const endDate = tanggalSelesai || tanggal;
    if (endDate < tanggal) {
      onFeedback('err', 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
      return;
    }
    setSaving(true);
    try {
      const [y, m] = tanggal.split('-').map(Number);
      const targetStaffUids = activeStaff
        .filter((s) => selectedStaffIds.includes(s.id) && s.uid)
        .map((s) => s.uid);

      await saveActivity(
        {
          id: editing ? editing.id : generateId('act'),
          namaKegiatan: namaKegiatan.trim(),
          lokasi: lokasi.trim(),
          lokasiUrl: lokasiUrl.trim() || undefined,
          fotoUrl: fotoUrl.trim() || undefined,
          tampilDiTanggalPenting,
          tanggal,
          tanggalSelesai: endDate,
          bulan: m || now.month,
          tahun: y || now.year,
          jamMulai,
          jamSelesai,
          tahunAjaran,
          targetJenisPegawai: selectedJenis,
          targetStaffIds: selectedStaffIds,
          targetStaffUids,
        },
        !editing
      );
      setShowForm(false);
      await Promise.all([onRefresh(), loadTanggalPenting()]);
      onFeedback('ok', `Kegiatan "${namaKegiatan}" berhasil disimpan.`);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan kegiatan.');
    } finally {
      setSaving(false);
    }
  };

  const shareWhatsApp = (act: Activity) => {
    const parsedLoc = parseLocationWithLink(act.lokasi, act.lokasiUrl);
    const locLine = parsedLoc.url
      ? parsedLoc.label && parsedLoc.label !== parsedLoc.url
        ? `${parsedLoc.label} (${parsedLoc.url})`
        : parsedLoc.url
      : parsedLoc.label;
    const msg = `Bismillah,\nPENGUMUMAN KEGIATAN\n*${act.namaKegiatan}*\nInsyaa Allah dilaksanakan pada:\n\u{1F5D3}\u{FE0F} Hari, Tanggal : ${formatTanggalRentangHariID(act.tanggal, act.tanggalSelesai)}\n\u{23F0} Jam : ${act.jamMulai} - ${act.jamSelesai} WIB\n\u{1F4CD} Lokasi : ${locLine}\n\nMohon melakukan konfirmasi kehadiran/TTD di APP PEGAWAI.\nLink: https://PegawaiMAN.web.id`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const handleDownloadActivityPdf = async (
    act: Activity,
    targetStaffObjs: StaffProfile[],
    actsForThis: ActivityAction[]
  ) => {
    setDownloadingPdfId(act.id);
    try {
      await downloadActivityReportPdf(schoolName, act, targetStaffObjs, actsForThis);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal membuat laporan PDF kegiatan.');
    } finally {
      setDownloadingPdfId((prev) => (prev === act.id ? null : prev));
    }
  };

  const handleSaveTanggalPenting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tgpModal) return;
    const start = String(tgpModal.tanggalMulai || '').trim();
    const end = String(tgpModal.tanggalSelesai || start).trim();
    if (!String(tgpModal.namaKegiatan || '').trim() || !start) {
      onFeedback('err', 'Nama agenda dan tanggal mulai wajib diisi.');
      return;
    }
    if (end < start) {
      onFeedback('err', 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
      return;
    }
    setSaving(true);
    try {
      await saveTanggalPenting({ ...tgpModal, tanggalSelesai: end }, tgpModal.isNew);
      setTgpModal(null);
      await Promise.all([loadTanggalPenting(), onRefresh()]);
      onFeedback('ok', 'Tanggal Penting berhasil disimpan.');
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan Tanggal Penting.');
    } finally {
      setSaving(false);
    }
  };

  if (inspectActivity) {
    const actsForThis = activityActions.filter((a) => a.activityId === inspectActivity.id);
    const targetStaffObjs = staffList.filter((s) => inspectActivity.targetStaffIds.includes(s.id));
    const ttdCount = actsForThis.filter((a) => a.tipeAksi === 'TTD').length;
    const izinCount = actsForThis.filter((a) => a.tipeAksi === 'IZIN').length;
    const belumCount = Math.max(0, targetStaffObjs.length - actsForThis.length);

    return (
      <div className="space-y-4">
        <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-start gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setInspectActivity(null)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#093275] text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Kembali
              </button>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#1F2937] break-words">
                  Daftar Peserta &amp; TTD — {inspectActivity.namaKegiatan}
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                  {formatTanggalRentangHariID(inspectActivity.tanggal, inspectActivity.tanggalSelesai)} ·{' '}
                  {inspectActivity.jamMulai}–{inspectActivity.jamSelesai} WIB
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={downloadingPdfId === inspectActivity.id}
              onClick={() => void handleDownloadActivityPdf(inspectActivity, targetStaffObjs, actsForThis)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-semibold whitespace-nowrap self-start sm:self-auto disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              {downloadingPdfId === inspectActivity.id ? 'Menyiapkan PDF...' : 'Unduh PDF'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-[#1F2937] font-semibold">
              Peserta: {targetStaffObjs.length}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold">
              TTD: {ttdCount}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[#093275] font-bold">
              Izin: {izinCount}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-600 font-bold">
              Belum: {belumCount}
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            {targetStaffObjs.map((s, idx) => {
              const act = actsForThis.find((a) => a.staffId === s.id || (s.uid && a.staffUid === s.uid));
              const status = act ? act.tipeAksi : 'BELUM';
              const sigUrl =
                act?.tipeAksi === 'TTD' ? act.signatureDataUrl || act.signatureStoragePath || '' : '';
              return (
                <div
                  key={s.id}
                  className="p-3.5 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-bold text-[#1F2937]">
                      {idx + 1}. {s.namaLengkap}
                    </p>
                    <p className="text-[#6B7280]">
                      {s.jenisPegawai}
                      {act?.actedAt ? ` · ${act.actedAt}` : ''}
                      {act?.alasanIzin ? ` · Alasan: ${act.alasanIzin}` : ''}
                    </p>
                    {act?.saran && (
                      <div className="mt-1 px-3 py-2 rounded-xl bg-blue-50/80 border border-blue-200 text-[#1F2937] text-[11px] leading-relaxed">
                        <span className="font-bold text-[#093275]">Saran: </span>
                        <span className="whitespace-pre-line break-words">{act.saran}</span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(status)}`}>
                      {status}
                    </span>
                    {sigUrl ? (
                      <button
                        type="button"
                        onClick={() => setInspectSigUrl(sigUrl)}
                        title="Perbesar tanda tangan"
                        className="bg-white border border-slate-200 rounded-xl p-1 hover:ring-2 hover:ring-[#093275] transition-shadow"
                      >
                        <img
                          src={sigUrl}
                          alt={`TTD ${s.namaLengkap}`}
                          referrerPolicy="no-referrer"
                          className="h-11 w-28 object-contain"
                        />
                      </button>
                    ) : (
                      <span className="text-[11px] text-[#6B7280] w-28 text-center">
                        {status === 'IZIN' ? 'Izin' : 'Belum TTD'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {inspectSigUrl && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
            onClick={() => setInspectSigUrl(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl p-4 max-w-sm w-full space-y-3 shadow-xl border border-slate-200"
            >
              <div className="flex justify-between items-center">
                <strong className="text-sm text-[#1F2937]">Gambar Tanda Tangan</strong>
                <button type="button" onClick={() => setInspectSigUrl(null)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
              <img src={inspectSigUrl} alt="Tanda tangan" referrerPolicy="no-referrer" className="w-full border rounded-xl" />
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Section Switcher */}
      <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#1F2937]">Manajemen Kegiatan &amp; Tanggal Penting</h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Kelola jadwal kegiatan pegawai (mendukung periode multi-hari), foto profil kegiatan, tautan lokasi, serta agenda Tanggal Penting.
            </p>
          </div>
          {activeTab === 'kegiatan' ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 rounded-xl bg-[#093275] text-white text-xs font-bold hover:bg-[#062152] whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              Buat Kegiatan
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                setTgpModal({
                  isNew: true,
                  namaKegiatan: '',
                  tanggalMulai: now.isoDate,
                  tanggalSelesai: now.isoDate,
                  keterangan: '',
                  targetStaffIds: [],
                  isLibur: false,
                  statusAktif: 'Aktif',
                })
              }
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 rounded-xl bg-[#093275] text-white text-xs font-bold hover:bg-[#062152] whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              Tambah Tanggal Penting
            </button>
          )}
        </div>

        {/* Clean Segmented Sub-Tab Switcher */}
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('kegiatan')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
              activeTab === 'kegiatan'
                ? 'bg-[#093275] text-white shadow-sm'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            Kegiatan Pegawai ({activities.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tanggal_penting')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
              activeTab === 'tanggal_penting'
                ? 'bg-[#093275] text-white shadow-sm'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            Tanggal Penting ({tanggalPentingList.length})
          </button>
        </div>
      </div>

      {/* TAB 1: KEGIATAN PEGAWAI */}
      {activeTab === 'kegiatan' && (
        <>
          {activities.length === 0 ? (
            <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-8 text-center text-xs text-[#6B7280]">
              Belum ada kegiatan terdaftar.
            </div>
          ) : (
            <div className="space-y-3.5">
              {activities.map((act) => {
                const actsForThis = activityActions.filter((a) => a.activityId === act.id);
                const ttdCount = actsForThis.filter((a) => a.tipeAksi === 'TTD').length;
                const izinCount = actsForThis.filter((a) => a.tipeAksi === 'IZIN').length;
                const saranCount = actsForThis.filter((a) => Boolean(a.saran && a.saran.trim())).length;
                const targetCount = act.targetStaffIds?.length || 0;
                const belumCount = Math.max(0, targetCount - actsForThis.length);
                const targetStaffObjs = staffList.filter((s) => act.targetStaffIds.includes(s.id));
                const parsedLoc = parseLocationWithLink(act.lokasi, act.lokasiUrl);

                return (
                  <div
                    key={act.id}
                    className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      {act.fotoUrl ? (
                        <button
                          type="button"
                          onClick={() => setPreviewFotoUrl({ url: act.fotoUrl!, title: act.namaKegiatan })}
                          className="w-20 h-20 rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0 hover:ring-2 hover:ring-[#093275] transition-all"
                          title="Klik untuk memperbesar foto kegiatan"
                        >
                          <img
                            src={act.fotoUrl}
                            alt={act.namaKegiatan}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ) : (
                        <div className="w-20 h-20 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center text-slate-400 shrink-0">
                          <ImageIcon className="w-6 h-6" />
                          <span className="text-[9px] mt-1 font-semibold">Tanpa Foto</span>
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-sm text-[#1F2937]">{act.namaKegiatan}</h3>
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                            TA {act.tahunAjaran}
                          </span>
                          {act.tampilDiTanggalPenting && (
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-[#093275] border border-blue-200 text-[10px] font-bold">
                              Terkoneksi Tanggal Penting
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4B5563]">
                          <span className="inline-flex items-center gap-1 font-medium text-[#1F2937] tabular-nums">
                            <Calendar className="w-3.5 h-3.5 text-[#093275] shrink-0" />
                            {formatTanggalRentangHariID(act.tanggal, act.tanggalSelesai)}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono-tabular">
                            <Clock className="w-3.5 h-3.5 text-[#093275] shrink-0" />
                            {act.jamMulai}–{act.jamSelesai} WIB
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#374151]">
                          <MapPin className="w-3.5 h-3.5 text-[#093275] shrink-0" />
                          {parsedLoc.label && parsedLoc.label !== parsedLoc.url && (
                            <span className="break-words">{parsedLoc.label}</span>
                          )}
                          {parsedLoc.url && (
                            <a
                              href={parsedLoc.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 border border-blue-200 text-[#093275] font-semibold text-[11px] hover:bg-blue-100"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Buka Tautan Lokasi
                            </a>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-mono-tabular">
                          <span className="text-[#4B5563]">
                            Peserta: <strong className="text-[#1F2937]">{targetCount}</strong>
                          </span>
                          <span className="text-emerald-700">
                            TTD: <strong>{ttdCount}</strong>
                          </span>
                          <span className="text-blue-700">
                            Izin: <strong>{izinCount}</strong>
                          </span>
                          <span className="text-red-600">
                            Belum: <strong>{belumCount}</strong>
                          </span>
                          {saranCount > 0 && (
                            <span className="text-[#093275]">
                              Saran: <strong>{saranCount}</strong>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                      <button
                        type="button"
                        onClick={() => setInspectActivity(act)}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Peserta &amp; TTD
                      </button>
                      <button
                        type="button"
                        onClick={() => shareWhatsApp(act)}
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100"
                        title="Bagikan ke WhatsApp"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WA
                      </button>
                      <button
                        type="button"
                        disabled={downloadingPdfId === act.id}
                        onClick={() => void handleDownloadActivityPdf(act, targetStaffObjs, actsForThis)}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#093275] text-white text-xs font-semibold hover:bg-[#062152] whitespace-nowrap disabled:opacity-60"
                        title="Unduh Laporan PDF"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {downloadingPdfId === act.id ? 'Memuat...' : 'PDF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(act)}
                        className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50"
                        title="Edit"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteActivity(act.id);
                          await Promise.all([onRefresh(), loadTanggalPenting()]);
                          onFeedback('ok', 'Kegiatan dihapus.');
                        }}
                        className="p-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50"
                        title="Hapus"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* TAB 2: TANGGAL PENTING */}
      {activeTab === 'tanggal_penting' && (
        <section className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-[#1F2937]">Daftar Tanggal Penting (Tampil di Dashboard Pegawai)</h3>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Berisi agenda manual maupun kegiatan pegawai yang dicentang &ldquo;Hubungkan ke Tanggal Penting Dashboard&rdquo;. Mendukung periode beberapa hari.
            </p>
          </div>

          {loadingTgp && tanggalPentingList.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B7280]">Memuat Tanggal Penting...</div>
          ) : tanggalPentingList.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B7280]">
              Belum ada Tanggal Penting terdaftar.
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              {tanggalPentingList.map((t) => {
                const parsedLoc = parseLocationWithLink(t.lokasi || '', t.lokasiUrl);
                return (
                  <div
                    key={t.id}
                    className="p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {t.fotoUrl && (
                        <button
                          type="button"
                          onClick={() => setPreviewFotoUrl({ url: t.fotoUrl!, title: t.namaKegiatan })}
                          className="w-14 h-14 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0 hover:ring-2 hover:ring-[#093275]"
                          title="Ketuk untuk perbesar foto"
                        >
                          <img
                            src={t.fotoUrl}
                            alt={t.namaKegiatan}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-[#1F2937] break-words">{t.namaKegiatan}</span>
                          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${getStatusBadgeClass(t.statusAktif)}`}>
                            {t.statusAktif}
                          </span>
                          {t.isLibur && (
                            <span className="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                              Hari Libur
                            </span>
                          )}
                          {t.activityId && (
                            <span className="px-2 py-0.5 rounded-lg bg-blue-50 text-[#093275] border border-blue-200 text-[10px] font-bold">
                              Terkoneksi Kegiatan
                            </span>
                          )}
                        </div>
                        <p className="font-semibold text-[#093275] font-mono-tabular">
                          {formatTanggalRentangHariID(t.tanggalMulai, t.tanggalSelesai)}
                        </p>
                        {t.keterangan && (
                          <p className="text-[#4B5563] whitespace-pre-line break-words">{t.keterangan}</p>
                        )}
                        {(t.lokasi || t.lokasiUrl) && (
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#374151]">
                            <MapPin className="w-3.5 h-3.5 text-[#093275] shrink-0" />
                            {parsedLoc.label && parsedLoc.label !== parsedLoc.url && (
                              <span className="break-words">{parsedLoc.label}</span>
                            )}
                            {parsedLoc.url && (
                              <a
                                href={parsedLoc.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 border border-blue-200 text-[#093275] font-semibold hover:bg-blue-100"
                              >
                                <ExternalLink className="w-3 h-3" />
                                Buka Lokasi
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => setTgpModal({ ...t, isNew: false })}
                        className="p-2 rounded-xl border border-slate-200 hover:bg-slate-100"
                        title="Edit Tanggal Penting"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTgp(t)}
                        className="p-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50"
                        title="Hapus Tanggal Penting"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Create / Edit Activity Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-bold text-base">{editing ? 'Edit Kegiatan' : 'Buat Kegiatan Baru'}</h3>
              <button type="button" onClick={() => setShowForm(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3 overflow-y-auto text-xs">
              <div>
                <label className="block font-bold mb-1">Nama Kegiatan *</label>
                <input
                  type="text"
                  value={namaKegiatan}
                  onChange={(e) => setNamaKegiatan(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">Lokasi (Teks Biasa atau Paste Link) *</label>
                  <input
                    type="text"
                    value={lokasi}
                    onChange={(e) => setLokasi(e.target.value)}
                    placeholder="Misal: Aula MAN 1 atau paste URL Zoom/Maps"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Link Lokasi Khusus (Opsional)</label>
                  <input
                    type="url"
                    value={lokasiUrl}
                    onChange={(e) => setLokasiUrl(e.target.value)}
                    placeholder="https://maps.app.goo.gl/... atau link rapat"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              {/* Photo Upload */}
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <label className="block font-bold text-[#1F2937]">Foto Profil Kegiatan (Opsional)</label>
                <div className="flex flex-wrap items-center gap-3">
                  {fotoUrl ? (
                    <div className="relative w-20 h-20 rounded-xl overflow-hidden border border-slate-300 bg-white">
                      <img
                        src={fotoUrl}
                        alt="Preview kegiatan"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setFotoUrl('')}
                        className="absolute top-1 right-1 p-1 rounded-full bg-red-600 text-white shadow"
                        title="Hapus foto"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <div className="w-20 h-20 rounded-xl border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center text-slate-400">
                      <Camera className="w-5 h-5" />
                      <span className="text-[10px] mt-1">Belum ada</span>
                    </div>
                  )}

                  <div className="flex-1 min-w-[180px] space-y-1.5">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer font-semibold text-[#1F2937]">
                      <Camera className="w-3.5 h-3.5 text-[#093275]" />
                      <span>{uploadingPhoto ? 'Mengunggah foto...' : fotoUrl ? 'Ganti Foto Kegiatan' : 'Unggah Foto Kegiatan'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingPhoto}
                        onChange={(e) => void handlePhotoUpload(e.target.files?.[0])}
                      />
                    </label>
                    <p className="text-[11px] text-[#6B7280]">
                      Foto ini menjadi gambar profil kegiatan yang dapat dilihat dan diperbesar oleh pegawai.
                    </p>
                  </div>
                </div>
              </div>

              {/* Date Range (Periode Tanggal) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">Tanggal Mulai *</label>
                  <input
                    type="date"
                    value={tanggal}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setTanggal(nextStart);
                      if (!tanggalSelesai || tanggalSelesai < nextStart) {
                        setTanggalSelesai(nextStart);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Tanggal Selesai (Periode) *</label>
                  <input
                    type="date"
                    min={tanggal}
                    value={tanggalSelesai || tanggal}
                    onChange={(e) => setTanggalSelesai(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-bold mb-1">Jam Mulai *</label>
                  <input
                    type="time"
                    value={jamMulai}
                    onChange={(e) => setJamMulai(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Jam Selesai *</label>
                  <input
                    type="time"
                    value={jamSelesai}
                    onChange={(e) => setJamSelesai(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Tahun Ajaran</label>
                  <select
                    value={tahunAjaran}
                    onChange={(e) => setTahunAjaran(e.target.value)}
                    className="w-full px-2 py-2 rounded-xl border border-slate-300"
                  >
                    {getAcademicYearOptions().map((ta) => (
                      <option key={ta} value={ta}>
                        {ta}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-blue-200 bg-blue-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tampilDiTanggalPenting}
                  onChange={(e) => setTampilDiTanggalPenting(e.target.checked)}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-bold text-[#093275] block">Hubungkan ke Tanggal Penting Dashboard</span>
                  <span className="text-[11px] text-[#4B5563]">
                    Otomatis menyinkronkan periode kegiatan ini ke daftar Tanggal Penting untuk peserta sasaran.
                  </span>
                </div>
              </label>

              <div>
                <label className="block font-bold mb-1.5">Pilih Cepat Berdasarkan Jenis Pegawai</label>
                <div className="flex flex-wrap gap-1.5">
                  {JENIS_OPTIONS.map((j) => (
                    <button
                      key={j}
                      type="button"
                      onClick={() => toggleJenis(j)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold ${
                        selectedJenis.includes(j)
                          ? 'bg-[#093275] text-white border-[#093275]'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {j}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1.5">
                  Pegawai yang Dituju ({selectedStaffIds.length} dipilih)
                </label>
                <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1">
                  {activeStaff.map((s) => (
                    <label key={s.id} className="flex items-center gap-2 p-1.5 rounded hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedStaffIds.includes(s.id)}
                        onChange={() => toggleStaff(s.id)}
                      />
                      <span className="font-semibold text-[#1F2937]">{s.namaLengkap}</span>
                      <span className="text-[#6B7280]">({s.jenisPegawai})</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingPhoto}
                  className="px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Kegiatan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tanggal Penting Create / Edit Modal */}
      {tgpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 short-landscape:p-2 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden text-xs">
            <div className="bg-gradient-to-r from-[#093275] to-[#062152] text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-sm">{tgpModal.isNew ? 'Tambah Tanggal Penting' : 'Edit Tanggal Penting'}</h3>
              <button type="button" onClick={() => setTgpModal(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveTanggalPenting} className="p-5 short-landscape:p-4 space-y-3 overflow-y-auto">
              <div>
                <label className="block font-bold mb-1">Nama Kegiatan / Agenda *</label>
                <input
                  type="text"
                  required
                  placeholder="Misal: Rapat Kerja Ma'had"
                  value={tgpModal.namaKegiatan || ''}
                  onChange={(e) => setTgpModal({ ...tgpModal, namaKegiatan: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Tanggal Mulai *</label>
                  <input
                    type="date"
                    required
                    value={tgpModal.tanggalMulai || ''}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setTgpModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              tanggalMulai: nextStart,
                              tanggalSelesai:
                                !prev.tanggalSelesai || prev.tanggalSelesai < nextStart
                                  ? nextStart
                                  : prev.tanggalSelesai,
                            }
                          : null
                      );
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Tanggal Selesai</label>
                  <input
                    type="date"
                    min={tgpModal.tanggalMulai || undefined}
                    value={tgpModal.tanggalSelesai || tgpModal.tanggalMulai || ''}
                    onChange={(e) => setTgpModal({ ...tgpModal, tanggalSelesai: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Keterangan / Deskripsi</label>
                <textarea
                  rows={2}
                  value={tgpModal.keterangan || ''}
                  onChange={(e) => setTgpModal({ ...tgpModal, keterangan: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-rose-200 bg-rose-50/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(tgpModal.isLibur)}
                  onChange={(e) => setTgpModal({ ...tgpModal, isLibur: e.target.checked })}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-bold text-rose-800 block">Tetapkan sebagai Hari Libur</span>
                  <span className="text-[11px] text-[#4B5563]">
                    Jika dicentang, status hari ini di pegawai otomatis berubah menjadi Libur (walaupun hari kerja). Pegawai tetap bisa Check In dengan mengisi alasan.
                  </span>
                </div>
              </label>
              <div>
                <label className="block font-bold mb-1">Status</label>
                <select
                  value={tgpModal.statusAktif || 'Aktif'}
                  onChange={(e) =>
                    setTgpModal({ ...tgpModal, statusAktif: e.target.value as 'Aktif' | 'Tidak Aktif' })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Tidak Aktif">Tidak Aktif</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setTgpModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#093275] text-white font-bold disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Tanggal Penting Modal */}
      {confirmDeleteTgp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 short-landscape:p-2 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm max-h-[92dvh] flex flex-col overflow-hidden text-xs">
            <div className="bg-red-600 text-white px-5 py-3.5 short-landscape:py-2.5 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-sm">Konfirmasi Hapus</h3>
              <button type="button" onClick={() => setConfirmDeleteTgp(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 short-landscape:p-4 space-y-4 overflow-y-auto">
              <p className="text-[#1F2937] leading-relaxed">
                Hapus Tanggal Penting <strong>{confirmDeleteTgp.namaKegiatan}</strong>?
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteTgp(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      await deleteTanggalPenting(confirmDeleteTgp.id);
                      setConfirmDeleteTgp(null);
                      await Promise.all([loadTanggalPenting(), onRefresh()]);
                      onFeedback('ok', 'Tanggal Penting dihapus.');
                    } catch (err) {
                      onFeedback('err', err instanceof Error ? err.message : 'Gagal menghapus Tanggal Penting.');
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-60"
                >
                  {saving ? 'Menghapus...' : 'Hapus'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {previewFotoUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setPreviewFotoUrl(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl p-4 max-w-lg w-full space-y-3 shadow-xl border border-slate-200"
          >
            <div className="flex justify-between items-center gap-2">
              <strong className="text-sm text-[#1F2937] truncate">{previewFotoUrl.title}</strong>
              <button type="button" onClick={() => setPreviewFotoUrl(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewFotoUrl.url}
              alt={previewFotoUrl.title}
              referrerPolicy="no-referrer"
              className="w-full max-h-[70vh] object-contain rounded-xl border border-slate-200 bg-slate-50"
            />
          </div>
        </div>
      )}
    </div>
  );
};
