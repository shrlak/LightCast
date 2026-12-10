// DeckCraft table sync: a table's grid and text scale with the slide (80579a3f, efc6fe1f — LightCast's analog is a
// deck of another size fitted into the 4:3 canvas on import), unsized cell text takes the master's other-text size
// and a cell's own list-style size wins over it (8c6ca7c7, ee546f0e), master text is scaled once (8e1281a6), and
// the ribbon reads the selected cell's paragraph (2ca898d4).
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildPptx } from '../src/domain/io/pptxExport';
import { readPptxDeck } from '../src/domain/io/pptxDeck';
import { readTable } from '../src/domain/io/pptxTable';
import { OFFICE_THEME } from '../src/domain/io/drawingml';
import { parseMarkup, type MNode } from '../src/domain/io/markup';
import { createSeedLibrary } from '../src/domain/defaults';
import { cellParagraph, paragraphCells } from '../src/domain/tableCellFormat';
import { newTable } from '../src/engine';
import type { Presentation, SlideElement } from '../src/domain/types';

const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
const tc = (body: string, lst = '') => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle>${lst}</a:lstStyle>${body}</a:txBody><a:tcPr/></a:tc>`;
const run = (t: string, sz?: number) => `<a:r><a:rPr lang="ko-KR"${sz ? ` sz="${sz}"` : ''}/><a:t>${t}</a:t></a:r>`;
const tbl = (cells: string[]) => `<a:tbl><a:tblPr/><a:tblGrid>${cells.map(() => '<a:gridCol w="1828800"/>').join('')}</a:tblGrid><a:tr h="457200">${cells.join('')}</a:tr></a:tbl>`;
const node = (xml: string): MNode => {
  const doc = parseMarkup(`<x ${A}>${xml}</x>`);
  const find = (n: MNode): MNode | null => (n.name === 'a:tbl' ? n : n.children.map(find).find(Boolean) ?? null);
  return find(doc)!;
};
const style = (sz: number) => parseMarkup(`<p:otherStyle ${A}><a:lvl1pPr><a:defRPr sz="${sz}"/></a:lvl1pPr></p:otherStyle>`).children[0];

describe('unsized table-cell text (DeckCraft 8c6ca7c7, ee546f0e)', () => {
  it("takes the master's other-text size, then the deck default, then 18 pt", () => {
    const t = node(tbl([tc(`<a:p>${run('가')}</a:p>`)]));
    expect(readTable(t, 288, 72, OFFICE_THEME, null, [style(1200), style(2800)]).fontSize).toBe(24);
    expect(readTable(t, 288, 72, OFFICE_THEME, null, [null, style(2800)]).fontSize).toBe(56);
    expect(readTable(t, 288, 72, OFFICE_THEME, null).fontSize).toBe(36);
  });
  it("a cell's own list-style size wins over the master's, and the cell keeps it", () => {
    const own = '<a:lvl1pPr><a:defRPr sz="4800"/></a:lvl1pPr>';
    const t = node(tbl([tc(`<a:p>${run('가')}</a:p>`), tc(`<a:p>${run('나')}</a:p>`), tc(`<a:p>${run('다')}</a:p>`, own)]));
    const res = readTable(t, 432, 72, OFFICE_THEME, null, [style(1200)]);
    expect(res.fontSize).toBe(24);
    expect(res.table.rows[0][0].runs).toBeUndefined();
    expect(res.table.rows[0][2].runs).toEqual([[{ text: '다', fontSize: 96 }]]);
  });
  it('an explicit run size wins over both; a cell sized unlike the table keeps its size', () => {
    const t = node(tbl([tc(`<a:p>${run('가')}</a:p>`), tc(`<a:p>${run('나')}</a:p>`), tc(`<a:p>${run('다', 3200)}</a:p>`, '<a:lvl1pPr><a:defRPr sz="4800"/></a:lvl1pPr>')]));
    const res = readTable(t, 432, 72, OFFICE_THEME, null, [style(1200)]);
    expect(res.fontSize).toBe(24);
    expect(res.table.rows[0][2].runs).toEqual([[{ text: '다', fontSize: 64 }]]);
  });
  it("a table of empty cells takes its end marks' size (efc6fe1f)", () => {
    const t = node(tbl([tc('<a:p><a:endParaRPr lang="ko-KR" sz="1000"/></a:p>'), tc('<a:p><a:endParaRPr lang="ko-KR" sz="1000"/></a:p>')]));
    expect(readTable(t, 288, 72, OFFICE_THEME, null, [style(1200)]).fontSize).toBe(20);
    const bare = node(tbl([tc('<a:p/>')]));
    expect(readTable(bare, 144, 72, OFFICE_THEME, null, [style(1200)]).fontSize).toBe(24);
  });
});

describe('a 16:9 deck fitted into 4:3 scales its tables like its other text (80579a3f, efc6fe1f, 8e1281a6)', () => {
  const deck = async () => {
    const p: Presentation = { id: 'p', title: 'x', themeId: 'theme_classic', slides: [{ id: 's', group: 'Slide', text: '' }] };
    const zip = await JSZip.loadAsync(await (await buildPptx({ ...createSeedLibrary(), presentations: [p] }, { presentation: p })).write({ outputType: 'nodebuffer' }) as Buffer);
    const pres = 'ppt/presentation.xml';
    zip.file(pres, (await zip.file(pres)!.async('string')).replace(/<p:sldSz [^>]*\/>/, '<p:sldSz cx="12192000" cy="6858000"/>'));
    const master = 'ppt/slideMasters/slideMaster1.xml';
    const art = `<p:sp><p:nvSpPr><p:cNvPr id="90" name="Master Text"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="2743200" cy="457200"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p>${run('머리말', 2000)}</a:p></p:txBody></p:sp>`;
    zip.file(master, (await zip.file(master)!.async('string'))
      .replace(/<p:otherStyle>[\s\S]*<\/p:otherStyle>/, '<p:otherStyle><a:lvl1pPr><a:defRPr sz="1200"/></a:lvl1pPr></p:otherStyle>')
      .replace('</p:spTree>', `${art}</p:spTree>`));
    const frame = `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="40" name="Table 1"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="914400" y="914400"/><a:ext cx="3657600" cy="914400"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">`
      + `<a:tbl><a:tblPr/><a:tblGrid><a:gridCol w="1828800"/><a:gridCol w="1828800"/></a:tblGrid>`
      + `<a:tr h="457200">${tc(`<a:p>${run('가')}</a:p>`)}${tc(`<a:p>${run('나')}</a:p>`)}</a:tr>`
      + `<a:tr h="457200">${tc(`<a:p>${run('다')}</a:p>`)}${tc(`<a:p>${run('큰 글자', 2400)}</a:p>`)}</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    const slide = 'ppt/slides/slide1.xml';
    zip.file(slide, (await zip.file(slide)!.async('string')).replace('</p:spTree>', `${frame}</p:spTree>`));
    return readPptxDeck(await zip.generateAsync({ type: 'uint8array' }), { file: 'p.pptx', group: 'Deck', store: async (_b, n) => `m:${n}` });
  };

  it("scales the grid, the master's other-text size of unsized cells and the cells' own sizes by k", async () => {
    const back = await deck();
    const el = back.slides[0].elements!.find((e) => e.kind === 'table') as SlideElement;
    // 1920 × 1080 px fitted into 1440 × 1080: k = 0.75. A 1828800-EMU column is 288 px, a 457200-EMU row 72 px.
    expect(el.table!.cols).toEqual([216, 216]);
    expect(el.table!.heights).toEqual([54, 54]);
    expect(el.fontSize).toBe(18); // 12 pt (the master's other text) = 24 px, × 0.75
    expect(el.table!.rows[1][1].runs).toEqual([[{ text: '큰 글자', fontSize: 36 }]]); // 24 pt = 48 px, × 0.75
    expect(el.table!.rows[0][0].runs).toBeUndefined();
  });

  it("a master text box keeps its own size, scaled once with the slide", async () => {
    const back = await deck();
    const el = back.slides[0].elements!.find((e) => e.name === 'Master Text') as SlideElement;
    expect(el.locked).toBe(true);
    const sizes = [el.fontSize, ...(el.paragraphs ?? []).flatMap((p) => [p.fontSize, ...(p.runs ?? []).map((r) => r.fontSize)]), ...(el.runs ?? []).flat().map((r) => r.fontSize)].filter((v) => v !== undefined);
    expect(sizes.length).toBeGreaterThan(0);
    expect(new Set(sizes)).toEqual(new Set([30])); // 20 pt = 40 px, × 0.75
  });
});

describe("the ribbon reads the selected cell's paragraph (DeckCraft 2ca898d4)", () => {
  it("shows the cell's alignment and first run's size, else left and the table's size", () => {
    expect(cellParagraph({ text: '가', align: 'center' }, 36)).toEqual({ fontSize: 36, align: 'center' });
    expect(cellParagraph({ text: '가나', runs: [[{ text: '가', fontSize: 64 }, { text: '나' }]] }, 36)).toEqual({ fontSize: 64, align: 'left' });
    expect(cellParagraph(undefined, 36)).toEqual({ fontSize: 36, align: 'left' });
  });
  it('sets the alignment on the selected cells, and a new size over their runs', () => {
    const t = newTable(2, 2)!;
    t.rows[0][0] = { text: '가', runs: [[{ text: '가', fontSize: 64, bold: true }]] };
    t.rows[1][1] = { text: '나', align: 'right' };
    const next = paragraphCells(t, { r: 0, c: 0, r1: 0, c1: 1 }, { align: 'center', fontSize: 40 });
    expect(next.rows[0][0]).toMatchObject({ align: 'center', runs: [[{ text: '가', bold: true }]] });
    expect(next.rows[0][1].align).toBe('center');
    expect(next.rows[1][1].align).toBe('right');
    // The untouched range (the table frame selected) is every cell.
    expect(paragraphCells(t, { r: 0, c: 0, r1: 0, c1: 0 }, { align: 'justLow' }).rows[1][1].align).toBe('justify');
  });
});
