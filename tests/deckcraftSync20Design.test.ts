// DeckCraft sync 20, Design tab: the opened presentation's theme stays in the theme gallery and in the 색 / 글꼴
// menus as 이 프레젠테이션, so it can be brought back after another one was applied (56d14985); its colours and
// fonts come back on their own (96f86e6d); its background media come back without touching another file that took
// the id (cd722c8f), reusing an identical file already in the library (413ecabe); the gallery entry is offered only
// when a plain library theme can't bring the look back (da44adbe's `opened.theme` is null then).
import { beforeEach, describe, expect, it } from 'vitest';
import {
  captureOpenedTheme, forgetOpenedThemes, openedColorsApplied, openedFontsApplied, openedThemeApplied, openedThemeOf, planOpenedMedia,
  rememberOpenedTheme, restoreOpenedColors, restoreOpenedFonts, restoreOpenedTheme, showsInThemeGallery, type OpenedMedia,
} from '../src/domain/openedTheme';
import { applyFontScheme } from '../src/domain/themeStyles';
import type { Library, MediaMeta, Presentation, Slide } from '../src/domain/types';

const themes = [{ id: 'classic', name: '클래식' }, { id: 'modern', name: '모던' }] as Library['themes'];
const slides = (): Slide[] => [
  { id: 's1', group: 'S', text: '', style: { fontFamily: '"Georgia", serif' }, elements: [
    { id: 't', kind: 'text', placeholder: 'title', text: '제목', fontFamily: '"Georgia", serif' },
    { id: 'b', kind: 'text', text: '본문', fontFamily: '"Arial", sans-serif' },
  ] },
  { id: 's2', group: 'S', text: '' },
] as Slide[];
const deck = (extra: Partial<Presentation> = {}): Presentation => ({
  id: 'p1', title: '열린 파일', themeId: 'classic', slides: slides(), colorScheme: 'Blue',
  background: { kind: 'media', mediaId: 'bg', mediaType: 'image', fit: 'cover' },
  master: { elements: [], background: { kind: 'color', value: '#102030' } }, ...extra,
} as Presentation);
const swatch = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' });
const pasted = new Blob([new Uint8Array([9, 9, 9, 9, 9])], { type: 'image/png' });
const lib = (media: MediaMeta[] = [{ id: 'bg', name: 'swatch.png', type: 'image' }]) => ({ themes, media });
const edit = (p: Presentation, patch: Partial<Presentation> | null): Presentation => ({ ...p, ...(patch ?? {}) });
/** Another theme, colour scheme, font and background, as the Design tab applies them. */
const restyle = (p: Presentation) => edit(edit(p, { themeId: 'modern', colorScheme: 'Red', background: { kind: 'color', value: '#ffffff' }, themeEffects: 'intense', master: { elements: [] } }),
  applyFontScheme(p, { name: 'Inter', major: 'Inter', minor: 'Inter' }));

describe('the opened presentation theme (DeckCraft 56d14985)', () => {
  beforeEach(() => forgetOpenedThemes());

  it('captures theme, colours, fonts, effects and backgrounds; Undo and saving do not change the capture', () => {
    const p = deck();
    const o = rememberOpenedTheme(p, lib());
    expect(o).toMatchObject({ presentationId: 'p1', name: '클래식', themeId: 'classic', colorScheme: 'Blue', masterBackground: { kind: 'color', value: '#102030' } });
    expect(o.media.map((m) => m.meta.id)).toEqual(['bg']);
    expect(o.fonts.slides).toEqual({ s1: '"Georgia", serif', s2: undefined });
    // A later edit of the same presentation keeps the first capture.
    const later = restyle(p);
    expect(rememberOpenedTheme(later, lib())).toBe(o);
    expect(o.themeId).toBe('classic');
    expect(openedThemeApplied(o, p)).toBe(true);
    expect(openedThemeApplied(o, later)).toBe(false);
  });

  it('restores the whole look after another theme, and is a no-op when it is already applied', () => {
    const p = deck();
    const o = captureOpenedTheme(p, lib());
    const later = restyle(p);
    const back = edit(later, restoreOpenedTheme(o, later));
    expect(back.themeId).toBe('classic');
    expect(back.colorScheme).toBe('Blue');
    expect(back.themeEffects).toBeUndefined();
    expect(back.background).toEqual(p.background);
    expect(back.master?.background).toEqual(p.master?.background);
    expect(back.fontScheme).toBeUndefined();
    expect(back.slides.map((s) => s.style?.fontFamily)).toEqual(['"Georgia", serif', undefined]);
    expect(back.slides[0].elements?.map((e) => e.fontFamily)).toEqual(['"Georgia", serif', '"Arial", sans-serif']);
    expect(openedThemeApplied(o, back)).toBe(true);
    expect(restoreOpenedTheme(o, back)).toBeNull();
  });

  it('belongs to its presentation', () => {
    rememberOpenedTheme(deck(), lib());
    rememberOpenedTheme(deck({ id: 'p2', themeId: 'modern', colorScheme: undefined, background: undefined, master: undefined, slides: [{ id: 'x', group: 'S', text: '' }] as Slide[] }), lib());
    expect(openedThemeOf('p1')?.themeId).toBe('classic');
    expect(openedThemeOf('p2')?.themeId).toBe('modern');
    expect(openedThemeOf('p3')).toBeNull();
    expect(openedThemeOf(null)).toBeNull();
  });

  it('offers a gallery tile only when a library theme alone cannot bring the look back', () => {
    expect(showsInThemeGallery(captureOpenedTheme(deck(), lib()))).toBe(true);
    const plain = deck({ colorScheme: undefined, background: undefined, master: undefined, slides: [{ id: 'x', group: 'S', text: '' }] as Slide[] });
    expect(showsInThemeGallery(captureOpenedTheme(plain, lib()))).toBe(false);
  });
});

