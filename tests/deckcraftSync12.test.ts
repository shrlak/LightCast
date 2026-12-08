// DeckCraft sync d87969e..680f2bb: slide show media set to Hide During Show (쇼 동안 숨기기) — audio stays hidden,
// hidden media are not click targets, a paused video stays visible and clickable while a video not started or
// played to its end stays hidden, the presenter's next-slide picture leaves hidden media out (68184a20, 0bdb5a18,
// 9bfb5852, 1509fd6e, a4a1e4eb, 8f340777); the 모든 애니메이션 popup shows at most eight rows (27dd4570).
import { describe, expect, it } from 'vitest';
import { hiddenInShow, hiddenOnEntry, slideAsEntered } from '../src/domain/mediaPlayback';
import { actionAt, hoverAt } from '../src/domain/showActions';
import { ANIM_POPUP_ROWS, ANIM_TILE_ROW_PX, animPopupMaxHeight } from '../src/ui/ppt/tabsShow';
import type { Slide, SlideElement } from '../src/domain/types';

const el = (id: string, kind: SlideElement['kind'], extra: Partial<SlideElement> = {}): SlideElement =>
  ({ id, kind, x: 100, y: 100, w: 200, h: 200, ...extra }) as SlideElement;

const hide = { playback: { hideDuringShow: true } };
const playMedia = { action: { kind: 'playMedia' as const } } as Partial<SlideElement>;

describe('slide show: media set to 쇼 동안 숨기기', () => {
  it('audio stays hidden even while it plays; a video only until it starts', () => {
    const audio = el('a', 'audio', hide), video = el('v', 'video', hide);
    expect(hiddenInShow(audio, new Set())).toBe(true);
    expect(hiddenInShow(audio, new Set(['a']))).toBe(true);
    expect(hiddenInShow(video, new Set())).toBe(true);
    // Started (playing, loading or paused) and not at its end: shown.
    expect(hiddenInShow(video, new Set(['v']))).toBe(false);
    // Not set to hide, or not media: never hidden by this rule.
    expect(hiddenInShow(el('v2', 'video'), new Set())).toBe(false);
    expect(hiddenInShow(el('s', 'shape', hide), new Set())).toBe(false);
  });

  it('hidden media are not click or pointing targets, so the shape below them is', () => {
    const below = el('below', 'shape', { action: { kind: 'next' } } as Partial<SlideElement>);
    const audio = el('a', 'audio', { ...hide, ...playMedia, hoverAction: { kind: 'next' } } as Partial<SlideElement>);
    const slide = { id: 's', elements: [below, audio] } as unknown as Slide;
    expect(actionAt(slide, 150, 150, new Set())?.id).toBe('below');
    expect(hoverAt(slide, 150, 150, new Set())).toBeNull();
    // Without 쇼 동안 숨기기 the audio on top takes the click.
    const shown = { id: 's', elements: [below, el('a', 'audio', playMedia)] } as unknown as Slide;
    expect(actionAt(shown, 150, 150, new Set())?.id).toBe('a');
  });

  it('a hidden video becomes clickable once started and stays so while paused', () => {
    const video = el('v', 'video', { ...hide, ...playMedia });
    const slide = { id: 's', elements: [video] } as unknown as Slide;
    expect(actionAt(slide, 150, 150, new Set())).toBeNull();
    expect(actionAt(slide, 150, 150, new Set(['v']))?.id).toBe('v');
  });

  it('the presenter’s next-slide picture leaves out media hidden on entry', () => {
    const slide = { id: 's', elements: [el('t', 'text'), el('a', 'audio', hide), el('v', 'video', hide), el('a2', 'audio')] } as unknown as Slide;
    expect(hiddenOnEntry(slide)).toEqual(['a', 'v']);
    expect((slideAsEntered(slide).elements ?? []).map((e) => e.id)).toEqual(['t', 'a2']);
    const plain = { id: 'p', elements: [el('t', 'text')] } as unknown as Slide;
    expect(slideAsEntered(plain)).toBe(plain);
  });
});

describe('모든 애니메이션 popup', () => {
  it('stands at most eight tile rows tall and scrolls the rest', () => {
    expect(ANIM_POPUP_ROWS).toBe(8);
    expect(animPopupMaxHeight()).toBe(`min(70vh, ${8 * ANIM_TILE_ROW_PX + 8}px)`);
  });
});
