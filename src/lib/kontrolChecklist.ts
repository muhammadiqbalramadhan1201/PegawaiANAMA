export interface ParsedKontrolChecklistItem {
  kegiatan: string;
  positifLabel: string;
  negatifLabel: string;
}

export const DEFAULT_CHECKLIST_POSITIF = 'Terlaksana';
export const DEFAULT_CHECKLIST_NEGATIF = 'Tidak Terlaksana';

const OPTION_SPLIT_SEP = ' :: ';

export function parseKontrolChecklistItem(raw: string): ParsedKontrolChecklistItem {
  const str = String(raw || '').trim();
  if (!str) {
    return {
      kegiatan: '',
      positifLabel: DEFAULT_CHECKLIST_POSITIF,
      negatifLabel: DEFAULT_CHECKLIST_NEGATIF,
    };
  }
  const sepIdx = str.indexOf(OPTION_SPLIT_SEP);
  if (sepIdx !== -1) {
    const kegiatan = str.slice(0, sepIdx).trim();
    const optsPart = str.slice(sepIdx + OPTION_SPLIT_SEP.length).trim();
    const parts = optsPart
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      kegiatan,
      positifLabel: parts[0] || DEFAULT_CHECKLIST_POSITIF,
      negatifLabel: parts[1] || DEFAULT_CHECKLIST_NEGATIF,
    };
  }
  return {
    kegiatan: str,
    positifLabel: DEFAULT_CHECKLIST_POSITIF,
    negatifLabel: DEFAULT_CHECKLIST_NEGATIF,
  };
}

export function serializeKontrolChecklistItem(item: {
  kegiatan: string;
  positifLabel?: string;
  negatifLabel?: string;
}): string {
  const kegiatan = String(item.kegiatan || '').replace(/\s*::\s*/g, ' ').trim();
  if (!kegiatan) return '';
  const pos =
    String(item.positifLabel || DEFAULT_CHECKLIST_POSITIF)
      .replace(/\|/g, '/')
      .trim() || DEFAULT_CHECKLIST_POSITIF;
  const neg =
    String(item.negatifLabel || DEFAULT_CHECKLIST_NEGATIF)
      .replace(/\|/g, '/')
      .trim() || DEFAULT_CHECKLIST_NEGATIF;
  if (pos === DEFAULT_CHECKLIST_POSITIF && neg === DEFAULT_CHECKLIST_NEGATIF) {
    return kegiatan;
  }
  return `${kegiatan}${OPTION_SPLIT_SEP}${pos} | ${neg}`;
}
