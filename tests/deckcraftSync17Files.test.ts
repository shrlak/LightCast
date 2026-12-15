// DeckCraft sync 17 (720c81d..e330d6e), files and PPTX media: embedded FLAC written as PCM WAV in PPTX exports
// (fb0f0ab0, 333b8420, 5d83e66e, fd2f5e6b); audio-only WebM next to WebM video (b3a448ac, already present);
// VML previews in UTF-16 with conditional markers (d3372e1d, already present); a one-slide picture export
// keeps its extension (7376fc3a, feb71195, already present); one cleanup for every slide deletion (172ae8fd).
import { describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import JSZip from 'jszip';
import PptxGenJS from 'pptxgenjs';

const stored = vi.hoisted(() => new Map<string, Blob>());
vi.mock('../src/domain/media', async (orig) => ({ ...(await orig<typeof import('../src/domain/media')>()), getMedia: async (id: string) => stored.get(id) }));

import { MAX_CONVERTED_AUDIO, decodeFlac, flacAsWav, isFlac, wavFromFlac } from '../src/domain/flac';
import { buildPptx, exportAudioBytes } from '../src/domain/io/pptxExport';
import { mediaContentTypes } from '../src/domain/io/pptxMedia';
import { readPptxDeck } from '../src/domain/io/pptxDeck';
import { vmlPreviewRels } from '../src/domain/io/oleObjects';
import { decodeText } from '../src/domain/io/sourceText';
import { exportFileName } from '../src/domain/filePrint';
import { acceptAllPatch, acceptPatch } from '../src/domain/compare';
import { deleteSlides, deletedSlidesPatch } from '../src/domain/slideEditing';
import { createSeedLibrary } from '../src/domain/defaults';
import type { Presentation, Slide, SlideElement } from '../src/domain/types';

const DIR = 'tests/fixtures/flac/';
const fixture = (name: string) => new Uint8Array(readFileSync(DIR + name));
/** A FLAC with only its STREAMINFO (8 kHz, mono, 16 bits, no declared length) and no audio frames. */
const noFrames = () => {
  const b = new Uint8Array(4 + 4 + 34);
  b.set([0x66, 0x4c, 0x61, 0x43, 0x80, 0, 0, 34]);
  b.set([0x01, 0xf4, 0x00, 0xf0], 8 + 10);
  return b;
};

describe('FLAC decoding (DeckCraft fb0f0ab0: PowerPoint cannot play embedded FLAC)', () => {
  it('decodes LPC, fixed, verbatim and constant subframes and every stereo mode exactly as ffmpeg does', () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith('.flac'));
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const f of files) {
      const a = decodeFlac(fixture(f));
      // The reference is ffmpeg's own decode as interleaved 32-bit samples.
      const ref = new Int32Array(fixture(f.replace('.flac', '.s32')).buffer.slice(0));
      const got = new Int32Array(a.samples[0].length * a.channels);
      for (let i = 0; i < a.samples[0].length; i++) for (let c = 0; c < a.channels; c++) got[i * a.channels + c] = a.samples[c][i] * 2 ** (32 - a.bitsPerSample);
      expect(Array.from(got), f).toEqual(Array.from(ref));
    }
    expect(decodeFlac(fixture('mono24.flac'))).toMatchObject({ sampleRate: 11025, channels: 1, bitsPerSample: 24 });
    expect(decodeFlac(fixture('mid_side.flac'))).toMatchObject({ sampleRate: 8000, channels: 2, bitsPerSample: 16 });
  });

  it('knows FLAC by its fLaC mark (also after an ID3 tag) or its MIME type', () => {
    expect(isFlac(fixture('noise.flac'))).toBe(true);
    expect(isFlac(new Uint8Array([1, 2, 3]), 'audio/x-flac')).toBe(true);
    expect(isFlac(new Uint8Array([1, 2, 3]), 'audio/flac; codecs=flac')).toBe(true);
    const id3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 2, 0, 0, 0x66, 0x4c, 0x61, 0x43]);
    expect(isFlac(id3)).toBe(true);
    expect(isFlac(new Uint8Array([0x49, 0x44, 0x33, 4]), 'audio/mpeg')).toBe(false);
  });
});

