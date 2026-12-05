// Tab stops and the ruler, as in PowerPoint (DeckCraft format.tabs / format.ruler): a tab in a line
// of text moves what follows it to the next stop, aligned at that stop's left, centre, right or
// decimal point; past the last stop it goes to the next multiple of the default tab spacing.
// Positions are canvas pixels from the left of the text area (inside the box's margins).
import { CANVAS_W } from './canvas';
import type { SlideElement } from './types';
import { INDENT_PX } from './textFormat';

export type TabAlign = 'left' | 'center' | 'right' | 'decimal';
export interface TabStop { pos: number; align: TabAlign }

/** PowerPoint's default tab spacing: 1 inch (2.54 cm, 72 pt). */
export const DEFAULT_TAB = 144;
export const MAX_TABS = 32;
const MAX_POS = 8000;
/** The 4:3 slide is 25.4 cm wide on a 1440-pixel canvas. */
export const PX_PER_CM = CANVAS_W / 25.4;
export const cmToPx = (cm: number) => cm * PX_PER_CM;
export const pxToCm = (px: number) => px / PX_PER_CM;

export const TAB_ALIGNS: [TabAlign, string][] = [['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽'], ['decimal', '소수점']];

/** An alignment by any of its names (DeckCraft's l / ctr / r / dec too); null for anything else. */
export function tabAlignOf(s: unknown): TabAlign | null {
  switch (s) {
    case 'l': case 'left': return 'left';
    case 'ctr': case 'center': return 'center';
    case 'r': case 'right': return 'right';
    case 'dec': case 'decimal': return 'decimal';
    default: return null;
  }
}

const near = (a: number, b: number) => Math.abs(a - b) < 1;
const clampPos = (n: number) => Math.min(MAX_POS, Math.max(0, n));
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export interface TabEdit {
  /** Replace every stop (entries without a usable position are dropped). */
  set?: { pos: unknown; align?: unknown }[];
  add?: { pos: number; align?: TabAlign };
  move?: { from: number; to: number };
  remove?: number;
  clear?: boolean;
}

/**
 * The stops after an edit, as DeckCraft's format.tabs: a stop added where one already is (within a
 * pixel) replaces it, the result is sorted, duplicates collapse and at most 32 are kept.
 */
export function editTabs(stops: readonly TabStop[] | undefined, edit: TabEdit): TabStop[] {
  let out: TabStop[] = edit.clear ? [] : edit.set
    ? edit.set.filter((t) => finite(t.pos)).map((t) => ({ pos: clampPos(t.pos as number), align: tabAlignOf(t.align) ?? 'left' }))
    : (stops ?? []).map((t) => ({ ...t }));
  if (edit.set) {
    // Stops set at (nearly) the same place: the last one wins.
    const merged: TabStop[] = [];
    for (const t of out) {
      const prev = merged.findIndex((m) => Math.abs(m.pos - t.pos) < 0.1);
      if (prev >= 0) merged[prev] = t; else merged.push(t);
    }
    out = merged;
  }
  if (finite(edit.remove)) out = out.filter((t) => !near(t.pos, clampPos(edit.remove!)));
  if (edit.move && finite(edit.move.from) && finite(edit.move.to)) {
    const t = out.find((s) => near(s.pos, clampPos(edit.move!.from)));
    if (t) t.pos = clampPos(edit.move.to);
  }
  if (edit.add && finite(edit.add.pos)) {
    const pos = clampPos(edit.add.pos);
    out = out.filter((t) => !near(t.pos, pos));
    out.push({ pos, align: edit.add.align ?? 'left' });
  }
  out.sort((a, b) => a.pos - b.pos);
  return out.filter((t, i) => i === 0 || !near(t.pos, out[i - 1].pos)).slice(0, MAX_TABS);
}

/** The element patch for new stops (no stops: the property goes). */
export const tabsPatch = (stops: TabStop[]): Partial<SlideElement> => ({ tabStops: stops.length ? stops : undefined });

