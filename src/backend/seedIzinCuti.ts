import type { DbAdapter, DbStatement } from './db';
import { sanitizeId } from '../lib/utils';
import { SEED_CUTI_ENTRIES, SEED_IZIN_ENTRIES } from './izinCutiSeedData';

const SEED_SETTING_ID = '_izin_cuti_csv_seed_v1';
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

export async function ensureInitialIzinCutiSeed(db: DbAdapter): Promise<void> {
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
  for (const iz of SEED_IZIN_ENTRIES) {
    if (!fallbackNameByKey.has(iz.staffKey) && iz.nama) fallbackNameByKey.set(iz.staffKey, iz.nama);
  }
  for (const ct of SEED_CUTI_ENTRIES) {
    if (!fallbackNameByKey.has(ct.staffKey) && ct.nama) fallbackNameByKey.set(ct.staffKey, ct.nama);
  }

  const allKeys = Array.from(new Set([...SEED_IZIN_ENTRIES.map((i) => i.staffKey), ...SEED_CUTI_ENTRIES.map((c) => c.staffKey)]));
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

  const insertIzinSql = `INSERT OR IGNORE INTO izinRequests (
    id, staffId, staffUid, nama, email, noWa, tanggal, jenisIzin, alasan,
    penggantiId, penggantiNama, tugasDilimpahkan, pernyataanDisetujui, lampiranUrl,
    status, catatanAdmin, reviewedBy, reviewedAt, createdAt, updatedAt
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, 1, '', ?, '', 'admin', ?, ?, ?)`;

  const izinStmts: DbStatement[] = [];
  for (const iz of SEED_IZIN_ENTRIES) {
    const staff = staffByKey.get(iz.staffKey);
    if (!staff) continue;
    const izinId = sanitizeId(iz.id);

    izinStmts.push(
      db
        .prepare(insertIzinSql)
        .bind(
          izinId,
          staff.id,
          staff.uid,
          staff.nama || iz.nama,
          iz.email || iz.staffKey,
          iz.noWa || '',
          iz.tanggal,
          iz.jenisIzin,
          iz.alasan,
          iz.penggantiNama,
          iz.tugasDilimpahkan,
          iz.status || 'DISETUJUI',
          iz.reviewedAt || iz.createdAt,
          iz.createdAt,
          iz.createdAt
        )
    );
  }

  await runInBatches(db, izinStmts, 25);

  const insertCutiSql = `INSERT OR IGNORE INTO cutiRequests (
    id, staffId, staffUid, nama, tanggalMulai, tanggalBerakhir, jumlahHari, jenisCuti, alasan,
    kepalaUnitId, kepalaUnitUid, kepalaUnitNama, penggantiId, penggantiNama, penggantiNiy, penggantiJabatan,
    tugasDilimpahkan, pernyataanDisetujui, statusAdmin, catatanAdmin, adminReviewedBy, adminReviewedAt,
    statusKepalaUnit, catatanKepalaUnit, kepalaUnitReviewedBy, kepalaUnitReviewedAt, statusAkhir, createdAt, updatedAt
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, '', ?, '', '', ?, 1, ?, '', 'admin', ?, ?, '', '', ?, ?, ?, ?)`;

  const cutiStmts: DbStatement[] = [];
  for (const ct of SEED_CUTI_ENTRIES) {
    const staff = staffByKey.get(ct.staffKey);
    if (!staff) continue;
    const cutiId = sanitizeId(ct.id);

    cutiStmts.push(
      db
        .prepare(insertCutiSql)
        .bind(
          cutiId,
          staff.id,
          staff.uid,
          staff.nama || ct.nama,
          ct.tanggalMulai,
          ct.tanggalBerakhir,
          ct.jumlahHari,
          ct.jenisCuti,
          ct.alasan,
          ct.kepalaUnitNama,
          ct.penggantiNama,
          ct.tugasDilimpahkan,
          ct.statusAdmin || 'DISETUJUI',
          ct.adminReviewedAt || ct.createdAt,
          ct.statusKepalaUnit || 'DISETUJUI',
          ct.kepalaUnitReviewedAt || ct.createdAt,
          ct.statusAkhir || 'DISETUJUI',
          ct.createdAt,
          ct.createdAt
        )
    );
  }

  await runInBatches(db, cutiStmts, 25);

  await db
    .prepare(
      'INSERT OR IGNORE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)'
    )
    .bind(
      SEED_SETTING_ID,
      JSON.stringify({
        seededAt: nowIso,
        izin: izinStmts.length,
        cuti: cutiStmts.length,
      }),
      nowIso,
      'system_seed'
    )
    .run();

  seedDoneInMemory = true;
}
