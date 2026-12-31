import { normalizeSafeDocUrl } from './utils';

export type KontrolChecklistMode = 'boolean' | 'quantity';
export type KontrolTemplateMode = 'standard' | 'table';

export type KontrolTableColumnType =
  | 'label'
  | 'text'
  | 'checkbox'
  | 'boolean'
  | 'select'
  | 'rating'
  | 'linear'
  | 'quantity'
  | 'date'
  | 'time';

export interface KontrolTableColumn {
  id: string;
  label: string;
  type: KontrolTableColumnType;
  required?: boolean;
  positifLabel?: string;
  negatifLabel?: string;
  checkboxLabel?: string;
  checkboxOptions?: string[];
  selectOptions?: string[];
  selectMultiple?: boolean;
  minScale?: number;
  maxScale?: number;
  minLabel?: string;
  maxLabel?: string;
  maxQuantity?: number;
  satuan?: string;
  placeholder?: string;
}

export type KontrolTableCellValue = string | string[] | number | boolean | null;

export interface KontrolTableRowDef {
  id: string;
  cells: Record<string, string>;
}

export interface KontrolCustomTableDef {
  columns: KontrolTableColumn[];
  rows: KontrolTableRowDef[];
}

export const KONTROL_TABLE_COLUMN_TYPE_OPTIONS: Array<{
  value: KontrolTableColumnType;
  label: string;
  shortLabel: string;
}> = [
  { value: 'label', label: 'Teks Tetap (Diisi Admin)', shortLabel: 'Teks Tetap' },
  { value: 'text', label: 'Isian Teks (Diisi Pegawai)', shortLabel: 'Isian Teks' },
  { value: 'checkbox', label: 'Ceklist Kotak Centang (Bisa > 1)', shortLabel: 'Kotak Centang' },
  { value: 'boolean', label: 'Pilihan 2 Opsi (Ya / Tidak)', shortLabel: '2 Opsi' },
  { value: 'select', label: 'Pilihan Daftar Data (Dropdown)', shortLabel: 'Daftar Data' },
  { value: 'rating', label: 'Rating (Bintang)', shortLabel: 'Rating' },
  { value: 'linear', label: 'Skala Linear (1–5 / 1–10)', shortLabel: 'Skala Linear' },
  { value: 'quantity', label: 'Kuantitas / Angka', shortLabel: 'Angka' },
  { value: 'date', label: 'Tanggal', shortLabel: 'Tanggal' },
  { value: 'time', label: 'Jam / Waktu', shortLabel: 'Jam' },
];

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

const VALID_COLUMN_TYPES = new Set<KontrolTableColumnType>([
  'label',
  'text',
  'checkbox',
  'boolean',
  'select',
  'rating',
  'linear',
  'quantity',
  'date',
  'time',
]);

function cleanOptionList(rawList: unknown, maxItems = 100, maxLen = 150): string[] {
  if (!Array.isArray(rawList)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of rawList) {
    const val = String(item ?? '').trim().slice(0, maxLen);
    if (!val || seen.has(val)) continue;
    seen.add(val);
    out.push(val);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function getColumnCheckboxOptions(col: KontrolTableColumn): string[] {
  const fromArr = cleanOptionList(col.checkboxOptions, 50, 120);
  if (fromArr.length > 0) return fromArr;
  const single = String(col.checkboxLabel || '').trim();
  return single ? [single] : [];
}

export function getColumnSelectOptions(col: KontrolTableColumn): string[] {
  return cleanOptionList(col.selectOptions, 200, 150);
}

export function makeTableColumnId(seed?: number): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `col_${seed ?? Date.now()}_${rand}`;
}

export function makeTableRowId(seed?: number): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `row_${seed ?? Date.now()}_${rand}`;
}

export function getDefaultRequiredForColumnType(type: KontrolTableColumnType): boolean {
  if (type === 'label' || type === 'text' || type === 'date' || type === 'time') return false;
  return true;
}

