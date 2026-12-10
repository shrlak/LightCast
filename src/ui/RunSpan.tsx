import { createContext, useContext } from 'react';
import type { TextRun } from '../domain/types';
import { drawnFamily, scriptPieces } from '../domain/fonts';
import { linkBackground } from '../domain/linkInk';
import { linkColorFor, runStyle, runText } from './runStyle';

/** A run's characters, each script in its own typeface: Hangul / CJK in the run's 한글 글꼴 (a:ea), complex scripts in a:cs. */
export function RunChars({ r, text = runText(r.text) }: { r: TextRun; text?: string }) {
  const pieces = scriptPieces(text, r.fontFamilyEa, r.fontFamilyCs);
  if (pieces.length === 1 && !pieces[0].fontFamily) return <>{text}</>;
  return <>{pieces.map((p, i) => (p.fontFamily ? <span key={i} style={{ fontFamily: drawnFamily(p.fontFamily) }}>{p.text}</span> : p.text))}</>;
}

/**
 * The text box a run is drawn in, for its links: the box's text colour, a picked hyperlink colour and the
 * shape's opaque solid fill. The box itself sets `--link-color` for links against that fill; a link run with
 * a highlight of its own is read against the highlight instead (`linkInkOf`).
 */
export interface LinkBox { text?: string; picked?: string; fill?: string }
export const LinkBoxContext = createContext<LinkBox>({});

/** A link run's own colour when it has a highlight (undefined: the box's `--link-color`). */
export function linkInkOf(r: TextRun, box: LinkBox): string | undefined {
  if (!r.link || !r.highlight) return undefined;
  return linkColorFor(box.text, box.picked, linkBackground(r.highlight, box.fill));
}

/** A run of text with its own formatting; a link carries its address for the slide show to open on a click. */
export function RunSpan({ r }: { r: TextRun }) {
  const ink = linkInkOf(r, useContext(LinkBoxContext));
  const style = runStyle(r);
  return <span style={ink ? { ...style, color: ink } : style} {...(r.link ? { 'data-link': r.link, title: r.link } : {})}><RunChars r={r} /></span>;
}
