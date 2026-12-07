// DeckCraft sync c2e9cb6..d87969e: picture corrections that change nothing add no edit and can be typed
// (c0fb0778, 5fcaad19, 68a03baf, 68e25c02, d87969e9); Hide Slide on the whole selection (6fc7c0a7, e1e0e010);
// animation easing (886ba4b7, 82ce5caf); Desaturate grays text, and a shape's own fill but not a text box's
// (bed4db6f, 8667029f, 669aa15c, 11f10a85); paragraph animations honour triggers (9b2c47f3, already in LightCast).
import { describe, expect, it } from 'vitest';
import {
  CORRECTION_FIELDS, correctionPercent, opacityChanges, parseCorrection, pictureAdjustChanges,
} from '../src/domain/pictureFormat';
import { allSlidesHidden, toggleSlidesHidden } from '../src/domain/slideEditing';
import { animSpec, boxLook, buildStates, easingOf, easingPatch } from '../src/domain/animations';
import { readAnimations } from '../src/domain/io/pptxTiming';
import { animationsXml } from '../src/domain/io/odpAnim';
import { find, parseMarkup } from '../src/domain/io/markup';
import { grayOf, paragraphStyle } from '../src/ui/ShowEffects';
import type { Slide, SlideAnimation, SlideElement } from '../src/domain/types';

const field = (key: string) => CORRECTION_FIELDS.find((f) => f.key === key)!;

describe('picture corrections: no undo step for a value that changes nothing, typed values', () => {
  it('the same correction again, or with percentage round-off, is no change', () => {
    const cur = { original: 'm', brightness: 0.2000000001, contrast: 0.3 };
    expect(pictureAdjustChanges(cur, { brightness: 0.2 })).toBe(false);
    expect(pictureAdjustChanges(cur, { brightness: 0.07 })).toBe(true);
    expect(pictureAdjustChanges(cur, { contrast: 0.3, brightness: 0.2 })).toBe(false);
    // Unset and 0 are the same correction; unset recolour is 'none'.
    expect(pictureAdjustChanges({ original: 'm' }, { saturation: undefined, sharpness: 0, recolor: 'none' })).toBe(false);
    expect(pictureAdjustChanges(undefined, { recolor: 'grayscale' })).toBe(true);
    // Reset changes only an adjusted picture.
    expect(pictureAdjustChanges(undefined, null)).toBe(false);
    expect(pictureAdjustChanges({ original: 'm' }, null)).toBe(false);
    expect(pictureAdjustChanges(cur, null)).toBe(true);
    expect(opacityChanges(undefined, 1)).toBe(false);
    expect(opacityChanges(0.8, 0.8000000001)).toBe(false);
    expect(opacityChanges(0.8, 0.5)).toBe(true);
  });

  it('a typed percentage maps to the stored value, clamped to the field, and back', () => {
    expect(parseCorrection(field('brightness'), '20')).toBeCloseTo(0.2);
    expect(parseCorrection(field('brightness'), ' -35 % ')).toBeCloseTo(-0.35);
    expect(parseCorrection(field('contrast'), '250')).toBeCloseTo(1);
    expect(parseCorrection(field('saturation'), '150')).toBeCloseTo(0.5);
    expect(parseCorrection(field('saturation'), '-5')).toBeCloseTo(-1);
    expect(parseCorrection(field('transparency'), '30')).toBeCloseTo(0.7);
    expect(parseCorrection(field('sharpness'), 'abc')).toBeNull();
    expect(parseCorrection(field('sharpness'), '')).toBeNull();
    const pic = { picture: { original: 'm', brightness: 0.2, saturation: -0.34 }, opacity: 0.7 };
    expect(correctionPercent(pic, 'brightness')).toBe(20);
    expect(correctionPercent(pic, 'saturation')).toBe(66);
    expect(correctionPercent(pic, 'transparency')).toBe(30);
    expect(correctionPercent({}, 'contrast')).toBe(0);
    // Typing back what is shown is no change.
    expect(pictureAdjustChanges(pic.picture, { brightness: parseCorrection(field('brightness'), String(correctionPercent(pic, 'brightness')))! })).toBe(false);
  });
});

