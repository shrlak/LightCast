// DeckCraft e7b67fb..c405f40 (2026-12-04): the mouse wheel in the slide show and EMF / WMF files through 삽입 › 그림.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pictureBlob } from '../src/domain/metafile/image';
import { LINES_PER_NOTCH, MAX_NOTCHES, SCROLL_COOLDOWN_MS, ShowWheel, wheelActions, wheelNotches } from '../src/domain/showWheel';

const mouse = (notches: number) => ({ deltaX: 0, deltaY: 100 * notches, deltaMode: 0, wheelDeltaY: -120 * notches });
const pad = (dy: number) => ({ deltaX: 0, deltaY: dy, deltaMode: 0, wheelDeltaY: -3 * dy });

describe('076a95b7: each mouse-wheel notch turns the show, trackpads keep their cooldown', () => {
  it('tells mouse notches from continuous scrolling', () => {
    expect(wheelNotches(mouse(1))).toBe(1);
    expect(wheelNotches(mouse(-2))).toBe(-2);
    // Chromium on macOS: a mouse notch with an accelerated pixel delta is still one notch.
    expect(wheelNotches({ deltaX: 0, deltaY: 4, deltaMode: 0, wheelDeltaY: -120 })).toBe(1);
    // A trackpad's wheelDeltaY is −3 × deltaY, even when that is a multiple of 120.
    expect(wheelNotches(pad(40))).toBeNull();
    expect(wheelNotches(pad(7.5))).toBeNull();
    expect(wheelNotches({ deltaX: 0, deltaY: 12, deltaMode: 0 })).toBeNull();
    // Firefox: lines (three per notch by default; a one-line setting is still a notch); pages.
    expect(wheelNotches({ deltaX: 0, deltaY: LINES_PER_NOTCH, deltaMode: 1 })).toBe(1);
    expect(wheelNotches({ deltaX: 0, deltaY: -1, deltaMode: 1 })).toBe(-1);
    expect(wheelNotches({ deltaX: 0, deltaY: 0.75, deltaMode: 1 })).toBeCloseTo(0.25);
    expect(wheelNotches({ deltaX: 0, deltaY: 1, deltaMode: 2 })).toBe(1);
  });

  it('two notches inside the old cooldown move the show twice', () => {
    const w = new ShowWheel();
    expect(w.take(mouse(1), 1000)).toEqual([1]);
    expect(w.take(mouse(1), 1040)).toEqual([1]);
    expect(w.take(mouse(-1), 1060)).toEqual([-1]);
  });

  it('one event holding several notches is several steps, capped', () => {
    const w = new ShowWheel();
    expect(w.take({ deltaX: 0, deltaY: 9, deltaMode: 1 }, 0)).toEqual([1, 1, 1]);
    expect(w.take(mouse(40), 1)).toHaveLength(MAX_NOTCHES);
  });

  it('adds up fractions of a notch and drops the leftover when the direction changes', () => {
    const w = new ShowWheel();
    const tenth = { deltaX: 0, deltaY: 0.3, deltaMode: 1 };
    const got: number[] = [];
    for (let i = 0; i < 10; i++) got.push(...w.take(tenth, i));
    expect(got).toEqual([1]);
    expect(w.take({ deltaX: 0, deltaY: 1.5, deltaMode: 1 }, 20)).toEqual([]);
    // Back: the half notch forward is forgotten, so two half notches back are one step back.
    expect(w.take({ deltaX: 0, deltaY: -1.5, deltaMode: 1 }, 21)).toEqual([]);
    expect(w.take({ deltaX: 0, deltaY: -1.5, deltaMode: 1 }, 22)).toEqual([-1]);
  });

  it('a trackpad flick moves the show once per cooldown', () => {
    const w = new ShowWheel();
    const steps: number[] = [];
    for (let t = 0; t < SCROLL_COOLDOWN_MS; t += 16) steps.push(...w.take(pad(12), 5000 + t));
    expect(steps).toEqual([1]);
    expect(w.take(pad(-12), 5000 + SCROLL_COOLDOWN_MS)).toEqual([-1]);
    // A mouse notch is not held back by the trackpad's cooldown.
    expect(w.take(mouse(1), 5000 + SCROLL_COOLDOWN_MS + 1)).toEqual([1]);
  });

  it('ignores sideways scrolling', () => {
    expect(new ShowWheel().take({ deltaX: 50, deltaY: 10, deltaMode: 0 }, 0)).toEqual([]);
  });

  it('on the end screen forward ends the show and back returns to the last slide, in arrival order', () => {
    expect(wheelActions([1, 1], false)).toEqual(['next', 'next']);
    expect(wheelActions([1, 1], true)).toEqual(['end']);
    expect(wheelActions([-1], true)).toEqual(['prev']);
    // Back off the end screen, then forward again: the forward notch is a step, not the end of the show.
    expect(wheelActions([-1, 1], true)).toEqual(['prev', 'next']);
  });
});

describe('c405f400: standalone EMF and WMF files insert as pictures (already in LightCast)', () => {
  const dir = join(__dirname, 'fixtures/real/metafile');
  const file = (name: string, type: string) => new File([readFileSync(join(dir, name))], name, { type });

  it.each([
    ['lo-shapes.emf', ''],
    ['lo-shapes.emf', 'application/octet-stream'],
    ['lo-picture.emf', 'image/emf'],
    ['lo-shapes.wmf', 'image/x-wmf'],
    ['lo-hatch.wmf', 'application/octet-stream'],
  ])('%s given as %j is drawn into a picture', async (name, type) => {
    const out = await pictureBlob(file(name, type));
    expect(out.type).toMatch(/^image\/(svg\+xml|png)$/);
    expect(out.size).toBeGreaterThan(0);
  });

  it('a metafile is found by its bytes when its name says nothing', async () => {
    const f = new File([readFileSync(join(dir, 'lo-shapes.emf'))], 'clipboard', { type: '' });
    expect((await pictureBlob(f)).type).toMatch(/^image\//);
  });

  it('삽입 › 그림 offers .emf and .wmf files', () => {
    const src = readFileSync(join(__dirname, '../src/ui/ppt/PptLayout.tsx'), 'utf8');
    expect(src).toMatch(/accept = 'image\/\*,\.wmf,\.emf/);
  });
});
