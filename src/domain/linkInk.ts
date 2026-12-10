// The colour a text hyperlink is drawn in, kept readable on what is behind it (DeckCraft #2322 / #2345:
// 413e36fc, f2a1ebd1, 56668b8c, 47da4dc4, adff1d22, 93c2f0f4).
//
// LightCast draws a link in an automatic colour picked by the text box's text colour (PowerPoint's
// #0563c1 on light text boxes, a lighter #8ab4f8 under light text, `linkColorFor` in ui/runStyle.ts),
// or in a hyperlink colour someone picked (a theme's `linkColor`). On a shape filled with a colour
// close to that blue (Accent 1 #4472c4, say) the automatic colour can vanish, so:
//   - what is behind the link is an opaque run highlight, else the shape's own opaque solid fill;
//     a translucent highlight hides what really shows through, so the link keeps its colour;
//   - an automatic colour that reads below 4.5 : 1 there becomes the other link blue when that reads,
//     else the box's text colour when that reads, else black or white, whichever reads best;
//   - a colour someone picked is kept whatever the contrast, unless it is transparent: a link is never
//     drawn in invisible ink.

export interface Rgba { r: number; g: number; b: number; a: number }

/** PowerPoint's hyperlink blue on light text boxes and the lighter one LightCast uses under light text. */
export const LINK_BLUE = '#0563c1';
export const LINK_BLUE_LIGHT = '#8ab4f8';
/** WCAG AA for normal text, the threshold DeckCraft uses. */
export const LINK_CONTRAST = 4.5;

/** A CSS colour LightCast stores (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()` / `rgba()`, `transparent`) → RGBA, or null. */
export function parseColor(c: string | undefined): Rgba | null {
  if (!c) return null;
  const s = c.trim().toLowerCase();
  if (s === 'transparent' || s === 'none') return { r: 0, g: 0, b: 0, a: 0 };
  const hex = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
  if (hex) {
    let h = hex[1];
    if (h.length <= 4) h = [...h].map((x) => x + x).join('');
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (fn) {
    const alpha = fn[4] === undefined ? 1 : fn[4].endsWith('%') ? parseFloat(fn[4]) / 100 : parseFloat(fn[4]);
    return { r: +fn[1], g: +fn[2], b: +fn[3], a: Math.max(0, Math.min(1, alpha)) };
  }
  return null;
}

const opaque = (c: Rgba | null): c is Rgba => !!c && c.a >= 1;

const lum = ({ r, g, b }: Rgba) => {
  const f = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
/** WCAG contrast ratio (alpha ignored, as DeckCraft's `Rgba::contrast`). */
export const contrastOf = (a: Rgba, b: Rgba) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/**
 * What a link's text is read against: an opaque highlight; nothing when the highlight is translucent
 * (what shows through is unknown, so the link keeps its colour); else the shape's opaque solid fill.
 */
export function linkBackground(highlight: string | undefined, fill: string | undefined): string | undefined {
  const h = parseColor(highlight);
  if (h && h.a >= 1) return highlight;
  if (h && h.a > 0) return undefined;
  return opaque(parseColor(fill)) ? fill : undefined;
}

/**
 * The shape's own fill when it is one opaque colour (no picture, pattern or gradient, no transparency);
 * a shape without a fill colour is drawn white, as in `ShapeElement`.
 */
export function solidFillOf(el: { fill?: string; fillImage?: string; pattern?: unknown; gradient?: unknown; gradientStops?: unknown; fillTransparency?: number }): string | undefined {
  if (el.fillImage || el.pattern || el.gradient || el.gradientStops) return undefined;
  if ((el.fillTransparency ?? 0) > 0) return undefined;
  const fill = el.fill ?? '#ffffff';
  return opaque(parseColor(fill)) ? fill : undefined;
}

export interface LinkInk {
  /** The link's colour before the check: the automatic blue, or the picked colour. */
  link: string;
  /** True when someone picked `link` (a theme's hyperlink colour): kept unless it is transparent. */
  picked?: boolean;
  /** What the link is read against (`linkBackground`); undefined: nothing to check. */
  background?: string;
  /** The text box's text colour, a readable alternative its author chose. */
  text?: string;
}

/** The colour to draw the link in (see the header). */
export function readableLinkColor({ link, picked, background, text }: LinkInk): string {
  const bg = parseColor(background);
  if (!opaque(bg)) return link;
  const ink = parseColor(link);
  const reads = (c: Rgba | null) => opaque(c) && contrastOf(c, bg) >= LINK_CONTRAST;
  // A transparent link colour is never readable ink, whoever chose it.
  if (opaque(ink) && (picked || reads(ink))) return link;
  // A transparent candidate is not readable ink either, however dark it is (contrast ignores alpha).
  // A link blue that reads is preferred (the text still looks like a link), then the text colour.
  const passing = (list: (string | undefined)[]) => list
    .filter((c): c is string => !!c && c !== link && reads(parseColor(c)))
    .sort((x, y) => contrastOf(parseColor(y)!, bg) - contrastOf(parseColor(x)!, bg))[0];
  const best = passing([LINK_BLUE, LINK_BLUE_LIGHT]) ?? passing([text]);
  if (best) return best;
  const black = { r: 0, g: 0, b: 0, a: 1 }, white = { r: 255, g: 255, b: 255, a: 1 };
  return contrastOf(black, bg) >= contrastOf(white, bg) ? '#000000' : '#ffffff';
}
