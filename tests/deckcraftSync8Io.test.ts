// DeckCraft sync 8 — import / export: TXT outlines in UTF-16 (e1ce3b95), RTF code pages (ca1cc70a), audio in video
// containers stays sound (d01e5a1c, 4f959912, cf7d35c9), a singly flipped .ppt shape's rotation (e00af8ee), VML
// previews of OLE objects (348014c7, 8f82023a, 3e8da178, d0fd5d8d), save names that match their format (fce2a88d…).
import { describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';

const stored = vi.hoisted(() => new Map<string, Blob>());
vi.mock('../src/domain/media', async (orig) => ({ ...(await orig<typeof import('../src/domain/media')>()), getMedia: async (id: string) => stored.get(id) }));

import { decodeText } from '../src/domain/io/sourceText';
import { outlineSlides } from '../src/ui/ppt/dialogsMore';
import { rtfToText } from '../src/domain/io/songFormats';
import { clipMime, mediaExtension } from '../src/domain/io/pptxMedia';
import { buildPptx } from '../src/domain/io/pptxExport';
import { readPptxDeck } from '../src/domain/io/pptxDeck';
import { visualRotation } from '../src/domain/io/pptBinary';
import { stripVmlConditionals, vmlPreviewRels } from '../src/domain/io/oleObjects';
import { safeFileName } from '../src/domain/io/pptDownload';
import { createSeedLibrary } from '../src/domain/defaults';
import type { Presentation, Slide } from '../src/domain/types';

const utf16 = (s: string, be = false) => {
  const out = [be ? 0xfe : 0xff, be ? 0xff : 0xfe];
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); out.push(...(be ? [c >> 8, c & 0xff] : [c & 0xff, c >> 8])); }
  return new Uint8Array(out);
};

describe('TXT outline: BOM-marked UTF-16 and the UTF-8 BOM (e1ce3b95)', () => {
  const outline = '첫 슬라이드\n\t본문\n둘째 슬라이드';
  it('decodes UTF-16LE and UTF-16BE by their byte-order mark', () => {
    expect(decodeText(utf16(outline))).toBe(outline);
    expect(decodeText(utf16(outline, true))).toBe(outline);
    expect(outlineSlides(decodeText(utf16(outline)), 'Slide').map((s) => [s.title, s.text])).toEqual([['첫 슬라이드', '본문'], ['둘째 슬라이드', '']]);
  });
  it('drops the UTF-8 BOM, so the first title does not start with it', () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(outline)]);
    expect(outlineSlides(decodeText(bytes), 'Slide')[0].title).toBe('첫 슬라이드');
  });
  it('an odd trailing byte of UTF-16 becomes a replacement character, not an error', () => {
    expect(decodeText(new Uint8Array([...utf16('A'), 0x42]))).toBe('A�');
  });
});

describe('RTF: \\\'hh bytes are in the code page \\ansicpg names (ca1cc70a)', () => {
  const B = '\\';
  const doc = (cpg: string, body: string) => `{${B}rtf1${B}ansi${cpg}{${B}fonttbl{${B}f0 Arial;}}${B}f0 ${body}}`;
  it('reads Central European and Cyrillic single-byte pages', () => {
    expect(rtfToText(doc(`${B}ansicpg1250`, `${B}'8elu${B}'9dou${B}'e8k${B}'fd k${B}'f9${B}'f2`))).toBe('Žluťoučký kůň');
    expect(rtfToText(doc(`${B}ansicpg1251`, `${B}'cf${B}'f0${B}'e8${B}'e2${B}'e5${B}'f2`))).toBe('Привет');
  });
  it('reads Korean (949) two-byte characters as one letter each', () => {
    // 가 = B0 A1, 나 = B3 AA.
    expect(rtfToText(doc(`${B}ansicpg949`, `${B}'b0${B}'a1${B}'b3${B}'aa${B}par end`))).toBe('가나\nend');
  });
  it('a trail byte written as a plain character or an escaped symbol completes its lead byte (932, 950)', () => {
    // ソ = 83 5C (the trail byte is a backslash), あ = 82 A0; 一 = A4 40 ("@").
    expect(rtfToText(doc(`${B}ansicpg932`, `${B}'83${B}${B}${B}'82${B}'a0`))).toBe('ソあ');
    expect(rtfToText(doc(`${B}ansicpg950`, `${B}'a4@x`))).toBe('一x');
  });
  it('no \\ansicpg, 1252 or an unknown page stays Windows-1252', () => {
    for (const cpg of ['', `${B}ansicpg1252`, `${B}ansicpg437`]) expect(rtfToText(doc(cpg, `Caf${B}'e9 ${B}'93a${B}'94`))).toBe('Café “a”');
  });
  it('the \\uc fallback bytes after \\u are still skipped in a double-byte page', () => {
    expect(rtfToText(doc(`${B}ansicpg949${B}uc2`, `${B}u44032${B}'b0${B}'a1 끝`))).toBe('가 끝');
  });
});

