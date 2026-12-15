import { normalizeSafeDocUrl } from './utils';

export type KontrolChecklistMode = 'boolean' | 'quantity';

export interface KontrolSubItem {
  label: string;
  linkUrl?: string;
}

export interface ParsedKontrolChecklistItem {
  mode: KontrolChecklistMode;
  kegiatan: string;
  positifLabel: string;
  negatifLabel: string;
  maxQuantity: number;
  satuan: string;
  linkUrl: string;
  subItems: KontrolSubItem[];
}

export const DEFAULT_CHECKLIST_POSITIF = 'Terlaksana';
export const DEFAULT_CHECKLIST_NEGATIF = 'Tidak Terlaksana';

const OPTION_SPLIT_SEP = ' :: ';
const QTY_PREFIX = 'QTY:';

function normalizeSubItems(rawList: unknown): KontrolSubItem[] {
  if (!Array.isArray(rawList)) return [];
  const out: KontrolSubItem[] = [];
  for (const entry of rawList) {
    if (typeof entry === 'string') {
      const label = entry.trim();
      if (label) out.push({ label, linkUrl: '' });
    } else if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>;
      const label = String(obj.label || obj.nama || '').trim();
      const rawLink = String(obj.linkUrl || '').trim();
      const linkUrl = rawLink ? normalizeSafeDocUrl(rawLink) : '';
      if (label) {
        out.push({ label, linkUrl });
      }
    }
  }
  return out;
}

export function extractInlineHttpUrl(text: string): string {
  const m = String(text || '').match(/https?:\/\/[^\s)]+/i);
  if (!m) return '';
  return normalizeSafeDocUrl(m[0]);
}

export function parseKontrolChecklistItem(raw: string): ParsedKontrolChecklistItem {
  const str = String(raw || '').trim();
  if (!str) {
    return {
      mode: 'boolean',
      kegiatan: '',
      positifLabel: DEFAULT_CHECKLIST_POSITIF,
      negatifLabel: DEFAULT_CHECKLIST_NEGATIF,
      maxQuantity: 0,
      satuan: '',
      linkUrl: '',
      subItems: [],
    };
  }

  if (str.startsWith('{')) {
    try {
      const obj = JSON.parse(str) as Record<string, unknown>;
      if (obj && typeof obj === 'object' && obj.__kk === 1) {
        const mode: KontrolChecklistMode = obj.mode === 'quantity' ? 'quantity' : 'boolean';
        const kegiatan = String(obj.kegiatan || '').trim();
        const maxQuantity =
          mode === 'quantity'
            ? Math.max(1, Math.min(100000, Math.round(Number(obj.maxQuantity) || 1)))
            : 0;
        const rawLink = String(obj.linkUrl || '').trim();
        return {
          mode,
          kegiatan,
          positifLabel: String(obj.positifLabel || DEFAULT_CHECKLIST_POSITIF).trim() || DEFAULT_CHECKLIST_POSITIF,
          negatifLabel: String(obj.negatifLabel || DEFAULT_CHECKLIST_NEGATIF).trim() || DEFAULT_CHECKLIST_NEGATIF,
          maxQuantity,
          satuan: mode === 'quantity' ? String(obj.satuan || '').trim() : '',
          linkUrl: rawLink ? normalizeSafeDocUrl(rawLink) : '',
          subItems: normalizeSubItems(obj.subItems),
        };
      }
    } catch {
      // fall through to legacy string parser
    }
  }

  const sepIdx = str.indexOf(OPTION_SPLIT_SEP);
  if (sepIdx !== -1) {
    const kegiatan = str.slice(0, sepIdx).trim();
    const optsPart = str.slice(sepIdx + OPTION_SPLIT_SEP.length).trim();
    if (optsPart.toUpperCase().startsWith(QTY_PREFIX)) {
      const qtyBody = optsPart.slice(QTY_PREFIX.length).trim();
      const [maxRaw, ...unitParts] = qtyBody.split('|');
      const maxQuantity = Math.max(1, Math.min(100000, Math.round(Number(maxRaw) || 1)));
      const satuan = unitParts.join('|').trim();
      return {
        mode: 'quantity',
        kegiatan,
        positifLabel: DEFAULT_CHECKLIST_POSITIF,
        negatifLabel: DEFAULT_CHECKLIST_NEGATIF,
        maxQuantity,
        satuan,
        linkUrl: '',
        subItems: [],
      };
    }
    const parts = optsPart
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      mode: 'boolean',
      kegiatan,
      positifLabel: parts[0] || DEFAULT_CHECKLIST_POSITIF,
      negatifLabel: parts[1] || DEFAULT_CHECKLIST_NEGATIF,
      maxQuantity: 0,
      satuan: '',
      linkUrl: '',
      subItems: [],
    };
  }
  return {
    mode: 'boolean',
    kegiatan: str,
    positifLabel: DEFAULT_CHECKLIST_POSITIF,
    negatifLabel: DEFAULT_CHECKLIST_NEGATIF,
    maxQuantity: 0,
    satuan: '',
    linkUrl: '',
    subItems: [],
  };
}