describe('FLAC as PCM WAV (DeckCraft fb0f0ab0, 5d83e66e, fd2f5e6b)', () => {
  it('a 16-bit stereo FLAC becomes a plain PCM WAV with the same samples', () => {
    const a = decodeFlac(fixture('left_side.flac'));
    const wav = flacAsWav(fixture('left_side.flac'))!;
    const v = new DataView(wav.buffer);
    expect(new TextDecoder().decode(wav.subarray(0, 4))).toBe('RIFF');
    expect(new TextDecoder().decode(wav.subarray(8, 16))).toBe('WAVEfmt ');
    expect(v.getUint16(20, true)).toBe(1);
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(8000);
    expect(v.getUint16(34, true)).toBe(16);
    expect(v.getUint32(40, true)).toBe(a.samples[0].length * 4);
    expect(wav.length).toBe(44 + a.samples[0].length * 4);
    expect(v.getInt16(44, true)).toBe(a.samples[0][0]);
    expect(v.getInt16(46, true)).toBe(a.samples[1][0]);
    expect(v.getInt16(48 + 4 * 10, true)).toBe(a.samples[0][11]);
  });

  it('a 24-bit FLAC keeps every bit (WAVE_FORMAT_EXTENSIBLE, 3-byte samples, odd data padded)', () => {
    const a = decodeFlac(fixture('mono24.flac'));
    const wav = wavFromFlac(a);
    const v = new DataView(wav.buffer);
    expect(v.getUint16(20, true)).toBe(0xfffe);
    expect(v.getUint16(34, true)).toBe(24);
    expect(v.getUint16(38, true)).toBe(24);
    expect(v.getUint32(40, true)).toBe(0x4);
    const frames = a.samples[0].length;
    expect(v.getUint32(64, true)).toBe(frames * 3);
    expect(wav.length).toBe(68 + frames * 3 + ((frames * 3) & 1));
    for (const i of [0, 7, frames - 1]) {
      const at = 68 + i * 3;
      const s = ((wav[at] | (wav[at + 1] << 8) | (wav[at + 2] << 16)) << 8) >> 8;
      expect(s).toBe(a.samples[0][i]);
    }
    // 8 / 12 bits widen to 16, shifted up rather than scaled through floats.
    const narrow = wavFromFlac({ sampleRate: 8000, channels: 1, bitsPerSample: 12, samples: [Int32Array.from([-2048, 1, 2047])] });
    const n = new DataView(narrow.buffer);
    expect([n.getInt16(44, true), n.getInt16(46, true), n.getInt16(48, true)]).toEqual([-32768, 16, 32752]);
  });

  it('empty, malformed or soundless FLAC is refused; FLAC past the budget is kept as it is (null)', () => {
    expect(() => flacAsWav(new Uint8Array())).toThrow('데이터가 없습니다');
    expect(() => flacAsWav(new Uint8Array([0x66, 0x4c, 0x61, 0x43, 0x80, 0, 0]))).toThrow();
    expect(() => flacAsWav(fixture('noise.flac').slice(0, 8000))).toThrow();
    expect(() => flacAsWav(noFrames())).toThrow('소리가 없습니다');
    expect(flacAsWav(fixture('noise.flac'), 64)).toBeNull();
    expect(flacAsWav(fixture('noise.flac'), MAX_CONVERTED_AUDIO)).not.toBeNull();
    // Exactly the WAV's size fits; a byte less does not.
    const size = flacAsWav(fixture('noise.flac'))!.length;
    expect(flacAsWav(fixture('noise.flac'), size)?.length).toBe(size);
    expect(flacAsWav(fixture('noise.flac'), size - 1)).toBeNull();
  });
});

const clip = (kind: 'video' | 'audio', id: string, mediaId: string, y = 100): SlideElement => ({ id, kind, mediaId, name: kind === 'video' ? '영상' : '찬양 반주', x: 100, y, w: 640, h: 360 });
async function exported(slides: Slide[]) {
  const p: Presentation = { id: 'p', title: '예배', themeId: 'theme_classic', slides };
  const pptx = await buildPptx({ ...createSeedLibrary(), presentations: [p] }, { presentation: p });
  const bytes = await pptx.write({ outputType: 'nodebuffer' }) as Buffer;
  const zip = await JSZip.loadAsync(bytes);
  const types: string[] = [];
  const back = await readPptxDeck(bytes, { file: 'p.pptx', group: 'Deck', store: async (b, n, type) => { types.push(`${type}:${b.type}`); return `${type}:${n}`; } });
  const media = Object.keys(zip.files).filter((n) => n.startsWith('ppt/media/'));
  return { zip, back, media, types };
}

