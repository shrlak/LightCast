// DeckCraft 74591ab..7c5bbed, the slide canvas and its panes: a cancelled press abandons its drag and its smart guides
// (97a6f1c5, ca339a8e), the grid draws every spacing at any zoom (7336202a), ruler numbers keep room for themselves on
// whole centimetres (6028b62d), the eyedropper ends on a document switch (5f87b680), Ctrl+wheel / pinch zooms about the
// pointer from Fit to Window too (f4761dc7, 2d9061bb), the slide pane reveals a slide that takes the current one's place
// (3c267a5c) and selects all its slides with Ctrl+A (0811adbf), and rerouting connectors copies only what it changes
// (4f338e03).
import { describe, expect, it } from 'vitest';
import { anchoredScroll, cancelledPress, toolEndsOnDocumentSwitch, wheelZoom } from '../src/domain/canvasGestures';
import { gridStep } from '../src/domain/guides';
import { PX_PER_CM, rulerLabelStep, rulerTicks, RULER_LABEL_MIN_PX } from '../src/domain/tabStops';
import { ZOOM_MAX, ZOOM_MIN } from '../src/domain/viewOptions';
import { paneRevealKey, paneSelectAll, type PaneSlide } from '../src/ui/ppt/paneRows';
import { routeConnectors } from '../src/domain/editOps';
import type { SlideElement } from '../src/domain/types';

describe('a cancelled press abandons its drag (97a6f1c5, ca339a8e)', () => {
  it('a move, resize, rotation, line, shape, marquee, table, guide or point drag is abandoned', () => {
    for (const mode of ['move', 'resize', 'rotate', 'lineEnd', 'adjust', 'marquee', 'draw', 'tdraw', 'tnew', 'guide', 'point', 'ctrl']) {
      expect(cancelledPress(mode, null)).toBe('abandon');
      expect(cancelledPress(mode, { kind: 'shape' })).toBe('abandon');
    }
  });
  it('a pen stroke or a scribble is dropped; a freeform or motion path being clicked out goes on', () => {
    expect(cancelledPress('ink', { kind: 'pen' })).toBe('abandon');
    expect(cancelledPress('ink', { kind: 'freeform', scribble: true })).toBe('abandon');
    expect(cancelledPress('ink', { kind: 'freeform' })).toBe('release');
    expect(cancelledPress('ink', { kind: 'motionPath' })).toBe('release');
  });
});

describe('the grid draws a line every spacing at any zoom (7336202a)', () => {
  it('zoomed far out it is still drawn, at the grid spacing', () => {
    expect(gridStep(24, 0.1)).toBeCloseTo(2.4);
    expect(gridStep(24, 2)).toBe(48);
    expect(gridStep(24, Number.NaN)).toBeNull();
  });
});

describe('ruler numbers on whole centimetres with room for themselves (6028b62d)', () => {
  it('every centimetre where there is room, else every 2, 5, 10 … centimetres', () => {
    for (const scale of [0.05, 0.1, 0.2, 0.3, 0.5, 1, 2, 4]) {
      const step = rulerLabelStep(scale);
      expect(Number.isInteger(step)).toBe(true);
      expect(step * PX_PER_CM * scale).toBeGreaterThanOrEqual(RULER_LABEL_MIN_PX);
    }
    expect(rulerLabelStep(1)).toBe(1);
    expect(rulerLabelStep(0.2)).toBe(2);
    expect(rulerLabelStep(0.1)).toBe(5);
  });
  it('only the whole centimetres of the step are numbered; marks that would run together are left out', () => {
    const t = rulerTicks(0, 1440, 720, 0.2);
    const labelled = t.filter((m) => m.label !== undefined);
    expect(labelled.every((m) => (m.label ?? 0) % 2 === 0)).toBe(true);
    expect(labelled.map((m) => m.label)).toContain(0);
    expect(t.some((m) => m.kind === 'minor')).toBe(false);
    // Without a scale (and at a comfortable one) every centimetre is numbered, with quarter marks.
    expect(rulerTicks(0, 1440, 720).filter((m) => m.label !== undefined)).toHaveLength(rulerTicks(0, 1440, 720, 1).filter((m) => m.label !== undefined).length);
    expect(rulerTicks(0, 1440, 720, 1).some((m) => m.kind === 'minor')).toBe(true);
  });
});

describe('the eyedropper ends when another presentation is shown (5f87b680)', () => {
  it('투명한 색 설정 ends; drawing tools are left alone', () => {
    expect(toolEndsOnDocumentSwitch({ kind: 'eyedrop' })).toBe(true);
    expect(toolEndsOnDocumentSwitch({ kind: 'shape' })).toBe(false);
    expect(toolEndsOnDocumentSwitch(null)).toBe(false);
  });
});

