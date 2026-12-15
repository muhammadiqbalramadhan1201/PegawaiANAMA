import type { DbAdapter } from './db';
import { sendWebPushToStaffIds, type VapidEnv } from './webPush';
import type {
  DayKey,
  NotificationCategoryKey,
  NotificationCategoryRule,
  NotificationControlSettings,
  ScheduledNotificationItem,
} from '../types/app';
import { generateId, sanitizeId } from '../lib/utils';

export const ALL_DAY_KEYS: DayKey[] = [
  'senin',
  'selasa',
  'rabu',
  'kamis',
  'jumat',
  'sabtu',
  'minggu',
];

function makeDefaultCategory(
  key: NotificationCategoryKey,
  label: string,
  description: string,
  overrides: Partial<NotificationCategoryRule> = {}
): NotificationCategoryRule {
  return {
    key,
    label,
    description,
    enabled: true,
    showInAppBanner: true,
    sendPush: true,
    timingMode: 'LANGSUNG',
    scheduleTime: '07:00',
    daysBefore: [],
    activeStartTime: '00:00',
    activeEndTime: '23:59',
    ...overrides,
  };
}

export const DEFAULT_NOTIFICATION_CONTROLS: NotificationControlSettings = {
  id: 'notification_controls',
  masterEnabled: true,
  globalActiveStartTime: '00:00',
  globalActiveEndTime: '23:59',
  globalActiveDays: [...ALL_DAY_KEYS],
  absensiReminderCheckInTime: '06:50',
  absensiReminderCheckOutTime: '15:05',
  categories: {
    slip_gaji: makeDefaultCategory(
      'slip_gaji',
      'Slip Gaji & TTD Mukafaah',
      'Notifikasi saat slip gaji dipublikasikan dan pengingat TTD slip gaji.'
    ),
    berita_acara: makeDefaultCategory(
      'berita_acara',
      'Berita Acara & TTD Dokumen',
      'Notifikasi saat Berita Acara resmi diterbitkan dan menunggu tanda tangan.'
    ),
    kegiatan: makeDefaultCategory(
      'kegiatan',
      'Kegiatan Pegawai',
      'Notifikasi kegiatan baru/diperbarui serta pengingat jadwal kegiatan.',
      { daysBefore: [1, 0], scheduleTime: '07:00' }
    ),
    tanggal_penting: makeDefaultCategory(
      'tanggal_penting',
      'Tanggal Penting & Agenda',
      'Notifikasi agenda baru maupun pengingat H-berapa sebelum tanggal penting.',
      { daysBefore: [1, 0], scheduleTime: '07:00' }
    ),
    pengumuman: makeDefaultCategory(
      'pengumuman',
      'Pengumuman Resmi',
      'Siaran pengumuman dari Administrator untuk pegawai.'
    ),
    izin_cuti: makeDefaultCategory(
      'izin_cuti',
      'Izin, Cuti & Pelimpahan Tugas',
      'Notifikasi persetujuan/penolakan izin & cuti serta pelimpahan tugas ke pengganti.'
    ),
    izin_keluar: makeDefaultCategory(
      'izin_keluar',
      "Izin Keluar Ma'had",
      "Notifikasi laporan izin keluar Ma'had pegawai yang dikirim khusus ke daftar pegawai penerima terpilih.",
      { recipientStaffIds: [] }
    ),
    periode_kinerja: makeDefaultCategory(
      'periode_kinerja',
      'Periode Kinerja & Rapot',
      'Notifikasi pembukaan periode pengisian kinerja dan finalisasi rapot kinerja.'
    ),
    tugas_kinerja: makeDefaultCategory(
      'tugas_kinerja',
      'Tugas KPI, Proker, LPJ & Kontrol Kerja',
      'Notifikasi penugasan, penilaian KPI, dan status review Proker/LPJ.'
    ),
    pengingat_absensi: makeDefaultCategory(
      'pengingat_absensi',
      'Pengingat Presensi Harian',
      'Pengingat jam check-in dan check-out di dashboard pegawai maupun push terjadwal.',
      {
        enabled: false,
        showInAppBanner: true,
        sendPush: false,
        timingMode: 'TERJADWAL',
        scheduleTime: '06:50',
      }
    ),
  },
};

function safeJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeHhmm(val: unknown, fallback: string): string {
  const s = String(val || '').trim();
  return /^\d{2}:\d{2}$/.test(s) ? s : fallback;
}

export function mergeNotificationControls(raw: Partial<NotificationControlSettings> | null | undefined): NotificationControlSettings {
  const mergedCategories = { ...DEFAULT_NOTIFICATION_CONTROLS.categories };
  const rawCats = raw?.categories || ({} as Record<string, Partial<NotificationCategoryRule>>);
  for (const key of Object.keys(DEFAULT_NOTIFICATION_CONTROLS.categories) as NotificationCategoryKey[]) {
    const def = DEFAULT_NOTIFICATION_CONTROLS.categories[key];
    const inc = rawCats[key] || {};
    mergedCategories[key] = {
      ...def,
      enabled: typeof inc.enabled === 'boolean' ? inc.enabled : def.enabled,
      showInAppBanner: typeof inc.showInAppBanner === 'boolean' ? inc.showInAppBanner : def.showInAppBanner,
      sendPush: typeof inc.sendPush === 'boolean' ? inc.sendPush : def.sendPush,
      timingMode: inc.timingMode === 'TERJADWAL' ? 'TERJADWAL' : inc.timingMode === 'LANGSUNG' ? 'LANGSUNG' : def.timingMode,
      scheduleTime: normalizeHhmm(inc.scheduleTime, def.scheduleTime),
      daysBefore: Array.isArray(inc.daysBefore)
        ? Array.from(new Set(inc.daysBefore.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 30))).sort((a, b) => b - a)
        : def.daysBefore,
      activeStartTime: normalizeHhmm(inc.activeStartTime, def.activeStartTime),
      activeEndTime: normalizeHhmm(inc.activeEndTime, def.activeEndTime),
      ...(key === 'izin_keluar' || Array.isArray(inc.recipientStaffIds)
        ? {
            recipientStaffIds: Array.isArray(inc.recipientStaffIds)
              ? Array.from(new Set(inc.recipientStaffIds.map((id) => sanitizeId(String(id))).filter(Boolean)))
              : def.recipientStaffIds || [],
          }
        : {}),
    };
  }

  const activeDays = Array.isArray(raw?.globalActiveDays)
    ? raw.globalActiveDays.filter((d): d is DayKey => ALL_DAY_KEYS.includes(d))
    : DEFAULT_NOTIFICATION_CONTROLS.globalActiveDays;

  return {
    id: 'notification_controls',
    masterEnabled: typeof raw?.masterEnabled === 'boolean' ? raw.masterEnabled : DEFAULT_NOTIFICATION_CONTROLS.masterEnabled,
    globalActiveStartTime: normalizeHhmm(raw?.globalActiveStartTime, DEFAULT_NOTIFICATION_CONTROLS.globalActiveStartTime),
    globalActiveEndTime: normalizeHhmm(raw?.globalActiveEndTime, DEFAULT_NOTIFICATION_CONTROLS.globalActiveEndTime),
    globalActiveDays: activeDays.length > 0 ? activeDays : [...ALL_DAY_KEYS],
    absensiReminderCheckInTime: normalizeHhmm(raw?.absensiReminderCheckInTime, DEFAULT_NOTIFICATION_CONTROLS.absensiReminderCheckInTime),
    absensiReminderCheckOutTime: normalizeHhmm(raw?.absensiReminderCheckOutTime, DEFAULT_NOTIFICATION_CONTROLS.absensiReminderCheckOutTime),
    categories: mergedCategories,
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : undefined,
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : undefined,
  };
}

