// DeckCraft 7c5bbed.., text, fonts, colours and paste: the 글꼴 dialog's OK with 글꼴 색 untouched keeps the stored
// colours (78b64ed2, aa0afa14, 37ac38ca, d379334e, 25dc8b9d), a colour transform with a non-integer value is skipped,
// not zeroed (0bce1064), symbol-font bullets and a:sym runs draw their symbols (6cee207f, 29296c87, 77d0ad61,
// f3de3f71), and copied objects paste as objects while a box is being typed in, never into the notes (93caf4d2, 0d190bc0).
import { describe, expect, it } from 'vitest';
import type { SlideElement } from '../src/domain/types';
import { fontDialogColor } from '../src/domain/textFormat';
import { patchElement } from '../src/domain/templates/convert';
import { colorOf, drawingToElements, OFFICE_THEME } from '../src/domain/io/drawingml';
import { parseMarkup } from '../src/domain/io/markup';
import { isSymbolFont, symbolBullet, symbolFallbackChar, symbolText, symbolUnicode } from '../src/domain/symbolFont';
import { bulletStyle } from '../src/domain/io/pptImport';
import { CLIP_TYPE, objectsHtml, pastesAsObjects, runsHtml } from '../src/domain/clipboard';

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:lc="http://schemas.openxmlformats.org/drawingml/2006/lockedCanvas"';
const canvas = (inner: string) => `<a:graphic ${NS}><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/lockedCanvas"><lc:lockedCanvas>
<a:nvGrpSpPr><a:cNvPr id="0" name=""/><a:cNvGrpSpPr/></a:nvGrpSpPr>
<a:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="4572000" cy="1524000"/><a:chOff x="0" y="0"/><a:chExt cx="4572000" cy="1524000"/></a:xfrm></a:grpSpPr>
${inner}
</lc:lockedCanvas></a:graphicData></a:graphic>`;
const box = (body: string, lst = '<a:lstStyle/>') => `<a:sp><a:nvSpPr><a:cNvPr id="2" name="TextBox 1"/><a:cNvSpPr txBox="1"/></a:nvSpPr>
<a:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="4572000" cy="1524000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></a:spPr>
<a:txBody><a:bodyPr wrap="square"/>${lst}${body}</a:txBody></a:sp>`;
const read = (xml: string) => drawingToElements(canvas(xml), { theme: OFFICE_THEME });
const textOf = (el: SlideElement) => (el.paragraphs ? el.paragraphs.map((p) => p.text).join('\n') : el.text ?? '');
const listOf = (el: SlideElement, i = 0) => el.paragraphs?.[i]?.list ?? el.list;

describe('글꼴 dialog: OK with 글꼴 색 untouched keeps the stored colours (25dc8b9d)', () => {
  it('sends a colour only when one was picked', () => {
    expect(fontDialogColor(false, '#ff0000')).toEqual({});
    expect(fontDialogColor(true, '#ff0000')).toEqual({ color: '#ff0000' });
  });
  it("a box's runs keep their own colours (alpha included) when the dialog sends no colour, and take a picked one", () => {
    const el: SlideElement = { id: 'e', kind: 'text', x: 0, y: 0, w: 100, h: 50, text: 'ab', color: '#ffffff', runs: [[{ text: 'a', color: '#c0504d80' }, { text: 'b', color: '#4f81bd' }]] } as SlideElement;
    const kept = patchElement(el, { fontSize: 40, bold: true, ...fontDialogColor(false, '#ffffff') });
    expect(kept.runs?.[0].map((r) => r.color)).toEqual(['#c0504d80', '#4f81bd']);
    expect(kept.color).toBe('#ffffff');
    const picked = patchElement(el, { fontSize: 40, ...fontDialogColor(true, '#00ff00') });
    expect(picked.color).toBe('#00ff00');
    expect(picked.runs?.[0].some((r) => r.color)).toBeFalsy();
  });
});

