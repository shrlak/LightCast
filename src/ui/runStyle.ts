import type { CSSProperties } from 'react';
import type { TextRun } from '../domain/types';
import { softToNewline } from '../domain/textFormat';
import { BOLD_WEIGHT, REGULAR_WEIGHT, nearestWeight } from '../domain/fontWeight';
import { drawnFamily } from '../domain/fonts';
import { LINK_BLUE, LINK_BLUE_LIGHT, readableLinkColor } from '../domain/linkInk';

/** A run's own character formatting, over its text box's (size, weight, slant, lines, colour, raised / lowered). */
export const runStyle = (r: TextRun): CSSProperties => ({
  fontSize: r.baseline ? `${r.fontSize ? r.fontSize * 0.62 : 0.62 * 100}${r.fontSize ? 'px' : '%'}` : r.fontSize,
  verticalAlign: r.baseline === 'super' ? 'super' : r.baseline === 'sub' ? 'sub' : undefined,
  fontWeight: r.weight !== undefined ? nearestWeight(r.weight) : r.bold === undefined ? undefined : r.bold ? BOLD_WEIGHT : REGULAR_WEIGHT,
  fontStyle: r.italic === undefined ? undefined : r.italic ? 'italic' : 'normal',
  textDecoration: [(r.underline || r.link) && 'underline', r.strike && 'line-through'].filter(Boolean).join(' ') || undefined,
  // A link is drawn in the theme's hyperlink colour (set as --link-color on the text box), as PowerPoint does.
  color: r.link ? 'var(--link-color, #0563c1)' : r.color,
  fontFamily: drawnFamily(r.fontFamily),
  backgroundColor: r.highlight,
  letterSpacing: r.letterSpacing || undefined,
  textTransform: r.caps === 'all' ? 'uppercase' : undefined,
  fontVariantCaps: r.caps === 'small' ? 'small-caps' : undefined,
});

/** What a run's characters draw: a soft line break (Shift+Enter, \v) is a line break inside the paragraph. */
export const runText = softToNewline;

/** The automatic hyperlink colour for text of colour `text`: PowerPoint's blue on light, a lighter blue under light text. */
export function autoLinkColor(text: string | undefined): string {
  const m = /^#?([0-9a-f]{6})/i.exec(text ?? '#ffffff');
  if (!m) return LINK_BLUE_LIGHT;
  const n = parseInt(m[1], 16), lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.5 ? LINK_BLUE_LIGHT : LINK_BLUE;
}

/**
 * The hyperlink colour of a text box with text colour `text`: the picked `theme` colour, else the automatic
 * one, kept readable on `background` (an opaque highlight or the shape's solid fill, see domain/linkInk.ts).
 */
export function linkColorFor(text: string | undefined, theme?: string, background?: string): string {
  return readableLinkColor({ link: theme || autoLinkColor(text), picked: !!theme, background, text });
}
