// DeckCraft sync 24, slides: reused slides join the section they land in (ac4198eb, 3c58814a), comments stay on the
// copies of their objects (a0145d81, d8aad4a5), and Esc abandons a shape being drawn (35635928).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { joinSectionAt, sections } from '../src/domain/sections';
import { cloneSlideObjects } from '../src/domain/editOps';
import { cancelledPress } from '../src/domain/canvasGestures';
import type { Slide, SlideElement } from '../src/domain/types';

const slide = (id: string, group: string, extra: Partial<Slide> = {}): Slide => ({ id, group, text: id, ...extra });
const deck = [slide('a', 'First'), slide('b', 'Second'), slide('c', 'Third')];
const put = (at: number, add: Slide[]) => {
  const out = [...deck];
  out.splice(at, 0, ...joinSectionAt(deck, at, add));
  return out;
};

describe('reused slides join the section of the slide they follow (ac4198eb, 3c58814a)', () => {
  const reused = [slide('r1', 'Elsewhere', { label: 'Verse' }), slide('r2', 'Other part')];
  it('at the start they join the first section; after a slide, that slide\'s section', () => {
    for (const [at, joins] of [[0, 'First'], [2, 'Second'], [3, 'Third']] as const) {
      const out = put(at, reused);
      expect(out.filter((s) => s.id.startsWith('r')).map((s) => s.group)).toEqual([joins, joins]);
      // No section is started or split by the source deck's section names.
      expect(sections(out).map((x) => x.name)).toEqual(['First', 'Second', 'Third']);
    }
  });
  it('a slide moved into another section drops its old part label; ids and content are kept', () => {
    const [r1] = joinSectionAt(deck, 1, reused);
    expect(r1).toMatchObject({ id: 'r1', text: 'r1', group: 'First' });
    expect(r1.label).toBeUndefined();
  });
  it('a reused slide already named as its neighbour keeps itself; into an empty deck all keep their own', () => {
    const same = slide('r', 'Second');
    expect(joinSectionAt(deck, 1, [same])[0]).toBe(same);
    expect(joinSectionAt([], 0, reused)).toBe(reused);
  });
  it('슬라이드 다시 사용 inserts through it', () => {
    const src = readFileSync(join(__dirname, '../src/ui/ppt/dialogsMore.tsx'), 'utf8');
    const dialog = src.slice(src.indexOf('function ReuseDialog'), src.indexOf('function ReuseDialog') + 1600);
    expect(dialog).toMatch(/insertSlides\(ed, [^;]+, true\);/);
    expect(src).toMatch(/joinSection \? joinSectionAt\(p\.slides, at, list\)/);
  });
});

describe('comments stay attached to the copies of their objects (a0145d81, d8aad4a5)', () => {
  const el = (id: string, groupId?: string): SlideElement => ({ id, kind: 'shape', shape: 'rect', x: 0, y: 0, w: 10, h: 10, ...(groupId ? { groupId } : {}) }) as SlideElement;
  const src: Slide = slide('s', 'A', {
    elements: [el('g1', 'grp'), el('g2', 'grp'), el('box')],
    comments: [
      { id: 'c1', author: 'K', text: 'on a grouped shape', at: 1, elementId: 'g2', replies: [{ author: 'L', text: 'reply', at: 2 }] },
      { id: 'c2', author: 'K', text: 'on the slide', at: 3 },
      { id: 'c3', author: 'K', text: 'stale', at: 4, elementId: 'gone' },
    ],
  });
  it('a reused slide\'s comments point at the copied shapes; a slide comment stays on the slide, a stale anchor is cleared', () => {
    const copy = cloneSlideObjects(src);
    const ids = copy.elements!.map((e) => e.id);
    const [c1, c2, c3] = copy.comments!;
    expect(ids).not.toContain('g2');
    expect(c1.elementId).toBe(copy.elements![1].id);
    expect(c1.replies).toEqual(src.comments![0].replies);
    expect(c2.elementId).toBeUndefined();
    expect(c3.elementId).toBeUndefined();
    expect(c3.text).toBe('stale');
    // Each copy is its own comment; the source keeps its own.
    expect(copy.comments!.map((c) => c.id)).not.toContain('c1');
    expect(src.comments![0].elementId).toBe('g2');
  });
  it('슬라이드 다시 사용 keeps the comments (before, it dropped them)', () => {
    const dialogs = readFileSync(join(__dirname, '../src/ui/ppt/dialogsMore.tsx'), 'utf8');
    expect(dialogs).toMatch(/\.\.\.cloneSlideObjects\(s\),\r?\n/);
    expect(dialogs).not.toMatch(/cloneSlideObjects\(s\), comments: undefined/);
  });
  it('already so: a duplicated slide (Ctrl+D, 선택한 슬라이드 복제, the pane menu) keeps its objects\' ids, so every anchor names an object of the copy', () => {
    // LightCast's ids for objects are per slide; every site copies through `duplicateSlides` (domain/sections.ts),
    // which spreads the slide and gives only the slide a new id (see deckcraftSync25Sections.test.ts).
    const sectionsSrc = readFileSync(join(__dirname, '../src/domain/sections.ts'), 'utf8');
    const ribbon = readFileSync(join(__dirname, '../src/ui/ppt/tabsMain.tsx'), 'utf8');
    expect(sectionsSrc).toContain('{ ...s, id: newId() }');
    expect(ribbon).toContain("insert(() => ({ ...slide, id: uid('s') }))");
    const copy: Slide = { ...src, id: 'copy' };
    for (const c of copy.comments!.filter((x) => x.elementId && src.elements!.some((e) => e.id === x.elementId))) {
      expect(copy.elements!.some((e) => e.id === c.elementId)).toBe(true);
    }
  });
});

describe('Esc abandons a shape being drawn (35635928)', () => {
  it('already so: a draw drag with a shape or line tool is abandoned, not inserted', () => {
    expect(cancelledPress('draw', { kind: 'shape' })).toBe('abandon');
    const canvas = readFileSync(join(__dirname, '../src/ui/ppt/CanvasEditor.tsx'), 'utf8');
    expect(canvas).toMatch(/e\.key === 'Escape' && dr && cancelledPress\(dr\.mode, tool\) === 'abandon'\) \{ cancelDrag\(\)/);
    // The cancelled drag clears the drag, so the release that follows inserts nothing; the tool stays armed.
    const cancel = canvas.slice(canvas.indexOf('const cancelDrag = ()'), canvas.indexOf('const onUp = ('));
    expect(cancel).toContain('drag.current = null;');
    expect(cancel).not.toMatch(/onToolDone|setTool/);
  });
});