/** Default tab spacing kept to something usable (1 px … 22 inches). */
export const clampDefaultTab = (px: number) => (Number.isFinite(px) ? Math.min(3168, Math.max(2, px)) : DEFAULT_TAB);

/**
 * A piece of a line after a tab: its width, its width before the first '.' (decimal stops) and, for
 * wrapping, its width without trailing whitespace (`vis`, the whole width when not given).
 */
export interface TabSegment { w: number; dec: number; vis?: number }

/**
 * The line a tab is measured on (DeckCraft `tab_advance`'s `hang` and `right`, from `87af3184` /
 * `5a6add63` and their review fixes), all in px from the text area's left:
 * - `hang`: a hanging first line (it starts left of the paragraph's margin, LTR only) treats the
 *   margin as an implicit left stop for its first tab, as PowerPoint does. The nearer of it and the
 *   regular stops wins; an explicit stop within half a point of it keeps its own alignment.
 * - `right`: the line's right edge. A stop set past it takes effect at the edge (DeckCraft #1663:
 *   `89a2746e`, `fface303`, `cbbc3347`): a left or right stop at the edge, so right-aligned text ends
 *   at the margin; a centre or decimal stop moved in by the text after its alignment point, so the
 *   whole segment ends at the margin. Stops are still chosen by where they are set.
 */
export interface TabLine { hang?: number; right?: number }

/** Half a point on the 1440-pixel canvas (2 px per point). */
const HALF_PT = 1;

/**
 * How far a tab at `x` advances: to the next stop past x, placing the text after it (`seg`) as the
 * stop aligns it but never moving back; past the last stop, to the next default stop.
 */
export function tabAdvance(x: number, stops: readonly TabStop[], defaultTab: number, seg: TabSegment, line: TabLine = {}): number {
  const sorted = [...stops].sort((a, b) => a.pos - b.pos);
  const next = Number.isNaN(x) ? undefined : sorted.find((s) => s.pos > x + 1);
  const { hang, right } = line;
  // Where a stop takes effect: as set, or past a real edge at the edge (centre / decimal: so the segment fits).
  const atEdge = (s: TabStop) => {
    if (right === undefined || !Number.isFinite(right) || right <= 0 || s.pos <= right) return s.pos;
    if (s.align === 'center') return Math.max(0, right - seg.w / 2);
    if (s.align === 'decimal') return Math.max(0, right - Math.max(0, seg.w - seg.dec));
    return right;
  };
  const d = defaultTab > 1 ? defaultTab : DEFAULT_TAB;
  if (!Number.isNaN(x) && hang !== undefined && Number.isFinite(hang) && x < hang - HALF_PT) {
    // A stop past the edge is compared where it takes effect, at the edge.
    const explicitWins = next
      ? atEdge(next) <= hang + HALF_PT
      : hang >= (Math.floor(x / d) + 1) * d - HALF_PT;
    if (!explicitWins) return Math.max(1, hang - x);
  }
  if (next) {
    const to = Math.max(0, atEdge(next) - x);
    switch (next.align) {
      case 'right': return Math.max(0, to - seg.w);
      case 'center': return Math.max(0, to - seg.w / 2);
      case 'decimal': return Math.max(0, to - seg.dec);
      default: return to;
    }
  }
  const at = Number.isFinite(x) ? x : 0;
  return Math.max(1, (Math.floor(at / d) + 1) * d - at);
}

/** Whether a tab at `x` takes a right, centre or decimal stop (chosen by where the stops are set). */
export function takesAlignedStop(x: number, stops: readonly TabStop[]): boolean {
  if (Number.isNaN(x)) return false;
  const next = [...stops].sort((a, b) => a.pos - b.pos).find((s) => s.pos > x + 1);
  return !!next && next.align !== 'left';
}

