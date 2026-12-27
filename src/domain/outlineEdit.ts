// Outline view (보기 → 개요): typing in a slide's outline keeps each paragraph's formatting
// (DeckCraft 2bbfa3e2 … 8a000370, text.set with `outline: true`). The outline shows a box's lines as
// plain text — with one leading tab per list level for a box with its own paragraphs — and an edit
// there is matched back onto the old lines:
//   - an unchanged line (same text and level, preferring one under the same top-level heading, so a
//     moved section keeps duplicate lines' styles) keeps its paragraph and runs as they were;
//   - a reindented line (same text, other level) keeps them too, its level changed and an explicit
//     left margin shifted by one indent per level, as 들여쓰기 늘리기 does;
//   - an edited line keeps its paragraph's formatting and its runs, the typed characters taking the
//     format of the character before the edit point (the first character's when typed at the start);
//   - an inserted line takes the paragraph of the line above it (the one below at the start), and
//     the format of that line's end (start);
//   - a removed line goes; a line left empty keeps its format on an empty run, so text typed into it
//     again gets it back (DeckCraft keeps it on the paragraph's end mark).
import type { ElementParagraph, Slide, SlideElement, TextRun } from './types';
import { elementLines, insertLines, normalizeRuns, runHasFormat, slideLineRuns } from './richText';
import { INDENT_PX, MAX_LEVEL } from './textFormat';

interface OutlineLine { text: string; level: number }

/** How each new line came about: from old line `base` unchanged, reindented, edited, or inserted next to `base`. */
export type OutlineSource =
  | { kind: 'same' | 'reindent' | 'edit'; base: number }
  | { kind: 'insert'; base: number | null; after: boolean };

const sectionsOf = (lines: OutlineLine[]) => {
  let heading = '';
  return lines.map((l) => (l.level === 0 ? (heading = l.text) : heading));
};