describe('Ctrl+wheel and pinch zoom about the pointer, from Fit to Window too (f4761dc7, 2d9061bb)', () => {
  it('up zooms in, down zooms out, from the scale shown, kept between 10 % and 400 %', () => {
    const fitted = 0.53;
    expect(wheelZoom(fitted, -100)).toBeGreaterThan(fitted);
    expect(wheelZoom(fitted, 100)).toBeLessThan(fitted);
    // A small pinch step zooms a little.
    expect(Math.abs(wheelZoom(1, -4) - 1)).toBeLessThan(0.02);
    expect(wheelZoom(ZOOM_MAX, -100)).toBe(ZOOM_MAX);
    expect(wheelZoom(ZOOM_MIN, 100)).toBe(ZOOM_MIN);
  });
  it('the point under the pointer stays there', () => {
    // The slide's left edge was at 100 on screen, 800 wide; the pointer at 500 (half way). Zoomed to 1600 wide, the
    // edge (at the old scroll 0) is at 100: scroll so the half-way point (900) comes back to 500.
    expect(anchoredScroll(0, 100, 1600, 0.5, 500)).toBe(400);
    // Already scrolled: the same correction on top.
    expect(anchoredScroll(50, 100, 1600, 0.5, 500)).toBe(450);
    // Zoomed out so the slide fits: no scrolling below 0.
    expect(anchoredScroll(0, 300, 400, 0.5, 500)).toBe(0);
  });
});

describe('the 슬라이드 pane (3c267a5c, 0811adbf)', () => {
  const pres = (id: string) => ({ id }) as PaneSlide['presentation'];
  const row = (key: string, slideId: string, p: string, itemIndex: number | null): PaneSlide =>
    ({ kind: 'slide', key, slide: { id: slideId } as PaneSlide['slide'], presentation: pres(p), itemIndex, seq: 0, number: 1 });
  it('another slide in the current one\'s place is revealed', () => {
    expect(paneRevealKey(row('s-0-2', 'a', 'p', 0))).not.toBe(paneRevealKey(row('s-0-2', 'b', 'p', 0)));
    expect(paneRevealKey(row('s-0-2', 'a', 'p', 0))).toBe(paneRevealKey(row('s-0-2', 'a', 'p', 0)));
    expect(paneRevealKey(null)).toBeNull();
  });
  it('Select All picks every slide of the presentation being edited, not the playlist\'s others', () => {
    const rows = [row('s-0-0', 'a', 'p', 0), row('s-0-1', 'b', 'p', 0), row('s-1-0', 'c', 'q', 1), row('s-2-0', 'a', 'p', 2)];
    expect(paneSelectAll(rows, rows[1])).toEqual(['s-0-0', 's-0-1']);
    expect(paneSelectAll(rows, rows[2])).toEqual(['s-1-0']);
    expect(paneSelectAll(rows, null)).toEqual([]);
  });
});

describe('rerouting connectors copies only what it changes (4f338e03)', () => {
  const box = (id: string, x: number): SlideElement => ({ id, kind: 'shape', shape: 'rect', x, y: 100, w: 100, h: 100 }) as SlideElement;
  it('nothing moved: the same list and objects; a moved end: only that connector is new', () => {
    const els: SlideElement[] = [box('a', 100), box('b', 500),
      { id: 'k', kind: 'shape', shape: 'straightConnector1', x: 0, y: 0, w: 10, h: 10, connect: { from: { id: 'a', site: 3 }, to: { id: 'b', site: 1 } } } as SlideElement,
      { id: 'half', kind: 'shape', shape: 'straightConnector1', x: 0, y: 0, w: 10, h: 10, connect: { from: { id: 'a', site: 3 } } } as SlideElement];
    const routed = routeConnectors(els);
    expect(routed[0]).toBe(els[0]);
    expect(routed[3]).toBe(els[3]);
    // Routed once, a second pass changes nothing.
    expect(routeConnectors(routed)).toBe(routed);
    const moved = routeConnectors(routed.map((e) => (e.id === 'b' ? { ...e, x: 700 } : e)));
    expect(moved[2]).not.toBe(routed[2]);
    expect(moved[3]).toBe(routed[3]);
  });
  it('an end whose object is gone still comes unglued', () => {
    const els = [box('a', 100), { id: 'k', kind: 'shape', shape: 'straightConnector1', x: 0, y: 0, w: 10, h: 10, connect: { from: { id: 'a', site: 3 }, to: { id: 'gone', site: 1 } } } as SlideElement];
    expect(routeConnectors(els)[1].connect).toEqual({ from: { id: 'a', site: 3 }, to: undefined });
  });
});
