import type { DbAdapter, DbStatement } from './db';
import { sanitizeId } from '../lib/utils';
import { SEED_CUTI_ENTRIES, SEED_IZIN_ENTRIES, SEED_STAFF_CONTACT_META } from './izinCutiSeedData';

const SEED_SETTING_ID = '_izin_cuti_csv_seed_v3';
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
    .prepare('SELECT id, uid, username, namaLengkap, email, noWa, niy, jabatan FROM staff')
    .all<{
      id: string;
      uid: string;
      username: string;
      namaLengkap: string;
      email: string;
      noWa: string;
      niy: string;
      jabatan: string;
    }>();

  const existingStaff = existingStaffRes.results || [];
  const nowIso = new Date().toISOString();

  interface ResolvedStaff {
    id: string;
    uid: string;
    nama: string;
    niy: string;
    jabatan: string;
    noWa: string;
  }

  const fallbackNameByKey = new Map<string, string>();
  for (const iz of SEED_IZIN_ENTRIES) {
    if (!fallbackNameByKey.has(iz.staffKey) && iz.nama) fallbackNameByKey.set(iz.staffKey, iz.nama);
  }
  for (const ct of SEED_CUTI_ENTRIES) {
    if (!fallbackNameByKey.has(ct.staffKey) && ct.nama) fallbackNameByKey.set(ct.staffKey, ct.nama);
    if (ct.kepalaUnitEmail && !fallbackNameByKey.has(ct.kepalaUnitEmail) && ct.kepalaUnitNama) {
      fallbackNameByKey.set(ct.kepalaUnitEmail, ct.kepalaUnitNama);
    }
  }

  const allKeys = Array.from(
    new Set([
      ...SEED_IZIN_ENTRIES.map((i) => i.staffKey),
      ...SEED_CUTI_ENTRIES.map((c) => c.staffKey),
      ...SEED_CUTI_ENTRIES.map((c) => c.kepalaUnitEmail || '').filter(Boolean),
    ])
  );
  const staffByKey = new Map<string, ResolvedStaff>();
  const staffByNameNorm = new Map<string, ResolvedStaff>();
  const missingStaffStmts: DbStatement[] = [];

  for (const row of existingStaff) {
    const resolved: ResolvedStaff = {
      id: String(row.id),
      uid: String(row.uid || row.id),
      nama: String(row.namaLengkap || ''),
      niy: String(row.niy || ''),
      jabatan: String(row.jabatan || ''),
      noWa: String(row.noWa || ''),
    };
    const nm = normalizeNameForMatch(resolved.nama);
    if (nm) staffByNameNorm.set(nm, resolved);
  }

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
    ?, ?, ?, '', '', ?, ?, ?, ?,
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
    const meta = SEED_STAFF_CONTACT_META[keyLower] || { noWa: '', niy: '' };

    const matched = existingStaff.find((row) => {
      const u = String(row.username || '').trim().toLowerCase();
      const em = String(row.email || '').trim().toLowerCase();
      const nm = normalizeNameForMatch(String(row.namaLengkap || ''));
      if (u === keyLower) return true;
      if (em === keyLower || em.startsWith(`${keyLower}@`)) return true;
      return fallbackNorm.length > 0 && nm === fallbackNorm;
    });

    if (matched) {
      const resolved: ResolvedStaff = {
        id: String(matched.id),
        uid: String(matched.uid || matched.id),
        nama: String(matched.namaLengkap || fallbackName),
        niy: String(matched.niy || meta.niy || ''),
        jabatan: String(matched.jabatan || ''),
        noWa: String(matched.noWa || meta.noWa || ''),
      };
      staffByKey.set(key, resolved);
      const nm = normalizeNameForMatch(resolved.nama);
      if (nm) staffByNameNorm.set(nm, resolved);
    } else {
      const seedId = sanitizeId(`stf_seed_${keyLower}`);
      const resolved: ResolvedStaff = {
        id: seedId,
        uid: seedId,
        nama: fallbackName,
        niy: meta.niy || '',
        jabatan: 'Pegawai',
        noWa: meta.noWa || '',
      };
      staffByKey.set(key, resolved);
      if (fallbackNorm) staffByNameNorm.set(fallbackNorm, resolved);
      missingStaffStmts.push(
        db
          .prepare(insertMissingStaffSql)
          .bind(seedId, seedId, keyLower, fallbackName, keyLower, meta.noWa || '', meta.niy || '', nowIso, nowIso)
      );
    }
  }

  await runInBatches(db, missingStaffStmts, 25);

  // Backfill empty noWa / niy on existing staff rows from CSV contact metadata
  const staffBackfillStmts: DbStatement[] = [];
  for (const [key, meta] of Object.entries(SEED_STAFF_CONTACT_META)) {
    const keyLower = key.toLowerCase();
    const matched = existingStaff.find((row) => {
      const u = String(row.username || '').trim().toLowerCase();
      const em = String(row.email || '').trim().toLowerCase();
      return u === keyLower || em === keyLower || em.startsWith(`${keyLower}@`);
    });
    if (!matched) continue;
    const setNoWa = meta.noWa && !String(matched.noWa || '').trim();
    const setNiy = meta.niy && !String(matched.niy || '').trim();
    if (setNoWa) {
      staffBackfillStmts.push(
        db
          .prepare("UPDATE staff SET noWa = ?, updatedAt = ? WHERE id = ? AND COALESCE(noWa, '') = ''")
          .bind(meta.noWa, nowIso, matched.id)
      );
    }
    if (setNiy) {
      staffBackfillStmts.push(
        db
          .prepare("UPDATE staff SET niy = ?, updatedAt = ? WHERE id = ? AND COALESCE(niy, '') = ''")
          .bind(meta.niy, nowIso, matched.id)
      );
    }
  }
  await runInBatches(db, staffBackfillStmts, 25);

  const resolveByName = (nama: string, fallbackKey?: string): ResolvedStaff | undefined => {
    if (fallbackKey) {
      const byKey = staffByKey.get(fallbackKey);
      if (byKey) return byKey;
    }
    const norm = normalizeNameForMatch(nama || '');
    return norm ? staffByNameNorm.get(norm) : undefined;
  };

  // Upsert izinRequests (match existing by staffId + tanggal or id)
  const existingIzinRes = await db
    .prepare('SELECT id, staffId, tanggal FROM izinRequests')
    .all<{ id: string; staffId: string; tanggal: string }>();
  const existingIzinByKey = new Map<string, string>();
  for (const r of existingIzinRes.results || []) {
    const k = `${String(r.staffId)}|${String(r.tanggal)}`;
    if (!existingIzinByKey.has(k)) {
      existingIzinByKey.set(k, String(r.id));
    }
  }

  const insertIzinSql = `INSERT OR IGNORE INTO izinRequests (
    id, staffId, staffUid, nama, email, noWa, tanggal, jenisIzin, alasan,
    penggantiId, penggantiNama, tugasDilimpahkan, pernyataanDisetujui, lampiranUrl,
    status, catatanAdmin, reviewedBy, reviewedAt, createdAt, updatedAt
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '', ?, ?, 'admin', ?, ?, ?)`;

  const updateIzinSql = `UPDATE izinRequests SET
    staffUid = ?,
    nama = ?,
    email = ?,
    noWa = ?,
    jenisIzin = ?,
    alasan = ?,
    penggantiId = ?,
    penggantiNama = ?,
    tugasDilimpahkan = ?,
    status = ?,
    reviewedAt = ?,
    updatedAt = ?
  WHERE id = ?`;

  const izinStmts: DbStatement[] = [];
  for (const iz of SEED_IZIN_ENTRIES) {
    const staff = staffByKey.get(iz.staffKey);
    if (!staff) continue;
    const pengganti = resolveByName(iz.penggantiNama);
    const existingId = existingIzinByKey.get(`${staff.id}|${iz.tanggal}`);

    if (existingId) {
      izinStmts.push(
        db
          .prepare(updateIzinSql)
          .bind(
            staff.uid,
            staff.nama || iz.nama,
            iz.email || iz.staffKey,
            iz.noWa || staff.noWa || '',
            iz.jenisIzin,
            iz.alasan,
            pengganti?.id || '',
            pengganti?.nama || iz.penggantiNama,
            iz.tugasDilimpahkan,
            iz.status || 'DISETUJUI',
            iz.reviewedAt || iz.createdAt,
            nowIso,
            existingId
          )
      );
    } else {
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
            iz.noWa || staff.noWa || '',
            iz.tanggal,
            iz.jenisIzin,
            iz.alasan,
            pengganti?.id || '',
            pengganti?.nama || iz.penggantiNama,
            iz.tugasDilimpahkan,
            iz.status || 'DISETUJUI',
            iz.catatanAdmin || '',
            iz.reviewedAt || iz.createdAt,
            iz.createdAt,
            iz.createdAt
          )
      );
    }
  }

  await runInBatches(db, izinStmts, 25);

  // Upsert cutiRequests by id
  const existingCutiRes = await db
    .prepare('SELECT id FROM cutiRequests')
    .all<{ id: string }>();
  const existingCutiIds = new Set((existingCutiRes.results || []).map((r) => String(r.id)));

  const insertCutiSql = `INSERT OR IGNORE INTO cutiRequests (
    id, staffId, staffUid, nama, tanggalMulai, tanggalBerakhir, jumlahHari, jenisCuti, alasan,
    kepalaUnitId, kepalaUnitUid, kepalaUnitNama, penggantiId, penggantiNama, penggantiNiy, penggantiJabatan,
    tugasDilimpahkan, pernyataanDisetujui, statusAdmin, catatanAdmin, adminReviewedBy, adminReviewedAt,
    statusKepalaUnit, catatanKepalaUnit, kepalaUnitReviewedBy, kepalaUnitReviewedAt, statusAkhir, createdAt, updatedAt
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, '', 'admin', ?, ?, '', ?, ?, ?, ?, ?)`;

  const updateCutiSql = `UPDATE cutiRequests SET
    staffId = ?,
    staffUid = ?,
    nama = ?,
    tanggalMulai = ?,
    tanggalBerakhir = ?,
    jumlahHari = ?,
    jenisCuti = ?,
    alasan = ?,
    kepalaUnitId = ?,
    kepalaUnitUid = ?,
    kepalaUnitNama = ?,
    penggantiId = ?,
    penggantiNama = ?,
    penggantiNiy = ?,
    penggantiJabatan = ?,
    tugasDilimpahkan = ?,
    statusAdmin = ?,
    adminReviewedAt = ?,
    statusKepalaUnit = ?,
    kepalaUnitReviewedBy = ?,
    kepalaUnitReviewedAt = ?,
    statusAkhir = ?,
    updatedAt = ?
  WHERE id = ?`;

  const cutiStmts: DbStatement[] = [];
  for (const ct of SEED_CUTI_ENTRIES) {
    const staff = staffByKey.get(ct.staffKey);
    if (!staff) continue;
    const cutiId = sanitizeId(ct.id);
    const kepalaUnit = resolveByName(ct.kepalaUnitNama, ct.kepalaUnitEmail);
    const pengganti = resolveByName(ct.penggantiNama);
    const penggantiNiy = ct.penggantiNiy || pengganti?.niy || '';
    const penggantiJabatan = ct.penggantiJabatan || pengganti?.jabatan || '';
    const kepalaUnitId = kepalaUnit?.id || '';
    const kepalaUnitUid = kepalaUnit?.uid || '';
    const kepalaUnitNama = kepalaUnit?.nama || ct.kepalaUnitNama;
    const penggantiId = pengganti?.id || '';
    const penggantiNama = pengganti?.nama || ct.penggantiNama;

    if (existingCutiIds.has(cutiId)) {
      cutiStmts.push(
        db
          .prepare(updateCutiSql)
          .bind(
            staff.id,
            staff.uid,
            staff.nama || ct.nama,
            ct.tanggalMulai,
            ct.tanggalBerakhir,
            ct.jumlahHari,
            ct.jenisCuti,
            ct.alasan,
            kepalaUnitId,
            kepalaUnitUid,
            kepalaUnitNama,
            penggantiId,
            penggantiNama,
            penggantiNiy,
            penggantiJabatan,
            ct.tugasDilimpahkan,
            ct.statusAdmin || 'DISETUJUI',
            ct.adminReviewedAt || ct.createdAt,
            ct.statusKepalaUnit || 'DISETUJUI',
            kepalaUnitId,
            ct.kepalaUnitReviewedAt || ct.createdAt,
            ct.statusAkhir || 'DISETUJUI',
            nowIso,
            cutiId
          )
      );
    } else {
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
            kepalaUnitId,
            kepalaUnitUid,
            kepalaUnitNama,
            penggantiId,
            penggantiNama,
            penggantiNiy,
            penggantiJabatan,
            ct.tugasDilimpahkan,
            ct.statusAdmin || 'DISETUJUI',
            ct.adminReviewedAt || ct.createdAt,
            ct.statusKepalaUnit || 'DISETUJUI',
            kepalaUnitId,
            ct.kepalaUnitReviewedAt || ct.createdAt,
            ct.statusAkhir || 'DISETUJUI',
            ct.createdAt,
            ct.createdAt
          )
      );
    }
  }

  await runInBatches(db, cutiStmts, 25);

  await db
    .prepare(
      'INSERT OR REPLACE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)'
    )
    .bind(
      SEED_SETTING_ID,
      JSON.stringify({
        seededAt: nowIso,
        izin: izinStmts.length,
        cuti: cutiStmts.length,
        staffBackfilled: staffBackfillStmts.length,
      }),
      nowIso,
      'system_seed'
    )
    .run();

  seedDoneInMemory = true;
}
