// Home › Editing › Find / Replace and Review › Spelling's Change, as DeckCraft's text.find /
// text.replace / review.spellingChange do them: every text of the presentation (slide text, title,
// second line, objects, table cells, notes), and a replacement that keeps the character formatting —
// the new text takes the formatting of the first run it replaces (DeckCraft's `splice`), the rest of
// the box keeps its own.
import type { Presentation, Slide, SlideElement, TextRun } from './types';
import { elementLines, insertLines, slideLineRuns, slideTextPatch, withRichLines } from './richText';

export type FindField = 'text' | 'title' | 'subtext' | 'notes' | 'el' | 'cell';
export interface FindKey { slideId: string; field: FindField; elementId?: string; cell?: [number, number] }
export interface FindItem { key: string; text: string }
export interface FindMatch { key: string; start: number; end: number }

export const findKey = (k: FindKey) => [k.slideId, k.field, k.elementId ?? '', k.cell ? k.cell.join(',') : ''].join('|');
export function parseFindKey(s: string): FindKey {
  const [slideId, field, elementId, cell] = s.split('|');
  const rc = cell ? cell.split(',').map(Number) : null;
  return { slideId, field: field as FindField, elementId: elementId || undefined, cell: rc && rc.length === 2 ? [rc[0], rc[1]] : undefined };
}

/** Every text of the presentation in reading order: the slide's own text, objects (and table cells), notes. */
export function findItems(p: Presentation): FindItem[] {
  const out: FindItem[] = [];
  for (const s of p.slides) {
    if (s.title) out.push({ key: findKey({ slideId: s.id, field: 'title' }), text: s.title });
    if (s.text) out.push({ key: findKey({ slideId: s.id, field: 'text' }), text: s.text });
    if (s.subtext) out.push({ key: findKey({ slideId: s.id, field: 'subtext' }), text: s.subtext });
    for (const el of s.elements ?? []) {
      if (el.master) continue;
      if (el.text) out.push({ key: findKey({ slideId: s.id, field: 'el', elementId: el.id }), text: el.text });
      el.table?.rows.forEach((row, r) => row.forEach((c, ci) => {
        if (c.text && !c.hMerge && !c.vMerge) out.push({ key: findKey({ slideId: s.id, field: 'cell', elementId: el.id, cell: [r, ci] }), text: c.text });
      }));
    }
    if (s.notes) out.push({ key: findKey({ slideId: s.id, field: 'notes' }), text: s.notes });
  }
  return out;
}

/** The formatting of the first run [a, b) touches (or the run at `a` for an insertion). */
function formatAt(lines: TextRun[][], a: number, b: number): Omit<TextRun, 'text'> {
  let at = 0;
  let found: TextRun | undefined;
  for (const line of lines) {
    for (const r of line) {
      const rs = at, re = at + r.text.length;
      if (!found && ((re > a && rs < Math.max(b, a + 1)) || (a === b && rs <= a && a <= re))) found = r;
      at = re;
    }
    at += 1;
  }
  const { text: _t, ...fmt } = found ?? { text: '' };
  return fmt;
}

/** Lines with the characters [a, b) (offsets in the text, lines joined by \n) replaced by `to`. */
export function spliceLines(lines: TextRun[][], a: number, b: number, to: string): TextRun[][] {
  const fmt = formatAt(lines, a, b);
  const ins = to.split('\n').map((t) => (t ? [{ ...fmt, text: t }] : []));
  return insertLines(lines, a, b, ins).lines;
}

/** A text object with [a, b) of its text replaced, its formatting kept. */
export function spliceElement(el: SlideElement, a: number, b: number, to: string): SlideElement {
  return { ...el, ...withRichLines(el, spliceLines(elementLines(el), a, b, to)) };
}

/** The slide's own text with [a, b) replaced, its character formatting kept. */
export function spliceSlideText(s: Slide, a: number, b: number, to: string): Pick<Slide, 'text' | 'textRuns'> {
  const rich = slideLineRuns(s);
  const lines = s.text.split('\n').map((t, i) => rich[i] ?? (t ? [{ text: t }] : []));
  return slideTextPatch(spliceLines(lines, a, b, to));
}

const splicePlain = (t: string, a: number, b: number, to: string) => t.slice(0, a) + to + t.slice(b);

