// DeckCraft sync 10 — import / export: RTF code-page runs with raw / escaped trail bytes (88151762, 865198fd,
// 1ab27665), TXT outline CRLF without lone or doubled CR (#2387), a group's picture fill spans the group (#1798).
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../src/ui/hooks', async (orig) => ({ ...(await orig<typeof import('../src/ui/hooks')>()), useMediaUrl: (id: string | null | undefined) => (id ? `blob:${id}` : null) }));

import { rtfToText } from '../src/domain/io/songFormats';
import { crlfText, outlineToText, type OutlineSlide } from '../src/domain/outlineExport';
import { drawingToElements, EMU_PER_PX, OFFICE_THEME } from '../src/domain/io/drawingml';
import { fillXml } from '../src/domain/io/shapeXml';
import { ShapeElement } from '../src/ui/EngineElements';
import type { SlideElement } from '../src/domain/types';

const B = '\\';
const rtf = (cpg: string, body: string) => `{${B}rtf1${B}ansi${B}ansicpg${cpg} ${body}}`;

describe('RTF: double-byte code-page runs (DeckCraft 88151762, 865198fd, 1ab27665)', () => {
  it('decodes 932 / 936 / 949 / 950 escapes, Korean included', () => {
    expect(rtfToText(rtf('932', `${B}'93${B}'fa${B}'96${B}'7b`))).toBe('日本');
    expect(rtfToText(rtf('936', `${B}'d6${B}'d0${B}'ce${B}'c4`))).toBe('中文');
    expect(rtfToText(rtf('949', `${B}'c7${B}'d1${B}'b1${B}'b9${B}'be${B}'ee`))).toBe('한국어');
    expect(rtfToText(rtf('950', `${B}'a4${B}'a4${B}'a4${B}'e5`))).toBe('中文');
  });

  it('a raw ASCII trail byte reads the same as an escaped one', () => {
    for (const [cp, lead] of [['932', '83'], ['936', '81'], ['949', '81'], ['950', 'a4']]) {
      const mixed = rtfToText(rtf(cp, `${B}'${lead}A`));
      expect(mixed).toBe(rtfToText(rtf(cp, `${B}'${lead}${B}'41`)));
      expect(mixed).not.toContain('\ufffd');
    }
    // 949: 가 is B0 A1; B0 61 (a raw "a") is one UHC letter, not a broken lead and an "a".
    expect(rtfToText(rtf('949', `${B}'b0a`))).toBe(rtfToText(rtf('949', `${B}'b0${B}'61`)));
    expect(rtfToText(rtf('932', `${B}'83AB界`))).toBe('アB界');
    // "!" cannot finish a Shift-JIS letter: the lead byte is lost, the "!" stays.
    expect(rtfToText(rtf('932', `${B}'83!${B}'83界`))).toBe('\ufffd!\ufffd界');
  });

  it('an escaped literal \\\\ \\{ \\} can be a trail byte, like its \\\'hh form', () => {
    const mixed = rtfToText(rtf('932', `${B}'95${B}${B}${B}'93${B}{${B}'93${B}}`));
    expect(mixed).toBe('表怒党');
    expect(mixed).toBe(rtfToText(rtf('932', `${B}'95${B}'5c${B}'93${B}'7b${B}'93${B}'7d`)));
  });

  it('a control word or group boundary ends the run; literals with no lead byte stay literal', () => {
    // \b is character styling and keeps the lead byte waiting (DeckCraft e4e93a24): B is its trail byte, ィ.
    expect(rtfToText(rtf('932', `${B}{${B}}${B}${B}{${B}*${B}ignored ${B}'95${B}${B}}${B}uc1${B}u65${B}{${B}'83${B}b B`))).toBe('{}\\Aィ');
    expect(rtfToText(rtf('932', `${B}'93${B}'fa{${B}uc2${B}u26412${B}'96A}${B}'8c${B}'ea${B}par {${B}'93}A${B}'93${B}{${B}b ${B}'93${B}'fa`))).toBe('日本語\n\ufffdA怒日');
  });
});