export function sanitizeTableColumn(raw: Partial<KontrolTableColumn>, fallbackIdx: number): KontrolTableColumn {
  const type: KontrolTableColumnType =
    raw.type && VALID_COLUMN_TYPES.has(raw.type) ? raw.type : 'text';
  const id = String(raw.id || '').trim() || `col_${fallbackIdx + 1}`;
  const defaultLabel =
    type === 'label'
      ? `Kolom ${fallbackIdx + 1}`
      : KONTROL_TABLE_COLUMN_TYPE_OPTIONS.find((o) => o.value === type)?.shortLabel || `Kolom ${fallbackIdx + 1}`;
  const label = String(raw.label || '').trim() || defaultLabel;
  const required =
    typeof raw.required === 'boolean' ? raw.required : getDefaultRequiredForColumnType(type);

  const col: KontrolTableColumn = { id, label, type, required };
  if (type === 'boolean') {
    col.positifLabel = String(raw.positifLabel || DEFAULT_CHECKLIST_POSITIF).trim() || DEFAULT_CHECKLIST_POSITIF;
    col.negatifLabel = String(raw.negatifLabel || DEFAULT_CHECKLIST_NEGATIF).trim() || DEFAULT_CHECKLIST_NEGATIF;
  } else if (type === 'checkbox') {
    const cleanOpts = cleanOptionList(raw.checkboxOptions, 50, 120);
    const single = String(raw.checkboxLabel || '').trim();
    if (cleanOpts.length > 0) {
      col.checkboxOptions = cleanOpts;
      col.checkboxLabel = cleanOpts.length === 1 ? cleanOpts[0] : single;
    } else {
      col.checkboxLabel = single;
    }
  } else if (type === 'select') {
    col.selectOptions = cleanOptionList(raw.selectOptions, 200, 150);
    if (raw.selectMultiple) col.selectMultiple = true;
    col.placeholder = String(raw.placeholder || '').trim();
  } else if (type === 'rating') {
    const maxScale = Math.max(3, Math.min(10, Math.round(Number(raw.maxScale) || 5)));
    col.maxScale = maxScale;
  } else if (type === 'linear') {
    const minScale = raw.minScale === 0 ? 0 : 1;
    const maxScale = Math.max(minScale + 1, Math.min(10, Math.round(Number(raw.maxScale) || 5)));
    col.minScale = minScale;
    col.maxScale = maxScale;
    col.minLabel = String(raw.minLabel || '').trim();
    col.maxLabel = String(raw.maxLabel || '').trim();
  } else if (type === 'quantity') {
    const maxQuantity = Math.max(0, Math.min(100000, Math.round(Number(raw.maxQuantity) || 0)));
    col.maxQuantity = maxQuantity;
    col.satuan = String(raw.satuan || '').trim();
  } else if (type === 'text') {
    col.placeholder = String(raw.placeholder || '').trim();
  }
  return col;
}

export function createDefaultKontrolTable(): KontrolCustomTableDef {
  const c1 = makeTableColumnId(1);
  const c2 = makeTableColumnId(2);
  const c3 = makeTableColumnId(3);
  return {
    columns: [
      { id: c1, label: 'Kegiatan / Uraian', type: 'label', required: false },
      { id: c2, label: 'Ceklist', type: 'checkbox', required: true, checkboxLabel: 'Selesai' },
      { id: c3, label: 'Keterangan', type: 'text', required: false, placeholder: 'Isi keterangan...' },
    ],
    rows: [
      { id: makeTableRowId(1), cells: { [c1]: '' } },
      { id: makeTableRowId(2), cells: { [c1]: '' } },
    ],
  };
}

export function serializeKontrolTable(table: KontrolCustomTableDef): string[] {
  const cleanCols = (table.columns || []).map((c, idx) => sanitizeTableColumn(c, idx));
  if (cleanCols.length === 0) return [];
  const rows = (table.rows || []).map((r, idx) => {
    const cleanCells: Record<string, string> = {};
    for (const col of cleanCols) {
      const val = String(r.cells?.[col.id] ?? '').trim();
      if (val) cleanCells[col.id] = val.slice(0, 500);
    }
    return {
      id: String(r.id || '').trim() || `row_${idx + 1}`,
      cells: cleanCells,
    };
  });
  if (rows.length === 0) return [];

  return rows.map((row, idx) =>
    JSON.stringify({
      __kk: 2,
      rowId: row.id,
      ...(idx === 0 ? { columns: cleanCols } : {}),
      cells: row.cells,
    })
  );
}

