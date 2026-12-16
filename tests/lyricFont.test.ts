import { describe, expect, it } from 'vitest';
import { createSeedLibrary, DEFAULT_THEMES, LYRIC_FONT, RETREAT_LYRICS_THEME } from '../src/domain/defaults';
import { buildMeeting, defaultRetreat, withRetreatLyricsTheme } from '../src/domain/retreat';
import { retreatLyricsTheme, TEMPLATE_LYRICS_THEME } from '../src/domain/templates/fill';
import { slideTextFrame } from '../src/domain/slideTextLayout';
import { normalizeLibrary } from '../src/domain/persistence';
import type { Presentation, Theme } from '../src/domain/types';

const retreatTheme = DEFAULT_THEMES.find((t) => t.id === RETREAT_LYRICS_THEME)!;

describe('찬양 lyrics have one font in every PPT', () => {
  it('gives 수련회 lyrics the 주일예배 lyric font, each line kept on one line', () => {
    expect(retreatTheme).toMatchObject({ fontFamily: LYRIC_FONT, align: 'center', vAlign: 'middle', noWrap: true, color: '#ffffff' });
    expect(slideTextFrame({ id: 's', group: 'Slide 1', text: 'a' }, retreatTheme).noWrap).toBe(true);
  });

  it('builds 수련회 song decks in it', () => {
    const d = defaultRetreat('2027-01-15');
    const worship = d.meetings[0].blocks.find((b) => b.kind === 'worship')!;
    if (worship.kind === 'worship') worship.songs = [{ title: '새 노래', text: '아주 긴 첫 번째 가사 줄이 여기에 있습니다\n둘째 줄\n\n후렴' }];
    const song = buildMeeting(createSeedLibrary(), d, d.meetings[0], new Map()).presentations.find((p) => p.title === '새 노래')!;
    expect(song.themeId).toBe(RETREAT_LYRICS_THEME);
    expect(song.slides.map((s) => s.text)).toEqual(['아주 긴 첫 번째 가사 줄이 여기에 있습니다\n둘째 줄', '후렴']);
  });

  it('follows the church song template: same font, size, weight and spacing, white on the night sky', () => {
    const tpl: Theme = { id: TEMPLATE_LYRICS_THEME, name: '주일 템플릿 (가사)', fontFamily: '"Arial", Arimo, sans-serif', fontSize: 82, fontWeight: 400,
      color: '#000000', align: 'center', vAlign: 'middle', lineHeight: 1.44, padding: 260, shadow: false, uppercase: false };
    const t = retreatLyricsTheme(tpl);
    expect(t).toMatchObject({ id: RETREAT_LYRICS_THEME, fontFamily: tpl.fontFamily, fontSize: 82, fontWeight: 400, lineHeight: 1.44, color: '#ffffff', shadow: true, noWrap: true });
  });

  it('moves 수련회 song decks made before onto it, and nothing else', () => {
    const old: Presentation = { id: 'p1', title: '곡', folder: 'Songs', themeId: 'theme_classic', retreatBg: true, slides: [{ id: 'a', group: 'Slide 1', text: '가사' }, { id: 'b', group: 'Slide 2', text: '가사 2' }] };
    expect(withRetreatLyricsTheme(old).themeId).toBe(RETREAT_LYRICS_THEME);
    expect(withRetreatLyricsTheme({ ...old, slidesEdited: true }).themeId).toBe('theme_classic');
    expect(withRetreatLyricsTheme({ ...old, retreatBg: undefined }).themeId).toBe('theme_classic');
    expect(withRetreatLyricsTheme({ ...old, folder: '0115 수련회' }).themeId).toBe('theme_classic');
    const lib = createSeedLibrary();
    const loaded = normalizeLibrary(JSON.parse(JSON.stringify({ ...lib, themes: lib.themes.filter((t) => t.id !== RETREAT_LYRICS_THEME), presentations: [...lib.presentations, old] })))!;
    expect(loaded.presentations.find((p) => p.id === 'p1')!.themeId).toBe(RETREAT_LYRICS_THEME);
    expect(loaded.themes.some((t) => t.id === RETREAT_LYRICS_THEME)).toBe(true);
  });
});
