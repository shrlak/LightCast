import { describe, expect, it } from 'vitest';
import { engineCall, iconCatalog, mergeIconCatalog, type IconDef } from '../src/engine';
import { ENGINE_ICON_KO, EXTRA_ICONS } from '../src/engine/extraIcons';
import { iconScore, searchIcons } from '../src/domain/iconSearch';
// @ts-expect-error plain JS module
import { elementToPath, svgToPaths } from '../scripts/make-icons.mjs';

const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/;

describe('Insert › Icons: extra Lucide icons with Korean search (after GYEOL)', () => {
  const engine = engineCall<IconDef[]>('icons.catalog')!;

  it('keeps the engine\'s icons first and unchanged, so saved slides still draw', () => {
    const all = iconCatalog();
    expect(engine.length).toBe(70);
    expect(all.slice(0, engine.length).map((i) => ({ ...i, ko: undefined }))).toEqual(engine.map((i) => ({ ...i, ko: undefined })));
    expect(all.length).toBe(engine.length + EXTRA_ICONS.length);
    expect(all.length).toBeGreaterThan(250);
  });

  it('has unique names and drawable path data for every extra icon', () => {
    const names = iconCatalog().map((i) => i.name);
    expect(new Set(names).size).toBe(names.length);
    for (const i of EXTRA_ICONS) {
      expect(i.d.length, i.name).toBeGreaterThan(0);
      for (const d of i.d) expect(d, i.name).toMatch(PATH_DATA);
      expect(i.ko?.trim(), i.name).toBeTruthy();
      expect(engine.some((e) => e.name === i.name), i.name).toBe(false);
    }
    for (const n of Object.keys(ENGINE_ICON_KO)) expect(engine.some((e) => e.name === n), n).toBe(true);
  });

  it('merges by name: the engine wins, the extra copy is dropped', () => {
    const base: IconDef[] = [{ name: 'a', label: 'A', category: 'Marks', stroke: 2, d: ['M0 0L1 1'] }];
    const extra: IconDef[] = [{ name: 'a', label: 'other', category: 'Marks', stroke: 2, d: ['M9 9'] }, { name: 'b', label: 'B', category: 'Marks', stroke: 2, d: ['M1 1'] }];
    expect(mergeIconCatalog(base, extra, { a: '가' }).map((i) => [i.name, i.label, i.ko])).toEqual([['a', 'A', '가'], ['b', 'B', undefined]]);
  });

  it('finds icons by Korean words, church words, Korean category names and English', () => {
    const all = iconCatalog();
    const first = (q: string) => searchIcons(all, q)[0]?.name;
    expect(first('교회')).toBe('church');
    expect(first('십자가')).toBe('cross');
    expect(searchIcons(all, '성장').map((i) => i.name)).toContain('trending-up');
    expect(searchIcons(all, '찬양').map((i) => i.name)).toContain('music');
    expect(searchIcons(all, '성경').map((i) => i.name)).toContain('book-open');
    expect(searchIcons(all, '화살표').map((i) => i.name)).toContain('arrow-up');
    expect(searchIcons(all, 'church')[0].name).toBe('church');
    expect(searchIcons(all, 'Arrow up')[0].name).toBe('arrow-up');
    expect(searchIcons(all, '없는낱말xyz')).toEqual([]);
    expect(searchIcons(all, '  ')).toBe(all);
  });

  it('ranks a whole-word match above a match inside a word', () => {
    const icon = (name: string, ko: string): IconDef => ({ name, label: name, category: 'Objects', stroke: 2, d: ['M0 0'], ko });
    const list = [icon('x1', '새가족 환영'), icon('x2', '가족')];
    expect(iconScore(list[1], '가족')).toBe(0);
    expect(iconScore(list[0], '가족')).toBe(2);
    expect(searchIcons(list, '가족').map((i) => i.name)).toEqual(['x2', 'x1']);
  });
});

describe('make-icons: SVG elements to path data', () => {
  it('turns circles, rects, lines and polylines into paths', () => {
    expect(elementToPath('line', { x1: '2', y1: '3', x2: '4', y2: '5' })).toBe('M2 3L4 5');
    expect(elementToPath('polyline', { points: '1 2 3 4 5 6' })).toBe('M1 2L3 4L5 6');
    expect(elementToPath('polygon', { points: '1,2 3,4 5,6' })).toBe('M1 2L3 4L5 6Z');
    expect(elementToPath('circle', { cx: '12', cy: '12', r: '3' })).toBe('M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0');
    expect(elementToPath('rect', { x: '2', y: '3', width: '4', height: '5' })).toBe('M2 3h4v5h-4Z');
    expect(elementToPath('rect', { x: '2', y: '2', width: '20', height: '20', rx: '2' })).toBe('M4 2h16a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2Z');
    expect(elementToPath('circle', { cx: '1', cy: '1', r: '0' })).toBeNull();
    expect(() => elementToPath('text', {})).toThrow();
    expect(svgToPaths('<path d="M1 1h2"/> <circle cx="5" cy="5" r="1"/>')).toEqual(['M1 1h2', 'M4 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0']);
  });
});
