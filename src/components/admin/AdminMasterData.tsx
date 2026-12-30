import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileUp,
  HardDriveDownload,
  History,
  KeyRound,
  MapPin,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { AUTO_APP_VERSION } from '../../lib/appVersion';
import {
  apiGet,
  fetchAdminBackup,
  importAttendanceBatch,
  listAuditLogs,
  restoreAdminBackup,
  saveActivity,
  saveGeofence,
  savePayrollBatch,
  saveSchoolSettings,
  saveStaffRecord,
  saveWhatsAppSettings,
  triggerWhatsAppNotification,
  uploadStaffDocument,
} from '../../lib/apiService';
import { downloadCsvFile } from '../../lib/exportCsv';
import {
  computePayrollTotal,
  createDefaultSchedule,
  generateId,
  getCurrentAcademicYear,
  getJakartaDateParts,
  getStatusBadgeClass,
  NAMA_BULAN,
  sanitizeId,
} from '../../lib/utils';
import type {
  Activity,
  AttendanceRecord,
  AuditLog,
  GeofenceLocation,
  JenisPegawai,
  PayrollRecord,
  SchoolSettings,
  StaffProfile,
  WhatsAppSettings,
} from '../../types/app';
import { AdminLokasiAbsensi } from './AdminLokasiAbsensi';

type MasterTab = 'lokasi' | 'sekolah_wa' | 'csv' | 'backup' | 'audit';

type CsvDataset = 'pegawai' | 'lokasi' | 'absensi' | 'payroll' | 'kegiatan';

interface AdminMasterDataProps {
  school: SchoolSettings;
  waSettings: WhatsAppSettings;
  staffList: StaffProfile[];
  geofences: GeofenceLocation[];
  attendanceList?: AttendanceRecord[];
  payrollList?: PayrollRecord[];
  activities?: Activity[];
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

const CSV_TEMPLATES: Record<CsvDataset, { headers: string[]; sample: string[] }> = {
  pegawai: {
    headers: ['namaLengkap', 'username', 'password', 'email', 'noWa', 'niy', 'jabatan', 'jenisPegawai', 'statusPegawai', 'tanggalMulaiBekerja', 'namaBank', 'noRekening'],
    sample: ['Ustadz Budi Santoso', 'budi.santoso', 'SandiPegawai2026', 'budi@sekolah.sch.id', '08123456789', 'NIY-101', 'Guru Fiqih', 'Pegawai Tetap', 'Aktif', '2025-07-01', 'BSI', '7001234567'],
  },
  lokasi: {
    headers: ['namaLokasi', 'alamat', 'latitude', 'longitude', 'radiusMeter', 'cakupan', 'status'],
    sample: ['Gedung Utama', 'Jl. Pendidikan No. 1', '-6.200000', '106.816666', '100', 'SEMUA', 'Aktif'],
  },
  absensi: {
    headers: ['emailPegawai', 'tanggal', 'jamCheckIn', 'jamCheckOut', 'statusMasuk', 'statusPulang', 'statusHari', 'lokasiMasukNama'],
    sample: ['budi.santoso', '2026-11-28', '07:10', '15:35', 'Tepat Waktu', 'Tepat Waktu', 'Sudah Check Out', 'Gedung Utama'],
  },
  payroll: {
    headers: ['emailPegawai', 'bulan', 'tahun', 'gajiPokok', 'tarifKehadiran', 'jumlahTepatWaktu', 'tunjanganPendidikan', 'tunjanganJabatan', 'kasbon', 'fasilitasNonTunai'],
    sample: ['budi.santoso', '12', '2026', '2500000', '25000', '20', '300000', '500000', '0', '150000'],
  },
  kegiatan: {
    headers: ['namaKegiatan', 'lokasi', 'tanggal', 'jamMulai', 'jamSelesai', 'tahunAjaran'],
    sample: ['Rapat Awal Semester', 'Aula Utama', '2026-12-10', '08:00', '11:00', '2026/2027'],
  },
};

const CSV_DATASET_LABELS: Record<CsvDataset, string> = {
  pegawai: 'Pegawai',
  lokasi: 'Lokasi',
  absensi: 'Absensi',
  payroll: 'Payroll',
  kegiatan: 'Kegiatan',
};

function parseCsvText(raw: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '"') {
      if (inQuotes && raw[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && raw[i + 1] === '\n') i++;
      if (cur.trim().length > 0) lines.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim().length > 0) lines.push(cur);
  if (lines.length === 0) return { headers: [], rows: [] };

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cell = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (q && line[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          q = !q;
        }
      } else if (ch === ',' && !q) {
        out.push(cell.trim());
        cell = '';
      } else {
        cell += ch;
      }
    }
    out.push(cell.trim());
    return out;
  };

  const headers = splitLine(lines[0]);
  const rows = lines.slice(1).map((line) => {
    const vals = splitLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? '';
    });
    return obj;
  });
  return { headers, rows };
}

