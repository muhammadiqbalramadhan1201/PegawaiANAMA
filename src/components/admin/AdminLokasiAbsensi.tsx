import React, { useState } from 'react';
import { Crosshair, MapPin, Plus, Power, Trash2, X } from 'lucide-react';
import { deleteGeofence, saveGeofence } from '../../lib/apiService';
import { generateId, getStatusBadgeClass } from '../../lib/utils';
import type { GeofenceLocation, StaffProfile } from '../../types/app';
import { GeofenceMap } from '../GeofenceMap';
import { useRegisterBackOverlay } from '../../hooks/useDashboardBackNavigation';

interface AdminLokasiAbsensiProps {
  geofences: GeofenceLocation[];
  staffList: StaffProfile[];
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

export const AdminLokasiAbsensi: React.FC<AdminLokasiAbsensiProps> = ({
  geofences,
  staffList,
  onRefresh,
  onFeedback,
}) => {
  const [showForm, setShowForm] = useState(false);
  useRegisterBackOverlay(showForm, () => setShowForm(false));
  const [isNew, setIsNew] = useState(true);
  const [id, setId] = useState('');
  const [namaLokasi, setNamaLokasi] = useState('');
  const [alamat, setAlamat] = useState('');
  const [latitude, setLatitude] = useState<number>(-6.2);
  const [longitude, setLongitude] = useState<number>(106.816666);
  const [radiusMeter, setRadiusMeter] = useState<number>(100);
  const [status, setStatus] = useState<'Aktif' | 'Tidak Aktif'>('Aktif');
  const [cakupan, setCakupan] = useState<'SEMUA' | 'TERTENTU'>('SEMUA');
  const [allowedStaffIds, setAllowedStaffIds] = useState<string[]>([]);
  const [usageCount, setUsageCount] = useState<number>(0);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setIsNew(true);
    setId(generateId('geo'));
    setNamaLokasi('');
    setAlamat('');
    setLatitude(-6.2);
    setLongitude(106.816666);
    setRadiusMeter(100);
    setStatus('Aktif');
    setCakupan('SEMUA');
    setAllowedStaffIds([]);
    setUsageCount(0);
    setGpsAccuracy(null);
    setShowForm(true);
  };

