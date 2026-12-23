// DeckCraft 68caaba..3551bfe: text never goes into a picture (or chart, table, media) placeholder (1220c529, 10b64de6),
// a leftover placeholder with content keeps where it was drawn on a layout change (f2a99ed8), and grouping keeps a
// placeholder's look (6ccd0144). LightCast's objects carry their own box and formatting, so the last two were already so.
import { describe, expect, it } from 'vitest';
import { applyLayout, bodySlot, defaultLayouts, makePlaceholder, slideFromLayout } from '../src/domain/master';
import { groupSelection, ungroupSelection } from '../src/domain/editOps';
import type { MasterLayout, Slide, SlideElement } from '../src/domain/types';

const layouts = defaultLayouts();
const named = (n: string) => layouts.find((l) => l.name === n)!;
const titleAndContent = named('제목 및 내용');
const pictureWithCaption = named('그림 및 캡션');
const titleOnly = named('제목만');
const layoutOf = (name: string, els: SlideElement[]): MasterLayout => ({ id: `ly-${name}`, name, elements: els });

function contentSlide(): Slide {
  return slideFromLayout(titleAndContent, 'Slide', [], { title: 'T', body: 'One\nTwo' });
}
const textOf = (s: Slide, kind: SlideElement['placeholder']) => s.elements?.filter((e) => e.placeholder === kind).map((e) => e.text);

describe('new slide text placement (1220c529, 10b64de6)', () => {
  it('그림 및 캡션 puts the body in the caption, not the picture placeholder', () => {
    const s = slideFromLayout(pictureWithCaption, 'Slide', [], { title: 'T', body: 'Caption' });
    expect(textOf(s, 'title')).toEqual(['T']);
    expect(textOf(s, 'text')).toEqual(['Caption']);
    expect(s.elements!.find((e) => e.placeholder === 'picture')!.text).toBeUndefined();
  });

  it('a body placeholder comes before a text (subtitle) one; object-only placeholders never take the body', () => {
    const els = [makePlaceholder('picture'), makePlaceholder('chart'), makePlaceholder('text'), makePlaceholder('body')];
    expect(bodySlot(els)).toBe(3);
    expect(bodySlot([makePlaceholder('table'), makePlaceholder('media'), makePlaceholder('text')])).toBe(2);
    expect(bodySlot([makePlaceholder('title'), makePlaceholder('picture')])).toBe(-1);
  });

  it('text the layout cannot show is left out, and empty strings are fine', () => {
    const onlyPicture = layoutOf('pic', [makePlaceholder('picture')]);
    const s = slideFromLayout(onlyPicture, 'Slide', [], { title: 'Heading', body: 'Detail' });
    expect(s.elements!.map((e) => e.text)).toEqual([undefined]);
    const t = slideFromLayout(titleOnly, 'Slide', [], { title: '', body: '' });
    expect(textOf(t, 'title')).toEqual(['']);
    expect(t.elements).toHaveLength(1);
  });
});

describe('layout change (1220c529, f2a99ed8)', () => {
  it('body text moves into the caption of 그림 및 캡션, never into the picture placeholder', () => {
    const s = applyLayout(contentSlide(), pictureWithCaption);
    expect(textOf(s, 'text')).toEqual(['One\nTwo']);
    expect(s.elements!.find((e) => e.placeholder === 'picture')!.text).toBeUndefined();
  });

  it('body text is not moved into a chart, table or media placeholder; it stays where it was drawn', () => {
    for (const kind of ['picture', 'chart', 'table', 'media'] as const) {
      const before = contentSlide();
      const body = before.elements!.find((e) => e.placeholder === 'body')!;
      const frame = { ...makePlaceholder(kind), x: body.x, y: body.y };
      const s = applyLayout(before, layoutOf(kind, [makePlaceholder('title'), frame]));
      const slot = s.elements!.find((e) => e.placeholder === kind)!;
      expect(slot.text, kind).toBeUndefined();
      expect(slot.id).not.toBe(body.id);
      const kept = s.elements!.find((e) => e.id === body.id)!;
      expect(kept.text).toBe('One\nTwo');
      expect([kept.x, kept.y, kept.w, kept.h]).toEqual([body.x, body.y, body.w, body.h]);
    }
  });

  it('an empty leftover placeholder still goes', () => {
    const empty = slideFromLayout(titleAndContent, 'Slide');
    const s = applyLayout(empty, layoutOf('chart', [makePlaceholder('title'), makePlaceholder('chart')]));
    expect(s.elements!.map((e) => e.placeholder)).toEqual(['title', 'chart']);
  });
});

describe('grouping keeps a placeholder’s look (6ccd0144, already so)', () => {
  it('grouping and ungrouping change only the group of a title or body placeholder', () => {
    const s = contentSlide();
    const rect: SlideElement = { id: 'r', kind: 'shape', shape: 'rect', x: 0, y: 0, w: 10, h: 10 };
    const els = [...s.elements!, rect];
    for (const ph of s.elements!) {
      const grouped = groupSelection(els, [ph.id, 'r']);
      const member = grouped.find((e) => e.id === ph.id)!;
      expect(member.groupId).toBeTruthy();
      const { groupId: _g, ...look } = member;
      expect(look).toEqual(ph);
      const back = ungroupSelection(grouped, [ph.id]).find((e) => e.id === ph.id)!;
      const { prevGroupId: _p, groupId: _g2, ...after } = back;
      expect(after).toEqual(ph);
    }
  });
});
