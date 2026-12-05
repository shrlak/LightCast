// DeckCraft c405f40 sync, text: tab stops past the right margin and tabs that wrap with their aligned text (#1663:
// 89a2746e, fface303, cbbc3347, 1f4a7afc, e662477f, e770e72f, 55427463, e3423744, 5cc5d9b8), the superscript /
// subscript keys (39d54845), formatting set on an empty shape (3e221ccb, c8b0ea54), the font toggles on a selected
// table cell (6b766e8d) and AutoCorrect's Undo (2359e5c0, 0b1399df).
import { describe, expect, it } from 'vitest';
import { DEFAULT_TAB, layoutTabLine, tabAdvance, takesAlignedStop, wrappedLineStart, type TabStop } from '../src/domain/tabStops';
import { scriptShortcut } from '../src/domain/textFormat';
import { emptyBoxFormat, withRichLines } from '../src/domain/richText';
import { patchElement } from '../src/domain/templates/convert';
import { cellFont, firstSelectedCell, formatCells, isCellFontKey } from '../src/domain/tableCellFormat';
import { DEFAULT_AUTOCORRECT, autoCorrectAt } from '../src/domain/autoCorrect';
import type { TableCell, TableData } from '../src/engine';
import type { SlideElement } from '../src/domain/types';

const seg = (w: number, dec = w, vis?: number) => ({ w, dec, ...(vis !== undefined ? { vis } : {}) });
const stop = (pos: number, align: TabStop['align']): TabStop => ({ pos, align });

describe('a centre or decimal stop past the right margin keeps its text inside it (#1663)', () => {
  it('right-aligned text after a stop past the edge ends at the edge (89a2746e, already in LightCast)', () => {
    expect(tabAdvance(0, [stop(1400, 'right')], DEFAULT_TAB, seg(200), { right: 1200 })).toBe(1000);
  });
  it('centred and decimal text end at the edge too (fface303)', () => {
    // Centred: the stop moves in by half the text, so the text runs 1000 … 1200.
    expect(tabAdvance(0, [stop(1400, 'center')], DEFAULT_TAB, seg(200), { right: 1200 })).toBe(1000);
    // Decimal "123.45": 120 px before the point, 80 after it; the point sits at 1120 and the text ends at 1200.
    expect(tabAdvance(0, [stop(1400, 'decimal')], DEFAULT_TAB, seg(200, 120), { right: 1200 })).toBe(1000);
  });
  it('stops inside the margin stay where they are set, and stops are chosen where they are set (cbbc3347)', () => {
    expect(tabAdvance(0, [stop(600, 'center')], DEFAULT_TAB, seg(200), { right: 1200 })).toBe(500);
    expect(tabAdvance(0, [stop(1190, 'decimal')], DEFAULT_TAB, seg(200, 120), { right: 1200 })).toBe(1070);
    // Set at 1300, it takes effect at 1100 for 200 px of centred text: still the stop a tab at 1150 goes to,
    // and it never moves back.
    expect(tabAdvance(1150, [stop(1300, 'center')], DEFAULT_TAB, seg(200), { right: 1200 })).toBe(0);
    // No real edge: no clamping.
    expect(tabAdvance(0, [stop(1400, 'center')], DEFAULT_TAB, seg(200))).toBe(1300);
  });
  it('a centre stop past the edge is compared with the hanging indent where it takes effect', () => {
    // At the 120 px edge with 40 px of text, the centre stop takes effect at 100, before the 160 px hang: it wins.
    expect(tabAdvance(0, [stop(1400, 'center')], DEFAULT_TAB, seg(40), { hang: 160, right: 120 })).toBe(80);
  });
  it('only right, centre and decimal stops count as aligned (5cc5d9b8)', () => {
    expect(takesAlignedStop(0, [stop(100, 'left')])).toBe(false);
    expect(takesAlignedStop(0, [])).toBe(false);
    expect(takesAlignedStop(0, [stop(100, 'right')])).toBe(true);
    expect(takesAlignedStop(150, [stop(100, 'right')])).toBe(false);
    expect(takesAlignedStop(Number.NaN, [stop(100, 'center')])).toBe(false);
  });
});