describe('a colour transform with a non-integer value is skipped, not zeroed (0bce1064)', () => {
  const clr = (mods: string) => colorOf(parseMarkup(`<a:srgbClr ${NS} val="4F81BD">${mods}</a:srgbClr>`).children[0], OFFICE_THEME);
  it('lumMod="50.5", an empty or a text value leaves the colour as it is', () => {
    for (const bad of ['50.5', '', 'abc', '75000.0', '0.75']) expect(clr(`<a:lumMod val="${bad}"/>`)?.hex.toLowerCase(), bad).toBe('#4f81bd');
    expect(clr('<a:alpha val="40.5"/>')?.alpha).toBe(1);
  });
  it('integer values and value-less transforms still apply', () => {
    expect(clr('<a:lumMod val="50000"/>')?.hex.toLowerCase()).not.toBe('#4f81bd');
    expect(clr('<a:alpha val="40000"/>')?.alpha).toBeCloseTo(0.4);
    expect(clr('<a:inv/>')?.hex.toLowerCase()).toBe('#b07e42');
    // A bad value among good ones: only it is skipped.
    expect(clr('<a:lumMod val="x"/><a:inv/>')?.hex.toLowerCase()).toBe('#b07e42');
  });
});

describe('symbol fonts draw their symbols (6cee207f, 29296c87, 77d0ad61, f3de3f71)', () => {
  it('knows the symbol fonts, Monotype Sorts included', () => {
    for (const f of ['Wingdings', 'Wingdings 2', 'Symbol', 'Webdings', 'Marlett', 'Monotype Sorts']) expect(isSymbolFont(f), f).toBe(true);
    for (const f of ['Arial', 'Noto Sans Symbols', 'Segoe UI Symbol', undefined]) expect(isSymbolFont(f), String(f)).toBe(false);
  });
  it("maps bullet codes as DeckCraft's map_symbol_bullet", () => {
    expect(symbolBullet('m', 'Monotype Sorts')).toBe('○');
    expect(symbolBullet('ð', 'Wingdings')).toBe('⇨');
    expect(symbolBullet('', 'Wingdings')).toBe('⇨');
    expect(symbolBullet('è', 'Wingdings')).toBe('➔');
    expect(symbolBullet('§', 'Wingdings')).toBe('▪');
    expect(symbolBullet('')).toBe('▪');
    expect(symbolBullet('ü', 'Wingdings')).toBe('✓');
    // A Unicode font draws its own character; a longer buChar draws its first.
    expect(symbolBullet('❖', 'Noto Sans Symbols')).toBe('❖');
    expect(symbolBullet('••', 'Arial')).toBe('•');
  });
  it('the Symbol table is the Adobe Symbol encoding', () => {
    expect([0x41, 0x43, 0x4a, 0x56, 0x5a].map((c) => symbolUnicode(c)!.codePointAt(0))).toEqual([0x391, 0x3a7, 0x3d1, 0x3c2, 0x396]);
    expect([0x61, 0x63, 0x6a, 0x76, 0x7a].map((c) => symbolUnicode(c)!.codePointAt(0))).toEqual([0x3b1, 0x3c7, 0x3d5, 0x3d6, 0x3b6]);
    expect(symbolUnicode(0xb7)).toBe('•');
    expect(symbolUnicode(0xd2)).toBeUndefined();
  });
  it('a private-use code of an a:sym font becomes its look-alike; other text stays', () => {
    expect(symbolFallbackChar('', 'Wingdings')).toBe('➔');
    expect(symbolFallbackChar('', 'Symbol')).toBe('•');
    expect(symbolFallbackChar('', 'Symbol')).toBe('α');
    expect(symbolFallbackChar('', 'Wingdings')).toBe(' ');
    expect(symbolFallbackChar('', 'Arial')).toBeUndefined();
    expect(symbolFallbackChar('A', 'Wingdings')).toBeUndefined();
    expect(symbolText(' next', 'Wingdings')).toBe('➔ next');
    expect(symbolText(' next', undefined)).toBe(' next');
  });
  it('a pptx run with <a:sym typeface="Wingdings"> reads as the symbol, not a private-use character', () => {
    const [el] = read(box('<a:p><a:r><a:rPr lang="en-US"><a:latin typeface="Arial"/><a:sym typeface="Wingdings"/></a:rPr><a:t> x</a:t></a:r></a:p>'));
    expect(textOf(el)).toBe('➔ x');
    const [plain] = read(box('<a:p><a:r><a:rPr lang="en-US"><a:latin typeface="Arial"/></a:rPr><a:t> x</a:t></a:r></a:p>'));
    expect(textOf(plain)).toBe(' x');
  });
  it('a bullet inherited from the list style takes its symbol font into account', () => {
    const lst = (font: string, ch: string) => `<a:lstStyle><a:lvl1pPr marL="342900" indent="-342900"><a:buFont typeface="${font}"/><a:buChar char="${ch}"/></a:lvl1pPr></a:lstStyle>`;
    const para = '<a:p><a:r><a:rPr lang="en-US"/><a:t>one</a:t></a:r></a:p>';
    expect(listOf(read(box(para, lst('Wingdings', 'ð')))[0])).toBe('arrow');
    expect(listOf(read(box(para, lst('Wingdings', 'è')))[0])).toBe('arrow');
    expect(listOf(read(box(para, lst('Monotype Sorts', 'm')))[0])).toBe('circle');
    expect(listOf(read(box(para, lst('Wingdings', 'q')))[0])).toBe('box');
    expect(listOf(read(box(para, lst('Wingdings', '&#xF0A7;')))[0])).toBe('square');
    // A real Unicode bullet in a symbol font, and letters in a text font, read as before.
    expect(listOf(read(box(para, lst('Wingdings', '•')))[0])).toBe('bullet');
    expect(listOf(read(box(para, lst('Courier New', 'o')))[0])).toBe('circle');
  });
  it('a .ppt bullet in a symbol font, also at its private-use code', () => {
    expect(bulletStyle({ char: 0xf0, font: 'Wingdings' })).toBe('arrow');
    expect(bulletStyle({ char: 0xf0e8, font: 'Wingdings' })).toBe('arrow');
    expect(bulletStyle({ char: 0x6d, font: 'Monotype Sorts' })).toBe('circle');
    expect(bulletStyle({ char: 0xf0a7, font: 'Wingdings' })).toBe('square');
    expect(bulletStyle({ char: 0xf0fc })).toBe('check');
    expect(bulletStyle({ char: 0x2022, font: 'Arial' })).toBe('bullet');
  });
});

describe('copied objects paste as objects while a box is being typed in, never into the notes (93caf4d2, 0d190bc0)', () => {
  const shape = { id: 's', kind: 'shape', shape: 'ellipse', x: 0, y: 0, w: 50, h: 50, text: 'Hi' } as SlideElement;
  it('LightCast objects on the clipboard (own format or its HTML) paste as objects', () => {
    expect(pastesAsObjects('', JSON.stringify({ v: 1, elements: [shape] }))).toBe(true);
    expect(pastesAsObjects(objectsHtml([shape]), '')).toBe(true);
    expect(CLIP_TYPE).toBeTruthy();
  });
  it('characters copied out of a text box, other text and anything pasted into the notes stay text', () => {
    expect(pastesAsObjects(runsHtml([[{ text: 'Hi' }]]), '')).toBe(false);
    expect(pastesAsObjects('<p>Hello</p>', '')).toBe(false);
    expect(pastesAsObjects('', '')).toBe(false);
    expect(pastesAsObjects(objectsHtml([shape]), JSON.stringify({ v: 1, elements: [shape] }), 'notes')).toBe(false);
  });
});
