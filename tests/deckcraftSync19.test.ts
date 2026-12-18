// DeckCraft sync 19 (9e31bf1..b7bec54): a placeholder takes its master text style alone, not the presentation's
// defaultTextStyle (d05457e9, #3094); Escape cancels a live move / resize / rotation / adjustment / line-end drag and
// clears its connection-site preview (5c10932d, 97208fc6: already so in LightCast); a rect path gradient's focus
// rect is laid out in its tile (14c5493d).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { readPptxDeck } from '../src/domain/io/pptxDeck';
import { cancelledPress } from '../src/domain/canvasGestures';
import { circleGradient, focusIn, rectPosition, tileBox } from '../src/domain/gradientTile';
import type { Slide, SlideElement } from '../src/domain/types';

async function boldDefaultDeck() {
  const z = await JSZip.loadAsync(readFileSync('tests/fixtures/real/pptx/text.pptx'));
  const pres = await z.file('ppt/presentation.xml')!.async('string');
  // A bold, italic presentation default over master styles that leave bold and italic unset.
  const edited = pres.replace(/(<p:defaultTextStyle>[\s\S]*?<a:lvl1pPr[^>]*>\s*<a:defRPr)/, '$1 b="1" i="1"');
  expect(edited).not.toBe(pres);
  z.file('ppt/presentation.xml', edited);
  const bytes = new Uint8Array(await z.generateAsync({ type: 'uint8array' }));
  return readPptxDeck(bytes, { file: 'deck.pptx', group: 'Deck', store: async (_b, _n, type) => `${type}-1` });
}
const byText = (s: Slide, t: string): SlideElement => (s.elements ?? []).find((e) => e.text?.startsWith(t))!;
const isBold = (el: SlideElement) => !!(el.bold || el.paragraphs?.[0]?.bold || el.paragraphs?.[0]?.runs?.[0]?.bold);
const isItalic = (el: SlideElement) => !!(el.italic || el.paragraphs?.[0]?.italic || el.paragraphs?.[0]?.runs?.[0]?.italic);

describe('placeholders and the presentation default text style (DeckCraft d05457e9)', () => {
  it('a title or body placeholder does not take a bold default; a text box still does', async () => {
    const { slides } = await boldDefaultDeck();
    for (const t of ['Title placeholder', 'Subtitle placeholder', 'Title and content', 'First bullet level 0']) {
      const el = slides.map((s) => byText(s, t)).find(Boolean)!;
      expect(el, t).toBeTruthy();
      expect(isBold(el), t).toBe(false);
      expect(isItalic(el), t).toBe(false);
    }
    const box = byText(slides[0], 'Anchor bottom');
    expect(isBold(box)).toBe(true);
    expect(isItalic(box)).toBe(true);
  });
});

describe('Escape cancels a live shape transform (DeckCraft 5c10932d, 97208fc6: already present)', () => {
  it('every ordinary transform drag is abandoned, not committed', () => {
    for (const mode of ['move', 'resize', 'rotate', 'adjust', 'lineEnd', 'marquee']) expect(cancelledPress(mode, null), mode).toBe('abandon');
  });
});

describe('a rect path gradient lays its focus out in its tile (DeckCraft 14c5493d)', () => {
  const CENTRE: [number, number, number, number] = [0.5, 0.5, 0.5, 0.5];
  it('the corner preset (tile one box up and left, focus on its far corner) still puts the focus on the shape corner', () => {
    const tile = tileBox(400, 200, [-1, -1, 0, 0]);
    const at = (x: number, y: number) => rectPosition([1, 1, 0, 0], tile, [x, y]);
    expect(at(400, 200)).toBe(0);
    expect(at(200, 100)).toBeCloseTo(0.25, 9);
    expect(at(0, 0)).toBeCloseTo(0.5, 9);
  });
  it('an inverted focus collapses to the tile centre', () => {
    const tile = { x0: 200, y0: 0, x1: 400, y1: 200 };
    expect(focusIn(tile, [0.6, 0.6, 0.6, 0.6])).toEqual({ x0: 300, y0: 100, x1: 300, y1: 100 });
    const right = rectPosition([0.6, 0.6, 0.6, 0.6], tile, [350, 100]), left = rectPosition([0.6, 0.6, 0.6, 0.6], tile, [250, 100]);
    expect(right).toBeCloseTo(left, 9);
    expect(right).toBeGreaterThan(0);
  });
  it('a circle path keeps its focus in the shape box, as DeckCraft\'s circle_gradient does', () => {
    const c = circleGradient(400, 200, CENTRE, { x0: 200, y0: 0, x1: 400, y1: 200 });
    expect([c.fx, c.fy]).toEqual([200, 100]);
    expect([c.cx, c.cy]).toEqual([300, 100]);
  });
});

describe('the SmartArt chooser titles its larger preview (DeckCraft 40f38dc2)', () => {
  it('the chosen layout name sits above the preview picture', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { createElement } = await import('react');
    const { SmartArtDialog } = await import('../src/ui/ppt/dialogsMore');
    const ed = { elements: [], selEls: [], sel: [], p: undefined, theme: undefined, slide: undefined, canEdit: true, setElements: () => {}, setSel: () => {} };
    const html = renderToStaticMarkup(createElement(SmartArtDialog, { ed: ed as never, onClose: () => {} }));
    const title = html.indexOf('class="smartart-preview-title"');
    expect(title).toBeGreaterThan(0);
    expect(html.slice(title, title + 120)).toContain('기본 프로세스');
    expect(html.indexOf('class="smartart-preview"')).toBeGreaterThan(title);
  });
});
