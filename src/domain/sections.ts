// Slide sections (Home › Section): a section is a run of consecutive slides with the same `group`.
import type { Presentation, Slide } from './types';

/**
 * Custom shows with every slide that is no longer in `slides` taken out (DeckCraft slide.delete,
 * section.remove {slides}, review.accept: a deleted slide leaves every custom show). A show left
 * empty is kept, as in DeckCraft; `undefined` stays `undefined`.
 */
export function pruneCustomShows(shows: Presentation['customShows'], slides: Slide[]): Presentation['customShows'] {
  if (!shows?.length) return shows;
  const have = new Set(slides.map((s) => s.id));
  let changed = false;
  const out = shows.map((c) => {
    const ids = c.slideIds.filter((x) => have.has(x));
    if (ids.length === c.slideIds.length) return c;
    changed = true;
    return { ...c, slideIds: ids };
  });
  return changed ? out : shows;
}

/** A slide-list change for `p` with its custom shows kept in step (deleted slides leave them). */
export const slidesPatch = (p: Presentation, slides: Slide[]): Pick<Presentation, 'slides' | 'customShows'> =>
  ({ slides, customShows: pruneCustomShows(p.customShows, slides) });

/**
 * The section (`group`) a slide landing at `at` in `slides` (not yet in it) joins, as DeckCraft's
 * reassign_sections: its own when that matches the slide before or after it (it lines up with an
 * existing section), otherwise the section of the slide just before it (the first section when it
 * opens the deck), so it never splits a section in two.
 */
export function sectionAt(slides: Slide[], at: number, own: string): string {
  const before = slides[at - 1]?.group, after = slides[at]?.group;
  if (own === before || own === after) return own;
  return before ?? after ?? own;
}

/**
 * Slides put in at `at` by 슬라이드 다시 사용, all joining the section of the slide they follow (the first section when
 * they open the deck), as DeckCraft's slide.reuse (ac4198eb): the source deck's section names never start a new
 * section or split one in two. Into an empty deck they keep their own. (DeckCraft 3c58814a, slides reused after a
 * slide in no section joining none, has no LightCast form: every slide is in a section, a run of one `group`.)
 */
export function joinSectionAt(slides: Slide[], at: number, add: Slide[]): Slide[] {
  if (!slides.length || !add.length) return add;
  const group = sectionAt(slides, at, add[0].group);
  return add.map((s) => (s.group === group ? s : { ...s, group, label: undefined }));
}

/**
 * 슬라이드 복제 of the slides `ids` (DeckCraft dab6de98, 284ff982, 7847c638): the copies, in deck order, go as one run
 * right after the last picked slide and all join that slide's section, as PowerPoint does, so every section stays
 * one run. (Before, a copy after each source would have split a section in two; DeckCraft's "slide in no section"
 * cases, aaca86fb and 7847c638, have no LightCast form: every slide is in a section.) A copy moved into another
 * section drops its old part label. Ids not in `slides` are skipped; nothing picked leaves `slides` as is.
 */
export function duplicateSlides(slides: Slide[], ids: string[], newId: () => string): { slides: Slide[]; copies: Slide[] } {
  const pick = new Set(ids);
  const src = slides.filter((s) => pick.has(s.id));
  if (!src.length) return { slides, copies: [] };
  const last = slides.indexOf(src[src.length - 1]);
  const group = slides[last].group;
  const copies = src.map((s) => (s.group === group ? { ...s, id: newId() } : { ...s, id: newId(), group, label: undefined }));
  return { slides: [...slides.slice(0, last + 1), ...copies, ...slides.slice(last + 1)], copies };
}

/**
 * Slides pasted at `at` join the section of the slide they follow, the first section when they open the deck
 * (DeckCraft 14d92926, d179900c); into an empty deck they all go into `fallback`. Their part labels are kept.
 */
