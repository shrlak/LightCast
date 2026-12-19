// Design › 이 프레젠테이션: the look a presentation had when it was opened, so the Design tab's theme gallery and its
// 색 / 글꼴 menus can bring it back after another theme, colour scheme or font was applied (DeckCraft 56d14985,
// 96f86e6d, cd722c8f, 413ecabe, da44adbe).
//
// LightCast has one master per presentation, so the entry belongs to its presentation (by id). Its "theme" is what the
// Design tab changes as a whole: the text theme (themeId), the colour scheme, the theme fonts (the font scheme and the
// fonts the slides and their text objects carried), the Effects variant and the presentation's and master's background
// — the theme media is a background picture or video. The capture lives in memory only: saving does not change it, and
// neither does Undo.
import type { Background, Library, MediaMeta, Presentation, Slide, SlideElement } from './types';
import { officeFont } from './fonts';
import type { FontScheme } from './themeStyles';

/** A picture or video a captured background shows, with its bytes when they could be read. */
export interface OpenedMedia { meta: MediaMeta; blob?: Blob }

export interface OpenedFonts {
  scheme?: FontScheme;
  /** Slide id → its own `style.fontFamily` (undefined: none). */
  slides: Record<string, string | undefined>;
  /** `slideId/elementId` → the text object's `fontFamily`. */
  elements: Record<string, string | undefined>;
  /** The font most of the slides / text objects carried: what slides and objects added since get. */
  slideBody?: string;
  elementBody?: string;
}

export interface OpenedTheme {
  presentationId: string;
  /** The text theme's name when opened (the tile's tooltip). */
  name: string;
  themeId: string;
  colorScheme?: string;
  fonts: OpenedFonts;
  themeEffects?: Presentation['themeEffects'];
  background?: Background;
  masterBackground?: Background;
  media: OpenedMedia[];
  /** Captured media id → the library id it was restored as (re-added under a new id, or an identical file reused). */
  aliases: Record<string, string>;
}

const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const hasFont = (e: SlideElement) => (e.kind === 'text' || e.kind === 'shape' || e.kind === 'table') && !e.master;
const isHeading = (e: SlideElement) => e.kind === 'text' && e.placeholder === 'title';
const elKey = (s: Slide, e: SlideElement) => `${s.id}/${e.id}`;
const mediaOf = (b: Background | undefined) => (b?.kind === 'media' ? b.mediaId : null);

function mostCommon(values: (string | undefined)[]): string | undefined {
  const n = new Map<string | undefined, number>();
  values.forEach((v) => n.set(v, (n.get(v) ?? 0) + 1));
  let best: string | undefined, top = 0;
  n.forEach((c, v) => { if (c > top) { best = v; top = c; } });
  return best;
}

/** The presentation's look as opened. */
export function captureOpenedTheme(p: Presentation, lib: Pick<Library, 'themes' | 'media'>): OpenedTheme {
  const slides: OpenedFonts['slides'] = {}, elements: OpenedFonts['elements'] = {};
  for (const s of p.slides) {
    slides[s.id] = s.style?.fontFamily;
    for (const e of s.elements ?? []) if (hasFont(e)) elements[elKey(s, e)] = e.fontFamily;
  }
  const ids = [mediaOf(p.background), mediaOf(p.master?.background)].filter((x): x is string => !!x);
  return {
    presentationId: p.id,
    name: lib.themes.find((t) => t.id === p.themeId)?.name ?? '',
    themeId: p.themeId,
    colorScheme: p.colorScheme,
    fonts: { scheme: clone(p.fontScheme), slides, elements, slideBody: mostCommon(Object.values(slides)), elementBody: mostCommon(Object.values(elements)) },
    themeEffects: p.themeEffects,
    background: clone(p.background),
    masterBackground: clone(p.master?.background),
    media: [...new Set(ids)].flatMap((id) => { const m = lib.media.find((x) => x.id === id); return m ? [{ meta: clone(m) }] : []; }),
    aliases: {},
  };
}

