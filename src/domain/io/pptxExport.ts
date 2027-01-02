import PptxGenJS from 'pptxgenjs';
import { embedFontsPref, embedUsedFonts } from '../embeddedFonts';
import type { Background, HAlign, Library, ListStyle, Playlist, Presentation, SlideElement, TextDirection, TextRun, Theme } from '../types';
import { cellRuns, chartSvg, iconCatalog, layoutTable } from '../../engine';
import { histogramColumns, pptxPlan } from '../chartTypes';
import { lineRuns } from '../richText';
import { pptxVert } from '../textFormat';
import { sequence } from '../arrangement';
import { getMedia } from '../media';
import { pptxWeightedFont } from '../fonts';
import { pptxFontForTheme } from '../fontWeight';
import { containBox, isSvgBlob, svgForPptx, svgIntrinsicSize } from '../svgPicture';
import { blobToDataUrl, svgToPngBlob } from '../svgRaster';
import { qrDataUrl } from './qr';
import { stripChords } from '../lyrics';
import { pptxFont } from '../fonts';
import { CANVAS_W } from '../canvas';
import { fitTextElement } from '../textBoxLayout';
import { fitSlideText } from '../slideTextLayout';
import { textElementBounds } from '../textBox';
import { prepareAnnouncementSizing } from '../announcementSizing';
import { isFrontPresentation, isFrontSlide } from '../frontLayout';
import { resolveBackground } from '../autoBackground';
import { motionFlatColor } from '../motion';
import { writeShowPr } from './pptxShow';
import JSZip from 'jszip';
import { wholeFontFaces } from './pptxFonts';
import { bulletMedia, bulletPictureOf, bulletPlaceholder, patchBulletXml } from '../pictureBullet';
import { fillXml, lnXml, needsShapePatch, patchPictures, patchPptx, pictureColorFromFilter, pictureColorXml, type PicturePatch, type ShapePatch } from './shapeXml';
import { scene3dXml } from '../shape3d';
import { patchOleObjects, type OlePatch } from './oleObjects';
import { clipMime, mediaExtension, patchMediaClips, type MediaPatch } from './pptxMedia';
import { MAX_CONVERTED_AUDIO, flacAsWav, isFlac } from '../flac';

const W = 10;
const H = 7.5;
const PX = W / CANVAS_W; // inches per canvas pixel (4:3 slides, 10 × 7.5 in)

const hex = (c: string | undefined, d = 'FFFFFF') => /#?([0-9a-f]{6})/i.exec(c ?? '')?.[1] ?? d;
/**
 * The value axis' major gridlines as pptxgenjs writes them (c:majorGridlines/c:spPr/a:ln): off is 선 없음, and an
 * imported line keeps its colour, width (2 canvas px per point; a hairline is saved as ¼ pt) and preset dash, so a round
 * trip keeps them (DeckCraft bd94d004). pptxgenjs takes only solid, dash and dot: a preset it does not know is written
 * as the nearest of them and put back by `patchChartGridDash` when the file is written.
 */
export function gridLineOpts(ch: { gridlines?: boolean; gridline?: { color?: string; width?: number; dash?: string } }): { style: 'none' } | { color?: string; size?: number; style: 'solid' | 'dash' | 'dot' } | undefined {
  if (ch.gridlines === false) return { style: 'none' };
  const g = ch.gridline;
  if (!g) return undefined;
  const color = g.color && /#?[0-9a-f]{6}/i.test(g.color) ? hex(g.color) : undefined;
  const size = g.width !== undefined && Number.isFinite(g.width) ? Math.max(0.25, Math.round(g.width * 50) / 100) : undefined;
  return { ...(color ? { color } : {}), ...(size !== undefined ? { size } : {}), style: nativeGridDash(g.dash) };
}

/** The nearest dash pptxgenjs accepts for a DrawingML preset; `patchChartGridDash` then writes the preset itself. */
const nativeGridDash = (dash: string | undefined): 'solid' | 'dash' | 'dot' => (!dash || dash === 'solid' ? 'solid' : /^(sys)?dot$/i.test(dash) ? 'dot' : 'dash');

/**
 * Writes a gridline's own preset dash (a:prstDash) into the chart part pptxgenjs wrote with its nearest dash: in the
 * primary value axis' c:majorGridlines (the first c:valAx on the left, else the first with gridlines).
 */
export function patchChartGridDash(xml: string, dash: string): string {
  const axes = [...xml.matchAll(/<c:valAx>[\s\S]*?<\/c:valAx>/g)];
  const withGrid = axes.filter((m) => m[0].includes('<c:majorGridlines>'));
  const ax = withGrid.find((m) => /<c:axPos val="l"\/>/.test(m[0])) ?? withGrid[0];
  if (!ax || !/^[A-Za-z]+$/.test(dash)) return xml;
  const patched = ax[0].replace(/(<c:majorGridlines>[\s\S]*?<a:prstDash val=")[A-Za-z]+("\/>)/, `$1${dash}$2`);
  return xml.slice(0, ax.index) + patched + xml.slice(ax.index! + ax[0].length);
}
type Box = { x: number; y: number; w: number; h: number; rotate?: number };

/** What each export still has to put into the shapes' XML (outline cap / join / compound, gradients, 3-D…; see shapeXml). */
const shapePatches = new WeakMap<PptxGenJS, ShapePatch[]>();
/** Pictures whose colour changes (Grayscale, Recolor …) are written into their a:blip after PptxGenJS (shapeXml). */
/** 쇼 설정 written into presProps.xml (a single presentation's). */
const showPatches = new WeakMap<PptxGenJS, Pick<Presentation, 'loop' | 'showSetup'>>();
const picturePatches = new WeakMap<PptxGenJS, PicturePatch[]>();
let markerSeq = 0;
/** OLE objects of an export: their preview pictures are turned back into the original objects when the file is written (oleObjects.ts). */
const olePatches = new WeakMap<PptxGenJS, OlePatch[]>();
/** Audio and video of an export: named, marked as audio and given their playback (p:timing) when the file is written (pptxMedia.ts). */
const mediaPatches = new WeakMap<PptxGenJS, MediaPatch[]>();

