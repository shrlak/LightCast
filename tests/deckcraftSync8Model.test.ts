// DeckCraft e7b67fb sync, the model: accepting a compared slide keeps sections and custom shows in step (80cc9b65),
// removing a section with its slides prunes them from custom shows (432db38d), reused slides own their objects'
// references (55037911), and a connector's default sites face the other shape (ffcb3fe6, 6cf52800, 39d8c5d7,
// f0c4bd6e, 0666ef99); formatting set on an empty shape survives the text typed into it (ffcb3fe6 / 996d67c1).
import { describe, expect, it } from 'vitest';
import { acceptAllPatch, acceptPatch, compare } from '../src/domain/compare';
import { removeSectionAndSlides, sections, slidesPatch } from '../src/domain/sections';
import { deleteSlides } from '../src/domain/slideEditing';
import { cloneSlideObjects, connectorSites, pathShapeOf, routeConnectors } from '../src/domain/editOps';
import { withRichLines } from '../src/domain/richText';
import { shapeSites } from '../src/engine';
import type { Presentation, Slide, SlideElement } from '../src/domain/types';

const slide = (id: string, group: string, text = id): Slide => ({ id, group, text });
const pres = (slides: Slide[], extra: Partial<Presentation> = {}): Presentation => ({ id: 'p', title: 'P', slides, ...extra }) as Presentation;

describe('accepting a compared slide keeps sections and custom shows in step (80cc9b65)', () => {
  const mine = pres([slide('s1', 'A'), slide('s2', 'A'), slide('s3', 'B'), slide('s4', 'B')], { customShows: [{ id: 'cs', name: 'Short', slideIds: ['s1', 's2', 's3'] }] });
  // The other version: s2 deleted, a new slide in the middle of section B (from a section the deck does not have).
  const other = pres([slide('s1', 'A'), slide('s3', 'B'), slide('n', 'Brand new', 'Brand new'), slide('s4', 'B')]);
  it('the deleted slide leaves every custom show; the inserted one joins the section it lands in', () => {
    const revs = compare(mine, other);
    const patch = acceptAllPatch(mine, revs);
    expect(patch.slides.map((s) => s.id)).toEqual(['s1', 's3', 'n', 's4']);
    expect(patch.slides.find((s) => s.id === 'n')!.group).toBe('B');
    expect(sections(patch.slides).map((x) => [x.name, x.count])).toEqual([['A', 1], ['B', 3]]);
    expect(patch.customShows).toEqual([{ id: 'cs', name: 'Short', slideIds: ['s1', 's3'] }]);
  });
  it('one at a time too, and an inserted slide that lines up with a neighbouring section keeps its own', () => {
    const del = compare(mine, other).find((r) => r.kind === 'slideDelete')!;
    expect(acceptPatch(mine, del).customShows![0].slideIds).toEqual(['s1', 's3']);
    // At the border of A and B, a slide of section B stays in B.
    const edge = pres([slide('s1', 'A'), slide('s2', 'A'), slide('e', 'B'), slide('s3', 'B'), slide('s4', 'B')]);
    const ins = compare(mine, edge).find((r) => r.kind === 'slideInsert')!;
    const got = acceptPatch(mine, ins).slides;
    expect(got.map((s) => [s.id, s.group])).toEqual([['s1', 'A'], ['s2', 'A'], ['e', 'B'], ['s3', 'B'], ['s4', 'B']]);
    // Opening the deck, a slide from elsewhere joins the first section.
    const first = pres([slide('f', 'Zed'), ...mine.slides]);
    const head = acceptPatch(mine, compare(mine, first).find((r) => r.kind === 'slideInsert')!).slides;
    expect(head[0]).toMatchObject({ id: 'f', group: 'A' });
  });
});

describe('deleted slides leave custom shows (432db38d)', () => {
  const p = pres([slide('a', 'One'), slide('b', 'Two'), slide('c', 'Two'), slide('d', 'Three')], { customShows: [{ id: 'cs', name: 'Short', slideIds: ['a', 'c', 'd'] }, { id: 'x', name: 'Other', slideIds: ['a'] }] });
  it('구역 및 슬라이드 제거 prunes the section\'s slides from custom shows', () => {
    const patch = slidesPatch(p, removeSectionAndSlides(p.slides, 'b'));
    expect(patch.slides.map((s) => s.id)).toEqual(['a', 'd']);
    expect(patch.customShows!.map((c) => c.slideIds)).toEqual([['a', 'd'], ['a']]);
    // A show that kept all its slides is the same object.
    expect(patch.customShows![1]).toBe(p.customShows![1]);
  });
  it('an ordinary slide deletion does too', () => {
    expect(deleteSlides(p, ['c', 'a'], 1).customShows!.map((c) => c.slideIds)).toEqual([['d'], []]);
    expect(deleteSlides(pres(p.slides), ['c'], 1).customShows).toBeUndefined();
  });
});

