// DeckCraft sync 17 (720c81d..e330d6e), editor: Find marks its current match on the slide (1ccf0828), a Shift
// press on a selected object keeps the selection together for the drag (24074e41), and a column inserted from the
// Table Layout ribbon keeps the table's width (927ec4fc).
import { describe, expect, it } from 'vitest';
import { spanInPieces } from '../src/ui/ppt/findHighlight';
import { modifierPress } from '../src/domain/canvasGestures';
import { tableLayoutAction, trackSizes } from '../src/domain/tableBorders';
import { newTable } from '../src/engine';

describe('Find marks the current match where it is drawn (DeckCraft 1ccf0828)', () => {
  it('maps the match into the drawn pieces, across runs and lines', () => {
    // One line drawn as three runs: "Amazing " "grace" " how sweet".
    expect(spanInPieces([['Amazing ', 'grace', ' how sweet']], 'Amazing grace how sweet', 8, 13)).toEqual({ from: [1, 0], to: [1, 5] });
    // A match across a run boundary.
    expect(spanInPieces([['Amazing ', 'grace']], 'Amazing grace', 4, 10)).toEqual({ from: [0, 4], to: [1, 2] });
    // Two lines: offsets count the line break, the pieces do not hold it.
    expect(spanInPieces([['첫 줄'], ['둘째 줄']], '첫 줄\n둘째 줄', 4, 6)).toEqual({ from: [1, 0], to: [1, 2] });
  });

  it('an empty line drawn as a no-break space counts as empty', () => {
    expect(spanInPieces([['a'], [' '], ['bc']], 'a\n\nbc', 3, 5)).toEqual({ from: [2, 0], to: [2, 2] });
    // One text node for the whole text (a plain box drawn pre-wrap).
    expect(spanInPieces([['a\n\nbc']], 'a\n\nbc', 3, 5)).toEqual({ from: [0, 3], to: [0, 5] });
  });

  it('marks nothing when the drawing does not spell the stored text, or the span is empty or past the end', () => {
    // Chords taken out, a field shown as its value: the characters differ.
    expect(spanInPieces([['Amazing grace']], '[G]Amazing grace', 3, 10)).toBeNull();
    expect(spanInPieces([['12:30']], '{time}', 0, 2)).toBeNull();
    expect(spanInPieces([['abc']], 'abc', 2, 2)).toBeNull();
    expect(spanInPieces([['abc']], 'abc', 1, 9)).toBeNull();
  });
});

describe('Shift-drag keeps the selected objects together (DeckCraft 24074e41)', () => {
  const plain = { shift: false, ctrl: false, meta: false, alt: false };
  const sel = ['pic1', 'pic2'];

  it('Shift on a selected object keeps the selection for the drag and deselects it only on a click', () => {
    const press = modifierPress(sel, 'pic2', ['pic2'], true, { ...plain, shift: true }, false);
    expect(press.selection).toBe(sel);
    expect(press.drag).toBe(true);
    expect(press.onClick).toEqual(['pic1']);
  });

  it('a group member takes its whole group out on the click', () => {
    const press = modifierPress(['a', 'g1', 'g2'], 'g1', ['g1', 'g2'], true, { ...plain, shift: true }, false);
    expect(press.onClick).toEqual(['a']);
  });

  it('Ctrl / ⌘, Shift with Alt and a locked object still toggle at once', () => {
    for (const mods of [{ ...plain, ctrl: true }, { ...plain, meta: true }, { ...plain, shift: true, ctrl: true }, { ...plain, shift: true, alt: true }]) {
      expect(modifierPress(sel, 'pic2', ['pic2'], true, mods, false)).toEqual({ selection: ['pic1'], drag: false, onClick: null });
    }
    expect(modifierPress(sel, 'pic2', ['pic2'], true, { ...plain, shift: true }, true)).toEqual({ selection: ['pic1'], drag: false, onClick: null });
  });

  it('Shift on an object not selected adds it and drags them all', () => {
    expect(modifierPress(['pic1'], 'pic2', ['pic2'], false, { ...plain, shift: true }, false)).toEqual({ selection: ['pic1', 'pic2'], drag: true, onClick: null });
  });
});

describe('Table Layout › Insert Left / Right keeps the table width (DeckCraft 927ec4fc)', () => {
  const table = () => { const t = newTable(1, 2)!; t.cols = [110, 190]; t.rows[0][0] = { ...t.rows[0][0], text: 'A' }; t.rows[0][1] = { ...t.rows[0][1], text: 'B' }; return t; };

  for (const [a, texts] of [['insertColLeft', ['A', '', 'B']], ['insertColRight', ['A', 'B', '']]] as const) {
    it(`${a} of the second column: three columns in the same 300 px, the new one as wide as its neighbour`, () => {
      const done = tableLayoutAction(table(), a, 0, 1, 0, 1, 300)!;
      expect(done.w).toBe(300);
      expect(done.table.rows[0].map((c) => c.text)).toEqual(texts);
      const sizes = trackSizes(done.table.cols, 3, done.w);
      expect(sizes.reduce((x, y) => x + y, 0)).toBeCloseTo(300, 6);
      expect(done.table.cols.reduce((x, y) => x + y, 0)).toBeCloseTo(300, 6);
      // 110 : 190 : 190 shrunk into 300 px.
      const k = 300 / 490;
      expect(sizes[0]).toBeCloseTo(110 * k, 6);
      expect(sizes[a === 'insertColLeft' ? 1 : 2]).toBeCloseTo(190 * k, 6);
    });
  }

  it('Delete Columns still narrows the table by the column', () => {
    const done = tableLayoutAction(table(), 'deleteCol', 0, 1, 0, 1, 300)!;
    expect(done.w).toBeCloseTo(110, 2);
  });
});