/** An audio or video clip, embedded with its playback settings (자동 실행, 반복 재생, 되감기, 여러 슬라이드에서 재생, 전체 화면 재생, 볼륨). */
async function addMediaElement(pptx: PptxGenJS, s: PptxGenJS.Slide, el: SlideElement, box: Box): Promise<void> {
  const kind = el.kind as 'video' | 'audio';
  const blob = await getMedia(el.mediaId!);
  if (!blob) return;
  let bytes: Uint8Array = new Uint8Array(await blob.arrayBuffer());
  // An audio clip in a video container (.mp4, .webm…) is written as sound, not as a movie (DeckCraft d01e5a1c).
  let mime = clipMime(blob.type, kind);
  // PowerPoint can't play embedded FLAC: a sound clip goes in as PCM WAV (DeckCraft fb0f0ab0).
  if (kind === 'audio') {
    const wav = exportAudioBytes(pptx, el.mediaId!, bytes, mime, el.name);
    if (wav !== bytes) { bytes = wav; mime = 'audio/wav'; }
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const data = `data:${mime};base64,${btoa(bin)}`;
  const marker = `lcm-${++markerSeq}`;
  // An audio clip's own picture goes back as its icon (pptxgenjs stores the cover as a PNG, so only a PNG — or an SVG
  // drawn to one — is passed); one without a picture gets LightCast's speaker rather than pptxgenjs's grey play button.
  const icon = kind === 'audio' ? (el.audioPicture ? await dataUrl(el.audioPicture) : await speakerCover()) : null;
  const cover = icon?.startsWith('data:image/png;base64,') ? { cover: icon } : {};
  s.addMedia({ x: box.x, y: box.y, w: box.w, h: box.h, type: kind, data, extn: mediaExtension(mime, kind), objectName: marker, ...cover } as PptxGenJS.MediaProps);
  const list = mediaPatches.get(pptx) ?? [];
  list.push({ marker, kind, name: el.name, playback: el.playback });
  mediaPatches.set(pptx, list);
}
/** The speaker LightCast draws on an audio object without a picture, as the PNG cover PowerPoint shows (browser only; null elsewhere). */
const SPEAKER_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="192" height="192"><circle cx="24" cy="24" r="22" fill="#000" fill-opacity=".45" stroke="#fff" stroke-width="2"/><path d="M12 19h7l9-8v26l-9-8h-7z" fill="#fff"/><path d="M32 17c3 3 3 11 0 14M35 13c5 5 5 17 0 22" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/></svg>';
let speakerPng: Promise<string | null> | null = null;
function speakerCover(): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return Promise.resolve(null);
  speakerPng ??= svgToPngBlob(SPEAKER_SVG, 192, 192).then(blobToDataUrl).catch(() => null);
  return speakerPng;
}
/** The FLAC clips of an export already turned into WAV (by media id; null: kept as FLAC), and the bytes the WAV copies may still take. */
const audioConversions = new WeakMap<PptxGenJS, { remaining: number; done: Map<string, Uint8Array | null> }>();
/**
 * The bytes a sound clip is written with: FLAC as its PCM WAV copy (DeckCraft fb0f0ab0, fd2f5e6b), within one
 * 64 MiB budget for the whole export — a clip past it keeps its FLAC bytes, so a deck with a lot of audio still
 * saves. Each clip is converted once, however many slides use it. Malformed FLAC stops the export (5d83e66e);
 * an empty clip is written as it is.
 */
export function exportAudioBytes(pptx: PptxGenJS, mediaId: string, bytes: Uint8Array, mime: string, name?: string): Uint8Array {
  if (!bytes.length || !isFlac(bytes, mime)) return bytes;
  let state = audioConversions.get(pptx);
  if (!state) audioConversions.set(pptx, (state = { remaining: MAX_CONVERTED_AUDIO, done: new Map() }));
  if (state.done.has(mediaId)) return state.done.get(mediaId) ?? bytes;
  let wav: Uint8Array | null;
  try {
    wav = flacAsWav(bytes, state.remaining);
  } catch (e) {
    throw new Error(`FLAC 오디오${name ? ` “${name}”` : ''}을(를) WAV로 바꾸지 못했습니다: ${(e as Error).message}`);
  }
  if (wav) state.remaining -= wav.length;
  state.done.set(mediaId, wav);
  return wav ?? bytes;
}

/** The picture bullets of an export (data URLs), by the index their placeholder character carries. */
const bulletPictures = new WeakMap<PptxGenJS, string[]>();
function registerBulletPicture(pptx: PptxGenJS, dataUrl: string): number {
  const list = bulletPictures.get(pptx) ?? [];
  let i = list.indexOf(dataUrl);
  if (i < 0) { i = list.push(dataUrl) - 1; bulletPictures.set(pptx, list); }
  return i;
}

/** A picture fill's bytes and file type, from the data URL the media store gives. */
function blipOf(data: string | null): { ext: string; data: Uint8Array } | null {
  const m = /^data:image\/([a-z+.-]+);base64,(.*)$/is.exec(data ?? '');
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const ext = m[1].toLowerCase().replace('svg+xml', 'svg');
  return { ext, data: bytes };
}

/** A preset shape as PowerPoint's own (same OOXML preset name and adjust values), with its text. */
async function addShapeElement(pptx: PptxGenJS, s: PptxGenJS.Slide, el: SlideElement, box: Box) {
  const name = (el.shape ?? (el.ellipse ? 'ellipse' : el.radius ? 'roundRect' : 'rect')) as PptxGenJS.SHAPE_NAME;
  const transparent = !el.fill || el.fill === 'transparent' || /rgba\([^)]*,\s*0\)/.test(el.fill);
  const alpha = /rgba\([^)]*,\s*([\d.]+)\)/.exec(el.fill ?? '')?.[1];
  const opts: PptxGenJS.ShapeProps = {
    ...box,
    fill: transparent ? { type: 'none' } : { color: hex(el.gradient?.[0] ?? el.fill), transparency: alpha ? Math.round((1 - Number(alpha)) * 100) : undefined },
    line: el.stroke ? { color: hex(el.stroke), width: (el.strokeWidth ?? 4) * 0.5, dashType: el.dash === 'dash' ? 'dash' : el.dash === 'dot' ? 'sysDot' : el.dash === 'dashDot' ? 'dashDot' : 'solid', beginArrowType: el.arrowStart ? 'triangle' : undefined, endArrowType: el.arrowEnd ? 'triangle' : undefined } : undefined,
    flipH: el.flipH, flipV: el.flipV,
    rectRadius: !el.shape && el.radius ? Math.min(0.5, (el.radius * PX) / Math.min(box.w, box.h)) : undefined,
    shadow: el.dropShadow ? { type: 'outer', blur: 6, offset: 3, angle: 90, color: '000000', opacity: 0.45 } : undefined,
  };
  if (needsShapePatch(el)) {
    const marker = `lcs-${++markerSeq}`;
    (opts as { objectName?: string }).objectName = marker;
    const pic = el.fillImage ? blipOf(await dataUrl(el.fillImage)) : null;
    const blip = pic ? { id: `rIdLc${markerSeq}`, ...pic } : undefined;
    const list = shapePatches.get(pptx) ?? [];
    list.push({ marker, name: el.name, fill: fillXml(el, blip?.id), ln: lnXml(el), sp3d: scene3dXml(el), blip });
    shapePatches.set(pptx, list);
  }
  const shapeFace = weightedFace(el.fontFamily ?? 'Malgun Gothic', el);
  if (el.text) s.addText(el.text, { ...opts, shape: name, fontSize: (el.fontSize ?? 40) * 0.5, color: hex(el.color), bold: shapeFace.bold, italic: el.italic, align: pptxAlign(el.align) ?? 'center', valign: el.vAlign === 'top' ? 'top' : el.vAlign === 'bottom' ? 'bottom' : 'middle', fontFace: el.fontFamily || el.weight !== undefined ? shapeFace.face : undefined });
  else s.addShape(name, opts);
}

