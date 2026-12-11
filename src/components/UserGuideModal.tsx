import React, { useState } from 'react';
import {
  BookOpen,
  CheckCircle,
  Clock,
  DollarSign,
  FileText,
  HelpCircle,
  Layers,
  MapPin,
  MessageSquare,
  Shield,
  Smartphone,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

interface UserGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  userRole?: string;
}

export const UserGuideModal: React.FC<UserGuideModalProps> = ({ isOpen, onClose, userRole }) => {
  const [activeTab, setActiveTab] = useState<'umum' | 'pegawai' | 'admin' | 'faq'>('umum');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto">
      <div
        className="bg-white rounded-[28px] shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#093275] to-[#1e458a] text-white p-5 sm:p-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center text-white font-bold shadow-inner">
              <BookOpen className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight">Buku Panduan Penggunaan Aplikasi</h2>
              <p className="text-xs text-blue-100 mt-0.5">
                Panduan Resmi Kepegawaian &amp; Manajemen Sekolah (APP PEGAWAI)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
            title="Tutup Panduan"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1.5 p-3 bg-slate-100 border-b border-slate-200 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('umum')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === 'umum'
                ? 'bg-[#093275] text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
            }`}
          >
            <Layers className="w-4 h-4" />
            1. Gambaran Umum
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pegawai')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === 'pegawai'
                ? 'bg-[#093275] text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
            }`}
          >
            <Users className="w-4 h-4" />
            2. Menu Pegawai
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === 'admin'
                ? 'bg-[#093275] text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
            }`}
          >
            <Shield className="w-4 h-4" />
            3. Menu Administrator
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('faq')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === 'faq'
                ? 'bg-[#093275] text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
            }`}
          >
            <HelpCircle className="w-4 h-4" />
            4. Tanya Jawab (FAQ)
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-6 text-slate-700 text-xs sm:text-sm leading-relaxed">
          {activeTab === 'umum' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-blue-50/80 border border-blue-200 text-[#093275] space-y-2">
                <h3 className="font-bold text-base flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-[#093275]" />
                  Tentang APP PEGAWAI
                </h3>
                <p className="text-xs sm:text-sm leading-relaxed text-slate-700">
                  <strong>APP PEGAWAI</strong> adalah platform manajemen kepegawaian, KBM (Kegiatan Belajar Mengajar), absensi GPS, perizinan berjenjang, penggajian (payroll), dan rapot kinerja terpadu. Aplikasi ini dirancang untuk memudahkan interaksi antara Pimpinan, Administrator, Kepala Unit, dan seluruh Pegawai secara transparan, real-time, dan akuntabel.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2 shadow-sm">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <h4 className="font-bold text-slate-800">Absensi Berbasis GPS &amp; Geofencing</h4>
                  <p className="text-xs text-slate-600">
                    Pencatatan kehadiran harian (Check-in &amp; Check-out) menggunakan koordinat GPS radius lokasi instansi dengan validasi akurasi waktu nyata.
                  </p>
                </div>

                <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2 shadow-sm">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#093275] flex items-center justify-center font-bold">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <h4 className="font-bold text-slate-800">Notifikasi WhatsApp Otomatis (Fonnte)</h4>
                  <p className="text-xs text-slate-600">
                    Integrasi Fonnte untuk mengirimkan notifikasi pengajuan izin/cuti ke Admin &amp; Kepala Unit, serta pesan tugas pelimpahan ke guru pengganti.
                  </p>
                </div>

                <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2 shadow-sm">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center font-bold">
                    <FileText className="w-5 h-5" />
                  </div>
                  <h4 className="font-bold text-slate-800">Tanda Tangan &amp; Laporan PDF</h4>
                  <p className="text-xs text-slate-600">
                    Pembubuhan tanda tangan digital (touch/canvas) untuk slip gaji/mukafaah, berita acara, dan laporan kegiatan instansi berformat PDF siap cetak.
                  </p>
                </div>

                <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2 shadow-sm">
                  <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center font-bold">
                    <DollarSign className="w-5 h-5" />
                  </div>
                  <h4 className="font-bold text-slate-800">Manajemen Penggajian (Payroll)</h4>
                  <p className="text-xs text-slate-600">
                    Pengelolaan slip mukafaah bulanan, tunjangan kehadiran, pendidikan, jabatan, kasbon, hingga unduh rincian pembayaran.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'pegawai' && (
            <div className="space-y-4">
              <h3 className="text-base font-bold text-slate-800 border-b pb-2">Panduan Penggunaan untuk Pegawai</h3>
              
              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <h4 className="font-bold text-slate-800 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#093275] text-white text-xs flex items-center justify-center font-bold">1</span>
                    Absensi Harian (Check-In &amp; Check-Out)
                  </h4>
                  <p className="text-xs text-slate-600 pl-8">
                    Buka menu <strong>Absensi</strong>. Pastikan GPS aktif. Klik <strong>Check-In</strong> saat tiba di instansi. Sistem akan merekam waktu, status kehadiran (Tepat Waktu / Terlambat), dan lokasi. Selesaikan hari kerja dengan menekan <strong>Check-Out</strong>.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <h4 className="font-bold text-slate-800 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#093275] text-white text-xs flex items-center justify-center font-bold">2</span>
                    Pengajuan Izin Tidak Masuk &amp; Cuti
                  </h4>
                  <p className="text-xs text-slate-600 pl-8">
                    Buka menu <strong>Izin &amp; Cuti</strong>. Isi formulir perizinan atau cuti dengan melampirkan alasan, tanggal, serta memilih <strong>Pegawai Pengganti (Penerima Pelimpahan Tugas)</strong> agar tugas tetap berjalan lancar. Pengajuan cuti melalui proses persetujuan Kepala Unit lalu Admin.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <h4 className="font-bold text-slate-800 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#093275] text-white text-xs flex items-center justify-center font-bold">3</span>
                    Kegiatan &amp; Tanda Tangan Kegiatan
                  </h4>
                  <p className="text-xs text-slate-600 pl-8">
                    Saat ada undangan kegiatan instansi, buka menu <strong>Kegiatan</strong>. Anda dapat melihat detail waktu, lokasi, dan foto kegiatan. Berikan konfirmasi kehadiran dengan membubuhkan tanda tangan digital langsung di layar atau mengajukan izin jika berhalangan.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <h4 className="font-bold text-slate-800 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#093275] text-white text-xs flex items-center justify-center font-bold">4</span>
                    Jurnal Mengajar (KBM)
                  </h4>
                  <p className="text-xs text-slate-600 pl-8">
                    Bagi pengajar, catat kegiatan KBM harian melalui menu <strong>Jurnal Mengajar</strong>. Masukkan tanggal, mata pelajaran, materi yang disampaikan, rentang jam mengajar, serta catatan absensi santri (jika ada yang sakit/izin).
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <h4 className="font-bold text-slate-800 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#093275] text-white text-xs flex items-center justify-center font-bold">5</span>
                    Slip Gaji &amp; Tanda Tangan Mukafaah
                  </h4>
                  <p className="text-xs text-slate-600 pl-8">
                    Akses menu <strong>Penggajian / Slip Gaji</strong> untuk meninjau rincian mukafaah bulanan Anda. Setelah dipublikasikan oleh admin, Anda dapat membubuhkan tanda tangan digital dan mengunduh slip gaji berformat PDF.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'admin' && (
            <div className="space-y-4">
              <h3 className="text-base font-bold text-slate-800 border-b pb-2">Panduan Penggunaan untuk Administrator / Pimpinan</h3>
              
              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <h4 className="font-bold text-slate-800 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#093275] text-white text-xs flex items-center justify-center font-bold">1</span>
                    Manajemen Direktori &amp; Kontrak Pegawai
                  </h4>
                  <p className="text-xs text-slate-600 pl-8">
                    Di menu <strong>Pegawai (Admin)</strong>, Anda dapat melihat direktori lengkap pegawai, sisa durasi masa kontrak kerja (dalam hitungan bulan dan hari), menyunting profil lengkap pegawai, serta mengakses tombol aksi cepat WhatsApp. Pegawai tetap otomatis ditandai dengan aksen warna biru muda.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <h4 className="font-bold text-slate-800 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#093275] text-white text-xs flex items-center justify-center font-bold">2</span>
                    Verifikasi Perizinan &amp; Cuti Berjenjang
                  </h4>
                  <p className="text-xs text-slate-600 pl-8">
                    Pantau pengajuan izin dan cuti pada menu <strong>Status Harian / Perizinan</strong>. Saat disetujui, sistem otomatis mengirimkan notifikasi via Fonnte ke pegawai yang bersangkutan dan tugas pelimpahan ke guru pengganti (kecuali jenis pegawai Freelance).
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <h4 className="font-bold text-slate-800 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#093275] text-white text-xs flex items-center justify-center font-bold">3</span>
                    Kelola Kegiatan &amp; Laporan PDF Peserta
                  </h4>
                  <p className="text-xs text-slate-600 pl-8">
                    Buat dan atur agenda kegiatan di menu <strong>Kegiatan</strong>. Unggah foto kegiatan, masukkan link lokasi (Google Maps), hubungkan dengan Tanggal Penting, dan unduh laporan PDF lengkap berisi rekap kehadiran, alasan izin, saran peserta, serta gambar tanda tangan digital masing-masing pegawai.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <h4 className="font-bold text-slate-800 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#093275] text-white text-xs flex items-center justify-center font-bold">4</span>
                    Monitoring Kinerja, Rapot &amp; Jurnal
                  </h4>
                  <p className="text-xs text-slate-600 pl-8">
                    Evaluasi produktivitas pengajar melalui menu <strong>Jurnal Mengajar, Kontrol Kerja, KPI, dan Rapot Kinerja</strong>. Admin dapat menerbitkan penilaian berkala (bulanan/semester) serta memantau progres tugas harian pegawai.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'faq' && (
            <div className="space-y-4">
              <h3 className="text-base font-bold text-slate-800 border-b pb-2">Tanya Jawab &amp; Kendala Umum (FAQ)</h3>

              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                  <h4 className="font-bold text-slate-800 text-xs sm:text-sm">Q: Bagaimana jika GPS atau tombol Check-In tidak merespons?</h4>
                  <p className="text-xs text-slate-600">
                    A: Pastikan izin lokasi (GPS) pada browser/perangkat Anda diaktifkan dan berikan izin akses saat diminta. Jika berada di luar radius instansi, pastikan admin telah mendaftarkan koordinat geofence yang sesuai.
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                  <h4 className="font-bold text-slate-800 text-xs sm:text-sm">Q: Apakah data absensi dan jurnal aman jika perangkat offline?</h4>
                  <p className="text-xs text-slate-600">
                    A: Aplikasi tersinkronisasi secara real-time ke database cloud server. Pastikan perangkat Anda terhubung ke internet saat melakukan penyimpanan data penting seperti absensi, tanda tangan, atau pengajuan izin.
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                  <h4 className="font-bold text-slate-800 text-xs sm:text-sm">Q: Bagaimana cara mendownload laporan PDF kegiatan beserta tanda tangan?</h4>
                  <p className="text-xs text-slate-600">
                    A: Buka menu Kegiatan (Admin), klik tombol <strong>Peserta &amp; TTD</strong> pada kegiatan yang diinginkan, lalu klik tombol <strong>Unduh PDF</strong> di sudut kanan atas.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <span className="text-xs text-slate-500 font-mono">APP PEGAWAI v2.5 · All Rights Reserved</span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-bold transition-colors shadow-sm"
          >
            Mengerti &amp; Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
