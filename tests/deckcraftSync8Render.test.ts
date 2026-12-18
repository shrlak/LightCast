// DeckCraft 7c5bbed.., rendering: gradient tile rectangles on path gradients (0aaadb29, 926b7a86, b78f16a1, 0c79f0dd,
// e187f1d2, 5af8de0a, b4294d8f) and the slide show transition clock (5c179822, 877e6db6).
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseMarkup } from '../src/domain/io/markup';
import { fillFromNode, OFFICE_THEME } from '../src/domain/io/drawingml';
import { fillXml } from '../src/domain/io/shapeXml';
import { circleGradient, focusBox, rectPosition, rectWedges, tileBox, tiledSample, tilePattern, usesPathGradientPaint } from '../src/domain/gradientTile';
import { PathGradientPaint } from '../src/ui/PathGradientPaint';
import { transitionClock } from '../src/domain/transitionClock';
import type { SlideElement } from '../src/domain/types';

const CENTRE: [number, number, number, number] = [0.5, 0.5, 0.5, 0.5];
const fillOf = (xml: string) => fillFromNode(parseMarkup(xml).children[0], undefined, { theme: OFFICE_THEME });
const GS = '<a:gsLst><a:gs pos="0"><a:srgbClr val="000000"/></a:gs><a:gs pos="100000"><a:srgbClr val="FFFFFF"/></a:gs></a:gsLst>';

describe('reading a gradient tile rectangle (0aaadb29, 926b7a86)', () => {
  it('a path gradient keeps its kind, focus rectangle, tile rectangle and flip', () => {
    const f = fillOf(`<a:gradFill flip="xy" rotWithShape="1">${GS}<a:path path="rect"><a:fillToRect l="25000" t="25000" r="25000" b="25000"/></a:path><a:tileRect l="0" t="0" r="50000" b="50000"/></a:gradFill>`);
    expect(f.gradientType).toBe('radial');
    expect(f.gradientPath).toBe('rect');
    expect(f.gradientFocus).toEqual([0.25, 0.25, 0.25, 0.25]);
    expect(f.gradientCenter).toEqual([0.5, 0.5]);
    expect(f.gradientTile).toEqual([0, 0, 0.5, 0.5]);
    expect(f.gradientFlip).toBe('xy');
  });
  it('a from-corner preset: a point focus, a tile reaching past the box, nothing extra for a circle', () => {
    const f = fillOf(`<a:gradFill>${GS}<a:path path="circle"><a:fillToRect l="100000" t="100000"/></a:path><a:tileRect l="-100000" t="-100000"/></a:gradFill>`);
    expect(f.gradientPath).toBeUndefined();
    expect(f.gradientFocus).toBeUndefined();
    expect(f.gradientCenter).toEqual([1, 1]);
    expect(f.gradientTile).toEqual([-1, -1, 0, 0]);
    expect(f.gradientFlip).toBeUndefined();
  });
  it('an empty tile rectangle and flip="none" add nothing', () => {
    const f = fillOf(`<a:gradFill flip="none">${GS}<a:lin ang="0"/><a:tileRect/></a:gradFill>`);
    expect(f.gradientTile).toBeUndefined();
    expect(f.gradientFlip).toBeUndefined();
  });
  it('writes them back to PPTX', () => {
    const el = { id: 'a', kind: 'shape', x: 0, y: 0, w: 100, h: 100, gradient: ['#000000', '#ffffff'], gradientType: 'radial', gradientPath: 'rect', gradientFocus: [0.25, 0.25, 0.25, 0.25], gradientTile: [-1, -1, 0, 0], gradientFlip: 'x' } as SlideElement;
    const xml = fillXml(el)!;
    expect(xml).toContain('<a:gradFill flip="x" rotWithShape="1">');
    expect(xml).toContain('<a:path path="rect"><a:fillToRect l="25000" t="25000" r="25000" b="25000"/></a:path>');
    expect(xml).toContain('<a:tileRect l="-100000" t="-100000" r="0" b="0"/>');
    const back = fillOf(xml);
    expect(back.gradientTile).toEqual([-1, -1, 0, 0]);
    expect(back.gradientFlip).toBe('x');
    expect(back.gradientPath).toBe('rect');
  });
});

