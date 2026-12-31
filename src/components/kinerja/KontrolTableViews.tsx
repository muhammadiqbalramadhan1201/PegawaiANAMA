import React, { useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_CHECKLIST_NEGATIF,
  DEFAULT_CHECKLIST_POSITIF,
  formatColumnRuleSummary,
  getColumnCheckboxOptions,
  getColumnSelectOptions,
  getDefaultRequiredForColumnType,
  KONTROL_TABLE_COLUMN_TYPE_OPTIONS,
  type KontrolCustomTableDef,
  type KontrolTableCellValue,
  type KontrolTableColumn,
  type KontrolTableColumnType,
  type KontrolTableRowDef,
  makeTableColumnId,
  makeTableRowId,
} from '../../lib/kontrolChecklist';
import { formatTanggalID } from '../../lib/utils';

function getExcelColumnLetter(idx: number): string {
  let n = idx;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

interface KontrolTableBuilderProps {
  columns: KontrolTableColumn[];
  rows: KontrolTableRowDef[];
  staffOptions?: string[];
  onChange: (nextColumns: KontrolTableColumn[], nextRows: KontrolTableRowDef[]) => void;
}

export const KontrolTableBuilder: React.FC<KontrolTableBuilderProps> = ({
  columns,
  rows,
  staffOptions = [],
  onChange,
}) => {
  const cellInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [bulkSelectColId, setBulkSelectColId] = useState<string | null>(null);
  const [bulkSelectText, setBulkSelectText] = useState('');

  const addColumn = () => {
    const newId = makeTableColumnId(columns.length + 1);
    const nextCol: KontrolTableColumn = {
      id: newId,
      label: `Kolom ${columns.length + 1}`,
      type: 'text',
      required: false,
      placeholder: '',
    };
    onChange([...columns, nextCol], rows);
  };

  const removeColumn = (colIdx: number) => {
    if (columns.length <= 1) return;
    const removedId = columns[colIdx].id;
    const nextCols = columns.filter((_, i) => i !== colIdx);
    const nextRows = rows.map((r) => {
      const nextCells = { ...r.cells };
      delete nextCells[removedId];
      return { ...r, cells: nextCells };
    });
    onChange(nextCols, nextRows);
  };

  const moveColumn = (colIdx: number, dir: -1 | 1) => {
    const targetIdx = colIdx + dir;
    if (targetIdx < 0 || targetIdx >= columns.length) return;
    const nextCols = [...columns];
    const [moved] = nextCols.splice(colIdx, 1);
    nextCols.splice(targetIdx, 0, moved);
    onChange(nextCols, rows);
  };

  const updateColumn = (colIdx: number, patch: Partial<KontrolTableColumn>) => {
    const nextCols = [...columns];
    const prev = nextCols[colIdx];
    const nextType = patch.type ?? prev.type;
    const updated: KontrolTableColumn = {
      ...prev,
      ...patch,
    };
    if (patch.type && patch.type !== prev.type) {
      updated.required = getDefaultRequiredForColumnType(nextType);
      if (nextType === 'boolean') {
        updated.positifLabel = updated.positifLabel || DEFAULT_CHECKLIST_POSITIF;
        updated.negatifLabel = updated.negatifLabel || DEFAULT_CHECKLIST_NEGATIF;
      } else if (nextType === 'checkbox') {
        updated.checkboxOptions =
          updated.checkboxOptions && updated.checkboxOptions.length > 0
            ? updated.checkboxOptions
            : [updated.checkboxLabel || ''];
      } else if (nextType === 'select') {
        updated.selectOptions =
          updated.selectOptions && updated.selectOptions.length > 0
            ? updated.selectOptions
            : ['', ''];
      } else if (nextType === 'rating') {
        updated.maxScale = updated.maxScale || 5;
      } else if (nextType === 'linear') {
        updated.minScale = updated.minScale === 0 ? 0 : 1;
        updated.maxScale = updated.maxScale && updated.maxScale >= 2 ? updated.maxScale : 5;
      } else if (nextType === 'quantity') {
        updated.maxQuantity = updated.maxQuantity ?? 0;
      }
    }
    nextCols[colIdx] = updated;
    onChange(nextCols, rows);
  };

  const addRowAt = (insertIdx: number, focusFirstLabel = true) => {
    const newRow: KontrolTableRowDef = {
      id: makeTableRowId(rows.length + 1),
      cells: {},
    };
    const nextRows = [...rows];
    nextRows.splice(insertIdx, 0, newRow);
    onChange(columns, nextRows);
    if (focusFirstLabel) {
      const firstLabelCol = columns.find((c) => c.type === 'label') || columns[0];
      if (firstLabelCol) {
        setTimeout(() => {
          cellInputRefs.current[`${newRow.id}_${firstLabelCol.id}`]?.focus();
        }, 30);
      }
    }
  };

  const duplicateRow = (rowIdx: number) => {
    const src = rows[rowIdx];
    const newRow: KontrolTableRowDef = {
      id: makeTableRowId(rows.length + 1),
      cells: { ...src.cells },
    };
    const nextRows = [...rows];
    nextRows.splice(rowIdx + 1, 0, newRow);
    onChange(columns, nextRows);
  };

  const removeRow = (rowIdx: number) => {
    if (rows.length <= 1) return;
    onChange(
      columns,
      rows.filter((_, i) => i !== rowIdx)
    );
  };

  const updateCell = (rowIdx: number, colId: string, val: string) => {
    const nextRows = [...rows];
    nextRows[rowIdx] = {
      ...nextRows[rowIdx],
      cells: {
        ...nextRows[rowIdx].cells,
        [colId]: val,
      },
    };
    onChange(columns, nextRows);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={addColumn}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[11px] hover:bg-emerald-100"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Kolom
          </button>
          <button
            type="button"
            onClick={() => addRowAt(0)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[#374151] font-bold text-[11px] hover:bg-slate-100"
          >
            <Plus className="w-3.5 h-3.5" />
            Sisipkan Baris di Awal
          </button>
          <button
            type="button"
            onClick={() => addRowAt(rows.length)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-[#093275] font-bold text-[11px] hover:bg-blue-100"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Baris
          </button>
        </div>
        <span className="text-[10px] font-semibold text-[#6B7280] tabular-nums">
          {columns.length} kolom · {rows.length} baris
        </span>
      </div>

      <div className="border border-slate-300 rounded-xl overflow-x-auto bg-white shadow-xs">
        <table className="w-full border-collapse text-xs text-left">
          <thead>
            <tr className="bg-[#093275] text-white align-top">
              <th className="py-2 px-2 w-11 min-w-[44px] text-center border border-[#1E4B94] bg-[#062152] sticky left-0 z-10">
                <div className="text-[11px] font-bold">No</div>
                <div className="text-[9px] font-normal text-blue-200 mt-0.5">Auto</div>
              </th>
              {columns.map((col, cIdx) => {
                const letter = getExcelColumnLetter(cIdx);
                return (
                  <th
                    key={col.id}
                    className="p-2 min-w-[195px] border border-[#1E4B94] bg-[#093275] font-normal align-top"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="px-1.5 py-0.5 rounded bg-white/15 text-blue-100 text-[10px] font-bold font-mono-tabular">
                          Kolom {letter}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={cIdx === 0}
                            onClick={() => moveColumn(cIdx, -1)}
                            className="p-0.5 rounded hover:bg-white/15 disabled:opacity-30"
                            title="Geser kolom ke kiri"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={cIdx === columns.length - 1}
                            onClick={() => moveColumn(cIdx, 1)}
                            className="p-0.5 rounded hover:bg-white/15 disabled:opacity-30"
                            title="Geser kolom ke kanan"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={columns.length <= 1}
                            onClick={() => removeColumn(cIdx)}
                            className="p-0.5 rounded text-rose-200 hover:bg-rose-500/30 disabled:opacity-30"
                            title="Hapus kolom ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={col.label}
                        onChange={(e) => updateColumn(cIdx, { label: e.target.value })}
                        placeholder={`Judul Kolom ${letter}`}
                        className="w-full px-2 py-1 rounded-md bg-white text-[#1F2937] text-[11px] font-bold border border-blue-200"
                      />

                      <select
                        value={col.type}
                        onChange={(e) =>
                          updateColumn(cIdx, { type: e.target.value as KontrolTableColumnType })
                        }
                        className="w-full px-2 py-1 rounded-md bg-blue-950/60 text-white text-[10px] font-semibold border border-blue-400/50"
                      >
                        {KONTROL_TABLE_COLUMN_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value} className="text-[#1F2937] bg-white">
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      {/* Type-specific compact column settings */}
                      {col.type === 'text' && (
                        <input
                          type="text"
                          value={col.placeholder || ''}
                          onChange={(e) => updateColumn(cIdx, { placeholder: e.target.value })}
                          placeholder="Placeholder isian (opsional)"
                          className="w-full px-2 py-1 rounded bg-white/95 text-[#1F2937] text-[10px] border border-blue-200"
                        />
                      )}

                      {col.type === 'checkbox' && (() => {
                        const cbOpts =
                          col.checkboxOptions && col.checkboxOptions.length > 0
                            ? col.checkboxOptions
                            : [col.checkboxLabel || ''];
                        const setCbOpts = (nextOpts: string[]) => {
                          const normalized = nextOpts.length > 0 ? nextOpts : [''];
                          updateColumn(cIdx, {
                            checkboxOptions: normalized,
                            checkboxLabel: normalized.length === 1 ? normalized[0] : col.checkboxLabel,
                          });
                        };
                        return (
                          <div className="space-y-1 bg-white/10 rounded p-1.5 text-[10px]">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-blue-100 font-semibold">
                                Kotak Centang ({cbOpts.length})
                              </span>
                              <button
                                type="button"
                                onClick={() => setCbOpts([...cbOpts, ''])}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/80 hover:bg-emerald-500 text-white font-bold"
                                title="Tambah kotak centang lagi di kolom ini"
                              >
                                <Plus className="w-2.5 h-2.5" />
                                Pilihan
                              </button>
                            </div>
                            <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                              {cbOpts.map((opt, oIdx) => (
                                <div key={oIdx} className="flex items-center gap-1">
                                  <input
                                    type="text"
                                    value={opt}
                                    onChange={(e) => {
                                      const next = [...cbOpts];
                                      next[oIdx] = e.target.value;
                                      setCbOpts(next);
                                    }}
                                    placeholder={
                                      cbOpts.length === 1
                                        ? 'Label centang (mis. Selesai)'
                                        : `Centang ${oIdx + 1}...`
                                    }
                                    className="flex-1 min-w-0 px-1.5 py-1 rounded bg-white text-[#1F2937] text-[10px]"
                                  />
                                  {cbOpts.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => setCbOpts(cbOpts.filter((_, i) => i !== oIdx))}
                                      className="p-0.5 rounded text-rose-200 hover:bg-rose-500/30 shrink-0"
                                      title="Hapus pilihan centang ini"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}

                      {col.type === 'select' && (() => {
                        const selOpts =
                          col.selectOptions && col.selectOptions.length > 0 ? col.selectOptions : [''];
                        const isBulkOpen = bulkSelectColId === col.id;
                        return (
                          <div className="space-y-1 bg-white/10 rounded p-1.5 text-[10px]">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="text-blue-100 font-semibold">
                                Daftar Data ({selOpts.filter((s) => s.trim()).length})
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => updateColumn(cIdx, { selectOptions: [...selOpts, ''] })}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/80 hover:bg-emerald-500 text-white font-bold"
                                  title="Tambah item daftar data"
                                >
                                  <Plus className="w-2.5 h-2.5" />
                                  Data
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isBulkOpen) {
                                      setBulkSelectColId(null);
                                    } else {
                                      setBulkSelectText(selOpts.filter((s) => s.trim()).join('\n'));
                                      setBulkSelectColId(col.id);
                                    }
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-white/20 hover:bg-white/30 text-white font-semibold"
                                  title="Paste banyak item sekaligus (1 baris = 1 pilihan)"
                                >
                                  {isBulkOpen ? 'Tutup' : 'Banyak'}
                                </button>
                                {staffOptions.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const existing = selOpts.map((s) => s.trim()).filter(Boolean);
                                      const merged = Array.from(new Set([...existing, ...staffOptions]));
                                      updateColumn(cIdx, { selectOptions: merged });
                                    }}
                                    className="px-1.5 py-0.5 rounded bg-amber-400/90 hover:bg-amber-400 text-[#1F2937] font-bold"
                                    title="Tambahkan seluruh nama pegawai ke daftar pilihan"
                                  >
                                    +Pegawai
                                  </button>
                                )}
                              </div>
                            </div>
                            {isBulkOpen ? (
                              <div className="space-y-1">
                                <textarea
                                  rows={4}
                                  value={bulkSelectText}
                                  onChange={(e) => setBulkSelectText(e.target.value)}
                                  placeholder={'Tulis 1 pilihan per baris\nContoh:\nKelas 7A\nKelas 7B\nLab Komputer'}
                                  className="w-full px-1.5 py-1 rounded bg-white text-[#1F2937] text-[10px]"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const parsed = Array.from(
                                      new Set(
                                        bulkSelectText
                                          .split(/\r?\n/)
                                          .map((s) => s.trim())
                                          .filter(Boolean)
                                      )
                                    );
                                    updateColumn(cIdx, {
                                      selectOptions: parsed.length > 0 ? parsed : [''],
                                    });
                                    setBulkSelectColId(null);
                                  }}
                                  className="w-full py-1 rounded bg-emerald-500 hover:bg-emerald-600 text-white font-bold"
                                >
                                  Terapkan Daftar ({bulkSelectText.split(/\r?\n/).filter((s) => s.trim()).length} item)
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                                {selOpts.map((opt, oIdx) => (
                                  <div key={oIdx} className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      value={opt}
                                      onChange={(e) => {
                                        const next = [...selOpts];
                                        next[oIdx] = e.target.value;
                                        updateColumn(cIdx, { selectOptions: next });
                                      }}
                                      placeholder={`Data ${oIdx + 1}...`}
                                      className="flex-1 min-w-0 px-1.5 py-1 rounded bg-white text-[#1F2937] text-[10px]"
                                    />
                                    {selOpts.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateColumn(cIdx, {
                                            selectOptions: selOpts.filter((_, i) => i !== oIdx),
                                          })
                                        }
                                        className="p-0.5 rounded text-rose-200 hover:bg-rose-500/30 shrink-0"
                                        title="Hapus item daftar ini"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                            <label className="inline-flex items-center gap-1.5 text-[10px] text-blue-100 cursor-pointer pt-0.5 border-t border-white/15 w-full">
                              <input
                                type="checkbox"
                                checked={Boolean(col.selectMultiple)}
                                onChange={(e) => updateColumn(cIdx, { selectMultiple: e.target.checked })}
                                className="accent-emerald-400"
                              />
                              <span>Boleh pilih lebih dari 1</span>
                            </label>
                          </div>
                        );
                      })()}

                      {col.type === 'boolean' && (
                        <div className="grid grid-cols-2 gap-1">
                          <input
                            type="text"
                            value={col.positifLabel || ''}
                            onChange={(e) => updateColumn(cIdx, { positifLabel: e.target.value })}
                            placeholder="Positif"
                            className="px-1.5 py-1 rounded bg-emerald-50 text-emerald-900 text-[10px] font-semibold text-center"
                          />
                          <input
                            type="text"
                            value={col.negatifLabel || ''}
                            onChange={(e) => updateColumn(cIdx, { negatifLabel: e.target.value })}
                            placeholder="Negatif"
                            className="px-1.5 py-1 rounded bg-rose-50 text-rose-900 text-[10px] font-semibold text-center"
                          />
                        </div>
                      )}

                      {col.type === 'rating' && (
                        <div className="flex items-center gap-1.5 bg-white/10 rounded px-2 py-1 text-[10px]">
                          <span className="text-blue-100 shrink-0">Maks Bintang:</span>
                          <select
                            value={col.maxScale || 5}
                            onChange={(e) => updateColumn(cIdx, { maxScale: Number(e.target.value) })}
                            className="w-full px-1.5 py-0.5 rounded bg-white text-[#1F2937] font-bold text-[10px]"
                          >
                            {[3, 4, 5, 6, 7, 10].map((n) => (
                              <option key={n} value={n}>
                                {n} Bintang
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {col.type === 'linear' && (
                        <div className="space-y-1 bg-white/10 rounded p-1.5 text-[10px]">
                          <div className="flex items-center gap-1">
                            <select
                              value={col.minScale === 0 ? 0 : 1}
                              onChange={(e) => updateColumn(cIdx, { minScale: Number(e.target.value) })}
                              className="w-1/2 px-1 py-0.5 rounded bg-white text-[#1F2937] font-bold"
                            >
                              <option value={0}>Mulai 0</option>
                              <option value={1}>Mulai 1</option>
                            </select>
                            <span className="text-blue-100">s/d</span>
                            <select
                              value={col.maxScale || 5}
                              onChange={(e) => updateColumn(cIdx, { maxScale: Number(e.target.value) })}
                              className="w-1/2 px-1 py-0.5 rounded bg-white text-[#1F2937] font-bold"
                            >
                              {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                                <option key={n} value={n}>
                                  {n}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            <input
                              type="text"
                              value={col.minLabel || ''}
                              onChange={(e) => updateColumn(cIdx, { minLabel: e.target.value })}
                              placeholder="Label Min"
                              className="px-1.5 py-0.5 rounded bg-white text-[#1F2937]"
                            />
                            <input
                              type="text"
                              value={col.maxLabel || ''}
                              onChange={(e) => updateColumn(cIdx, { maxLabel: e.target.value })}
                              placeholder="Label Maks"
                              className="px-1.5 py-0.5 rounded bg-white text-[#1F2937]"
                            />
                          </div>
                        </div>
                      )}

                      {col.type === 'quantity' && (
                        <div className="grid grid-cols-2 gap-1">
                          <input
                            type="number"
                            min={0}
                            max={100000}
                            value={col.maxQuantity ?? 0}
                            onChange={(e) =>
                              updateColumn(cIdx, {
                                maxQuantity: Math.max(0, Math.min(100000, Math.round(Number(e.target.value) || 0))),
                              })
                            }
                            placeholder="Maks (0=bebas)"
                            title="Target maksimal (isi 0 jika angka bebas tanpa batas atas)"
                            className="px-1.5 py-1 rounded bg-white text-[#1F2937] text-[10px] font-bold"
                          />
                          <input
                            type="text"
                            value={col.satuan || ''}
                            onChange={(e) => updateColumn(cIdx, { satuan: e.target.value })}
                            placeholder="Satuan (santri)"
                            className="px-1.5 py-1 rounded bg-white text-[#1F2937] text-[10px]"
                          />
                        </div>
                      )}

                      {col.type !== 'label' ? (
                        <label className="inline-flex items-center gap-1.5 text-[10px] text-blue-100 cursor-pointer pt-0.5">
                          <input
                            type="checkbox"
                            checked={col.required !== false}
                            onChange={(e) => updateColumn(cIdx, { required: e.target.checked })}
                            className="accent-emerald-400"
                          />
                          <span>Wajib diisi pegawai</span>
                        </label>
                      ) : (
                        <span className="inline-block text-[10px] text-blue-200 italic">
                          Admin mengisi teks di sel bawah
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}
              <th className="py-2 px-2 w-24 min-w-[96px] text-center border border-[#1E4B94] bg-[#062152]">
                <span className="text-[11px] font-bold">Aksi Baris</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rIdx) => (
              <tr
                key={row.id}
                className={`${rIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50'} hover:bg-blue-50/30 align-middle`}
              >
                <td className="py-2 px-2 text-center font-mono-tabular font-bold text-[#4B5563] border border-slate-300 bg-slate-100 sticky left-0 z-10">
                  {rIdx + 1}
                </td>
                {columns.map((col, cIdx) => (
                  <td key={col.id} className="p-1.5 border border-slate-300">
                    {col.type === 'label' ? (
                      <input
                        ref={(el) => {
                          cellInputRefs.current[`${row.id}_${col.id}`] = el;
                        }}
                        type="text"
                        value={row.cells[col.id] || ''}
                        onChange={(e) => updateCell(rIdx, col.id, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addRowAt(rIdx + 1);
                          }
                        }}
                        placeholder={`Isi ${col.label} baris ${rIdx + 1}...`}
                        className="w-full px-2 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium focus:border-[#093275] outline-none"
                      />
                    ) : col.type === 'checkbox' ? (() => {
                      const cbOpts = getColumnCheckboxOptions(col);
                      const labels = cbOpts.length > 0 ? cbOpts : ['Kotak centang'];
                      return (
                        <div className="px-2 py-1.5 rounded-md border border-dashed border-slate-300 bg-slate-50/80 flex flex-wrap items-center justify-center gap-1.5 text-[10px] text-[#4B5563]">
                          {labels.map((lbl, lIdx) => (
                            <span key={lIdx} className="inline-flex items-center gap-1 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                              <span className="w-3.5 h-3.5 rounded border-2 border-[#093275] bg-white inline-block shrink-0" />
                              <span className="truncate max-w-[110px]">{lbl}</span>
                            </span>
                          ))}
                        </div>
                      );
                    })() : col.type === 'select' ? (() => {
                      const selOpts = getColumnSelectOptions(col);
                      return (
                        <div className="px-2 py-1.5 rounded-md border border-dashed border-slate-300 bg-slate-50/80 flex items-center justify-between gap-1 text-[10px] text-[#4B5563]">
                          <span className="truncate font-medium">
                            {selOpts.length > 0
                              ? `Pilih${col.selectMultiple ? ' >1' : ''} (${selOpts.length}): ${selOpts.slice(0, 2).join(', ')}${selOpts.length > 2 ? '...' : ''}`
                              : col.selectMultiple
                              ? '-- Pilih >1 Daftar Data --'
                              : '-- Pilih Daftar Data --'}
                          </span>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </div>
                      );
                    })() : col.type === 'boolean' ? (
                      <div className="px-2 py-1 rounded-md border border-dashed border-slate-300 bg-slate-50/80 flex items-center justify-center gap-1 text-[10px] font-semibold">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {col.positifLabel || DEFAULT_CHECKLIST_POSITIF}
                        </span>
                        <span className="text-slate-400">|</span>
                        <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                          {col.negatifLabel || DEFAULT_CHECKLIST_NEGATIF}
                        </span>
                      </div>
                    ) : col.type === 'rating' ? (
                      <div className="px-2 py-1.5 rounded-md border border-dashed border-slate-300 bg-slate-50/80 flex items-center justify-center gap-0.5 text-amber-400">
                        {Array.from({ length: Math.min(col.maxScale || 5, 10) }, (_, i) => (
                          <Star key={i} className="w-3.5 h-3.5" />
                        ))}
                      </div>
                    ) : col.type === 'linear' ? (
                      <div className="px-2 py-1.5 rounded-md border border-dashed border-slate-300 bg-slate-50/80 text-center text-[10px] text-[#4B5563] font-mono-tabular">
                        Skala {col.minScale ?? 1} – {col.maxScale ?? 5}
                        {(col.minLabel || col.maxLabel) && (
                          <span className="block text-[9px] text-slate-500">
                            {col.minLabel || col.minScale || 1} ↔ {col.maxLabel || col.maxScale || 5}
                          </span>
                        )}
                      </div>
                    ) : col.type === 'quantity' ? (
                      <div className="px-2 py-1.5 rounded-md border border-dashed border-slate-300 bg-slate-50/80 text-center text-[11px] text-[#093275] font-semibold tabular-nums">
                        {col.maxQuantity && col.maxQuantity > 0
                          ? `0 s/d ${col.maxQuantity}${col.satuan ? ` ${col.satuan}` : ''}`
                          : `Angka bebas${col.satuan ? ` (${col.satuan})` : ''}`}
                      </div>
                    ) : col.type === 'date' ? (
                      <div className="px-2 py-1.5 rounded-md border border-dashed border-slate-300 bg-slate-50/80 text-center text-[10px] text-[#6B7280]">
                        Isian tanggal (hh/bb/tttt)
                      </div>
                    ) : col.type === 'time' ? (
                      <div className="px-2 py-1.5 rounded-md border border-dashed border-slate-300 bg-slate-50/80 text-center text-[10px] text-[#6B7280]">
                        Isian jam (--:-- WIB)
                      </div>
                    ) : (
                      <div className="px-2 py-1.5 rounded-md border border-dashed border-slate-300 bg-slate-50/80 text-[10px] text-[#6B7280] italic truncate">
                        {col.placeholder || `Isian teks pegawai (${getExcelColumnLetter(cIdx)}${rIdx + 1})...`}
                      </div>
                    )}
                  </td>
                ))}
                <td className="p-1.5 border border-slate-300 text-center whitespace-nowrap">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => addRowAt(rIdx + 1)}
                      className="px-1.5 py-1 rounded border border-blue-200 bg-blue-50 text-[#093275] hover:bg-blue-100 text-[10px] font-bold"
                      title="Sisipkan baris baru di bawah baris ini"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateRow(rIdx)}
                      className="p-1 rounded text-[#093275] hover:bg-blue-50"
                      title="Duplikat baris"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={rows.length <= 1}
                      onClick={() => removeRow(rIdx)}
                      className="p-1 rounded text-red-500 hover:bg-red-50 disabled:opacity-30"
                      title="Hapus baris"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-[#6B7280]">
        Kolom <strong>No</strong> di kiri otomatis berurutan. Tambah atau hapus kolom dan baris sesuai kebutuhan, lalu atur tipe setiap kolom (Teks Tetap, Isian Teks, Kotak Centang bisa lebih dari 1, Pilihan Daftar Data, Rating, Skala Linear, Kuantitas Angka, Tanggal, Jam). Tekan <strong>Enter</strong> di kolom teks tetap untuk menambah baris baru.
      </p>
    </div>
  );
};

interface KontrolTableTemplatePreviewProps {
  table: KontrolCustomTableDef;
}

export const KontrolTableTemplatePreview: React.FC<KontrolTableTemplatePreviewProps> = ({ table }) => {
  return (
    <div className="overflow-x-auto border border-slate-300 rounded-xl bg-white">
      <table className="w-full min-w-[560px] border-collapse text-xs text-left">
        <thead className="bg-[#093275] text-white">
          <tr>
            <th className="py-2 px-2.5 w-11 text-center border border-[#1E4B94]">No</th>
            {table.columns.map((col) => (
              <th key={col.id} className="py-2 px-3 border border-[#1E4B94] align-top">
                <div className="font-bold">
                  {col.label}
                  {col.type !== 'label' && col.required !== false && (
                    <span className="text-amber-300 ml-0.5">*</span>
                  )}
                </div>
                <div className="text-[10px] font-normal text-blue-200 mt-0.5">
                  {formatColumnRuleSummary(col)}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rIdx) => (
            <tr key={row.id} className={rIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
              <td className="py-2 px-2.5 text-center font-mono-tabular font-semibold text-[#4B5563] border border-slate-300">
                {rIdx + 1}
              </td>
              {table.columns.map((col) => (
                <td key={col.id} className="py-2 px-3 border border-slate-300">
                  {col.type === 'label' ? (
                    <span className="font-semibold text-[#1F2937]">{row.cells[col.id] || '-'}</span>
                  ) : (
                    <span className="text-[11px] italic text-[#6B7280]">
                      [{formatColumnRuleSummary(col)}]
                    </span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

interface KontrolTableFillerProps {
  table: KontrolCustomTableDef;
  responses: Array<Record<string, KontrolTableCellValue>>;
  readOnly?: boolean;
  onChange?: (rowIdx: number, colId: string, value: KontrolTableCellValue) => void;
}

export const KontrolTableFiller: React.FC<KontrolTableFillerProps> = ({
  table,
  responses,
  readOnly = false,
  onChange,
}) => {
  const [openMultiSelectKey, setOpenMultiSelectKey] = useState<string | null>(null);
  const [multiSelectSearch, setMultiSelectSearch] = useState('');

  return (
    <div className="border border-slate-300 rounded-xl overflow-x-auto bg-white">
      <table className="w-full min-w-[600px] border-collapse text-xs text-left">
        <thead className="bg-[#093275] text-white">
          <tr>
            <th className="py-2 px-2.5 w-10 text-center border border-[#1E4B94] sticky left-0 z-10 bg-[#062152]">
              No
            </th>
            {table.columns.map((col) => (
              <th key={col.id} className="py-2 px-3 border border-[#1E4B94] align-top min-w-[130px]">
                <div className="font-bold">
                  {col.label}
                  {col.type !== 'label' && col.required !== false && (
                    <span className="text-amber-300 ml-0.5">*</span>
                  )}
                </div>
                {col.type !== 'label' && (
                  <div className="text-[10px] font-normal text-blue-200 mt-0.5">
                    {formatColumnRuleSummary(col)}
                  </div>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rIdx) => {
            const rowResp = responses[rIdx] || {};
            const rowBg = rIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50';
            return (
              <tr key={row.id} className={`${rowBg} align-middle`}>
                <td className="py-2 px-2.5 text-center font-mono-tabular font-bold text-[#4B5563] border border-slate-300 bg-slate-100 sticky left-0 z-10">
                  {rIdx + 1}
                </td>
                {table.columns.map((col) => {
                  const val = rowResp[col.id];

                  if (col.type === 'label') {
                    return (
                      <td key={col.id} className="py-2 px-3 border border-slate-300 font-semibold text-[#1F2937]">
                        {row.cells[col.id] || '-'}
                      </td>
                    );
                  }

                  if (col.type === 'checkbox') {
                    const cbOpts = getColumnCheckboxOptions(col);
                    if (cbOpts.length > 1) {
                      const selectedList = Array.isArray(val)
                        ? val.map((x) => String(x || ''))
                        : val === true
                        ? [cbOpts[0]]
                        : [];
                      const selectedSet = new Set(selectedList);
                      if (readOnly) {
                        const checkedItems = cbOpts.filter((o) => selectedSet.has(o));
                        return (
                          <td key={col.id} className="py-2 px-2.5 border border-slate-300">
                            {checkedItems.length > 0 ? (
                              <div className="flex flex-wrap gap-1 justify-center">
                                {checkedItems.map((opt) => (
                                  <span
                                    key={opt}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[10px]"
                                  >
                                    <Check className="w-3 h-3" />
                                    {opt}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <div className="text-center">
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200 font-semibold text-[11px]">
                                  Belum
                                </span>
                              </div>
                            )}
                          </td>
                        );
                      }
                      return (
                        <td key={col.id} className="py-2 px-2.5 border border-slate-300">
                          <div className="flex flex-col gap-1 min-w-[130px]">
                            {cbOpts.map((opt) => {
                              const isPicked = selectedSet.has(opt);
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => {
                                    const nextSet = new Set(selectedSet);
                                    if (isPicked) nextSet.delete(opt);
                                    else nextSet.add(opt);
                                    onChange?.(
                                      rIdx,
                                      col.id,
                                      cbOpts.filter((o) => nextSet.has(o))
                                    );
                                  }}
                                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border font-bold text-[11px] text-left transition-colors ${
                                    isPicked
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-white text-[#374151] border-slate-300 hover:bg-blue-50'
                                  }`}
                                >
                                  <span
                                    className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${
                                      isPicked
                                        ? 'bg-white text-emerald-600 border-white'
                                        : 'border-slate-400 bg-white'
                                    }`}
                                  >
                                    {isPicked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                  </span>
                                  <span className="truncate">{opt}</span>
                                </button>
                              );
                            })}
                          </div>
                        </td>
                      );
                    }

                    const singleLabel = cbOpts[0] || col.checkboxLabel || '';
                    const checked =
                      val === true ||
                      (Array.isArray(val) && val.map((x) => String(x || '').trim()).filter(Boolean).length > 0);
                    if (readOnly) {
                      return (
                        <td key={col.id} className="py-2 px-3 border border-slate-300 text-center">
                          {checked ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px]">
                              <Check className="w-3 h-3" />
                              {singleLabel || 'Tercentang'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200 font-semibold text-[11px]">
                              Belum
                            </span>
                          )}
                        </td>
                      );
                    }
                    return (
                      <td key={col.id} className="py-2 px-3 border border-slate-300 text-center">
                        <button
                          type="button"
                          onClick={() => onChange?.(rIdx, col.id, !checked)}
                          className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-bold text-[11px] transition-colors ${
                            checked
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-[#374151] border-slate-300 hover:bg-blue-50'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border ${
                              checked ? 'bg-white text-emerald-600 border-white' : 'border-slate-400 bg-white'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                          {singleLabel && <span>{singleLabel}</span>}
                        </button>
                      </td>
                    );
                  }

                  if (col.type === 'select') {
                    const opts = getColumnSelectOptions(col);
                    if (col.selectMultiple) {
                      const selectedList = Array.isArray(val)
                        ? val.map((x) => String(x || '').trim()).filter(Boolean)
                        : typeof val === 'string' && val.trim()
                        ? [val.trim()]
                        : [];
                      const selectedSet = new Set(selectedList);
                      const cellKey = `${rIdx}_${col.id}`;
                      const isOpen = openMultiSelectKey === cellKey;
                      const allChoices = Array.from(new Set([...opts, ...selectedList]));
                      const q = isOpen ? multiSelectSearch.trim().toLowerCase() : '';
                      const visibleChoices = q
                        ? allChoices.filter((o) => o.toLowerCase().includes(q))
                        : allChoices;

                      if (readOnly) {
                        return (
                          <td key={col.id} className="py-2 px-2.5 border border-slate-300">
                            {selectedList.length > 0 ? (
                              <div className="flex flex-wrap gap-1 justify-center">
                                {selectedList.map((item) => (
                                  <span
                                    key={item}
                                    className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 text-[#093275] border border-blue-200 font-bold text-[10px]"
                                  >
                                    {item}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <div className="text-center text-[#9CA3AF]">-</div>
                            )}
                          </td>
                        );
                      }

                      return (
                        <td key={col.id} className="py-2 px-2 border border-slate-300 align-top">
                          <div className="space-y-1.5 min-w-[165px]">
                            <button
                              type="button"
                              onClick={() => {
                                if (isOpen) {
                                  setOpenMultiSelectKey(null);
                                  setMultiSelectSearch('');
                                } else {
                                  setOpenMultiSelectKey(cellKey);
                                  setMultiSelectSearch('');
                                }
                              }}
                              className={`w-full px-2 py-1.5 rounded-lg border bg-white text-[11px] font-medium flex items-center justify-between gap-1.5 text-left transition-colors ${
                                isOpen
                                  ? 'border-[#093275] ring-1 ring-[#093275]/20'
                                  : 'border-slate-300 hover:border-[#093275]'
                              }`}
                            >
                              <span className="truncate text-[#1F2937]">
                                {selectedList.length > 0
                                  ? `${selectedList.length} dipilih`
                                  : col.placeholder || '-- Pilih Daftar Data --'}
                              </span>
                              <ChevronDown
                                className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform ${
                                  isOpen ? 'rotate-180 text-[#093275]' : ''
                                }`}
                              />
                            </button>

                            {selectedList.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {selectedList.map((item) => (
                                  <span
                                    key={item}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-blue-50 text-[#093275] border border-blue-200 text-[10px] font-bold"
                                  >
                                    <span className="truncate max-w-[130px]">{item}</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const next = selectedList.filter((x) => x !== item);
                                        onChange?.(rIdx, col.id, next);
                                      }}
                                      className="text-[#093275]/70 hover:text-rose-600 shrink-0"
                                      title={`Hapus ${item}`}
                                    >
                                      <X className="w-2.5 h-2.5" />
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}

                            {isOpen && (
                              <div className="rounded-lg border border-blue-200 bg-slate-50 p-1.5 space-y-1.5 shadow-sm">
                                {allChoices.length > 5 && (
                                  <input
                                    type="text"
                                    value={multiSelectSearch}
                                    onChange={(e) => setMultiSelectSearch(e.target.value)}
                                    placeholder="Cari pilihan..."
                                    className="w-full px-2 py-1 rounded border border-slate-300 bg-white text-[10px] focus:border-[#093275] outline-none"
                                  />
                                )}
                                <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                                  {visibleChoices.length === 0 ? (
                                    <p className="text-[10px] text-[#6B7280] text-center py-1">
                                      Tidak ada pilihan yang cocok
                                    </p>
                                  ) : (
                                    visibleChoices.map((opt) => {
                                      const isPicked = selectedSet.has(opt);
                                      return (
                                        <button
                                          key={opt}
                                          type="button"
                                          onClick={() => {
                                            const nextSet = new Set(selectedSet);
                                            if (isPicked) nextSet.delete(opt);
                                            else nextSet.add(opt);
                                            onChange?.(
                                              rIdx,
                                              col.id,
                                              allChoices.filter((o) => nextSet.has(o))
                                            );
                                          }}
                                          className={`w-full inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[10px] font-semibold text-left transition-colors ${
                                            isPicked
                                              ? 'bg-[#093275] text-white border-[#093275]'
                                              : 'bg-white text-[#374151] border-slate-200 hover:bg-blue-50'
                                          }`}
                                        >
                                          <span
                                            className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${
                                              isPicked
                                                ? 'bg-white text-[#093275] border-white'
                                                : 'border-slate-400 bg-white'
                                            }`}
                                          >
                                            {isPicked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                          </span>
                                          <span className="truncate">{opt}</span>
                                        </button>
                                      );
                                    })
                                  )}
                                </div>
                                <div className="flex items-center justify-between gap-1 pt-0.5 border-t border-slate-200">
                                  {selectedList.length > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => onChange?.(rIdx, col.id, [])}
                                      className="text-[10px] font-semibold text-rose-600 hover:underline px-1"
                                    >
                                      Kosongkan
                                    </button>
                                  ) : (
                                    <span />
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMultiSelectKey(null);
                                      setMultiSelectSearch('');
                                    }}
                                    className="px-2 py-0.5 rounded bg-[#093275] text-white text-[10px] font-bold"
                                  >
                                    Selesai
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        </td>
                      );
                    }

                    const strVal = Array.isArray(val) ? String(val[0] ?? '').trim() : String(val ?? '').trim();
                    if (readOnly) {
                      return (
                        <td key={col.id} className="py-2 px-3 border border-slate-300 text-center">
                          {strVal ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-blue-50 text-[#093275] border border-blue-200 font-bold text-[11px]">
                              {strVal}
                            </span>
                          ) : (
                            <span className="text-[#9CA3AF]">-</span>
                          )}
                        </td>
                      );
                    }
                    const hasOrphanVal = Boolean(strVal) && !opts.includes(strVal);
                    return (
                      <td key={col.id} className="py-2 px-2 border border-slate-300">
                        <select
                          value={strVal}
                          onChange={(e) => onChange?.(rIdx, col.id, e.target.value)}
                          className="w-full min-w-[140px] px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-medium focus:border-[#093275] outline-none"
                        >
                          <option value="">{col.placeholder || '-- Pilih Daftar Data --'}</option>
                          {hasOrphanVal && <option value={strVal}>{strVal}</option>}
                          {opts.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </td>
                    );
                  }

                  if (col.type === 'boolean') {
                    const posLabel = col.positifLabel || DEFAULT_CHECKLIST_POSITIF;
                    const negLabel = col.negatifLabel || DEFAULT_CHECKLIST_NEGATIF;
                    if (readOnly) {
                      return (
                        <td key={col.id} className="py-2 px-3 border border-slate-300 text-center">
                          {val === true ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" />
                              {posLabel}
                            </span>
                          ) : val === false ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[11px]">
                              <X className="w-3 h-3" />
                              {negLabel}
                            </span>
                          ) : (
                            <span className="text-[#9CA3AF]">-</span>
                          )}
                        </td>
                      );
                    }
                    return (
                      <td key={col.id} className="py-2 px-2.5 border border-slate-300 text-center">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onChange?.(rIdx, col.id, true)}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition-colors ${
                              val === true
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-emerald-50'
                            }`}
                          >
                            {posLabel}
                          </button>
                          <button
                            type="button"
                            onClick={() => onChange?.(rIdx, col.id, false)}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition-colors ${
                              val === false
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-rose-50'
                            }`}
                          >
                            {negLabel}
                          </button>
                        </div>
                      </td>
                    );
                  }

                  if (col.type === 'rating') {
                    const maxStars = col.maxScale || 5;
                    const current = typeof val === 'number' ? val : Number(val || 0);
                    return (
                      <td key={col.id} className="py-2 px-3 border border-slate-300 text-center">
                        <div className="inline-flex items-center gap-0.5">
                          {Array.from({ length: maxStars }, (_, i) => {
                            const score = i + 1;
                            const filled = Number.isFinite(current) && current >= score;
                            if (readOnly) {
                              return (
                                <Star
                                  key={score}
                                  className={`w-4 h-4 ${
                                    filled ? 'text-amber-400 fill-amber-400' : 'text-slate-300'
                                  }`}
                                />
                              );
                            }
                            return (
                              <button
                                key={score}
                                type="button"
                                onClick={() => onChange?.(rIdx, col.id, current === score ? null : score)}
                                className="p-0.5 hover:scale-110 transition-transform"
                                title={`${score} dari ${maxStars} bintang`}
                              >
                                <Star
                                  className={`w-4 h-4 ${
                                    filled ? 'text-amber-400 fill-amber-400' : 'text-slate-300 hover:text-amber-300'
                                  }`}
                                />
                              </button>
                            );
                          })}
                          {Number.isFinite(current) && current > 0 && (
                            <span className="ml-1 text-[10px] font-bold text-[#093275] font-mono-tabular">
                              {current}/{maxStars}
                            </span>
                          )}
                        </div>
                      </td>
                    );
                  }

                  if (col.type === 'linear') {
                    const minS = col.minScale ?? 1;
                    const maxS = col.maxScale ?? 5;
                    const points = Array.from({ length: maxS - minS + 1 }, (_, i) => minS + i);
                    const hasVal = val !== null && val !== undefined && val !== '';
                    const current = hasVal ? Number(val) : NaN;
                    if (readOnly) {
                      return (
                        <td key={col.id} className="py-2 px-3 border border-slate-300 text-center">
                          {Number.isFinite(current) ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-blue-50 text-[#093275] border border-blue-200 font-bold font-mono-tabular text-[11px]">
                              {current} / {maxS}
                            </span>
                          ) : (
                            <span className="text-[#9CA3AF]">-</span>
                          )}
                        </td>
                      );
                    }
                    return (
                      <td key={col.id} className="py-2 px-2.5 border border-slate-300 text-center">
                        <div className="inline-flex flex-col items-center gap-1">
                          <div className="flex flex-wrap items-center justify-center gap-1">
                            {points.map((pt) => {
                              const active = Number.isFinite(current) && current === pt;
                              return (
                                <button
                                  key={pt}
                                  type="button"
                                  onClick={() => onChange?.(rIdx, col.id, active ? null : pt)}
                                  className={`w-6 h-6 rounded-md border text-[11px] font-bold font-mono-tabular transition-colors ${
                                    active
                                      ? 'bg-[#093275] text-white border-[#093275]'
                                      : 'bg-white text-[#374151] border-slate-300 hover:bg-blue-50'
                                  }`}
                                >
                                  {pt}
                                </button>
                              );
                            })}
                          </div>
                          {(col.minLabel || col.maxLabel) && (
                            <div className="w-full flex items-center justify-between gap-2 text-[9px] text-[#6B7280]">
                              <span>{col.minLabel || ''}</span>
                              <span>{col.maxLabel || ''}</span>
                            </div>
                          )}
                        </div>
                      </td>
                    );
                  }

                  if (col.type === 'quantity') {
                    const maxQ = Number(col.maxQuantity || 0);
                    const hasVal = val !== null && val !== undefined && val !== '';
                    const num = hasVal ? Number(val) : NaN;
                    if (readOnly) {
                      return (
                        <td key={col.id} className="py-2 px-3 border border-slate-300 text-center">
                          {Number.isFinite(num) ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-[#093275] border border-blue-200 font-bold tabular-nums text-[11px]">
                              {maxQ > 0 ? `${num}/${maxQ}` : num}
                              {col.satuan ? ` ${col.satuan}` : ''}
                            </span>
                          ) : (
                            <span className="text-[#9CA3AF]">-</span>
                          )}
                        </td>
                      );
                    }
                    return (
                      <td key={col.id} className="py-2 px-2.5 border border-slate-300 text-center">
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            max={maxQ > 0 ? maxQ : 1000000}
                            value={Number.isFinite(num) ? num : ''}
                            placeholder="0"
                            onChange={(e) => {
                              const rawStr = e.target.value;
                              if (rawStr === '') {
                                onChange?.(rIdx, col.id, null);
                                return;
                              }
                              const parsed = Math.max(0, Number(rawStr) || 0);
                              const clamped = maxQ > 0 ? Math.min(maxQ, Math.round(parsed)) : parsed;
                              onChange?.(rIdx, col.id, clamped);
                            }}
                            className="w-20 px-2 py-1 rounded-lg border border-slate-300 bg-white text-center font-bold text-xs"
                          />
                          {(maxQ > 0 || col.satuan) && (
                            <span className="text-[11px] font-semibold text-[#4B5563] whitespace-nowrap">
                              {maxQ > 0 ? `/ ${maxQ}` : ''}
                              {col.satuan ? ` ${col.satuan}` : ''}
                            </span>
                          )}
                        </div>
                      </td>
                    );
                  }

                  if (col.type === 'date') {
                    const strVal = String(val ?? '').trim();
                    if (readOnly) {
                      return (
                        <td key={col.id} className="py-2 px-3 border border-slate-300 text-center font-mono-tabular">
                          {strVal ? formatTanggalID(strVal) : '-'}
                        </td>
                      );
                    }
                    return (
                      <td key={col.id} className="py-2 px-2 border border-slate-300">
                        <input
                          type="date"
                          value={strVal}
                          onChange={(e) => onChange?.(rIdx, col.id, e.target.value)}
                          className="w-full px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px]"
                        />
                      </td>
                    );
                  }

                  if (col.type === 'time') {
                    const strVal = String(val ?? '').trim();
                    if (readOnly) {
                      return (
                        <td key={col.id} className="py-2 px-3 border border-slate-300 text-center font-mono-tabular">
                          {strVal ? `${strVal} WIB` : '-'}
                        </td>
                      );
                    }
                    return (
                      <td key={col.id} className="py-2 px-2 border border-slate-300">
                        <input
                          type="time"
                          value={strVal}
                          onChange={(e) => onChange?.(rIdx, col.id, e.target.value)}
                          className="w-full px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px]"
                        />
                      </td>
                    );
                  }

                  // Default: 'text'
                  const textVal = String(val ?? '');
                  if (readOnly) {
                    return (
                      <td key={col.id} className="py-2 px-3 border border-slate-300 text-[#374151] whitespace-pre-wrap">
                        {textVal.trim() || '-'}
                      </td>
                    );
                  }
                  return (
                    <td key={col.id} className="py-2 px-2 border border-slate-300">
                      <input
                        type="text"
                        value={textVal}
                        onChange={(e) => onChange?.(rIdx, col.id, e.target.value)}
                        placeholder={col.placeholder || 'Tulis isian...'}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] focus:border-[#093275] outline-none"
                      />
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
