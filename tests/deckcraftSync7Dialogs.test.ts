// DeckCraft 74591ab..7c5bbed, dialogs, panes and file I/O: Edit Photo Album's Update edits an album saved without an
// id instead of inserting a second one (81bd1793); every comment card replies, resolves, reopens and deletes its own
// comment (a40f5f1e); a saved .pptx says its embedded fonts are whole faces, saveSubsetFonts off (b4cf72c7).
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { albumIndexes, albumRefAt, albumSlides, albumToEdit, readAlbum, replaceAlbum } from '../src/domain/photoAlbum';
import { editComment } from '../src/domain/comments';
import { linkSeed } from '../src/domain/insertTools';
import { wholeFontFaces } from '../src/domain/io/pptxFonts';
import { buildPptx } from '../src/domain/io/pptxExport';
import { createSeedLibrary } from '../src/domain/defaults';
import type { Presentation, Slide } from '../src/domain/types';

const plain = (id: string): Slide => ({ id, group: 'G', text: '' });
const pics = ['a.jpg', 'b.jpg', 'c.jpg'].map((n) => ({ mediaId: `m-${n}`, name: n }));
const O = { per: 1 as const, frame: '', titles: false, captions: false };

/** An album as an older file has it: album slides whose mark carries no id. */
const idless = (items = pics): Slide[] => albumSlides(items, O, 'G', 'x').map((s) => ({ ...s, album: { ...s.album!, id: '' } }));

describe('Photo Album: Update edits an album that has no id (81bd1793)', () => {
  it('finds the run of id-less album slides around the current slide', () => {
    const deck = [plain('p'), ...idless(), plain('q')];
    expect(albumRefAt(deck, 0)).toBeNull();
    expect(albumRefAt(deck, 2)).toEqual({ at: 2 });
    expect(albumIndexes(deck, { at: 2 })).toEqual([1, 2, 3]);
    expect(albumIndexes(deck, { at: 0 })).toEqual([]);
    expect(albumToEdit(deck, 0)).toEqual({ at: 1 });
    expect(readAlbum(deck, { at: 3 })!.pictures.map((p) => p.name)).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
  });
  it('rebuilds that album in place, giving it an id, and inserts no second album', () => {
    const deck = [plain('p'), ...idless(), plain('q')];
    const out = replaceAlbum(deck, { at: 2 }, [pics[1]], { ...O, per: 1 });
    expect(out.map((s) => (s.album ? `album:${s.elements!.find((e) => e.kind === 'image')!.name}` : s.id))).toEqual(['p', 'album:b.jpg', 'q']);
    expect(out[1].album!.id).toBeTruthy();
  });
  it('an album with an id still goes by its id, and the id stays', () => {
    const withId = albumSlides(pics, O, 'G', 'al7');
    const deck = [plain('p'), ...withId, ...idless(pics.slice(0, 1))];
    expect(albumToEdit(deck, 2)).toBe('al7');
    expect(albumIndexes(deck, 'al7')).toEqual([1, 2, 3]);
    // The id-less album right after it is a run of its own.
    expect(albumIndexes(deck, { at: 4 })).toEqual([4]);
    const out = replaceAlbum(deck, 'al7', [pics[0]], O);
    expect(out.filter((s) => s.album?.id === 'al7')).toHaveLength(1);
    expect(out).toHaveLength(3);
  });
});

describe('Comments: every card replies, resolves, reopens and deletes its own comment (a40f5f1e)', () => {
  const deck = (): Slide[] => [
    { ...plain('s1'), comments: [{ id: 'c1', author: 'A', text: 'On the first slide', at: 1 }] },
    { ...plain('s2'), comments: [{ id: 'c2', author: 'B', text: 'On the second slide', at: 2 }, { id: 'c3', author: 'B', text: 'Another', at: 3 }] },
  ];
  it('replies to that comment alone', () => {
    const before = deck();
    const out = editComment(before, 's2', 'c2', { reply: { author: 'C', text: ' Done ', at: 4 } });
    expect(out[0]).toBe(before[0]);
    expect(out[1].comments![0].replies).toEqual([{ author: 'C', text: 'Done', at: 4 }]);
    expect(out[1].comments![1].replies).toBeUndefined();
    expect(editComment(before, 's2', 'c2', { reply: { author: 'C', text: '  ', at: 4 } })).toBe(before);
  });
  it('resolves and reopens', () => {
    const resolved = editComment(deck(), 's2', 'c3', { resolved: true });
    expect(resolved[1].comments!.map((c) => !!c.resolved)).toEqual([false, true]);
    const reopened = editComment(resolved, 's2', 'c3', { resolved: false });
    expect('resolved' in reopened[1].comments![1]).toBe(false);
  });
  it('deletes, and a slide without comments left has none', () => {
    const out = editComment(deck(), 's1', 'c1', 'delete');
    expect(out[0].comments).toBeUndefined();
    expect(out[1].comments).toHaveLength(2);
  });
  it('an unknown comment, or one on another slide, changes nothing', () => {
    const before = deck();
    expect(editComment(before, 's1', 'c2', 'delete')).toBe(before);
    expect(editComment(before, 'nope', 'c1', { resolved: true })).toBe(before);
  });
});

describe('Hyperlink starts on slide 1 (a75f3c91)', () => {
  it('a new link to a place in this document starts on the first slide; a slide link keeps its slide', () => {
    expect(linkSeed(undefined, 'first').slideId).toBe('first');
    expect(linkSeed({ action: { kind: 'slide', slideId: 's9' } }, 'first').slideId).toBe('s9');
  });
});

describe('pptx: embedded fonts are whole faces, saveSubsetFonts off (b4cf72c7)', () => {
  it('rewrites or adds the flag on p:presentation only', () => {
    expect(wholeFontFaces('<p:presentation xmlns:p="x" saveSubsetFonts="1" autoCompressPictures="0"><p:sldSz/></p:presentation>'))
      .toBe('<p:presentation xmlns:p="x" saveSubsetFonts="0" autoCompressPictures="0"><p:sldSz/></p:presentation>');
    expect(wholeFontFaces('<?xml?><p:presentation xmlns:p="x"><p:notesSz/></p:presentation>')).toBe('<?xml?><p:presentation xmlns:p="x" saveSubsetFonts="0"><p:notesSz/></p:presentation>');
    expect(wholeFontFaces('<a/>')).toBe('<a/>');
  });
  it('an exported deck carries it', async () => {
    const lib = createSeedLibrary();
    const p: Presentation = { ...lib.presentations[0], slides: [{ id: 's1', group: 'G', text: 'Hello' }] };
    const pptx = await buildPptx({ ...lib, presentations: [p] }, { presentation: p });
    const zip = await JSZip.loadAsync(await pptx.write({ outputType: 'arraybuffer' }) as ArrayBuffer);
    const pres = await zip.file('ppt/presentation.xml')!.async('string');
    expect(pres).toMatch(/<p:presentation\b[^>]*\ssaveSubsetFonts="0"/);
    expect(pres).not.toMatch(/saveSubsetFonts="1"/);
  });
});