describe('slide pane: 슬라이드 숨기기 acts on every selected slide', () => {
  const slides: Slide[] = ['a', 'b', 'c', 'd'].map((id) => ({ id, group: 'Slide', text: '', ...(id === 'a' ? { disabled: true } : {}) }));
  it('a mixed selection hides; a fully hidden one shows again', () => {
    expect(allSlidesHidden(slides, ['a', 'b', 'c'])).toBe(false);
    const hidden = toggleSlidesHidden(slides, ['a', 'b', 'c']);
    expect(hidden.map((s) => !!s.disabled)).toEqual([true, true, true, false]);
    expect(hidden[0]).toBe(slides[0]);
    expect(allSlidesHidden(hidden, ['a', 'b', 'c'])).toBe(true);
    expect(toggleSlidesHidden(hidden, ['c', 'b', 'a']).map((s) => !!s.disabled)).toEqual([false, false, false, false]);
    expect(allSlidesHidden(slides, ['zz'])).toBe(false);
    expect(toggleSlidesHidden(slides, ['zz']).map((s) => !!s.disabled)).toEqual([true, false, false, false]);
  });
});

const anim = (more: Partial<SlideAnimation> = {}): SlideAnimation => ({ id: 'an', elementId: 'b', effect: 'fade', class: 'entrance', start: 'with', durationMs: 1000, delayMs: 0, ...more });

describe('animation easing (부드럽게 시작 / 부드럽게 종료 / 바운스 종료)', () => {
  it('sets one value, keeps the others, refuses out of range and keeps start + end within the duration', () => {
    const a = { smoothStart: 0.25, smoothEnd: 0.5, bounceEnd: 0.1 };
    expect(easingPatch(a, 'smoothEnd', 0)).toEqual({ smoothEnd: undefined });
    expect(easingPatch(a, 'bounceEnd', 0.75)).toEqual({ bounceEnd: 0.75 });
    expect(easingPatch(a, 'smoothStart', 1.1)).toBeNull();
    expect(easingPatch(a, 'smoothStart', NaN)).toBeNull();
    expect(easingPatch(a, 'smoothStart', 0.8)).toEqual({ smoothStart: 0.8, smoothEnd: expect.closeTo(0.2) });
    expect(easingOf({ smoothStart: 0.7, smoothEnd: 0.6, bounceEnd: 3 })).toEqual({ smoothStart: 0.7, smoothEnd: expect.closeTo(0.3), bounceEnd: 1 });
    expect(easingOf({})).toEqual({});
  });

  it('reaches the engine and slows an eased fade early on', () => {
    const el: SlideElement = { id: 'b', kind: 'shape', shape: 'rect', x: 0, y: 0, w: 100, h: 100 };
    const slide = (a: SlideAnimation): Slide => ({ id: 's', group: 'Slide', text: '', elements: [el], animations: [a] });
    expect(animSpec(slide(anim({ smoothStart: 0.5 })))!.anims[0].smoothStart).toBe(0.5);
    const opacity = (a: SlideAnimation) => buildStates(slide(a), [el], { step: 0, startedAt: 0 }, 200)!.states.b.opacity;
    expect(opacity(anim({ smoothStart: 0.5, smoothEnd: 0.5 }))).toBeLessThan(opacity(anim()) - 0.02);
  });

  it('PPTX accel / decel / p14:bounceEnd come in; ODP writes smil:accelerate / decelerate', () => {
    const xml = `<p:sld xmlns:p="p"><p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" nodeType="tmRoot"><p:childTnLst><p:seq><p:cTn id="2" nodeType="mainSeq"><p:childTnLst><p:par><p:cTn id="3"><p:childTnLst><p:par><p:cTn id="4" presetID="10" presetClass="entr" nodeType="clickEffect" accel="25000" decel="50000" p14:bounceEnd="10000"><p:childTnLst><p:animEffect><p:cBhvr><p:cTn id="5" dur="500"/><p:tgtEl><p:spTgt spid="7"/></p:tgtEl></p:cBhvr></p:animEffect></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing></p:sld>`;
    const read = readAnimations(find(parseMarkup(xml), 'sld')[0], new Map([['7', ['b']]]));
    expect(read.animations[0]).toMatchObject({ elementId: 'b', smoothStart: 0.25, smoothEnd: 0.5, bounceEnd: 0.1 });
    const odp = animationsXml([anim({ start: 'click', smoothStart: 0.25, smoothEnd: 0.5 })], new Map([['b', 'id1']]));
    expect(odp).toContain('smil:accelerate="0.25"');
    expect(odp).toContain('smil:decelerate="0.5"');
  });
});