function addTableElement(s: PptxGenJS.Slide, el: SlideElement, box: Box) {
  const t = el.table!;
  const cells = layoutTable(t, el.w, el.h, t.scheme);
  const look = new Map(cells.map((c) => [`${c.r}:${c.c}`, c]));
  const rows: PptxGenJS.TableRow[] = t.rows.map((row, r) => row.flatMap((cell, c) => {
    if (cell.hMerge || cell.vMerge) return [];
    const l = look.get(`${r}:${c}`);
    // A cell that mixes formatting goes as its runs (bold words, a coloured word, another size).
    const own = cellRuns(cell);
    const text: string | PptxGenJS.TextProps[] = own
      ? own.flatMap((line, li) => line.map((r, ri): PptxGenJS.TextProps => ({ text: r.text.replace(/\v/g, '\n'), options: { bold: r.bold ?? l?.bold, italic: r.italic, underline: r.underline ? { style: 'sng' } : undefined, strike: r.strike ? 'sngStrike' : undefined, color: r.color ? hex(r.color) : undefined, fontSize: r.fontSize ? r.fontSize * 0.5 : undefined, breakLine: ri === line.length - 1 && li < own.length - 1 } })))
      : cell.text;
    return [{ text, options: { colspan: cell.span && cell.span > 1 ? cell.span : undefined, rowspan: cell.rowSpan && cell.rowSpan > 1 ? cell.rowSpan : undefined, fill: l?.fill ? { color: hex(l.fill) } : undefined, color: hex(l?.color ?? el.color), bold: l?.bold, align: (cell.align as 'left') ?? 'left', valign: 'middle' as const, border: l?.border ? { type: 'solid' as const, pt: l.borderWidth * 0.5, color: hex(l.border) } : undefined } }];
  }));
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0) || 1;
  s.addTable(rows, { x: box.x, y: box.y, w: box.w, colW: t.cols.map((c) => (c / sum(t.cols)) * box.w), rowH: t.heights.map((h) => (h / sum(t.heights)) * box.h), fontSize: (el.fontSize ?? 32) * 0.5, fontFace: el.fontFamily ? pptxFont(el.fontFamily) : undefined });
}

/** A chart goes as a native PowerPoint chart (an editable one of the same or a close type) or, for the Office 2016
 *  types PptxGenJS cannot write, as a picture of what is drawn on screen; `pptxPlan` says which. */
/** A chart whose gridline dash pptxgenjs cannot say: its part, written with the nearest dash, gets the preset on write. */
interface ChartDashPatch { file: string; dash: string }
const chartDashPatches = new WeakMap<PptxGenJS, ChartDashPatch[]>();

function addChartElement(pptx: PptxGenJS, s: PptxGenJS.Slide, el: SlideElement, box: Box) {
  // pptxgenjs keeps the slide's chart parts in `_relsChart`; the one a call adds is the chart just written.
  const rels = (s as unknown as { _relsChart?: { fileName?: string }[] })._relsChart;
  const before = rels?.length ?? 0;
  addChartParts(pptx, s, el, box);
  const dash = el.chart?.gridlines !== false ? el.chart?.gridline?.dash : undefined;
  const file = rels && rels.length > before ? rels[rels.length - 1].fileName : undefined;
  if (dash && dash !== nativeGridDash(dash) && file) chartDashPatches.set(pptx, [...(chartDashPatches.get(pptx) ?? []), { file: `ppt/charts/${file}`, dash }]);
}