export function pastedSlidesAt(slides: Slide[], at: number, add: Slide[], fallback: string): Slide[] {
  const group = slides[at - 1]?.group ?? slides[at]?.group ?? fallback;
  return add.map((s) => (s.group === group ? s : { ...s, group }));
}

/** [start, end) of the section holding slide `id`. */
export function sectionRange(slides: Slide[], id: string): [number, number] | null {
  const i = slides.findIndex((s) => s.id === id);
  if (i < 0) return null;
  const g = slides[i].group;
  let a = i, b = i + 1;
  while (a > 0 && slides[a - 1].group === g) a--;
  while (b < slides.length && slides[b].group === g) b++;
  return [a, b];
}

export function renameSection(slides: Slide[], id: string, name: string): Slide[] {
  const r = sectionRange(slides, id);
  if (!r || !name.trim()) return slides;
  return slides.map((s, i) => (i >= r[0] && i < r[1] ? { ...s, group: name.trim(), label: undefined } : s));
}

/** Remove Section: its slides join the section before (or after, for the first one). */
export function removeSection(slides: Slide[], id: string): Slide[] {
  const r = sectionRange(slides, id);
  if (!r) return slides;
  const into = r[0] > 0 ? slides[r[0] - 1].group : slides[r[1]]?.group;
  if (!into) return slides;
  return slides.map((s, i) => (i >= r[0] && i < r[1] ? { ...s, group: into, label: undefined } : s));
}

/** Remove Section & Slides. */
export const removeSectionAndSlides = (slides: Slide[], id: string): Slide[] => {
  const r = sectionRange(slides, id);
  return r ? slides.filter((_, i) => i < r[0] || i >= r[1]) : slides;
};

/**
 * The current slide after a section edit turned `before` into `after` (DeckCraft section.remove
 * {slides}): the current slide keeps its place by id, wherever it moved; when it was deleted with
 * its section, the slide that took the place of the first deleted one (the last slide when the
 * section ended the deck) becomes current, and `removed` says the selection goes with it.
 */
export function currentAfterSectionEdit(before: Slide[], after: Slide[], currentId: string | null | undefined): { id: string | null; index: number; removed: boolean } {
  const at = currentId ? after.findIndex((s) => s.id === currentId) : -1;
  if (at >= 0) return { id: currentId!, index: at, removed: false };
  const kept = new Set(after.map((s) => s.id));
  const first = before.findIndex((s) => !kept.has(s.id));
  const index = Math.min(Math.max(first, 0), after.length - 1);
  return { id: after[index]?.id ?? null, index, removed: true };
}

/** Remove All Sections: every slide in one section, named after the first. */
export const removeAllSections = (slides: Slide[]): Slide[] => slides.map((s) => ({ ...s, group: slides[0]?.group ?? s.group, label: undefined }));

/** Move Section Up / Down: the section swaps places with the one before / after. */
export function moveSection(slides: Slide[], id: string, dir: -1 | 1): Slide[] {
  const r = sectionRange(slides, id);
  if (!r) return slides;
  const other = dir < 0 ? (r[0] > 0 ? sectionRange(slides, slides[r[0] - 1].id) : null) : (r[1] < slides.length ? sectionRange(slides, slides[r[1]].id) : null);
  if (!other) return slides;
  const [a, b] = dir < 0 ? [other, r] : [r, other];
  return [...slides.slice(0, a[0]), ...slides.slice(b[0], b[1]), ...slides.slice(a[0], a[1]), ...slides.slice(b[1])];
}

/** The sections in order: name, first slide index and slide count. */
export function sections(slides: Slide[]): { name: string; start: number; count: number }[] {
  const out: { name: string; start: number; count: number }[] = [];
  slides.forEach((s, i) => {
    const last = out[out.length - 1];
    if (last && slides[i - 1]?.group === s.group) last.count++;
    else out.push({ name: s.group, start: i, count: 1 });
  });
  return out;
}