export function serializeTableRowResponse(cells: Record<string, KontrolTableCellValue>): string {
  const clean: Record<string, KontrolTableCellValue> = {};
  for (const [k, v] of Object.entries(cells || {})) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      clean[k] = v.map((item) => String(item ?? '').trim().slice(0, 150)).filter(Boolean);
    } else if (typeof v === 'string') {
      clean[k] = v.slice(0, 500);
    } else {
      clean[k] = v;
    }
  }
  return JSON.stringify({ __kk_res: 1, cells: clean });
}

export function parseTableRowResponse(raw: string | undefined): Record<string, KontrolTableCellValue> {
  const str = String(raw || '').trim();
  if (!str || !str.startsWith('{')) return {};
  try {
    const obj = JSON.parse(str) as Record<string, unknown>;
    if (obj && typeof obj === 'object' && obj.__kk_res === 1 && obj.cells && typeof obj.cells === 'object') {
      return { ...(obj.cells as Record<string, KontrolTableCellValue>) };
    }
  } catch {
    // ignore malformed row response
  }
  return {};
}

export function formatColumnRuleSummary(col: KontrolTableColumn): string {
  switch (col.type) {
    case 'label':
      return 'Teks tetap (Admin)';
    case 'text':
      return 'Isian teks';
    case 'checkbox': {
      const opts = getColumnCheckboxOptions(col);
      if (opts.length > 1) {
        return `Kotak centang (${opts.length} pilihan)`;
      }
      return opts[0] ? `Centang (${opts[0]})` : 'Kotak centang';
    }
    case 'boolean':
      return `${col.positifLabel || DEFAULT_CHECKLIST_POSITIF} | ${col.negatifLabel || DEFAULT_CHECKLIST_NEGATIF}`;
    case 'select': {
      const opts = getColumnSelectOptions(col);
      if (col.selectMultiple) {
        return opts.length > 0 ? `Daftar data (${opts.length} pilihan, bisa > 1)` : 'Pilihan daftar data (bisa > 1)';
      }
      return opts.length > 0 ? `Daftar data (${opts.length} pilihan)` : 'Pilihan daftar data';
    }
    case 'rating':
      return `Rating 1–${col.maxScale || 5} bintang`;
    case 'linear': {
      const min = col.minScale ?? 1;
      const max = col.maxScale ?? 5;
      const lbl = col.minLabel || col.maxLabel ? ` (${col.minLabel || min} .. ${col.maxLabel || max})` : '';
      return `Skala ${min}–${max}${lbl}`;
    }
    case 'quantity':
      return col.maxQuantity && col.maxQuantity > 0
        ? `Maks ${col.maxQuantity}${col.satuan ? ` ${col.satuan}` : ''}`
        : `Angka${col.satuan ? ` (${col.satuan})` : ''}`;
    case 'date':
      return 'Tanggal';
    case 'time':
      return 'Jam';
    default:
      return '';
  }
}