function addChartParts(pptx: PptxGenJS, s: PptxGenJS.Slide, el: SlideElement, box: Box) {
  const ch = el.chart!;
  const plan = pptxPlan(ch.kind);
  const text = hex(ch.textColor ?? el.color);
  if (plan.mode === 'picture') {
    const svg = chartSvg({ ...ch, textColor: ch.textColor ?? el.color ?? '#ffffff' }, Math.round(el.w), Math.round(el.h), undefined, el.fontFamily);
    if (svg) s.addImage({ ...box, data: `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}` });
    return;
  }
  const CT = pptx.ChartType;
  const common = {
    ...box, showLegend: ch.legend !== false, legendPos: 'b' as const, showTitle: !!ch.title, title: ch.title || undefined, showValue: !!ch.dataLabels,
    titleColor: text, legendColor: text, catAxisLabelColor: text, valAxisLabelColor: text, dataLabelColor: text,
    valGridLine: gridLineOpts(ch),
    ...(ch.palette ? { chartColors: paletteColors(ch.palette, ch.series.length) } : {}),
    // The chart area's border (c:chartSpace/c:spPr/a:ln), as it was read (DeckCraft 1518d24a).
    ...(el.stroke && el.stroke !== 'transparent' ? { chartArea: { border: { color: hex(el.stroke), pt: (el.strokeWidth ?? 1.5) * 0.5 }, roundedCorners: false } } : {}),
  };
  const rows = Math.max(ch.categories.length, ...ch.series.map((sr) => sr.values.length));
  const labels = Array.from({ length: rows }, (_, i) => ch.categories[i] ?? '');
  const series = ch.series.map((sr) => ({ name: sr.name, labels, values: labels.map((_, i) => sr.values[i] ?? 0) }));
  const first = ch.series.slice(0, 1).map((sr) => ({ name: sr.name, labels, values: labels.map((_, i) => sr.values[i] ?? 0) }));
  switch (ch.kind) {
    case 'column': case 'bar':
      return void s.addChart(CT.bar, series, { ...common, barDir: ch.kind === 'bar' ? 'bar' : 'col', barGrouping: 'clustered' });
    case 'columnStacked': case 'barStacked': case 'columnPercent': case 'barPercent':
      return void s.addChart(CT.bar, series, { ...common, barDir: ch.kind.startsWith('bar') ? 'bar' : 'col', barGrouping: ch.kind.endsWith('Percent') ? 'percentStacked' : 'stacked' });
    case 'line': case 'lineMarkers':
      return void s.addChart(CT.line, series, { ...common, lineDataSymbol: ch.kind === 'line' ? 'none' : 'circle' });
    case 'lineStacked': {
      const run = labels.map(() => 0);
      return void s.addChart(CT.line, series.map((sr) => ({ ...sr, values: sr.values.map((v, i) => Math.round((run[i] += v) * 1e9) / 1e9) })), { ...common, lineDataSymbol: 'circle' });
    }
    case 'area': case 'areaStacked':
      return void s.addChart(CT.area, series, { ...common, barGrouping: ch.kind === 'areaStacked' ? 'stacked' : 'standard' });
    case 'pie': case 'doughnut': {
      // Slices with their own colours (c:dPt) keep them; the others take the palette's.
      const own = ch.series[0]?.pointColors;
      const chartColors = own?.some(Boolean) ? paletteColors(ch.palette ?? 'colorful', rows).map((d, i) => hex(own[i] ?? undefined, d)) : undefined;
      return void s.addChart(ch.kind === 'pie' ? CT.pie : CT.doughnut, first, { ...common, ...(chartColors ? { chartColors } : {}) });
    }
    case 'radar': case 'radarFilled':
      return void s.addChart(CT.radar, series, { ...common, radarStyle: ch.kind === 'radarFilled' ? 'filled' : 'marker' });
    case 'scatter': {
      // PptxGenJS wants the x values as the first series.
      const xs = labels.map((_, i) => ch.series[0]?.xValues?.[i] ?? i + 1);
      return void s.addChart(CT.scatter, [{ name: 'X', values: xs }, ...ch.series.map((sr) => ({ name: sr.name, values: labels.map((_, i) => sr.values[i] ?? 0) }))], { ...common, lineSize: 0 });
    }
    case 'bubble': {
      const xs = labels.map((_, i) => ch.series[0]?.xValues?.[i] ?? i + 1);
      return void s.addChart(CT.bubble, [{ name: 'X', values: xs }, ...ch.series.flatMap((sr) => [{ name: sr.name, values: labels.map((_, i) => sr.values[i] ?? 0), sizes: labels.map((_, i) => sr.sizes?.[i] ?? 10) }])], common);
    }
    case 'histogram': {
      // The bins' counts as touching columns: PowerPoint's own histogram is a chartEx part.
      const h = histogramColumns(ch);
      return void s.addChart(CT.bar, [{ name: ch.series[0]?.name ?? '', labels: h.labels, values: h.counts }], { ...common, barDir: 'col', barGapWidthPct: 0, showLegend: false });
    }
    case 'pareto': {
      const h = histogramColumns(ch);
      const colors = paletteColors(ch.palette ?? 'colorful', 2);
      return addMulti(s,
        [{ type: CT.bar, data: [{ name: ch.series[0]?.name ?? '', labels: h.labels, values: h.counts }], options: { chartColors: [colors[0]], barGapWidthPct: 10 } },
          { type: CT.line, data: [{ name: '누적 %', labels: h.labels, values: h.cumulative }], options: { chartColors: [colors[1]], secondaryValAxis: true, secondaryCatAxis: true, lineDataSymbol: 'circle' } }],
        { ...common, valAxes: [{ showValAxisTitle: false }, { showValAxisTitle: false, valAxisMinVal: 0, valAxisMaxVal: 100, valGridLine: { style: 'none' } }], catAxes: [{ catAxisLabelColor: text }, { catAxisHidden: true }] },
      );
    }
    case 'combo': {
      const bars = ch.series.filter((sr) => (sr.kind ?? 'column') === 'column' || sr.kind === 'area');
      const lines = ch.series.filter((sr) => sr.kind === 'line' || sr.kind === 'lineMarkers');
      const pack = (list: typeof ch.series) => list.map((sr) => ({ name: sr.name, labels, values: labels.map((_, i) => sr.values[i] ?? 0) }));
      const secondary = lines.some((sr) => sr.secondaryAxis);
      const parts: PptxGenJS.IChartMulti[] = [];
      if (bars.length) parts.push({ type: CT.bar, data: pack(bars), options: { chartColors: paletteColors(ch.palette ?? 'colorful', ch.series.length).slice(0, bars.length) } });
      if (lines.length) parts.push({ type: CT.line, data: pack(lines), options: { chartColors: paletteColors(ch.palette ?? 'colorful', ch.series.length).slice(bars.length, bars.length + lines.length), lineDataSymbol: 'circle', ...(secondary ? { secondaryValAxis: true, secondaryCatAxis: true } : {}) } });
      return addMulti(s, parts, secondary
        ? { ...common, valAxes: [{ showValAxisTitle: false }, { showValAxisTitle: false, valGridLine: { style: 'none' } }], catAxes: [{ catAxisLabelColor: text }, { catAxisHidden: true }] }
        : common);
    }
    default:
      return;
  }
}

/** A multi-type chart: PptxGenJS reads the chart options from the second argument (its typings say otherwise). */
function addMulti(s: PptxGenJS.Slide, parts: PptxGenJS.IChartMulti[], opts: PptxGenJS.IChartOpts) {
  s.addChart(parts, opts as unknown as unknown[]);
}

/** The hex colours of a chart palette (the theme accents are PowerPoint's own on import; these match the screen's default theme). */
function paletteColors(palette: string, n: number): string[] {
  const accents = ['2E9E66', 'FDE718', '1F8A52', '8CC63F', '4F9D9D', 'B7B7B7'];
  const mono = /^monochrome([1-6])$/.exec(palette);
  const mix = (hex6: string, t: number) => [0, 2, 4].map((i) => Math.round(parseInt(hex6.slice(i, i + 2), 16) * (1 - t) + 255 * t).toString(16).padStart(2, '0')).join('').toUpperCase();
  return Array.from({ length: Math.max(1, n) }, (_, i) => (mono ? mix(accents[Number(mono[1]) - 1], Math.min(0.75, i * 0.18)) : accents[i % 6]));
}

/** Icons and ink go to PowerPoint as SVG pictures (what they are drawn with on screen). */
function svgOf(el: SlideElement): string | null {
  if (el.kind === 'ink' && el.path) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${el.pathW ?? el.w} ${el.pathH ?? el.h}" preserveAspectRatio="none"><path d="${el.path}" fill="none" stroke="${el.stroke ?? '#ff3b30'}" stroke-width="${el.strokeWidth ?? 6}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="${el.opacity ?? 1}"/></svg>`;
  if (el.kind === 'icon') {
    const icon = iconCatalog().find((i) => i.name === el.icon);
    if (!icon) return null;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${el.stroke ?? el.color ?? '#ffffff'}" stroke-width="${el.strokeWidth ?? icon.stroke}" stroke-linecap="round" stroke-linejoin="round">${icon.d.map((d) => `<path d="${d}"/>`).join('')}</svg>`;
  }
  return null;
}

