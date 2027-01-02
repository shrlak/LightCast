// DeckCraft sync 28 (4771b48..5cd454d): a chart's major gridlines keep their own line, colour, width and dash (bd94d004,
// ef3c29ff, aaff7ad3, f5a3ef22, e11a2f2f, d7b514fb, #3321 / #3330). LightCast reads it from the primary value axis'
// c:majorGridlines/c:spPr/a:ln (`majorGridlines` in io/pptxChart.ts), the engine draws it (chart.rs
// `major_grid_stroke`, radar gridlines too) and the PPTX export writes it back (`gridLineOpts`), so a round trip keeps it.
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { majorGridlines, primaryValAx, readChart } from '../src/domain/io/pptxChart';
import { parseMarkup, type MNode } from '../src/domain/io/markup';
import type { DmlTheme } from '../src/domain/io/drawingml';
import { makeChart } from '../src/domain/editOps';
import { buildPptx, gridLineOpts, patchChartGridDash } from '../src/domain/io/pptxExport';
import { createSeedLibrary } from '../src/domain/defaults';
import { chartSvg, type ChartData } from '../src/engine';
import type { Presentation, SlideElement } from '../src/domain/types';

const theme = { colors: { accent1: '#4472c4', accent2: '#ed7d31', tx1: '#000000', dk1: '#000000', lt1: '#ffffff' } } as unknown as DmlTheme;
const ser = `<c:ser><c:idx val="0"/><c:tx><c:v>A</c:v></c:tx>
  <c:cat><c:strRef><c:strCache><c:pt idx="0"><c:v>a</c:v></c:pt></c:strCache></c:strRef></c:cat>
  <c:val><c:numRef><c:numCache><c:pt idx="0"><c:v>4</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser>`;
const grid = (ln: string) => `<c:majorGridlines><c:spPr>${ln}</c:spPr></c:majorGridlines>`;
const valAx = (id: string, pos: string, inner = '', extra = '') => `<c:valAx><c:axId val="${id}"/><c:scaling/><c:delete val="0"/><c:axPos val="${pos}"/>${inner}${extra}<c:crossAx val="1"/></c:valAx>`;
const chartXml = (axes: string, groupAx = '<c:axId val="1"/><c:axId val="2"/>') => `<c:chartSpace xmlns:c="c" xmlns:a="a"><c:chart><c:plotArea>
  <c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>${ser}${groupAx}</c:barChart>
  <c:catAx><c:axId val="1"/><c:axPos val="b"/><c:crossAx val="2"/></c:catAx>${axes}</c:plotArea></c:chart></c:chartSpace>`;
const plotOf = (xml: string): MNode => {
  const walk = (n: MNode): MNode | null => (n.name.endsWith('plotArea') ? n : n.children.map(walk).find(Boolean) ?? null);
  return walk(parseMarkup(xml))!;
};
const gl = (axes: string, groupAx?: string) => majorGridlines(plotOf(chartXml(axes, groupAx)), theme, 2);

