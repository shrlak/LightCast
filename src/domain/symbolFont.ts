// Symbol fonts (Wingdings, Symbol, Webdings, Monotype Sorts): their characters are codes 0x20–0xFF, stored either as
// the code itself or at U+F000 + code (private use). Few computers have these fonts — a Mac or a phone has none, and
// a browser draws a private-use code as an empty box — so bullets and `a:sym` runs in them are drawn with a Unicode
// look-alike, as DeckCraft does (crates/text/src/symbol.rs: map_symbol_bullet, symbol_fallback_char; 6cee207f,
// 29296c87, 77d0ad61, f3de3f71).

/** Is `family` a symbol font (characters at U+F000 + code)? */
export function isSymbolFont(family: string | undefined): boolean {
  const f = (family ?? '').trim().replace(/^["']|["']$/g, '').toLowerCase();
  return f.startsWith('wingdings') || f === 'symbol' || f.startsWith('webdings') || f.startsWith('marlett') || f.startsWith('monotype sorts');
}

const isPua = (cp: number) => cp >= 0xf000 && cp <= 0xf0ff;

/** The Unicode bullet for a symbol-font bullet character `c` in typeface `font` (Wingdings, Symbol…), else `c`'s first character. */
export function symbolBullet(c: string, font?: string): string {
  const f = (font ?? '').trim().toLowerCase();
  const first = [...c][0] ?? '•';
  const cp = first.codePointAt(0)!;
  const code = cp & 0xff;
  if (f.startsWith('webdings')) return ({ 0x6e: '●', 0x67: '■', 0x61: '✓', 0x72: '✕', 0x33: '◀', 0x34: '▶', 0x35: '▲', 0x36: '▼' } as Record<number, string>)[code] ?? '•';
  // Only the legacy symbol fonts: "Noto Sans Symbols" and the like are Unicode fonts whose characters are drawn as
  // they are. Private-use codes are mapped when no font is named.
  const sorts = f.startsWith('monotype sorts') && (cp < 0x100 || isPua(cp));
  if (!(f.includes('wingdings') || sorts || f === 'symbol' || (!font && isPua(cp)))) return first;
  // Wingdings 2 and 3 put different shapes at the same codes.
  if (f.startsWith('wingdings 2')) {
    if (code === 0x97 || code === 0x98) return '●';
    if (code >= 0x9e && code <= 0xa1) return '■';
    if (code >= 0xa2 && code <= 0xa5) return '◆';
    if (code >= 0xea && code <= 0xf3) return '★';
    if (code >= 0xb7 && code <= 0xbf) return '○';
    return code === 0x50 ? '✓' : '•';
  }
  if (f.startsWith('wingdings 3')) return ({ 0x7d: '►', 0x75: '►', 0x7c: '◄', 0x74: '◄', 0x70: '▲', 0x71: '▼', 0xc6: '➔', 0xc7: '➔' } as Record<number, string>)[code] ?? '▶';
  if (code === 0x6d && f.startsWith('monotype sorts')) return '○';
  if (code === 0xf0 && f.includes('wingdings')) return '⇨';
  if (code >= 0x73 && code <= 0x77 && code !== 0x76) return '◆';
  return ({ 0xa7: '▪', 0xd8: '➢', 0xe8: '➔', 0xfc: '✓', 0x76: '❖', 0x71: '❑', 0x6e: '■', 0x6c: '●', 0xa8: '◆', 0x6f: '□', 0xb7: '•', 0x2d: '–' } as Record<number, string>)[code] ?? '•';
}

// The Symbol font's codes in the Adobe Symbol encoding (Unicode, Inc.'s MAPPINGS/VENDORS/ADOBE/symbol.txt).
const GREEK_UC = 'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ';
const GREEK_LC = 'αβχδεφγηιϕκλμνοπθρστυϖωξψζ';
const SYMBOL_HIGH: Record<number, string> = {
  0x22: '∀', 0x24: '∃', 0x27: '∋', 0x2a: '∗', 0x2d: '−', 0x40: '≅', 0x5c: '∴', 0x5e: '⊥', 0x7e: '∼',
  0xa0: '€', 0xa1: 'ϒ', 0xa2: '′', 0xa3: '≤', 0xa4: '∕', 0xa5: '∞', 0xa6: 'ƒ', 0xa7: '♣', 0xa8: '♦', 0xa9: '♥', 0xaa: '♠', 0xab: '↔', 0xac: '←', 0xad: '↑', 0xae: '→', 0xaf: '↓',
  0xb0: '°', 0xb1: '±', 0xb2: '″', 0xb3: '≥', 0xb4: '×', 0xb5: '∝', 0xb6: '∂', 0xb7: '•', 0xb8: '÷', 0xb9: '≠', 0xba: '≡', 0xbb: '≈', 0xbc: '…', 0xbf: '↵',
  0xc0: 'ℵ', 0xc1: 'ℑ', 0xc2: 'ℜ', 0xc3: '℘', 0xc4: '⊗', 0xc5: '⊕', 0xc6: '∅', 0xc7: '∩', 0xc8: '∪', 0xc9: '⊃', 0xca: '⊇', 0xcb: '⊄', 0xcc: '⊂', 0xcd: '⊆', 0xce: '∈', 0xcf: '∉',
  0xd0: '∠', 0xd1: '∇', 0xd5: '∏', 0xd6: '√', 0xd7: '⋅', 0xd8: '¬', 0xd9: '∧', 0xda: '∨', 0xdb: '⇔', 0xdc: '⇐', 0xdd: '⇑', 0xde: '⇒', 0xdf: '⇓',
  0xe0: '◊', 0xe1: '〈', 0xe5: '∑', 0xf1: '〉', 0xf2: '∫', 0xf3: '⌠', 0xf5: '⌡',
};
/** The real Unicode character the Symbol font draws at `code` (0x00–0xFF), if it has one. */
export function symbolUnicode(code: number): string | undefined {
  if (code >= 0x41 && code <= 0x5a) return GREEK_UC[code - 0x41];
  if (code >= 0x61 && code <= 0x7a) return GREEK_LC[code - 0x61];
  return SYMBOL_HIGH[code];
}

/**
 * The Unicode look-alike for `ch`, a U+F0xx private-use code of the `a:sym` symbol font `sym`; undefined when `ch` is
 * not such a code, `sym` is not a symbol font, or a Symbol-font code has no standard character (its fragment glyphs).
 */
export function symbolFallbackChar(ch: string, sym: string | undefined): string | undefined {
  const cp = ch.codePointAt(0) ?? 0;
  if (!isPua(cp) || !sym || !isSymbolFont(sym)) return undefined;
  const low = cp & 0xff;
  if (low === 0x20) return ' ';
  // 0x60, the radical-extender fragment, is the one fragment code inside the ASCII range: it has no look-alike, so it
  // stays unmapped instead of drawing as '`' (DeckCraft 2a1e9a50).
  if (sym.trim().toLowerCase() === 'symbol') return symbolUnicode(low) ?? (low >= 0x21 && low <= 0x7e && low !== 0x60 ? String.fromCharCode(low) : undefined);
  return symbolBullet(ch, sym);
}

/** Text of a run whose symbol font is `sym`: its private-use symbol codes become their Unicode look-alikes, the rest stays. */
export function symbolText(text: string, sym: string | undefined): string {
  if (!sym || !isSymbolFont(sym) || !/[-]/.test(text)) return text;
  return text.replace(/[-]/g, (c) => symbolFallbackChar(c, sym) ?? c);
}
