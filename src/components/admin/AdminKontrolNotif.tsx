import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock,
  Play,
  Plus,
  RefreshCw,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import {
  createScheduledNotification,
  deleteScheduledNotification,
  getNotificationControlsAdmin,
  processScheduledNotificationsNow,
  saveNotificationControlsAdmin,
  sendAttendanceReminderNow,
} from '../../lib/apiService';
import { formatTanggalID, getJakartaDateParts } from '../../lib/utils';
import type {
  DayKey,
  NotificationCategoryKey,
  NotificationCategoryRule,
  NotificationControlSettings,
  ScheduledNotificationItem,
  StaffProfile,
} from '../../types/app';

interface AdminKontrolNotifProps {
  staffList: StaffProfile[];
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

const DAY_LABELS: { key: DayKey; label: string }[] = [
  { key: 'senin', label: 'Senin' },
  { key: 'selasa', label: 'Selasa' },
  { key: 'rabu', label: 'Rabu' },
  { key: 'kamis', label: 'Kamis' },
  { key: 'jumat', label: 'Jumat' },
  { key: 'sabtu', label: 'Sabtu' },
  { key: 'minggu', label: 'Minggu' },
];

const CATEGORY_ORDER: NotificationCategoryKey[] = [
  'slip_gaji',
  'berita_acara',
  'kegiatan',
  'tanggal_penting',
  'pengumuman',
  'izin_cuti',
  'izin_keluar',
  'periode_kinerja',
  'tugas_kinerja',
  'pengingat_absensi',
];

const H_OPTIONS = [7, 3, 2, 1, 0];

const TARGET_MENU_OPTIONS = [
  { value: 'dashboard', label: 'Halaman Awal Pegawai' },
  { value: 'kegiatan', label: 'Menu Kegiatan' },
  { value: 'ttd', label: 'Menu Slip Gaji & Berita Acara (TTD)' },
  { value: 'tanggal_penting', label: 'Modal Tanggal Penting' },
  { value: 'kinerja', label: 'Menu Kinerja Pegawai' },
  { value: 'presensi', label: 'Menu Presensi Harian' },
];

export const AdminKontrolNotif: React.FC<AdminKontrolNotifProps> = ({ staffList, onFeedback }) => {
  const now = getJakartaDateParts();
  const [settings, setSettings] = useState<NotificationControlSettings | null>(null);
  const [scheduled, setScheduled] = useState<ScheduledNotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [processingQueue, setProcessingQueue] = useState(false);
  const [remindingMode, setRemindingMode] = useState<string | null>(null);

  // Custom notification composer
  const [customTitle, setCustomTitle] = useState('');
  const [customMessage, setCustomMessage] = useState('');
  const [customTargetMenu, setCustomTargetMenu] = useState('dashboard');
  const [customTargetAll, setCustomTargetAll] = useState(true);
  const [customSelectedStaffIds, setCustomSelectedStaffIds] = useState<string[]>([]);
  const [customSendNow, setCustomSendNow] = useState(true);
  const [customDate, setCustomDate] = useState(now.isoDate);
  const [customTime, setCustomTime] = useState('07:30');
  const [customSendPush, setCustomSendPush] = useState(true);
  const [customShowInApp, setCustomShowInApp] = useState(true);
  const [sendingCustom, setSendingCustom] = useState(false);

  const activeStaff = useMemo(
    () => staffList.filter((s) => s.statusPegawai === 'Aktif' && s.statusAkun === 'Aktif'),
    [staffList]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getNotificationControlsAdmin();
      setSettings(res.settings);
      setScheduled(res.scheduled || []);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal memuat pengaturan notifikasi.');
    } finally {
      setLoading(false);
    }
  }, [onFeedback]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const updateCategoryRule = (
    key: NotificationCategoryKey,
    patch: Partial<NotificationCategoryRule>
  ) => {
    setSettings((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        categories: {
          ...prev.categories,
          [key]: {
            ...prev.categories[key],
            ...patch,
          },
        },
      };
    });
  };

  const toggleCategoryDayBefore = (key: NotificationCategoryKey, dayVal: number) => {
    if (!settings) return;
    const current = settings.categories[key]?.daysBefore || [];
    const next = current.includes(dayVal)
      ? current.filter((d) => d !== dayVal)
      : [...current, dayVal].sort((a, b) => b - a);
    updateCategoryRule(key, { daysBefore: next });
  };

  const toggleGlobalDay = (dayKey: DayKey) => {
    if (!settings) return;
    const cur = settings.globalActiveDays;
    const next = cur.includes(dayKey) ? cur.filter((d) => d !== dayKey) : [...cur, dayKey];
    if (next.length === 0) {
      onFeedback('err', 'Minimal pilih 1 hari aktif pengiriman notifikasi.');
      return;
    }
    setSettings({ ...settings, globalActiveDays: next });
  };

  const handleSaveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const res = await saveNotificationControlsAdmin(settings);
      setSettings(res.settings);
      onFeedback('ok', 'Pengaturan kontrol notifikasi pegawai berhasil disimpan.');
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan notifikasi.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim() || !customMessage.trim()) {
      onFeedback('err', 'Judul dan isi notifikasi wajib diisi.');
      return;
    }
    if (!customTargetAll && customSelectedStaffIds.length === 0) {
      onFeedback('err', 'Pilih minimal satu pegawai sasaran.');
      return;
    }
    setSendingCustom(true);
    try {
      const res = await createScheduledNotification({
        category: 'pengumuman',
        title: customTitle.trim(),
        message: customMessage.trim(),
        targetMenu: customTargetMenu,
        targetStaffIds: customTargetAll ? [] : customSelectedStaffIds,
        sendNow: customSendNow,
        scheduledDate: customDate,
        scheduledTime: customTime,
        sendPush: customSendPush,
        showInApp: customShowInApp,
      });
      setCustomTitle('');
      setCustomMessage('');
      onFeedback(
        'ok',
        res.immediate
          ? 'Notifikasi langsung dikirim ke pegawai.'
          : `Notifikasi berhasil dijadwalkan untuk ${formatTanggalID(customDate)} pukul ${customTime} WIB.`
      );
      await loadData();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal mengirim/menjadwalkan notifikasi.');
    } finally {
      setSendingCustom(false);
    }
  };

  const handleProcessQueue = async () => {
    setProcessingQueue(true);
    try {
      const res = await processScheduledNotificationsNow();
      onFeedback(
        'ok',
        `Antrian diproses: ${res.processed} notifikasi dipicu (${res.sentPushCount} perangkat push terkirim).`
      );
      await loadData();
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal memproses antrian.');
    } finally {
      setProcessingQueue(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="bg-white rounded-[24px] border border-slate-200 p-8 text-center text-xs text-[#6B7280]">
        Memuat pengaturan kontrol notifikasi...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Save */}
      <section className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F2937] flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#093275]" />
            Kontrol Notifikasi Pegawai
          </h2>
          <p className="text-xs text-[#6B7280]">
            Atur jenis notifikasi apa saja yang tampil ke pegawai, jam operasional (WIB), dan jadwal pengingat otomatis.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Muat Ulang
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveSettings()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold disabled:opacity-60 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
          </button>
        </div>
      </section>

      {/* Global Controls */}
      <section className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-[#1F2937]">Kontrol Utama &amp; Jam Tampil Global</h3>
            <p className="text-[11px] text-[#6B7280]">
              Jika saklar utama dimatikan, seluruh banner &amp; push notifikasi pegawai akan berhenti sementara.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer text-xs font-bold">
            <input
              type="checkbox"
              checked={settings.masterEnabled}
              onChange={(e) => setSettings({ ...settings, masterEnabled: e.target.checked })}
            />
            <span className={settings.masterEnabled ? 'text-emerald-700' : 'text-red-600'}>
              {settings.masterEnabled ? 'Notifikasi Pegawai AKTIF' : 'Notifikasi Pegawai NONAKTIF'}
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-bold text-[#374151] mb-1">Jam Mulai Global (WIB)</label>
            <input
              type="time"
              value={settings.globalActiveStartTime}
              onChange={(e) => setSettings({ ...settings, globalActiveStartTime: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular"
            />
          </div>
          <div>
            <label className="block font-bold text-[#374151] mb-1">Jam Selesai Global (WIB)</label>
            <input
              type="time"
              value={settings.globalActiveEndTime}
              onChange={(e) => setSettings({ ...settings, globalActiveEndTime: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular"
            />
          </div>
          <div>
            <label className="block font-bold text-[#374151] mb-1">Pengingat Check-In Mulai (WIB)</label>
            <input
              type="time"
              value={settings.absensiReminderCheckInTime}
              onChange={(e) => setSettings({ ...settings, absensiReminderCheckInTime: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular"
            />
          </div>
          <div>
            <label className="block font-bold text-[#374151] mb-1">Pengingat Check-Out Mulai (WIB)</label>
            <input
              type="time"
              value={settings.absensiReminderCheckOutTime}
              onChange={(e) => setSettings({ ...settings, absensiReminderCheckOutTime: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular"
            />
          </div>
        </div>

        <div className="text-xs">
          <span className="block font-bold text-[#374151] mb-1.5">Hari Aktif Notifikasi Pegawai</span>
          <div className="flex flex-wrap gap-1.5">
            {DAY_LABELS.map((d) => {
              const active = settings.globalActiveDays.includes(d.key);
              return (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => toggleGlobalDay(d.key)}
                  className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-[#093275] text-white border-[#093275]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Per-Category Controls */}
      <section className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-[#1F2937]">Aturan Per Jenis Notifikasi</h3>
          <p className="text-[11px] text-[#6B7280]">
            Tentukan saluran (Banner Dashboard / Push PWA), mode kirim (Langsung atau Terjadwal pada jam WIB tertentu), serta pengingat H-berapa untuk Kegiatan &amp; Tanggal Penting.
          </p>
        </div>

        <div className="space-y-2.5">
          {CATEGORY_ORDER.map((key) => {
            const rule = settings.categories[key];
            if (!rule) return null;
            const supportsDaysBefore = key === 'kegiatan' || key === 'tanggal_penting';
            return (
              <div
                key={key}
                className={`p-3.5 rounded-xl border transition-colors text-xs space-y-2.5 ${
                  rule.enabled ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-75'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-[#1F2937]">{rule.label}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          rule.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {rule.enabled ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6B7280] mt-0.5">{rule.description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) => updateCategoryRule(key, { enabled: e.target.checked })}
                      />
                      <span>Aktifkan</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.showInAppBanner}
                        onChange={(e) => updateCategoryRule(key, { showInAppBanner: e.target.checked })}
                      />
                      <span>Tampil di Aplikasi</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.sendPush}
                        onChange={(e) => updateCategoryRule(key, { sendPush: e.target.checked })}
                      />
                      <span>Push PWA</span>
                    </label>
                  </div>
                </div>

                {rule.enabled && (
                  <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 items-end">
                    <div>
                      <span className="block text-[10px] font-bold text-[#6B7280] mb-1">Waktu Pengiriman</span>
                      <select
                        value={rule.timingMode}
                        onChange={(e) =>
                          updateCategoryRule(key, {
                            timingMode: e.target.value as 'LANGSUNG' | 'TERJADWAL',
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="LANGSUNG">Langsung saat dibuat/diubah</option>
                        <option value="TERJADWAL">Terjadwal pada jam tertentu (WIB)</option>
                      </select>
                    </div>

                    <div>
                      <span className="block text-[10px] font-bold text-[#6B7280] mb-1">
                        {rule.timingMode === 'TERJADWAL' || supportsDaysBefore
                          ? 'Jam Kirim Terjadwal / Pengingat (WIB)'
                          : 'Jam Acuan Pengingat (WIB)'}
                      </span>
                      <input
                        type="time"
                        value={rule.scheduleTime}
                        onChange={(e) => updateCategoryRule(key, { scheduleTime: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono-tabular"
                      />
                    </div>

                    <div>
                      <span className="block text-[10px] font-bold text-[#6B7280] mb-1">Jam Tampil Mulai (WIB)</span>
                      <input
                        type="time"
                        value={rule.activeStartTime}
                        onChange={(e) => updateCategoryRule(key, { activeStartTime: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono-tabular"
                      />
                    </div>

                    <div>
                      <span className="block text-[10px] font-bold text-[#6B7280] mb-1">Jam Tampil Selesai (WIB)</span>
                      <input
                        type="time"
                        value={rule.activeEndTime}
                        onChange={(e) => updateCategoryRule(key, { activeEndTime: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono-tabular"
                      />
                    </div>

                    {key === 'izin_keluar' && (
                      <div className="sm:col-span-2 lg:col-span-4 pt-2 border-t border-slate-100 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="block text-[11px] font-bold text-[#093275]">
                              Pegawai Penerima Notifikasi Izin Keluar Ma&apos;had ({(rule.recipientStaffIds || []).length} dipilih)
                            </span>
                            <span className="block text-[10px] text-[#6B7280]">
                              Saat ada pegawai mengirim laporan Izin Keluar Ma&apos;had, notifikasi aplikasi &amp; Push PWA dikirim khusus ke pegawai yang dicentang di bawah ini.
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                updateCategoryRule('izin_keluar', {
                                  recipientStaffIds: activeStaff.map((s) => s.id),
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-blue-50 text-[#093275] border border-blue-200 text-[10px] font-bold hover:bg-blue-100"
                            >
                              Pilih Semua
                            </button>
                            <button
                              type="button"
                              onClick={() => updateCategoryRule('izin_keluar', { recipientStaffIds: [] })}
                              className="px-2 py-1 rounded-lg bg-slate-100 text-[#4B5563] border border-slate-200 text-[10px] font-bold hover:bg-slate-200"
                            >
                              Kosongkan
                            </button>
                          </div>
                        </div>
                        <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 p-2 rounded-xl border border-slate-200 bg-slate-50/70">
                          {activeStaff.map((s) => {
                            const selectedRecipients = rule.recipientStaffIds || [];
                            const checked = selectedRecipients.includes(s.id);
                            return (
                              <label
                                key={s.id}
                                className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border cursor-pointer text-[11px] ${
                                  checked
                                    ? 'bg-blue-50 border-blue-300 text-[#093275] font-semibold'
                                    : 'bg-white border-slate-200 text-[#1F2937] hover:bg-slate-50'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    const next = checked
                                      ? selectedRecipients.filter((id) => id !== s.id)
                                      : [...selectedRecipients, s.id];
                                    updateCategoryRule('izin_keluar', { recipientStaffIds: next });
                                  }}
                                />
                                <span className="truncate">{s.namaLengkap}</span>
                                <span className="text-[10px] text-[#6B7280] shrink-0">({s.jabatan || s.jenisPegawai})</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {supportsDaysBefore && (
                      <div className="sm:col-span-2 lg:col-span-4 pt-1">
                        <span className="block text-[10px] font-bold text-[#6B7280] mb-1">
                          Pengingat Otomatis Sebelum Hari-H (Push &amp; In-App pada pukul {rule.scheduleTime} WIB)
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {H_OPTIONS.map((dVal) => {
                            const selected = rule.daysBefore.includes(dVal);
                            return (
                              <button
                                key={dVal}
                                type="button"
                                onClick={() => toggleCategoryDayBefore(key, dVal)}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                                  selected
                                    ? 'bg-[#093275] text-white border-[#093275]'
                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {dVal === 0 ? 'Hari H (0)' : `H-${dVal}`}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Composer + Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Send / Schedule Custom Notification */}
        <section className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#093275]" />
            <h3 className="text-sm font-bold text-[#1F2937]">Kirim / Jadwalkan Notifikasi Manual</h3>
          </div>
          <form onSubmit={handleCreateCustom} className="space-y-3 text-xs">
            <div>
              <label className="block font-bold mb-1">Judul Notifikasi *</label>
              <input
                type="text"
                required
                placeholder="Misal: Pengingat Rapat Evaluasi Bulanan"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Isi Pesan Notifikasi *</label>
              <textarea
                rows={3}
                required
                placeholder="Tulis pesan lengkap untuk pegawai..."
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block font-bold mb-1">Tujuan Menu Saat Diklik</label>
                <select
                  value={customTargetMenu}
                  onChange={(e) => setCustomTargetMenu(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  {TARGET_MENU_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Waktu Kirim</label>
                <select
                  value={customSendNow ? 'NOW' : 'SCHEDULE'}
                  onChange={(e) => setCustomSendNow(e.target.value === 'NOW')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="NOW">Kirim Langsung Sekarang</option>
                  <option value="SCHEDULE">Jadwalkan Tanggal &amp; Jam</option>
                </select>
              </div>
            </div>

            {!customSendNow && (
              <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-blue-50/70 border border-blue-200">
                <div>
                  <label className="block font-bold text-[#093275] mb-1">Tanggal Kirim</label>
                  <input
                    type="date"
                    required
                    value={customDate}
                    onChange={(e) => setCustomDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#093275] mb-1">Jam Kirim (WIB)</label>
                  <input
                    type="time"
                    required
                    value={customTime}
                    onChange={(e) => setCustomTime(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono-tabular"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={customShowInApp}
                  onChange={(e) => setCustomShowInApp(e.target.checked)}
                />
                <span>Tampil di Aplikasi</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={customSendPush}
                  onChange={(e) => setCustomSendPush(e.target.checked)}
                />
                <span>Kirim Push PWA</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={customTargetAll}
                  onChange={(e) => setCustomTargetAll(e.target.checked)}
                />
                <span>Semua Pegawai Aktif</span>
              </label>
            </div>

            {!customTargetAll && (
              <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1">
                {activeStaff.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 p-1 rounded hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={customSelectedStaffIds.includes(s.id)}
                      onChange={() =>
                        setCustomSelectedStaffIds((prev) =>
                          prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id]
                        )
                      }
                    />
                    <span className="font-semibold text-[#1F2937]">{s.namaLengkap}</span>
                    <span className="text-[#6B7280]">({s.jenisPegawai})</span>
                  </label>
                ))}
              </div>
            )}

            <button
              type="submit"
              disabled={sendingCustom}
              className="w-full py-2.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              {customSendNow ? <Send className="w-3.5 h-3.5" /> : <CalendarClock className="w-3.5 h-3.5" />}
              {sendingCustom
                ? 'Memproses...'
                : customSendNow
                ? 'Kirim Notifikasi Sekarang'
                : 'Simpan ke Antrian Jadwal'}
            </button>
          </form>
        </section>

        {/* Queue List */}
        <section className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#093275]" />
              <h3 className="text-sm font-bold text-[#1F2937]">Antrian &amp; Riwayat Jadwal Notifikasi</h3>
            </div>
            <button
              type="button"
              disabled={processingQueue}
              onClick={() => void handleProcessQueue()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-[#093275] text-[11px] font-bold hover:bg-blue-100"
            >
              <Play className="w-3 h-3" />
              {processingQueue ? 'Memproses...' : 'Proses Antrian Jatuh Tempo'}
            </button>
          </div>

          {scheduled.length === 0 ? (
            <p className="text-xs text-[#6B7280] py-8 text-center">
              Belum ada jadwal notifikasi otomatis atau manual.
            </p>
          ) : (
            <div className="max-h-[420px] overflow-y-auto space-y-2 text-xs">
              {scheduled.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-xl border border-slate-200 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          item.status === 'SENT'
                            ? 'bg-emerald-50 text-emerald-700'
                            : item.status === 'PENDING'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.status === 'SENT' ? 'TERKIRIM' : item.status === 'PENDING' ? 'TERJADWAL' : item.status}
                      </span>
                      <span className="font-bold text-[#1F2937] truncate">{item.title}</span>
                    </div>
                    <p className="text-[#4B5563] line-clamp-2">{item.message}</p>
                    <p className="text-[11px] text-[#6B7280] font-mono-tabular">
                      Jadwal: {formatTanggalID(item.scheduledDate)} · {item.scheduledTime} WIB
                      {item.targetStaffIds.length > 0 ? ` · ${item.targetStaffIds.length} pegawai` : ' · Semua pegawai aktif'}
                      {item.sentAt ? ` · Terkirim ${item.sentAt.slice(0, 16).replace('T', ' ')}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteScheduledNotification(item.id);
                      onFeedback('ok', 'Jadwal notifikasi dihapus.');
                      await loadData();
                    }}
                    className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 shrink-0"
                    title="Hapus jadwal"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Quick Attendance Reminder Card */}
      <section className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        <div>
          <h3 className="text-sm font-bold text-[#1F2937] flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#093275]" /> Pengingat Absensi Hari Ini
          </h3>
          <p className="text-[#6B7280] mt-0.5">
            Kirim notifikasi &amp; push otomatis khusus ke pegawai terjadwal yang belum Check In atau belum Check Out hari ini (izin, cuti, dan hari libur dilewati).
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          {([
            ['check_in', 'Belum Check In'],
            ['check_out', 'Belum Check Out'],
            ['both', 'Keduanya'],
          ] as const).map(([mode, lbl]) => (
            <button
              key={mode}
              type="button"
              disabled={remindingMode !== null}
              onClick={async () => {
                setRemindingMode(mode);
                try {
                  const res = await sendAttendanceReminderNow(mode);
                  onFeedback(
                    'ok',
                    res.checkInCount === 0 && res.checkOutCount === 0
                      ? 'Semua pegawai terjadwal sudah melengkapi absensi hari ini.'
                      : `Pengingat terkirim: ${res.checkInCount} belum Check In, ${res.checkOutCount} belum Check Out.`
                  );
                } catch (err) {
                  onFeedback('err', err instanceof Error ? err.message : 'Gagal mengirim pengingat absensi.');
                } finally {
                  setRemindingMode(null);
                }
              }}
              className={`px-3.5 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 disabled:opacity-50 ${
                mode === 'both'
                  ? 'bg-[#093275] text-white hover:bg-[#062152]'
                  : 'border border-slate-300 bg-slate-50 text-[#1F2937] hover:bg-slate-100'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              {remindingMode === mode ? 'Mengirim...' : lbl}
            </button>
          ))}
        </div>
      </section>

      {/* Bottom Save */}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveSettings()}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold shadow-sm disabled:opacity-60 whitespace-nowrap"
        >
          <CheckCircle2 className="w-4 h-4" />
          {saving ? 'Menyimpan...' : 'Simpan Semua Perubahan Kontrol Notif'}
        </button>
      </div>
    </div>
  );
};
