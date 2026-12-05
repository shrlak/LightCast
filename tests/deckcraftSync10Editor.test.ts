// DeckCraft c405f40..origin/main, engine and editor behaviour: Remove Section & Slides keeps the current
// slide by id, slide deletion counts only the slides it deleted, Change Shape and gallery icons, and the
// photo album's metafile aspect.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { currentAfterSectionEdit, moveSection, removeSection, removeSectionAndSlides } from '../src/domain/sections';
import { deleteSlides, deleteSlidesAt } from '../src/domain/slideEditing';
import { createSeedLibrary } from '../src/domain/defaults';
import { createInitialState, reducer } from '../src/domain/reducer';
import { changeShape } from '../src/domain/shapeOps';
import { makeIcon } from '../src/domain/editOps';
import { metafileBlobSize, metafileSize } from '../src/domain/metafile/image';
import { albumSlides, fitIn, type AlbumOptions } from '../src/domain/photoAlbum';
import type { Library, Presentation, Slide, SlideElement } from '../src/domain/types';

// A B | C D | E: sections First (A, B), Second (C, D), Third (E).
const deck = (): Slide[] => ['A', 'B', 'C', 'D', 'E'].map((id, i) => ({ id, group: i < 2 ? 'First' : i < 4 ? 'Second' : 'Third', text: id }));

describe('700d4dbb: Remove Section & Slides keeps the current slide by id', () => {
  it('a slide outside the removed section stays current at its new place', () => {
    const before = deck();
    const after = removeSectionAndSlides(before, 'A');
    expect(after.map((s) => s.id)).toEqual(['C', 'D', 'E']);
    expect(currentAfterSectionEdit(before, after, 'D')).toEqual({ id: 'D', index: 1, removed: false });
  });

  it('when the current slide goes with its section, the slide in its place becomes current and the selection goes', () => {
    const before = deck();
    const after = removeSectionAndSlides(before, 'D');
    expect(after.map((s) => s.id)).toEqual(['A', 'B', 'E']);
    expect(currentAfterSectionEdit(before, after, 'D')).toEqual({ id: 'E', index: 2, removed: true });
    // The last section: the new last slide.
    const end = removeSectionAndSlides(before, 'E');
    expect(currentAfterSectionEdit(before, end, 'E')).toEqual({ id: 'D', index: 3, removed: true });
    // Nothing left.
    const one: Slide[] = [{ id: 'only', group: 'G', text: '' }];
    expect(currentAfterSectionEdit(one, removeSectionAndSlides(one, 'only'), 'only')).toEqual({ id: null, index: -1, removed: true });
  });

  it('moving or removing a section (slides kept) leaves the same slide current', () => {
    const before = deck();
    const moved = moveSection(before, 'C', -1);
    expect(moved.map((s) => s.id)).toEqual(['C', 'D', 'A', 'B', 'E']);
    expect(currentAfterSectionEdit(before, moved, 'C')).toEqual({ id: 'C', index: 0, removed: false });
    expect(currentAfterSectionEdit(before, removeSection(before, 'C'), 'C')).toEqual({ id: 'C', index: 2, removed: false });
  });

  it('the 구역 menu sets the current slide from it', () => {
    const src = readFileSync(join(__dirname, '../src/ui/ppt/tabsMain.tsx'), 'utf8');
    expect(src).toMatch(/currentAfterSectionEdit\(p\.slides, slides, id\)/);
    expect(src).toContain('구역 및 슬라이드 제거');
  });
});

