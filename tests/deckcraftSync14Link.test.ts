// DeckCraft sync d7f9148..a198bef: hyperlinks stay readable on what is behind them (413e36fc, f2a1ebd1, 56668b8c,
// 47da4dc4, adff1d22, 93c2f0f4; #2322, #2345). LightCast's version: domain/linkInk.ts, `linkColorFor` / `RunSpan`.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { contrastOf, LINK_BLUE, LINK_BLUE_LIGHT, linkBackground, parseColor, readableLinkColor, solidFillOf } from '../src/domain/linkInk';
import { autoLinkColor, linkColorFor } from '../src/ui/runStyle';
import { LinkBoxContext, linkInkOf, RunSpan } from '../src/ui/RunSpan';

const k = (a: string, b: string) => contrastOf(parseColor(a)!, parseColor(b)!);

describe('the automatic link colour stays readable on an opaque fill', () => {
  it('keeps the automatic colour where it already reads, and with nothing behind it', () => {
    expect(linkColorFor('#000000')).toBe(LINK_BLUE);
    expect(linkColorFor('#ffffff')).toBe(LINK_BLUE_LIGHT);
    expect(linkColorFor('#000000', undefined, '#ffffff')).toBe(LINK_BLUE);
  });
  it('a link on an accent fill close to the link blue gets a colour that reads (≥ 4.5 : 1)', () => {
    // White text on Accent 1: the light link blue reads 2.4 : 1 there.
    const fill = '#4472c4';
    expect(k(autoLinkColor('#ffffff'), fill)).toBeLessThan(4.5);
    const ink = linkColorFor('#ffffff', undefined, linkBackground(undefined, fill));
    expect(k(ink, fill)).toBeGreaterThanOrEqual(4.5);
    // Neither link blue reads on Accent 1, so the box's own white text colour is used.
    expect(ink).toBe('#ffffff');
  });
  it('prefers the other link blue when it reads, then the text colour, then black or white', () => {
    // Dark text on a dark-blue fill: the dark blue fails, the light blue reads.
    expect(readableLinkColor({ link: LINK_BLUE, background: '#0b1f3a', text: '#222222' })).toBe(LINK_BLUE_LIGHT);
    // Nothing offered reads on mid grey: black or white, whichever reads best.
    expect(readableLinkColor({ link: LINK_BLUE, background: '#777777', text: '#6a6a6a' })).toBe('#000000');
  });
});

describe('what the link is read against', () => {
  it('an opaque highlight covers the fill', () => {
    expect(linkBackground('#ffff00', '#4472c4')).toBe('#ffff00');
    expect(linkBackground('#ffff00ff', undefined)).toBe('#ffff00ff');
  });
  it('a translucent highlight keeps the link colour: what shows through is unknown', () => {
    expect(linkBackground('rgba(255, 255, 0, 0.5)', '#4472c4')).toBeUndefined();
    expect(linkBackground('#ffff0080', '#4472c4')).toBeUndefined();
    expect(readableLinkColor({ link: LINK_BLUE_LIGHT, background: linkBackground('#4472c480', '#4472c4'), text: '#ffffff' })).toBe(LINK_BLUE_LIGHT);
  });
  it('a fully transparent highlight is no highlight: the fill counts', () => {
    expect(linkBackground('transparent', '#4472c4')).toBe('#4472c4');
  });
  it('only an opaque solid fill counts; a shape with no fill colour is drawn white', () => {
    expect(solidFillOf({ fill: '#4472c4' })).toBe('#4472c4');
    expect(solidFillOf({})).toBe('#ffffff');
    expect(solidFillOf({ fill: '#4472c4', fillTransparency: 0.3 })).toBeUndefined();
    expect(solidFillOf({ fill: '#4472c4', gradient: ['#000', '#fff'] })).toBeUndefined();
    expect(solidFillOf({ fill: '#4472c4', fillImage: 'm1' })).toBeUndefined();
    expect(solidFillOf({ fill: 'none' })).toBeUndefined();
  });
});

describe('a picked hyperlink colour is kept; transparent ink never is', () => {
  it('a picked colour is kept on a fill it does not read on', () => {
    expect(linkColorFor('#ffffff', '#4472c4', '#4472c4')).toBe('#4472c4');
  });
  it('a transparent link colour is replaced on any opaque background, picked or not', () => {
    const picked = linkColorFor('#000000', '#0563c100', '#ffffff');
    expect(parseColor(picked)!.a).toBe(1);
    expect(k(picked, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(linkColorFor('#000000', 'transparent', '#ffff00')).not.toBe('transparent');
  });
  it('a transparent text colour is not offered as ink, however dark', () => {
    expect(readableLinkColor({ link: '#00000000', background: '#4472c4', text: '#00000000' })).toMatch(/^#(000000|ffffff)$/);
  });
});

describe('a link run with a highlight of its own is drawn against that highlight', () => {
  const run = { text: '홈페이지', link: 'https://example.org', highlight: '#4472c4' };
  it('RunSpan colours the run for its opaque highlight', () => {
    expect(linkInkOf(run, { text: '#ffffff' })).toBe('#ffffff');
    const html = renderToStaticMarkup(createElement(LinkBoxContext.Provider, { value: { text: '#ffffff' } }, createElement(RunSpan, { r: run })));
    expect(html).toContain('color:#ffffff');
  });
  it('a run without a highlight, or not a link, keeps the box colour (--link-color)', () => {
    expect(linkInkOf({ text: 'x', link: 'https://example.org' }, { text: '#ffffff', fill: '#4472c4' })).toBeUndefined();
    expect(linkInkOf({ text: 'x', highlight: '#4472c4' }, { text: '#ffffff' })).toBeUndefined();
    const html = renderToStaticMarkup(createElement(RunSpan, { r: { text: 'x', link: 'https://example.org' } }));
    expect(html).toContain('var(--link-color');
  });
  it('a translucent run highlight keeps the automatic colour, not the one adjusted for the fill', () => {
    expect(linkInkOf({ ...run, highlight: 'rgba(68, 114, 196, 0.4)' }, { text: '#ffffff', fill: '#4472c4' })).toBe(LINK_BLUE_LIGHT);
  });
});