function firstColor(b: Background | undefined | null): string {
  if (!b) return '000000';
  if (b.kind === 'color') return b.value.replace('#', '').slice(0, 6);
  if (b.kind === 'gradient') return (/#([0-9a-f]{6})/i.exec(b.value)?.[1] ?? '000000');
  if (b.kind === 'motion') return motionFlatColor(b).replace('#', '');
  return '000000';
}

/** pptxgenjs writes left / center / right / justify only: 균등 분할 and 양쪽 맞춤 (낮음) leave as 양쪽 맞춤. */
const pptxAlign = (a: HAlign | undefined): 'left' | 'center' | 'right' | 'justify' | undefined => (a === 'distributed' || a === 'justLow' ? 'justify' : a);

/** 취소선, 문자 간격, 강조 색, 글머리 기호 / 번호, 들여쓰기, 세로 쓰기 — in PowerPoint's terms. */
function textOptions(f: { strike?: boolean; letterSpacing?: number; highlight?: string; list?: ListStyle; bulletPicture?: string; indent?: number; vertical?: boolean; direction?: TextDirection }, pptx?: PptxGenJS) {
  // 그림 글머리 기호: a placeholder character now, rewritten to a:buBlip once the file is written (bulletXml in patchOnWrite).
  const pic = pptx ? bulletPictureOf(f) : undefined;
  const picCode = pic ? bulletPlaceholder(registerBulletPicture(pptx!, pic)) : undefined;
  const numbered = f.list === 'number' || f.list === 'number-paren' || f.list === 'roman' || f.list === 'alpha' || f.list === 'hangul' || f.list === 'roman-lower' || f.list === 'alpha-lower' || f.list === 'alpha-lower-paren';
  const numberType = ({ 'number-paren': 'arabicParenR', roman: 'romanUcPeriod', alpha: 'alphaUcPeriod', 'roman-lower': 'romanLcPeriod', 'alpha-lower': 'alphaLcPeriod', 'alpha-lower-paren': 'alphaLcParenR' } as const)[f.list as 'roman'] ?? 'arabicPeriod';
  return {
    strike: f.strike ? ('sngStrike' as const) : undefined,
    charSpacing: f.letterSpacing ? f.letterSpacing * 0.5 : undefined,
    highlight: f.highlight?.replace('#', ''),
    bullet: f.list ? (picCode ? { characterCode: picCode } : numbered ? { type: 'number' as const, style: numberType } : { characterCode: { circle: '25CB', square: '25A0', check: '2713', arrow: '27A2', box: '25A1', diamond: '25C6', dash: '2013', star: '2605' }[f.list as 'circle'] ?? '2022' }) : undefined,
    indentLevel: f.indent || undefined,
    vert: pptxVert(f) as 'eaVert' | 'vert' | 'vert270' | 'wordArtVert' | undefined,
  };
}

/** The source of an SVG picture in the media store (null: not an SVG). */
async function svgSource(mediaId: string): Promise<string | null> {
  const blob = await getMedia(mediaId);
  return blob && isSvgBlob(blob) ? blob.text() : null;
}

/** A picture as a data URL. An SVG (for fills and backgrounds, which PowerPoint reads as bitmaps) is drawn to a sharp PNG first. */
async function dataUrl(mediaId: string): Promise<string | null> {
  let blob = await getMedia(mediaId);
  if (!blob) return null;
  if (isSvgBlob(blob)) {
    try {
      const svg = await blob.text();
      const own = svgIntrinsicSize(svg) ?? { w: 1600, h: 1200 };
      const k = 1600 / Math.max(own.w, own.h);
      blob = await svgToPngBlob(svg, Math.round(own.w * k), Math.round(own.h * k));
    } catch { /* keep the SVG as it is */ }
  }
  const file = blob;
  return new Promise((res) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => res(null);
    r.readAsDataURL(file);
  });
}

async function urlData(url: string): Promise<string | null> {
  try {
    const blob = await (await fetch(new URL(url, location.origin))).blob();
    return await new Promise((res) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => res(null);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * A text's PowerPoint font and bold flag: with a weight (Light … Black) the family gets its weight
 * name ("Noto Sans KR Light") and bold is the nearest bold / regular; without one it is the plain family and Bold as set.
 */
function weightedFace(family: string, own: { bold?: boolean; weight?: number }, inherited?: { bold?: boolean; weight?: number }): { face: string; bold: boolean | undefined } {
  if (own.weight === undefined && inherited?.weight === undefined) return { face: pptxFont(family), bold: own.bold ?? inherited?.bold };
  return pptxWeightedFont(family, own, inherited);
}
const fontFace = (t: Theme) => pptxFont(t.fontFamily);

/*
 * A run's typeface per script (a:latin 영어 글꼴, a:ea 한글 글꼴, a:cs): PptxGenJS writes one name into all three, so a
 * run with its own East Asian or complex-script typeface gets the three names joined by SCRIPT_SEP, and the written
 * slides are split back into a:latin / a:ea / a:cs (splitScriptFaces).
 */
const SCRIPT_SEP = '\u2063';
const scriptFaced = new WeakSet<PptxGenJS>();
function scriptFace(pptx: PptxGenJS, latin: string, r: Pick<TextRun, 'fontFamilyEa' | 'fontFamilyCs'>): string {
  if (!r.fontFamilyEa && !r.fontFamilyCs) return latin;
  scriptFaced.add(pptx);
  return [latin, r.fontFamilyEa ? pptxFont(r.fontFamilyEa) : latin, r.fontFamilyCs ? pptxFont(r.fontFamilyCs) : latin].join(SCRIPT_SEP);
}
/** A written slide's joined typefaces (scriptFace) split into a:latin, a:ea and a:cs; anywhere else the Latin one. */
export function splitScriptFaces(xml: string): string {
  if (!xml.includes(SCRIPT_SEP)) return xml;
  return xml
    .replace(/<a:(latin|ea|cs)( [^>]*?)?typeface="([^"]*)"/g, (m, tag: string, pre: string | undefined, face: string) => {
      if (!face.includes(SCRIPT_SEP)) return m;
      const parts = face.split(SCRIPT_SEP);
      return `<a:${tag}${pre ?? ' '}typeface="${parts[tag === 'ea' ? 1 : tag === 'cs' ? 2 : 0] ?? parts[0]}"`;
    })
    .replace(new RegExp(`${SCRIPT_SEP}[^"<]*`, 'g'), '');
}
/** A paragraph's bold flag, and its font when its weight (Light …) differs from the box's: PowerPoint picks weights by family name. */
function paragraphFace(p: { bold?: boolean; weight?: number }, el: { bold?: boolean; weight?: number }, family: string, box: { face: string }): { bold: boolean | undefined; fontFace?: string } {
  if (p.weight === undefined) return { bold: p.bold ?? el.bold };
  const f = weightedFace(family, p, el);
  return { bold: f.bold, ...(f.face !== box.face ? { fontFace: f.face } : {}) };
}