describe('reused slides own their objects\' references (55037911)', () => {
  it('connectors, animations and triggers follow the fresh ids; the source slide is untouched', () => {
    const src: Slide = {
      ...slide('s', 'A'),
      elements: [
        { id: 'a', kind: 'shape', shape: 'rect', x: 0, y: 0, w: 10, h: 10 } as SlideElement,
        { id: 'b', kind: 'shape', shape: 'rect', x: 50, y: 0, w: 10, h: 10 } as SlideElement,
        { id: 'k', kind: 'shape', shape: 'straightConnector1', x: 10, y: 5, w: 40, h: 0, connect: { from: { id: 'a', site: 3 }, to: { id: 'b', site: 1 } } } as SlideElement,
      ],
      animations: [{ id: 'an1', elementId: 'b', effect: 'fade', class: 'entrance', start: 'click', durationMs: 500, delayMs: 0, trigger: 'a' }],
    };
    const copy = cloneSlideObjects(src);
    const [a, b, k] = copy.elements!;
    expect(new Set([a.id, b.id, k.id]).size).toBe(3);
    expect([a.id, b.id, k.id]).not.toContain('a');
    expect(k.connect).toEqual({ from: { id: a.id, site: 3 }, to: { id: b.id, site: 1 } });
    expect(copy.animations![0]).toMatchObject({ elementId: b.id, trigger: a.id });
    expect(src.elements![2].connect!.from!.id).toBe('a');
    // Twice reused: two separate sets of ids.
    expect(cloneSlideObjects(src).elements![0].id).not.toBe(a.id);
  });
});

describe('a connector\'s default sites face the other shape (ffcb3fe6, 6cf52800, 39d8c5d7, f0c4bd6e)', () => {
  const el = (shape: string, x: number, y: number, w: number, h: number, id = shape): SlideElement => ({ id, kind: 'shape', shape, x, y, w, h }) as SlideElement;
  const pick = (a: SlideElement, b: SlideElement, fromSite?: number, toSite?: number) =>
    connectorSites(shapeSites(pathShapeOf(a)), shapeSites(pathShapeOf(b)), [a.x + a.w / 2, a.y + a.h / 2], [b.x + b.w / 2, b.y + b.h / 2], fromSite, toSite);
  const a = el('rect', 0, 0, 100, 50, 'a'), diag = el('rect', 150, 200, 100, 50, 'diag');
  it('a box mostly below is left from the bottom and entered at the top', () => {
    expect(pick(a, diag)).toEqual([2, 0]);
    expect(pick(diag, a)).toEqual([0, 2]);
  });
  it('the direction runs between the box centres, not the means of the sites', () => {
    expect(pick(el('triangle', 400, 0, 100, 100), el('rect', 520, 155, 100, 50))[1]).toBe(0);
  });
  it('a tie goes to the lower site index', () => {
    const p = el('rect', 0, 300, 100, 50, 'p'), q = el('rect', 200, 500, 100, 50, 'q');
    expect(pick(p, q)).toEqual([2, 0]);
    expect(pick(q, p)).toEqual([0, 2]);
    expect(pick(el('rect', 600, 300, 200, 100), el('rect', 650, 325, 100, 50))).toEqual([0, 0]);
  });
  it('with one site given, the other end is the site closest to it', () => {
    expect(pick(a, diag, 3)).toEqual([3, 0]);
    expect(pick(a, diag, undefined, 1)).toEqual([2, 1]);
    expect(pick(a, diag, 2, 3)).toEqual([2, 3]);
  });
  it('a glued end naming a site its object lacks is chosen again and kept', () => {
    const k = { id: 'k', kind: 'shape', shape: 'straightConnector1', x: 0, y: 0, w: 10, h: 10, connect: { from: { id: 'a', site: 99 }, to: { id: 'diag', site: 99 } } } as SlideElement;
    const routed = routeConnectors([a, diag, k])[2];
    expect(routed.connect).toEqual({ from: { id: 'a', site: 2 }, to: { id: 'diag', site: 0 } });
    expect([routed.x, routed.y, routed.w, routed.h]).toEqual([50, 50, 150, 150]);
    const one = { ...k, connect: { from: { id: 'a', site: 3 }, to: { id: 'diag', site: 99 } } } as SlideElement;
    expect(routeConnectors([a, diag, one])[2].connect).toEqual({ from: { id: 'a', site: 3 }, to: { id: 'diag', site: 0 } });
    // Valid sites are left as they are.
    const fine = { ...k, connect: { from: { id: 'a', site: 3 }, to: { id: 'diag', site: 1 } } } as SlideElement;
    expect(routeConnectors([a, diag, fine])[2].connect).toBe(fine.connect);
  });
  it('a glued end stays on its own site, not the closest pair', () => {
    // a's bottom to diag's top: the closest pair would be a's bottom to diag's left.
    const k = { id: 'k', kind: 'shape', shape: 'straightConnector1', x: 0, y: 0, w: 10, h: 10, connect: { from: { id: 'a', site: 2 }, to: { id: 'diag', site: 0 } } } as SlideElement;
    const routed = routeConnectors([a, diag, k])[2];
    expect([routed.x, routed.y, routed.w, routed.h]).toEqual([50, 50, 150, 150]);
  });
});

describe('formatting set on an empty shape survives the text typed into it (ffcb3fe6 / 996d67c1)', () => {
  it('size, bold and colour live on the object, so the text that lands keeps them, and keeps them once emptied', () => {
    const empty = { id: 'e', kind: 'shape', shape: 'rect', x: 0, y: 0, w: 300, h: 60, text: '', fontSize: 60, bold: true, color: '#ff0000' } as SlideElement;
    const typed = { ...empty, ...withRichLines(empty, [[{ text: 'Hello' }]]) };
    expect(typed).toMatchObject({ text: 'Hello', fontSize: 60, bold: true, color: '#ff0000' });
    const again = { ...typed, ...withRichLines(typed, [[]]) };
    const refilled = { ...again, ...withRichLines(again, [[{ text: 'Again' }]]) };
    expect(refilled).toMatchObject({ text: 'Again', fontSize: 60, bold: true, color: '#ff0000' });
  });
});
