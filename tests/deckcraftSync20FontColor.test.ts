// DeckCraft sync 20, 홈 › 글꼴 색: the split button applies the colour last picked from its menu and its bar shows
// that colour, dark red until something is picked (7c1ea5ea, #2130); a 테마 색 pick is remembered as a theme
// reference and resolved through the scheme the slide's text resolves against (84da6a25).
import { afterEach, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_FONT_COLOR, fontColorButton, getLastFontColor, rememberFontColor, resolveThemeColor, setLastFontColor, subscribeLastFontColor,
  type SchemePalette,
} from '../src/domain/fontColor';
import { TextFormatPanel, type TextFormatValue } from '../src/ui/ppt/TextFormatPanel';

const office: SchemePalette = { theme: [{ slot: 'accent1', hex: '#4472C4', shades: [{ hex: '#DAE3F3' }, { hex: '#B4C7E7' }] }] };
const other: SchemePalette = { theme: [{ slot: 'accent1', hex: '#010203', shades: [{ hex: '#EEEEEE' }, { hex: '#DDDDDD' }] }] };

afterEach(() => setLastFontColor(null));

describe('글꼴 색 remembers the last pick (DeckCraft 7c1ea5ea)', () => {
  it('is PowerPoint dark red until a colour is picked', () => {
    expect(DEFAULT_FONT_COLOR).toBe('#C00000');
    expect(fontColorButton(null, office)).toBe('#C00000');
  });

  it('a plain pick (표준 색, 다른 색…, 스포이트) is applied as it was picked, whatever the scheme', () => {
    const last = rememberFontColor('#00AA55');
    expect(last).toEqual({ hex: '#00AA55' });
    expect(fontColorButton(last, office)).toBe('#00AA55');
    expect(fontColorButton(last, other)).toBe('#00AA55');
  });

  it('is one memory shared by every 글꼴 group and kept until the next pick', () => {
    let calls = 0;
    const off = subscribeLastFontColor(() => { calls++; });
    setLastFontColor(rememberFontColor('#123456'));
    expect(getLastFontColor()).toEqual({ hex: '#123456' });
    expect(calls).toBe(1);
    off();
    setLastFontColor(null);
    expect(calls).toBe(1);
  });

  it('the ribbon button\'s bar is dark red at first and the last pick after one', () => {
    const value = { color: '#000000', fontSize: 24, lineHeight: 1.2 } as unknown as TextFormatValue;
    const html = () => renderToStaticMarkup(createElement(TextFormatPanel, { part: 'font', value, onChange: () => undefined, onChangeCase: () => undefined, onClear: () => undefined, shortcuts: false }));
    expect(html()).toMatch(/fill="#C00000"/);
    expect(html()).not.toMatch(/fill="#000000"/);
    setLastFontColor(rememberFontColor('#00AA55'));
    expect(html()).toMatch(/fill="#00AA55"/);
  });

});

describe('a 테마 색 pick resolves through the slide\'s scheme (DeckCraft 84da6a25)', () => {
  it('remembers the slot and shade, not the hex', () => {
    expect(rememberFontColor('#4472C4', { slot: 'accent1', shade: -1 })).toEqual({ theme: { slot: 'accent1', shade: -1 }, hex: '#4472C4' });
  });

  it('the bar and the button show the slot in the current scheme', () => {
    const accent = rememberFontColor('#4472C4', { slot: 'accent1', shade: -1 });
    expect(fontColorButton(accent, office)).toBe('#4472C4');
    expect(fontColorButton(accent, other)).toBe('#010203');
    const tint = rememberFontColor('#B4C7E7', { slot: 'accent1', shade: 1 });
    expect(fontColorButton(tint, other)).toBe('#DDDDDD');
  });

  it('falls back to the colour as picked when the scheme lacks the slot or no palette is known', () => {
    const accent = rememberFontColor('#4472C4', { slot: 'accent6', shade: 0 });
    expect(resolveThemeColor({ slot: 'accent6', shade: 0 }, office)).toBeNull();
    expect(fontColorButton(accent, office)).toBe('#4472C4');
    expect(fontColorButton(rememberFontColor('#4472C4', { slot: 'accent1', shade: -1 }), null)).toBe('#4472C4');
  });
});