describe('39fd7ed9: slide deletion reports only the slides it deleted (already in LightCast)', () => {
  const pres = (): Presentation => ({ id: 'p', title: '덱', themeId: 'theme_classic', slides: deck() });
  const lib = (): Library => ({ ...createSeedLibrary(), presentations: [pres()], playlists: [] });

  it('an id that names no slide deletes nothing; repeats count once', () => {
    const p = pres();
    expect(deleteSlides(p, ['nope'], 1)).toBe(p);
    expect(deleteSlides(p, ['B', 'B', 'nope'], 1).slides.map((s) => s.id)).toEqual(['A', 'C', 'D', 'E']);
    expect(deleteSlidesAt(p, [9, -1, 1.5], 1)).toBe(p);
    expect(deleteSlidesAt(p, [1, 1, 9], 1).slides.map((s) => s.id)).toEqual(['A', 'C', 'D', 'E']);
  });

  it('the trash holds just the deleted slide, and a delete of nothing adds no trash entry', () => {
    let s = reducer(createInitialState(lib()), { type: 'slide/delete', presentationId: 'p', slideIds: ['nope'], occurredAt: 5 });
    expect(s.library.trash ?? []).toEqual([]);
    s = reducer(s, { type: 'slide/delete', presentationId: 'p', slideIds: ['B', 'B', 'nope'], occurredAt: 6 });
    expect(s.library.trash).toHaveLength(1);
    expect(s.library.trash![0].slides!.map((x) => x.slide.id)).toEqual(['B']);
    s = reducer(s, { type: 'slide/delete', presentationId: 'p', slideIds: [], seqs: [0, 0, 42], occurredAt: 7 });
    expect(s.library.trash![1].slides!.map((x) => x.slide.id)).toEqual(['A']);
  });
});

describe('a01bc8f8: Change Shape and gallery icons', () => {
  it('a shape takes the new preset and drops its adjustments and edited outline', () => {
    const el: SlideElement = { id: 's', kind: 'shape', shape: 'roundRect', adj: [0.2], radius: 12, path: 'M0 0L1 1', pathW: 1, pathH: 1, x: 0, y: 0, w: 10, h: 10 };
    const out = changeShape(el, 'ellipse');
    expect(out).toMatchObject({ id: 's', kind: 'shape', shape: 'ellipse' });
    expect([out.adj, out.radius, out.path, out.pathW, out.pathH]).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it('an icon from 삽입 › 아이콘 is not reshaped into a preset that still claims to be an icon', () => {
    const icon = makeIcon('star');
    expect(changeShape(icon, 'ellipse')).toBe(icon);
  });

  it('도형 모양 변경 goes through changeShape for the selected shapes', () => {
    const src = readFileSync(join(__dirname, '../src/ui/ppt/tabsContext.tsx'), 'utf8');
    expect(src).toContain('<MenuHead>도형 모양 변경</MenuHead>');
    expect(src).toMatch(/changeShape\(e, n\)/);
  });
});

describe('be6c83ac: the photo album lays out a metafile with its own aspect', () => {
  const dir = join(__dirname, 'fixtures/real/metafile');
  const O: AlbumOptions = { per: 1, titles: false, frame: '', captions: false };

  it.each([['lo-shapes.emf', ''], ['lo-picture.emf', 'image/emf'], ['lo-shapes.wmf', 'image/x-wmf'], ['lo-hatch.wmf', 'application/octet-stream']])('%s (%j) is sized from its frame', async (name, type) => {
    const bytes = readFileSync(join(dir, name));
    const size = await metafileBlobSize(new File([bytes], name, { type }));
    expect(size).toEqual(metafileSize(bytes));
    expect(size!.width).toBeGreaterThan(0);
    // The album frame keeps that aspect, not 4:3.
    const [slide] = albumSlides([{ mediaId: 'm', name, w: size!.width, h: size!.height }], O, 'G', 'al');
    const pic = slide.elements!.find((e) => e.kind === 'image')!;
    expect(pic.w / pic.h).toBeCloseTo(size!.width / size!.height, 2);
  });

  it('a raster picture or a file that is not a metafile is left to the image decoder', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(40).fill(0)]);
    expect(await metafileBlobSize(new File([png], 'a.png', { type: 'image/png' }))).toBeNull();
    expect(await metafileBlobSize(new File([png], 'fake.emf', { type: '' }))).toBeNull();
    expect(fitIn(400, 300)).toEqual([400, 300]);
  });

  it('the 사진 앨범 dialog sizes pictures through metafileBlobSize first', () => {
    const src = readFileSync(join(__dirname, '../src/ui/ppt/albumDialog.tsx'), 'utf8');
    expect(src).toMatch(/metafileBlobSize\(file, file\.name\)/);
  });
});
