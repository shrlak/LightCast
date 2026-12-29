// DeckCraft sync 26 (d65eca6..28d8cb9): links on reused slides that lead to slides not reused are removed (875e0899);
// the outer chart border is read from PPTX, drawn and saved (1518d24a); a text box whose file sets no autofit keeps its
// size (4daa5f9d, already present); 파일 › 인쇄 fits its preview page vertically and the Quick Access Toolbar's document
// commands wait while Backstage is open (791f87ca).
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { relinkReusedSlides, reuseMessage } from '../src/domain/reuseLinks';
import { chartBorder } from '../src/domain/io/pptxChart';
import { parseMarkup } from '../src/domain/io/markup';
import { drawingToElements, OFFICE_THEME, type DmlTheme } from '../src/domain/io/drawingml';
import { makeChart } from '../src/domain/editOps';
import { buildPptx } from '../src/domain/io/pptxExport';
import { createSeedLibrary } from '../src/domain/defaults';
import { chartBorderCss } from '../src/ui/EngineElements';
import { newTextBox } from '../src/domain/textFit';
import { QAT_COMMANDS, qatRunsInBackstage } from '../src/domain/qat';
import { printPreviewHeight, printPreviewScale } from '../src/domain/printPreviewFit';
import type { Presentation, Slide, SlideElement } from '../src/domain/types';

const el = (over: Partial<SlideElement>): SlideElement => ({ id: over.id ?? 'e', kind: 'shape', shape: 'rect', x: 0, y: 0, w: 100, h: 100, ...over });
const slide = (id: string, elements: SlideElement[]): Slide => ({ id, group: 'Slide', text: '', elements });

describe('슬라이드 다시 사용: links on the reused slides (DeckCraft 875e0899)', () => {
  const map = new Map([['a', 'A'], ['b', 'B']]);

  it('a link to a slide reused too follows its copy', () => {
    const { slides, lost } = relinkReusedSlides([slide('A', [el({ action: { kind: 'slide', slideId: 'b' }, hoverAction: { kind: 'slide', slideId: 'a' } })])], map);
    expect(slides[0].elements![0].action).toEqual({ kind: 'slide', slideId: 'B' });
    expect(slides[0].elements![0].hoverAction).toEqual({ kind: 'slide', slideId: 'A' });
    expect(lost).toBe(0);
  });

  it('a link to a slide not reused is removed and counted; relative and web links stay', () => {
    const { slides, lost } = relinkReusedSlides([slide('A', [
      el({ id: '1', action: { kind: 'slide', slideId: 'c' }, tooltip: '셋째' }),
      el({ id: '2', hoverAction: { kind: 'slide', slideId: 'c' } }),
      el({ id: '3', action: { kind: 'next' } }),
      el({ id: '4', action: { kind: 'url', url: 'https://example.com/' } }),
      el({ id: '5', href: 'https://example.com/' }),
    ])], map);
    const [one, two, three, four, five] = slides[0].elements!;
    expect(one.action).toBeUndefined();
    expect('action' in one).toBe(false);
    expect(two.hoverAction).toBeUndefined();
    expect(three.action).toEqual({ kind: 'next' });
    expect(four.action).toEqual({ kind: 'url', url: 'https://example.com/' });
    expect(five.href).toBe('https://example.com/');
    expect(lost).toBe(2);
  });

  it('a zoom to a reused slide follows it and its return to a slide left behind is cleared', () => {
    const { slides, lost } = relinkReusedSlides([slide('A', [
      el({ id: 'z1', kind: 'zoom', targetSlideId: 'b', zoomReturn: 'c' }),
      el({ id: 'z2', kind: 'zoom', targetSlideId: 'b', zoomReturn: 'a' }),
      el({ id: 'z3', kind: 'zoom', targetSlideId: 'c', zoomReturn: 'c' }),
    ])], map);
    const [z1, z2, z3] = slides[0].elements!;
    expect(z1.targetSlideId).toBe('B');
    expect(z1.zoomReturn).toBeUndefined();
    expect(z2).toMatchObject({ targetSlideId: 'B', zoomReturn: 'A' });
    // A zoom whose slide was not reused stays as its picture and no longer jumps.
    expect(z3.targetSlideId).toBeUndefined();
    expect(z3.zoomReturn).toBeUndefined();
    expect(lost).toBe(2);
  });

  it('slides without links come back unchanged, and the message names the links only when some were removed', () => {
    const s = slide('A', [el({})]);
    expect(relinkReusedSlides([s], map)).toEqual({ slides: [s], lost: 0 });
    expect(reuseMessage(2, 0)).toBe('슬라이드 2장을 넣었습니다');
    expect(reuseMessage(1, 3)).toBe('슬라이드 1장을 넣었습니다 · 다시 사용하지 않은 슬라이드로 연결된 링크 3개를 제거했습니다');
  });
});