/** Characters a line kept from another: common prefix plus common suffix. */
export function outlineOverlap(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  let p = 0;
  while (p < n && a[p] === b[p]) p++;
  let s = 0;
  while (s < n - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  return p + s;
}

/** Matches the new outline lines onto the old ones (see the file comment). */
export function matchOutline(old: OutlineLine[], next: OutlineLine[]): OutlineSource[] {
  const used = old.map(() => false);
  const src: (OutlineSource | null)[] = next.map(() => null);
  const oldSec = sectionsOf(old), newSec = sectionsOf(next);
  const tier = (key: (l: OutlineLine, sec: string) => string, kind: 'same' | 'reindent') => {
    const queues = new Map<string, number[]>();
    old.forEach((l, i) => {
      if (used[i]) return;
      const k = key(l, oldSec[i]);
      queues.set(k, [...(queues.get(k) ?? []), i]);
    });
    next.forEach((l, j) => {
      if (src[j]) return;
      const i = queues.get(key(l, newSec[j]))?.shift();
      if (i === undefined) return;
      used[i] = true;
      src[j] = { kind: old[i].level === l.level ? 'same' : kind, base: i };
    });
  };
  // Unchanged lines under the same heading, then anywhere at the same level, then at another level.
  tier((l, sec) => `${l.level}\u0000${sec}\u0000${l.text}`, 'same');
  tier((l) => `${l.level}\u0000${l.text}`, 'same');
  tier((l) => l.text, 'reindent');
  const anchored = src.map((s) => s?.base ?? null);

  // Each stretch of unmatched new lines is aligned, in order, with the unmatched old lines of the
  // gap it sits in; what is left over was inserted (new) or removed (old).
  for (let a = 0; a < next.length; a++) {
    if (src[a]) continue;
    let b = a;
    while (b + 1 < next.length && !src[b + 1]) b++;
    let lo = -1;
    for (let j = a - 1; j >= 0; j--) { const s = src[j]; if (s && s.kind !== 'insert') { lo = s.base; break; } }
    // The gap ends at the old line of the next kept line; when that one moved up (sections were
    // reordered), at the first old line kept further down the new outline.
    let nextBase: number | null = null;
    for (let j = b + 1; j < next.length; j++) if (anchored[j] !== null) { nextBase = anchored[j]; break; }
    let hi = old.length;
    if (nextBase !== null && nextBase > lo) hi = nextBase;
    else for (let j = b + 1; j < next.length; j++) { const i = anchored[j]; if (i !== null && i > lo && i < hi) hi = i; }
    const cands: number[] = [];
    for (let i = lo + 1; i < hi; i++) if (!used[i]) cands.push(i);
    const run = next.slice(a, b + 1);
    const m = run.length, k = cands.length;
    const dp = Array.from({ length: m + 1 }, () => new Array<number>(k + 1).fill(0));
    const score = (r: number, c: number) => 1 + outlineOverlap(run[r].text, old[cands[c]].text);
    for (let r = 1; r <= m; r++) for (let c = 1; c <= k; c++) dp[r][c] = Math.max(dp[r - 1][c], dp[r][c - 1], dp[r - 1][c - 1] + score(r - 1, c - 1));
    for (let r = m, c = k; r > 0 && c > 0;) {
      if (dp[r][c] === dp[r - 1][c - 1] + score(r - 1, c - 1)) {
        const i = cands[c - 1];
        used[i] = true;
        src[a + r - 1] = { kind: 'edit', base: i };
        r--; c--;
      } else if (dp[r][c] === dp[r - 1][c]) r--;
      else c--;
    }
    // Inserted lines: next to the line above, else the line below.
    for (let j = a; j <= b; j++) {
      if (src[j]) continue;
      let above: number | null = null;
      for (let q = j - 1; q >= 0; q--) { const s = src[q]; if (s && s.base !== null) { above = s.base; break; } }
      if (above !== null) { src[j] = { kind: 'insert', base: above, after: true }; continue; }
      let below: number | null = null;
      for (let q = j + 1; q < next.length; q++) { const s = src[q]; if (s && s.kind !== 'insert') { below = s.base; break; } }
      src[j] = { kind: 'insert', base: below ?? (old.length ? 0 : null), after: false };
    }
    a = b;
  }
  return src as OutlineSource[];
}

const formatOf = (r: TextRun): TextRun => { const { text: _t, ...f } = r; return { text: '', ...f }; };

/** The format of the character before `pos` (of the first character at 0); an empty line's kept format. */
function formatAt(runs: TextRun[], pos: number): TextRun {
  const at = pos > 0 ? pos - 1 : 0;
  let start = 0;
  for (const r of runs) {
    if (r.text && at >= start && at < start + r.text.length) return formatOf(r);
    start += r.text.length;
  }
  const last = [...runs].reverse().find((r) => r.text) ?? runs[0];
  return last ? formatOf(last) : { text: '' };
}

/** A line of only `f`: its text in one run, or an empty run keeping the format of a line left empty. */
const lineOf = (text: string, f: TextRun): TextRun[] => (text ? [{ ...f, text }] : runHasFormat(f) ? [f] : []);

/** The runs of a line edited from `oldText` to `text`: kept characters keep theirs, typed ones take the edit point's. */
export function editLineRuns(runs: TextRun[], oldText: string, text: string): TextRun[] {
  if (text === oldText) return runs;
  if (!oldText || !text) return lineOf(text, formatAt(runs, 0));
  const n = Math.min(oldText.length, text.length);
  let p = 0;
  while (p < n && oldText[p] === text[p]) p++;
  let s = 0;
  while (s < n - p && oldText[oldText.length - 1 - s] === text[text.length - 1 - s]) s++;
  const mid = text.slice(p, text.length - s);
  const typed = mid ? [[{ ...formatAt(runs, p), text: mid }]] : [[]];
  return normalizeRuns(insertLines([runs], p, oldText.length - s, typed).lines[0] ?? []);
}

/** The outline's lines: a box with its own paragraphs shows each with one leading tab per level. */
export function outlineText(el: Pick<SlideElement, 'text' | 'paragraphs'>): string {
  if (!el.paragraphs?.length) return el.text ?? '';
  return el.paragraphs.map((p) => '\t'.repeat(Math.max(0, Math.min(MAX_LEVEL, p.level ?? 0))) + p.text).join('\n');
}

const parseLines = (value: string, levels: boolean): OutlineLine[] => value.split('\n').map((line) => {
  if (!levels) return { text: line, level: 0 };
  const tabs = /^\t*/.exec(line)![0].length;
  return { text: line.slice(tabs), level: Math.min(MAX_LEVEL, tabs) };
});

/** Runs of each new line (as the old lines' runs were edited, kept or copied). */
function newRuns(oldLines: OutlineLine[], oldRuns: TextRun[][], next: OutlineLine[], src: OutlineSource[]): TextRun[][] {
  return next.map((l, j) => {
    const s = src[j];
    if (s.kind === 'insert') {
      if (s.base === null) return l.text ? [{ text: l.text }] : [];
      const runs = oldRuns[s.base];
      return lineOf(l.text, formatAt(runs, s.after ? oldLines[s.base].text.length : 0));
    }
    return editLineRuns(oldRuns[s.base], oldLines[s.base].text, l.text);
  });
}

const formatted = (runs: TextRun[]) => runs.some(runHasFormat);

/**
 * What typing `value` into a text box's outline leaves on it: its text, and its paragraphs (a box
 * with its own paragraphs) or runs, each line keeping its formatting. {} when nothing changes.
 */
export function outlineElementPatch(el: SlideElement, value: string): Partial<SlideElement> {
  if (value === outlineText(el)) return {};
  const paras = el.paragraphs?.length ? el.paragraphs : null;
  const oldRuns = elementLines(el);
  const oldLines: OutlineLine[] = paras ? paras.map((p) => ({ text: p.text, level: p.level ?? 0 })) : (el.text ?? '').split('\n').map((t) => ({ text: t, level: 0 }));
  const next = parseLines(value, !!paras);
  const src = matchOutline(oldLines, next);
  const runs = newRuns(oldLines, oldRuns, next, src);
  const text = next.map((l) => l.text).join('\n');
  if (!paras) return { text, runs: runs.some(formatted) ? runs : undefined };
  const paragraphs = next.map((l, j): ElementParagraph => {
    const s = src[j];
    if (s.kind === 'same') return paras[s.base];
    const base = s.base === null ? null : paras[s.base];
    const { runs: _r, text: _t, startAt: _s, ...style } = base ?? ({ text: '' } as ElementParagraph);
    const out: ElementParagraph = { ...style, ...(s.kind !== 'insert' && base?.startAt !== undefined ? { startAt: base.startAt } : {}), text: l.text };
    const from = base?.level ?? 0;
    if (l.level !== from && out.marginLeft !== undefined) out.marginLeft = Math.max(0, out.marginLeft + (l.level - from) * INDENT_PX);
    if (l.level) out.level = l.level; else delete out.level;
    if (formatted(runs[j])) out.runs = runs[j];
    return out;
  });
  return { text, paragraphs, runs: undefined };
}

/** What typing `value` into a slide's own text in the outline leaves on it: each line keeping its runs. */
export function outlineSlideTextPatch(slide: Pick<Slide, 'text' | 'textRuns'>, value: string): Pick<Slide, 'text' | 'textRuns'> {
  if (value === slide.text) return { text: slide.text, textRuns: slide.textRuns };
  const oldLines = parseLines(slide.text, false);
  const oldRuns = slideLineRuns(slide).map((r, i) => r ?? (oldLines[i].text ? [{ text: oldLines[i].text }] : []));
  const next = parseLines(value, false);
  const runs = newRuns(oldLines, oldRuns, next, matchOutline(oldLines, next));
  return { text: value, textRuns: runs.some(formatted) ? runs : undefined };
}

/**
 * Tab / Shift+Tab in the outline of a box with its own paragraphs: one level deeper (shallower) for
 * every line the selection [start, end) touches. Null when no line changes.
 */
export function outlineIndent(value: string, start: number, end: number, back: boolean): { value: string; start: number; end: number } | null {
  const last = Math.max(start, end - (end > start ? 1 : 0));
  const edits: number[] = [];
  let at = 0;
  const out = value.split('\n').map((line) => {
    const s = at;
    at += line.length + 1;
    if (s > last || s + line.length < start) return line;
    const tabs = /^\t*/.exec(line)![0].length;
    if (back ? tabs === 0 : tabs >= MAX_LEVEL) return line;
    edits.push(s);
    return back ? line.slice(1) : '\t' + line;
  });
  if (!edits.length) return null;
  // An added tab moves a position at or after it; a removed one moves positions after it.
  const map = (x: number) => edits.reduce((n, pos) => n + (back ? (pos < x ? -1 : 0) : pos <= x ? 1 : 0), x);
  return { value: out.join('\n'), start: map(start), end: map(end) };
}