describe('audio in a video container stays sound in PPTX (d01e5a1c, 4f959912, cf7d35c9)', () => {
  it('maps every audio-only container to its audio type and extension', () => {
    for (const [video, audio, ext] of [['video/mp4', 'audio/mp4', 'm4a'], ['video/quicktime', 'audio/mp4', 'm4a'], ['video/webm', 'audio/webm', 'weba'], ['video/ogg', 'audio/ogg', 'ogg'], ['video/x-ms-wmv', 'audio/x-ms-wma', 'wma'], ['video/x-matroska', 'audio/x-matroska', 'mka']]) {
      expect(clipMime(video, 'audio')).toBe(audio);
      expect(mediaExtension(video, 'audio')).toBe(ext);
    }
    // Real audio types and video clips are left alone.
    expect(clipMime('audio/mpeg', 'audio')).toBe('audio/mpeg');
    expect(clipMime('video/mp4', 'video')).toBe('video/mp4');
    expect(mediaExtension('video/mp4', 'video')).toBe('mp4');
    expect(mediaExtension('audio/webm;codecs=opus', 'audio')).toBe('weba');
  });

  it('a sound stored as .mp4 or .webm is written as .m4a / .weba and read back as audio; a video stays a movie', async () => {
    stored.set('a-mp4', new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 77, 52, 65, 32])], { type: 'video/mp4' }));
    stored.set('a-webm', new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1])], { type: 'video/webm' }));
    stored.set('v-mp4', new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 1])], { type: 'video/mp4' }));
    const el = (kind: 'audio' | 'video', id: string, y: number) => ({ id, kind, mediaId: id, x: 100, y, w: 200, h: 120 }) as const;
    const slides: Slide[] = [{ id: 's', group: 'Slide', text: '', elements: [el('audio', 'a-mp4', 0), el('audio', 'a-webm', 200), el('video', 'v-mp4', 400)] }];
    const p: Presentation = { id: 'p', title: '소리', themeId: 'theme_classic', slides };
    const bytes = await (await buildPptx({ ...createSeedLibrary(), presentations: [p] }, { presentation: p })).write({ outputType: 'nodebuffer' }) as Buffer;
    const names = Object.keys((await JSZip.loadAsync(bytes)).files).filter((n) => n.startsWith('ppt/media/'));
    expect(names.some((n) => n.endsWith('.m4a'))).toBe(true);
    expect(names.some((n) => n.endsWith('.weba'))).toBe(true);
    expect(names.filter((n) => n.endsWith('.mp4'))).toHaveLength(1);
    const types: string[] = [];
    const back = await readPptxDeck(bytes, { file: 'p.pptx', group: 'Deck', store: async (b, n, type) => { if (type !== 'image') types.push(`${type}:${b.type}`); return `${type}:${n}`; } });
    expect(back.slides[0].elements!.map((e) => e.kind).filter((k) => k === 'audio' || k === 'video').sort()).toEqual(['audio', 'audio', 'video']);
    expect(types.sort()).toEqual(['audio:audio/mp4', 'audio:audio/webm', 'video:video/mp4']);
  });

  it('an a:audioFile relationship to an .mp4 part is read as sound, whatever the extension', async () => {
    stored.set('a2', new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], { type: 'audio/mp4' }));
    const p: Presentation = { id: 'p', title: 'x', themeId: 'theme_classic', slides: [{ id: 's', group: 'Slide', text: '', elements: [{ id: 'a2', kind: 'audio', mediaId: 'a2', x: 0, y: 0, w: 100, h: 100 }] }] };
    const zip = await JSZip.loadAsync(await (await buildPptx({ ...createSeedLibrary(), presentations: [p] }, { presentation: p })).write({ outputType: 'nodebuffer' }) as Buffer);
    // Rename the part to .mp4, as another writer might.
    const m4a = Object.keys(zip.files).find((n) => n.endsWith('.m4a'))!;
    zip.file(m4a.replace(/\.m4a$/, '.mp4'), await zip.file(m4a)!.async('uint8array'));
    zip.remove(m4a);
    for (const n of Object.keys(zip.files).filter((x) => x.endsWith('.rels') || x === '[Content_Types].xml')) {
      zip.file(n, (await zip.file(n)!.async('string')).split(m4a.split('/').pop()!).join(m4a.split('/').pop()!.replace(/\.m4a$/, '.mp4')));
    }
    const back = await readPptxDeck(await zip.generateAsync({ type: 'uint8array' }), { file: 'p.pptx', group: 'Deck', store: async (_b, n, type) => `${type}:${n}` });
    expect(back.slides[0].elements!.some((e) => e.kind === 'audio')).toBe(true);
    expect(back.slides[0].elements!.some((e) => e.kind === 'video')).toBe(false);
  });
});