/** Whether the opened presentation used fonts of its own (a font scheme, or fonts on its slides or text). */
export const hasOpenedFonts = (o: OpenedTheme) => !!o.fonts.scheme || Object.values(o.fonts.slides).some(Boolean) || Object.values(o.fonts.elements).some(Boolean);

/**
 * Whether the theme gallery needs a tile of its own for the opened look: one of the library's text themes
 * already brings back a look that is only that theme (DeckCraft: no extra tile for a built-in theme).
 */
export const showsInThemeGallery = (o: OpenedTheme) =>
  o.colorScheme !== undefined || hasOpenedFonts(o) || o.themeEffects !== undefined || !!o.background || !!o.masterBackground;

const aliased = (b: Background | undefined, aliases: Record<string, string>, missing: string[] = []): Background | undefined => {
  if (b?.kind !== 'media') return clone(b);
  if (missing.includes(b.mediaId)) return undefined;
  return { ...clone(b), mediaId: aliases[b.mediaId] ?? b.mediaId };
};

export const openedColorsApplied = (o: OpenedTheme, p: Presentation) => (o.colorScheme ?? null) === (p.colorScheme ?? null);

export function openedFontsApplied(o: OpenedTheme, p: Presentation): boolean {
  if (!same(o.fonts.scheme, p.fontScheme)) return false;
  for (const s of p.slides) {
    if (s.id in o.fonts.slides && (o.fonts.slides[s.id] ?? null) !== (s.style?.fontFamily ?? null)) return false;
    for (const e of s.elements ?? []) {
      const k = elKey(s, e);
      if (hasFont(e) && k in o.fonts.elements && (o.fonts.elements[k] ?? null) !== (e.fontFamily ?? null)) return false;
    }
  }
  return true;
}

/** Whether the presentation shows its opened look again (media restored under another id count as the same). */
export const openedThemeApplied = (o: OpenedTheme, p: Presentation) =>
  o.themeId === p.themeId && openedColorsApplied(o, p) && openedFontsApplied(o, p) && (o.themeEffects ?? null) === (p.themeEffects ?? null)
  && same(aliased(o.background, o.aliases), p.background) && same(aliased(o.masterBackground, o.aliases), p.master?.background);

/** 색 › 이 프레젠테이션: the opened colour scheme alone (null: already so). */
export const restoreOpenedColors = (o: OpenedTheme, p: Presentation): Partial<Presentation> | null =>
  openedColorsApplied(o, p) ? null : { colorScheme: o.colorScheme };

/** 글꼴 › 이 프레젠테이션: the opened theme fonts alone, on the slides and text objects (null: already so). */
export function restoreOpenedFonts(o: OpenedTheme, p: Presentation): Partial<Presentation> | null {
  if (openedFontsApplied(o, p)) return null;
  const { scheme, slides, elements } = o.fonts;
  const major = scheme && officeFont(scheme.major), minor = scheme && officeFont(scheme.minor);
  const elFont = (s: Slide, e: SlideElement): { font?: string; keep: boolean } => {
    const k = elKey(s, e);
    if (k in elements) return { font: elements[k], keep: false };
    if (scheme) return { font: isHeading(e) ? major : minor, keep: false };
    return o.fonts.elementBody ? { font: o.fonts.elementBody, keep: false } : { keep: true };
  };
  return {
    fontScheme: clone(scheme),
    slides: p.slides.map((s) => {
      const font = s.id in slides ? slides[s.id] : (minor ?? o.fonts.slideBody);
      const style = { ...(s.style ?? {}) };
      if (font) style.fontFamily = font; else delete style.fontFamily;
      const els = s.elements?.map((e) => {
        if (!hasFont(e)) return e;
        const f = elFont(s, e);
        if (f.keep || (f.font ?? null) === (e.fontFamily ?? null)) return e;
        const next = { ...e };
        if (f.font) next.fontFamily = f.font; else delete next.fontFamily;
        return next;
      });
      return { ...s, style: Object.keys(style).length ? style : undefined, elements: els };
    }),
  };
}