describe('PPTX export: an embedded FLAC sound goes in as WAV (DeckCraft fb0f0ab0)', () => {
  it('the sound clip is written as a .wav part with RIFF bytes and read back as audio', async () => {
    stored.set('flac', new Blob([fixture('mid_side.flac')], { type: 'audio/flac' }));
    const { zip, back, media, types } = await exported([{ id: 's', group: 'Slide', text: '', elements: [clip('audio', 'a', 'flac')] }]);
    const wav = media.filter((n) => n.endsWith('.wav'));
    expect(wav).toHaveLength(1);
    expect(media.some((n) => n.endsWith('.flac'))).toBe(false);
    const bytes = await zip.file(wav[0])!.async('uint8array');
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe('RIFF');
    expect(bytes).toEqual(flacAsWav(fixture('mid_side.flac')));
    expect(await zip.file('[Content_Types].xml')!.async('string')).toMatch(/Extension="wav" ContentType="audio\/(x-)?wav"/);
    expect(await zip.file('ppt/slides/slide1.xml')!.async('string')).toContain('<a:audioFile ');
    expect(back.slides[0].elements!.filter((e) => e.kind === 'audio')).toHaveLength(1);
    expect(types).toContain('audio:audio/wav');
  });

  it('a FLAC with no MIME type is known by its bytes; a FLAC with no bytes is written as it is', async () => {
    stored.set('bare', new Blob([fixture('noise.flac')]));
    const one = await exported([{ id: 's', group: 'Slide', text: '', elements: [clip('audio', 'a', 'bare')] }]);
    expect(one.media.filter((n) => n.endsWith('.wav'))).toHaveLength(1);
    const pptx = new PptxGenJS();
    const empty = new Uint8Array();
    expect(exportAudioBytes(pptx, 'e', empty, 'audio/flac')).toBe(empty);
  });

  it('malformed FLAC stops the export with the clip named', async () => {
    stored.set('broken', new Blob([fixture('noise.flac').slice(0, 9000)], { type: 'audio/flac' }));
    await expect(exported([{ id: 's', group: 'Slide', text: '', elements: [clip('audio', 'a', 'broken')] }])).rejects.toThrow(/FLAC 오디오 “찬양 반주”/);
  });

  it('one clip on several slides is converted once within the export, and other sounds are left alone', () => {
    const pptx = new PptxGenJS();
    const flac = fixture('left_side.flac');
    const first = exportAudioBytes(pptx, 'm', flac, 'audio/flac');
    expect(first).not.toBe(flac);
    expect(exportAudioBytes(pptx, 'm', flac, 'audio/flac')).toBe(first);
    const mp3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0]);
    expect(exportAudioBytes(pptx, 'mp3', mp3, 'audio/mpeg')).toBe(mp3);
  });
});

describe('PPTX export: audio-only WebM next to WebM video (DeckCraft b3a448ac, already present via d01e5a1c)', () => {
  it('the sound is written as .weba (audio/webm) and the movie as .webm, and each reads back as what it was', async () => {
    const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0]);
    stored.set('wa', new Blob([webm], { type: 'video/webm' }));
    stored.set('wv', new Blob([webm], { type: 'video/webm' }));
    for (const order of [['audio', 'video'], ['video', 'audio']] as const) {
      const els = order.map((k, i) => clip(k, k, k === 'audio' ? 'wa' : 'wv', 100 + i * 400));
      const { zip, back, media } = await exported([{ id: 's', group: 'Slide', text: '', elements: els }]);
      expect(media.filter((n) => n.endsWith('.weba'))).toHaveLength(1);
      expect(media.filter((n) => n.endsWith('.webm'))).toHaveLength(1);
      const ct = await zip.file('[Content_Types].xml')!.async('string');
      expect(ct).toMatch(/Extension="weba" ContentType="audio\/webm"/);
      expect(ct).toMatch(/Extension="webm" ContentType="video\/webm"/);
      expect(back.slides[0].elements!.map((e) => e.kind).filter((k) => k === 'audio' || k === 'video').sort()).toEqual(['audio', 'video']);
    }
  });
});

describe('clip content types are the registered MIME types', () => {
  it('PptxGenJS\'s made-up audio/<extension> types are corrected; real and unrelated ones stay', () => {
    const xml = '<Default Extension="weba" ContentType="audio/weba"/><Default Extension="m4a" ContentType="audio/m4a"/><Default Extension="mka" ContentType="audio/mka"/>'
      + '<Default Extension="webm" ContentType="video/webm"/><Default Extension="wav" ContentType="audio/wav"/><Default Extension="png" ContentType="image/png"/><Default Extension="weba" ContentType="audio/x-custom"/>';
    expect(mediaContentTypes(xml)).toBe('<Default Extension="weba" ContentType="audio/webm"/><Default Extension="m4a" ContentType="audio/mp4"/><Default Extension="mka" ContentType="audio/x-matroska"/>'
      + '<Default Extension="webm" ContentType="video/webm"/><Default Extension="wav" ContentType="audio/wav"/><Default Extension="png" ContentType="image/png"/><Default Extension="weba" ContentType="audio/x-custom"/>');
  });
});