describe('the tile rectangle on path gradients (0aaadb29, 5af8de0a)', () => {
  it('lays the tile out on the box; an inverted one keeps the box', () => {
    expect(tileBox(400, 200, [0.5, 0, 0, 0])).toEqual({ x0: 200, y0: 0, x1: 400, y1: 200 });
    expect(tileBox(400, 200, [-1, -1, 0, 0])).toEqual({ x0: -400, y0: -200, x1: 400, y1: 200 });
    expect(tileBox(400, 200, [0.7, 0, 0.7, 0])).toEqual({ x0: 0, y0: 0, x1: 400, y1: 200 });
    expect(tileBox(400, 200, undefined)).toEqual({ x0: 0, y0: 0, x1: 400, y1: 200 });
  });
  it('a circle ends on the circle around the tile, from a focus placed in the shape box', () => {
    const c = circleGradient(400, 200, [1, 1, 0, 0], tileBox(400, 200, [-1, -1, 0, 0]));
    expect(c.cx).toBe(0); expect(c.cy).toBe(0);
    expect(c.r).toBeCloseTo(Math.hypot(800, 400) / 2);
    // The focus is the box's corner, on that circle: kept just inside it.
    expect(c.fx).toBeCloseTo(399.6, 6); expect(c.fy).toBeCloseTo(199.8, 6);
  });
  it('a focus past the end circle is kept just inside it', () => {
    const c = circleGradient(400, 200, [1, 1, 0, 0], { x0: 0, y0: 0, x1: 100, y1: 100 });
    expect(Math.hypot(c.fx - c.cx, c.fy - c.cy)).toBeLessThan(c.r);
  });
  it('an off-centre tile centres the focus in the tile (5af8de0a, then 14c5493d)', () => {
    // The tile is the right half of the shape. fillToRect is relative to tileRect, so a centred focus sits at the
    // tile's centre and the ramp runs to both tile edges alike.
    const tile = { x0: 200, y0: 0, x1: 400, y1: 200 };
    const at = (x: number) => rectPosition(CENTRE, tile, [x, 100]);
    expect(at(300)).toBe(0);
    expect(at(350)).toBeCloseTo(0.5, 9);
    expect(at(250)).toBeCloseTo(0.5, 9);
    expect(at(400)).toBe(1);
    expect(at(200)).toBe(1);
  });
  it('a rect path ramps the larger of the distances across and down', () => {
    const tile = { x0: 0, y0: 0, x1: 400, y1: 200 };
    expect(rectPosition(CENTRE, tile, [100, 100])).toBeCloseTo(0.5);
    expect(rectPosition(CENTRE, tile, [300, 150])).toBeCloseTo(0.5);
    expect(rectPosition(CENTRE, tile, [350, 190])).toBeCloseTo(0.9);
    // A focus rectangle is the first stop throughout.
    expect(rectPosition([0.25, 0.25, 0.25, 0.25], tile, [150, 80])).toBe(0);
    expect(focusBox(400, 200, [0.25, 0.25, 0.25, 0.25])).toEqual({ x0: 100, y0: 50, x1: 300, y1: 150 });
  });
  it('the SVG wedges of a rect path agree with the ramp', () => {
    const tile = { x0: 200, y0: 0, x1: 400, y1: 200 };
    const { wedges } = rectWedges(CENTRE, tile, 5000);
    // The focus is the tile's centre: the left and right wedges ramp from it to the tile's left and right edges.
    expect(wedges[0].ramp).toEqual({ x1: 300, y1: 0, x2: 200, y2: 0 });
    expect(wedges[2].ramp).toEqual({ x1: 300, y1: 0, x2: 400, y2: 0 });
    // A tile edge on the wrong side of the focus leaves no room: the last stop throughout.
    expect(rectWedges([0, 0.5, 1, 0.5], { x0: 200, y0: 0, x1: 400, y1: 200 }, 5000).wedges[0].ramp).toBeNull();
    // Top and bottom ramp from the focus to the tile's top and bottom.
    expect(wedges[1].ramp).toEqual({ x1: 0, y1: 100, x2: 0, y2: 0 });
    expect(wedges[3].ramp).toEqual({ x1: 0, y1: 100, x2: 0, y2: 200 });
    // A wedge's side runs from the focus corner through the tile corner, where the two distances are equal.
    const [p0, p1] = wedges[2].points;
    const t = 0.3, q: [number, number] = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
    const across = (q[0] - 300) / 100, up = (100 - q[1]) / 100;
    expect(across).toBeCloseTo(up, 6);
  });
});