describe('TXT outline: CRLF line ends, no lone or doubled CR (DeckCraft #2387)', () => {
  const slides: OutlineSlide[] = [
    { number: 1, title: '제목', lines: [{ level: 1, text: '본문' }, { level: 2, text: 'a\rb' }] },
    { number: 2, title: '둘째', lines: [] },
  ];
  it('every line ends CRLF and a lone CR inside a line becomes a space', () => {
    const txt = outlineToText(slides);
    expect(txt).toBe('1. 제목\r\n    본문\r\n        a b\r\n2. 둘째\r\n');
    expect(txt.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });
  it('an existing CRLF is not doubled', () => {
    expect(crlfText('a\r\nb\nc\rd')).toBe('a\r\nb\r\nc d');
    expect(crlfText(crlfText('a\nb'))).toBe('a\r\nb');
    expect(outlineToText([{ number: 1, title: 'x\r\ny', lines: [] }])).not.toContain('\r\r');
  });
});

describe('a group picture fill spans the group, not each member (DeckCraft #1798)', () => {
  const ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const emu = (v: number) => v * EMU_PER_PX;
  const member = (id: number, x: number, fill = '<a:grpFill/>') =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="m${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(x)}" y="0"/><a:ext cx="${emu(120)}" cy="${emu(60)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fill}</p:spPr></p:sp>`;
  const group = (fill: string, members: string) =>
    `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="21" name="g"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="${emu(100)}" y="${emu(100)}"/><a:ext cx="${emu(240)}" cy="${emu(60)}"/><a:chOff x="0" y="0"/><a:chExt cx="${emu(240)}" cy="${emu(60)}"/></a:xfrm>${fill}</p:grpSpPr>${members}</p:grpSp>`;
  const blip = '<a:blipFill><a:blip r:embed="rId9"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>';
  const read = (tree: string) => drawingToElements(`<p:spTree ${ns}>${tree}</p:spTree>`, { theme: OFFICE_THEME, media: (rid) => (rid === 'rId9' ? 'pic' : undefined) });

  it('each member shows its half of the one picture', () => {
    const [left, right] = read(group(blip, member(22, 0) + member(23, 120)));
    expect(left).toMatchObject({ x: 100, w: 120, fillImage: 'pic', fillImageRect: [0, 0, -1, 0] });
    expect(right).toMatchObject({ x: 220, w: 120, fillImage: 'pic', fillImageRect: [-1, 0, 0, 0] });
    expect(left.groupId).toBe(right.groupId);
  });

  it('a member with its own fill keeps it; a nested group passes the fill on by grpFill; a solid group fill is used', () => {
    const els = read(group(blip, member(22, 0, '<a:solidFill><a:srgbClr val="00FF00"/></a:solidFill>') + group('<a:grpFill/>', member(24, 120))));
    expect(els[0]).toMatchObject({ fill: '#00ff00' });
    expect(els[0].fillImage).toBeUndefined();
    expect(els[1]).toMatchObject({ fillImage: 'pic' });
    expect(els[1].fillImageRect).toBeDefined();
    const solid = read(group('<a:solidFill><a:srgbClr val="FF0000"/></a:solidFill>', member(22, 0)));
    expect(solid[0]).toMatchObject({ fill: '#ff0000' });
    expect(solid[0].fillImageRect).toBeUndefined();
  });

  it('a group with no fill leaves its grpFill members unfilled, as before', () => {
    const [m] = read(group('', member(22, 0)));
    expect(m.fill).toBeUndefined();
    expect(m.fillImage).toBeUndefined();
  });

  it('the member is drawn with the picture stretched across the group, clipped to the member', () => {
    const el: SlideElement = { id: 'm', kind: 'shape', shape: 'rect', x: 220, y: 100, w: 120, h: 60, fillImage: 'pic', fillImageRect: [-1, 0, 0, 0] };
    const html = renderToStaticMarkup(createElement(ShapeElement, { el }));
    expect(html).toMatch(/<image href="blob:pic" x="-1" y="0" width="2" height="1" preserveAspectRatio="none"/);
    const plain = renderToStaticMarkup(createElement(ShapeElement, { el: { ...el, fillImageRect: undefined } }));
    expect(plain).toContain('preserveAspectRatio="xMidYMid slice"');
  });

  it('PPTX export writes each member a blipFill with fillRect insets, and import reads them back', () => {
    const el = (rect: [number, number, number, number]): SlideElement => ({ id: 'x', kind: 'shape', shape: 'rect', x: 0, y: 0, w: 120, h: 60, fillImage: 'pic', fillImageRect: rect });
    expect(fillXml(el([0, 0, -1, 0]), 'rId9'))
      .toBe('<a:blipFill><a:blip r:embed="rId9"></a:blip><a:stretch><a:fillRect l="0" t="0" r="-100000" b="0"/></a:stretch></a:blipFill>');
    expect(fillXml({ ...el([0, 0, 0, 0]), fillImageRect: undefined }, 'rId9')).toContain('<a:stretch><a:fillRect/></a:stretch>');
    // Written as two plain shapes with their insets (what PowerPoint draws the same), then read back.
    const back = read(member(22, 0, fillXml(el([0, 0, -1, 0]), 'rId9')!) + member(23, 120, fillXml(el([-1, 0, 0, 0]), 'rId9')!));
    expect(back.map((e) => [e.fillImage, e.fillImageRect])).toEqual([['pic', [0, 0, -1, 0]], ['pic', [-1, 0, 0, 0]]]);
    // An empty fillRect stays "cropped to fit", as before.
    expect(read(member(22, 0, blip))[0].fillImageRect).toBeUndefined();
  });
});
