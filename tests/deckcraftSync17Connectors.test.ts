// DeckCraft sync 17 (720c81d..e330d6e), connectors: default sites that run through neither shape, judged on its
// outline (b774a93d, 80065e2f, 80ec074a, 0a96d35d); elbows between rectangle sites facing up and down turned a
// quarter (c9b5c52a, 4b837467, 31247cc6, e10ce83f, daebfb9f); connectors follow edits of a slide that is not shown
// (e330d6e5); Morph pairs connectors by the objects they join (9166e618, f820ab88, 59a93195), and a copied
// connector is glued to the copies.
import { describe, expect, it } from 'vitest';
import { cloneElements, connectorSites, duplicateSelection, pathShapeOf, routeConnectors } from '../src/domain/editOps';
import { lineEnds } from '../src/domain/shapeOps';
import { morphPairs } from '../src/domain/morph';
import { editAtTarget, noteEditor } from '../src/ui/ppt/dialogTarget';
import type { Ed } from '../src/ui/ppt/editor';
import type { SlideElement } from '../src/domain/types';
import { shapeSiteCrossings, shapeSites } from '../src/engine';

const el = (id: string, shape: string, x: number, y: number, w: number, h: number, more: Partial<SlideElement> = {}): SlideElement =>
  ({ id, kind: 'shape', shape, x, y, w, h, ...more }) as SlideElement;
const link = (id: string, from: [string, number] | null, to: [string, number] | null, shape = 'straightConnector1', more: Partial<SlideElement> = {}): SlideElement =>
  el(id, shape, 0, 0, 10, 10, { connect: { from: from ? { id: from[0], site: from[1] } : undefined, to: to ? { id: to[0], site: to[1] } : undefined }, ...more });
const pick = (a: SlideElement, b: SlideElement) => {
  const m = shapeSiteCrossings(pathShapeOf(a), pathShapeOf(b));
  return connectorSites(shapeSites(pathShapeOf(a)), shapeSites(pathShapeOf(b)), [a.x + a.w / 2, a.y + a.h / 2], [b.x + b.w / 2, b.y + b.h / 2], undefined, undefined, (i, j) => !!m?.[i]?.[j]);
};
const near = (p: [number, number], q: [number, number]) => { expect(p[0]).toBeCloseTo(q[0], 6); expect(p[1]).toBeCloseTo(q[1], 6); };
const ends = (e: SlideElement) => lineEnds({ ...e, rot: e.rotation });

describe('default connector sites run through neither shape (b774a93d, 80065e2f, 80ec074a, 0a96d35d)', () => {
  it('the engine says which site pairs cross either outline', () => {
    const m = shapeSiteCrossings(pathShapeOf(el('a', 'rect', 0, 0, 100, 100)), pathShapeOf(el('b', 'rect', 300, 0, 100, 100)))!;
    expect(m).toHaveLength(4);
    expect(m[3][1]).toBe(false); // right side to left side: outside both
    expect(m[1][1]).toBe(true); // from the left side across its own box
  });

  it('a wide header over a child near its right end: not the facing pair, which enters the child through its top', () => {
    const header = el('h', 'rect', 0, 0, 400, 50), child = el('c', 'rect', 300, 100, 100, 50);
    expect(pick(header, child)).toEqual([2, 1]);
    expect(pick(child, header)).toEqual([1, 2]);
    // A connector whose sites are chosen again (the file named sites the shapes lack) takes them.
    const routed = routeConnectors([header, child, link('k', ['h', 99], ['c', 99])])[2];
    expect(routed.connect).toEqual({ from: { id: 'h', site: 2 }, to: { id: 'c', site: 1 } });
  });

  it('sites on the outline inside the box (a triangle\'s slanted side, an ellipse\'s diagonal point) keep the facing pair', () => {
    expect(pick(el('t', 'triangle', 0, 0, 100, 100), el('r', 'rect', 300, 25, 100, 50))).toEqual([5, 1]);
    expect(pick(el('r', 'rect', 300, 25, 100, 50), el('t', 'triangle', 0, 0, 100, 100))).toEqual([1, 5]);
    expect(pick(el('e', 'ellipse', 0, 0, 100, 100), el('f', 'ellipse', 150, 150, 100, 100))).toEqual([5, 1]);
    expect(pick(el('f', 'ellipse', 150, 150, 100, 100), el('e', 'ellipse', 0, 0, 100, 100))).toEqual([1, 5]);
  });

  it('touching boxes: the facing sites are one point, which crosses nothing', () => {
    expect(pick(el('a', 'rect', 0, 0, 100, 100), el('b', 'rect', 100, 0, 100, 100))).toEqual([3, 1]);
    expect(pick(el('b', 'rect', 100, 0, 100, 100), el('a', 'rect', 0, 0, 100, 100))).toEqual([1, 3]);
  });

  it('concentric shapes, where every pair crosses, keep the facing pair', () => {
    expect(pick(el('o', 'rect', 600, 300, 200, 100), el('i', 'rect', 650, 325, 100, 50))).toEqual([0, 0]);
  });
});

