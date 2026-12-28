// DeckCraft abfafff..d65eca6: duplicated, pasted and Summary Zoom slides land in a section and every section stays
// one run in deck order (dab6de98, aaca86fb, d22cbf47, 284ff982, 7847c638, d124d03e, 14d92926, d179900c, 2b76abf8).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { duplicateSlides, pastedSlidesAt, sections } from '../src/domain/sections';
import { SUMMARY_TITLE, summaryInsertIndex, summaryTargets } from '../src/domain/zoom';
import type { Slide } from '../src/domain/types';

const slide = (id: string, group: string, extra: Partial<Slide> = {}): Slide => ({ id, group, text: id, ...extra });
const ids = (xs: Slide[]) => xs.map((s) => s.id);
const counter = () => { let n = 0; return () => `n${++n}`; };
const names = (xs: Slide[]) => sections(xs).map((x) => x.name);

describe('duplicated slides go into the section of the slide they follow', () => {
  const deck = [slide('a', 'First'), slide('b', 'First'), slide('c', 'Second', { label: 'Verse' }), slide('d', 'Third')];

  it('one slide: the copy follows it in its own section', () => {
    const { slides, copies } = duplicateSlides(deck, ['c'], counter());
    expect(ids(slides)).toEqual(['a', 'b', 'c', 'n1', 'd']);
    expect(copies[0]).toMatchObject({ group: 'Second', label: 'Verse', text: 'c' });
    expect(names(slides)).toEqual(['First', 'Second', 'Third']);
  });

  it('slides of one section: the copies stay in it, other sections untouched', () => {
    const { slides } = duplicateSlides(deck, ['a', 'b'], counter());
    expect(ids(slides)).toEqual(['a', 'b', 'n1', 'n2', 'c', 'd']);
    expect(sections(slides).map((x) => [x.name, x.count])).toEqual([['First', 4], ['Second', 1], ['Third', 1]]);
  });

  it('slides from two sections: one run after the last picked, all in its section, no section split', () => {
    const { slides, copies } = duplicateSlides(deck, ['c', 'a'], counter());
    // Copies keep deck order (a before c), whatever order they were picked in.
    expect(ids(slides)).toEqual(['a', 'b', 'c', 'n1', 'n2', 'd']);
    expect(copies.map((s) => s.text)).toEqual(['a', 'c']);
    expect(copies.map((s) => s.group)).toEqual(['Second', 'Second']);
    expect(names(slides)).toEqual(['First', 'Second', 'Third']);
  });

  it('a copy moved into another section drops its old part label', () => {
    const labelled = [slide('a', 'First', { label: 'Intro' }), slide('b', 'Second')];
    const { copies } = duplicateSlides(labelled, ['a', 'b'], counter());
    expect(copies[0].label).toBeUndefined();
    expect(copies[0].group).toBe('Second');
  });

  it('an id that is not in the deck changes nothing (d22cbf47)', () => {
    const out = duplicateSlides(deck, ['zz'], counter());
    expect(out.slides).toBe(deck);
    expect(out.copies).toEqual([]);
  });

  it('Ctrl+D, the slide menu and 선택한 슬라이드 복제 all duplicate the picked slides through it', () => {
    const layout = readFileSync(join(__dirname, '../src/ui/ppt/PptLayout.tsx'), 'utf8');
    expect(layout).toMatch(/duplicateSlides\(p\.slides, ids, \(\) => uid\('s'\)\)/);
    expect(layout).toMatch(/action === 'dup'\) \{ dupSlides\(hideTargets\(id\)\)/);
    expect(layout).toMatch(/e\.preventDefault\(\);\r?\n\s+dupSlides\(picked\(\)/);
    expect(layout).toMatch(/duplicateSlides: \(\) => dupSlides\(picked\(\)/);
    const tab = readFileSync(join(__dirname, '../src/ui/ppt/tabsMain.tsx'), 'utf8');
    expect(tab).toMatch(/label="선택한 슬라이드 복제"[^\r\n]*ed\.duplicateSlides\(\)/);
  });
});

describe('pasted slides join the section they follow (14d92926, d179900c)', () => {
  const deck = [slide('a', 'First'), slide('b', 'Second')];
  const pasted = [slide('p1', 'Song.pptx', { label: 'Chorus' }), slide('p2', 'Song.pptx')];

  it('after a slide: its section; at the start: the first section; labels kept', () => {
    for (const [at, joins] of [[0, 'First'], [1, 'First'], [2, 'Second']] as const) {
      const add = pastedSlidesAt(deck, at, pasted, '붙여넣은 슬라이드');
      expect(add.map((s) => s.group)).toEqual([joins, joins]);
      expect(add[0].label).toBe('Chorus');
      const out = [...deck];
      out.splice(at, 0, ...add);
      expect(names(out)).toEqual(['First', 'Second']);
    }
  });

  it('into an empty deck they go into the fallback section', () => {
    expect(pastedSlidesAt([], 0, pasted, '붙여넣은 슬라이드').map((s) => s.group)).toEqual(['붙여넣은 슬라이드', '붙여넣은 슬라이드']);
  });

  it('Ctrl+V with slides inserts through it', () => {
    const layout = readFileSync(join(__dirname, '../src/ui/ppt/PptLayout.tsx'), 'utf8');
    expect(layout).toMatch(/pastedSlidesAt\(p\.slides, at, imported, '붙여넣은 슬라이드'\)/);
  });
});

describe('the Summary Zoom slide is in a section (2b76abf8, already so)', () => {
  it('it opens its own 요약 section before the first part, and the sections stay in deck order', () => {
    const deck = [slide('a', 'First'), slide('b', 'First'), slide('c', 'Second'), slide('d', 'Third')];
    for (const picked of [[], ['c', 'd']]) {
      const targets = summaryTargets(deck, picked);
      const at = summaryInsertIndex(deck, targets);
      const out = [...deck];
      out.splice(at, 0, slide('z', SUMMARY_TITLE));
      const list = names(out);
      // Every name appears once: the summary started a section and split none.
      expect(new Set(list).size).toBe(list.length);
      expect(list).toContain(SUMMARY_TITLE);
    }
  });
});