/** The slide with [a, b) of one of its texts replaced. */
export function spliceAt(s: Slide, k: FindKey, a: number, b: number, to: string): Slide {
  switch (k.field) {
    case 'title': case 'subtext': case 'notes': return { ...s, [k.field]: splicePlain(s[k.field] ?? '', a, b, to) };
    case 'text': return { ...s, ...spliceSlideText(s, a, b, to) };
    case 'el': return { ...s, elements: s.elements?.map((e) => (e.id === k.elementId ? spliceElement(e, a, b, to) : e)) };
    case 'cell': return {
      ...s,
      elements: s.elements?.map((e) => (e.id === k.elementId && e.table && k.cell
        ? { ...e, table: { ...e.table, rows: e.table.rows.map((row, r) => row.map((c, ci) => (r === k.cell![0] && ci === k.cell![1] ? { ...c, text: splicePlain(c.text, a, b, to) } : c))) } }
        : e)),
    };
  }
}

/** The current text a find key names on its slide (as findItems lists it), or null when it is gone. */
function textAt(s: Slide, k: FindKey): string | null {
  switch (k.field) {
    case 'title': case 'text': case 'subtext': case 'notes': return s[k.field] ?? '';
    case 'el': {
      const el = s.elements?.find((e) => e.id === k.elementId);
      return el && !el.master ? el.text ?? '' : null;
    }
    case 'cell': {
      const el = s.elements?.find((e) => e.id === k.elementId);
      if (!el?.table || el.master || !k.cell) return null;
      const c = el.table.rows[k.cell[0]]?.[k.cell[1]];
      return c && !c.hMerge && !c.vMerge ? c.text : null;
    }
    default: return null;
  }
}

/** The engine's find folding (`find.rs` `fold`): each character to the first character of its lower case. */
const foldChar = (c: string) => Array.from(c.toLowerCase())[0] ?? c;
function sameText(a: string, b: string, matchCase: boolean): boolean {
  if (matchCase) return a === b;
  const x = Array.from(a), y = Array.from(b);
  return x.length === y.length && x.every((c, i) => foldChar(c) === foldChar(y[i]));
}

const isIndex = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

/**
 * Whether every match is a complete, current location (DeckCraft 5367d7fa): its key names a text that is still on
 * its slide, start and end are whole offsets with start ≤ end ≤ the text's length, it does not overlap another match
 * of the same text and, when `query` is given, the text there is still the query (letter case ignored unless
 * `matchCase`). Replace and Replace All go ahead only when all of them are.
 */
export function matchesValid(slides: Slide[], matches: FindMatch[], query?: string, matchCase = false): boolean {
  const byKey = new Map<string, FindMatch[]>();
  for (const m of matches) {
    if (!m || typeof m.key !== 'string' || !isIndex(m.start) || !isIndex(m.end) || m.end < m.start) return false;
    byKey.set(m.key, [...(byKey.get(m.key) ?? []), m]);
  }
  for (const [key, list] of byKey) {
    const k = parseFindKey(key);
    if (findKey(k) !== key || !['text', 'title', 'subtext', 'notes', 'el', 'cell'].includes(k.field)) return false;
    if ((k.field === 'el' || k.field === 'cell') !== Boolean(k.elementId) || (k.field === 'cell') !== Boolean(k.cell)) return false;
    if (k.cell && !k.cell.every(isIndex)) return false;
    const s = slides.find((x) => x.id === k.slideId);
    const text = s ? textAt(s, k) : null;
    if (text == null) return false;
    const sorted = [...list].sort((x, y) => x.start - y.start);
    for (const [i, m] of sorted.entries()) {
      if (m.end > text.length || (i > 0 && m.start < sorted[i - 1].end)) return false;
      if (query != null) {
        if (!sameText(text.slice(m.start, m.end), query, matchCase)) return false;
      }
    }
  }
  return true;
}

/**
 * The slides with each match replaced by `to` (Replace: one match; Replace All: all of them). Later
 * matches of a text go first, so the offsets of earlier ones stay right. All or nothing (DeckCraft 5367d7fa): when any
 * match is not a complete, current location (`matchesValid`), the same `slides` array comes back unchanged.
 */
export function replaceMatches(slides: Slide[], matches: FindMatch[], to: string, query?: string, matchCase = false): Slide[] {
  if (!matchesValid(slides, matches, query, matchCase)) return slides;
  const byKey = new Map<string, FindMatch[]>();
  for (const m of matches) byKey.set(m.key, [...(byKey.get(m.key) ?? []), m]);
  return slides.map((s) => {
    let next = s;
    for (const [key, list] of byKey) {
      const k = parseFindKey(key);
      if (k.slideId !== s.id) continue;
      for (const m of [...list].sort((x, y) => y.start - x.start)) next = spliceAt(next, k, m.start, m.end, to);
    }
    return next;
  });
}
