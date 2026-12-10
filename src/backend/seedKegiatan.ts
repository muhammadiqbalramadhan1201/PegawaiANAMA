import type { DbAdapter, DbStatement } from './db';
import { sanitizeId } from '../lib/utils';
import { SEED_ACTIVITY_ACTION_ENTRIES, SEED_ACTIVITY_ENTRIES } from './kegiatanSeedData';

const SEED_SETTING_ID = '_kegiatan_csv_seed_v1';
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

export async function ensureInitialKegiatanSeed(db: DbAdapter): Promise<void> {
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

  // Gather canonical names from actions as fallback labels
  const nameByKey = new Map<string, string>();
  for (const act of SEED_ACTIVITY_ACTION_ENTRIES) {
    if (!nameByKey.has(act.staffKey) && act.nama) {
      nameByKey.set(act.staffKey, act.nama);
    }
  }

  const allKeys = new Set<string>();
  for (const act of SEED_ACTIVITY_ENTRIES) {
    for (const k of act.targetStaffKeys) allKeys.add(k);
  }
  for (const aa of SEED_ACTIVITY_ACTION_ENTRIES) {
    allKeys.add(aa.staffKey);
  }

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
    const fallbackName = nameByKey.get(key) || key;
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

  const insertActivitySql = `INSERT OR IGNORE INTO activities (
    id, namaKegiatan, lokasi, lokasiUrl, fotoUrl, tampilDiTanggalPenting,
    tanggal, tanggalSelesai, bulan, tahun, jamMulai, jamSelesai, tahunAjaran,
    targetJenisPegawaiJson, targetStaffIdsJson, targetStaffUidsJson,
    createdAt, updatedAt, createdBy
  ) VALUES (?, ?, ?, '', '', 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

  const activityStmts: DbStatement[] = [];
  for (const act of SEED_ACTIVITY_ENTRIES) {
    const actId = sanitizeId(act.id);
    const targetIds: string[] = [];
    const targetUids: string[] = [];
    for (const k of act.targetStaffKeys) {
      const st = staffByKey.get(k);
      if (st) {
        if (!targetIds.includes(st.id)) targetIds.push(st.id);
        if (!targetUids.includes(st.uid)) targetUids.push(st.uid);
      }
    }

    activityStmts.push(
      db
        .prepare(insertActivitySql)
        .bind(
          actId,
          act.namaKegiatan,
          act.lokasi,
          act.tanggal,
          act.tanggalSelesai,
          act.bulan,
          act.tahun,
          act.jamMulai,
          act.jamSelesai,
          act.tahunAjaran,
          JSON.stringify(act.targetJenisPegawai),
          JSON.stringify(targetIds),
          JSON.stringify(targetUids),
          act.createdAt,
          act.createdAt,
          act.createdBy || 'admin'
        )
    );
  }

  await runInBatches(db, activityStmts, 20);

  const insertActionSql = `INSERT OR IGNORE INTO activityActions (
    id, activityId, staffId, staffUid, nama, tipeAksi, alasanIzin, saran,
    signatureDataUrl, signatureStoragePath, actedAt, createdAt, updatedAt
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`;

  const actionStmts: DbStatement[] = [];
  for (const aa of SEED_ACTIVITY_ACTION_ENTRIES) {
    const staff = staffByKey.get(aa.staffKey);
    if (!staff) continue;
    const actId = sanitizeId(aa.activityId);
    const actionId = sanitizeId(`${actId}_${staff.id}`);

    actionStmts.push(
      db
        .prepare(insertActionSql)
        .bind(
          actionId,
          actId,
          staff.id,
          staff.uid,
          staff.nama || aa.nama,
          aa.tipeAksi,
          aa.alasanIzin,
          aa.saran,
          aa.signatureDataUrl,
          aa.actedAt,
          aa.createdAt,
          aa.createdAt
        )
    );
  }

  await runInBatches(db, actionStmts, 10);

  await db
    .prepare(
      'INSERT OR IGNORE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)'
    )
    .bind(
      SEED_SETTING_ID,
      JSON.stringify({
        seededAt: nowIso,
        activities: activityStmts.length,
        activityActions: actionStmts.length,
      }),
      nowIso,
      'system_seed'
    )
    .run();

  seedDoneInMemory = true;
}
