// A PowerPoint chart part (c:chartSpace) → LightCast's editable chart: its type, categories, series
// with their cached values and colours, title, legend, data labels and gridlines. Everything the
// engine's chart cannot show (axis formats, trendlines, error bars, secondary styling) is listed in
// `approximated` for the import report.
import type { ChartData, ChartGridline, ChartKind, ChartSeries, ChartSeriesKind } from '../../engine';
import { colorOf, type DmlTheme } from './drawingml';
import { child, find, kids, local, path, textOf, type MNode } from './markup';

const colorIn = (n: MNode | null | undefined, theme: DmlTheme) => (n ? colorOf(n.children.find((c) => /Clr$/.test(local(c))), theme) : null);

/** Points of a c:strCache / c:numCache, in index order (missing points are empty / 0). */
function cache(ref: MNode | null): string[] {
  const c = ref && (find(ref, 'strCache')[0] ?? find(ref, 'numCache')[0] ?? find(ref, 'strLit')[0] ?? find(ref, 'numLit')[0]);
  if (!c) return [];
  const n = Math.min(10000, Number(child(c, 'ptCount')?.attrs.val ?? 0));
  const pts = kids(c, 'pt');
  const out: string[] = Array.from({ length: Math.max(n, pts.length) }, () => '');
  for (const p of pts) {
    const i = Number(p.attrs.idx);
    if (Number.isInteger(i) && i >= 0 && i < 10000) out[i] = textOf(child(p, 'v') ?? p);
  }
  return out;
}
const nums = (ref: MNode | null) => cache(ref).map((v) => (v === '' || !Number.isFinite(Number(v)) ? 0 : Number(v)));
/** Multi-level categories: c:multiLvlStrCache → the innermost level. */
function categories(cat: MNode | null): string[] {
  const multi = cat && find(cat, 'multiLvlStrCache')[0];
  if (multi) {
    const lvl = kids(multi, 'lvl')[0];
    return kids(lvl, 'pt').map((p) => textOf(child(p, 'v') ?? p));
  }
  return cache(cat);
}

function richText(tx: MNode | null): string | undefined {
  if (!tx) return undefined;
  const rich = child(tx, 'rich');
  if (rich) return kids(rich, 'p').map((p) => find(p, 't').map(textOf).join('')).join('\n') || undefined;
  return cache(child(tx, 'strRef'))[0] || undefined;
}

export interface ChartResult { chart: ChartData; approximated: string[] }

/** A CT_Boolean element that is set: `val` defaults to true. */
const isSet = (n: MNode | null) => !!n && !['0', 'false'].includes(n.attrs.val ?? '1');
/** A show* flag: only an explicit true counts (c:dLbls lists every flag). */
const isOn = (n: MNode | null) => !!n && ['1', 'true'].includes(n.attrs.val ?? '');
const LABEL_FLAGS = ['showVal', 'showPercent', 'showCatName'];
/** The c:dLbls a series is labelled by, or null when it shows none: its own c:delete, or its own show* flags, win over
 *  its chart group's c:dLbls. */
function effectiveLabels(own: MNode | null, group: MNode | null): MNode | null {
  if (own && isSet(child(own, 'delete'))) return null;
  const d = own && LABEL_FLAGS.some((k) => child(own, k)) ? own : group;
  if (!d || isSet(child(d, 'delete'))) return null;
  return LABEL_FLAGS.some((k) => isOn(child(d, k))) ? d : null;
}

