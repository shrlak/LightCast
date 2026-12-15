// DeckCraft sync 17 (720c81d..e330d6e), text: picture bullets drawn when embedded (1bc794c0, already present), in
// paragraph builds (a36e9b2f, already present), through text morph (76b7fe2b) and in WordArt (e22a615b); Desaturate
// grays a WordArt box's warped text with its shadow (985e76a6); Thai distributed (3b2dd78d) stays the browser's.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { SlideElement } from '../src/domain/types';
import { drawingToElements, OFFICE_THEME } from '../src/domain/io/drawingml';
import { linePictureOf } from '../src/domain/pictureBullet';
import { alongPath, PICTURE_SLOT, warpChars, warpLines } from '../src/domain/textWarp';
import { morphFrame } from '../src/domain/morph';
import { alignCss } from '../src/domain/textFormat';
import { ElementView } from '../src/ui/SlideCanvas';
import { TEXT_LINES } from '../src/ui/ShowEffects';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const box = (over: Partial<SlideElement>): SlideElement => ({ id: 'b', kind: 'text', x: 100, y: 100, w: 800, h: 300, text: '하나\n둘', list: 'picture', bulletPicture: PNG, ...over });

const sp = (pPr: string, text: string) => `<p:sp xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
  <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="3000000" cy="1000000"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr>
  <p:txBody><a:bodyPr/><a:p><a:pPr>${pPr}</a:pPr><a:r><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`;

describe('embedded picture bullets (DeckCraft 1bc794c0, already present)', () => {
  it('an a:buBlip with r:embed becomes the box picture bullet', () => {
    const [el] = drawingToElements(sp('<a:buBlip><a:blip r:embed="rId7"/></a:buBlip>', '은혜'), { theme: OFFICE_THEME, bulletPicture: (rId) => (rId === 'rId7' ? PNG : undefined) });
    expect(el.list).toBe('picture');
    expect(el.bulletPicture).toBe(PNG);
  });

  it('a picture that cannot be read leaves a plain bullet', () => {
    const [el] = drawingToElements(sp('<a:buBlip><a:blip r:embed="rId9"/></a:buBlip>', '은혜'), { theme: OFFICE_THEME, bulletPicture: () => undefined });
    expect(el.list).toBe('bullet');
    expect(el.bulletPicture).toBeUndefined();
  });
});

describe('picture bullets on the canvas', () => {
  it('a paragraph with a marker of its own keeps it; one without takes the box picture', () => {
    const el = box({ paragraphs: [{ text: '하나' }, { text: '둘', list: 'number' }, { text: '셋', list: 'none' }], text: '하나\n둘\n셋' });
    expect(linePictureOf(el, 0)).toBe(PNG);
    expect(linePictureOf(el, 1)).toBeUndefined();
    expect(linePictureOf(el, 2)).toBeUndefined();
    expect(linePictureOf({ list: 'bullet', bulletPicture: PNG, paragraphs: [{ list: 'picture' }] }, 0)).toBe(PNG);
  });

  it('the picture sits inside each paragraph block, so a paragraph build and Desaturate carry it (DeckCraft a36e9b2f, already present)', () => {
    const html = renderToStaticMarkup(createElement(ElementView, { el: box({}) }));
    const paras = html.split('data-para=').slice(1);
    expect(paras).toHaveLength(2);
    for (const p of paras) expect(p).toContain('list-marker list-picture');
  });

  it('only the picture-styled paragraphs draw the picture', () => {
    const html = renderToStaticMarkup(createElement(ElementView, { el: box({ paragraphs: [{ text: '하나' }, { text: '둘', list: 'number' }] }) }));
    expect(html.match(/list-picture/g)).toHaveLength(1);
    expect(html).toContain('>1.</span>');
  });
});

describe('text morph keeps each text its own bullets (DeckCraft 76b7fe2b)', () => {
  it('past the half way the old text still shows its picture bullet, the new one its own marker', () => {
    const a = [box({ id: 'a', name: 'T', text: '옛 말씀' })];
    const b = [box({ id: 'n', name: 'T', text: '새 말씀', list: 'number', bulletPicture: undefined })];
    const f = morphFrame(a, b, 0.9, [['a', 'n']]);
    expect(f.fadingOut[0].list).toBe('picture');
    expect(f.fadingOut[0].bulletPicture).toBe(PNG);
    expect(f.fadingIn[0].list).toBe('number');
    const early = morphFrame(a, b, 0.1, [['a', 'n']]);
    expect(early.fadingIn[0].bulletPicture).toBeUndefined();
  });
});

describe('WordArt (warped) text draws its list markers and picture bullets (DeckCraft e22a615b)', () => {
  it('each line carries its marker; blank lines are still left out', () => {
    const lines = warpLines(box({ text: '하나\n\n둘' }));
    expect(lines.map((l) => [l.text, l.marker, !!l.picture])).toEqual([['하나', '•', true], ['둘', '•', true]]);
    expect(warpChars(lines[0])).toEqual([PICTURE_SLOT, '하', '나']);
    expect(warpChars(warpLines(box({ list: 'number', bulletPicture: undefined }))[1])).toEqual(['2', '.', ' ', '둘']);
    expect(warpLines(box({ list: undefined }))[0].marker).toBeNull();
  });

  it('a fill warp (Inflate) and a follow warp (Arch Up) both paint the picture', () => {
    for (const warp of ['textInflate', 'textArchUp']) {
      const html = renderToStaticMarkup(createElement(ElementView, { el: box({ warp }) }));
      expect(html).toContain('data-warp-text');
      expect(html.match(/<image /g), warp).toHaveLength(2);
      expect(html).not.toContain(PICTURE_SLOT);
    }
  });

  it('finds a point and direction along a guide by arc length', () => {
    const r = alongPath([[0, 0], [10, 0], [10, 10]], 15);
    expect(r.p).toEqual([10, 5]);
    expect(r.angle).toBeCloseTo(Math.PI / 2);
  });
});

describe('Desaturate grays text with its shadow, highlight and pictures (DeckCraft 985e76a6)', () => {
  it('the grayscale filter goes on the text lines and on a WordArt box as a whole', () => {
    // A CSS filter grays all the line draws: text-shadow, glow, highlight background and picture bullet.
    expect(TEXT_LINES).toContain('[data-text-element] > *');
    expect(TEXT_LINES).toContain('[data-warp-text]');
  });
});

describe('distributed alignment (DeckCraft 3b2dd78d, not ported)', () => {
  it('균등 분할 and thaiDist are CSS justify with the last line spread: the browser never splits a cluster', () => {
    expect(alignCss('distributed')).toEqual({ textAlign: 'justify', textAlignLast: 'justify' });
    const [el] = drawingToElements(sp('', 'สวัสดี').replace('<a:pPr>', '<a:pPr algn="thaiDist">'), { theme: OFFICE_THEME });
    expect(el.align ?? el.paragraphs?.[0]?.align).toBe('distributed');
  });
});
