// Home › 글꼴's toggles on a selected table (DeckCraft 6b766e8d, "Font toggles and format.state read the
// selected table cell"): the buttons show the first selected cell's formatting, so a second Bold turns it
// off again, and what they set goes to the selected cells, not to the table frame (which draws none of it).
import { cellRuns, type TableCell, type TableData, type TableRun } from '../engine';
import { editCells } from './tableBorders';
import type { HAlign } from './types';

export interface CellRange { r: number; c: number; r1: number; c1: number }

/** The character formatting a cell holds that the font group shows and sets. */
export interface CellFont { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; color?: string }

const CELL_FONT_KEYS = ['bold', 'italic', 'underline', 'strike', 'color'] as const;
/** Whether a font-group patch key is one a table cell takes. */
export const isCellFontKey = (k: string): k is keyof CellFont => (CELL_FONT_KEYS as readonly string[]).includes(k);

/** The first selected cell: the range's top-left one, kept inside the table (the first cell for a whole table). */
export function firstSelectedCell(t: TableData, range: CellRange): TableCell | undefined {
  const r = Math.max(0, Math.min(Math.min(range.r, range.r1), t.rows.length - 1));
  const row = t.rows[r] ?? [];
  const c = Math.max(0, Math.min(Math.min(range.c, range.c1), row.length - 1));
  return row[c];
}

/** What the font group shows for a cell: its first run's formatting over the cell's own. */
export function cellFont(cell: TableCell | undefined): Required<Pick<CellFont, 'bold' | 'italic' | 'underline' | 'strike'>> & { color?: string } {
  const runs = cell ? cellRuns(cell) : null;
  const first = runs?.flat().find((r) => r.text) ?? runs?.[0]?.[0];
  return { bold: first?.bold ?? !!cell?.bold, italic: !!first?.italic, underline: !!first?.underline, strike: !!first?.strike, color: first?.color ?? cell?.color };
}

/**
 * What the size box and the paragraph group show for a cell (DeckCraft 2ca898d4, "format.state reads table cell
 * paragraph state"): its first run's size, else the table's, and its own alignment, which is the one it draws
 * with (a cell without one is left-aligned, whatever the table frame holds).
 */
export function cellParagraph(cell: TableCell | undefined, tableSize: number): { fontSize: number; align: HAlign } {
  const runs = cell ? cellRuns(cell) : null;
  const first = runs?.flat().find((r) => r.text) ?? runs?.[0]?.[0];
  const align = cell?.align;
  return { fontSize: first?.fontSize ?? tableSize, align: align === 'center' || align === 'right' || align === 'justify' ? align : 'left' };
}

/**
 * The cells the font group formats with a paragraph alignment and / or the size set: the alignment on each
 * cell, and a size takes the place of their runs' own (the table's size is set on the frame).
 */
export function paragraphCells(t: TableData, range: CellRange, patch: { align?: HAlign; fontSize?: number }): TableData {
  return editCells(t, fontRange(t, range), (cell) => {
    const next: TableCell = { ...cell, ...(patch.align ? { align: patch.align === 'left' || patch.align === 'center' || patch.align === 'right' ? patch.align : 'justify' } : {}) };
    if (patch.fontSize !== undefined && cell.runs) next.runs = cell.runs.map((l) => l.map(({ fontSize: _drop, ...r }) => r));
    return next;
  });
}

/**
 * The cell with the font formatting set: bold and colour on the cell (its runs' own give way), italic,
 * underline and strikethrough on its runs (a cell without runs gets one per line).
 */
export function formatCell(cell: TableCell, patch: CellFont): TableCell {
  const next: TableCell = { ...cell };
  if ('bold' in patch) next.bold = !!patch.bold;
  if ('color' in patch) { if (patch.color) next.color = patch.color; else delete next.color; }
  const own = cellRuns(cell);
  const runKeys = (['italic', 'underline', 'strike'] as const).filter((k) => k in patch);
  if (!own && !runKeys.length) { delete next.runs; return next; }
  const lines: TableRun[][] = own ?? cell.text.split('\n').map((text) => [{ text }]);
  next.runs = lines.map((l) => l.map((r) => {
    const q: TableRun = { ...r };
    if ('bold' in patch) delete q.bold;
    if ('color' in patch) delete q.color;
    for (const k of runKeys) { if (patch[k]) q[k] = true; else delete q[k]; }
    return q;
  }));
  return next;
}

/**
 * The cells the font group formats. Cells are picked in the format pane's table grid; the editor's
 * untouched range is the first cell alone, which means the table frame is selected, and then (as in
 * PowerPoint) every cell is formatted.
 */
export function fontRange(t: TableData, range: CellRange): CellRange {
  const untouched = range.r === 0 && range.c === 0 && range.r1 === 0 && range.c1 === 0;
  if (!untouched) return range;
  const cols = Math.max(1, ...t.rows.map((row) => row.length));
  return { r: 0, c: 0, r1: Math.max(0, t.rows.length - 1), c1: cols - 1 };
}

/** The table with the font formatting set on every cell the font group formats (see `fontRange`). */
export const formatCells = (t: TableData, range: CellRange, patch: CellFont): TableData => editCells(t, fontRange(t, range), (cell) => formatCell(cell, patch));