export async function getNotificationControls(db: DbAdapter): Promise<NotificationControlSettings> {
  const row = await db
    .prepare('SELECT dataJson, updatedAt, updatedBy FROM settings WHERE id = ? LIMIT 1')
    .bind('notification_controls')
    .first<{ dataJson: string; updatedAt?: string; updatedBy?: string }>();
  if (!row) return DEFAULT_NOTIFICATION_CONTROLS;
  const parsed = safeJson<Partial<NotificationControlSettings>>(row.dataJson, {});
  return mergeNotificationControls({
    ...parsed,
    updatedAt: row.updatedAt || parsed.updatedAt,
    updatedBy: row.updatedBy || parsed.updatedBy,
  });
}

export function jakartaDateTimeToUtcIso(isoDate: string, hhmm: string): string {
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : getJakartaNowClock().isoDate;
  const cleanTime = normalizeHhmm(hhmm, '07:00');
  const dt = new Date(`${cleanDate}T${cleanTime}:00+07:00`);
  if (Number.isNaN(dt.getTime())) return new Date().toISOString();
  return dt.toISOString();
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getJakartaNowClock() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hourStr = map.hour === '24' ? '00' : map.hour;
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jakarta', weekday: 'short' }).format(now);
  const dayMap: Record<string, DayKey> = {
    Mon: 'senin',
    Tue: 'selasa',
    Wed: 'rabu',
    Thu: 'kamis',
    Fri: 'jumat',
    Sat: 'sabtu',
    Sun: 'minggu',
  };
  return {
    isoNow: now.toISOString(),
    isoDate: `${map.year}-${map.month}-${map.day}`,
    hhmm: `${hourStr}:${map.minute}`,
    dayKey: dayMap[wd] || 'senin',
  };
}

export function isRuleWithinActiveWindow(
  settings: NotificationControlSettings,
  rule: NotificationCategoryRule,
  nowClock = getJakartaNowClock()
): boolean {
  if (!settings.masterEnabled || !rule.enabled) return false;
  if (settings.globalActiveDays.length > 0 && !settings.globalActiveDays.includes(nowClock.dayKey)) {
    return false;
  }
  const checkWindow = (start: string, end: string) => {
    if (start === '00:00' && end === '23:59') return true;
    if (start <= end) return nowClock.hhmm >= start && nowClock.hhmm <= end;
    return nowClock.hhmm >= start || nowClock.hhmm <= end;
  };
  if (!checkWindow(settings.globalActiveStartTime, settings.globalActiveEndTime)) return false;
  if (!checkWindow(rule.activeStartTime, rule.activeEndTime)) return false;
  return true;
}

