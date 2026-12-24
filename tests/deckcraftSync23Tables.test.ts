// DeckCraft: a table or chart is never rotated or flipped (31f794a3, d188f9f8), and a table's cell
// selection is bound to the table it was picked in (9017ba41, b8b2df34, 05f60c6e).
import { describe, expect, it } from 'vitest';
import { canTurn, flipSelection, groupSelection, makeChart, makeTable, rotateSelection } from '../src/domain/editOps';
import { holdsTableOrChart, resizeFlip, sizeUnit } from '../src/domain/shapeOps';
import { editCells, rangeFor, type TableRange } from '../src/domain/tableBorders';
import type { SlideElement } from '../src/domain/types';

const rect = (id: string, x = 0, y = 0, more: Partial<SlideElement> = {}): SlideElement => ({ id, kind: 'shape', shape: 'rect', x, y, w: 100, h: 100, ...more });
const table = (id: string, more: Partial<SlideElement> = {}): SlideElement => ({ ...makeTable(2, 2)!, id, x: 300, y: 300, w: 200, h: 100, ...more });
const chart = (id: string, more: Partial<SlideElement> = {}): SlideElement => ({ ...makeChart('column'), id, x: 300, y: 300, w: 200, h: 100, ...more });

describe('tables and charts refuse rotation and flip (31f794a3, d188f9f8)', () => {
  for (const [name, make] of [['table', table], ['chart', chart]] as const) {
    it(`회전 and 대칭 leave a ${name} (and a group holding one) alone`, () => {
      const els = [rect('r'), make('t')];
      expect(holdsTableOrChart([els[1]])).toBe(true);
      expect(canTurn(els, ['t'])).toBe(false);
      expect(rotateSelection(els, ['t'], 90)).toBe(els);
      expect(rotateSelection(els, ['t'], -90)).toBe(els);
      expect(flipSelection(els, ['t'], 'horizontal')).toBe(els);
      expect(flipSelection(els, ['t'], 'vertical')).toBe(els);
      // With another object selected, nothing turns either.
      expect(rotateSelection(els, ['r', 't'], 90)).toBe(els);
      const grouped = groupSelection(els, ['r', 't']);
      expect(canTurn(grouped, ['r'])).toBe(false);
      expect(rotateSelection(grouped, ['r'], 90)).toBe(grouped);
      expect(flipSelection(grouped, ['r'], 'horizontal')).toBe(grouped);
    });

    it(`크기 및 위치 refuses a new angle on a ${name} but takes the current one or 0`, () => {
      const els = [make('t')];
      expect(sizeUnit(els, ['t'], { rot: 30, x: 50 })).toBe(els);
      const moved = sizeUnit(els, ['t'], { x: 50, rot: 0 });
      expect(moved[0].x).toBe(50);
      expect(moved[0].rotation).toBeUndefined();
      // A stored angle outside 0..360 (or not whole) is compared normalized.
      const odd = [make('t', { rotation: -10 })];
      expect(sizeUnit(odd, ['t'], { x: 20, rot: 350 })[0].x).toBe(20);
      expect(sizeUnit(odd, ['t'], { x: 20, rot: -10 })[0].x).toBe(20);
      const tenth = [make('t', { rotation: 0.1 })];
      expect(sizeUnit(tenth, ['t'], { x: 20, rot: 0.1 })[0].x).toBe(20);
      expect(sizeUnit(tenth, ['t'], { rot: 0 })[0].rotation).toBeUndefined();
    });
  }

  it('other objects still rotate, flip and take any angle', () => {
    const els = [rect('r')];
    expect(canTurn(els, ['r'])).toBe(true);
    expect(rotateSelection(els, ['r'], 90)[0].rotation).toBe(90);
    expect(flipSelection(els, ['r'], 'horizontal')[0].flipH).toBe(true);
    expect(sizeUnit(els, ['r'], { rot: 30 })[0].rotation).toBe(30);
  });

  it('a resize past the opposite edge moves a table or chart across without a flip', () => {
    const box = { x: 100, y: 100, w: 100, h: 50 };
    const flipped = resizeFlip(box, 'e', -150, 0, false, false, 4);
    expect(flipped.flipH).toBe(true);
    const across = resizeFlip(box, 'e', -150, 0, false, false, 4, true);
    expect(across).toMatchObject({ x: flipped.x, w: flipped.w });
    expect(across.flipH).toBeFalsy();
    expect(across.flipV).toBeFalsy();
    expect(across.w).toBeCloseTo(50);
    expect(resizeFlip(box, 's', 0, -120, false, false, 4, true).flipV).toBeFalsy();
  });
});

describe('a cell selection belongs to its table (9017ba41, b8b2df34, 05f60c6e)', () => {
  const picked: TableRange = { r: 1, c: 1, r1: 1, c1: 1, id: 'a' };

  it('a range picked in one table is not applied to another', () => {
    expect(rangeFor(picked, 'a')).toEqual({ r: 1, c: 1, r1: 1, c1: 1 });
    expect(rangeFor(picked, 'b')).toEqual({ r: 0, c: 0, r1: 0, c1: 0 });
    // The range before any cell is picked (no table) is the first cell of whichever table.
    expect(rangeFor({ r: 1, c: 1, r1: 1, c1: 1 }, 'a')).toEqual({ r: 0, c: 0, r1: 0, c1: 0 });
  });

  it('a table command edits only the cells picked in its own table', () => {
    const t = table('b').table!;
    const shaded = editCells(t, rangeFor(picked, 'b'), (cell) => ({ ...cell, fill: '#FF0000' }));
    expect(shaded.rows[0][0].fill).toBe('#FF0000');
    expect(shaded.rows[1][1].fill).toBeUndefined();
    const own = editCells(t, rangeFor({ ...picked, id: 'b' }, 'b'), (cell) => ({ ...cell, fill: '#FF0000' }));
    expect(own.rows[1][1].fill).toBe('#FF0000');
    expect(own.rows[0][0].fill).toBeUndefined();
  });
});
