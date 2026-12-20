// DeckCraft 3944129..68caaba: an unchanged chart whose series deleted their data labels (<c:dLbls><c:delete val="1"/>)
// is kept as it was on save (68caaba7, #3137). LightCast never passes a chart part through: `readChart` turns it into
// an editable chart and `buildPptx` writes a new one (with a fresh workbook) every time. The behaviour that applies is
// the reading: a series' own deleted labels win over its chart group's, so they are not brought back on screen or in
// the saved file, while a real edit still writes its labels.
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { readChart } from '../src/domain/io/pptxChart';
import { parseMarkup } from '../src/domain/io/markup';
import type { DmlTheme } from '../src/domain/io/drawingml';
import { makeChart } from '../src/domain/editOps';
import { buildPptx } from '../src/domain/io/pptxExport';
import { createSeedLibrary } from '../src/domain/defaults';
import type { ChartData } from '../src/engine';
import type { Presentation, SlideElement } from '../src/domain/types';

const theme = { colors: { accent1: '#4472c4', accent2: '#ed7d31', accent3: '#a5a5a5', tx1: '#000000', dk1: '#000000', lt1: '#ffffff' } } as unknown as DmlTheme;
const SHOW_VAL = '<c:dLbls><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/></c:dLbls>';
const ser = (name: string, dLbls = '') => `<c:ser><c:idx val="0"/><c:tx><c:v>${name}</c:v></c:tx>${dLbls}
  <c:cat><c:strRef><c:strCache><c:pt idx="0"><c:v>a</c:v></c:pt><c:pt idx="1"><c:v>b</c:v></c:pt></c:strCache></c:strRef></c:cat>
  <c:val><c:numRef><c:numCache><c:pt idx="0"><c:v>4</c:v></c:pt><c:pt idx="1"><c:v>7</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser>`;
const barXml = (sers: string, group = SHOW_VAL) => `<c:chartSpace xmlns:c="c" xmlns:a="a"><c:chart><c:plotArea><c:barChart>
  <c:barDir val="col"/><c:grouping val="clustered"/>${sers}${group}</c:barChart></c:plotArea><c:legend/></c:chart></c:chartSpace>`;
const read = (xml: string) => readChart(parseMarkup(xml), theme)!;

async function saveAndRead(chart: ChartData): Promise<{ xml: string; chart: ChartData }> {
  const el = { ...makeChart('column'), id: 'c', chart } as SlideElement;
  const p: Presentation = { id: 'd', title: 't', themeId: 'theme_classic', slides: [{ id: 's', group: 'Slide', text: '', elements: [el] }] };
  const pptx = await buildPptx({ ...createSeedLibrary(), presentations: [p] }, { presentation: p });
  const z = await JSZip.loadAsync((await pptx.write({ outputType: 'nodebuffer' })) as Buffer);
  const name = Object.keys(z.files).find((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f))!;
  const xml = await z.file(name)!.async('string');
  return { xml, chart: read(xml).chart };
}

describe('series-level deleted data labels (68caaba7)', () => {
  it('a series’ own c:delete turns its group’s labels off', () => {
    for (const del of ['<c:dLbls><c:delete val="1"/></c:dLbls>', '<c:dLbls><c:delete/></c:dLbls>', '<c:dLbls><c:delete val="true"/></c:dLbls>']) {
      const res = read(barXml(ser('A', del) + ser('B', del)));
      expect(res.chart.dataLabels, del).toBeUndefined();
      expect(res.approximated).not.toContain('계열별 데이터 레이블');
    }
  });

  it('a c:delete val="0", or no series c:dLbls, keeps the group’s labels', () => {
    expect(read(barXml(ser('A', '<c:dLbls><c:delete val="0"/></c:dLbls>'))).chart.dataLabels).toBe(true);
    expect(read(barXml(ser('A'))).chart.dataLabels).toBe(true);
    // A group whose own labels are deleted shows none.
    expect(read(barXml(ser('A'), '<c:dLbls><c:delete val="1"/></c:dLbls>')).chart.dataLabels).toBeUndefined();
  });

  it('a series’ own labels win over the group’s either way', () => {
    expect(read(barXml(ser('A', SHOW_VAL), '<c:dLbls><c:delete val="1"/></c:dLbls>')).chart.dataLabels).toBe(true);
    expect(read(barXml(ser('A', SHOW_VAL.replace('showVal val="1"', 'showVal val="0"')))).chart.dataLabels).toBeUndefined();
  });

  it('a chart where only some series deleted their labels keeps labels and reports the mix', () => {
    const res = read(barXml(ser('A', '<c:dLbls><c:delete val="1"/></c:dLbls>') + ser('B')));
    expect(res.chart.dataLabels).toBe(true);
    expect(res.approximated).toContain('계열별 데이터 레이블');
  });

  it('an unchanged chart keeps its deleted labels across successive saves', async () => {
    const original = read(barXml(ser('A', '<c:dLbls><c:delete val="1"/></c:dLbls>'))).chart;
    let chart = original;
    for (let i = 0; i < 2; i++) {
      const saved = await saveAndRead(chart);
      expect(saved.xml).not.toMatch(/<c:showVal val="1"\/>/);
      expect(saved.chart.dataLabels).toBeFalsy();
      expect(saved.chart.series.map((s) => [s.name, s.values])).toEqual(original.series.map((s) => [s.name, s.values]));
      chart = saved.chart;
    }
  });

  it('an edit to the values or labels is still written', async () => {
    const original = read(barXml(ser('A', '<c:dLbls><c:delete val="1"/></c:dLbls>'))).chart;
    const edited: ChartData = { ...original, dataLabels: true, series: [{ ...original.series[0], values: [99, 7] }] };
    const saved = await saveAndRead(edited);
    expect(saved.chart.dataLabels).toBe(true);
    expect(saved.chart.series[0].values).toEqual([99, 7]);
  });
});