/**
 * A line split at its tabs, laid out from `start` (where the line begins in the text area): the x of
 * each segment and the width each tab takes. `line.hang` applies to this line, so pass it for a
 * paragraph's first line only.
 *
 * With `wrapAt` (where the paragraph's wrapped lines start) and `line.right`, a tab moves to a new
 * line with the text after it, as DeckCraft's break_lines (#1663: `1f4a7afc`, `e662477f`, `e770e72f`,
 * `5cc5d9b8`): when the tab itself runs past the edge, or when it takes a right, centre or decimal
 * stop and its text (trailing spaces left out) does not fit in what is left of the line but fits with
 * the tab on a fresh line. `breaks[i]` is true where tab `i` starts a new line. A tab that is the
 * first thing on its line stays, and so does one after text that already ran past the edge (the
 * browser wrapped that text, so where the tab starts is not known here).
 */
export function layoutTabLine(start: number, segs: readonly TabSegment[], stops: readonly TabStop[], defaultTab: number, line: TabLine = {}, wrapAt?: number): { x: number[]; gaps: number[]; breaks: boolean[] } {
  const x: number[] = [], gaps: number[] = [], breaks: boolean[] = [];
  const right = line.right !== undefined && Number.isFinite(line.right) && line.right > 0 ? line.right : undefined;
  const wraps = right !== undefined && wrapAt !== undefined && Number.isFinite(wrapAt) && wrapAt < right;
  let cur = start;
  let lineAt = line;
  let empty = true; // nothing on the current line yet
  segs.forEach((s, i) => {
    if (i > 0) {
      let gap = tabAdvance(cur, stops, defaultTab, s, lineAt);
      let broke = false;
      if (wraps && !empty && cur <= right! + 0.01) {
        const vis = s.vis ?? s.w;
        const fresh = { right };
        const freshFit = () => tabAdvance(wrapAt!, stops, defaultTab, s, fresh) + vis <= right! - wrapAt! + 0.01;
        if (cur + gap > right! + 0.01 || (vis > 0 && takesAlignedStop(cur, stops) && cur + gap + vis > right! + 0.01 && freshFit())) {
          broke = true;
          cur = wrapAt!;
          lineAt = fresh; // the hanging-indent stop is for the first line only
          gap = tabAdvance(cur, stops, defaultTab, s, lineAt);
        }
      }
      breaks.push(broke);
      gaps.push(gap);
      cur += gap;
      empty = false;
    }
    x.push(cur);
    cur += s.w;
    if (s.w > 0) empty = false;
  });
  return { x, gaps, breaks };
}

/** Where the wrapped lines of paragraph `i` start in a text box (its margin: box indent and paragraph margin). */
export function wrappedLineStart(el: Pick<SlideElement, 'margins' | 'indent' | 'paragraphs'>, i: number, level = 0): number {
  const p = el.paragraphs?.[i];
  const outer = el.margins ? 0 : (el.indent ?? 0) * INDENT_PX;
  return outer + (p ? p.marginLeft ?? level * INDENT_PX : 0);
}

/**
 * Where paragraph `i`'s first line starts in a text box and the line it is measured on: the start
 * (box indent, paragraph margin and first-line indent; with a bullet, the bullet fills a hanging
 * indent so the text starts at the margin), the implicit hanging-indent stop (no bullet, LTR, a
 * first line starting more than half a point left of the margin) and the right edge of the text
 * area (the box width less its left and right margins).
 */
export function firstLineTabs(
  el: Pick<SlideElement, 'w' | 'margins' | 'indent' | 'firstIndent' | 'rtl' | 'paragraphs'>,
  i: number, marker: boolean, level = 0,
): { start: number } & TabLine {
  const p = el.paragraphs?.[i];
  const margin = wrappedLineStart(el, i, level);
  // The box's first-line indent is inherited by a paragraph that sets none (CSS text-indent).
  const first = p?.firstIndent ?? el.firstIndent ?? 0;
  const start = marker && first < 0 ? margin : margin + first;
  const right = Math.max(0, el.w - (el.margins ? el.margins[0] + el.margins[2] : 0));
  const hang = !marker && !el.rtl && margin - start > HALF_PT && Number.isFinite(margin) ? margin : undefined;
  return { start, right: right || undefined, ...(hang !== undefined ? { hang } : {}) };
}

/** Where the text before the first '.' ends in a segment (its whole length when it has none). */
export const decimalAt = (text: string) => { const i = text.indexOf('.'); return i < 0 ? text.length : i; };