describe('a tab moves to the next line with the aligned text after it (#1663)', () => {
  const line = { right: 400 };
  it('when the text does not fit what is left of the line but fits on a fresh one (1f4a7afc, e662477f)', () => {
    // "leading text here\tAligned", a right stop past the 400 px edge.
    const r = layoutTabLine(0, [seg(300), seg(150)], [stop(500, 'right')], DEFAULT_TAB, line, 0);
    expect(r.breaks).toEqual([true]);
    expect(r.x[1] + 150).toBe(400);
    // Without where the wrapped lines start (a box that does not wrap), nothing moves.
    expect(layoutTabLine(0, [seg(300), seg(150)], [stop(500, 'right')], DEFAULT_TAB, line).breaks).toEqual([false]);
  });
  it('trailing spaces alone do not move it (e770e72f, 55427463)', () => {
    expect(layoutTabLine(0, [seg(300), seg(160, 160, 90)], [stop(500, 'right')], DEFAULT_TAB, line, 0).breaks).toEqual([false]);
    expect(layoutTabLine(0, [seg(300), seg(160, 160, 110)], [stop(500, 'right')], DEFAULT_TAB, line, 0).breaks).toEqual([true]);
  });
  it('a segment that cannot fit with its tab on a fresh line stays and wraps as usual', () => {
    expect(layoutTabLine(0, [seg(300), seg(450)], [stop(500, 'right')], DEFAULT_TAB, line, 0).breaks).toEqual([false]);
  });
  it('left and default tabs still wrap between the words after them (5cc5d9b8)', () => {
    for (const stops of [[], [stop(250, 'left')]]) {
      expect(layoutTabLine(0, [seg(200), seg(250)], stops, DEFAULT_TAB, line, 0).breaks).toEqual([false]);
    }
  });
  it('a tab running past the edge itself starts the next line at its first stop there', () => {
    const r = layoutTabLine(0, [seg(380), seg(50)], [], DEFAULT_TAB, line, 0);
    expect(r.breaks).toEqual([true]);
    expect(r.x[1]).toBe(DEFAULT_TAB);
    // Wrapped lines start at the paragraph's margin: the fresh line's tab is measured from there, without the hang.
    const h = layoutTabLine(0, [seg(380), seg(50)], [], DEFAULT_TAB, { ...line, hang: 54 }, 54);
    expect(h.x[1]).toBe(DEFAULT_TAB);
  });
  it('a tab that is the first thing on its line stays', () => {
    expect(layoutTabLine(0, [seg(0), seg(390)], [stop(500, 'right')], DEFAULT_TAB, line, 0).breaks).toEqual([false]);
  });
  it('the wrapped lines of a paragraph start at its margin', () => {
    const el = { paragraphs: [{ text: 'a\tb', marginLeft: 54, firstIndent: -54 }], indent: 1 } as SlideElement;
    expect(wrappedLineStart(el, 0)).toBeGreaterThan(54);
    expect(wrappedLineStart({ ...el, margins: [10, 10, 10, 10] }, 0)).toBe(54);
  });
});

describe('superscript and subscript keys (39d54845): already in LightCast', () => {
  it('Ctrl+Shift+= (the + it arrives as) is 위 첨자, Ctrl+= is 아래 첨자', () => {
    expect(scriptShortcut('+', true)).toBe('super');
    expect(scriptShortcut('=', true)).toBe('super');
    expect(scriptShortcut('+', false)).toBe('super');
    expect(scriptShortcut('=', false)).toBe('sub');
    expect(scriptShortcut('-', false)).toBeNull();
  });
});

describe('formatting set on an empty shape survives the text set or typed next (3e221ccb, c8b0ea54)', () => {
  const empty = { id: 'e', kind: 'shape', shape: 'rect', x: 0, y: 0, w: 300, h: 60, text: '' } as SlideElement;
  it('set while typing in the empty box, it goes to the box, so the typed text has it', () => {
    const box = emptyBoxFormat({ fontSize: 60, bold: true, weight: undefined, baseline: 'super', link: 'x' })!;
    expect(box).toEqual({ fontSize: 60, bold: true, weight: undefined });
    const formatted = patchElement(empty, box);
    const typed = { ...formatted, ...withRichLines(formatted, [[{ text: 'Hi' }]]) };
    expect(typed).toMatchObject({ text: 'Hi', fontSize: 60, bold: true });
    expect(emptyBoxFormat({ baseline: 'sub' })).toBeNull();
  });
  it('the text set next keeps it, also after the box was emptied', () => {
    const formatted = patchElement(empty, { fontSize: 60, bold: true });
    const set = patchElement(formatted, { text: 'Hello' });
    expect(set).toMatchObject({ text: 'Hello', fontSize: 60, bold: true });
    const again = patchElement(patchElement(set, { text: '' }), { text: 'Again' });
    expect(again).toMatchObject({ text: 'Again', fontSize: 60, bold: true });
  });
});