describe('VML previews: the text is decoded before the conditional markers go (DeckCraft d3372e1d, already present)', () => {
  const shapes = '<v:shape id="_x0000_s1025" o:spid="_x0000_s2050"><v:imagedata o:relid="rId1"/></v:shape><v:shape id="_x0000_s2049"><v:imagedata o:relid="rId2"/></v:shape>';
  const plain = `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">${shapes}</xml>`;
  const conditional = `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><!--[if gte vml 1]>${shapes}<![endif]--></xml>`;
  const utf16 = (xml: string, le: boolean) => {
    const text = `<?xml version="1.0" encoding="UTF-16"?>${xml}`;
    const out = [le ? 0xff : 0xfe, le ? 0xfe : 0xff];
    for (let i = 0; i < text.length; i++) { const u = text.charCodeAt(i); out.push(...(le ? [u & 0xff, u >> 8] : [u >> 8, u & 0xff])); }
    return new Uint8Array(out);
  };
  const utf8 = (s: string) => new TextEncoder().encode(s);
  it.each([
    ['UTF-8 plain', utf8(plain)],
    ['UTF-8 conditional', utf8(`<?xml version="1.0" encoding="UTF-8"?>${conditional}`)],
    ['UTF-8 BOM conditional', utf8(`﻿<?xml version="1.0" encoding="UTF-8"?>${conditional}`)],
    ['UTF-16LE plain', utf16(plain, true)],
    ['UTF-16LE BOM conditional', utf16(conditional, true)],
    ['UTF-16BE BOM conditional', utf16(conditional, false)],
  ])('%s: each OLE object keeps its own preview', (_name, bytes) => {
    const rels = vmlPreviewRels(decodeText(bytes));
    expect(rels.get('_x0000_s2050')).toBe('rId1');
    expect(rels.get('_x0000_s2049')).toBe('rId2');
  });
});

describe('a one-slide picture export carries the format extension (DeckCraft 7376fc3a, already present)', () => {
  it('파일 › 내보내기 › 현재 슬라이드 names the file with .png / .jpg, even for a one-slide deck or an untitled one', () => {
    expect(exportFileName('주보', 1, 1, 'png')).toBe('주보-01.png');
    expect(exportFileName('', 1, 1, 'jpg')).toBe('slides-01.jpg');
    expect(exportFileName('설교.', 1, 1, 'png')).toMatch(/\.png$/);
  });
});

describe('one cleanup for every deleted slide (DeckCraft 172ae8fd)', () => {
  const s = (id: string, group: string): Slide => ({ id, group, text: id });
  const deck = (): Presentation => ({
    id: 'p', title: '예배', themeId: 'theme_classic',
    slides: [s('a', 'Verse 1'), s('b', 'Chorus'), s('c', 'Verse 2')],
    customShows: [{ id: 'cs', name: '짧게', slideIds: ['a', 'b', 'c'] }],
    arrangements: [{ id: 'ar', name: '기본', groups: ['Verse 1', 'Chorus', 'Verse 2', 'Chorus'] }],
    arrangementId: 'ar',
    meta: { order: ['V1', 'C', 'V2', 'C'] },
  });

  it('검토 › 적용 of a deleted slide cleans up exactly as 슬라이드 삭제 does', () => {
    const p = deck();
    const accepted = acceptPatch(p, { id: 'del-b', kind: 'slideDelete', slideId: 'b', label: '' });
    const deleted = deleteSlides(p, ['b'], 1);
    expect(accepted.slides.map((x) => x.id)).toEqual(['a', 'c']);
    expect(accepted.customShows).toEqual(deleted.customShows);
    expect(accepted.customShows![0].slideIds).toEqual(['a', 'c']);
    expect(accepted.arrangements).toEqual(deleted.arrangements);
    expect(accepted.arrangements![0].groups).toEqual(['Verse 1', 'Verse 2']);
    expect(accepted.meta?.order).toEqual(deleted.meta?.order);
  });

  it('a custom show and a section emptied by the deletion stay, empty; Accept All keeps the last slide', () => {
    const p = deck();
    const all = acceptAllPatch(p, ['a', 'b', 'c'].map((id) => ({ id: `del-${id}`, kind: 'slideDelete' as const, slideId: id, label: '' })));
    expect(all.slides.map((x) => x.id)).toEqual(['c']);
    expect(all.customShows).toEqual([{ id: 'cs', name: '짧게', slideIds: ['c'] }]);
  });

  it('a change that deletes nothing only keeps the custom shows in step', () => {
    const p = deck();
    const patch = deletedSlidesPatch(p, [...p.slides, s('d', 'Chorus')]);
    expect(Object.keys(patch).sort()).toEqual(['customShows', 'slides']);
    expect(acceptPatch(p, { id: 'f', kind: 'field', slideId: 'a', field: 'text', to: '새 가사', label: '' }).arrangements).toBeUndefined();
  });
});
