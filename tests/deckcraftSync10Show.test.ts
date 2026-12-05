// DeckCraft sync 10 — Morph pairing (#2467) and the slide show's click during a transition (#2084).
import { describe, expect, it } from 'vitest';
import { morphFrame, morphPairs, sameMorphObject } from '../src/domain/morph';
import { finishTransition, transitionPlaying } from '../src/domain/showTransition';
import { createSeedLibrary } from '../src/domain/defaults';
import { goLive } from '../src/domain/live';
import { createInitialState, reducer } from '../src/domain/reducer';
import { liveCanvasProps } from '../src/ui/liveProps';
import type { Slide, SlideElement } from '../src/domain/types';

const el = (id: string, more: Partial<SlideElement> = {}): SlideElement => ({ id, kind: 'shape', shape: 'rect', x: 0, y: 0, w: 100, h: 100, ...more });

describe('Morph pairs a name only when it is the same object (#2467)', () => {
  it('a same-named object with other text fades in place; !!name still pairs it', () => {
    const a = [el('a', { kind: 'text', shape: undefined, name: '제목', text: '첫째' })];
    const b = [el('b', { kind: 'text', shape: undefined, name: '제목', text: '둘째', x: 300 })];
    expect(morphPairs(a, b)).toEqual([]);
    const f = morphFrame(a, b, 0.5);
    expect(f.oldOnly.map((e) => e.id)).toEqual(['a']);
    expect(f.newOnly.map((e) => e.id)).toEqual(['b']);
    const forced = (e: SlideElement) => ({ ...e, name: '!!제목' });
    expect(morphPairs(a.map(forced), b.map(forced))).toEqual([['a', 'b']]);
    // A forced pair with other text cross-fades its text while it moves.
    const ff = morphFrame(a.map(forced), b.map(forced), 0.5);
    expect(ff.fadingOut.map((e) => e.text)).toEqual(['첫째']);
    expect(ff.fadingIn.map((e) => e.text)).toEqual(['둘째']);
  });

  it('moves, resizes and recolours a same-named object; a changed outline or crop is still the same object', () => {
    expect(morphPairs([el('a', { name: 'n', fill: '#000000' })], [el('b', { name: 'n', fill: '#ffffff', x: 50, w: 10, rotation: 30 })])).toEqual([['a', 'b']]);
    // Shapes and pictures morph their outline …
    expect(morphPairs([el('a', { name: 'n' })], [el('b', { name: 'n', shape: 'ellipse', adj: [5] })])).toEqual([['a', 'b']]);
    const pic = (id: string, more: Partial<SlideElement> = {}) => el(id, { kind: 'image', shape: undefined, mediaId: 'm1', name: '사진', ...more });
    expect(morphPairs([pic('a')], [pic('b', { maskShape: 'ellipse' })])).toEqual([['a', 'b']]);
    // … and a picture its crop.
    expect(morphPairs([pic('a')], [pic('b', { crop: [0.1, 0, 0, 0.2] })])).toEqual([['a', 'b']]);
    // Another picture, or another outline line, is another object.
    expect(morphPairs([pic('a')], [pic('b', { mediaId: 'm2' })])).toEqual([]);
    expect(morphPairs([el('a', { name: 'n' })], [el('b', { name: 'n', dash: 'dot' })])).toEqual([]);
    expect(sameMorphObject(pic('a'), pic('b', { crop: [0.1, 0, 0, 0] }))).toBe(true);
    expect(sameMorphObject(pic('a', { crop: [0.1, 0, 0, 0] }), pic('b', { crop: [0, 0, 0, 0.3], maskShape: 'ellipse' }))).toBe(false);
  });

  it('passes over an incompatible same-named candidate for the next compatible one (b6c8adba)', () => {
    const a = [el('a', { kind: 'text', shape: undefined, name: 'n', text: 'x' })];
    const b = [el('b1', { kind: 'text', shape: undefined, name: 'n', text: 'y' }), el('b2', { kind: 'text', shape: undefined, name: 'n', text: 'x', x: 40 })];
    expect(morphPairs(a, b)).toEqual([['a', 'b2']]);
    // Repeated same-named pictures pair in slide order.
    const pic = (id: string, x: number) => el(id, { kind: 'image', shape: undefined, mediaId: 'm', name: 'p', x });
    expect(morphPairs([pic('a1', 0), pic('a2', 0)], [pic('b1', 5), pic('b2', 9)])).toEqual([['a1', 'b1'], ['a2', 'b2']]);
  });

  it('a candidate taken through one signature is retired from the others (f51dc225, ef4a4f4f)', () => {
    // b is filed under its exact content and its outline-free content; a1 takes it by outline, a2 (exact) must not get it again.
    const a = [el('a1', { name: 'n', shape: 'ellipse' }), el('a2', { name: 'n' })];
    const b = [el('b', { name: 'n' })];
    const pairs = morphPairs(a, b);
    expect(pairs).toEqual([['a1', 'b']]);
    expect(new Set(pairs.map((p) => p[1])).size).toBe(pairs.length);
  });

  it('the preset-shape fallback pairs only the same object (218bf7fa)', () => {
    expect(morphPairs([el('a', { fill: '#ff0000' })], [el('b', { fill: '#0000ff', x: 400 })])).toEqual([['a', 'b']]);
    expect(morphPairs([el('a')], [el('b', { strokeWidth: 8 })])).toEqual([]);
    expect(morphPairs([el('a')], [el('b', { glow: '#ff0000' })])).toEqual([]);
  });

  it('negative zero is zero (04588182)', () => {
    expect(morphPairs([el('a', { name: 'n', adj: [-0] })], [el('b', { name: 'n', adj: [0] })])).toEqual([['a', 'b']]);
  });

  it('pairs a duplicated group: members with new ids, a new group id and a connector glued to the copies (ef4a4f4f)', () => {
    const group = (g: string, p: string): SlideElement[] => [
      el(`${p}1`, { name: '상자', groupId: g, groupName: '그룹 1' }),
      el(`${p}2`, { name: '원', shape: 'ellipse', groupId: g, groupName: '그룹 1' }),
      el(`${p}3`, { name: '연결선', shape: 'line', groupId: g, groupName: '그룹 1', connect: { from: { id: `${p}1`, site: 3 }, to: { id: `${p}2`, site: 1 } } }),
    ];
    const a = group('g1', 'a');
    const b = group('g2', 'b').map((e) => ({ ...e, x: e.x + 300, groupName: '그룹 2' }));
    expect(morphPairs(a, b)).toEqual([['a1', 'b1'], ['a2', 'b2'], ['a3', 'b3']]);
    // A connector glued to other sites is another line.
    const moved = b.map((e) => (e.connect ? { ...e, connect: { from: { id: 'b1', site: 0 }, to: e.connect.to } } : e));
    expect(morphPairs(a, moved)).toEqual([['a1', 'b1'], ['a2', 'b2']]);
  });

  it('stays linear for 20,000 same-named objects with distinct text (29f90a37, 7df135e8)', () => {
    const n = 20_000;
    const a = Array.from({ length: n }, (_, i) => el(`a${i}`, { kind: 'text', shape: undefined, name: 'n', text: `t${i}` }));
    const b = Array.from({ length: n }, (_, i) => el(`b${i}`, { kind: 'text', shape: undefined, name: 'n', text: `t${n - 1 - i}`, x: 10 }));
    const started = performance.now();
    const pairs = morphPairs(a, b);
    expect(performance.now() - started).toBeLessThan(5_000);
    expect(pairs).toHaveLength(n);
    expect(pairs[0]).toEqual(['a0', `b${n - 1}`]);
    // Pictures that differ only in a property outside what Morph interpolates never share a queue either.
    const pa = Array.from({ length: n }, (_, i) => el(`p${i}`, { kind: 'image', shape: undefined, mediaId: 'm', name: 'p', pictureFilter: `opacity(${i})` }));
    const pb = Array.from({ length: n }, (_, i) => el(`q${i}`, { kind: 'image', shape: undefined, mediaId: 'm', name: 'p', pictureFilter: `opacity(${n + i})` }));
    const t2 = performance.now();
    expect(morphPairs(pa, pb)).toEqual([]);
    expect(performance.now() - t2).toBeLessThan(5_000);
  });
});