/*
 * What keeps the exported slides looking like the screen:
 * - No inner margin: a LightCast box is already the text area (importing a PowerPoint deck takes
 *   its margins off), so PowerPoint's default 0.1" / 0.05" would make lines wrap sooner and spill.
 * - Line spacing as exact points (font size × the screen's line height): PowerPoint's "multiple"
 *   counts in the font's own line height, which differs by font (and by the Korean fallback font).
 * - Korean text marked Korean, as in the church decks, so PowerPoint picks its Korean font for it.
 */
const NO_MARGIN = 0;
const HANGUL = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/;
const langOf = (text: string) => (HANGUL.test(text) ? 'ko-KR' : undefined);
/** Points between lines for text of `sizePx` canvas pixels at line height `lineHeight` (×font size). */
const linePts = (sizePx: number, lineHeight: number) => Math.round(sizePx * 0.5 * lineHeight * 10) / 10;
const stripBold = (s: string) => stripChords(s.replace(/\*\*/g, ''));

/** An image that stands for an OLE object: the preview picture goes in marked, so the file writer can swap in the original object. */
async function oleExport(pptx: PptxGenJS, s: PptxGenJS.Slide, el: SlideElement, box: Box): Promise<boolean> {
  try {
    const part = await getMedia(el.ole!.partId);
    const data = await dataUrl(el.mediaId!);
    if (!part || !data) return false;
    const marker = `lcole-${++markerSeq}`;
    s.addImage({ ...box, data, objectName: marker });
    const list = olePatches.get(pptx) ?? [];
    list.push({ marker, ole: el.ole!, data: new Uint8Array(await part.arrayBuffer()) });
    olePatches.set(pptx, list);
    return true;
  } catch { return false; }
}