/** The chart of a c:chartSpace part; null when it holds no plot the engine can draw. */
export function readChart(xml: MNode, theme: DmlTheme, pxPerPt = 2): ChartResult | null {
  const chartEl = find(xml, 'chart')[0];
  const plot = child(chartEl, 'plotArea');
  if (!plot) return null;
  const plots = plot.children.filter((c) => /Chart$/.test(local(c)) && local(c) !== 'chart');
  if (!plots.length) return null;
  const approximated: string[] = [];
  const kindOf = (p: MNode): ChartKind | null => {
    const grouping = child(p, 'grouping')?.attrs.val ?? 'clustered';
    const stack = grouping === 'stacked' ? 'Stacked' : grouping === 'percentStacked' ? 'Percent' : '';
    switch (local(p)) {
      case 'barChart': case 'bar3DChart': {
        const bar = child(p, 'barDir')?.attrs.val === 'bar';
        return `${bar ? 'bar' : 'column'}${stack}` as ChartKind;
      }
      case 'lineChart': case 'line3DChart': {
        if (stack) return 'lineStacked';
        const markers = child(p, 'marker')?.attrs.val !== '0' && kids(p, 'ser').some((s) => path(s, 'marker', 'symbol')?.attrs.val !== 'none');
        return markers ? 'lineMarkers' : 'line';
      }
      case 'pieChart': case 'pie3DChart': case 'ofPieChart': return 'pie';
      case 'doughnutChart': return 'doughnut';
      case 'areaChart': case 'area3DChart': return stack ? 'areaStacked' : 'area';
      case 'scatterChart': return 'scatter';
      case 'bubbleChart': return 'bubble';
      case 'radarChart': return child(p, 'radarStyle')?.attrs.val === 'filled' ? 'radarFilled' : 'radar';
      case 'stockChart': return 'stock';
      case 'surfaceChart': case 'surface3DChart': return 'surface';
      default: return null;
    }
  };
  const kinds = plots.map(kindOf);
  if (kinds.every((k) => !k)) return null;
  if (plots.some((p) => /3D/.test(local(p)))) approximated.push('3차원 차트는 평면 차트로');
  if (plots.some((p) => local(p) === 'ofPieChart')) approximated.push('원형 대 원형 차트는 원형 차트로');
  const combo = new Set(kinds.filter(Boolean)).size > 1;
  let cats: string[] = [];
  const series: ChartSeries[] = [];
  for (const [pi, p] of plots.entries()) {
    const k = kinds[pi];
    if (!k) { approximated.push(`${local(p)} 계열 제외`); continue; }
    const secondary = pi > 0 && combo;
    for (const s of kids(p, 'ser')) {
      const name = cache(path(s, 'tx', 'strRef'))[0] ?? textOf(path(s, 'tx', 'v') ?? { name: '', attrs: {}, children: [] });
      const isXy = k === 'scatter' || k === 'bubble';
      const values = nums(child(s, isXy ? 'yVal' : 'val'));
      if (!cats.length) cats = isXy ? cache(child(s, 'xVal')) : categories(child(s, 'cat'));
      const color = colorIn(path(s, 'spPr', 'solidFill'), theme)?.hex ?? colorIn(path(s, 'spPr', 'ln', 'solidFill'), theme)?.hex;
      const ser: ChartSeries = { name: name || `계열 ${series.length + 1}`, values, ...(color ? { color } : {}) };
      if (isXy) ser.xValues = nums(child(s, 'xVal'));
      if (k === 'pie' || k === 'doughnut') {
        // A slice's own fill (c:dPt), which its legend key shares (DeckCraft 6df9331b).
        const pts: (string | null)[] = [];
        for (const d of kids(s, 'dPt')) {
          const idx = Number(child(d, 'idx')?.attrs.val);
          const fill = colorIn(path(d, 'spPr', 'solidFill'), theme)?.hex;
          if (Number.isInteger(idx) && idx >= 0 && idx < 10000 && fill) pts[idx] = fill;
        }
        if (pts.length) ser.pointColors = Array.from(pts, (c) => c ?? null);
      }
      if (k === 'bubble') ser.sizes = nums(child(s, 'bubbleSize'));
      if (combo) {
        const sk: ChartSeriesKind = /^line/.test(k) ? (k === 'lineMarkers' ? 'lineMarkers' : 'line') : /^area/.test(k) ? 'area' : 'column';
        ser.kind = sk;
        if (secondary) ser.secondaryAxis = kids(plot, 'valAx').length > 1;
      }
      if (child(s, 'trendline')) approximated.push('추세선');
      if (child(s, 'errBars')) approximated.push('오차 막대');
      series.push(ser);
    }
  }
  if (!series.length) return null;
  // Series without a colour of their own take the theme's accents in turn, as PowerPoint's default chart style does.
  const pie = kinds.every((k) => k === 'pie' || k === 'doughnut');
  if (!pie) series.forEach((s, i) => { if (!s.color) s.color = theme.colors[`accent${(i % 6) + 1}`]; });
  const first = kinds.find(Boolean)!;
  const n = Math.max(cats.length, ...series.map((s) => s.values.length));
  while (cats.length < n) cats.push(String(cats.length + 1));
  const title = child(chartEl, 'title');
  const autoDeleted = child(chartEl, 'autoTitleDeleted')?.attrs.val === '1';
  const titleText = title ? richText(child(title, 'tx')) ?? (series.length === 1 ? series[0].name : undefined) : !autoDeleted && series.length === 1 && /pie|doughnut/.test(first) ? series[0].name : undefined;
  // Data labels, series by series (DeckCraft 68caaba7): a series' own c:dLbls wins over its chart group's, and a
  // c:delete there (val defaults to true) turns the group's labels off for that series. LightCast keeps labels for the
  // whole chart, so they are on when any series still shows them; a mix is reported.
  const labelSets = plots.flatMap((p, pi) => (kinds[pi] ? kids(p, 'ser').map((s) => effectiveLabels(child(s, 'dLbls'), child(p, 'dLbls'))) : []));
  const shown = labelSets.filter((d): d is MNode => !!d);
  const dLbls = shown.length > 0;
  if (dLbls && shown.length < labelSets.length) approximated.push('계열별 데이터 레이블');
  // A pie labelled with its values (not percentages) shows them as PowerPoint does.
  const labelValues = shown.some((d) => isOn(child(d, 'showVal'))) && !shown.some((d) => isOn(child(d, 'showPercent')));
  const txColor = colorIn(find(xml, 'txPr').map((t) => find(t, 'solidFill')[0]).find(Boolean), theme)?.hex;
  const chart: ChartData = {
    kind: combo ? 'combo' : first, categories: cats.slice(0, n), series,
    ...(titleText ? { title: titleText } : {}),
    legend: !!child(chartEl, 'legend'),
    ...(dLbls ? { dataLabels: true } : {}),
    ...(dLbls && labelValues ? { labelValues: true } : {}),
    ...majorGridlines(plot, theme, pxPerPt),
    textColor: txColor ?? theme.colors.tx1 ?? theme.colors.dk1,
    ...(child(plots[0], 'upDownBars') ? { upDownBars: true } : {}),
  };
  return { chart, approximated: [...new Set(approximated)] };
}