describe('an elbow between rectangle sites facing up and down leaves and enters vertically (c9b5c52a, daebfb9f)', () => {
  const a = el('a', 'rect', 100, 100, 100, 50), b = el('b', 'rect', 300, 300, 100, 50);
  it('bottom to top: turned a quarter, its ends on the sites', () => {
    const k = routeConnectors([a, b, link('k', ['a', 2], ['b', 0], 'bentConnector3')])[2];
    expect(k.rotation).toBe(90);
    expect([k.w, k.h]).toEqual([150, 200]);
    const [p0, p1] = ends(k);
    near(p0, [150, 150]);
    near(p1, [350, 300]);
    // Routed once, a second pass changes nothing.
    const els = [a, b, k];
    expect(routeConnectors(els)).toBe(els);
  });

  it('every direction keeps its ends: up-left, up-right, down-left', () => {
    for (const [bx, by, fs, ts] of [[-300, -300, 0, 2], [300, -300, 0, 2], [-300, 300, 2, 0]] as const) {
      const c = el('b', 'rect', 100 + bx, 100 + by, 100, 50);
      const k = routeConnectors([a, c, link('k', ['a', fs], ['b', ts], 'bentConnector3')])[2];
      const sa = shapeSites(pathShapeOf(a)), sb = shapeSites(pathShapeOf(c));
      expect(k.rotation).toBe(90);
      const [p0, p1] = ends(k);
      near(p0, sa[fs]);
      near(p1, sb[ts]);
    }
  });

  it('with its middle leg past an end (an adjustment outside 0..100000) it is still turned', () => {
    for (const adj of [125000, -40000]) {
      const k = routeConnectors([a, b, link('k', ['a', 2], ['b', 0], 'bentConnector3', { adj: [adj] })])[2];
      expect(k.rotation).toBe(90);
      expect(k.adj).toEqual([adj]);
    }
  });

  it('not for side sites, a straight connector, sites in line, or sites that face away', () => {
    expect(routeConnectors([a, b, link('k', ['a', 3], ['b', 1], 'bentConnector3')])[2].rotation).toBeUndefined();
    expect(routeConnectors([a, b, link('k', ['a', 2], ['b', 0])])[2].rotation).toBeUndefined();
    const below = el('b', 'rect', 100, 300, 100, 50);
    const k = routeConnectors([a, below, link('k', ['a', 2], ['b', 0], 'bentConnector3')])[2];
    expect(k.rotation).toBeUndefined();
    expect([k.x, k.y, k.w, k.h]).toEqual([150, 150, 0, 150]);
    expect(routeConnectors([a, b, link('k', ['a', 0], ['b', 2], 'bentConnector3')])[2].rotation).toBeUndefined();
  });

  it('a rectangle turned half round still has vertical sites; a rounded one does not', () => {
    const turned = { ...b, rotation: 180 };
    expect(routeConnectors([a, turned, link('k', ['a', 2], ['b', 2], 'bentConnector3')])[2].rotation).toBe(90);
    const round = el('b', 'roundRect', 300, 300, 100, 50);
    expect(routeConnectors([a, round, link('k', ['a', 2], ['b', 0], 'bentConnector3')])[2].rotation).toBeUndefined();
  });
});