const first: Slide = { id: 's1', group: 'Slide', text: '' };
const second: Slide = {
  id: 's2', group: 'Slide', text: '', elements: [el('b')],
  transition: { kind: 'fade', duration: 400 },
  animations: [{ id: 'w', elementId: 'b', effect: 'fade', class: 'entrance', start: 'with', durationMs: 500, delayMs: 0 }],
};
const clicked: Slide = {
  id: 's3', group: 'Slide', text: '', elements: [el('c')],
  transition: { kind: 'fade', duration: 1000 },
  animations: [{ id: 'k', elementId: 'c', effect: 'fade', class: 'entrance', start: 'click', durationMs: 500, delayMs: 0 }],
};
const last: Slide = { id: 's4', group: 'Slide', text: '' };

function show(slides: Slide[]) {
  const lib = createSeedLibrary();
  lib.presentations = [{ id: 'deck', title: '발표', themeId: 'theme_classic', slides } as (typeof lib.presentations)[number]];
  return goLive(createInitialState(lib), { presentationId: 'deck', seq: 0 }, 0);
}

describe('slide show: a click during a transition finishes it (#2084)', () => {
  it('the click only finishes the transition; the next click goes on', () => {
    let s = reducer(show([first, second, last]), { type: 'live/next', now: 10_000 });
    expect(s.live.slide?.id).toBe('s2');
    expect(s.live.transitionEnds).toBe(10_400);
    expect(transitionPlaying(s.live, 10_100)).toBe(true);
    // A click 0.1 s in: the slide shows in full and its With Previous entrance starts now, not at 10.4 s.
    s = reducer(s, { type: 'live/next', now: 10_100 });
    expect(s.live.slide?.id).toBe('s2');
    expect(s.live.transitionFinished).toBe(true);
    expect(s.live.build?.startedAt).toBe(10_100);
    expect(liveCanvasProps(s.live).transitionFinished).toBe(true);
    expect(transitionPlaying(s.live, 10_200)).toBe(false);
    // The next click goes on, and the new slide's transition plays again.
    s = reducer(s, { type: 'live/next', now: 10_200 });
    expect(s.live.slide?.id).toBe('s4');
    expect(s.live.transitionFinished).toBe(false);
    expect(liveCanvasProps(s.live).transitionFinished).toBe(false);
  });

  it("does not start the slide's next click animation under the transition", () => {
    let s = reducer(show([first, clicked]), { type: 'live/next', now: 5_000 });
    expect(s.live.build).toEqual({ step: 0, startedAt: null });
    s = reducer(s, { type: 'live/next', now: 5_500 });
    expect(s.live.build).toEqual({ step: 0, startedAt: null });
    expect(s.live.transitionFinished).toBe(true);
    s = reducer(s, { type: 'live/next', now: 5_600 });
    expect(s.live.build).toEqual({ step: 0, startedAt: 5_600 });
  });

  it('a click after the transition, a cut, and the slide’s own timing go straight on', () => {
    const after = reducer(reducer(show([first, second, last]), { type: 'live/next', now: 10_000 }), { type: 'live/next', now: 10_400 });
    // s2's only animation started with the slide, so the click goes to the next slide.
    expect(after.live.slide?.id).toBe('s4');
    const cut = reducer(show([first, { ...second, transition: { kind: 'cut', duration: 1 } }, last]), { type: 'live/next', now: 10_000 });
    expect(cut.live.transitionEnds).toBeNull();
    expect(finishTransition(cut.live, 10_001)).toBeNull();
    const auto = reducer(show([first, { ...second, animations: [] }, last]), { type: 'live/next', now: 10_000 });
    expect(reducer(auto, { type: 'live/next', now: 10_100, auto: true }).live.slide?.id).toBe('s4');
    expect(reducer(auto, { type: 'live/next', now: 10_100 }).live.slide?.id).toBe('s2');
  });

  it('the end screen plays no transition', () => {
    let s = reducer(show([first, second]), { type: 'live/next', now: 0 });
    s = reducer(s, { type: 'live/next', now: 1_000 });
    s = reducer(s, { type: 'live/next', now: 2_000 });
    expect(s.live.ended).toBe(true);
    expect(transitionPlaying(s.live, 2_001)).toBe(false);
  });
});
