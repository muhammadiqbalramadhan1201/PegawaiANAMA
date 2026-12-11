import type { DbAdapter, DbStatement } from './db';
import { sanitizeId } from '../lib/utils';
import { SEED_ATTENDANCE_ENTRIES } from './absensiSeedData';

const SEED_SETTING_ID = '_absensi_csv_seed_v1';
let seedDoneInMemory = false;

function normalizeNameForMatch(name: string): string {
  return name
    .toLowerCase()
    .replace(/mustofha/g, 'mustofa')
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function runInBatches(db: DbAdapter, statements: DbStatement[], chunkSize: number): Promise<void> {
  for (let i = 0; i < statements.length; i += chunkSize) {
    const chunk = statements.slice(i, i + chunkSize);
    if (chunk.length > 0) {
      await db.batch(chunk);
    }
  }
}

export async function ensureInitialAbsensiSeed(db: DbAdapter): Promise<void> {
  if (seedDoneInMemory) return;

  const marker = await db
    .prepare('SELECT id FROM settings WHERE id = ? LIMIT 1')
    .bind(SEED_SETTING_ID)
    .first<{ id: string }>();

  if (marker?.id) {
    seedDoneInMemory = true;
    return;
  }

  const existingStaffRes = await db
    .prepare('SELECT id, uid, username, namaLengkap, email FROM staff')
    .all<{
      id: string;
      uid: string;
      username: string;
      namaLengkap: string;
      email: string;
    }>();

  const existingStaff = existingStaffRes.results || [];
  const nowIso = new Date().toISOString();

  interface ResolvedStaff {
    id: string;
    uid: string;
    nama: string;
  }

  const fallbackNameByKey = new Map<string, string>();
  for (const a of SEED_ATTENDANCE_ENTRIES) {
    if (!fallbackNameByKey.has(a.staffKey) && a.staffNama) {
      fallbackNameByKey.set(a.staffKey, a.staffNama);
    }
  }

  const allKeys = Array.from(new Set(SEED_ATTENDANCE_ENTRIES.map((a) => a.staffKey)));
  const staffByKey = new Map<string, ResolvedStaff>();
  const missingStaffStmts: DbStatement[] = [];

  const insertMissingStaffSql = `INSERT OR IGNORE INTO staff (
    id, uid, username, passwordHash, passwordEnc, namaLengkap, email, noWa, niy,
    tempatLahir, tanggalLahir, alamatRumah, pendidikanTerakhir, jabatan, jenisPegawai,
    statusPegawai, statusAkun, role, isKepalaUnit, mustChangePassword,
    tanggalMulaiBekerja, tanggalAkhirKontrak, statusKontrak,
    dokumenSpkUrl, dokumenPedomanUrl, dokumenPendukungUrl, fotoProfilUrl,
    jadwalKerjaJson, noRekening, namaBank, catatanProfil, cutiJatahTahunan,
    gajiPokokDefault, tunjanganPendidikanDefault, tunjanganJabatanDefault,
    tarifKehadiranDefault, tarifFreelanceDefault, tarifLemburDefault, fasilitasNonTunaiDefault,
    allowedGeofenceIdsJson, createdAt, updatedAt, createdBy, updatedBy
  ) VALUES (
    ?, ?, ?, '', '', ?, ?, '', '',
    '', '', '', '', 'Pegawai', 'Pegawai Tetap',
    'Aktif', 'Aktif', 'Pegawai', 0, 1,
    '', '', '',
    '', '', '', '',
    '{}', '', '', '', 12,
    0, 0, 0,
    0, 0, 0, 0,
    '[]', ?, ?, 'system_seed', 'system_seed'
  )`;

  for (const key of allKeys) {
    const keyLower = key.toLowerCase();
    const fallbackName = fallbackNameByKey.get(key) || key;
    const fallbackNorm = normalizeNameForMatch(fallbackName);

    const matched = existingStaff.find((row) => {
      const u = String(row.username || '').trim().toLowerCase();
      const em = String(row.email || '').trim().toLowerCase();
      const nm = normalizeNameForMatch(String(row.namaLengkap || ''));
      if (u === keyLower) return true;
      if (em === keyLower || em.startsWith(`${keyLower}@`)) return true;
      return fallbackNorm.length > 0 && nm === fallbackNorm;
    });

    if (matched) {
      staffByKey.set(key, {
        id: String(matched.id),
        uid: String(matched.uid || matched.id),
        nama: String(matched.namaLengkap || fallbackName),
      });
    } else {
      const seedId = sanitizeId(`stf_seed_${keyLower}`);
      staffByKey.set(key, {
        id: seedId,
        uid: seedId,
        nama: fallbackName,
      });
      missingStaffStmts.push(
        db
          .prepare(insertMissingStaffSql)
          .bind(seedId, seedId, keyLower, fallbackName, keyLower, nowIso, nowIso)
      );
    }
  }

  await runInBatches(db, missingStaffStmts, 25);

  const existingAttRes = await db
    .prepare('SELECT staffId, tanggal FROM attendance')
    .all<{ staffId: string; tanggal: string }>();
  const existingAttKeys = new Set(
    (existingAttRes.results || []).map((r) => `${String(r.staffId)}|${String(r.tanggal)}`)
  );

  const insertAttendanceSql = `INSERT OR IGNORE INTO attendance (
    id, staffId, staffUid, staffNama, tanggal, jadwalMasuk, jadwalPulang,
    jamCheckIn, jamCheckOut, statusMasuk, statusPulang, statusHari,
    lokasiMasukId, lokasiMasukNama, jarakMasukMeter, akurasiMasukMeter, latMasuk, lngMasuk,
    lokasiPulangId, lokasiPulangNama, jarakPulangMeter, akurasiPulangMeter, latPulang, lngPulang,
    materiPengajaran, alasanMasukLibur, deviceInfo, suspiciousFlag, suspiciousReason,
    createdAt, updatedAt
  ) VALUES (?, ?, ?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL, NULL, ?, ?, '', '', ?, 0, '', ?, ?)`;

  const attendanceStmts: DbStatement[] = [];
  for (const a of SEED_ATTENDANCE_ENTRIES) {
    const staff = staffByKey.get(a.staffKey);
    if (!staff) continue;
    const dedupKey = `${staff.id}|${a.tanggal}`;
    if (existingAttKeys.has(dedupKey)) continue;
    existingAttKeys.add(dedupKey);
    const attId = sanitizeId(a.id);

    attendanceStmts.push(
      db
        .prepare(insertAttendanceSql)
        .bind(
          attId,
          staff.id,
          staff.uid,
          staff.nama || a.staffNama,
          a.tanggal,
          a.jamCheckIn,
          a.jamCheckOut,
          a.statusMasuk,
          a.statusPulang,
          a.statusHari,
          a.lokasiMasukId,
          a.lokasiMasukNama,
          a.jarakMasukMeter,
          a.latMasuk,
          a.lngMasuk,
          a.lokasiPulangId,
          a.lokasiPulangNama,
          a.latPulang,
          a.lngPulang,
          a.deviceInfo,
          a.createdAt,
          a.createdAt
        )
    );
  }

  await runInBatches(db, attendanceStmts, 25);

  await db
    .prepare(
      'INSERT OR IGNORE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)'
    )
    .bind(
      SEED_SETTING_ID,
      JSON.stringify({
        seededAt: nowIso,
        attendance: attendanceStmts.length,
      }),
      nowIso,
      'system_seed'
    )
    .run();

  seedDoneInMemory = true;
}
