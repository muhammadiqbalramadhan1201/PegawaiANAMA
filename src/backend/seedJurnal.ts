import type { DbAdapter, DbStatement } from './db';
import { sanitizeId } from '../lib/utils';
import { SEED_JOURNAL_ENTRIES } from './jurnalSeedData';

const SEED_SETTING_ID = '_jurnal_csv_seed_v1';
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

export async function ensureInitialJurnalSeed(db: DbAdapter): Promise<void> {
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
  for (const j of SEED_JOURNAL_ENTRIES) {
    if (!fallbackNameByKey.has(j.staffKey) && j.namaPengajar) {
      fallbackNameByKey.set(j.staffKey, j.namaPengajar);
    }
  }

  const allKeys = Array.from(new Set(SEED_JOURNAL_ENTRIES.map((j) => j.staffKey)));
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
    '', '', '', '', 'Pengajar', 'Pegawai Freelance',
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

  const insertJournalSql = `INSERT OR IGNORE INTO teachingJournals (
    id, staffId, staffUid, namaPengajar, tanggalMengajar, mataPelajaran,
    materiPelajaran, santriAbsen, jamMulai, jamSelesai, tahunAjaran,
    createdAt, updatedAt
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

  const journalStmts: DbStatement[] = [];
  for (const j of SEED_JOURNAL_ENTRIES) {
    const staff = staffByKey.get(j.staffKey);
    if (!staff) continue;
    const journalId = sanitizeId(j.id);

    journalStmts.push(
      db
        .prepare(insertJournalSql)
        .bind(
          journalId,
          staff.id,
          staff.uid,
          staff.nama || j.namaPengajar,
          j.tanggalMengajar,
          j.mataPelajaran.slice(0, 120),
          j.materiPelajaran.slice(0, 500),
          j.santriAbsen.slice(0, 300),
          j.jamMulai,
          j.jamSelesai,
          j.tahunAjaran,
          j.createdAt,
          j.createdAt
        )
    );
  }

  await runInBatches(db, journalStmts, 25);

  await db
    .prepare(
      'INSERT OR IGNORE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)'
    )
    .bind(
      SEED_SETTING_ID,
      JSON.stringify({
        seededAt: nowIso,
        journals: journalStmts.length,
      }),
      nowIso,
      'system_seed'
    )
    .run();

  seedDoneInMemory = true;
}