export function serializeKontrolChecklistItem(item: {
  mode?: KontrolChecklistMode;
  kegiatan: string;
  positifLabel?: string;
  negatifLabel?: string;
  maxQuantity?: number;
  satuan?: string;
  linkUrl?: string;
  subItems?: KontrolSubItem[];
}): string {
  const kegiatan = String(item.kegiatan || '').trim();
  if (!kegiatan) return '';
  const cleanSubItems = normalizeSubItems(item.subItems);
  const cleanLinkUrl = item.linkUrl ? normalizeSafeDocUrl(item.linkUrl) : '';

  if (cleanSubItems.length > 0 || cleanLinkUrl) {
    const mode: KontrolChecklistMode = item.mode === 'quantity' ? 'quantity' : 'boolean';
    return JSON.stringify({
      __kk: 1,
      mode,
      kegiatan,
      positifLabel:
        String(item.positifLabel || DEFAULT_CHECKLIST_POSITIF)
          .replace(/\|/g, '/')
          .trim() || DEFAULT_CHECKLIST_POSITIF,
      negatifLabel:
        String(item.negatifLabel || DEFAULT_CHECKLIST_NEGATIF)
          .replace(/\|/g, '/')
          .trim() || DEFAULT_CHECKLIST_NEGATIF,
      maxQuantity:
        mode === 'quantity'
          ? Math.max(1, Math.min(100000, Math.round(Number(item.maxQuantity) || 1)))
          : 0,
      satuan: mode === 'quantity' ? String(item.satuan || '').trim() : '',
      linkUrl: cleanLinkUrl,
      subItems: cleanSubItems,
    });
  }

  const kegiatanLegacy = kegiatan.replace(/\s*::\s*/g, ' ').trim();
  if (item.mode === 'quantity') {
    const maxQty = Math.max(1, Math.min(100000, Math.round(Number(item.maxQuantity) || 1)));
    const satuan = String(item.satuan || '')
      .replace(/\|/g, '/')
      .replace(/\s*::\s*/g, ' ')
      .trim();
    return `${kegiatanLegacy}${OPTION_SPLIT_SEP}${QTY_PREFIX}${maxQty}${satuan ? `|${satuan}` : ''}`;
  }
  const pos =
    String(item.positifLabel || DEFAULT_CHECKLIST_POSITIF)
      .replace(/\|/g, '/')
      .trim() || DEFAULT_CHECKLIST_POSITIF;
  const neg =
    String(item.negatifLabel || DEFAULT_CHECKLIST_NEGATIF)
      .replace(/\|/g, '/')
      .trim() || DEFAULT_CHECKLIST_NEGATIF;
  if (pos === DEFAULT_CHECKLIST_POSITIF && neg === DEFAULT_CHECKLIST_NEGATIF) {
    return kegiatanLegacy;
  }
  return `${kegiatanLegacy}${OPTION_SPLIT_SEP}${pos} | ${neg}`;
}

export function computeKontrolCompletion(
  checklist: string[],
  rawChecked: boolean[],
  rawItemValues?: Array<number | null>
): {
  checkedItems: boolean[];
  itemValues: Array<number | null>;
  totalItems: number;
  completedItems: number;
  persentase: number;
  allDone: boolean;
} {
  const totalItems = checklist.length;
  const checkedItems: boolean[] = [];
  const itemValues: Array<number | null> = [];
  let ratioSum = 0;

  for (let i = 0; i < checklist.length; i += 1) {
    const parsed = parseKontrolChecklistItem(checklist[i]);
    if (parsed.mode === 'quantity') {
      const rawVal = Array.isArray(rawItemValues) ? rawItemValues[i] : null;
      const numericVal =
        rawVal !== null && rawVal !== undefined && Number.isFinite(Number(rawVal))
          ? Math.max(0, Math.min(parsed.maxQuantity, Math.round(Number(rawVal))))
          : 0;
      const ratio = parsed.maxQuantity > 0 ? Math.min(1, numericVal / parsed.maxQuantity) : 0;
      const isFull = numericVal >= parsed.maxQuantity;
      checkedItems.push(isFull);
      itemValues.push(numericVal);
      ratioSum += ratio;
    } else {
      const isChecked = Boolean(Array.isArray(rawChecked) ? rawChecked[i] : false);
      checkedItems.push(isChecked);
      itemValues.push(null);
      ratioSum += isChecked ? 1 : 0;
    }
  }

  const completedItems = checkedItems.filter(Boolean).length;
  const persentase = totalItems > 0 ? Math.round((ratioSum / totalItems) * 100) : 0;
  const allDone = totalItems > 0 && completedItems === totalItems;

  return {
    checkedItems,
    itemValues,
    totalItems,
    completedItems,
    persentase,
    allDone,
  };
}