async function addPresentation(pptx: PptxGenJS, lib: Library, p: Presentation) {
  p = prepareAnnouncementSizing(p);
  const baseTheme = lib.themes.find((t) => t.id === p.themeId) ?? lib.themes[0];
  for (const { slide } of sequence(p)) {
    if (slide.disabled) continue;
    const original: Theme = slide.style ? { ...baseTheme, ...slide.style } : baseTheme;
    const fixed = isFrontPresentation(p) || isFrontSlide(slide);
    const layout = fitSlideText(fixed ? { ...slide, preserveTextLayout: true } : slide, original);
    const theme = { ...original, fontSize: layout.fontSize };
    const s = pptx.addSlide();
    const bg = resolveBackground(slide, p);
    if (bg?.kind === 'image') {
      const data = await urlData(bg.url);
      s.background = data ? { data } : { color: 'FFFFFF' };
    } else if (bg?.kind === 'media' && bg.mediaType === 'image') {
      const data = await dataUrl(bg.mediaId);
      if (data) s.background = { data };
      else s.background = { color: '000000' };
    } else {
      s.background = { color: firstColor(bg) };
    }
    const color = theme.color.replace('#', '');
    const valign = theme.vAlign === 'middle' ? 'middle' : theme.vAlign;
    const runs: PptxGenJS.TextProps[] = [];
    // Theme weight (Light … Black): the family gets its weight name where PowerPoint has such a font; otherwise Bold from 700 as before.
    const lyricFace = pptxFontForTheme(fontFace(theme), theme.fontWeight);
    const plainFace = lyricFace.face !== fontFace(theme) ? { fontFace: fontFace(theme) } : {};
    if (slide.title) runs.push({ text: slide.title, options: { ...plainFace, bold: true, fontSize: theme.fontSize * 0.72 * 0.5, lineSpacing: linePts(theme.fontSize * 0.72, theme.lineHeight), breakLine: true } });
    for (const line of slide.text.split('\n')) {
      runs.push({ text: stripBold(line), options: { bold: /^\*\*.*\*\*$/.test(line) || lyricFace.bold, lineSpacing: linePts(theme.fontSize, theme.lineHeight), breakLine: true } });
    }
    if (slide.subtext) {
      const sub = theme.fontSize * (theme.subScale ?? 0.62);
      for (const line of slide.subtext.split('\n')) {
        runs.push({ text: line, options: { ...plainFace, fontSize: sub * 0.5, color: (theme.subColor ?? theme.color).replace('#', ''), lineSpacing: linePts(sub, theme.lineHeight), breakLine: true } });
      }
    }
    // A trailing paragraph would put an empty line below the lyrics and shift the
    // visible words above the middle of an otherwise centered PowerPoint box.
    if (p.lyricsCentered && slide.group !== 'Title' && runs.length) runs[runs.length - 1].options = { ...runs[runs.length - 1].options, breakLine: false };
    s.addText(runs, {
      x: layout.box.x * PX, y: layout.box.y * PX, w: layout.box.w * PX, h: layout.box.h * PX,
      fontFace: lyricFace.face, fontSize: theme.fontSize * 0.5, color, italic: theme.italic, underline: theme.underline ? { style: 'sng' } : undefined,
      ...textOptions(theme, pptx),
      margin: NO_MARGIN, lang: langOf(`${slide.title ?? ''}${slide.text}${slide.subtext ?? ''}`),
      align: pptxAlign(theme.align), valign,
      shadow: theme.shadow ? { type: 'outer', blur: 6, offset: 2, angle: 45, color: '000000', opacity: 0.6 } : undefined,
      fit: undefined,
    });
    for (const original of slide.elements ?? []) {
      if (original.hidden) continue;
      const el = fixed ? original : fitTextElement(original, textElementBounds(original, slide.elements));
      const box = { x: el.x * PX, y: el.y * PX, w: el.w * PX, h: el.h * PX, rotate: el.rotation };
      if (el.kind === 'text' && el.text) {
        // Empty Front paragraphs also carry a source font size (and therefore spacer height).
        // The screen's line height for this box (as elementTextStyle draws it). A paragraph's last
        // line break shows no extra line on screen, so it adds none here either.
        const lh = el.lineHeight ?? (el.paragraphs ? 1.2 : 1.25);
        // 줄 간격 고정 / 최소 are points already: spcPts for 고정, a multiple of the size at least that tall for 최소.
        const exactPts = (size: number) => (el.lineExact ? Math.round(Math.max(el.lineExact.px * 0.5, el.lineExact.mode === 'min' ? linePts(size, 1.2) : 0) * 10) / 10 : linePts(size, lh));
        // Characters formatted on their own (size, bold, italic, underline, colour) keep it.
        const elFamily = el.fontFamily ?? baseTheme.fontFamily;
        const boxFace = weightedFace(elFamily, el);
        const runs = lineRuns(el);
        const richLines = runs.some(Boolean) || el.text.includes('\u000b') ? (el.paragraphs?.map((x) => x.text) ?? el.text.split('\n')) : null;
        const rich: PptxGenJS.TextProps[] | null = richLines && richLines.flatMap((line, i) => {
          const parts = runs[i] ?? [{ text: line || ' ' }];
          return parts.flatMap((r, k) => { const rf = weightedFace(r.fontFamily ?? elFamily, r, el); return r.text.split('\u000b').map((piece, j) => ({ text: piece, options: { ...(j > 0 ? { softBreakBefore: true } : {}), ...(r.link ? { hyperlink: { url: r.link } } : {}), fontSize: (r.fontSize ?? el.paragraphs?.[i]?.fontSize ?? el.fontSize ?? 64) * 0.5, bold: rf.bold, italic: r.italic ?? el.italic, underline: r.underline ? { style: 'sng' as const } : undefined, color: (r.color ?? el.color ?? '#ffffff').replace('#', ''), fontFace: r.fontFamily || rf.face !== boxFace.face || r.fontFamilyEa || r.fontFamilyCs ? scriptFace(pptx, rf.face, r) : undefined, highlight: r.highlight?.replace('#', ''), strike: r.strike ? ('sngStrike' as const) : undefined, superscript: r.baseline === 'super' || undefined, subscript: r.baseline === 'sub' || undefined, breakLine: k === parts.length - 1 && i < richLines.length - 1 && j === r.text.split('\u000b').length - 1 } })); });
        });
        const content = rich ?? (el.paragraphs?.length ? el.paragraphs.map((p, i) => ({ text: fixed ? p.text.replace(/\n$/, '').split('\n').map((line) => line || '\u00a0').join('\n') : p.text, options: { fontSize: (p.fontSize ?? el.fontSize ?? 64) * 0.5, lineSpacing: exactPts(p.fontSize ?? el.fontSize ?? 64), ...paragraphFace(p, el, elFamily, boxFace), italic: p.italic ?? el.italic, color: (p.color ?? el.color ?? '#ffffff').replace('#', ''), align: pptxAlign(p.align ?? el.align), breakLine: i < el.paragraphs!.length - 1 } })) : el.text);
        s.addText(content, { ...box, fontFace: boxFace.face, lineSpacing: el.paragraphs?.length ? undefined : exactPts(el.fontSize ?? 64), margin: NO_MARGIN, lang: langOf(el.text), fontSize: (el.fontSize ?? 64) * 0.5, color: (el.color ?? '#ffffff').replace('#', ''), bold: boxFace.bold, italic: el.italic, underline: el.underline ? { style: 'sng' } : undefined, ...textOptions(el, pptx), align: pptxAlign(el.align) ?? 'center', valign: el.vAlign === 'top' ? 'top' : el.vAlign === 'bottom' ? 'bottom' : 'middle', fit: el.autoFit === 'resize' ? 'resize' : el.autoFit === 'shrink' ? 'shrink' : undefined, ...(el.wrap === false ? { wrap: false } : {}) });
      } else if (el.kind === 'image' && el.mediaId && el.ole && (await oleExport(pptx, s, el, box))) {
        // kept as the original OLE object (oleObjects.ts)
      } else if (el.kind === 'image' && el.mediaId) {
        const svg = await svgSource(el.mediaId);
        if (svg) {
          // An SVG goes in as PowerPoint's own SVG picture: the PNG fallback blip plus the svgBlip extension (pptxgenjs writes both).
          const size = svgIntrinsicSize(svg);
          const at = el.fit === 'fill' || el.fit === 'cover' || !size ? box : { ...box, ...containBox(box, size) };
          s.addImage({ ...at, ...(el.fit === 'cover' ? { sizing: { type: 'cover' as const, w: at.w, h: at.h } } : {}), data: `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgForPptx(svg, at.w, at.h))))}` });
        } else {
          const data = await dataUrl(el.mediaId);
          // The picture's own colour changes go into the file as PowerPoint writes them.
          const pc = el.pictureColor ?? pictureColorFromFilter(el.pictureFilter);
          const blip = pc ? pictureColorXml(pc) : '';
          const marker = blip ? `lcp-${++markerSeq}` : undefined;
          if (marker) picturePatches.set(pptx, [...(picturePatches.get(pptx) ?? []), { marker, name: el.name, blip }]);
          if (data) s.addImage({ ...box, data, sizing: { type: el.fit === 'cover' ? 'cover' : 'contain', w: box.w, h: box.h }, ...(marker ? { objectName: marker } : {}) });
        }
      } else if ((el.kind === 'video' || el.kind === 'audio') && el.mediaId) {
        await addMediaElement(pptx, s, el, box);
      } else if (el.kind === 'qr' && el.link) {
        s.addImage({ ...box, data: qrDataUrl(el.link) });
      } else if (el.kind === 'shape') {
        await addShapeElement(pptx, s, el, box);
      } else if (el.kind === 'table' && el.table) {
        addTableElement(s, el, box);
      } else if (el.kind === 'chart' && el.chart) {
        addChartElement(pptx, s, el, box);
      } else if ((el.kind === 'icon' || el.kind === 'ink') && svgOf(el)) {
        s.addImage({ ...box, data: `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgOf(el)!)))}` });
      }
    }
    // QR codes go over the text boxes, in the corner (added last, so they are on top).
    slide.qr?.forEach((link, i) => {
      s.addImage({ data: qrDataUrl(link), x: W - 2.1, y: H - 2.1 - i * 2.1, w: 1.8, h: 1.8 });
    });
    if (slide.caption) s.addText(slide.caption, { x: 0.3, y: 0.15, w: 8, h: 0.5, fontSize: 14, color, fontFace: fontFace(theme) });
    if (slide.notes) s.addNotes(slide.notes);
  }
}

