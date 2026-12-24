// DeckCraft 3551bfe.. animation / transition refusals: ungrouping drops the group's own animations (5f6a14f6), a slide
// index that does not exist is refused by transition commands and animation.clear (4265f701), a transition sound that
// is not there is not looped (37998c86), and unknown textBuild values are refused (cd203370). LightCast has no group
// shape and no index-based commands, so only the loop rule needed code (`patchTransition`); the rest is checked here.
import { describe, expect, it } from 'vitest';
import { groupSelection, ungroupSelection } from '../src/domain/editOps';
import { animSpec } from '../src/domain/animations';
import { patchTransition } from '../src/domain/transitionSounds';
import { createSeedLibrary } from '../src/domain/defaults';
import { createInitialState, reducer } from '../src/domain/reducer';
import type { Slide, SlideAnimation, SlideElement, Transition } from '../src/domain/types';

const box = (id: string, x: number, text?: string): SlideElement => ({ id, kind: 'text', x, y: 100, w: 200, h: 100, text } as SlideElement);
const anim = (id: string, elementId: string, extra: Partial<SlideAnimation> = {}): SlideAnimation =>
  ({ id, elementId, effect: 'fade', class: 'entrance', start: 'click', durationMs: 500, delayMs: 0, ...extra });

describe('ungrouping keeps no animation of a shape that is gone (5f6a14f6)', () => {
  it('a group has no animations of its own: they sit on its members, which ungrouping keeps', () => {
    const grouped = groupSelection([box('a', 0, 'A'), box('b', 300, 'B'), box('c', 600, 'C')], ['a', 'b']);
    const animations = [anim('1', 'a'), anim('2', 'b', { start: 'with' }), anim('3', 'c', { trigger: 'a' })];
    const elements = ungroupSelection(grouped, ['a']);
    expect(elements.every((e) => !e.groupId)).toBe(true);
    const slide: Slide = { id: 's', elements, animations } as Slide;
    const ids = new Set(elements.map((e) => e.id));
    expect(animations.every((a) => ids.has(a.elementId) && (!a.trigger || ids.has(a.trigger)))).toBe(true);
    // Every effect still plays, and the trigger on a former member still counts.
    const spec = animSpec(slide)!;
    expect(spec.anims.map((a) => a.elementId)).toEqual(['a', 'b', 'c']);
    expect(spec.anims[2].trigger).toBe('a');
  });
});

describe('a slide that does not exist is not edited (4265f701)', () => {
  it('slide/update for an unknown slide or a page past the end changes nothing', () => {
    const state = createInitialState(createSeedLibrary());
    const p = state.library.presentations.find((x) => x.slides.length)!;
    const transition: Transition = { kind: 'fade', duration: 700 };
    for (const a of [
      { type: 'slide/update' as const, presentationId: p.id, slideId: 'no-such-slide', patch: { transition } },
      { type: 'slide/update' as const, presentationId: p.id, slideId: p.slides[0].id, seq: 999, patch: { transition, animations: undefined } },
    ]) {
      const next = reducer(state, a);
      const q = next.library.presentations.find((x) => x.id === p.id)!;
      expect(q.slides).toEqual(p.slides);
      expect(q.slides.some((s) => s.id === 'no-such-slide')).toBe(false);
    }
  });
});

describe('no loop without a transition sound (37998c86)', () => {
  const base: Transition = { kind: 'fx:fade', duration: 700 };
  it('looping a transition with no sound keeps no loop', () => {
    expect(patchTransition(base, { soundLoop: true }).soundLoop).toBeUndefined();
  });
  it('with a sound the loop is kept; taking the sound away or stopping the previous one drops it', () => {
    const looped = patchTransition(patchTransition(base, { sound: 'm1' }), { soundLoop: true });
    expect(looped).toMatchObject({ sound: 'm1', soundLoop: true });
    expect(patchTransition(looped, { sound: undefined }).soundLoop).toBeUndefined();
    expect(patchTransition(looped, { sound: undefined, stopSound: true })).toEqual({ ...base, sound: undefined, stopSound: true });
  });
});

describe('only known text builds take effect (cd203370)', () => {
  it('an unknown 순서 value builds the object as one, like 하나의 개체로', () => {
    const el = box('t', 0, 'One\nTwo');
    const spec = (sequence: unknown) => animSpec({ id: 's', elements: [el], animations: [anim('1', 't', { sequence: sequence as SlideAnimation['sequence'] })] } as Slide)!;
    expect(spec('paragraph').anims[0].sequence).toBe('paragraph');
    expect(spec('paragraph').boxes[0].paras).toBeDefined();
    for (const v of ['byParagrah', 1, 'byWord']) {
      expect(spec(v).anims[0].sequence).toBeUndefined();
      expect(spec(v).boxes[0].paras).toBeUndefined();
    }
  });
});
