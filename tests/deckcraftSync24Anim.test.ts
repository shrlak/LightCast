// DeckCraft 553cbd8.. animation timing: repeated effects finish on their last millisecond (ba19a1bb), delayed and
// concurrent effects end on their scheduled millisecond (4f0553f8), and Play All (모두 재생) keeps exact step boundaries
// (26367451) without moving the instant before one onto it (d74fdc6c). The engine's timeline is DeckCraft's
// (engine/deckcraft/anim, rebuilt into the wasm); LightCast's own clock (`buildPosition`) and the advanced timeline's
// bars (`timelineBars`) now count in milliseconds too.
import { describe, expect, it } from 'vitest';
import { buildPosition, buildStates, slideTimeline, stepSeconds, type LiveBuild } from '../src/domain/animations';
import { timelineBars } from '../src/domain/animTimeline';
import type { Slide, SlideAnimation, SlideElement } from '../src/domain/types';

const box = (id: string, x: number): SlideElement => ({ id, kind: 'shape', shape: 'rect', x, y: 100, w: 100, h: 100, fill: '#336699' } as SlideElement);
const anim = (id: string, elementId: string, extra: Partial<SlideAnimation> = {}): SlideAnimation =>
  ({ id, elementId, effect: 'fade', class: 'entrance', start: 'click', durationMs: 500, delayMs: 0, ...extra });
const slideOf = (animations: SlideAnimation[]): Slide =>
  ({ id: 's', group: '', text: '', elements: [...new Set(animations.map((a) => a.elementId))].map((id, i) => box(id, i * 120)), animations } as Slide);

const f64 = new Float64Array(1);
const i64 = new BigInt64Array(f64.buffer);
const next = (x: number, dir: 1 | -1) => { f64[0] = x; i64[0] += BigInt(dir); return f64[0]; };

const playAll: LiveBuild = { step: 0, startedAt: 0, all: true };
const stateAt = (slide: Slide, id: string, now: number, build: LiveBuild = playAll) => buildStates(slide, slide.elements!, build, now)!.states[id];

describe('a repeated effect ends on its exact millisecond (ba19a1bb)', () => {
  it('6 × 100 ms lasts exactly 0.6 s', () => {
    const tl = slideTimeline(slideOf([anim('1', 'a', { durationMs: 100, repeat: 6 })]))!;
    expect(tl.durations[0]).toBe(0.6);
    expect(tl.total).toBe(0.6);
  });
});

describe('delayed and concurrent effects end on their scheduled millisecond (4f0553f8)', () => {
  it('a delayed repeat ends before the effect after it starts', () => {
    const fade = anim('1', 'a', { durationMs: 150, delayMs: 20, repeat: 3 });
    expect(slideTimeline(slideOf([fade]))!.durations[0]).toBe(0.47);
    const chained = [fade, anim('2', 'b', { durationMs: 150, delayMs: 20, repeat: 3, start: 'after' })];
    expect(slideTimeline(slideOf(chained))!.durations[0]).toBe(0.94);
    // The advanced timeline puts the chained bar on the same millisecond.
    const bars = timelineBars(chained);
    expect(bars[1].base).toBe(0.47);
    expect(bars[1].start).toBe(0.49);
  });

  it('a delayed repeat stays finished while a longer effect plays on', () => {
    const slide = slideOf([anim('1', 'a', { durationMs: 690, delayMs: 60, repeat: 5 }), anim('2', 'b', { durationMs: 4000, start: 'with' })]);
    const build: LiveBuild = { step: 0, startedAt: 0 };
    expect(stateAt(slide, 'a', 3509, build).opacity).toBeLessThan(1);
    const done = stateAt(slide, 'a', 3510, build);
    expect(done.visible).toBe(true);
    expect(done.opacity).toBe(1);
  });

  it('a triggered With Previous effect that ends sooner does not pull in the next After Previous one', () => {
    const bars = timelineBars([
      anim('1', 'a', { trigger: 'x', durationMs: 1000 }),
      anim('2', 'b', { trigger: 'x', durationMs: 200, start: 'with' }),
      anim('3', 'c', { trigger: 'x', durationMs: 100, start: 'after' }),
    ]);
    expect(bars[2].start).toBe(1);
  });
});

describe('Play All keeps exact boundaries across click steps (26367451)', () => {
  const steps = [anim('1', 'a', { durationMs: 50 }), anim('2', 'b', { class: 'exit', effect: 'fadeOut', durationMs: 60, delayMs: 10 })];

  it('an exit finishes at 0.12 s on the Play All clock, and not a moment before', () => {
    const slide = slideOf(steps);
    const tl = slideTimeline(slide)!;
    expect(tl.total).toBe(0.12);
    expect(buildPosition(tl, playAll, 120)).toMatchObject({ step: 1, t: 0.07 });
    expect(stateAt(slide, 'b', next(120, -1)).visible).toBe(true);
    expect(stateAt(slide, 'b', 120).visible).toBe(false);
  });

  it('the same instant finishes it while a concurrent effect holds the step open', () => {
    const slide = slideOf([...steps, anim('3', 'c', { durationMs: 200, start: 'with' })]);
    expect(buildPosition(slideTimeline(slide)!, playAll, 120)).toMatchObject({ step: 1, t: 0.07 });
    expect(stateAt(slide, 'b', 120).visible).toBe(false);
  });
});

describe('Play All keeps the instant before a boundary before it (d74fdc6c)', () => {
  it('hides at the boundary and never early', () => {
    const slide = slideOf([
      anim('1', 'a', { durationMs: 10 }),
      anim('2', 'b', { durationMs: 10 }),
      anim('3', 'c', { class: 'exit', effect: 'fadeOut', durationMs: 150 }),
      anim('4', 'd', { durationMs: 200, start: 'with' }),
    ]);
    const tl = slideTimeline(slide)!;
    const end = 170;
    expect(stateAt(slide, 'c', next(end, -1)).visible).toBe(true);
    expect(stateAt(slide, 'c', end).visible).toBe(false);
    expect(stateAt(slide, 'c', next(end, 1)).visible).toBe(false);
    expect(buildPosition(tl, playAll, next(end, -1)).t).toBeLessThan(0.15);
    expect(buildPosition(tl, playAll, end)).toMatchObject({ step: 2, t: 0.15 });
    expect(buildPosition(tl, playAll, next(end, 1)).t).toBeGreaterThan(0.15);
  });

  it('stepSeconds keeps each side of a scheduled millisecond', () => {
    expect(stepSeconds(170, 20)).toBe(0.15);
    expect(stepSeconds(next(170, -1), 20)).toBeLessThan(0.15);
    expect(stepSeconds(next(170, 1), 20)).toBeGreaterThan(0.15);
    expect(stepSeconds(1234.5, 1000)).toBeCloseTo(0.2345, 12);
    expect(stepSeconds(0, 0)).toBe(0);
  });

  it('a slide show step that starts after the transition still waits for it', () => {
    const slide = slideOf([anim('1', 'a', { durationMs: 100, start: 'with' })]);
    const tl = slideTimeline(slide)!;
    expect(buildPosition(tl, { step: 0, startedAt: 500 }, 200)).toMatchObject({ step: 0, t: 0 });
    expect(stateAt(slide, 'a', 200, { step: 0, startedAt: 500 }).visible).toBe(false);
  });
});
