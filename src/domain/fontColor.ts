/**
 * 홈 › 글꼴 색's split button (DeckCraft 7c1ea5ea, 84da6a25): the main part applies the colour last picked from
 * its menu and the icon's bar shows that colour; until a colour is picked it is PowerPoint's dark red. A 테마 색
 * pick is remembered as a theme reference (slot and shade), not as its hex, and resolved through the colour scheme
 * the slide's text resolves against, so after 디자인 › 색 changes the scheme the bar and the button follow it.
 */

/** PowerPoint's 글꼴 색 before anything is picked: 진한 빨강. */
export const DEFAULT_FONT_COLOR = '#C00000';

/** A 테마 색 chip: the palette slot (`accent1`, …) and the shade (`-1` for the slot's own colour). */
export interface ThemeColorRef { slot: string; shade: number }

/** The colour last picked from 글꼴 색's menu: a theme reference, or a plain colour (표준 색, 다른 색…, 스포이트). */
export type LastFontColor = { theme: ThemeColorRef; hex: string } | { hex: string };

/** The part of the engine's colour palette a theme reference resolves through. */
export interface SchemePalette { theme: { slot: string; hex: string; shades: { hex: string }[] }[] }

/** What a pick from the menu remembers: the theme reference when the chip was a 테마 색 one, else the colour. */
export function rememberFontColor(hex: string, ref?: ThemeColorRef | null): LastFontColor {
  return ref ? { theme: { slot: ref.slot, shade: ref.shade }, hex } : { hex };
}

/** The palette's colour for a theme reference, or null when the scheme has no such slot or shade. */
export function resolveThemeColor(ref: ThemeColorRef, palette: SchemePalette | null | undefined): string | null {
  const slot = palette?.theme.find((t) => t.slot === ref.slot);
  if (!slot) return null;
  return ref.shade < 0 ? slot.hex : slot.shades[ref.shade]?.hex ?? null;
}

/**
 * The colour 글꼴 색's bar shows and its main part applies: the last pick (a theme reference through `palette`, the
 * current slide's scheme; the colour it had when picked if that scheme lacks the slot), or the dark red default.
 */
export function fontColorButton(last: LastFontColor | null | undefined, palette: SchemePalette | null | undefined): string {
  if (!last) return DEFAULT_FONT_COLOR;
  if ('theme' in last) return resolveThemeColor(last.theme, palette) ?? last.hex;
  return last.hex;
}


/**
 * The app's one remembered 글꼴 색 (DeckCraft keeps it on the app): shared by the ribbon's 글꼴 group and the side
 * panels, and kept while the selection has no text and the group is not shown.
 */
let lastFontColor: LastFontColor | null = null;
const listeners = new Set<() => void>();
export const getLastFontColor = (): LastFontColor | null => lastFontColor;
export function setLastFontColor(next: LastFontColor | null): void {
  lastFontColor = next;
  for (const l of listeners) l();
}
export function subscribeLastFontColor(l: () => void): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