export function formatTableCellSummary(
  col: KontrolTableColumn,
  rawVal: KontrolTableCellValue,
  adminPresetText = ''
): string {
  if (col.type === 'label') {
    return String(adminPresetText || '').trim() || '-';
  }
  if (col.type === 'checkbox') {
    if (Array.isArray(rawVal)) {
      const picked = rawVal.map((x) => String(x || '').trim()).filter(Boolean);
      return picked.length > 0 ? picked.map((x) => `✓ ${x}`).join(', ') : 'Belum dicentang';
    }
    if (rawVal === true) {
      const opts = getColumnCheckboxOptions(col);
      return opts[0] ? `✓ ${opts[0]}` : '✓ Tercentang';
    }
    return 'Belum dicentang';
  }
  if (col.type === 'boolean') {
    if (rawVal === true) return col.positifLabel || DEFAULT_CHECKLIST_POSITIF;
    if (rawVal === false) return col.negatifLabel || DEFAULT_CHECKLIST_NEGATIF;
    return '-';
  }
  if (col.type === 'rating') {
    const n = Number(rawVal);
    if (!Number.isFinite(n) || n <= 0) return '-';
    return `${n}/${col.maxScale || 5} Bintang`;
  }
  if (col.type === 'linear') {
    if (rawVal === null || rawVal === undefined || rawVal === '') return '-';
    const n = Number(rawVal);
    if (!Number.isFinite(n)) return '-';
    return `${n} / ${col.maxScale ?? 5}`;
  }
  if (col.type === 'quantity') {
    if (rawVal === null || rawVal === undefined || rawVal === '') return '-';
    const n = Number(rawVal);
    if (!Number.isFinite(n)) return '-';
    const maxQ = Number(col.maxQuantity || 0);
    const unit = col.satuan ? ` ${col.satuan}` : '';
    return maxQ > 0 ? `${n}/${maxQ}${unit}` : `${n}${unit}`;
  }
  if (col.type === 'select') {
    if (Array.isArray(rawVal)) {
      const picked = rawVal.map((x) => String(x || '').trim()).filter(Boolean);
      return picked.length > 0 ? picked.join(', ') : '-';
    }
    return String(rawVal ?? '').trim() || '-';
  }
  const s = String(rawVal ?? '').trim();
  return s || '-';
}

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
      if (obj && typeof obj === 'object' && obj.__kk === 2) {
        const cells = (obj.cells && typeof obj.cells === 'object' ? obj.cells : {}) as Record<string, unknown>;
        const firstNonEmpty = Object.values(cells)
          .map((v) => String(v || '').trim())
          .find(Boolean);
        return {
          mode: 'boolean',
          kegiatan: firstNonEmpty || 'Baris Tabel Kontrol Kerja',
          positifLabel: DEFAULT_CHECKLIST_POSITIF,
          negatifLabel: DEFAULT_CHECKLIST_NEGATIF,
          maxQuantity: 0,
          satuan: '',
          linkUrl: '',
          subItems: [],
        };
      }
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