describe('opened colours and fonts on their own (DeckCraft 96f86e6d)', () => {
  it('colours come back without touching fonts, and fonts without touching colours', () => {
    const p = deck();
    const o = captureOpenedTheme(p, lib());
    const later = restyle(p);
    const colors = edit(later, restoreOpenedColors(o, later));
    expect(colors.colorScheme).toBe('Blue');
    expect(colors.fontScheme?.name).toBe('Inter');
    expect(openedColorsApplied(o, colors)).toBe(true);
    expect(openedFontsApplied(o, colors)).toBe(false);
    expect(restoreOpenedColors(o, colors)).toBeNull();

    const fonts = edit(later, restoreOpenedFonts(o, later));
    expect(fonts.colorScheme).toBe('Red');
    expect(fonts.themeId).toBe('modern');
    expect(fonts.fontScheme).toBeUndefined();
    expect(fonts.slides[0].elements?.[1].fontFamily).toBe('"Arial", sans-serif');
    expect(openedFontsApplied(o, fonts)).toBe(true);
    expect(restoreOpenedFonts(o, fonts)).toBeNull();
  });

  it('an opened font scheme also reaches slides and text added since', () => {
    const p = applyFontScheme(deck(), { name: '나눔', major: 'Nanum Myeongjo', minor: 'Nanum Gothic' });
    const opened = edit(deck(), p);
    const o = captureOpenedTheme(opened, lib());
    let later = edit(opened, { slides: [...opened.slides, { id: 's3', group: 'S', text: '', elements: [{ id: 'n', kind: 'text', placeholder: 'title', text: '새 제목' }] } as Slide] });
    later = edit(later, applyFontScheme(later, { name: 'Inter', major: 'Inter', minor: 'Inter' }));
    const back = edit(later, restoreOpenedFonts(o, later));
    expect(back.fontScheme).toEqual({ name: '나눔', major: 'Nanum Myeongjo', minor: 'Nanum Gothic' });
    expect(back.slides[2].style?.fontFamily).toBe(opened.slides[1].style?.fontFamily);
    expect(back.slides[2].elements?.[0].fontFamily).toBe(opened.slides[0].elements?.[0].fontFamily);
  });
});

describe('theme media on a restore (DeckCraft cd722c8f, 413ecabe)', () => {
  const files = (map: Record<string, Blob>) => async (m: OpenedMedia, id: string) => {
    const b = map[id];
    if (!m.blob) return id === m.meta.id;
    return !!b && new Uint8Array(await b.arrayBuffer()).join() === new Uint8Array(await m.blob.arrayBuffer()).join();
  };
  const captured = () => { const o = captureOpenedTheme(deck(), lib()); o.media[0].blob = swatch; return o; };
  let n = 0;
  const newId = () => `m_new${++n}`;

  it('uses the file still in the library under its id', async () => {
    const o = captured();
    const plan = await planOpenedMedia(o, lib().media, files({ bg: swatch }), newId);
    expect(plan).toEqual({ aliases: { bg: 'bg' }, add: [], missing: [] });
  });

  it('re-adds a removed file under a new id when another file took its id, and leaves that file alone', async () => {
    const o = captured();
    const library: MediaMeta[] = [{ id: 'bg', name: 'pasted.png', type: 'image' }];
    const plan = await planOpenedMedia(o, library, files({ bg: pasted }), newId);
    expect(plan.add).toHaveLength(1);
    const id = plan.add[0].meta.id;
    expect(id).not.toBe('bg');
    expect(plan.add[0].meta.name).toBe('swatch.png');
    expect(plan.aliases).toEqual({ bg: id });
    const later = restyle(deck());
    const back = edit(later, restoreOpenedTheme(o, later, plan));
    expect(back.background).toMatchObject({ kind: 'media', mediaId: id });
    // Applied counts the re-added file as the opened one once its id is noted.
    Object.assign(o.aliases, plan.aliases);
    expect(openedThemeApplied(o, back)).toBe(true);
    expect(restoreOpenedTheme(o, back, { aliases: plan.aliases, missing: [] })).toBeNull();
  });

  it('re-adds a removed file under its own id when that id is free', async () => {
    const plan = await planOpenedMedia(captured(), [], files({}), newId);
    expect(plan.add.map((a) => a.meta.id)).toEqual(['bg']);
  });

  it('reuses an identical file already in the library under another id instead of adding it again', async () => {
    const o = captured();
    const library: MediaMeta[] = [{ id: 'other', name: 'pasted.png', type: 'image' }, { id: 'reused', name: 'reused.png', type: 'image' }];
    const plan = await planOpenedMedia(o, library, files({ other: pasted, reused: swatch }), newId);
    expect(plan).toEqual({ aliases: { bg: 'reused' }, add: [], missing: [] });
    const later = restyle(deck());
    expect(edit(later, restoreOpenedTheme(o, later, plan)).background).toMatchObject({ mediaId: 'reused' });
  });

  it('leaves out a background whose bytes could not be read, and restores the rest', async () => {
    const o = captureOpenedTheme(deck(), lib());
    const plan = await planOpenedMedia(o, [], files({}), newId);
    expect(plan.missing).toEqual(['bg']);
    const later = restyle(deck());
    const back = edit(later, restoreOpenedTheme(o, later, plan));
    expect(back.background).toBeUndefined();
    expect(back.themeId).toBe('classic');
    expect(back.master?.background).toEqual({ kind: 'color', value: '#102030' });
  });
});