describe('the font toggles read and set the selected table cells (6b766e8d)', () => {
  const cell = (text: string): TableCell => ({ text, span: 1, rowSpan: 1 });
  const table = (): TableData => ({
    rows: [[cell(''), cell('b')], [cell('c'), cell('d')]], cols: [1, 1], heights: [1, 1], style: 'medium2',
    firstRow: false, firstCol: false, lastRow: false, lastCol: false, bandRow: false, bandCol: false,
  });
  it('a second Bold on the selected cells turns it off again; cells outside the range keep theirs', () => {
    const range = { r: 0, c: 0, r1: 0, c1: 1 };
    let t = formatCells(table(), range, { bold: true });
    expect([t.rows[0][0].bold, t.rows[0][1].bold, t.rows[1][0].bold]).toEqual([true, true, undefined]);
    expect(cellFont(firstSelectedCell(t, range)).bold).toBe(true);
    t = formatCells(t, range, { bold: !cellFont(firstSelectedCell(t, range)).bold });
    expect([t.rows[0][0].bold, t.rows[0][1].bold, t.rows[1][0].bold]).toEqual([false, false, undefined]);
  });
  it('italic and underline go on the cell text as runs; the state reads the first selected cell', () => {
    const t = formatCells(table(), { r: 1, c: 1, r1: 0, c1: 1 }, { italic: true, underline: true });
    expect(t.rows[0][1].runs).toEqual([[{ text: 'b', italic: true, underline: true }]]);
    expect(t.rows[0][0].runs).toBeUndefined();
    expect(cellFont(firstSelectedCell(t, { r: 1, c: 1, r1: 0, c1: 1 }))).toMatchObject({ italic: true, underline: true, bold: false });
    // A cell whose runs are bold: the cell's Bold replaces theirs.
    const mixed = { ...table(), rows: [[{ ...cell('ab'), runs: [[{ text: 'a', bold: true }, { text: 'b' }]] }]] };
    expect(cellFont(firstSelectedCell(mixed, { r: 0, c: 0, r1: 0, c1: 0 })).bold).toBe(true);
    const off = formatCells(mixed, { r: 0, c: 0, r1: 0, c1: 0 }, { bold: false });
    expect(off.rows[0][0]).toMatchObject({ bold: false, runs: [[{ text: 'a' }, { text: 'b' }]] });
  });
  it('with the table frame selected (the untouched first-cell range) every cell is formatted, as in PowerPoint', () => {
    const t = formatCells(table(), { r: 0, c: 0, r1: 0, c1: 0 }, { bold: true });
    expect(t.rows.flat().map((c) => c.bold)).toEqual([true, true, true, true]);
  });
  it('a range past the table reads its last cell; the keys a cell takes', () => {
    const t = formatCells(table(), { r: 1, c: 1, r1: 1, c1: 1 }, { color: '#ff0000' });
    expect(cellFont(firstSelectedCell(t, { r: 5, c: 5, r1: 6, c1: 6 })).color).toBe('#ff0000');
    expect(['bold', 'italic', 'underline', 'strike', 'color'].every(isCellFontKey)).toBe(true);
    expect(isCellFontKey('fontSize')).toBe(false);
  });
});

describe('AutoCorrect: Undo takes back only the correction (2359e5c0, 0b1399df)', () => {
  it('the correction replaces the word only, so the typed space stays when it is undone', () => {
    expect(autoCorrectAt(DEFAULT_AUTOCORRECT, 'hello ', 6, true)).toEqual({ kind: 'replace', start: 0, end: 5, text: 'Hello' });
  });
  it('a punctuation mark already corrected the word: the space after it does not correct it again', () => {
    expect(autoCorrectAt(DEFAULT_AUTOCORRECT, 'So teh,', 7, true)).toEqual({ kind: 'replace', start: 3, end: 6, text: 'the' });
    // Undone to "teh," and a space typed: left as it is.
    expect(autoCorrectAt(DEFAULT_AUTOCORRECT, 'So teh, ', 8, true)).toBeNull();
    // Text that came in one piece still has its punctuation looked past.
    expect(autoCorrectAt(DEFAULT_AUTOCORRECT, 'So teh, ', 8, false)).toEqual({ kind: 'replace', start: 3, end: 6, text: 'the' });
  });
});