  const openEdit = (g: GeofenceLocation) => {
    setIsNew(false);
    setId(g.id);
    setNamaLokasi(g.namaLokasi);
    setAlamat(g.alamat || '');
    setLatitude(g.latitude);
    setLongitude(g.longitude);
    setRadiusMeter(g.radiusMeter || 100);
    setStatus(g.status);
    setCakupan(g.cakupan);
    setAllowedStaffIds(g.allowedStaffIds || []);
    setUsageCount(g.usageCount || 0);
    setGpsAccuracy(null);
    setShowForm(true);
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      onFeedback('err', 'Perangkat atau browser Anda tidak mendukung Geolocation.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(6)));
        setLongitude(Number(pos.coords.longitude.toFixed(6)));
        setGpsAccuracy(Math.round(pos.coords.accuracy));
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        onFeedback('err', `Gagal mengambil lokasi GPS: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!namaLokasi.trim()) {
      onFeedback('err', 'Nama lokasi wajib diisi.');
      return;
    }
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      onFeedback('err', 'Koordinat latitude dan longitude harus valid.');
      return;
    }
    const rad = Math.max(10, Math.min(10000, Number(radiusMeter) || 100));
    setSaving(true);
    try {
      await saveGeofence(
        {
          id,
          namaLokasi: namaLokasi.trim(),
          alamat: alamat.trim(),
          latitude,
          longitude,
          radiusMeter: rad,
          status,
          cakupan,
          allowedStaffIds: cakupan === 'TERTENTU' ? allowedStaffIds : [],
          usageCount,
          updatedBy: '',
        },
        isNew
      );
      setShowForm(false);
      await onRefresh();
      onFeedback('ok', `Lokasi "${namaLokasi}" berhasil ${isNew ? 'ditambahkan' : 'diperbarui'}.`);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menyimpan lokasi absensi.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (g: GeofenceLocation) => {
    setSaving(true);
    try {
      await saveGeofence(
        {
          id: g.id,
          namaLokasi: g.namaLokasi,
          alamat: g.alamat,
          latitude: g.latitude,
          longitude: g.longitude,
          radiusMeter: g.radiusMeter,
          status: g.status === 'Aktif' ? 'Tidak Aktif' : 'Aktif',
          cakupan: g.cakupan,
          allowedStaffIds: g.allowedStaffIds || [],
          usageCount: g.usageCount || 0,
          updatedBy: '',
        },
        false
      );
      await onRefresh();
      onFeedback('ok', `Status lokasi "${g.namaLokasi}" diubah.`);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal memperbarui status lokasi.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (g: GeofenceLocation) => {
    setSaving(true);
    try {
      await deleteGeofence(g.id);
      await onRefresh();
      onFeedback('ok', `Lokasi "${g.namaLokasi}" dihapus.`);
    } catch (err) {
      onFeedback('err', err instanceof Error ? err.message : 'Gagal menghapus lokasi.');
    } finally {
      setSaving(false);
    }
  };

  const activeStaff = staffList.filter((s) => s.statusPegawai === 'Aktif');

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#1F2937]">Lokasi Valid Absensi (GPS Geofencing)</h3>
          <p className="text-xs text-[#6B7280]">
            Atur koordinat kampus, radius meter (default 100 m), dan cakupan pegawai yang diizinkan Check In / Check Out.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2.5 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 min-h-[40px] whitespace-nowrap shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Tambah Lokasi Absensi
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h4 className="text-sm font-bold text-[#093275]">
              {isNew ? 'Tambah Titik Lokasi Absensi' : `Edit Lokasi: ${namaLokasi}`}
            </h4>
            <button type="button" onClick={() => setShowForm(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
              <X className="w-4 h-4 text-[#6B7280]" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Nama Lokasi *</label>
                <input
                  type="text"
                  required
                  value={namaLokasi}
                  onChange={(e) => setNamaLokasi(e.target.value)}
                  placeholder="Contoh: Kampus Utama / Gedung A"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1F2937] mb-1">Alamat / Keterangan</label>
                <input
                  type="text"
                  value={alamat}
                  onChange={(e) => setAlamat(e.target.value)}
                  placeholder="Jl. Pendidikan No. 10..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#1F2937] mb-1">Latitude *</label>
                  <input
                    type="number"
                    step="0.000001"
                    required
                    value={latitude}
                    onChange={(e) => setLatitude(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1F2937] mb-1">Longitude *</label>
                  <input
                    type="number"
                    step="0.000001"
                    required
                    value={longitude}
                    onChange={(e) => setLongitude(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1F2937] mb-1">Radius (m)</label>
                  <input
                    type="number"
                    min={10}
                    max={10000}
                    required
                    value={radiusMeter}
                    onChange={(e) => setRadiusMeter(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-mono-tabular"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleUseMyLocation}
                  disabled={locating}
                  className="px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#093275] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  {locating ? 'Mengambil GPS...' : 'Gunakan Lokasi Saya'}
                </button>
                {gpsAccuracy !== null && (
                  <span className="text-[11px] text-emerald-700 font-semibold">
                    Akurasi GPS: ±{gpsAccuracy} m
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-[#1F2937] mb-1">Status Lokasi</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'Aktif' | 'Tidak Aktif')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Tidak Aktif">Tidak Aktif</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1F2937] mb-1">Cakupan Pegawai</label>
                  <select
                    value={cakupan}
                    onChange={(e) => setCakupan(e.target.value as 'SEMUA' | 'TERTENTU')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  >
                    <option value="SEMUA">SEMUA Pegawai</option>
                    <option value="TERTENTU">Pegawai TERTENTU</option>
                  </select>
                </div>
              </div>

              {cakupan === 'TERTENTU' && (
                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                  <div className="text-xs font-semibold text-[#1F2937]">
                    Pilih Pegawai yang Diizinkan ({allowedStaffIds.length} dipilih)
                  </div>
                  <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {activeStaff.map((s) => (
                      <label key={s.id} className="flex items-center gap-1.5 text-[11px] bg-white px-2 py-1.5 rounded-lg border border-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowedStaffIds.includes(s.id)}
                          onChange={(e) =>
                            setAllowedStaffIds((prev) =>
                              e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)
                            )
                          }
                        />
                        <span className="truncate">{s.namaLengkap}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#1F2937]">
                Pratinjau Peta & Radius Geofence
              </label>
              <GeofenceMap
                latitude={latitude}
                longitude={longitude}
                radiusMeter={radiusMeter}
                interactive
                onLocationChange={(lat, lng) => {
                  setLatitude(lat);
                  setLongitude(lng);
                }}
                heightClass="h-72"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[#093275] hover:bg-[#062152] text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
            >
              {saving ? 'Menyimpan...' : 'Simpan Lokasi'}
            </button>
          </div>
        </form>
      )}

      {/* Geofence List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {geofences.map((g) => (
          <div key={g.id} className="bg-white rounded-[24px] shadow-sm border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#093275]" />
                  <h4 className="text-sm font-bold text-[#1F2937]">{g.namaLokasi}</h4>
                </div>
                <p className="text-xs text-[#6B7280] mt-0.5">{g.alamat || 'Tanpa deskripsi alamat'}</p>
              </div>
              <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${getStatusBadgeClass(g.status)}`}>
                {g.status}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-[11px] bg-slate-50 p-2.5 rounded-xl border border-slate-200 font-mono-tabular">
              <div>
                <div className="text-[#6B7280] font-sans">Koordinat</div>
                <div className="font-semibold text-[#1F2937] truncate">
                  {g.latitude.toFixed(5)}, {g.longitude.toFixed(5)}
                </div>
              </div>
              <div>
                <div className="text-[#6B7280] font-sans">Radius</div>
                <div className="font-semibold text-[#093275]">{g.radiusMeter} m</div>
              </div>
              <div>
                <div className="text-[#6B7280] font-sans">Cakupan</div>
                <div className="font-semibold text-[#1F2937] font-sans">
                  {g.cakupan === 'SEMUA' ? 'Semua Pegawai' : `${g.allowedStaffIds?.length || 0} Pegawai`}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-[#6B7280]">
              <span>Riwayat pemakaian: <strong className="text-[#1F2937]">{g.usageCount || 0}x</strong></span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openEdit(g)}
                  className="px-2.5 py-1.5 rounded-lg bg-blue-50 text-[#093275] border border-blue-200 font-semibold hover:bg-blue-100 whitespace-nowrap"
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleToggleStatus(g)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[#1F2937] font-semibold hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Power className="w-3 h-3" />
                  {g.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                </button>
                <button
                  type="button"
                  disabled={saving || (g.usageCount || 0) > 0}
                  title={(g.usageCount || 0) > 0 ? 'Lokasi sudah digunakan, nonaktifkan saja.' : 'Hapus lokasi'}
                  onClick={() => void handleDelete(g)}
                  className="px-2 py-1.5 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        ))}
        {geofences.length === 0 && (
          <div className="md:col-span-2 bg-white rounded-[24px] border border-slate-200 p-8 text-center text-xs text-[#6B7280]">
            Belum ada lokasi valid absensi. Klik "Tambah Lokasi Absensi" agar pegawai dapat melakukan Check In / Check Out.
          </div>
        )}
      </div>
    </div>
  );
};
