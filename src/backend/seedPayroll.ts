import type { DbAdapter, DbStatement } from './db';
import { sanitizeId } from '../lib/utils';
import { SEED_PAYROLL_ENTRIES, SEED_SIGNATURE_ENTRIES, SEED_STAFF_ENTRIES } from './payrollSeedData';

const SEED_SETTING_ID = '_payroll_csv_seed_v1';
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

export async function ensureInitialPayrollSeed(db: DbAdapter): Promise<void> {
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
    .prepare('SELECT id, uid, username, namaLengkap, email, noRekening, namaBank FROM staff')
    .all<{
      id: string;
      uid: string;
      username: string;
      namaLengkap: string;
      email: string;
      noRekening: string;
      namaBank: string;
    }>();

  const existingStaff = existingStaffRes.results || [];
  const nowIso = new Date().toISOString();

  interface ResolvedStaff {
    id: string;
    uid: string;
    nama: string;
    email: string;
    noRekening: string;
    namaBank: string;
  }

  const staffByKey = new Map<string, ResolvedStaff>();
  const staffInsertStatements: DbStatement[] = [];

  const insertStaffSql = `INSERT OR IGNORE INTO staff (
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
    '', '', '', ?, ?, ?,
    'Aktif', 'Aktif', 'Pegawai', ?, 1,
    '', '', '',
    '', '', '', '',
    '{}', ?, ?, '', 12,
    ?, ?, ?,
    ?, ?, ?, ?,
    '[]', ?, ?, 'system_seed', 'system_seed'
  )`;

  for (const s of SEED_STAFF_ENTRIES) {
    const keyLower = s.key.toLowerCase();
    const aliasNorms = new Set([normalizeNameForMatch(s.namaLengkap), ...s.aliases.map(normalizeNameForMatch)]);

    const matched = existingStaff.find((row) => {
      const u = String(row.username || '').trim().toLowerCase();
      const em = String(row.email || '').trim().toLowerCase();
      const nm = normalizeNameForMatch(String(row.namaLengkap || ''));
      if (u === keyLower) return true;
      if (em === keyLower || em.startsWith(`${keyLower}@`)) return true;
      return nm.length > 0 && aliasNorms.has(nm);
    });

    if (matched) {
      staffByKey.set(s.key, {
        id: String(matched.id),
        uid: String(matched.uid || matched.id),
        nama: String(matched.namaLengkap || s.namaLengkap),
        email: String(matched.email || s.key),
        noRekening: String(matched.noRekening || s.noRekening),
        namaBank: String(matched.namaBank || s.namaBank),
      });
    } else {
      const seedId = sanitizeId(`stf_seed_${s.key}`);
      staffByKey.set(s.key, {
        id: seedId,
        uid: seedId,
        nama: s.namaLengkap,
        email: s.key,
        noRekening: s.noRekening,
        namaBank: s.namaBank,
      });

      staffInsertStatements.push(
        db
          .prepare(insertStaffSql)
          .bind(
            seedId,
            seedId,
            s.key,
            s.namaLengkap,
            s.key,
            s.pendidikanTerakhir,
            s.jabatan,
            s.jenisPegawai,
            s.isKepalaUnit,
            s.noRekening,
            s.namaBank,
            s.gajiPokokDefault,
            s.tunjanganPendidikanDefault,
            s.tunjanganJabatanDefault,
            s.tarifKehadiranDefault,
            s.tarifFreelanceDefault,
            s.tarifLemburDefault,
            s.fasilitasNonTunaiDefault,
            nowIso,
            nowIso
          )
      );
    }
  }

  await runInBatches(db, staffInsertStatements, 25);

  const insertPayrollSql = `INSERT OR IGNORE INTO payroll (
    id, staffId, staffUid, nama, email, pendidikan, jabatan, bulan, tahun, tahunAjaran, periodeLabel,
    waktuKerja, jumlahHadir, jumlahTepatWaktu, gajiPokok, tarifKehadiran, tunjanganKehadiran,
    tunjanganPendidikan, tunjanganJabatan, tarifFreelance, jumlahFreelance, pengajarFreelance,
    kasbon, fasilitasNonTunai, tarifLembur, jumlahLembur, lembur, totalMukafaah,
    noRekening, namaBank, statusPayroll, publishedAt, isSigned, signedAt, signatureId,
    createdAt, updatedAt, createdBy, updatedBy
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'system_seed', 'system_seed')`;

  const payrollStatements: DbStatement[] = [];
  for (const p of SEED_PAYROLL_ENTRIES) {
    const staff = staffByKey.get(p.staffKey);
    if (!staff) continue;
    const payrollId = sanitizeId(`${staff.id}_${p.tahun}_${p.bulan}`);
    const signatureId = p.isSigned ? payrollId : '';

    payrollStatements.push(
      db
        .prepare(insertPayrollSql)
        .bind(
          payrollId,
          staff.id,
          staff.uid,
          p.nama,
          staff.email,
          p.pendidikan,
          p.jabatan,
          p.bulan,
          p.tahun,
          p.tahunAjaran,
          p.periodeLabel,
          p.waktuKerja,
          p.jumlahHadir,
          p.jumlahTepatWaktu,
          p.gajiPokok,
          p.tarifKehadiran,
          p.tunjanganKehadiran,
          p.tunjanganPendidikan,
          p.tunjanganJabatan,
          p.tarifFreelance,
          p.jumlahFreelance,
          p.pengajarFreelance,
          p.kasbon,
          p.fasilitasNonTunai,
          p.tarifLembur,
          p.jumlahLembur,
          p.lembur,
          p.totalMukafaah,
          p.noRekening,
          p.namaBank,
          p.statusPayroll,
          p.publishedAt,
          p.isSigned,
          p.signedAt,
          signatureId,
          p.createdAt,
          p.createdAt
        )
    );
  }

  await runInBatches(db, payrollStatements, 25);

  const insertSigSql = `INSERT OR IGNORE INTO payrollSignatures (
    id, payrollId, staffId, staffUid, nama, periodeLabel, tahunAjaran, totalMukafaah,
    signatureDataUrl, signatureStoragePath, pernyataan, signedAt, createdAt
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`;

  const syncPayrollSigSql = `UPDATE payroll SET isSigned = 1, signedAt = ?, signatureId = ? WHERE id = ? AND isSigned = 0`;

  const sigStatements: DbStatement[] = [];
  for (const sig of SEED_SIGNATURE_ENTRIES) {
    const staff = staffByKey.get(sig.staffKey);
    if (!staff) continue;
    const payrollId = sanitizeId(`${staff.id}_${sig.tahun}_${sig.bulan}`);

    sigStatements.push(
      db
        .prepare(insertSigSql)
        .bind(
          payrollId,
          payrollId,
          staff.id,
          staff.uid,
          staff.nama,
          sig.periodeLabel,
          sig.tahunAjaran,
          sig.totalMukafaah,
          sig.signatureDataUrl,
          sig.pernyataan,
          sig.signedAt,
          sig.createdAt
        ),
      db.prepare(syncPayrollSigSql).bind(sig.signedAt, payrollId, payrollId)
    );
  }

  await runInBatches(db, sigStatements, 10);

  await db
    .prepare(
      'INSERT OR IGNORE INTO settings (id, dataJson, updatedAt, updatedBy) VALUES (?, ?, ?, ?)'
    )
    .bind(
      SEED_SETTING_ID,
      JSON.stringify({
        seededAt: nowIso,
        staff: staffInsertStatements.length,
        payroll: payrollStatements.length,
        signatures: SEED_SIGNATURE_ENTRIES.length,
      }),
      nowIso,
      'system_seed'
    )
    .run();

  seedDoneInMemory = true;
}