export function parseKontrolTemplateChecklist(checklist: string[]): {
  templateMode: KontrolTemplateMode;
  table: KontrolCustomTableDef | null;
  standardItems: ParsedKontrolChecklistItem[];
} {
  const list = Array.isArray(checklist) ? checklist : [];
  if (list.length > 0 && String(list[0] || '').trim().startsWith('{')) {
    try {
      const firstObj = JSON.parse(String(list[0]).trim()) as Record<string, unknown>;
      if (firstObj && typeof firstObj === 'object' && firstObj.__kk === 2) {
        const rawCols = Array.isArray(firstObj.columns)
          ? (firstObj.columns as Partial<KontrolTableColumn>[])
          : [];
        const columns =
          rawCols.length > 0
            ? rawCols.map((c, idx) => sanitizeTableColumn(c, idx))
            : createDefaultKontrolTable().columns;
        const rows: KontrolTableRowDef[] = list.map((raw, rIdx) => {
          const fallbackId = `row_${rIdx + 1}`;
          try {
            const o = JSON.parse(String(raw || '').trim()) as Record<string, unknown>;
            if (o && typeof o === 'object' && o.__kk === 2) {
              const cellsOut: Record<string, string> = {};
              const rawCells = (o.cells && typeof o.cells === 'object' ? o.cells : {}) as Record<string, unknown>;
              for (const [k, v] of Object.entries(rawCells)) {
                cellsOut[k] = String(v ?? '');
              }
              return {
                id: String(o.rowId || '').trim() || fallbackId,
                cells: cellsOut,
              };
            }
          } catch {
            // fallback empty row
          }
          return { id: fallbackId, cells: {} };
        });
        return {
          templateMode: 'table',
          table: { columns, rows },
          standardItems: [],
        };
      }
    } catch {
      // fall back to standard mode
    }
  }
  return {
    templateMode: 'standard',
    table: null,
    standardItems: list.map(parseKontrolChecklistItem),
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
  rawItemValues?: Array<number | null>,
  rawItemNotes?: string[]
): {
  checkedItems: boolean[];
  itemValues: Array<number | null>;
  totalItems: number;
  completedItems: number;
  persentase: number;
  allDone: boolean;
} {
  const parsedTpl = parseKontrolTemplateChecklist(checklist);
  if (parsedTpl.templateMode === 'table' && parsedTpl.table) {
    const { columns, rows } = parsedTpl.table;
    const totalItems = rows.length;
    const inputCols = columns.filter((c) => c.type !== 'label');
    const requiredCols = inputCols.filter((c) => c.required !== false);
    const activeCols = requiredCols.length > 0 ? requiredCols : inputCols;

    const checkedItems: boolean[] = [];
    const itemValues: Array<number | null> = [];
    let ratioSum = 0;

    for (let i = 0; i < totalItems; i += 1) {
      const cells = parseTableRowResponse(Array.isArray(rawItemNotes) ? rawItemNotes[i] : '');
      if (activeCols.length === 0) {
        const isChecked = Boolean(Array.isArray(rawChecked) ? rawChecked[i] : false);
        checkedItems.push(isChecked);
        itemValues.push(null);
        ratioSum += isChecked ? 1 : 0;
        continue;
      }
      let rowRatioSum = 0;
      for (const col of activeCols) {
        const val = cells[col.id];
        if (col.type === 'checkbox') {
          const isChecked =
            val === true || (Array.isArray(val) && val.map((x) => String(x || '').trim()).filter(Boolean).length > 0);
          rowRatioSum += isChecked ? 1 : 0;
        } else if (col.type === 'boolean') {
          rowRatioSum += val === true ? 1 : 0;
        } else if (col.type === 'rating') {
          const maxScale = col.maxScale || 5;
          const n = val !== null && val !== undefined && val !== '' ? Number(val) : NaN;
          rowRatioSum += Number.isFinite(n) && n >= 1 && n <= maxScale ? 1 : 0;
        } else if (col.type === 'linear') {
          const minScale = col.minScale ?? 1;
          const maxScale = col.maxScale ?? 5;
          const n = val !== null && val !== undefined && val !== '' ? Number(val) : NaN;
          rowRatioSum += Number.isFinite(n) && n >= minScale && n <= maxScale ? 1 : 0;
        } else if (col.type === 'quantity') {
          const maxQ = Number(col.maxQuantity || 0);
          const n = val !== null && val !== undefined && val !== '' ? Number(val) : NaN;
          if (!Number.isFinite(n) || n < 0) {
            rowRatioSum += 0;
          } else if (maxQ > 0) {
            rowRatioSum += Math.min(1, n / maxQ);
          } else {
            rowRatioSum += 1;
          }
        } else if (col.type === 'select') {
          const hasPick = Array.isArray(val)
            ? val.map((x) => String(x || '').trim()).filter(Boolean).length > 0
            : String(val ?? '').trim() !== '';
          rowRatioSum += hasPick ? 1 : 0;
        } else {
          rowRatioSum += String(val ?? '').trim() !== '' ? 1 : 0;
        }
      }
      const rowRatio = rowRatioSum / activeCols.length;
      const isRowDone = rowRatio >= 1;
      checkedItems.push(isRowDone);
      itemValues.push(Math.round(rowRatio * 100));
      ratioSum += rowRatio;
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

export function parseKpiIdsValue(raw: unknown): string[] {
  const str = String(raw || '').trim();
  if (!str) return [];
  if (str.startsWith('[')) {
    try {
      const arr = JSON.parse(str);
      if (Array.isArray(arr)) {
        return Array.from(new Set(arr.map((x) => String(x || '').trim()).filter(Boolean)));
      }
    } catch {
      // fall through to single ID
    }
  }
  return [str];
}

export function serializeKpiIdsValue(ids: string[]): string {
  const unique = Array.from(new Set((ids || []).map((x) => String(x || '').trim()).filter(Boolean)));
  if (unique.length === 0) return '';
  if (unique.length === 1) return unique[0];
  return JSON.stringify(unique);
}

export function getTemplateKpiIds(tpl?: { kpiId?: string; kpiIds?: string[] } | null): string[] {
  if (!tpl) return [];
  const fromArr = Array.isArray(tpl.kpiIds)
    ? tpl.kpiIds.map((x) => String(x || '').trim()).filter(Boolean)
    : [];
  const fromSingle = parseKpiIdsValue(tpl.kpiId);
  return Array.from(new Set([...fromArr, ...fromSingle]));
}