/** A line's runs split at its tabs: one list of runs per segment (tabs themselves dropped). */
export function splitRunsAtTabs<R extends { text: string }>(runs: readonly R[]): R[][] {
  const out: R[][] = [[]];
  for (const r of runs) {
    r.text.split('\t').forEach((part, i) => {
      if (i > 0) out.push([]);
      if (part) out[out.length - 1].push({ ...r, text: part });
    });
  }
  return out;
}

// ── The ruler ─────────────────────────────────────────────────────────────────────────────────

export interface RulerTick { px: number; kind: 'major' | 'half' | 'minor'; label?: number }

/** The least room (screen px) between two ruler numbers. */
export const RULER_LABEL_MIN_PX = 18;
/** The least room (screen px) between two ruler marks. */
const RULER_TICK_MIN_PX = 3;

/**
 * How many whole centimetres apart the ruler's numbers are at `scale` (screen px per canvas px): every one, or where
 * a centimetre is too narrow for its number every 2, 5, 10 and so on (DeckCraft 6028b62d: whole units only).
 */
export function rulerLabelStep(scale: number): number {
  return [1, 2, 5, 10, 20, 50].find((step) => step * PX_PER_CM * scale >= RULER_LABEL_MIN_PX) ?? 100;
}

/**
 * Ruler marks every quarter centimetre between `from` and `to` (canvas px), counted from `origin`
 * (PowerPoint numbers both ways from it): whole centimetres are labelled. Given the `scale` it is shown at, the
 * numbers keep room for themselves (`rulerLabelStep`; the other whole centimetres are marked as halves are) and marks
 * that would run together are left out.
 */
export function rulerTicks(from: number, to: number, origin: number, scale?: number): RulerTick[] {
  const out: RulerTick[] = [];
  const q = PX_PER_CM / 4;
  const step = scale ? rulerLabelStep(scale) : 1;
  const minor = !scale || q * scale >= RULER_TICK_MIN_PX, half = !scale || 2 * q * scale >= RULER_TICK_MIN_PX;
  for (let i = Math.ceil((from - origin) / q - 1e-9); origin + i * q <= to + 1e-9; i++) {
    const px = origin + i * q;
    if (i % 4 === 0) {
      const cm = Math.abs(i / 4);
      out.push(cm % step === 0 ? { px, kind: 'major', label: cm } : { px, kind: 'half' });
    } else if (i % 2 === 0) {
      if (half) out.push({ px, kind: 'half' });
    } else if (minor) out.push({ px, kind: 'minor' });
  }
  return out;
}

/** Snap to the ruler's eighth-centimetre steps. */
export const snapRuler = (px: number) => Math.round(px / (PX_PER_CM / 8)) * (PX_PER_CM / 8);

/** Where a text box's indents sit on its ruler (px from the text area's left). */
export function indentMarkers(el: Pick<SlideElement, 'indent' | 'firstIndent'>): { left: number; first: number } {
  const left = (el.indent ?? 0) * INDENT_PX;
  return { left, first: left + (el.firstIndent ?? 0) };
}

/**
 * Dragging an indent marker, as in PowerPoint: the first-line triangle moves the first line only;
 * the hanging triangle moves the other lines and leaves the first line where it is; the box under
 * it moves both.
 */
export function dragIndent(el: Pick<SlideElement, 'indent' | 'firstIndent'>, marker: 'first' | 'hanging' | 'left', to: number): Pick<SlideElement, 'indent' | 'firstIndent'> {
  const cur = indentMarkers(el);
  const pos = Math.max(0, to);
  let left = cur.left, first = cur.first;
  if (marker === 'first') first = pos;
  else if (marker === 'hanging') left = pos;
  else { first = Math.max(0, pos + (cur.first - cur.left)); left = pos; }
  const level = Math.round((left / INDENT_PX) * 1000) / 1000;
  const fi = Math.round((first - left) * 100) / 100;
  return { indent: level || undefined, firstIndent: fi || undefined };
}