export const AdminMasterData: React.FC<AdminMasterDataProps> = ({
  school,
  waSettings,
  staffList,
  geofences,
  attendanceList = [],
  payrollList = [],
  activities = [],
  onRefresh,
  onFeedback,
}) => {
  const [subTab, setSubTab] = useState<MasterTab>('lokasi');

  // School & WA state
  const [namaSekolah, setNamaSekolah] = useState(school.namaSekolah);
  const [logoLoginUrl, setLogoLoginUrl] = useState(school.logoLoginUrl);
  const [logoHeaderUrl, setLogoHeaderUrl] = useState(school.logoHeaderUrl);
  const versiAplikasi = school.versiAplikasi || AUTO_APP_VERSION;
  const [runningText, setRunningText] = useState(school.runningText || '');
  const [visi, setVisi] = useState(school.visi || '');
  const [misi, setMisi] = useState(school.misi || '');
  const [waEnabled, setWaEnabled] = useState(waSettings.waEnabled);
  const [waAdminPhone, setWaAdminPhone] = useState(waSettings.waAdminPhone);
  const [waNotifyCuti, setWaNotifyCuti] = useState(waSettings.waNotifyCuti);
  const [waNotifyIzin, setWaNotifyIzin] = useState(waSettings.waNotifyIzin);
  const [waNotifyApproval, setWaNotifyApproval] = useState(waSettings.waNotifyApproval);
  const [fonnteTokenInput, setFonnteTokenInput] = useState('');
  const [showFonnteToken, setShowFonnteToken] = useState(false);
  const [fonnteStatus, setFonnteStatus] = useState<{
    configured: boolean;
    source?: 'db' | 'env' | 'none';
    hasDbToken?: boolean;
    maskedToken?: string;
    message: string;
  } | null>(null);
  const [testWaPhone, setTestWaPhone] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // CSV Migration state
  const [csvDataset, setCsvDataset] = useState<CsvDataset>('pegawai');
  const [csvText, setCsvText] = useState('');
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvResult, setCsvResult] = useState<{ imported: number; skipped: number; errors: string[] } | null>(null);

  // Backup & Restore state
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [restoreData, setRestoreData] = useState<Record<string, Record<string, unknown>[]> | null>(null);
  const [restoreFileName, setRestoreFileName] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreResult, setRestoreResult] = useState<{
    totalInserted: number;
    summary: Record<string, { inserted: number; skipped: number }>;
  } | null>(null);

  // Audit Log state
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');

  const loadAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    try {
      const list = await listAuditLogs();
      setAuditLogs(list);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal memuat riwayat aktivitas admin.');
    } finally {
      setAuditLoading(false);
    }
  }, [onFeedback]);

  useEffect(() => {
    if (subTab === 'audit') {
      void loadAuditLogs();
    }
  }, [subTab, loadAuditLogs]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((l) =>
      `${l.action} ${l.actorEmail} ${l.actorRole} ${l.targetCollection} ${l.targetId} ${l.summary}`
        .toLowerCase()
        .includes(q)
    );
  }, [auditLogs, auditSearch]);

  const handleExportDatasetCsv = () => {
    const dateStamp = getJakartaDateParts().isoDate;
    if (csvDataset === 'pegawai') {
      downloadCsvFile(
        `data_pegawai_${dateStamp}.csv`,
        ['namaLengkap', 'username', 'email', 'noWa', 'niy', 'jabatan', 'jenisPegawai', 'statusPegawai', 'tanggalMulaiBekerja', 'namaBank', 'noRekening', 'cutiJatahTahunan'],
        staffList.map((s) => [
          s.namaLengkap, s.username, s.email, s.noWa, s.niy, s.jabatan, s.jenisPegawai,
          s.statusPegawai, s.tanggalMulaiBekerja, s.namaBank, s.noRekening, s.cutiJatahTahunan,
        ])
      );
    } else if (csvDataset === 'lokasi') {
      downloadCsvFile(
        `data_lokasi_${dateStamp}.csv`,
        ['namaLokasi', 'alamat', 'latitude', 'longitude', 'radiusMeter', 'cakupan', 'status'],
        geofences.map((g) => [g.namaLokasi, g.alamat, g.latitude, g.longitude, g.radiusMeter, g.cakupan, g.status])
      );
    } else if (csvDataset === 'absensi') {
      downloadCsvFile(
        `data_absensi_${dateStamp}.csv`,
        ['staffNama', 'tanggal', 'jamCheckIn', 'jamCheckOut', 'statusMasuk', 'statusPulang', 'statusHari', 'lokasiMasukNama'],
        attendanceList.map((a) => [
          a.staffNama, a.tanggal, a.jamCheckIn, a.jamCheckOut, a.statusMasuk, a.statusPulang, a.statusHari, a.lokasiMasukNama,
        ])
      );
    } else if (csvDataset === 'payroll') {
      downloadCsvFile(
        `data_payroll_${dateStamp}.csv`,
        ['nama', 'email', 'bulan', 'tahun', 'gajiPokok', 'tarifKehadiran', 'jumlahTepatWaktu', 'tunjanganPendidikan', 'tunjanganJabatan', 'kasbon', 'fasilitasNonTunai', 'totalMukafaah', 'statusPayroll'],
        payrollList.map((p) => [
          p.nama, p.email, p.bulan, p.tahun, p.gajiPokok, p.tarifKehadiran, p.jumlahTepatWaktu,
          p.tunjanganPendidikan, p.tunjanganJabatan, p.kasbon, p.fasilitasNonTunai, p.totalMukafaah, p.statusPayroll,
        ])
      );
    } else {
      downloadCsvFile(
        `data_kegiatan_${dateStamp}.csv`,
        ['namaKegiatan', 'lokasi', 'tanggal', 'jamMulai', 'jamSelesai', 'tahunAjaran'],
        activities.map((a) => [a.namaKegiatan, a.lokasi, a.tanggal, a.jamMulai, a.jamSelesai, a.tahunAjaran])
      );
    }
    onFeedback('ok', `Data ${CSV_DATASET_LABELS[csvDataset]} berhasil diekspor ke CSV.`);
  };

  const handleDownloadBackup = async () => {
    setDownloadingBackup(true);
    try {
      const payload = await fetchAdminBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup_pegawaiman_${getJakartaDateParts().isoDate}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onFeedback('ok', 'Cadangan penuh data berhasil diunduh.');
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal membuat file cadangan.');
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleRunRestore = async () => {
    if (!restoreData) return;
    setRestoring(true);
    try {
      const res = await restoreAdminBackup(restoreData);
      setRestoreResult({ totalInserted: res.totalInserted, summary: res.summary });
      await onRefresh();
      onFeedback('ok', `Pemulihan selesai: ${res.totalInserted} baris data baru berhasil digabungkan.`);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal memulihkan data dari cadangan.');
    } finally {
      setRestoring(false);
    }
  };

  useEffect(() => {
    setNamaSekolah(school.namaSekolah);
    setLogoLoginUrl(school.logoLoginUrl);
    setLogoHeaderUrl(school.logoHeaderUrl);
    setRunningText(school.runningText || '');
    setVisi(school.visi || '');
    setMisi(school.misi || '');
  }, [school]);

  useEffect(() => {
    setWaEnabled(waSettings.waEnabled);
    setWaAdminPhone(waSettings.waAdminPhone);
    setWaNotifyCuti(waSettings.waNotifyCuti);
    setWaNotifyIzin(waSettings.waNotifyIzin);
    setWaNotifyApproval(waSettings.waNotifyApproval);
  }, [waSettings]);

  const refreshFonnteStatus = () => {
    void apiGet<{
      configured: boolean;
      source?: 'db' | 'env' | 'none';
      hasDbToken?: boolean;
      maskedToken?: string;
      message: string;
    }>('/api/whatsapp/status')
      .then(setFonnteStatus)
      .catch(() => setFonnteStatus({ configured: false, message: 'Gagal memeriksa status Fonnte.' }));
  };

  useEffect(() => {
    if (subTab === 'sekolah_wa') {
      refreshFonnteStatus();
    }
  }, [subTab]);

  // --- School & WhatsApp Handlers ---
  const handleLogoUpload = async (file: File | undefined, target: 'login' | 'header') => {
    if (!file) return;
    setSavingSettings(true);
    try {
      const url = await uploadStaffDocument(file, 'school_branding');
      if (target === 'login') setLogoLoginUrl(url);
      else setLogoHeaderUrl(url);
      onFeedback('ok', `Logo ${target} berhasil diunggah. Klik Simpan Pengaturan untuk menerapkannya.`);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal mengunggah logo.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveSchoolAndWa = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveSchoolSettings({
        namaSekolah: namaSekolah.trim() || 'Sekolah Islam Terpadu',
        logoLoginUrl: logoLoginUrl.trim(),
        logoHeaderUrl: logoHeaderUrl.trim(),
        versiAplikasi,
        runningText: runningText.trim(),
        visi: visi.trim(),
        misi: misi.trim(),
      });
      await saveWhatsAppSettings({
        waEnabled,
        waAdminPhone: waAdminPhone.trim(),
        waNotifyCuti,
        waNotifyIzin,
        waNotifyApproval,
        ...(fonnteTokenInput.trim() ? { fonnteToken: fonnteTokenInput.trim() } : {}),
      });
      setFonnteTokenInput('');
      setShowFonnteToken(false);
      await onRefresh();
      refreshFonnteStatus();
      onFeedback('ok', 'Pengaturan identitas sekolah dan notifikasi WhatsApp berhasil disimpan.');
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleClearFonnteToken = async () => {
    setSavingSettings(true);
    try {
      await saveWhatsAppSettings({
        waEnabled,
        waAdminPhone: waAdminPhone.trim(),
        waNotifyCuti,
        waNotifyIzin,
        waNotifyApproval,
        clearFonnteToken: true,
      });
      setFonnteTokenInput('');
      refreshFonnteStatus();
      onFeedback('ok', 'Token Fonnte tersimpan di server telah dihapus.');
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menghapus token Fonnte.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestWa = async () => {
    if (!testWaPhone.trim()) {
      onFeedback('err', 'Masukkan nomor WhatsApp tujuan uji coba.');
      return;
    }
    const msg = await triggerWhatsAppNotification(
      testWaPhone.trim(),
      `Uji coba notifikasi APP PEGAWAI (${school.namaSekolah}) berhasil terhubung.`
    );
    onFeedback('ok', msg);
  };

  // --- CSV Preview & Import ---
  const csvPreview = useMemo(() => {
    if (!csvText.trim()) return null;
    const { headers, rows } = parseCsvText(csvText);
    const required = CSV_TEMPLATES[csvDataset].headers.slice(0, 3);
    const missingHeaders = required.filter((h) => !headers.includes(h));
    if (missingHeaders.length > 0) {
      return {
        headers,
        validRows: [] as Record<string, string>[],
        errors: [`Kolom wajib tidak ditemukan: ${missingHeaders.join(', ')}`],
      };
    }

    const existingUsernames = new Set(staffList.map((s) => (s.username || '').toLowerCase()).filter(Boolean));
    const existingGeoNames = new Set(geofences.map((g) => g.namaLokasi.toLowerCase()));
    const validRows: Record<string, string>[] = [];
    const errors: string[] = [];

    const findStaffByKey = (rawKey: string) => {
      const k = (rawKey || '').trim().toLowerCase();
      return staffList.find((s) => (s.username || '').toLowerCase() === k || (s.email || '').toLowerCase() === k);
    };

    rows.forEach((r, idx) => {
      const lineNo = idx + 2;
      if (csvDataset === 'pegawai') {
        const username = (r.username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
        const password = String(r.password || '');
        if (!r.namaLengkap || username.length < 3 || password.length < 2 || !r.jabatan) {
          errors.push(`Baris ${lineNo}: namaLengkap, username (min 3 karakter), password (min 2 karakter), dan jabatan wajib diisi.`);
          return;
        }
        if (existingUsernames.has(username)) {
          errors.push(`Baris ${lineNo}: Username "${username}" sudah ada (dilewati agar tidak menimpa data).`);
          return;
        }
        existingUsernames.add(username);
      } else if (csvDataset === 'lokasi') {
        const lat = Number(r.latitude);
        const lng = Number(r.longitude);
        if (!r.namaLokasi || !Number.isFinite(lat) || !Number.isFinite(lng)) {
          errors.push(`Baris ${lineNo}: namaLokasi, latitude, dan longitude tidak valid.`);
          return;
        }
        if (existingGeoNames.has(r.namaLokasi.toLowerCase())) {
          errors.push(`Baris ${lineNo}: Lokasi "${r.namaLokasi}" sudah ada (dilewati).`);
          return;
        }
      } else if (csvDataset === 'absensi') {
        const staff = findStaffByKey(r.usernamePegawai || r.emailPegawai);
        if (!staff || !/^\d{4}-\d{2}-\d{2}$/.test(r.tanggal || '') || !r.jamCheckIn) {
          errors.push(`Baris ${lineNo}: username/email pegawai tidak ditemukan, tanggal bukan YYYY-MM-DD, atau jamCheckIn kosong.`);
          return;
        }
      } else if (csvDataset === 'payroll') {
        const staff = findStaffByKey(r.usernamePegawai || r.emailPegawai);
        const bulan = Number(r.bulan);
        const tahun = Number(r.tahun);
        if (!staff || bulan < 1 || bulan > 12 || tahun < 2020) {
          errors.push(`Baris ${lineNo}: username/email pegawai, bulan (1-12), atau tahun tidak valid.`);
          return;
        }
      } else if (csvDataset === 'kegiatan') {
        if (!r.namaKegiatan || !r.lokasi || !/^\d{4}-\d{2}-\d{2}$/.test(r.tanggal || '')) {
          errors.push(`Baris ${lineNo}: namaKegiatan, lokasi, dan tanggal (YYYY-MM-DD) wajib diisi.`);
          return;
        }
      }
      validRows.push(r);
    });

    return { headers, validRows, errors };
  }, [csvText, csvDataset, staffList, geofences]);

  const downloadCsvTemplate = () => {
    const tpl = CSV_TEMPLATES[csvDataset];
    const content = `${tpl.headers.join(',')}\n${tpl.sample.join(',')}\n`;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `template_${csvDataset}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunCsvImport = async () => {
    if (!csvPreview || csvPreview.validRows.length === 0) {
      onFeedback('err', 'Tidak ada baris valid untuk diimpor.');
      return;
    }
    setCsvImporting(true);
    let imported = 0;
    let skipped = 0;
    const importErrors = [...csvPreview.errors];

    const findStaffByKey = (rawKey: string) => {
      const k = (rawKey || '').trim().toLowerCase();
      return staffList.find((s) => (s.username || '').toLowerCase() === k || (s.email || '').toLowerCase() === k);
    };

    try {
      if (csvDataset === 'pegawai') {
        for (const r of csvPreview.validRows) {
          const username = (r.username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
          const jenis = (['Pegawai Tetap', 'Pegawai Kontrak 1', 'Pegawai Kontrak 2', 'Pegawai Freelance', 'Training'].includes(
            r.jenisPegawai
          )
            ? r.jenisPegawai
            : 'Pegawai Tetap') as JenisPegawai;
          const id = generateId('stf');
          await saveStaffRecord(
            {
              id,
              uid: id,
              username,
              namaLengkap: r.namaLengkap,
              email: (r.email || '').toLowerCase(),
              noWa: r.noWa || '',
              niy: r.niy || '',
              tempatLahir: '',
              tanggalLahir: '',
              alamatRumah: '',
              pendidikanTerakhir: 'S1',
              jabatan: r.jabatan,
              jenisPegawai: jenis,
              statusPegawai: r.statusPegawai === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
              statusAkun: 'Aktif',
              role: 'Pegawai',
              mustChangePassword: true,
              tanggalMulaiBekerja: r.tanggalMulaiBekerja || getJakartaDateParts().isoDate,
              tanggalAkhirKontrak: '',
              statusKontrak: jenis,
              jadwalKerja: createDefaultSchedule(),
              namaBank: r.namaBank || '',
              noRekening: r.noRekening || '',
              cutiJatahTahunan: 12,
            },
            true,
            String(r.password || '')
          );
          imported++;
        }
      } else if (csvDataset === 'lokasi') {
        for (const r of csvPreview.validRows) {
          await saveGeofence(
            {
              id: generateId('geo'),
              namaLokasi: r.namaLokasi,
              alamat: r.alamat || '',
              latitude: Number(r.latitude),
              longitude: Number(r.longitude),
              radiusMeter: Number(r.radiusMeter) || 100,
              status: r.status === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif',
              cakupan: r.cakupan === 'TERTENTU' ? 'TERTENTU' : 'SEMUA',
              allowedStaffIds: [],
              usageCount: 0,
            },
            true
          );
          imported++;
        }
      } else if (csvDataset === 'absensi') {
        const rowsToImport: Array<Partial<AttendanceRecord>> = [];
        for (const r of csvPreview.validRows) {
          const staff = findStaffByKey(r.usernamePegawai || r.emailPegawai);
          if (!staff) {
            skipped++;
            continue;
          }
          const attId = sanitizeId(`${staff.id}_${r.tanggal}`);
          rowsToImport.push({
            id: attId,
            staffId: staff.id,
            staffUid: staff.uid || staff.id,
            staffNama: staff.namaLengkap,
            tanggal: r.tanggal,
            jamCheckIn: r.jamCheckIn,
            jamCheckOut: r.jamCheckOut || '',
            statusMasuk: (r.statusMasuk as AttendanceRecord['statusMasuk']) || 'Tepat Waktu',
            statusPulang: (r.statusPulang as AttendanceRecord['statusPulang']) || (r.jamCheckOut ? 'Tepat Waktu' : ''),
            statusHari: (r.statusHari as AttendanceRecord['statusHari']) || (r.jamCheckOut ? 'Sudah Check Out' : 'Sudah Check In'),
            lokasiMasukId: 'csv_import',
            lokasiMasukNama: r.lokasiMasukNama || 'Migrasi CSV',
            jarakMasukMeter: 0,
          });
        }
        if (rowsToImport.length > 0) {
          const res = await importAttendanceBatch(rowsToImport);
          imported = res.imported;
          skipped += res.skipped;
        }
      } else if (csvDataset === 'payroll') {
        const records = csvPreview.validRows
          .map((r) => {
            const staff = findStaffByKey(r.usernamePegawai || r.emailPegawai);
            if (!staff) return null;
            const bulan = Number(r.bulan);
            const tahun = Number(r.tahun);
            const base = {
              gajiPokok: Number(r.gajiPokok) || 0,
              tarifKehadiran: Number(r.tarifKehadiran) || 0,
              jumlahTepatWaktu: Number(r.jumlahTepatWaktu) || 0,
              tunjanganPendidikan: Number(r.tunjanganPendidikan) || 0,
              tunjanganJabatan: Number(r.tunjanganJabatan) || 0,
              tarifFreelance: 0,
              jumlahFreelance: 0,
              kasbon: Number(r.kasbon) || 0,
              tarifLembur: 0,
              jumlahLembur: 0,
            };
            const calc = computePayrollTotal(base);
            return {
              id: sanitizeId(`${staff.id}_${tahun}_${bulan}`),
              staffId: staff.id,
              staffUid: staff.uid || '',
              nama: staff.namaLengkap,
              email: staff.email || staff.username,
              pendidikan: staff.pendidikanTerakhir || '',
              jabatan: staff.jabatan,
              bulan,
              tahun,
              tahunAjaran: getCurrentAcademicYear(),
              periodeLabel: `${NAMA_BULAN[bulan - 1]} ${tahun}`,
              waktuKerja: '07.00 - 15.00',
              jumlahHadir: base.jumlahTepatWaktu,
              jumlahTepatWaktu: base.jumlahTepatWaktu,
              gajiPokok: base.gajiPokok,
              tarifKehadiran: base.tarifKehadiran,
              tunjanganKehadiran: calc.tunjanganKehadiran,
              tunjanganPendidikan: base.tunjanganPendidikan,
              tunjanganJabatan: base.tunjanganJabatan,
              tarifFreelance: 0,
              jumlahFreelance: 0,
              pengajarFreelance: 0,
              kasbon: base.kasbon,
              fasilitasNonTunai: Number(r.fasilitasNonTunai) || 0,
              tarifLembur: 0,
              jumlahLembur: 0,
              lembur: 0,
              totalMukafaah: calc.totalMukafaah,
              noRekening: staff.noRekening || '',
              namaBank: staff.namaBank || '',
              statusPayroll: 'DRAFT' as const,
              isSigned: false,
              createdBy: 'csv_import',
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);
        if (records.length > 0) {
          await savePayrollBatch(records, false);
          imported = records.length;
        }
      } else if (csvDataset === 'kegiatan') {
        const activeStaff = staffList.filter((s) => s.statusPegawai === 'Aktif');
        for (const r of csvPreview.validRows) {
          const dtParts = r.tanggal.split('-').map(Number);
          await saveActivity(
            {
              id: generateId('act'),
              namaKegiatan: r.namaKegiatan,
              lokasi: r.lokasi,
              tanggal: r.tanggal,
              tanggalSelesai: r.tanggal,
              bulan: dtParts[1] || getJakartaDateParts().month,
              tahun: dtParts[0] || getJakartaDateParts().year,
              jamMulai: r.jamMulai || '08:00',
              jamSelesai: r.jamSelesai || '10:00',
              tahunAjaran: r.tahunAjaran || getCurrentAcademicYear(),
              targetJenisPegawai: ['Semua Aktif'],
              targetStaffIds: activeStaff.map((s) => s.id),
              targetStaffUids: activeStaff.map((s) => s.uid).filter(Boolean),
            },
            true
          );
          imported++;
        }
      }

      setCsvResult({ imported, skipped, errors: importErrors });
      await onRefresh();
      onFeedback('ok', `Migrasi CSV selesai: ${imported} data berhasil diimpor.`);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Terjadi kesalahan saat impor CSV.');
    } finally {
      setCsvImporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        {[
          { key: 'lokasi' as const, label: 'Lokasi Valid Absensi', sub: `${geofences.length} Titik GPS`, icon: MapPin },
          { key: 'sekolah_wa' as const, label: 'Sekolah & WA', sub: 'Logo & Fonnte', icon: Building2 },
          { key: 'csv' as const, label: 'Impor / Ekspor CSV', sub: 'Excel & Migrasi', icon: FileSpreadsheet },
          { key: 'backup' as const, label: 'Backup & Restore', sub: 'Cadangan JSON', icon: HardDriveDownload },
          { key: 'audit' as const, label: 'Riwayat Aktivitas', sub: 'Audit Log Admin', icon: History },
        ].map((item) => {
          const Icon = item.icon;
          const active = subTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setSubTab(item.key)}
              className={`p-3.5 rounded-2xl border text-left transition-all flex items-start gap-3 ${
                active
                  ? 'bg-[#093275] text-white border-[#093275] shadow-sm'
                  : 'bg-white text-[#1F2937] border-slate-200 hover:border-[#093275]/50'
              }`}
            >
              <div className={`p-2 rounded-xl shrink-0 ${active ? 'bg-white/15' : 'bg-blue-50 text-[#093275]'}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{item.label}</div>
                <div className={`text-[10px] truncate ${active ? 'text-blue-100' : 'text-[#6B7280]'}`}>
                  {item.sub}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {subTab === 'lokasi' && (
        <AdminLokasiAbsensi
          geofences={geofences}
          staffList={staffList}
          onRefresh={onRefresh}
          onFeedback={onFeedback}
        />
      )}

      {subTab === 'sekolah_wa' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={handleSaveSchoolAndWa} className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
            <h3 className="text-base font-bold text-[#1F2937]">Identitas Sekolah & Pengaturan Aplikasi</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Nama Sekolah / Lembaga *</label>
                <input
                  type="text"
                  value={namaSekolah}
                  onChange={(e) => setNamaSekolah(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-[#1F2937]">Versi Aplikasi Saat Ini</label>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                    Otomatis
                  </span>
                </div>
                <div className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono-tabular font-bold text-[#093275] flex items-center justify-between gap-2">
                  <span>V.{versiAplikasi}</span>
                  <span className="font-sans font-medium text-[11px] text-[#6B7280]">
                    Diperbarui otomatis dari pembaruan aplikasi
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Running Text Pengumuman (Tampil di Header Pegawai)</label>
                <input
                  type="text"
                  value={runningText}
                  onChange={(e) => setRunningText(e.target.value)}
                  placeholder="Misal: Pengumuman penting: Batas akhir pengisian kinerja tanggal 25."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Visi Ma&apos;had / Lembaga (Tampil di Menu Profil Pegawai)</label>
                <textarea
                  rows={2}
                  value={visi}
                  onChange={(e) => setVisi(e.target.value)}
                  placeholder="Tuliskan visi resmi Ma'had An-Nama'..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Misi Ma&apos;had / Lembaga (Pisahkan per baris)</label>
                <textarea
                  rows={3}
                  value={misi}
                  onChange={(e) => setMisi(e.target.value)}
                  placeholder={"1. Misi pertama...\n2. Misi kedua...\n3. Misi ketiga..."}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                  <label className="block text-xs font-semibold">Logo Halaman Login</label>
                  <input
                    type="text"
                    value={logoLoginUrl}
                    onChange={(e) => setLogoLoginUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-[11px] bg-white"
                  />
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-[11px] font-semibold cursor-pointer">
                    <FileUp className="w-3.5 h-3.5 text-[#093275]" /> Unggah Logo
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleLogoUpload(e.target.files?.[0], 'login')} />
                  </label>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                  <label className="block text-xs font-semibold">Logo Header Dashboard</label>
                  <input
                    type="text"
                    value={logoHeaderUrl}
                    onChange={(e) => setLogoHeaderUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-[11px] bg-white"
                  />
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-[11px] font-semibold cursor-pointer">
                    <FileUp className="w-3.5 h-3.5 text-[#093275]" /> Unggah Logo
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleLogoUpload(e.target.files?.[0], 'header')} />
                  </label>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-2.5">
              <h4 className="text-sm font-bold text-[#1F2937] flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#093275]" /> Notifikasi WhatsApp (Server Fonnte)
              </h4>
              <div className={`p-3 rounded-xl border text-xs space-y-1 ${fonnteStatus?.configured ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                <div>{fonnteStatus ? fonnteStatus.message : 'Memeriksa status konfigurasi server...'}</div>
                {fonnteStatus?.configured && fonnteStatus.maskedToken && (
                  <div className="font-mono-tabular text-[11px] opacity-90">
                    Token aktif: <strong>{fonnteStatus.maskedToken}</strong>
                  </div>
                )}
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-xs font-semibold flex items-center gap-1.5 text-[#1F2937]">
                    <KeyRound className="w-3.5 h-3.5 text-[#093275]" />
                    Token API Fonnte
                  </label>
                  {fonnteStatus?.hasDbToken && (
                    <button
                      type="button"
                      disabled={savingSettings}
                      onClick={() => void handleClearFonnteToken()}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:underline disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" /> Hapus Token Tersimpan
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showFonnteToken ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={fonnteTokenInput}
                    onChange={(e) => setFonnteTokenInput(e.target.value)}
                    placeholder={
                      fonnteStatus?.configured
                        ? 'Token sudah tersimpan — isi hanya jika ingin mengganti'
                        : 'Masukkan token Fonnte dari dashboard fonnte.com'
                    }
                    className="w-full pl-3 pr-9 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFonnteToken((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    title={showFonnteToken ? 'Sembunyikan token' : 'Tampilkan token'}
                  >
                    {showFonnteToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-[#6B7280] mt-1">
                  Token disimpan aman di sisi server dan tidak pernah dikirim kembali ke browser setelah disimpan.
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input type="checkbox" checked={waEnabled} onChange={(e) => setWaEnabled(e.target.checked)} />
                Aktifkan Pengiriman Notifikasi WhatsApp
              </label>
              <div>
                <label className="block text-xs font-semibold mb-1">Nomor WA Admin Penerima Notifikasi</label>
                <input
                  type="text"
                  value={waAdminPhone}
                  onChange={(e) => setWaAdminPhone(e.target.value)}
                  placeholder="6281234567890 (pisahkan koma jika lebih dari satu)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={waNotifyIzin} onChange={(e) => setWaNotifyIzin(e.target.checked)} />
                  Notifikasi Izin
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={waNotifyCuti} onChange={(e) => setWaNotifyCuti(e.target.checked)} />
                  Notifikasi Cuti
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={waNotifyApproval} onChange={(e) => setWaNotifyApproval(e.target.checked)} />
                  Hasil Persetujuan
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="w-full py-2.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-semibold whitespace-nowrap transition-colors"
            >
              {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan Sekolah & WA'}
            </button>
          </form>

          <div className="space-y-4">
            <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-3">
              <h4 className="text-sm font-bold text-[#1F2937]">Uji Coba Kirim Pesan WhatsApp</h4>
              <p className="text-xs text-[#6B7280]">
                Token Fonnte disimpan aman di server (baik melalui form pengaturan ini maupun environment <code className="font-mono-tabular">FONNTE_TOKEN</code>) dan tidak pernah dikirim kembali ke browser.
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={testWaPhone}
                  onChange={(e) => setTestWaPhone(e.target.value)}
                  placeholder="628123456789"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                />
                <button
                  type="button"
                  onClick={() => void handleTestWa()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" /> Kirim Tes
                </button>
              </div>
            </div>

            <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-2.5">
              <h4 className="text-sm font-bold text-[#1F2937]">Arsitektur GitHub → Cloudflare & Login Admin</h4>
              <p className="text-xs text-[#6B7280] leading-relaxed">
                Aplikasi berjalan penuh tanpa Firebase. Autentikasi dikelola langsung oleh Administrator menggunakan <strong>Username & Password</strong> pegawai yang didaftarkan pada menu Master Data → Tambah Pegawai.
              </p>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-[#1F2937] space-y-1 font-mono-tabular">
                <div>• Build command: <strong>npm run build</strong> (output: <strong>dist</strong>)</div>
                <div>• Database D1 Binding: <strong>DB</strong> (skema di <strong>migrations/0001_init.sql</strong>)</div>
                <div>• API Edge Functions: <strong>functions/api/[[path]].ts</strong></div>
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'csv' && (
        <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#1F2937]">Migrasi Data CSV (Validasi & Pratinjau Aman)</h3>
              <p className="text-xs text-[#6B7280]">
                Impor data awal pegawai, lokasi, absensi, payroll, atau kegiatan tanpa menimpa data yang sudah ada.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportDatasetCsv}
                className="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Ekspor CSV ({CSV_DATASET_LABELS[csvDataset]})
              </button>
              <button
                type="button"
                onClick={downloadCsvTemplate}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-[#093275]" /> Unduh Template CSV
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(['pegawai', 'lokasi', 'absensi', 'payroll', 'kegiatan'] as CsvDataset[]).map((ds) => (
              <button
                key={ds}
                type="button"
                onClick={() => {
                  setCsvDataset(ds);
                  setCsvResult(null);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  csvDataset === ds ? 'bg-[#093275] text-white border-[#093275]' : 'bg-white border-slate-300 text-[#1F2937] hover:bg-slate-50'
                }`}
              >
                {CSV_DATASET_LABELS[ds]}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <label className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#093275] text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
                <FileUp className="w-3.5 h-3.5" /> Pilih File .CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => setCsvText(String(reader.result || ''));
                    reader.readAsText(file);
                  }}
                />
              </label>
              <span className="text-[11px] text-[#6B7280]">
                Header wajib: <code className="font-mono-tabular">{CSV_TEMPLATES[csvDataset].headers.join(', ')}</code>
              </span>
            </div>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="Atau tempel isi CSV di sini..."
              className="w-full p-3 rounded-xl border border-slate-300 text-xs font-mono-tabular"
            />
          </div>

          {csvPreview && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#1F2937]">
                  Pratinjau: {csvPreview.validRows.length} baris siap impor · {csvPreview.errors.length} dilewati/error
                </div>
                <button
                  type="button"
                  disabled={csvImporting || csvPreview.validRows.length === 0}
                  onClick={() => void handleRunCsvImport()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <Database className="w-3.5 h-3.5" />
                  {csvImporting ? 'Mengimpor...' : `Konfirmasi Impor (${csvPreview.validRows.length} Baris)`}
                </button>
              </div>
              {csvPreview.errors.length > 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 space-y-0.5 max-h-32 overflow-y-auto">
                  {csvPreview.errors.map((err, i) => (
                    <div key={i}>• {err}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {csvResult && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Hasil Impor: <strong>{csvResult.imported}</strong> data berhasil masuk,{' '}
                <strong>{csvResult.skipped}</strong> dilewati.
              </span>
            </div>
          )}
        </div>
      )}

      {subTab === 'backup' && (
        <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4 text-xs">
          <div>
            <h3 className="text-base font-bold text-[#1F2937]">Backup & Restore Data</h3>
            <p className="text-xs text-[#6B7280]">
              Unduh cadangan penuh seluruh data operasional (tanpa password & sesi login) dalam format JSON, atau pulihkan dengan mode gabung aman tanpa menghapus data yang sudah ada.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-3">
              <div className="font-bold text-sm text-[#1F2937] flex items-center gap-2">
                <HardDriveDownload className="w-4 h-4 text-[#093275]" /> Unduh Backup Penuh
              </div>
              <p className="text-[#6B7280]">
                Mencakup data pegawai (profil & tarif default), lokasi GPS, absensi, izin, cuti, penggajian, TTD gaji, kegiatan, jurnal mengajar, koreksi resume, tanggal penting, dan pengumuman.
              </p>
              <button
                type="button"
                disabled={downloadingBackup}
                onClick={() => void handleDownloadBackup()}
                className="px-4 py-2.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                {downloadingBackup ? 'Menyiapkan Backup...' : 'Download File Backup (.json)'}
              </button>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-3">
              <div className="font-bold text-sm text-[#1F2937] flex items-center gap-2">
                <Upload className="w-4 h-4 text-emerald-700" /> Restore Data (Gabung Aman)
              </div>
              <p className="text-[#6B7280]">
                Pilih file backup <code>.json</code>. Baris dengan ID yang sudah ada akan dilewati sehingga tidak merusak akun admin maupun data aktif.
              </p>
              <label className="px-4 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#093275] font-semibold cursor-pointer inline-flex items-center gap-1.5">
                <FileUp className="w-3.5 h-3.5" /> Pilih File Backup .JSON
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setRestoreFileName(file.name);
                    setRestoreResult(null);
                    const reader = new FileReader();
                    reader.onload = () => {
                      try {
                        const parsed = JSON.parse(String(reader.result || '{}')) as {
                          data?: Record<string, Record<string, unknown>[]>;
                        };
                        if (!parsed?.data || typeof parsed.data !== 'object') {
                          setRestoreData(null);
                          onFeedback('err', 'Struktur file backup JSON tidak valid.');
                          return;
                        }
                        setRestoreData(parsed.data);
                      } catch {
                        setRestoreData(null);
                        onFeedback('err', 'Gagal membaca file backup JSON.');
                      }
                    };
                    reader.readAsText(file);
                  }}
                />
              </label>

              {restoreData && (
                <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                  <div className="font-bold text-[#1F2937]">Pratinjau: {restoreFileName}</div>
                  <div className="grid grid-cols-2 gap-1 text-[11px] text-[#6B7280]">
                    {Object.entries(restoreData)
                      .filter(([, arr]) => Array.isArray(arr) && arr.length > 0)
                      .map(([k, arr]) => (
                        <div key={k}>
                          {k}: <strong className="text-[#1F2937]">{arr.length}</strong> baris
                        </div>
                      ))}
                  </div>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => void handleRunRestore()}
                    className="w-full px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
                  >
                    {restoring ? 'Memulihkan...' : 'Konfirmasi Restore Aman'}
                  </button>
                </div>
              )}

              {restoreResult && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 space-y-1">
                  <div className="font-bold">Berhasil memulihkan {restoreResult.totalInserted} baris data baru.</div>
                  <div className="text-[11px] flex flex-wrap gap-x-3 gap-y-0.5">
                    {Object.entries(restoreResult.summary).map(([tbl, st]) => (
                      <span key={tbl}>
                        {tbl}: +{st.inserted} (lewati {st.skipped})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'audit' && (
        <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#1F2937]">Riwayat Aktivitas Admin (Audit Log)</h3>
              <p className="text-xs text-[#6B7280]">
                Catatan 300 aksi penting terakhir seperti perubahan gaji, kunci periode, koreksi absensi, backup, dan reset akun.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Cari aksi / pelaku..."
                  className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs w-48"
                />
              </div>
              <button
                type="button"
                disabled={auditLoading}
                onClick={() => void loadAuditLogs()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 font-semibold hover:bg-slate-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${auditLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {auditLoading && auditLogs.length === 0 ? (
            <p className="text-center text-[#6B7280] py-8">Memuat riwayat aktivitas...</p>
          ) : filteredAuditLogs.length === 0 ? (
            <p className="text-center text-[#6B7280] py-8">Belum ada catatan aktivitas yang cocok.</p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-2xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#093275] text-white">
                  <tr>
                    <th className="py-2.5 px-3">Waktu</th>
                    <th className="py-2.5 px-3">Pelaku</th>
                    <th className="py-2.5 px-3">Aksi</th>
                    <th className="py-2.5 px-3">Ringkasan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAuditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap text-[#6B7280]">
                        {String(log.createdAt || '').slice(0, 19).replace('T', ' ')}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-semibold text-[#1F2937]">
                        {log.actorEmail || '-'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-lg bg-blue-50 border border-blue-200 text-[#093275] font-bold text-[10px]">
                          {log.action}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[#374151]">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
