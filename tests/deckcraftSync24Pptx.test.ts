// DeckCraft sync 24, PPTX pictures, themes and audio: a picture's SVG is kept next to its raster fallback (6a44ba15,
// already present: the SVG is the picture's media); a bitmap rewrite or an artistic restore leaves no stale SVG
// (85a7b2a2, 16228701, already so: the rewritten bitmap replaces the media and the original is the SVG itself);
// .thmx themes are read through the themeManager relationship (2247c1ec) and a relationship target finds its part
// as written first, then percent-decoded (59145e22, c66f1e2e, b9e03cf5); Create New Theme Colors' slots fall back to
// the active scheme (34dc0b01); an audio clip's own picture is drawn without the speaker, and the speaker stays when
// the picture can't be drawn (4cacee79, 8242e410).
import { describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const stored = vi.hoisted(() => new Map<string, Blob>());
vi.mock('../src/domain/media', async (orig) => ({ ...(await orig<typeof import('../src/domain/media')>()), getMedia: async (id: string) => stored.get(id) }));

// Node has no FileReader: the export reads pictures as data URLs through this one.
vi.stubGlobal('FileReader', class {
  result: string | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  readAsDataURL(b: Blob) {
    void b.arrayBuffer().then((buf) => { this.result = `data:${b.type};base64,${Buffer.from(buf).toString('base64')}`; this.onload?.(); });
  }
});

import { buildPptx } from '../src/domain/io/pptxExport';
import { readPptxDeck } from '../src/domain/io/pptxDeck';
import { readThemeFile, relEntry, resolveRelTarget } from '../src/domain/io/themeFile';
import { themeColorsDraft } from '../src/domain/themeStyles';
import { resetPicturePatch } from '../src/domain/pictureFormat';
import { adjustPicture } from '../src/ui/ppt/pictureTools';
import { AudioFace, audioShowsSpeaker } from '../src/ui/SlideCanvas';
import { mediaIdsOf } from '../src/domain/filePrint';
import { createSeedLibrary } from '../src/domain/defaults';
import type { Presentation, Slide, SlideElement } from '../src/domain/types';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50" width="100" height="50"><rect width="100" height="50" fill="#2a7"/></svg>';
// A 1 × 1 PNG.
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

async function roundTrip(slides: Slide[]) {
  const p: Presentation = { id: 'p', title: '예배', themeId: 'theme_classic', slides };
  const pptx = await buildPptx({ ...createSeedLibrary(), presentations: [p] }, { presentation: p });
  const bytes = await pptx.write({ outputType: 'nodebuffer' }) as Buffer;
  const zip = await JSZip.loadAsync(bytes);
  const blobs = new Map<string, Blob>();
  const back = await readPptxDeck(bytes, { file: 'p.pptx', group: 'Deck', store: async (b, n, type) => { const id = `${type}:${n}`; blobs.set(id, b); return id; } });
  return { zip, bytes, back, blobs };
}
const pic = (mediaId: string, extra: Partial<SlideElement> = {}): SlideElement => ({ id: 'pic', kind: 'image', mediaId, x: 100, y: 100, w: 400, h: 200, fit: 'fill', ...extra });

describe('a picture keeps its SVG next to the raster fallback (DeckCraft 6a44ba15, already present)', () => {
  it('an SVG picture is written as the PNG blip plus asvg:svgBlip and read back as the SVG', async () => {
    stored.set('svg', new Blob([SVG], { type: 'image/svg+xml' }));
    const { zip, back, blobs } = await roundTrip([{ id: 's', group: 'Slide', text: '', elements: [pic('svg')] }]);
    const xml = await zip.file('ppt/slides/slide1.xml')!.async('string');
    expect(xml).toContain('svgBlip');
    expect(Object.keys(zip.files).some((n) => /^ppt\/media\/.*\.png$/.test(n))).toBe(true);
    const el = back.slides[0].elements!.find((e) => e.kind === 'image')!;
    expect(blobs.get(el.mediaId!)!.type).toBe('image/svg+xml');
    expect(await blobs.get(el.mediaId!)!.text()).toContain('<rect');
  });
});

describe('a rewritten bitmap leaves no stale SVG (DeckCraft 85a7b2a2, 16228701, already so)', () => {
  it('a recoloured / artistic picture of an SVG shows the processed PNG and is written without svgBlip', async () => {
    stored.set('svg', new Blob([SVG], { type: 'image/svg+xml' }));
    stored.set('done', new Blob([PNG], { type: 'image/png' }));
    const el = pic('done', { picture: { original: 'svg', artistic: 'blur', recolor: 'grayscale' } });
    const { zip } = await roundTrip([{ id: 's', group: 'Slide', text: '', elements: [el] }]);
    expect(await zip.file('ppt/slides/slide1.xml')!.async('string')).not.toContain('svgBlip');
    expect(Object.keys(zip.files).some((n) => n.endsWith('.svg'))).toBe(false);
  });
  it('restoring the original (Reset Picture, the artistic effect cleared) brings back the SVG itself, not a stale copy', async () => {
    const el = pic('done', { picture: { original: 'svg', artistic: 'blur' } });
    expect(resetPicturePatch(el).mediaId).toBe('svg');
    expect(await adjustPicture(el, null, () => undefined)).toEqual({ mediaId: 'svg', picture: undefined });
  });
});

// ── .thmx through the themeManager relationship ─────────────────────────────────────────────────

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const rels = (...r: [type: string, target: string][]) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${r.map(([t, g], i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${t}" Target="${g}"/>`).join('')}</Relationships>`;
const themeXml = (name: string, accent1 = '1F6FB2') => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${name}"><a:themeElements><a:clrScheme name="${name}">${
  ['dk1:000000', 'lt1:FFFFFF', 'dk2:1F2A44', 'lt2:EEECE1', `accent1:${accent1}`, 'accent2:C0504D', 'accent3:9BBB59', 'accent4:8064A2', 'accent5:4BACC6', 'accent6:F79646', 'hlink:0000FF', 'folHlink:800080']
    .map((s) => { const [k, v] = s.split(':'); return `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`; }).join('')
}</a:clrScheme><a:fontScheme name="${name}"><a:majorFont><a:latin typeface="Lato"/><a:ea typeface="맑은 고딕"/></a:majorFont><a:minorFont><a:latin typeface="Lato Light"/><a:ea typeface=""/></a:minorFont></a:fontScheme></a:themeElements></a:theme>`;

/** A .thmx as PowerPoint saves it: officeDocument → theme/theme/themeManager.xml → (its theme relationship) the theme. */
async function thmx(relTarget: string, entry: string, extra: Record<string, string> = {}) {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  z.file('_rels/.rels', rels(['officeDocument', 'theme/theme/themeManager.xml']));
  z.file('theme/theme/themeManager.xml', '<?xml version="1.0"?><a:themeManager xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"/>');
  z.file('theme/theme/_rels/themeManager.xml.rels', rels(['theme', relTarget]));
  z.file(entry, themeXml('Harbour'));
  for (const [n, x] of Object.entries(extra)) z.file(n, x);
  return z.generateAsync({ type: 'uint8array' });
}

describe('.thmx themes follow the themeManager relationship (DeckCraft 2247c1ec)', () => {
  it('reads the theme the themeManager relates to, even when another theme part sorts first', async () => {
    const t = await readThemeFile(await thmx('theme7.xml', 'theme/theme/theme7.xml', { 'theme/theme/theme1.xml': themeXml('Decoy', '123456') }));
    expect(t?.name).toBe('Harbour');
    expect(t?.colors[4]).toBe('#1f6fb2');
    expect(t).toMatchObject({ major: 'Lato', minor: 'Lato Light', majorEa: '맑은 고딕' });
  });
  it('a theme part whose name no glob would find is still reached', async () => {
    expect((await readThemeFile(await thmx('../harbour/look.xml', 'theme/harbour/look.xml')))?.name).toBe('Harbour');
  });
  it('a themeManager whose theme relationship is missing falls back to the theme part by name, else nothing', async () => {
    const z = new JSZip();
    z.file('_rels/.rels', rels(['officeDocument', 'theme/theme/themeManager.xml']));
    z.file('theme/theme/themeManager.xml', '<a:themeManager xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"/>');
    expect(await readThemeFile(await z.generateAsync({ type: 'uint8array' }))).toBeNull();
    z.file('theme/theme/theme1.xml', themeXml('Named'));
    expect((await readThemeFile(await z.generateAsync({ type: 'uint8array' })))?.name).toBe('Named');
  });
  it('a .pptx is read through presentation → first slide master → its theme', async () => {
    const z = new JSZip();
    z.file('_rels/.rels', rels(['officeDocument', 'ppt/presentation.xml']));
    z.file('ppt/presentation.xml', '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>');
    z.file('ppt/_rels/presentation.xml.rels', rels(['theme', 'theme/theme1.xml'], ['slideMaster', 'slideMasters/slideMaster1.xml']));
    z.file('ppt/slideMasters/slideMaster1.xml', '<p:sldMaster xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>');
    z.file('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels(['theme', '../theme/theme2.xml']));
    z.file('ppt/theme/theme1.xml', themeXml('Notes'));
    z.file('ppt/theme/theme2.xml', themeXml('Master'));
    expect((await readThemeFile(await z.generateAsync({ type: 'uint8array' })))?.name).toBe('Master');
  });
  it('a .pptx LightCast writes still gives its theme', async () => {
    const { bytes } = await roundTrip([{ id: 's', group: 'Slide', text: '제목', elements: [] }]);
    const t = await readThemeFile(bytes);
    expect(t?.colors).toHaveLength(12);
  });
});

describe('relationship targets: as written, then percent-decoded (DeckCraft 59145e22, c66f1e2e, b9e03cf5)', () => {
  it('resolves against the source folder and folds .. and .', () => {
    expect(resolveRelTarget('', 'theme/theme/themeManager.xml')).toBe('theme/theme/themeManager.xml');
    expect(resolveRelTarget('theme/theme/themeManager.xml', 'theme1.xml')).toBe('theme/theme/theme1.xml');
    expect(resolveRelTarget('ppt/slideMasters/slideMaster1.xml', '../theme/./theme2.xml')).toBe('ppt/theme/theme2.xml');
    expect(resolveRelTarget('ppt/slideMasters/slideMaster1.xml', '/ppt/theme/theme2.xml')).toBe('ppt/theme/theme2.xml');
  });
  it('encoded and literal-percent part names are both reached', async () => {
    for (const [target, entry] of [['Harbour%231.xml', 'theme/theme/Harbour#1.xml'], ['Harbour%25231.xml', 'theme/theme/Harbour%231.xml'], ['100%25%20Harbour.xml', 'theme/theme/100% Harbour.xml']]) {
      expect((await readThemeFile(await thmx(target, entry)))?.name, `${target} → ${entry}`).toBe('Harbour');
    }
  });
  it('a part stored under the encoded spelling is the one a literal target names, not its decoded sibling', async () => {
    const bytes = await thmx('Harbour%231.xml', 'theme/theme/Harbour%231.xml', { 'theme/theme/Harbour#1.xml': themeXml('Decoy') });
    expect((await readThemeFile(bytes))?.name).toBe('Harbour');
    expect(relEntry(['theme/theme/Harbour#1.xml'], 'theme/theme/themeManager.xml', 'Harbour%231.xml')).toBe('theme/theme/Harbour#1.xml');
    expect(relEntry(['theme/theme/x.xml'], 'theme/theme/themeManager.xml', 'Harbour%231.xml')).toBeNull();
  });
});

describe('Create New Theme Colors opens on the active scheme (DeckCraft 34dc0b01)', () => {
  const active = ['#000000', '#ffffff', '#1f2a44', '#eeece1', '#4f81bd', '#c0504d', '#9bbb59', '#8064a2', '#4bacc6', '#f79646', '#0000ff', '#800080'];
  it('with no saved scheme every slot is the active scheme’s', () => {
    expect(themeColorsDraft(undefined, active)).toEqual(active);
  });
  it('a saved scheme keeps its own colours; a slot it lacks or holds unreadably takes the active scheme’s, not black', () => {
    const saved = [...active];
    saved[4] = '#123456';
    saved[5] = 'oops';
    const got = themeColorsDraft(saved.slice(0, 11), active);
    expect(got[4]).toBe('#123456');
    expect(got[5]).toBe('#c0504d');
    expect(got[11]).toBe('#800080');
    expect(got).toHaveLength(12);
  });
});

describe('an audio clip’s own picture replaces the speaker (DeckCraft 4cacee79, 8242e410)', () => {
  const audio = (extra: Partial<SlideElement> = {}): SlideElement => ({ id: 'a', kind: 'audio', mediaId: 'snd', name: '찬양 반주', x: 100, y: 100, w: 96, h: 96, ...extra });
  const speaker = 'M12 19h7l9-8v26l-9-8h-7z';
  it('the picture alone is drawn; with none, or one that can’t be drawn, the speaker', () => {
    const withPic = renderToStaticMarkup(createElement(AudioFace, { el: audio(), style: {}, url: 'blob:icon' }));
    expect(withPic).toContain('<img');
    expect(withPic).not.toContain(speaker);
    expect(renderToStaticMarkup(createElement(AudioFace, { el: audio(), style: {}, url: null }))).toContain(speaker);
    expect(audioShowsSpeaker('blob:icon', false)).toBe(false);
    expect(audioShowsSpeaker('blob:icon', true)).toBe(true);
    expect(audioShowsSpeaker(null, false)).toBe(true);
  });
  it('the picture a .pptx stores with a sound is kept on import, written back as its cover, and saved with the deck', async () => {
    stored.set('snd', new Blob([new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0])], { type: 'audio/mpeg' }));
    stored.set('icon', new Blob([PNG], { type: 'image/png' }));
    const { zip, back, blobs } = await roundTrip([{ id: 's', group: 'Slide', text: '', elements: [audio({ audioPicture: 'icon' })] }]);
    const covers = await Promise.all(Object.keys(zip.files).filter((n) => /^ppt\/media\/.*\.png$/.test(n)).map((n) => zip.file(n)!.async('uint8array')));
    expect(covers.some((b) => b.length === PNG.length && b.every((v, i) => v === PNG[i]))).toBe(true);
    const els = back.slides[0].elements!;
    const clips = els.filter((e) => e.kind === 'audio' || e.kind === 'image');
    expect(clips).toHaveLength(1);
    const a = clips[0];
    expect(a.kind).toBe('audio');
    expect(a.audioPicture).toBeTruthy();
    expect(new Uint8Array(await blobs.get(a.audioPicture!)!.arrayBuffer())).toEqual(PNG);
    const p: Presentation = { id: 'p', title: 't', themeId: 'theme_classic', slides: [{ id: 's', group: 'Slide', text: '', elements: [audio({ audioPicture: 'icon' })] }] };
    expect(mediaIdsOf(p)).toEqual(expect.arrayContaining(['snd', 'icon']));
  });
});
