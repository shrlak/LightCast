// DeckCraft: Replace Font bound to the presentation it was opened for (075d4c3e, 5d81b9c8, 1e9ca2a1, d559c310, e26adcac,
// e30f58a0); Save reserved for editable formats (e6d08ad0, 9dfb87ac, 4b1ff16f — already so in LightCast); Save preflighted
// before an IME composition is settled (782380f5 — already so); a failed save keeps its message text (7ad4a424, d063837c).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPLACE_FONTS_STALE, replaceFontIn, replaceFontsStale, replaceFontsTarget, usedFonts } from '../src/domain/replaceFonts';
import { saveErrorText, saveFailedNotice } from '../src/domain/saveFailure';
import { qatShortcut } from '../src/domain/qat';
import type { Presentation, Slide, SlideElement } from '../src/domain/types';

const src = (f: string) => readFileSync(join(__dirname, '../src', f), 'utf8');

const slide = (id: string, font?: string, text = 'Hello'): Slide => ({
  id, group: 'Slide', text,
  elements: font ? [{ id: `${id}-t`, kind: 'text', x: 0, y: 0, w: 100, h: 50, text: 'x', fontFamily: font } as SlideElement] : undefined,
});
const pres = (id: string, slides: Slide[]): Presentation => ({ id, title: id, slides } as unknown as Presentation);

describe('글꼴 바꾸기 belongs to the presentation it was opened for (075d4c3e, 5d81b9c8, e30f58a0)', () => {
  const a = pres('a', [slide('a1', 'Arial'), slide('a2')]);
  const b = pres('b', [slide('b1', 'Arial')]);

  it('바꾸기 changes only the opener while it is still shown', () => {
    expect(replaceFontsTarget('a', a)).toBe(a);
    const { slides, count } = replaceFontIn(a, undefined, 'Arial', 'Lato');
    expect(count).toBe(1);
    expect(slides[0].elements![0].fontFamily).toBe('Lato');
    expect(slides[1]).toEqual(a.slides[1]);
  });

  it('switch, delete, or delete-and-replace: no target, so nothing in any presentation changes', () => {
    expect(replaceFontsTarget('a', b)).toBeNull(); // switched to another presentation
    expect(replaceFontsTarget('a', null)).toBeNull(); // the opener was deleted, none shown
    expect(replaceFontsTarget(undefined, b)).toBeNull(); // opened with no presentation
    expect(REPLACE_FONTS_STALE).toMatch(/프레젠테이션이 바뀌었습니다/);
  });

  it('the dialog closes as soon as another presentation is shown, so a return to the opener finds it closed', () => {
    expect(replaceFontsStale('a', 'a')).toBe(false);
    expect(replaceFontsStale('a', 'b')).toBe(true);
    expect(replaceFontsStale('a', undefined)).toBe(true);
    const dialogs = src('ui/ppt/dialogs.tsx');
    expect(dialogs).toMatch(/const \[owner\] = useState\(\(\) => p\?\.id\);/);
    expect(dialogs).toMatch(/if \(replaceFontsStale\(owner, p\?\.id\)\) onClose\(\);/);
    expect(dialogs).toMatch(/replaceFontsTarget\(owner, ed\.p\)/);
  });

  it('lists the theme font first, then slide and object fonts; theme-font slides with text get the new font on the slide', () => {
    expect(usedFonts(a, 'Malgun Gothic')).toEqual(['Malgun Gothic', 'Arial']);
    const { slides, count } = replaceFontIn(pres('t', [slide('t1'), slide('t2', undefined, '  ')]), 'Malgun Gothic', 'Malgun Gothic', 'Lato');
    expect(count).toBe(1);
    expect(slides[0].style?.fontFamily).toBe('Lato');
    expect(slides[1].style).toBeUndefined();
  });
});

describe('Save is reserved for editable formats (e6d08ad0, 9dfb87ac, 4b1ff16f): already so in LightCast', () => {
  it('파일 › 저장 offers only editable files; PDF and pictures are under 인쇄 / 내보내기 and never become a saved place', () => {
    const views = src('ui/ppt/views.tsx');
    const save = views.slice(views.indexOf("page === 'save'"), views.indexOf("page === 'print'"));
    expect(save).toMatch(/\.pptx/);
    expect(save).not.toMatch(/PDF|\.png|\.jpg|그림/i);
    // The library saves itself on every edit; downloads are copies and set no saved location.
    expect(src('ui/ppt/Ribbon.tsx')).toMatch(/case 'save': return cmd\.exportPlaylistPptx\(\);/);
  });
});

describe('Save never settles a Hangul composition it cannot act on (782380f5): already so in LightCast', () => {
  it('LightCast has no Ctrl+S; the toolbar shortcut ignores typing fields and composing keys', () => {
    const e = { altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, code: 'Digit1' };
    expect(qatShortcut(e, false)).toBe(0);
    expect(qatShortcut(e, false, true)).toBeNull();
    expect(src('ui/ppt/Qat.tsx')).toMatch(/i === null \|\| e\.defaultPrevented \|\| e\.isComposing/);
  });
});

describe('a failed save keeps its message (7ad4a424, d063837c)', () => {
  it('whatever was thrown, the reason is kept and never undefined', () => {
    expect(saveErrorText(new Error('디스크가 가득 찼습니다'))).toBe('디스크가 가득 찼습니다');
    expect(saveErrorText('권한이 없습니다')).toBe('권한이 없습니다');
    expect(saveErrorText({ message: 'quota' })).toBe('quota');
    expect(saveErrorText(new Error(''))).toBe('알 수 없는 오류가 발생했습니다.');
    expect(saveErrorText(undefined)).toBe('알 수 없는 오류가 발생했습니다.');
    expect(saveFailedNotice('LightCast 파일', 'x')).toBe('LightCast 파일 저장 실패: x');
    expect(saveFailedNotice('백업 파일', 42)).not.toMatch(/undefined/);
  });

  it('the 저장 cards and the save-failure prompt’s 다른 이름으로 저장… use it', () => {
    expect(src('ui/ppt/fileFormats.tsx')).not.toMatch(/저장 실패: \$\{\(e as Error\)\.message\}/);
    expect(src('views/OperatorView.tsx')).toMatch(/notify\(saveFailedNotice\('백업 파일', e\)\)/);
  });
});
