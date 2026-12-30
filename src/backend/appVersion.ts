import fs from 'fs';
import path from 'path';

function findLatestMtimeMs(targetPath: string): number {
  let latest = 0;
  try {
    const stat = fs.statSync(targetPath);
    if (stat.isFile()) return stat.mtimeMs;
    if (!stat.isDirectory()) return 0;
    for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) {
        continue;
      }
      const fullPath = path.join(targetPath, entry.name);
      if (entry.isDirectory()) {
        const sub = findLatestMtimeMs(fullPath);
        if (sub > latest) latest = sub;
      } else if (entry.isFile()) {
        const fileMtime = fs.statSync(fullPath).mtimeMs;
        if (fileMtime > latest) latest = fileMtime;
      }
    }
  } catch {
    return 0;
  }
  return latest;
}

function formatWibVersion(mtimeMs: number): string {
  const d = new Date(mtimeMs > 0 ? mtimeMs : Date.now());
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  return `${pick('year')}.${pick('month')}.${pick('day')}.${pick('hour')}${pick('minute')}`;
}

let cachedVersion: string | null = null;

export function getAutoAppVersion(): string {
  if (cachedVersion) return cachedVersion;
  try {
    const root = process.cwd();
    const srcLatest = findLatestMtimeMs(path.resolve(root, 'src'));
    const pkgLatest = findLatestMtimeMs(path.resolve(root, 'package.json'));
    const maxMs = Math.max(srcLatest, pkgLatest);
    cachedVersion = formatWibVersion(maxMs);
  } catch {
    cachedVersion = formatWibVersion(Date.now());
  }
  return cachedVersion;
}