/**
 * The primary value axis of a c:plotArea (DeckCraft aaff7ad3, e11a2f2f): of the c:valAx its chart groups use (each
 * group's vertical one, l or r, when it has two, as a scatter chart does), the first not placed as a secondary axis
 * (c:crosses max, or on the right or top); else the first used; else the first vertical value axis; else the last.
 */
export function primaryValAx(plot: MNode): MNode | null {
  const axes = kids(plot, 'valAx');
  const pos = (a: MNode) => child(a, 'axPos')?.attrs.val;
  const vertical = (a: MNode) => pos(a) === 'l' || pos(a) === 'r';
  const secondaryPlaced = (a: MNode) => child(a, 'crosses')?.attrs.val === 'max' || pos(a) === 'r' || pos(a) === 't';
  const byId = new Map<string, MNode>();
  for (const a of axes) { const id = child(a, 'axId')?.attrs.val; if (id !== undefined && !byId.has(id)) byId.set(id, a); }
  const used = plot.children
    .filter((g) => /Chart$/.test(local(g)))
    .map((g) => { const own = kids(g, 'axId').map((a) => byId.get(a.attrs.val ?? '')).filter((a): a is MNode => !!a); return own.find(vertical) ?? own[0]; })
    .filter((a): a is MNode => !!a);
  return used.find((a) => !secondaryPlaced(a)) ?? used[0] ?? axes.find(vertical) ?? axes[axes.length - 1] ?? null;
}

const GRID_DASH = new Set(['dash', 'lgDash', 'sysDash', 'dot', 'sysDot', 'dashDot', 'lgDashDot', 'sysDashDot', 'lgDashDotDot', 'sysDashDotDot']);

