// DeckCraft table sync (4ca6a795, insert-column family 76c05c12 … 41063f36): Insert Left / Right copies the
// neighbour column's width and formatting, the table grows by the new column, a deleted column narrows it,
// and a resize of a row or column the table doesn't have changes nothing.
import { describe, expect, it } from 'vitest';
import { editTable, newTable, type TableData } from '../src/engine';
import { setTrackSize, trackSizes, widthAfterColumnEdit } from '../src/domain/tableBorders';

const table = (): TableData => {
  const t = newTable(2, 3)!;
  t.cols = [1, 2, 1];
  t.rows[0][1] = { ...t.rows[0][1], text: '머리', fill: '#ff0000', bold: true, align: 'center', anchor: 'bottom', runs: [[{ text: '머리', bold: true }]] } as TableData['rows'][0][0];
  return t;
};

describe('table columns (DeckCraft table.insertColumn*)', () => {
  it('a new column takes its neighbour\'s width and look, not its text, and the table grows by it', () => {
    const t = table();
    const next = editTable(t, 'insertColRight', 0, 1)!;
    expect(next.cols).toEqual([1, 2, 2, 1]);
    expect(next.rows[0][2]).toMatchObject({ text: '', fill: '#ff0000', bold: true, align: 'center', anchor: 'bottom' });
    expect(next.rows[0][2].runs).toBeUndefined();
    expect(next.rows[0][1].text).toBe('머리');
    // 800 px wide: the columns were 200/400/200; the new one is 400 and the others stay.
    const w = widthAfterColumnEdit(t, next, 800);
    expect(w).toBe(1200);
    expect(trackSizes(next.cols, 4, w)).toEqual([200, 400, 400, 200]);
    const left = editTable(t, 'insertColLeft', 0, 1)!;
    expect(left.cols).toEqual([1, 2, 2, 1]);
    expect(left.rows[0][1].fill).toBe('#ff0000');
    expect(left.rows[0][2].text).toBe('머리');
  });

  it('a deleted column narrows the table by its width', () => {
    const t = table();
    const next = editTable(t, 'deleteCol', 0, 1)!;
    expect(widthAfterColumnEdit(t, next, 800)).toBe(400);
  });

  it('a covered neighbour is formatted as its merge anchor', () => {
    const t = newTable(3, 3)!;
    t.rows[0][0] = { ...t.rows[0][0], text: 'A', fill: '#00ff00' };
    const m = editTable(t, 'merge', 0, 0, 1, 1)!;
    const next = editTable(m, 'insertColRight', 0, 1)!;
    expect(next.rows[0][2].fill).toBe('#00ff00');
    expect(next.rows[1][2].fill).toBe('#00ff00');
    expect(next.rows[2][2].fill).toBeUndefined();
    expect(next.rows[0][2].text).toBe('');
  });

  it('a resize of a row or column the table does not have is refused (4ca6a795)', () => {
    const t = table();
    expect(setTrackSize(t, 'col', 3, 100, 800)).toEqual({ table: t, total: 800 });
    expect(setTrackSize(t, 'row', 99, 100, 400).table).toBe(t);
  });
});
