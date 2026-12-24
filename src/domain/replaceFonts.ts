// Home › 바꾸기 ▾ › 글꼴 바꾸기: every use of one font in a presentation becomes another. The dialog belongs to the
// presentation it was opened for (DeckCraft 075d4c3e, 5d81b9c8, e30f58a0): once another presentation is shown, or the
// one it was opened for is deleted, it closes, and a 바꾸기 that still arrives is refused, so a replacement is never
// redirected into the presentation that happens to be current. Pure; src/ui/ppt/dialogs.tsx draws the dialog.
import type { Presentation, Slide } from './types';

export const REPLACE_FONTS_STALE = '글꼴 바꾸기를 연 뒤 프레젠테이션이 바뀌었습니다. 대화 상자를 닫고 다시 여세요.';

/** The fonts the presentation uses: its theme's font, then each slide's own and each object's. */
export function usedFonts(p: Presentation | null | undefined, themeFont?: string): string[] {
  const set = new Set<string>();
  if (themeFont) set.add(themeFont);
  for (const s of p?.slides ?? []) {
    if (s.style?.fontFamily) set.add(s.style.fontFamily);
    for (const e of s.elements ?? []) if (e.fontFamily) set.add(e.fontFamily);
  }
  return [...set];
}

/** The presentation 바꾸기 may change: the one the dialog was opened for, only while it is still the current one. */
export function replaceFontsTarget(owner: string | undefined, current: Presentation | null | undefined): Presentation | null {
  return owner && current && current.id === owner ? current : null;
}

/** Whether a dialog opened for `owner` must close now that `currentId` is shown (another, or none). */
export const replaceFontsStale = (owner: string | undefined, currentId: string | undefined): boolean => !owner || owner !== currentId;

/** The slides with `from` replaced by `to`, and how many places changed. Slides that use the theme's font get the new one on the slide itself. */
export function replaceFontIn(p: Presentation, themeFont: string | undefined, from: string, to: string): { slides: Slide[]; count: number } {
  let count = 0;
  const theme = themeFont === from;
  const slides = p.slides.map((s) => {
    const els = s.elements?.map((e) => (e.fontFamily === from ? (count++, { ...e, fontFamily: to }) : e));
    const own = s.style?.fontFamily === from;
    if (own) count++;
    const viaTheme = theme && !s.style?.fontFamily && !!s.text.trim();
    if (viaTheme) count++;
    return { ...s, ...(els ? { elements: els } : {}), ...(own || viaTheme ? { style: { ...s.style, fontFamily: to } } : {}) };
  });
  return { slides, count };
}