/**
 * Whether a chart shows major gridlines, and how they are drawn (DeckCraft bd94d004, aaff7ad3, e11a2f2f): the primary
 * value axis' c:majorGridlines/c:spPr/a:ln, its colour (a gradient's first stop; a colour that cannot be read, or a
 * pattern, draws in the default colour and still keeps the line's width and dash), width (canvas pixels at
 * `pxPerPt`; 0 is a hairline) and preset dash. A line set to 선 없음 (a:noFill) is no gridlines. A plot without a value axis (pie, doughnut) keeps
 * any c:majorGridlines it lists.
 */
export function majorGridlines(plot: MNode, theme: DmlTheme, pxPerPt = 2): { gridlines: boolean; gridline?: ChartGridline } {
  if (!kids(plot, 'valAx').length) return { gridlines: find(plot, 'majorGridlines').length > 0 };
  const mg = child(primaryValAx(plot), 'majorGridlines');
  if (!mg) return { gridlines: false };
  const ln = path(mg, 'spPr', 'ln');
  if (!ln) return { gridlines: true };
  if (child(ln, 'noFill')) return { gridlines: false };
  const g: ChartGridline = {};
  const color = colorIn(child(ln, 'solidFill'), theme)?.hex ?? colorIn(path(ln, 'gradFill', 'gsLst', 'gs'), theme)?.hex;
  if (color) g.color = color;
  const emu = Number(ln.attrs.w);
  if (ln.attrs.w !== undefined && Number.isFinite(emu) && emu >= 0) g.width = Math.round((emu / 12700) * pxPerPt * 100) / 100;
  const dash = child(ln, 'prstDash')?.attrs.val;
  if (dash && GRID_DASH.has(dash)) g.dash = dash;
  return Object.keys(g).length ? { gridlines: true, gridline: g } : { gridlines: true };
}

const EX_KIND: Record<string, ChartKind> = { waterfall: 'waterfall', funnel: 'funnel', treemap: 'treemap', sunburst: 'sunburst', boxWhisker: 'boxWhisker', clusteredColumn: 'histogram', paretoLine: 'pareto', regionMap: 'column' };
const NULL: MNode = { name: '#root', attrs: {}, children: [] };

/** A PowerPoint 2016 chart part (cx:chartSpace: waterfall, funnel, treemap, sunburst, box & whisker, histogram). */
export function readChartEx(xml: MNode, theme: DmlTheme): ChartResult | null {
  const approximated: string[] = [];
  const dataById = new Map(find(xml, 'data').map((d) => [d.attrs.id, d]));
  const series: ChartSeries[] = [];
  let kind: ChartKind | null = null;
  let cats: string[] = [];
  let levels: string[][] | undefined;
  for (const s of find(xml, 'series')) {
    const layout = s.attrs.layoutId ?? '';
    const k = EX_KIND[layout];
    if (!k) { approximated.push(`${layout} 계열`); continue; }
    if (layout === 'paretoLine') { kind = 'pareto'; continue; }
    if (layout === 'regionMap') approximated.push('지도 차트는 세로 막대로');
    kind = kind ?? k;
    const data = dataById.get(child(s, 'dataId')?.attrs.val ?? '') ?? find(xml, 'data')[0];
    const lvlPts = (dim: MNode | undefined) => kids(dim ? child(dim, 'lvl') : null, 'pt').map((p) => ({ i: Number(p.attrs.idx), v: textOf(p) }));
    const num = find(data ?? NULL, 'numDim').find((d) => (d.attrs.type ?? 'val') === 'val' || d.attrs.type === 'size');
    const str = find(data ?? NULL, 'strDim').find((d) => d.attrs.type === 'cat');
    const values: number[] = [];
    for (const p of lvlPts(num)) if (Number.isInteger(p.i) && p.i >= 0 && p.i < 10000) values[p.i] = Number(p.v) || 0;
    for (let i = 0; i < values.length; i++) values[i] = values[i] ?? 0;
    if (!cats.length && str) {
      const lv = kids(str, 'lvl').map((l) => kids(l, 'pt').map((p) => textOf(p)));
      cats = lv[0] ?? [];
      if (lv.length > 1) levels = lv.slice(1);
    }
    const name = find(child(s, 'tx') ?? NULL, 'v').map(textOf).join('') || `계열 ${series.length + 1}`;
    const color = colorIn(path(s, 'spPr', 'solidFill'), theme)?.hex;
    series.push({ name, values, ...(color ? { color } : {}) });
  }
  if (!kind || !series.length) return null;
  const n = Math.max(...series.map((s) => s.values.length));
  while (cats.length < n) cats.push(String(cats.length + 1));
  const titleNode = find(xml, 'title')[0] ?? NULL;
  const title = [...find(titleNode, 'v'), ...find(titleNode, 't')].map(textOf).join('') || undefined;
  const subtotals = find(xml, 'subtotals').flatMap((st) => kids(st, 'idx').map((i) => Number(i.attrs.val))).filter((v) => Number.isInteger(v));
  return {
    chart: { kind, categories: cats.slice(0, n), series, ...(title ? { title } : {}), legend: find(xml, 'legend').length > 0, gridlines: false, textColor: theme.colors.tx1 ?? theme.colors.dk1, ...(subtotals.length ? { subtotals } : {}), ...(levels ? { categoryLevels: levels } : {}) },
    approximated: [...new Set(approximated)],
  };
}

