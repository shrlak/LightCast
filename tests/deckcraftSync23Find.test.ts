// DeckCraft 3551bfe..: explicit replacement locations are checked as a whole before any text changes (5367d7fa,
// 2530866f, e27bb2fd, ea3de67d), and a multi-file open keeps the first failed file's status while later files are read
// (16f02db9, 2241997d).
import { describe, expect, it } from 'vitest';
import type { Presentation, Slide, SlideElement } from '../src/domain/types';
import { findText } from '../src/engine';
import { findItems, findKey, matchesValid, replaceMatches, type FindMatch } from '../src/domain/findReplace';
import { importFilesWithSummary } from '../src/ui/importSummary';

const s = (id: string, more: Partial<Slide> = {}): Slide => ({ id, group: 'G', text: '', ...more });
const pres = (slides: Slide[]): Presentation => ({ id: 'p', title: 'P', themeId: 't', slides } as unknown as Presentation);
const box = (more: Partial<SlideElement>): SlideElement => ({ id: 'b', kind: 'text', x: 0, y: 0, w: 100, h: 50, ...more });
const table = { rows: [[{ text: 'grace cell' }, { text: 'x' }]], cols: [50, 50], heights: [20], style: '', firstRow: true, firstCol: false, lastRow: false, lastCol: false, bandRow: true, bandCol: false };
const deck = () => pres([
  s('s1', { text: 'Amazing grace', notes: 'grace note', elements: [box({ text: 'Grace box' }), { ...box({ id: 't' }), kind: 'table', table }] }),
  s('s2', { title: 'grace' }),
]);

describe('Replace / Replace All are all or nothing (5367d7fa, 2530866f, e27bb2fd, ea3de67d)', () => {
  it('replaces every current match of every kind of text', () => {
    const p = deck();
    const hits = findText(findItems(p), 'grace');
    expect(hits).toHaveLength(5);
    expect(matchesValid(p.slides, hits, 'grace')).toBe(true);
    const out = replaceMatches(p.slides, hits, 'love', 'grace');
    expect(out[0].text).toBe('Amazing love');
    expect(out[0].notes).toBe('love note');
    expect(out[0].elements![0].text).toBe('love box');
    expect(out[0].elements![1].table!.rows[0][0].text).toBe('love cell');
    expect(out[1].title).toBe('love');
  });

  it('one stale location among valid ones leaves every text unchanged', () => {
    const p = deck();
    const hits = findText(findItems(p), 'grace');
    const bad: FindMatch[][] = [
      [{ key: findKey({ slideId: 'gone', field: 'text' }), start: 0, end: 5 }], // slide deleted
      [{ key: findKey({ slideId: 's1', field: 'el', elementId: 'gone' }), start: 0, end: 5 }], // object deleted
      [{ key: findKey({ slideId: 's1', field: 'cell', elementId: 't', cell: [3, 0] }), start: 0, end: 5 }], // no such cell
      [{ key: findKey({ slideId: 's1', field: 'text' }), start: 8, end: 99 }], // past the end
      [{ key: findKey({ slideId: 's1', field: 'text' }), start: 5, end: 3 }], // end before start
      [{ key: findKey({ slideId: 's1', field: 'text' }), start: 1.5, end: 3 }], // not a whole offset
      [{ key: findKey({ slideId: 's1', field: 'text' }), start: -1, end: 3 }], // negative
      [{ key: findKey({ slideId: 's1', field: 'text' }), start: 0, end: 5 }], // the text there is no longer the query
      [{ key: 's1|bogus||', start: 0, end: 1 }], // unknown field
      [{ key: 's1|el||', start: 0, end: 1 }], // object field with no object
      [{ key: 's1', start: 0, end: 1 }], // partial key
      [hits[0], { ...hits[0], start: hits[0].start + 1, end: hits[0].end + 1 }], // overlapping
    ];
    for (const extra of bad) {
      const list = [...hits, ...extra];
      expect(matchesValid(p.slides, list, 'grace'), JSON.stringify(extra)).toBe(false);
      expect(replaceMatches(p.slides, list, 'love', 'grace')).toBe(p.slides);
    }
  });

  it('matches found before an edit are refused after it', () => {
    const p = deck();
    const hits = findText(findItems(p), 'grace');
    const edited = p.slides.map((x) => (x.id === 's1' ? { ...x, text: 'Amazing' } : x));
    expect(replaceMatches(edited, hits, 'love', 'grace')).toBe(edited);
    // Matched as the engine folds letter case; a case-sensitive query must match exactly.
    expect(replaceMatches(p.slides, findText(findItems(p), 'GRACE'), 'love', 'GRACE')).not.toBe(p.slides);
    const exact = findText(findItems(p), 'Grace', { matchCase: true });
    expect(replaceMatches(p.slides, exact, 'love', 'grace', true)).toBe(p.slides);
    expect(replaceMatches(p.slides, exact, 'love', 'Grace', true)[0].elements![0].text).toBe('love box');
  });
});

describe('opening several files keeps the first failure in view (16f02db9, 2241997d)', () => {
  const slide = (id: string): Slide => ({ id, group: 'g', text: '' });
  const file = (name: string) => new File(['x'], name);

  it('a later file’s progress and success never hide the first failed one', async () => {
    const seen: string[] = [];
    const read = async (files: File[], _a: unknown, progress?: (m: string) => void) => {
      const f = files[0];
      progress?.(`읽는 중: ${f.name}`);
      if (f.name.startsWith('bad')) throw new Error(`${f.name}: 손상된 파일입니다.`);
      return [slide(f.name)];
    };
    const out = await importFilesWithSummary([file('bad1.pptx'), file('ok.pptx'), file('bad2.pptx'), file('ok2.pptx')], () => {}, (m) => seen.push(m), read as never);
    expect(out.slides.map((x) => x.id)).toEqual(['ok.pptx', 'ok2.pptx']);
    expect(seen).toEqual([
      '읽는 중: bad1.pptx',
      'bad1.pptx: 가져오지 못함 — 손상된 파일입니다.',
      '읽는 중: ok.pptx (bad1.pptx: 가져오지 못함 — 손상된 파일입니다.)',
      '읽는 중: bad2.pptx (bad1.pptx: 가져오지 못함 — 손상된 파일입니다.)',
      '읽는 중: ok2.pptx (bad1.pptx: 가져오지 못함 — 손상된 파일입니다.)',
    ]);
    expect(out.reports.filter((r) => r.error).map((r) => r.name)).toEqual(['bad1.pptx', 'bad2.pptx']);
  });

  it('with no failure the progress is unchanged', async () => {
    const seen: string[] = [];
    const read = async (files: File[], _a: unknown, progress?: (m: string) => void) => { progress?.(files[0].name); return [slide(files[0].name)]; };
    await importFilesWithSummary([file('a.pptx'), file('b.pdf')], () => {}, (m) => seen.push(m), read as never);
    expect(seen).toEqual(['a.pptx', 'b.pdf']);
  });
});
