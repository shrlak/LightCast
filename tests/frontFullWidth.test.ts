import { describe, expect, it } from 'vitest';
import type { Slide, SlideElement } from '../src/domain/types';
import { fullWidthText, keepFrontLayout } from '../src/domain/frontLayout';
import { textElement, frameFor } from '../src/domain/templates/convert';

const box = (id: string, x: number, w: number, extra: Partial<SlideElement> = {}): SlideElement => ({ id, kind: 'text', x, y: 200, w, h: 700, text: id, ...extra });
const front = (elements: SlideElement[]): Slide => ({ id: 's', group: 'Front', text: '', elements });

describe('Front text boxes drawn across the whole slide', () => {
  it('runs the 신앙고백 box (full width in front-slides.pptx) from edge to edge', () => {
    // slide 4 of front-slides.pptx: the creed body is x 0, cx 9144000 on a 9144000-wide slide.
    const creed = textElement({ kind: 'text', xEmu: 0, yEmu: 1428325, wEmu: 9144000, hEmu: 5183400, anchor: 'ctr', paragraphs: [{ align: 'ctr', runs: [{ text: '전능하사 천지를 만드신', sizePt: 28 }] }] }, frameFor(9144000, 6858000));
    expect([creed.x, creed.w]).toEqual([14, 1411]);
    const out = keepFrontLayout(front([creed, box('title', 52, 540)]));
    expect(out.elements!.map((e) => [e.x, e.w])).toEqual([[0, 1440], [52, 540]]);
  });

  it('leaves narrower, rotated and already wide boxes alone', () => {
    const s = front([box('narrow', 14, 1300), box('turned', 14, 1412, { rotation: 5 }), box('wide', 0, 1440)]);
    expect(fullWidthText(s)).toBe(s);
  });
});