describe('tiled path gradients repeat (926b7a86, e187f1d2, b78f16a1, 0c79f0dd)', () => {
  const b = { x0: 0, y0: 0, x1: 400, y1: 200 };
  it('a tile reaching past the shape samples only the shape; a tile inside repeats', () => {
    expect(tiledSample(b, { x0: -400, y0: -200, x1: 400, y1: 200 })).toEqual({ sample: b, repeatX: false, repeatY: false });
    const inner = { x0: 100, y0: 50, x1: 200, y1: 150 };
    expect(tiledSample(b, inner)).toEqual({ sample: inner, repeatX: true, repeatY: true });
    expect(tiledSample(b, { x0: 100, y0: -10, x1: 200, y1: 210 })).toEqual({ sample: { x0: 100, y0: 0, x1: 200, y1: 200 }, repeatX: true, repeatY: false });
  });
  it('a pattern repeats the tile, two mirrored copies along a flipped axis', () => {
    expect(tilePattern(400, 200, { x0: -400, y0: -200, x1: 400, y1: 200 })).toBeNull();
    const p = tilePattern(400, 200, { x0: 0, y0: 0, x1: 100, y1: 200 }, 'xy')!;
    // Only across repeats; down, the pattern reaches far past the shape.
    expect(p.x).toBe(0); expect(p.width).toBe(200);
    expect(p.y).toBeLessThan(-200); expect(p.y + p.height).toBeGreaterThan(400);
    expect(p.copies).toEqual(['translate(0 0)', 'translate(200 0) scale(-1 1)']);
    const plain = tilePattern(400, 200, { x0: 0, y0: 0, x1: 100, y1: 50 })!;
    expect([plain.x, plain.y, plain.width, plain.height]).toEqual([0, 0, 100, 50]);
    expect(plain.copies).toHaveLength(1);
  });
  it('draws: a tiled or rect path gradient as a pattern, a non-repeating circle tile as one radial gradient', () => {
    const el = { id: 'a', kind: 'shape', x: 0, y: 0, w: 400, h: 200, gradientType: 'radial' } as SlideElement;
    const stops = [{ pos: 0, color: '#000000' }, { pos: 100, color: '#ffffff' }];
    const svg = (e: SlideElement) => renderToStaticMarkup(createElement('svg', null, createElement(PathGradientPaint, { id: 'g1', el: e, stops })));
    expect(usesPathGradientPaint(el)).toBe(false);
    const corner = { ...el, gradientCenter: [1, 1] as [number, number], gradientTile: [-1, -1, 0, 0] as [number, number, number, number] };
    expect(usesPathGradientPaint(corner)).toBe(true);
    expect(svg(corner)).toMatch(/<radialGradient id="g1" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="447\.2\d*" fx="399\.6" fy="199\.8"/);
    const tiled = svg({ ...el, gradientTile: [0, 0, 0.75, 0], gradientFlip: 'x' });
    expect(tiled).toContain('<pattern id="g1" patternUnits="userSpaceOnUse" x="0"');
    expect(tiled).toContain('width="200"');
    expect(tiled).toContain('scale(-1 1)');
    const rect = svg({ ...el, gradientPath: 'rect' });
    expect(rect).toContain('<pattern id="g1"');
    expect((rect.match(/<polygon/g) ?? []).length).toBe(4);
    expect(rect).toContain('id="g1-w2"');
  });
});

describe('the slide transition clock (5c179822, 877e6db6)', () => {
  it('a slow first frame does not use up the transition', () => {
    const c = transitionClock(10_000, 500);
    // The first frame renders for two seconds; it still shows the start of the transition.
    expect(c.progress(10_000)).toBe(0);
    // The frame after it starts the clock.
    expect(c.progress(12_000)).toBe(0);
    expect(c.progress(12_250)).toBeCloseTo(0.5, 9);
    expect(c.progress(12_500)).toBe(1);
    expect(c.progress(20_000)).toBe(1);
  });
  it('a hidden show (no frames) expires the transition from the key press', () => {
    const c = transitionClock(10_000, 500);
    expect(c.expired(10_499)).toBe(false);
    expect(c.expired(10_500)).toBe(true);
    // Drawing frames does not move the key press; a window hidden once the drawn clock runs keeps that
    // clock (DeckCraft 440c084d, tests/deckcraftSync17Show.test.ts).
    c.progress(10_100); c.progress(11_000);
    expect(c.start).toBe(10_000);
    expect(c.expired(10_600)).toBe(false);
    expect(c.expired(11_500)).toBe(true);
  });
  it('a zero or broken duration still ends', () => {
    const c = transitionClock(0, Number.NaN);
    c.progress(0);
    c.progress(5);
    expect(c.progress(6)).toBe(1);
    expect(c.expired(6)).toBe(true);
  });
});
