import type { DbAdapter, DbStatement } from './db';
import { sanitizeId } from '../lib/utils';
import { SEED_ATTENDANCE_ENTRIES } from './absensiSeedData';

const SEED_SETTING_ID = '_absensi_csv_seed_v3';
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

function sameCoord(a: number | null, b: number | null): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return Math.abs(Number(a) - Number(b)) < 1e-7;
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

  interface ExistingAttendanceRow {
    id: string;
    staffId: string;
    tanggal: string;
    jamCheckIn: string;
    jamCheckOut: string;
    statusMasuk: string;
    statusPulang: string;
    statusHari: string;
    lokasiMasukNama: string;
    latMasuk: number | null;
    lngMasuk: number | null;
    lokasiPulangNama: string;
    latPulang: number | null;
    lngPulang: number | null;
    deviceInfo: string;
  }

  const existingAttRes = await db
    .prepare(
      'SELECT id, staffId, tanggal, jamCheckIn, jamCheckOut, statusMasuk, statusPulang, statusHari, lokasiMasukNama, latMasuk, lngMasuk, lokasiPulangNama, latPulang, lngPulang, deviceInfo FROM attendance'
    )
    .all<ExistingAttendanceRow>();

  const existingAttMap = new Map<string, ExistingAttendanceRow>();
  for (const r of existingAttRes.results || []) {
    const k = `${String(r.staffId)}|${String(r.tanggal)}`;
    if (!existingAttMap.has(k)) {
      existingAttMap.set(k, r);
    }
  }

  const insertAttendanceSql = `INSERT OR IGNORE INTO attendance (
    id, staffId, staffUid, staffNama, tanggal, jadwalMasuk, jadwalPulang,
    jamCheckIn, jamCheckOut, statusMasuk, statusPulang, statusHari,
    lokasiMasukId, lokasiMasukNama, jarakMasukMeter, akurasiMasukMeter, latMasuk, lngMasuk,
    lokasiPulangId, lokasiPulangNama, jarakPulangMeter, akurasiPulangMeter, latPulang, lngPulang,
    materiPengajaran, alasanMasukLibur, deviceInfo, suspiciousFlag, suspiciousReason,
    createdAt, updatedAt
  ) VALUES (?, ?, ?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL, NULL, ?, ?, '', '', ?, 0, '', ?, ?)`;

  const updateAttendanceSql = `UPDATE attendance SET
    staffUid = ?,
    staffNama = ?,
    jamCheckIn = ?,
    jamCheckOut = ?,
    statusMasuk = ?,
    statusPulang = ?,
    statusHari = ?,
    lokasiMasukId = ?,
    lokasiMasukNama = ?,
    jarakMasukMeter = ?,
    latMasuk = ?,
    lngMasuk = ?,
    lokasiPulangId = ?,
    lokasiPulangNama = ?,
    latPulang = ?,
    lngPulang = ?,
    deviceInfo = ?,
    updatedAt = ?
  WHERE id = ?`;

  const attendanceStmts: DbStatement[] = [];
  const seenKeys = new Set<string>();
  let insertedCount = 0;
  let updatedCount = 0;

  for (const a of SEED_ATTENDANCE_ENTRIES) {
    const staff = staffByKey.get(a.staffKey);
    if (!staff) continue;
    const dedupKey = `${staff.id}|${a.tanggal}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    const existing = existingAttMap.get(dedupKey);
    if (existing) {
      const needsUpdate =
        String(existing.jamCheckIn || '') !== a.jamCheckIn ||
        String(existing.jamCheckOut || '') !== a.jamCheckOut ||
        String(existing.statusMasuk || '') !== a.statusMasuk ||
        String(existing.statusPulang || '') !== a.statusPulang ||
        String(existing.statusHari || '') !== a.statusHari ||
        String(existing.lokasiMasukNama || '') !== a.lokasiMasukNama ||
        !sameCoord(existing.latMasuk ?? null, a.latMasuk) ||
        !sameCoord(existing.lngMasuk ?? null, a.lngMasuk) ||
        String(existing.lokasiPulangNama || '') !== a.lokasiPulangNama ||
        !sameCoord(existing.latPulang ?? null, a.latPulang) ||
        !sameCoord(existing.lngPulang ?? null, a.lngPulang) ||
        String(existing.deviceInfo || '') !== a.deviceInfo;

      if (needsUpdate) {
        updatedCount++;
        attendanceStmts.push(
          db
            .prepare(updateAttendanceSql)
            .bind(
              staff.uid,
              staff.nama || a.staffNama,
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
              nowIso,
              existing.id
            )
        );
      }
      continue;
    }

    insertedCount++;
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
      'INSERT OR REPLACE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)'
    )
    .bind(
      SEED_SETTING_ID,
      JSON.stringify({
        seededAt: nowIso,
        inserted: insertedCount,
        updated: updatedCount,
        total: SEED_ATTENDANCE_ENTRIES.length,
      }),
      nowIso,
      'system_seed'
    )
    .run();

  seedDoneInMemory = true;
}