/** Export presentations (in playlist order when given) to a .pptx file download. */
export async function exportPptx(lib: Library, source: { playlist: Playlist } | { presentation: Presentation }, fileName: string) {
  const pptx = await buildPptx(lib, source);
  const name = fileName.endsWith('.pptx') ? fileName : `${fileName}.pptx`;
  if (!embedFontsPref()) { await pptx.writeFile({ fileName: name }); return { missingFonts: [] as string[], embedded: [] as string[] }; }
  // 글꼴 포함: the fonts the deck uses that this computer has files for go into the file (the rest are listed in the result).
  const blob = await pptx.write({ outputType: 'blob' }) as Blob;
  const { blob: withFonts, missing, embedded } = await embedUsedFonts(blob, 'playlist' in source ? lib.presentations : source.presentation);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(withFonts);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return { missingFonts: missing, embedded };
}

/** The same .pptx as exportPptx makes, as bytes instead of a download (for wrapping in PowerPoint password encryption). */
export async function exportPptxBytes(lib: Library, source: { playlist: Playlist } | { presentation: Presentation }): Promise<Uint8Array> {
  const pptx = await buildPptx(lib, source);
  let blob = await pptx.write({ outputType: 'blob' }) as Blob;
  if (embedFontsPref()) blob = (await embedUsedFonts(blob, 'playlist' in source ? lib.presentations : source.presentation)).blob;
  return new Uint8Array(await blob.arrayBuffer());
}

/** The deck as PowerPoint will get it (in playlist order when given). */
export async function buildPptx(lib: Library, source: { playlist: Playlist } | { presentation: Presentation }): Promise<PptxGenJS> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_4x3';
  const list = 'playlist' in source
    ? source.playlist.items.flatMap((i) => (i.kind === 'header' ? [] : lib.presentations.filter((p) => p.id === i.presentationId)))
    : [source.presentation];
  // File › Info › Properties of a single presentation go into the file's own properties.
  const props = list.length === 1 ? list[0].properties : undefined;
  if (props) {
    if (props.title) pptx.title = props.title;
    if (props.subject) pptx.subject = props.subject;
    if (props.author) pptx.author = props.author;
    if (props.company) pptx.company = props.company;
  }
  for (const p of list) await addPresentation(pptx, lib, p);
  if (list.length === 1) showPatches.set(pptx, { loop: list[0].loop, showSetup: list[0].showSetup });
  patchOnWrite(pptx);
  return pptx;
}

/** PptxGenJS writes the file; shapes that need more than it can say are rewritten in that file (shapeXml). */
function patchOnWrite(pptx: PptxGenJS) {
  const patches = shapePatches.get(pptx) ?? [];
  const bullets = bulletPictures.get(pptx) ?? [];
  const oles = olePatches.get(pptx) ?? [];
  const media = mediaPatches.get(pptx) ?? [];
  const pictures = picturePatches.get(pptx) ?? [];
  const show = showPatches.get(pptx);
  const chartDashes = chartDashPatches.get(pptx) ?? [];
  // Every write is patched: presentation.xml at least says its embedded fonts are whole faces (wholeFontFaces).
  const write = pptx.write.bind(pptx);
  const patched = async (props?: PptxGenJS.WriteProps) => {
    const type = typeof props === 'string' ? props : props?.outputType ?? 'blob';
    const out = await write({ ...(typeof props === 'object' ? props : {}), outputType: 'arraybuffer' });
    const zip = await JSZip.loadAsync(out as ArrayBuffer);
    const presXml = await zip.file('ppt/presentation.xml')?.async('string');
    if (presXml) zip.file('ppt/presentation.xml', wholeFontFaces(presXml));
    if (scriptFaced.has(pptx)) for (const f of Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))) zip.file(f, splitScriptFaces(await zip.file(f)!.async('string')));
    await patchPptx(zip, patches);
    await patchBulletPictures(zip, bullets);
    await patchOleObjects(zip, oles);
    await patchMediaClips(zip, media);
    await patchPictures(zip, pictures);
    for (const { file, dash } of chartDashes) {
      const xml = await zip.file(file)?.async('string');
      if (xml) zip.file(file, patchChartGridDash(xml, dash));
    }
    const presProps = show && await zip.file('ppt/presProps.xml')?.async('string');
    if (show && presProps) zip.file('ppt/presProps.xml', writeShowPr(presProps, show));
    const asType = ({ nodebuffer: 'nodebuffer', arraybuffer: 'arraybuffer', uint8array: 'uint8array', base64: 'base64', binarystring: 'binarystring', blob: 'blob' } as const)[type as 'blob'] ?? 'blob';
    return zip.generateAsync({ type: asType as 'blob', compression: 'DEFLATE' });
  };
  pptx.write = patched as PptxGenJS['write'];
  const writeFile = pptx.writeFile.bind(pptx);
  pptx.writeFile = async (props?: PptxGenJS.WriteFileProps) => {
    // Outside a browser (Node) PptxGenJS writes the file itself.
    if (typeof document === 'undefined') return writeFile(props);
    const fileName = (typeof props === 'string' ? props : props?.fileName) ?? 'Presentation.pptx';
    const blob = await patched({ outputType: 'blob' }) as Blob;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName.endsWith('.pptx') ? fileName : `${fileName}.pptx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return fileName;
  };
}

/** 그림 글머리 기호: the placeholder bullets of every slide become a:buBlip, with the pictures added to the file. */
async function patchBulletPictures(zip: JSZip, pictures: string[]): Promise<void> {
  if (!pictures.length) return;
  const media = pictures.map((d, i) => bulletMedia(d, i));
  const exts = new Set<string>();
  for (const f of Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))) {
    const { xml, used } = patchBulletXml(await zip.file(f)!.async('string'), pictures.length);
    if (!used.length) continue;
    zip.file(f, xml);
    const relFile = f.replace('slides/', 'slides/_rels/') + '.rels';
    let rels = await zip.file(relFile)!.async('string');
    for (const i of used) {
      const m = media[i];
      if (!m) continue;
      zip.file(`ppt/media/lcbu-${i}.${m.ext}`, m.data);
      exts.add(m.ext);
      rels = rels.replace('</Relationships>', `<Relationship Id="${m.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/lcbu-${i}.${m.ext}"/></Relationships>`);
    }
    zip.file(relFile, rels);
  }
  if (exts.size) {
    let types = await zip.file('[Content_Types].xml')!.async('string');
    const mime: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
    for (const e of exts) if (!types.includes(`Extension="${e}"`)) types = types.replace('<Override', `<Default Extension="${e}" ContentType="${mime[e] ?? 'application/octet-stream'}"/><Override`);
    zip.file('[Content_Types].xml', types);
  }
}