describe('.ppt: a shape flipped in one direction stores its angle mirrored (e00af8ee)', () => {
  it('undoes the mirror for a single flip only', () => {
    expect(visualRotation(330, true, false)).toBe(30);
    expect(visualRotation(330, false, true)).toBe(30);
    expect(visualRotation(30, true, false)).toBe(330);
    expect(visualRotation(330, true, true)).toBe(330);
    expect(visualRotation(330, false, false)).toBe(330);
    expect(visualRotation(270, true, false)).toBe(90);
    expect(visualRotation(0, true, false)).toBe(0);
  });
});

describe('VML previews of OLE objects (348014c7, 8f82023a, 3e8da178, d0fd5d8d)', () => {
  const VML = '<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">'
    + '<v:shape id="_x0000_s9" o:spid="_x0000_s9"><v:imagedata o:relid="rIdA"/></v:shape>'
    + '<!--[if gte vml 1]><v:shape id="_x0000_s1025" o:spid="_x0000_s2050"><v:imagedata o:relid="rIdB"/></v:shape><![endif]-->'
    + '<![if !vml]><v:shape id="_x0000_s3000"><v:imagedata r:id="rIdC"/></v:shape><![endif]></xml>';

  it('strips the conditional-comment markers and keeps the shapes', () => {
    const s = stripVmlConditionals(VML);
    expect(s).not.toMatch(/<!--\[if|<!\[if|<!\[endif/);
    expect(s).toContain('o:spid="_x0000_s2050"');
    // A marker with no closing ">" is left as it is.
    expect(stripVmlConditionals('<a/><![if x')).toBe('<a/><![if x');
  });

  it('indexes each picture by o:spid and by id; the first shape with a key wins', () => {
    const m = vmlPreviewRels(VML);
    expect(m.get('_x0000_s2050')).toBe('rIdB');
    expect(m.get('_x0000_s1025')).toBe('rIdB');
    expect(m.get('_x0000_s3000')).toBe('rIdC');
    expect(m.get('_x0000_s9')).toBe('rIdA');
  });

  it('an OLE object without its own picture shows the VML preview its spid names', async () => {
    const p: Presentation = { id: 'p', title: 'x', themeId: 'theme_classic', slides: [{ id: 's', group: 'Slide', text: '' }] };
    const zip = await JSZip.loadAsync(await (await buildPptx({ ...createSeedLibrary(), presentations: [p] }, { presentation: p })).write({ outputType: 'nodebuffer' }) as Buffer);
    const frame = '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="40" name="Object 3"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="914400" y="914400"/><a:ext cx="1828800" cy="914400"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/presentationml/2006/ole"><p:oleObj spid="_x0000_s2050" name="Worksheet" r:id="rIdOle" imgW="100" imgH="50" progId="Excel.Sheet.8"><p:embed/></p:oleObj></a:graphicData></a:graphic></p:graphicFrame>';
    const slide = 'ppt/slides/slide1.xml';
    zip.file(slide, (await zip.file(slide)!.async('string')).replace('</p:spTree>', `${frame}</p:spTree>`));
    const rels = 'ppt/slides/_rels/slide1.xml.rels';
    zip.file(rels, (await zip.file(rels)!.async('string')).replace('</Relationships>', '<Relationship Id="rIdVml" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing" Target="../drawings/vmlDrawing1.vml"/></Relationships>'));
    zip.file('ppt/drawings/vmlDrawing1.vml', VML);
    zip.file('ppt/drawings/_rels/vmlDrawing1.vml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdA" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/other.png"/><Relationship Id="rIdB" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/preview.png"/></Relationships>');
    zip.file('ppt/media/other.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]));
    zip.file('ppt/media/preview.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 2]));
    const back = await readPptxDeck(await zip.generateAsync({ type: 'uint8array' }), { file: 'p.pptx', group: 'Deck', store: async (_b, n, type) => `${type}:${n}` });
    const img = back.slides[0].elements!.find((e) => e.kind === 'image');
    expect(img?.mediaId).toBe('image:preview.png');
  });
});

describe('save names match the format written (fce2a88d, f9a328a1, 488aca4e, e8c207e6, 0da7712a)', () => {
  it('a title ending in another presentation extension does not give the download a second, conflicting one', () => {
    expect(safeFileName('주일 예배.ppt')).toBe('주일 예배');
    expect(safeFileName('주일 예배.pptx')).toBe('주일 예배');
    expect(safeFileName('a/b:c')).toBe('a b c');
  });
});