/** The deck's theme colours as the engine's custom colour scheme (`custom:Deck|dk1,lt1,dk2,lt2,accent1…6,hlink,folHlink`), for charts and table styles. */
export function deckScheme(theme: DmlTheme): string | undefined {
  const order = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
  const cols = order.map((k) => theme.colors[k]);
  return cols.every((c) => /^#[0-9a-f]{6}$/i.test(c ?? '')) ? `custom:Deck|${cols.join(',')}` : undefined;
}

/**
 * What an imported chart takes from its file to look as it does in PowerPoint: the deck's theme colours (the
 * accents its series and points use in turn) and the chart's text size (c:chartSpace/c:txPr, in points), in canvas
 * pixels at `pxPerPt`.
 */
export function chartLook(xml: MNode, theme: DmlTheme, pxPerPt: number): Pick<ChartData, 'scheme' | 'fontSize' | 'titleSize'> {
  const scheme = deckScheme(theme);
  const space = find(xml, 'chartSpace')[0] ?? xml;
  const sz = Number(path(child(space, 'txPr'), 'p', 'pPr', 'defRPr')?.attrs.sz ?? NaN);
  // The title's own size: its runs' (a:rPr) or its paragraph default (a:defRPr).
  const title = find(space, 'title')[0];
  const titleSz = Number([...find(title ?? { name: '', attrs: {}, children: [] }, 'rPr'), ...find(title ?? { name: '', attrs: {}, children: [] }, 'defRPr')].map((n) => n.attrs.sz).find(Boolean) ?? NaN);
  return {
    ...(scheme ? { scheme } : {}),
    ...(sz > 0 ? { fontSize: Math.round((sz / 100) * pxPerPt * 10) / 10 } : {}),
    ...(titleSz > 0 ? { titleSize: Math.round((titleSz / 100) * pxPerPt * 10) / 10 } : {}),
  };
}


/**
 * The outer chart border (c:chartSpace/c:spPr/a:ln, PowerPoint's 차트 영역 서식 › 테두리) as the chart object's outline,
 * in canvas pixels at `pxPerPt` (DeckCraft 1518d24a). A line set to 선 없음, or with no colour, is no border; a line
 * without a width is PowerPoint's 0.75 pt.
 */
export function chartBorder(xml: MNode, theme: DmlTheme, pxPerPt: number): { stroke?: string; strokeWidth?: number } {
  const space = find(xml, 'chartSpace')[0] ?? xml;
  const ln = path(space, 'spPr', 'ln');
  if (!ln || child(ln, 'noFill')) return {};
  const color = colorIn(child(ln, 'solidFill'), theme)?.hex ?? colorIn(path(ln, 'gradFill', 'gsLst', 'gs'), theme)?.hex;
  if (!color) return {};
  const emu = Number(ln.attrs.w ?? 9525);
  const pt = Number.isFinite(emu) && emu > 0 ? emu / 12700 : 0.75;
  return { stroke: color, strokeWidth: Math.max(0.5, Math.round(pt * pxPerPt * 10) / 10) };
}