describe('a turned elbow is put back when its sites no longer face up and down (4b837467, e10ce83f)', () => {
  it('only the rotation differs: rerouted all the same', () => {
    const a = el('a', 'rect', 0, 0, 100, 100), b = el('b', 'rect', 300, 200, 100, 100);
    // Right side (100, 50) to left side (300, 250): the unturned box is 100,50 200×200, the same box.
    const k = link('k', ['a', 3], ['b', 1], 'bentConnector3', { x: 100, y: 50, w: 200, h: 200, rotation: 90 });
    const r = routeConnectors([a, b, k])[2];
    expect(r).not.toBe(k);
    expect(r.rotation).toBeUndefined();
    near(ends(r)[0], [100, 50]);
    near(ends(r)[1], [300, 250]);
  });

  it('a turned elbow whose middle leg was dragged past an end stays turned when a shape moves', () => {
    const a = el('a', 'rect', 100, 100, 100, 50), b = el('b', 'rect', 300, 300, 100, 50);
    const k = routeConnectors([a, b, link('k', ['a', 2], ['b', 0], 'bentConnector3', { adj: [150000] })])[2];
    const moved = routeConnectors([a, { ...b, x: 340, y: 320 }, k])[2];
    expect(moved.rotation).toBe(90);
    expect(moved.adj).toEqual([150000]);
    near(ends(moved)[1], [390, 320]);
  });
});

describe('a turned elbow whose target is deleted stays where it is (31247cc6, already present)', () => {
  it('the end comes unglued and nothing moves', () => {
    const a = el('a', 'rect', 100, 100, 100, 50), b = el('b', 'rect', 300, 300, 100, 50);
    const k = routeConnectors([a, b, link('k', ['a', 2], ['b', 0], 'bentConnector3')])[2];
    const left = routeConnectors([a, k])[1];
    expect(left.connect).toEqual({ from: { id: 'a', site: 2 }, to: undefined });
    expect([left.x, left.y, left.w, left.h, left.rotation, left.flipH, left.flipV]).toEqual([k.x, k.y, k.w, k.h, 90, k.flipH, k.flipV]);
    // Half glued, it stays put after that too.
    expect(routeConnectors([a, left])[1]).toBe(left);
  });
});

describe('a slide that is not shown: its connectors follow an edit made there (e330d6e5)', () => {
  it('Change Picture answering after the user moved to another slide reroutes that slide\'s connectors', () => {
    const a = el('a', 'rect', 100, 100, 100, 50), b = el('b', 'rect', 400, 100, 100, 50);
    const k = routeConnectors([a, b, link('k', ['a', 3], ['b', 1])])[2];
    const other = { id: 'shown', group: '', text: '' }, off = { id: 'off', group: '', text: '', elements: [a, b, k] };
    const sent: { patch: { elements?: SlideElement[] } }[] = [];
    noteEditor({ p: { id: 'p', slides: [other, off] }, slide: other, canEdit: true, dispatch: (x: { patch: { elements?: SlideElement[] } }) => sent.push(x) } as unknown as Ed);
    expect(editAtTarget({ presentationId: 'p', slideId: 'off', ids: ['b'] }, (els) => els.map((e) => (e.id === 'b' ? { ...e, y: 300 } : e)))).toBe(true);
    const routed = sent[0].patch.elements!.find((e) => e.id === 'k')!;
    near(ends(routed)[0], [200, 125]);
    near(ends(routed)[1], [400, 325]);
  });
});

describe('a copied connector is glued to the copies (f820ab88)', () => {
  const a = el('a', 'rect', 100, 100, 100, 50), b = el('b', 'rect', 400, 100, 100, 50);
  const k = link('k', ['a', 3], ['b', 1]);
  it('duplicated with both shapes: glued to their copies', () => {
    const d = duplicateSelection([a, b, k], ['a', 'b', 'k']);
    const [ca, cb, ck] = d.ids.map((id) => d.elements.find((e) => e.id === id)!);
    expect(ck.connect).toEqual({ from: { id: ca.id, site: 3 }, to: { id: cb.id, site: 1 } });
    // Rerouted, the copy runs between the copies, not back onto the originals.
    const routed = routeConnectors(d.elements).find((e) => e.id === ck.id)!;
    near(ends(routed)[0], [ca.x + 100, ca.y + 25]);
  });
  it('copied with one shape: the other end comes unglued; copied alone: not glued at all', () => {
    expect(cloneElements([a, k])[1].connect).toMatchObject({ from: { site: 3 }, to: undefined });
    expect(cloneElements([k])[0].connect).toBeUndefined();
    expect(k.connect!.from!.id).toBe('a');
  });
});