describe('the outer chart border (DeckCraft 1518d24a)', () => {
  const theme = { ...OFFICE_THEME, colors: { ...OFFICE_THEME.colors, accent1: '#4472c4' } } as DmlTheme;
  const space = (spPr: string) => parseMarkup(`<c:chartSpace xmlns:c="c" xmlns:a="a"><c:chart><c:plotArea><c:spPr><a:ln w="38100"><a:solidFill><a:srgbClr val="00FF00"/></a:solidFill></a:ln></c:spPr></c:plotArea></c:chart>${spPr}</c:chartSpace>`);

  it('reads c:chartSpace/c:spPr/a:ln, not the plot area’s line', () => {
    expect(chartBorder(space('<c:spPr><a:ln w="25400"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:ln></c:spPr>'), theme, 2)).toEqual({ stroke: '#ff0000', strokeWidth: 4 });
    expect(chartBorder(space('<c:spPr><a:ln><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></a:ln></c:spPr>'), theme, 2)).toEqual({ stroke: '#4472c4', strokeWidth: 1.5 });
  });

  it('선 없음, a line without colour, or no line is no border', () => {
    expect(chartBorder(space('<c:spPr><a:ln w="25400"><a:noFill/></a:ln></c:spPr>'), theme, 2)).toEqual({});
    expect(chartBorder(space('<c:spPr><a:ln w="25400"/></c:spPr>'), theme, 2)).toEqual({});
    expect(chartBorder(space(''), theme, 2)).toEqual({});
  });

  it('is drawn inside the chart’s frame', () => {
    expect(chartBorderCss({ stroke: '#ff0000', strokeWidth: 4, w: 300, h: 200 })).toEqual({ outline: '4px solid #ff0000', outlineOffset: -4 });
    expect(chartBorderCss({ stroke: '#ff0000', strokeWidth: 40, w: 30, h: 20 })).toEqual({ outline: '10px solid #ff0000', outlineOffset: -10 });
    expect(chartBorderCss({ w: 300, h: 200 })).toEqual({});
  });

  it('is saved as the chart area’s line, and read back', async () => {
    const save = async (over: Partial<SlideElement>) => {
      const chart = { ...makeChart('column'), id: 'c', ...over } as SlideElement;
      const p: Presentation = { id: 'd', title: 't', themeId: 'theme_classic', slides: [{ id: 's', group: 'Slide', text: '', elements: [chart] }] };
      const pptx = await buildPptx({ ...createSeedLibrary(), presentations: [p] }, { presentation: p });
      const z = await JSZip.loadAsync((await pptx.write({ outputType: 'nodebuffer' })) as Buffer);
      const name = Object.keys(z.files).find((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f))!;
      return parseMarkup(await z.file(name)!.async('string'));
    };
    expect(chartBorder(await save({ stroke: '#C00000', strokeWidth: 4 }), theme, 2)).toEqual({ stroke: '#c00000', strokeWidth: 4 });
    expect(chartBorder(await save({}), theme, 2)).toEqual({});
  });
});

describe('a text box that sets no autofit keeps its size (DeckCraft 4daa5f9d, already present)', () => {
  const sp = (bodyPr: string) => `<p:sp xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
  <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="3000000" cy="3000000"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr>
  <p:txBody>${bodyPr}<a:p><a:r><a:t>Hi</a:t></a:r></a:p></p:txBody></p:sp>`;

  it('no autofit element is 자동 맞춤 안 함, on import and on paste', () => {
    for (const strict of [true, false]) {
      expect(drawingToElements(sp('<a:bodyPr/>'), { theme: OFFICE_THEME, strict })[0].autoFit, `strict ${strict}`).toBe(false);
      expect(drawingToElements(sp('<a:bodyPr wrap="square"><a:noAutofit/></a:bodyPr>'), { theme: OFFICE_THEME, strict })[0].autoFit).toBe(false);
    }
    expect(drawingToElements(sp('<a:bodyPr><a:spAutoFit/></a:bodyPr>'), { theme: OFFICE_THEME, strict: true })[0].autoFit).toBe('resize');
  });

  it('a text box drawn in LightCast stores 도형을 텍스트 크기에 맞춤 itself', () => {
    expect(newTextBox('t', { x: 0, y: 0 }).autoFit).toBe('resize');
    expect(newTextBox('t', { x: 0, y: 0 }, { w: 400, h: 300 }).autoFit).toBe('resize');
  });
});

describe('파일 › 인쇄 and the Quick Access Toolbar in Backstage (DeckCraft 791f87ca)', () => {
  it('the preview box takes the window’s height, within bounds', () => {
    expect(printPreviewHeight(900)).toBe(560);
    expect(printPreviewHeight(680)).toBe(480);
    expect(printPreviewHeight(300)).toBe(160);
  });

  it('a whole page fits the preview both ways', () => {
    // A portrait handout page (206 × 286 mm at 96 dpi) in a 500 × 480 box: its height decides.
    const page = { w: 779, h: 1081 };
    const s = printPreviewScale({ w: 500, h: 480 }, page)!;
    expect(page.h * s).toBeLessThanOrEqual(480 - 20);
    expect(page.w * s).toBeLessThanOrEqual(500 - 20);
    expect(s).toBe(0.425);
    // A landscape slide page in a narrow box: its width decides.
    const wide = printPreviewScale({ w: 360, h: 480 }, { w: 1107, h: 741 })!;
    expect(1107 * wide).toBeLessThanOrEqual(340);
    expect(printPreviewScale({ w: 0, h: 480 }, page)).toBeNull();
    expect(printPreviewScale({ w: 5000, h: 5000 }, page)).toBe(1);
  });

  it('only the toolbar items that open Backstage pages run while it is open', () => {
    const allowed = QAT_COMMANDS.filter((c) => qatRunsInBackstage({ kind: 'command', id: c.id })).map((c) => c.id);
    expect(allowed).toEqual(['home', 'open']);
    expect(qatRunsInBackstage({ kind: 'ribbon', tab: '홈', label: '새 슬라이드' })).toBe(false);
  });
});