export async function dispatchNotificationEvent(
  db: DbAdapter,
  env: VapidEnv,
  params: {
    category: NotificationCategoryKey;
    staffIds: string[];
    title: string;
    message: string;
    type?: string;
    targetMenu: string;
    tag: string;
    eventDate?: string; // YYYY-MM-DD for H-minus scheduled reminders (kegiatan / tanggal_penting)
    skipImmediateWhenScheduled?: boolean;
    createdBy?: string;
  }
): Promise<void> {
  const uniqueStaffIds = Array.from(
    new Set(params.staffIds.map((id) => sanitizeId(String(id))).filter(Boolean))
  ).slice(0, 250);
  if (uniqueStaffIds.length === 0) return;

  const controls = await getNotificationControls(db);
  const rule = controls.categories[params.category];
  if (!controls.masterEnabled || !rule || !rule.enabled) return;

  const now = getJakartaNowClock();
  const cleanTitle = params.title.slice(0, 120);
  const cleanMsg = params.message.slice(0, 400);
  const cleanType = params.type || 'INFO';

  // Handle scheduled mode or future event reminders
  if (params.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(params.eventDate) && rule.daysBefore.length > 0) {
    // Replace any existing PENDING auto-reminders for this exact source tag base
    await db
      .prepare("DELETE FROM scheduledNotifications WHERE sourceTag LIKE ? AND status = 'PENDING'")
      .bind(`${params.tag}:h%`)
      .run();

    for (const hDays of rule.daysBefore) {
      const remindDate = addDaysIso(params.eventDate, -hDays);
      const schedUtc = jakartaDateTimeToUtcIso(remindDate, rule.scheduleTime);
      // Only queue future reminders (or today if scheduleTime hasn't passed yet)
      if (schedUtc > now.isoNow) {
        const prefix = hDays === 0 ? 'Hari Ini' : `H-${hDays}`;
        await db
          .prepare(
            `INSERT INTO scheduledNotifications (
              id, category, title, message, targetMenu, targetStaffIdsJson,
              scheduledDate, scheduledTime, scheduledAtUtc, sendPush, showInApp,
              sourceTag, status, sentAt, createdBy, createdAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', '', ?, ?)`
          )
          .bind(
            generateId('snotif'),
            params.category,
            `[${prefix}] ${cleanTitle}`.slice(0, 120),
            cleanMsg,
            params.targetMenu,
            JSON.stringify(uniqueStaffIds),
            remindDate,
            rule.scheduleTime,
            schedUtc,
            rule.sendPush ? 1 : 0,
            rule.showInAppBanner ? 1 : 0,
            `${params.tag}:h${hDays}`,
            params.createdBy || 'system',
            now.isoNow
          )
          .run();
      }
    }
  }

  // If category timingMode is TERJADWAL and no immediate send desired, queue for next rule.scheduleTime
  if (rule.timingMode === 'TERJADWAL') {
    const targetDate = now.hhmm <= rule.scheduleTime ? now.isoDate : addDaysIso(now.isoDate, 1);
    const schedUtc = jakartaDateTimeToUtcIso(targetDate, rule.scheduleTime);
    await db
      .prepare(
        `INSERT INTO scheduledNotifications (
          id, category, title, message, targetMenu, targetStaffIdsJson,
          scheduledDate, scheduledTime, scheduledAtUtc, sendPush, showInApp,
          sourceTag, status, sentAt, createdBy, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', '', ?, ?)`
      )
      .bind(
        generateId('snotif'),
        params.category,
        cleanTitle,
        cleanMsg,
        params.targetMenu,
        JSON.stringify(uniqueStaffIds),
        targetDate,
        rule.scheduleTime,
        schedUtc,
        rule.sendPush ? 1 : 0,
        rule.showInAppBanner ? 1 : 0,
        `${params.tag}:queued`,
        params.createdBy || 'system',
        now.isoNow
      )
      .run();
    return;
  }

  // Immediate delivery
  if (rule.showInAppBanner) {
    const stmts = uniqueStaffIds.map((sid) =>
      db
        .prepare(
          'INSERT INTO kinerjaNotifications (id, staffId, title, message, type, targetMenu, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
        )
        .bind(generateId('knotif'), sid, cleanTitle, cleanMsg, cleanType, params.targetMenu, now.isoNow)
    );
    if (stmts.length > 0) await db.batch(stmts);
  }

  if (rule.sendPush && isRuleWithinActiveWindow(controls, rule, now)) {
    await sendWebPushToStaffIds(db, env, uniqueStaffIds, {
      title: cleanTitle,
      body: cleanMsg,
      tag: params.tag,
      menu: params.targetMenu,
    }).catch(() => {});
  }
}

let lastProcessedAtMs = 0;