describe('Morph pairs connectors by the objects they join (9166e618, f820ab88, 59a93195)', () => {
  const box = (id: string, x: number, more: Partial<SlideElement> = {}) => el(id, 'rect', x, 100, 100, 50, { text: id.toUpperCase(), ...more });
  const boxes = [box('a', 0), box('b', 300), box('c', 600)];
  it('two alike connectors in the other order: each pairs with the one joining the same objects', () => {
    const before = [...boxes, link('ab', ['a', 3], ['b', 1]), link('ac', ['a', 3], ['c', 1])];
    const after = [...boxes.map((e) => ({ ...e, id: `${e.id}2` })), link('ac2', ['a2', 3], ['c2', 1]), link('ab2', ['a2', 3], ['b2', 1])];
    const pairs = morphPairs(before, after);
    expect(pairs).toContainEqual(['ab', 'ab2']);
    expect(pairs).toContainEqual(['ac', 'ac2']);
  });

  it('another glue site or another object is not the same connector', () => {
    const pairs = morphPairs([...boxes, link('ab', ['a', 3], ['b', 1])], [...boxes, link('ac', ['a', 3], ['c', 1])]);
    expect(pairs.find((p) => p[0] === 'ab')).toBeUndefined();
    const site = morphPairs([...boxes, link('ab', ['a', 3], ['b', 1])], [...boxes, link('ab2', ['a', 2], ['b', 1])]);
    expect(site.find((p) => p[0] === 'ab')).toBeUndefined();
  });

  it('an attached box whose text changed still carries its connector across (f820ab88)', () => {
    const draft = box('x', 0, { name: 'Box 1', text: 'Draft' }), fin = box('x2', 0, { name: 'Box 1', text: 'Final' });
    const other = box('y', 300, { name: 'Box 2' });
    const pairs = morphPairs([draft, other, link('k', ['x', 3], ['y', 1])], [fin, other, link('k2', ['x2', 3], ['y', 1])]);
    expect(pairs).toContainEqual(['k', 'k2']);
    expect(pairs.find((p) => p[0] === 'x')).toBeUndefined();
    // Renamed, the box is another object: the connector is not paired.
    const renamed = morphPairs([draft, other, link('k', ['x', 3], ['y', 1])], [{ ...fin, name: 'Box 9' }, other, link('k2', ['x2', 3], ['y', 1])]);
    expect(renamed.find((p) => p[0] === 'k')).toBeUndefined();
  });

  it('a connector with matching ends wins over one glued to nothing known (59a93195)', () => {
    // An earlier new connector glued to an object that is gone.
    const p1 = morphPairs([...boxes, link('ab', ['a', 3], ['b', 1])], [...boxes, link('lost', ['gone', 3], ['b', 1]), link('ab2', ['a', 3], ['b', 1])]);
    expect(p1).toContainEqual(['ab', 'ab2']);
    // An earlier old connector glued to an object that is gone.
    const p2 = morphPairs([...boxes, link('lost', ['gone', 3], ['b', 1]), link('ab', ['a', 3], ['b', 1])], [...boxes, link('ab2', ['a', 3], ['b', 1])]);
    expect(p2).toContainEqual(['ab', 'ab2']);
    expect(p2.find((p) => p[0] === 'lost')).toBeUndefined();
  });

  it('a forced !!name still pairs a connector with anything', () => {
    const pairs = morphPairs([...boxes, link('ab', ['a', 3], ['b', 1], 'straightConnector1', { name: '!!k' })], [...boxes, el('z', 'rect', 0, 0, 5, 5, { name: '!!k' })]);
    expect(pairs).toContainEqual(['ab', 'z']);
  });
});