describe('major gridline styling is read from PPTX (DeckCraft bd94d004, aaff7ad3, e11a2f2f)', () => {
  it('colour, width and preset dash of the value axis’ gridlines', () => {
    const ln = '<a:ln w="6350"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill><a:prstDash val="dash"/></a:ln>';
    expect(gl(valAx('2', 'l', grid(ln)))).toEqual({ gridlines: true, gridline: { color: '#cbd5e1', width: 1, dash: 'dash' } });
    // readChart carries it into the editable chart.
    const res = readChart(parseMarkup(chartXml(valAx('2', 'l', grid(ln)))), theme, 2)!;
    expect(res.chart.gridlines).toBe(true);
    expect(res.chart.gridline).toEqual({ color: '#cbd5e1', width: 1, dash: 'dash' });
  });

  it('plain c:majorGridlines is the default look; none is no gridlines', () => {
    expect(gl(valAx('2', 'l', '<c:majorGridlines/>'))).toEqual({ gridlines: true });
    expect(gl(valAx('2', 'l'))).toEqual({ gridlines: false });
  });

  it('선 없음 (a:noFill) is no gridlines, and no line is kept to hide them when they are switched back on', () => {
    expect(gl(valAx('2', 'l', grid('<a:ln w="12700"><a:noFill/></a:ln>')))).toEqual({ gridlines: false });
  });

  it('a scheme colour with transforms is resolved; an unreadable colour keeps the default colour but still the width and dash', () => {
    const t = { colors: { ...theme.colors, accent1: '#000000' } } as unknown as DmlTheme;
    const scheme = majorGridlines(plotOf(chartXml(valAx('2', 'l', grid('<a:ln w="12700"><a:solidFill><a:schemeClr val="accent1"><a:lumMod val="50000"/><a:lumOff val="50000"/></a:schemeClr></a:solidFill></a:ln>')))), t, 2);
    expect(scheme.gridline?.width).toBe(2);
    expect(scheme.gridline?.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(scheme.gridline?.color).not.toBe('#000000');
    expect(gl(valAx('2', 'l', grid('<a:ln w="25400"><a:solidFill><a:unknownClr val="foo"/></a:solidFill><a:prstDash val="dash"/></a:ln>'))))
      .toEqual({ gridlines: true, gridline: { width: 4, dash: 'dash' } });
    // A hairline (w="0") is kept as width 0, which the engine still draws.
    expect(gl(valAx('2', 'l', grid('<a:ln w="0"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:ln>'))).gridline).toEqual({ color: '#ff0000', width: 0 });
  });

  it('the left value axis wins over a bottom one listed before it (a scatter chart’s x axis)', () => {
    const x = valAx('1', 'b', grid('<a:ln w="12700"><a:solidFill><a:srgbClr val="111111"/></a:solidFill></a:ln>'));
    const y = valAx('2', 'l', grid('<a:ln w="25400"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill><a:prstDash val="dot"/></a:ln>'));
    expect(gl(x + y)).toEqual({ gridlines: true, gridline: { color: '#ff0000', width: 4, dash: 'dot' } });
  });

  it('the axis the chart group uses wins over one it does not, even on the right', () => {
    const unused = valAx('20', 'l', grid('<a:ln w="12700"><a:solidFill><a:srgbClr val="111111"/></a:solidFill></a:ln>'));
    const used = valAx('30', 'r', grid('<a:ln w="38100"><a:solidFill><a:srgbClr val="00AA00"/></a:solidFill></a:ln>'));
    expect(gl(unused + used, '<c:axId val="1"/><c:axId val="30"/>')).toEqual({ gridlines: true, gridline: { color: '#00aa00', width: 6 } });
  });

  it('a combo chart’s secondary axis (c:crosses max) does not decide', () => {
    const xml = `<c:chartSpace xmlns:c="c" xmlns:a="a"><c:chart><c:plotArea>
      <c:barChart>${ser}<c:axId val="1"/><c:axId val="2"/></c:barChart>
      <c:lineChart>${ser}<c:axId val="3"/><c:axId val="4"/></c:lineChart>
      <c:catAx><c:axId val="1"/><c:axPos val="b"/></c:catAx>
      ${valAx('4', 'l', grid('<a:ln><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:ln>'), '<c:crosses val="max"/>')}
      ${valAx('2', 'l', grid('<a:ln><a:solidFill><a:srgbClr val="0000FF"/></a:solidFill></a:ln>'))}
    </c:plotArea></c:chart></c:chartSpace>`;
    expect(primaryValAx(plotOf(xml))?.children.find((c) => c.name.endsWith('axId'))?.attrs.val).toBe('2');
    expect(majorGridlines(plotOf(xml), theme, 2).gridline).toEqual({ color: '#0000ff' });
  });

  it('a category axis’ gridlines do not count as the value axis’', () => {
    const xml = `<c:chartSpace xmlns:c="c" xmlns:a="a"><c:chart><c:plotArea><c:barChart>${ser}<c:axId val="1"/><c:axId val="2"/></c:barChart>
      <c:catAx><c:axId val="1"/><c:axPos val="b"/><c:majorGridlines/></c:catAx>${valAx('2', 'l')}</c:plotArea></c:chart></c:chartSpace>`;
    expect(readChart(parseMarkup(xml), theme)!.chart.gridlines).toBe(false);
  });
});

describe('major gridline styling is saved back to PPTX', () => {
  async function saveAndRead(chart: ChartData) {
    const el = { ...makeChart('column'), id: 'c', chart } as SlideElement;
    const p: Presentation = { id: 'd', title: 't', themeId: 'theme_classic', slides: [{ id: 's', group: 'Slide', text: '', elements: [el] }] };
    const pptx = await buildPptx({ ...createSeedLibrary(), presentations: [p] }, { presentation: p });
    const z = await JSZip.loadAsync((await pptx.write({ outputType: 'nodebuffer' })) as Buffer);
    const name = Object.keys(z.files).find((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f))!;
    return readChart(parseMarkup(await z.file(name)!.async('string')), theme, 2)!.chart;
  }

  it('colour, width and dash survive a round trip', async () => {
    const base = makeChart('column').chart!;
    const back = await saveAndRead({ ...base, gridlines: true, gridline: { color: '#cbd5e1', width: 1, dash: 'dash' } });
    expect(back.gridlines).toBe(true);
    expect(back.gridline).toEqual({ color: '#cbd5e1', width: 1, dash: 'dash' });
    const lg = await saveAndRead({ ...base, gridlines: true, gridline: { color: '#ff0000', width: 4, dash: 'lgDashDot' } });
    expect(lg.gridline).toEqual({ color: '#ff0000', width: 4, dash: 'lgDashDot' });
    expect((await saveAndRead({ ...base, gridline: { dash: 'sysDot' } })).gridline?.dash).toBe('sysDot');
    expect((await saveAndRead({ ...base, gridline: { dash: 'dot' } })).gridline?.dash).toBe('dot');
  });

  it('patchChartGridDash changes the primary value axis’ gridline dash only', () => {
    const line = (d: string) => `<c:majorGridlines><c:spPr><a:ln w="12700"><a:solidFill><a:srgbClr val="888888"/></a:solidFill><a:prstDash val="${d}"/></a:ln></c:spPr></c:majorGridlines>`;
    const xml = `<c:catAx><c:axPos val="b"/>${line('solid')}</c:catAx><c:valAx><c:axPos val="b"/>${line('dash')}</c:valAx><c:valAx><c:axPos val="l"/>${line('dash')}</c:valAx>`;
    const out = patchChartGridDash(xml, 'lgDashDot');
    expect(out.match(/prstDash val="[^"]+"/g)).toEqual(['prstDash val="solid"', 'prstDash val="dash"', 'prstDash val="lgDashDot"']);
    expect(patchChartGridDash(xml, '"/><x')).toBe(xml);
    expect(patchChartGridDash('<c:valAx/>', 'dot')).toBe('<c:valAx/>');
  });

  it('gridlines switched off stay off', async () => {
    const back = await saveAndRead({ ...makeChart('column').chart!, gridlines: false, gridline: { color: '#ff0000' } });
    expect(back.gridlines).toBe(false);
    expect(back.gridline).toBeUndefined();
  });

  it('gridLineOpts: off, default, and an imported line', () => {
    expect(gridLineOpts({ gridlines: false, gridline: { color: '#ff0000' } })).toEqual({ style: 'none' });
    expect(gridLineOpts({ gridlines: true })).toBeUndefined();
    // pptxgenjs takes solid, dash and dot only; the preset is written back into the chart part.
    expect(gridLineOpts({ gridline: { color: '#CBD5E1', width: 1, dash: 'sysDot' } })).toEqual({ color: 'CBD5E1', size: 0.5, style: 'dot' });
    expect(gridLineOpts({ gridline: { dash: 'lgDashDot' } })).toEqual({ style: 'dash' });
    expect(gridLineOpts({ gridline: { width: 0 } })).toEqual({ size: 0.25, style: 'solid' });
  });
});

describe('major gridline styling is drawn (DeckCraft bd94d004, aaff7ad3: radar gridlines too)', () => {
  const chart: ChartData = { kind: 'column', categories: ['a', 'b'], series: [{ name: 'x', values: [1, 5] }], legend: false };
  it('the line’s colour, width and dash; the default stays the text colour at 25 %', () => {
    const plain = chartSvg(chart, 400, 300)!;
    const grids = plain.split('stroke-opacity="0.25"').length - 1;
    expect(grids).toBeGreaterThan(0);
    const styled = chartSvg({ ...chart, gridline: { color: '#cbd5e1', width: 2, dash: 'dash' } }, 400, 300)!;
    expect(styled.split('stroke="#cbd5e1" stroke-width="2" stroke-dasharray="8 6"').length - 1).toBe(grids);
    const radar = chartSvg({ ...chart, kind: 'radar', categories: ['a', 'b', 'c'], series: [{ name: 'x', values: [1, 2, 3] }], gridline: { color: '#00aa00' } }, 400, 300)!;
    expect(radar).toContain('fill="none" stroke="#00aa00"');
    expect(chartSvg({ ...chart, gridlines: false, gridline: { color: '#00aa00' } }, 400, 300)).not.toContain('#00aa00');
  });
});