describe('Desaturate grays text, and the fill of a shape but not of a text box', () => {
  const textBox: SlideElement = { id: 'tb', kind: 'text', x: 0, y: 0, w: 100, h: 100, text: '안녕', fill: '#ff0000' };
  const shape: SlideElement = { id: 'sh', kind: 'shape', shape: 'rect', x: 0, y: 0, w: 100, h: 100, text: '글', fill: '#ff0000' };
  const plain: SlideElement = { id: 'pl', kind: 'shape', shape: 'rect', x: 0, y: 0, w: 100, h: 100, fill: '#00ff00' };
  const title: SlideElement = { id: 'ti', kind: 'text', placeholder: 'title', x: 0, y: 0, w: 100, h: 100, text: '제목' };

  it('tells the engine what each object has', () => {
    expect(boxLook(textBox)).toEqual({ text: true, textBox: true, fill: '#ff0000' });
    expect(boxLook(shape)).toEqual({ text: true, fill: '#ff0000' });
    expect(boxLook(plain)).toEqual({ fill: '#00ff00' });
    expect(boxLook(title)).toEqual({ text: true });
    expect(boxLook({ ...shape, gradient: ['#000000', '#ffffff'] } as SlideElement)).toEqual({ text: true });
  });

  it('plays as DeckCraft does', () => {
    const els = [textBox, shape, plain, title];
    const slide: Slide = {
      id: 's', group: 'Slide', text: '', elements: els,
      animations: els.map((e, i) => ({ id: `a${i}`, elementId: e.id, effect: 'desaturate', class: 'emphasis', start: 'with', durationMs: 500, delayMs: 0 })),
    };
    const st = buildStates(slide, els, { step: 0, startedAt: 0 }, 10_000)!.states;
    expect(grayOf(st.tb)).toEqual({ fill: 0, text: 1 });
    expect(grayOf(st.sh)).toEqual({ fill: 1, text: 1 });
    expect(grayOf(st.pl)).toEqual({ fill: 1, text: 0 });
    expect(grayOf(st.ti)).toEqual({ fill: 0, text: 1 });
    expect(paragraphStyle(st.tb).filter).toBe('grayscale(1)');
    expect(paragraphStyle(st.pl).filter).toBeUndefined();
  });
});

describe('paragraph animations honour triggers (9b2c47f3, already in LightCast)', () => {
  it('a paragraph waits for its trigger and appears when the trigger is clicked', () => {
    const text: SlideElement = { id: 't', kind: 'text', x: 0, y: 0, w: 400, h: 200, text: '첫째\n둘째' };
    const button: SlideElement = { id: 'k', kind: 'shape', shape: 'rect', x: 500, y: 0, w: 50, h: 50 };
    const slide: Slide = {
      id: 's', group: 'Slide', text: '', elements: [text, button],
      animations: [anim({ elementId: 't', start: 'click', durationMs: 500, sequence: 'paragraph', trigger: 'k' })],
    };
    const at = (triggers?: Record<string, { done: number; startedAt: number | null }>) => buildStates(slide, slide.elements!, { step: 0, startedAt: null, triggers }, 10_000)!.states;
    expect(at()['t#0'].visible).toBe(false);
    expect(at({ k: { done: 0, startedAt: 0 } })['t#0'].visible).toBe(true);
    expect(at({ k: { done: 0, startedAt: 0 } })['t#1'].visible).toBe(false);
  });
});
