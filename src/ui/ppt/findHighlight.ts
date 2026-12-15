// Find's current match marked on the slide being edited (DeckCraft 1ccf0828): a paint-only mark (the CSS Custom
// Highlight API), apart from the object selection and the text being typed. The dialog owns its lifetime: it shows
// while its query and options are unchanged, the presentation is as it was when the match was found and that slide
// is the one being edited.
import { useEffect } from 'react';
import { parseFindKey, type FindMatch } from '../../domain/findReplace';

const NAME = 'lc-find';
/** What an empty line is drawn with, so it keeps its height. */
const EMPTY_LINE = ' ';

/**
 * Where [start, end) of a stored text (lines joined by \n) lies in the text pieces it is drawn with — one list of
 * pieces per drawn line, or one list for the whole text — as [piece, offset] into the pieces read in order. Null
 * when the drawn pieces do not spell the stored text (chords taken out, a field shown as its value, tab layout…),
 * so a mark never lands on the wrong characters, or when the span is empty or past the end.
 */
export function spanInPieces(lines: string[][], stored: string, start: number, end: number): { from: [number, number]; to: [number, number] } | null {
  const drawn = lines.map((pieces) => (pieces.join('') === EMPTY_LINE ? [] : pieces));
  if (drawn.map((pieces) => pieces.join('')).join('\n') !== stored || !(start < end) || start < 0 || end > stored.length) return null;
  const flat: { at: number; len: number; index: number }[] = [];
  let at = 0, index = 0;
  for (const pieces of lines) {
    const empty = pieces.join('') === EMPTY_LINE;
    for (const piece of pieces) {
      if (!empty && piece.length) flat.push({ at, len: piece.length, index });
      if (!empty) at += piece.length;
      index++;
    }
    at += 1;
  }
  const first = flat.find((p) => p.at + p.len > start);
  const last = [...flat].reverse().find((p) => p.at < end);
  if (!first || !last) return null;
  return { from: [first.index, Math.max(0, start - first.at)], to: [last.index, Math.min(end, last.at + last.len) - last.at] };
}

const textNodes = (group: Element): Text[] => {
  const out: Text[] = [];
  const walk = document.createTreeWalker(group, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest('.list-marker') && group.contains(n.parentElement.closest('.list-marker')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walk.nextNode(); n; n = walk.nextNode()) out.push(n as Text);
  return out;
};

/** The drawn lines of one searched text on the editing canvas, or null when Find cannot mark it there. */
function drawnLines(canvas: Element, key: string): Element[] | null {
  const k = parseFindKey(key);
  const box = canvas.querySelector('[data-slide-text-box]');
  switch (k.field) {
    case 'el': {
      if (!k.elementId) return null;
      const id = CSS.escape(k.elementId);
      const root = canvas.querySelector(`[data-text-element="${id}"], [data-shape-text="${id}"]`);
      if (!root) return null;
      const paras = [...root.children].filter((c) => c.hasAttribute('data-para'));
      return paras.length ? paras : [root];
    }
    case 'title': { const t = box?.querySelector(':scope > .slide-title'); return t ? [t] : null; }
    case 'text': return box ? [...box.children].filter((c) => !c.classList.contains('slide-title') && !c.hasAttribute('data-slide-subtext')) : null;
    case 'subtext': { const sub = box?.querySelector(':scope > [data-slide-subtext]'); return sub ? [...sub.children] : null; }
    default: return null;
  }
}

/** The range of the match on the canvas, or null. */
export function matchRange(canvas: Element, match: FindMatch, stored: string): Range | null {
  const lines = drawnLines(canvas, match.key);
  if (!lines?.length) return null;
  const nodes = lines.map(textNodes);
  const span = spanInPieces(nodes.map((l) => l.map((n) => n.data)), stored, match.start, match.end);
  if (!span) return null;
  const flat = nodes.flat();
  const range = document.createRange();
  range.setStart(flat[span.from[0]], span.from[1]);
  range.setEnd(flat[span.to[0]], span.to[1]);
  return range;
}

const registry = () => (typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined' ? CSS.highlights : null);

/**
 * Marks `match` (whose text is `stored`) on the slide being edited while it is given; null takes the mark away. The
 * slide redraws (a picture loading, the text fitted) are followed, so the mark stays on the characters.
 */
export function useFindMark(match: FindMatch | null, stored: string) {
  const key = match ? `${match.key}|${match.start}|${match.end}` : '';
  useEffect(() => {
    const reg = registry();
    if (!reg || !match) return;
    const canvas = document.querySelector('.ce-root');
    if (!canvas) return;
    let frame = 0;
    const paint = () => {
      frame = 0;
      const range = matchRange(canvas, match, stored);
      if (range) reg.set(NAME, new Highlight(range));
      else reg.delete(NAME);
    };
    paint();
    const watch = new MutationObserver(() => { if (!frame) frame = requestAnimationFrame(paint); });
    watch.observe(canvas, { subtree: true, childList: true, characterData: true });
    return () => { watch.disconnect(); if (frame) cancelAnimationFrame(frame); reg.delete(NAME); };
  }, [key, stored]); // eslint-disable-line react-hooks/exhaustive-deps
}