export async function processDueScheduledNotifications(
  db: DbAdapter,
  env: VapidEnv,
  force = false
): Promise<{ processed: number; sentPushCount: number }> {
  const nowMs = Date.now();
  if (!force && nowMs - lastProcessedAtMs < 45_000) {
    return { processed: 0, sentPushCount: 0 };
  }
  lastProcessedAtMs = nowMs;

  const controls = await getNotificationControls(db);
  if (!controls.masterEnabled) {
    return { processed: 0, sentPushCount: 0 };
  }

  const now = getJakartaNowClock();
  const dueRes = await db
    .prepare("SELECT * FROM scheduledNotifications WHERE status = 'PENDING' AND scheduledAtUtc <= ? ORDER BY scheduledAtUtc ASC LIMIT 30")
    .bind(now.isoNow)
    .all<Record<string, unknown>>();

  if (dueRes.results.length === 0) {
    return { processed: 0, sentPushCount: 0 };
  }

  let processed = 0;
  let sentPushCount = 0;

  for (const row of dueRes.results) {
    const id = String(row.id);
    // Optimistically claim row
    const claim = await db
      .prepare("UPDATE scheduledNotifications SET status = 'SENT', sentAt = ? WHERE id = ? AND status = 'PENDING'")
      .bind(now.isoNow, id)
      .run();
    if (!claim.meta?.changes) continue;

    processed++;
    const categoryKey = String(row.category || 'pengumuman') as NotificationCategoryKey;
    const rule = controls.categories[categoryKey];
    if (rule && !rule.enabled) continue;

    let targetIds = safeJson<string[]>(row.targetStaffIdsJson, []);
    if (targetIds.length === 0) {
      const allActive = await db
        .prepare("SELECT id FROM staff WHERE statusPegawai = 'Aktif' AND statusAkun = 'Aktif'")
        .all<{ id: string }>();
      targetIds = allActive.results.map((r) => String(r.id));
    }
    targetIds = Array.from(new Set(targetIds.map((s) => sanitizeId(String(s))).filter(Boolean))).slice(0, 250);
    if (targetIds.length === 0) continue;

    const title = String(row.title || 'Pemberitahuan').slice(0, 120);
    const message = String(row.message || '').slice(0, 400);
    const targetMenu = String(row.targetMenu || 'dashboard');
    const showInApp = Boolean(row.showInApp) && (rule ? rule.showInAppBanner : true);
    const sendPush = Boolean(row.sendPush) && (rule ? rule.sendPush : true);

    if (showInApp) {
      const stmts = targetIds.map((sid) =>
        db
          .prepare(
            'INSERT INTO kinerjaNotifications (id, staffId, title, message, type, targetMenu, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
          )
          .bind(generateId('knotif'), sid, title, message, 'INFO', targetMenu, now.isoNow)
      );
      if (stmts.length > 0) await db.batch(stmts);
    }

    if (sendPush) {
      const pushRes = await sendWebPushToStaffIds(db, env, targetIds, {
        title,
        body: message,
        tag: String(row.sourceTag || `sched-${id}`),
        menu: targetMenu,
      }).catch(() => ({ sent: 0 }));
      sentPushCount += Number(pushRes.sent || 0);
    }
  }

  return { processed, sentPushCount };
}

export function mapScheduledNotificationRow(row: Record<string, unknown>): ScheduledNotificationItem {
  return {
    id: String(row.id),
    category: String(row.category || 'pengumuman'),
    title: String(row.title || ''),
    message: String(row.message || ''),
    targetMenu: String(row.targetMenu || 'dashboard'),
    targetStaffIds: safeJson<string[]>(row.targetStaffIdsJson, []),
    scheduledDate: String(row.scheduledDate || ''),
    scheduledTime: String(row.scheduledTime || '07:00'),
    scheduledAtUtc: String(row.scheduledAtUtc || ''),
    sendPush: Boolean(row.sendPush),
    showInApp: Boolean(row.showInApp),
    sourceTag: String(row.sourceTag || ''),
    status: (row.status as ScheduledNotificationItem['status']) || 'PENDING',
    sentAt: String(row.sentAt || ''),
    createdBy: String(row.createdBy || ''),
    createdAt: String(row.createdAt || ''),
  };
}