/** Where each captured picture or video comes from on a restore. */
export interface MediaPlan {
  /** Captured id → library id to use. */
  aliases: Record<string, string>;
  /** Files to put back in the library (under the captured id, or a new one when that id now names another file). */
  add: { meta: MediaMeta; blob: Blob }[];
  /** Captured ids that could not be brought back (no bytes were read): their background is left out. */
  missing: string[];
}

/**
 * Plans the theme media of a restore (DeckCraft cd722c8f, 413ecabe): a file still in the library under its id is used
 * as is; else an identical file already there (any id) is reused rather than added twice; else the captured bytes are
 * added back — under a new id when the old one now names a different file, so that file is left alone.
 * `sameContent(m, id)` says whether the library file `id` holds `m`'s bytes.
 */
export async function planOpenedMedia(
  o: OpenedTheme, library: MediaMeta[], sameContent: (m: OpenedMedia, id: string) => Promise<boolean>, newId: () => string,
): Promise<MediaPlan> {
  const plan: MediaPlan = { aliases: {}, add: [], missing: [] };
  const taken = new Set(library.map((m) => m.id));
  for (const m of o.media) {
    const id = m.meta.id;
    if (taken.has(id) && await sameContent(m, id)) { plan.aliases[id] = id; continue; }
    let reuse: string | null = null;
    for (const x of library) if (x.id !== id && x.type === m.meta.type && await sameContent(m, x.id)) { reuse = x.id; break; }
    if (reuse) { plan.aliases[id] = reuse; continue; }
    if (!m.blob) { plan.missing.push(id); continue; }
    let next = id;
    while (taken.has(next)) next = newId();
    taken.add(next);
    plan.add.push({ meta: { ...clone(m.meta), id: next }, blob: m.blob });
    plan.aliases[id] = next;
  }
  return plan;
}

/** 테마 › 이 프레젠테이션: the whole opened look, with the media as `plan` places it (null: already so). */
export function restoreOpenedTheme(o: OpenedTheme, p: Presentation, plan: Pick<MediaPlan, 'aliases' | 'missing'> = { aliases: o.aliases, missing: [] }): Partial<Presentation> | null {
  const withPlan = { ...o, aliases: { ...o.aliases, ...plan.aliases } };
  if (!plan.missing.length && openedThemeApplied(withPlan, p)) return null;
  const fonts = restoreOpenedFonts(o, p);
  const masterBackground = aliased(o.masterBackground, withPlan.aliases, plan.missing);
  return {
    themeId: o.themeId,
    colorScheme: o.colorScheme,
    themeEffects: o.themeEffects,
    background: aliased(o.background, withPlan.aliases, plan.missing),
    ...(p.master || masterBackground ? { master: { ...(p.master ?? { elements: [] }), background: masterBackground } } : {}),
    ...(fonts ?? {}),
  };
}

// ---------------------------------------------------------------- this session's captures

const opened = new Map<string, OpenedTheme>();
const listeners = new Set<() => void>();
let version = 0;
const changed = () => { version++; listeners.forEach((f) => f()); };
export const subscribeOpenedThemes = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const openedThemesVersion = () => version;

/** Captures the presentation's look the first time it is opened in this session; later calls keep the first capture. */
export function rememberOpenedTheme(p: Presentation, lib: Pick<Library, 'themes' | 'media'>): OpenedTheme {
  const had = opened.get(p.id);
  if (had) return had;
  const o = captureOpenedTheme(p, lib);
  opened.set(p.id, o);
  changed();
  return o;
}
export const openedThemeOf = (presentationId: string | undefined | null) => (presentationId ? opened.get(presentationId) ?? null : null);
/** After a restore placed the media under other ids. */
export function noteOpenedAliases(o: OpenedTheme, aliases: Record<string, string>) { Object.assign(o.aliases, aliases); changed(); }
export function forgetOpenedThemes() { opened.clear(); changed(); }
