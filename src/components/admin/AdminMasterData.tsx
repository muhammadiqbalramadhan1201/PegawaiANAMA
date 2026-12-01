import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileUp,
  History,
  MapPin,
  MessageSquare,
  Plus,
  Send,
  ShieldAlert,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  apiGet,
  createAppRelease,
  importAttendanceBatch,
  saveActivity,
  saveGeofence,
  savePayrollBatch,
  saveSantri,
  saveSchoolSettings,
  saveStaffRecord,
  saveWhatsAppSettings,
  triggerWhatsAppNotification,
  uploadStaffDocument,
} from '../../lib/apiService';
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
  AppRelease,
  AttendanceRecord,
  AuditLog,
  GeofenceLocation,
  JenisPegawai,
  SantriRecord,
  SchoolSettings,
  StaffProfile,
  WhatsAppSettings,
} from '../../types/app';
import { AdminLokasiAbsensi } from './AdminLokasiAbsensi';
import { AdminTambahPegawai } from './AdminTambahPegawai';

type MasterTab = 'pegawai' | 'lokasi' | 'santri' | 'sekolah_wa' | 'csv' | 'rilis_audit';

type CsvDataset = 'pegawai' | 'lokasi' | 'absensi' | 'payroll' | 'kegiatan';

interface AdminMasterDataProps {
  school: SchoolSettings;
  waSettings: WhatsAppSettings;
  staffList: StaffProfile[];
  geofences: GeofenceLocation[];
  santriList: SantriRecord[];
  attendanceList: AttendanceRecord[];
  releases: AppRelease[];
  auditLogs: AuditLog[];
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
  santriList,
  attendanceList,
  releases,
  auditLogs,
  onRefresh,
  onFeedback,
}) => {
  const [subTab, setSubTab] = useState<MasterTab>('pegawai');

  // Santri state
  const [santriNo, setSantriNo] = useState<number>(1);
  const [santriNama, setSantriNama] = useState('');
  const [santriKelas, setSantriKelas] = useState('');
  const [editingSantri, setEditingSantri] = useState<SantriRecord | null>(null);
  const [savingSantri, setSavingSantri] = useState(false);

  // School & WA state
  const [namaSekolah, setNamaSekolah] = useState(school.namaSekolah);
  const [logoLoginUrl, setLogoLoginUrl] = useState(school.logoLoginUrl);
  const [logoHeaderUrl, setLogoHeaderUrl] = useState(school.logoHeaderUrl);
  const [versiAplikasi, setVersiAplikasi] = useState(school.versiAplikasi || '4.2.0');
  const [waEnabled, setWaEnabled] = useState(waSettings.waEnabled);
  const [waAdminPhone, setWaAdminPhone] = useState(waSettings.waAdminPhone);
  const [waNotifyCuti, setWaNotifyCuti] = useState(waSettings.waNotifyCuti);
  const [waNotifyIzin, setWaNotifyIzin] = useState(waSettings.waNotifyIzin);
  const [waNotifyApproval, setWaNotifyApproval] = useState(waSettings.waNotifyApproval);
  const [fonnteStatus, setFonnteStatus] = useState<{ configured: boolean; message: string } | null>(null);
  const [testWaPhone, setTestWaPhone] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // CSV Migration state
  const [csvDataset, setCsvDataset] = useState<CsvDataset>('pegawai');
  const [csvText, setCsvText] = useState('');
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvResult, setCsvResult] = useState<{ imported: number; skipped: number; errors: string[] } | null>(null);

  // Release state
  const [relVersion, setRelVersion] = useState('4.2.1');
  const [relNotes, setRelNotes] = useState('');
  const [savingRel, setSavingRel] = useState(false);

  useEffect(() => {
    setNamaSekolah(school.namaSekolah);
    setLogoLoginUrl(school.logoLoginUrl);
    setLogoHeaderUrl(school.logoHeaderUrl);
    setVersiAplikasi(school.versiAplikasi || '4.2.0');
  }, [school]);

  useEffect(() => {
    setWaEnabled(waSettings.waEnabled);
    setWaAdminPhone(waSettings.waAdminPhone);
    setWaNotifyCuti(waSettings.waNotifyCuti);
    setWaNotifyIzin(waSettings.waNotifyIzin);
    setWaNotifyApproval(waSettings.waNotifyApproval);
  }, [waSettings]);

  useEffect(() => {
    setSantriNo(santriList.length + 1);
  }, [santriList.length]);

  useEffect(() => {
    if (subTab === 'sekolah_wa') {
      void apiGet<{ configured: boolean; message: string }>('/api/whatsapp/status')
        .then(setFonnteStatus)
        .catch(() => setFonnteStatus({ configured: false, message: 'Gagal memeriksa status Fonnte.' }));
    }
  }, [subTab]);

  // --- Santri Handlers ---
  const handleSaveSantri = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!santriNama.trim() || !santriKelas.trim()) {
      onFeedback('err', 'Nama santri dan kelas wajib diisi.');
      return;
    }
    setSavingSantri(true);
    try {
      await saveSantri(
        {
          id: editingSantri ? editingSantri.id : generateId('snt'),
          noUrut: Number(santriNo) || 1,
          namaSantri: santriNama.trim(),
          kelas: santriKelas.trim(),
          status: editingSantri ? editingSantri.status : 'Aktif',
        },
        !editingSantri
      );
      setEditingSantri(null);
      setSantriNama('');
      setSantriKelas('');
      await onRefresh();
      onFeedback('ok', 'Data santri berhasil disimpan.');
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan data santri.');
    } finally {
      setSavingSantri(false);
    }
  };

  const handleToggleSantri = async (s: SantriRecord) => {
    setSavingSantri(true);
    try {
      await saveSantri(
        {
          id: s.id,
          noUrut: s.noUrut,
          namaSantri: s.namaSantri,
          kelas: s.kelas,
          status: s.status === 'Aktif' ? 'Nonaktif' : 'Aktif',
        },
        false
      );
      await onRefresh();
      onFeedback('ok', `Status santri ${s.namaSantri} diperbarui.`);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal mengubah status santri.');
    } finally {
      setSavingSantri(false);
    }
  };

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
        versiAplikasi: versiAplikasi.trim() || '4.2.0',
      });
      await saveWhatsAppSettings({
        waEnabled,
        waAdminPhone: waAdminPhone.trim(),
        waNotifyCuti,
        waNotifyIzin,
        waNotifyApproval,
      });
      await onRefresh();
      onFeedback('ok', 'Pengaturan identitas sekolah dan notifikasi WhatsApp berhasil disimpan.');
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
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
        if (!r.namaLengkap || username.length < 3 || password.length < 6 || !r.jabatan) {
          errors.push(`Baris ${lineNo}: namaLengkap, username (min 3 karakter), password (min 6 karakter), dan jabatan wajib diisi.`);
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
              jabatan: staff.jabatan,
              bulan,
              tahun,
              tahunAjaran: getCurrentAcademicYear(),
              periodeLabel: `${NAMA_BULAN[bulan - 1]} ${tahun}`,
              waktuKerja: '07:15 - 15:30',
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

  // --- Release Handler ---
  const handleCreateRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = relNotes
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!relVersion.trim() || lines.length === 0) {
      onFeedback('err', 'Versi rilis dan catatan perubahan wajib diisi.');
      return;
    }
    setSavingRel(true);
    try {
      await createAppRelease(relVersion.trim(), getJakartaDateParts().formattedDate, lines);
      setRelNotes('');
      await onRefresh();
      onFeedback('ok', `Rilis versi ${relVersion} berhasil dipublikasikan.`);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan rilis aplikasi.');
    } finally {
      setSavingRel(false);
    }
  };

  const suspiciousAttendance = useMemo(
    () => attendanceList.filter((a) => a.suspiciousFlag),
    [attendanceList]
  );

  return (
    <div className="space-y-4">
      {/* Prominent Quick Access Sub-Navigation (highlights Tambah Pegawai & Lokasi Valid Absensi) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          { key: 'pegawai' as const, label: 'Tambah Pegawai', sub: `${staffList.length} Pegawai`, icon: UserPlus },
          { key: 'lokasi' as const, label: 'Lokasi Valid Absensi', sub: `${geofences.length} Titik GPS`, icon: MapPin },
          { key: 'santri' as const, label: 'Data Santri', sub: `${santriList.length} Santri`, icon: Users },
          { key: 'sekolah_wa' as const, label: 'Sekolah & WA', sub: 'Logo & Fonnte', icon: Building2 },
          { key: 'csv' as const, label: 'Migrasi CSV', sub: 'Impor Aman', icon: FileSpreadsheet },
          { key: 'rilis_audit' as const, label: 'Rilis & Audit', sub: `v${school.versiAplikasi || '4.2.0'}`, icon: History },
        ].map((item) => {
          const Icon = item.icon;
          const active = subTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setSubTab(item.key)}
              className={`p-3 rounded-2xl border text-left transition-all flex items-start gap-2.5 ${
                active
                  ? 'bg-[#0A3A82] text-white border-[#0A3A82] shadow-sm'
                  : 'bg-white text-[#1F2937] border-slate-200 hover:border-[#0A3A82]/50'
              }`}
            >
              <div className={`p-2 rounded-xl shrink-0 ${active ? 'bg-white/15' : 'bg-blue-50 text-[#0A3A82]'}`}>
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

      {subTab === 'pegawai' && (
        <AdminTambahPegawai
          staffList={staffList}
          geofences={geofences}
          onRefresh={onRefresh}
          onFeedback={onFeedback}
        />
      )}

      {subTab === 'lokasi' && (
        <AdminLokasiAbsensi
          geofences={geofences}
          staffList={staffList}
          onRefresh={onRefresh}
          onFeedback={onFeedback}
        />
      )}

      {subTab === 'santri' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#1F2937]">Master Data Santri (Absensi Pengajar Freelance)</h3>
            <p className="text-xs text-[#6B7280]">
              Santri berstatus Aktif muncul otomatis pada form Check In Pengajar Freelance.
            </p>
          </div>
          <form onSubmit={handleSaveSantri} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <input
              type="number"
              min={1}
              value={santriNo}
              onChange={(e) => setSantriNo(Number(e.target.value))}
              placeholder="No. Urut"
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white font-mono-tabular"
            />
            <input
              type="text"
              value={santriNama}
              onChange={(e) => setSantriNama(e.target.value)}
              placeholder="Nama Santri *"
              required
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
            />
            <input
              type="text"
              value={santriKelas}
              onChange={(e) => setSantriKelas(e.target.value)}
              placeholder="Kelas / Halaqah *"
              required
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={savingSantri}
                className="flex-1 py-2 px-3 rounded-xl bg-[#0A3A82] text-white text-xs font-semibold flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                {editingSantri ? 'Perbarui' : 'Tambah'}
              </button>
              {editingSantri && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSantri(null);
                    setSantriNama('');
                    setSantriKelas('');
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200">
                  <th className="p-2.5 w-16">No</th>
                  <th className="p-2.5">Nama Santri</th>
                  <th className="p-2.5">Kelas / Halaqah</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {santriList.map((s) => (
                  <tr key={s.id}>
                    <td className="p-2.5 font-mono-tabular">{s.noUrut}</td>
                    <td className="p-2.5 font-semibold">{s.namaSantri}</td>
                    <td className="p-2.5">{s.kelas}</td>
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${getStatusBadgeClass(s.status)}`}>
                        {s.status}
                      </span>
                    </td>
                    <td className="p-2.5 flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSantri(s);
                          setSantriNo(s.noUrut);
                          setSantriNama(s.namaSantri);
                          setSantriKelas(s.kelas);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#0A3A82] font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleSantri(s)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 font-semibold"
                      >
                        {s.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    </td>
                  </tr>
                ))}
                {santriList.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-[#6B7280]">
                      Belum ada data santri.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'sekolah_wa' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={handleSaveSchoolAndWa} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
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
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Versi Aplikasi Saat Ini</label>
                <input
                  type="text"
                  value={versiAplikasi}
                  onChange={(e) => setVersiAplikasi(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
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
                    <FileUp className="w-3.5 h-3.5 text-[#0A3A82]" /> Unggah Logo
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
                    <FileUp className="w-3.5 h-3.5 text-[#0A3A82]" /> Unggah Logo
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleLogoUpload(e.target.files?.[0], 'header')} />
                  </label>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-2.5">
              <h4 className="text-sm font-bold text-[#1F2937] flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#0A3A82]" /> Notifikasi WhatsApp (Server Fonnte)
              </h4>
              <div className={`p-3 rounded-xl border text-xs ${fonnteStatus?.configured ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                {fonnteStatus ? fonnteStatus.message : 'Memeriksa status konfigurasi server...'}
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
                  placeholder="6281234567890"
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
              className="w-full py-2.5 rounded-xl bg-[#0A3A82] hover:bg-[#062454] text-white text-xs font-semibold"
            >
              {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan Sekolah & WA'}
            </button>
          </form>

          <div className="space-y-4">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-3">
              <h4 className="text-sm font-bold text-[#1F2937]">Uji Coba Kirim Pesan WhatsApp</h4>
              <p className="text-xs text-[#6B7280]">
                Token Fonnte disimpan aman di environment server (<code className="font-mono-tabular">FONNTE_TOKEN</code>) dan tidak pernah dikirim ke browser.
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
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" /> Kirim Tes
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-2.5">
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
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#1F2937]">Migrasi Data CSV (Validasi & Pratinjau Aman)</h3>
              <p className="text-xs text-[#6B7280]">
                Impor data awal pegawai, lokasi, absensi, payroll, atau kegiatan tanpa menimpa data yang sudah ada.
              </p>
            </div>
            <button
              type="button"
              onClick={downloadCsvTemplate}
              className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-[#0A3A82]" /> Unduh Template CSV ({csvDataset})
            </button>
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
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize border ${
                  csvDataset === ds ? 'bg-[#0A3A82] text-white border-[#0A3A82]' : 'bg-white border-slate-300 text-[#1F2937]'
                }`}
              >
                {ds}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <label className="px-3.5 py-2 rounded-xl bg-blue-50 text-[#0A3A82] text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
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

      {subTab === 'rilis_audit' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-4">
            <h3 className="text-base font-bold text-[#1F2937]">Rilis & Pembaruan Versi Aplikasi</h3>
            <form onSubmit={handleCreateRelease} className="space-y-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">Nomor Versi</label>
                  <input
                    type="text"
                    value={relVersion}
                    onChange={(e) => setRelVersion(e.target.value)}
                    placeholder="4.2.1"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white font-mono-tabular"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={savingRel}
                    className="w-full py-2 px-3 rounded-xl bg-[#0A3A82] text-white text-xs font-semibold"
                  >
                    {savingRel ? 'Menyimpan...' : 'Publikasikan Rilis'}
                  </button>
                </div>
              </div>
              <textarea
                rows={3}
                value={relNotes}
                onChange={(e) => setRelNotes(e.target.value)}
                placeholder="Catatan perubahan (1 baris per poin)..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
            </form>

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {releases.map((r) => (
                <div key={r.id} className="p-3 rounded-xl border border-slate-200 text-xs space-y-1">
                  <div className="flex items-center justify-between font-bold text-[#0A3A82]">
                    <span>Versi {r.versi}</span>
                    <span className="text-[11px] font-normal text-[#6B7280]">{r.tanggal}</span>
                  </div>
                  <ul className="list-disc pl-4 text-[11px] text-[#1F2937]">
                    {r.perubahan.map((p, idx) => (
                      <li key={idx}>{p}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            {suspiciousAttendance.length > 0 && (
              <div className="bg-white rounded-2xl shadow-sm border border-amber-300 p-4 space-y-2">
                <h4 className="text-sm font-bold text-amber-800 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" /> Peringatan Akurasi / Anomali GPS ({suspiciousAttendance.length})
                </h4>
                <div className="max-h-40 overflow-y-auto space-y-1.5 text-xs">
                  {suspiciousAttendance.map((a) => (
                    <div key={a.id} className="p-2 rounded-lg bg-amber-50 border border-amber-200">
                      <div className="font-semibold">{a.staffNama} · {a.tanggal} ({a.jamCheckIn})</div>
                      <div className="text-[11px] text-amber-800">{a.suspiciousReason}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-3">
              <h3 className="text-base font-bold text-[#1F2937] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#0A3A82]" /> Audit Log Aktivitas Admin ({auditLogs.length})
              </h3>
              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 text-xs">
                {auditLogs.map((log) => (
                  <div key={log.id} className="py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0A3A82]">{log.action}</span>
                      <span className="text-[10px] text-[#6B7280]">{log.actorEmail}</span>
                    </div>
                    <p className="text-[11px] text-[#1F2937] mt-0.5">{log.summary}</p>
                  </div>
                ))}
                {auditLogs.length === 0 && (
                  <p className="py-6 text-center text-[#6B7280]">Belum ada catatan audit log.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
