// DeckCraft sync 680f2bb..d7f9148: long chart titles (4d961fea, 9195d752, 327877a7, 40f0c445), combining marks in
// whole-word search (ce733bef), a picture part's declared content type (66276498, e0d910b9) and the layout gallery that
// scrolls on its own (fc0af2c6, e48e0349).
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { chartSvg, findText } from '../src/engine';
import { buildPptx } from '../src/domain/io/pptxExport';
import { declaredContentType, isMetafilePart, pictureMime, readPptxDeck } from '../src/domain/io/pptxDeck';
import { parseMarkup } from '../src/domain/io/markup';
import { createSeedLibrary } from '../src/domain/defaults';
import { galleryMaxHeight, LAYOUT_MAX_ROWS, LAYOUT_ROW, menuRoom, NEW_SLIDE_ACTIONS_HEIGHT } from '../src/ui/ppt/galleryHeight';
import type { Presentation } from '../src/domain/types';

describe('long chart titles wrap and leave the plot its room', () => {
  const chart = (title: string) => ({ kind: 'column' as const, title, legend: false, categories: ['가'], series: [{ name: '값', values: [90] }] });
  it('a short title stays one line; a long one wraps onto lines and the plot starts under the last', () => {
    expect(chartSvg(chart('출석'), 400, 300)).not.toContain('<tspan');
    const svg = chartSvg(chart('2026년 상반기 청년부 주일 예배 출석 인원과 새가족 등록 현황 그리고 소그룹 참여율 비교'), 400, 300)!;
    const ys = [...svg.matchAll(/<tspan x="[^"]*" y="([^"]+)"/g)].map((m) => Number(m[1]));
    expect(ys.length).toBeGreaterThanOrEqual(2);
    const grid = Math.min(...[...svg.matchAll(/<line[^>]* y1="([^"]+)"/g)].map((m) => Number(m[1])));
    expect(grid).toBeGreaterThan(Math.max(...ys));
  });
  it('a title too long for a small chart is clipped to the height it is given', () => {
    const svg = chartSvg(chart('아주 긴 차트 제목이 이 작은 차트에 다 들어가지 않을 때 그림 영역이 남는지 확인합니다 정말 깁니다'), 160, 120)!;
    expect(svg).toMatch(/<clipPath id="ct[0-9a-f]+">/);
    expect(svg).toMatch(/clip-path="url\(#ct[0-9a-f]+\)"/);
  });
});

describe('whole-word search keeps combining marks in the word', () => {
  it('a match followed by a combining mark is not a whole word', () => {
    const items = [{ key: 'a', text: 'caféine cafe! café' }, { key: 'b', text: '사랑〮 사랑' }];
    expect(findText(items, 'cafe', { wholeWord: true })).toEqual([{ key: 'a', start: 9, end: 13 }]);
    expect(findText(items, '사랑', { wholeWord: true })).toEqual([{ key: 'b', start: 4, end: 6 }]);
    expect(findText(items, 'cafe').length).toBe(2);
  });
});

describe("a picture part's declared content type", () => {
  const types = parseMarkup('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="PNG" ContentType="image/png"/><Default Extension="bin" ContentType="application/vnd.openxmlformats-officedocument.oleObject"/>'
    + '<Override PartName="/ppt/media/image1" ContentType="image/gif"/><Override PartName="/PPT/MEDIA/IMAGE2.BIN" ContentType="image/jpeg"/>'
    + '<Override PartName="/ppt/media/image3.dat" ContentType="image/x-emf"/></Types>');
  it('reads the Override by part name, then the Default by extension, without case', () => {
    expect(declaredContentType(types, 'ppt/media/image1')).toBe('image/gif');
    expect(declaredContentType(types, 'ppt/media/image2.bin')).toBe('image/jpeg');
    expect(declaredContentType(types, 'ppt/media/x.png')).toBe('image/png');
    expect(declaredContentType(types, 'ppt/media/x.jpg')).toBeUndefined();
    expect(declaredContentType(null, 'ppt/media/image1')).toBeUndefined();
  });
  it('prefers a declared image type, else the extension (jpe, bmp, tif, webp too), else PNG', () => {
    expect(pictureMime('ppt/media/image1', 'image/gif')).toBe('image/gif');
    expect(pictureMime('ppt/media/image2.bin', 'image/jpeg')).toBe('image/jpeg');
    expect(pictureMime('ppt/media/a.jpe', undefined)).toBe('image/jpeg');
    expect(pictureMime('ppt/media/a.BMP', '')).toBe('image/bmp');
    expect(pictureMime('ppt/media/a.tif', undefined)).toBe('image/tiff');
    expect(pictureMime('ppt/media/a.webp', 'application/octet-stream')).toBe('image/webp');
    expect(pictureMime('ppt/media/a', undefined)).toBe('image/png');
    expect(isMetafilePart('ppt/media/image3.dat', declaredContentType(types, 'ppt/media/image3.dat'))).toBe(true);
    expect(isMetafilePart('ppt/media/a.EMF', undefined)).toBe(true);
    expect(isMetafilePart('ppt/media/a.png', 'image/png')).toBe(false);
  });
  it("an OLE object's VML preview stored without a file type comes in as the type the package declares", async () => {
    const p: Presentation = { id: 'p', title: 'x', themeId: 'theme_classic', slides: [{ id: 's', group: 'Slide', text: '' }] };
    const zip = await JSZip.loadAsync(await (await buildPptx({ ...createSeedLibrary(), presentations: [p] }, { presentation: p })).write({ outputType: 'nodebuffer' }) as Buffer);
    const frame = '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="40" name="Object 3"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="914400" y="914400"/><a:ext cx="1828800" cy="914400"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/presentationml/2006/ole"><p:oleObj spid="_x0000_s2050" name="Worksheet" r:id="rIdOle" imgW="100" imgH="50" progId="Excel.Sheet.8"><p:embed/></p:oleObj></a:graphicData></a:graphic></p:graphicFrame>';
    const slide = 'ppt/slides/slide1.xml';
    zip.file(slide, (await zip.file(slide)!.async('string')).replace('</p:spTree>', `${frame}</p:spTree>`));
    const rels = 'ppt/slides/_rels/slide1.xml.rels';
    zip.file(rels, (await zip.file(rels)!.async('string')).replace('</Relationships>', '<Relationship Id="rIdVml" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing" Target="../drawings/vmlDrawing1.vml"/></Relationships>'));
    zip.file('ppt/drawings/vmlDrawing1.vml', '<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><v:shape id="_x0000_s2050"><v:imagedata o:relid="rIdB"/></v:shape></xml>');
    zip.file('ppt/drawings/_rels/vmlDrawing1.vml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdB" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/preview"/></Relationships>');
    zip.file('ppt/media/preview', new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]));
    const ct = await zip.file('[Content_Types].xml')!.async('string');
    zip.file('[Content_Types].xml', ct.replace('</Types>', '<Override PartName="/ppt/media/preview" ContentType="image/gif"/></Types>'));
    const seen: { type: string; name: string }[] = [];
    const back = await readPptxDeck(await zip.generateAsync({ type: 'uint8array' }), { file: 'p.pptx', group: 'Deck', store: async (b, n) => { seen.push({ type: b.type, name: n }); return `m:${n}`; } });
    expect(seen).toContainEqual({ type: 'image/gif', name: 'preview.gif' });
    expect(back.slides[0].elements!.find((e) => e.kind === 'image')?.mediaId).toBe('m:preview.gif');
  });
});

describe('the layout gallery scrolls on its own, sized to the menu', () => {
  it('fits whole rows of the room under the commands, at most seven', () => {
    expect(galleryMaxHeight(2000, NEW_SLIDE_ACTIONS_HEIGHT)).toBe(LAYOUT_MAX_ROWS * LAYOUT_ROW);
    const room = menuRoom({ top: 90, bottom: 150 }, 700);
    const h = galleryMaxHeight(room, NEW_SLIDE_ACTIONS_HEIGHT)!;
    expect(h % LAYOUT_ROW).toBe(0);
    expect(h + NEW_SLIDE_ACTIONS_HEIGHT).toBeLessThanOrEqual(room);
    // Room for fewer than two rows: the gallery keeps its height and the menu itself scrolls.
    expect(galleryMaxHeight(250, NEW_SLIDE_ACTIONS_HEIGHT)).toBeUndefined();
  });
  it('a menu opening above its button counts the room above', () => {
    expect(menuRoom({ top: 600, bottom: 640 }, 700)).toBe(582);
  });
});
