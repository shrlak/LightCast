// DeckCraft 74591ab..7c5bbed, the slide show and the Presenter View: plain Enter goes to a typed slide once (481d531f);
// Esc and Backspace read a number being typed first, as DeckCraft's Cancel and Erase typed digit (4261c104, 3d46edda,
// show-w4); Ctrl / ⌘ + wheel zooms and takes over an armed zoom click (53fbe300); an idle arrow hides over everything
// but not while the zoom click waits (a53e165d); the Next picture is the whole slide (b99f4987); a zoom stays over the
// slide (c928365a); the presenter's 확대 reads on while the audience is zoomed (162975ee).
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { arrowHidden, framePoint, showKey, wheelZoom } from '../src/domain/showScreen';
import { SlideCanvas, zoomTransform } from '../src/ui/SlideCanvas';
import { createSeedLibrary } from '../src/domain/defaults';
import type { Slide } from '../src/domain/types';

const s = { count: 12 };

describe('typed slide numbers (481d531f, 4261c104, show-w4)', () => {
  it('Enter with a number goes there once; with none it is the next slide', () => {
    expect(showKey('Enter', '', s)).toEqual({ do: 'next' });
    expect(showKey('Enter', '12', s)).toEqual({ do: 'go', seq: 11 });
    expect(showKey('Enter', '99', s)).toEqual({ do: 'type', typed: '' });
  });
  it('Backspace takes off the last digit while a number is typed, else goes back', () => {
    expect(showKey('Backspace', '12', s)).toEqual({ do: 'type', typed: '1' });
    expect(showKey('Backspace', '1', s)).toEqual({ do: 'type', typed: '' });
    expect(showKey('Backspace', '', s)).toEqual({ do: 'prev' });
  });
  it('Esc forgets a typed number before it zooms out or ends the show', () => {
    expect(showKey('Escape', '3', s)).toEqual({ do: 'type', typed: '' });
    expect(showKey('Escape', '3', { ...s, zoomed: true })).toEqual({ do: 'type', typed: '' });
    expect(showKey('Escape', '', { ...s, zoomed: true })).toEqual({ do: 'unzoom' });
    expect(showKey('Escape', '', s)).toEqual({ do: 'end' });
  });
});

describe('Ctrl + wheel zoom (53fbe300)', () => {
  it('wheel up zooms in a step about the pointer, wheel down out to the whole slide', () => {
    expect(wheelZoom(null, -100, 300, 200)).toEqual({ x: 300, y: 200, scale: 1.5 });
    expect(wheelZoom({ x: 300, y: 200, scale: 1.5 }, -100, 0, 0)).toEqual({ x: 300, y: 200, scale: 2 });
    expect(wheelZoom({ x: 300, y: 200, scale: 1.5 }, 100, 0, 0)).toBeNull();
    expect(wheelZoom(null, 100, 0, 0)).toBeNull();
    expect(wheelZoom(null, 0, 0, 0)).toBeUndefined();
  });
});

describe('the idle arrow (a53e165d)', () => {
  const base = { awake: false, pointer: 'arrow' as const, menu: false, zoomArm: false };
  it('hides when still, but not while the zoom click, a pen or a menu is waiting', () => {
    expect(arrowHidden('auto', base)).toBe(true);
    expect(arrowHidden('auto', { ...base, awake: true })).toBe(false);
    expect(arrowHidden('auto', { ...base, zoomArm: true })).toBe(false);
    expect(arrowHidden('auto', { ...base, pointer: 'pen' })).toBe(false);
    expect(arrowHidden('auto', { ...base, menu: true })).toBe(false);
    expect(arrowHidden('visible', base)).toBe(false);
    expect(arrowHidden('hidden', { ...base, awake: true })).toBe(true);
  });
});

describe('a zoom stays over the slide (c928365a)', () => {
  it('a zoom at the slide\'s top edge shows the top of the slide, not the letterbox above it', () => {
    // 2x at y = 0: the view's centre is held a quarter of the height down, so its top is the slide's top.
    expect(zoomTransform({ x: 720, y: 0, scale: 2 })).toContain('translate(-720px, -270px)');
    expect(framePoint(0.5, 0, { x: 720, y: 0, scale: 2 }, 1440, 1080)).toEqual([720, 0]);
  });
});

describe('the presenter\'s Next picture (b99f4987)', () => {
  it('shows every object, also those that build in on a click', () => {
    const lib = createSeedLibrary();
    const slide: Slide = {
      id: 's', group: 'S', text: '',
      elements: [{ id: 'title', kind: 'text', text: '제목', x: 0, y: 0, w: 800, h: 100 } as never, { id: 'point', kind: 'text', text: '첫째 요점', x: 0, y: 200, w: 800, h: 100 } as never],
      animations: [{ id: 'a', elementId: 'point', effect: 'appear', class: 'entrance', start: 'click', durationMs: 500, delayMs: 0 }],
    };
    const html = renderToStaticMarkup(createElement(SlideCanvas, { slide, theme: lib.themes[0], background: null }));
    expect(html).toContain('제목');
    expect(html).toContain('첫째 요점');
  });
});
