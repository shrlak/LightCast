import { describe, expect, it } from 'vitest';
import { createSeedLibrary, DEFAULT_THEMES, NIGHT_SKY_FONT, RETREAT_BACKGROUNDS, RETREAT_LYRICS_THEME, BG_NIGHT_SKY } from '../src/domain/defaults';
import { pptxFont } from '../src/domain/fonts';
import { buildMeeting, defaultRetreat, RETREAT_SONG_TITLE_STYLE, withNightSkyFont, withRetreatLyricsTheme } from '../src/domain/retreat';
import { retreatLyricsTheme, TEMPLATE_LYRICS_THEME } from '../src/domain/templates/fill';
import { slideTextFrame } from '../src/domain/slideTextLayout';
import { normalizeLibrary } from '../src/domain/persistence';
import type { Presentation, Theme } from '../src/domain/types';

const retreatTheme = DEFAULT_THEMES.find((t) => t.id === RETREAT_LYRICS_THEME)!;

describe('찬양 lyrics: one size and one-line layout everywhere, Calibri on the night sky', () => {
  it('gives 수련회 lyrics Calibri, each line kept on one line', () => {
    expect(pptxFont(NIGHT_SKY_FONT)).toBe('Calibri');
    expect(retreatTheme).toMatchObject({ fontFamily: NIGHT_SKY_FONT, align: 'center', vAlign: 'middle', noWrap: true, color: '#ffffff' });
    expect(slideTextFrame({ id: 's', group: 'Slide 1', text: 'a' }, retreatTheme).noWrap).toBe(true);
  });

  it('builds 수련회 song decks in it', () => {
    const d = defaultRetreat('2027-01-15');
    const worship = d.meetings[0].blocks.find((b) => b.kind === 'worship')!;
    if (worship.kind === 'worship') worship.songs = [{ title: '새 노래', text: '아주 긴 첫 번째 가사 줄이 여기에 있습니다\n둘째 줄\n\n후렴' }];
    const song = buildMeeting(createSeedLibrary(), d, d.meetings[0], new Map()).presentations.find((p) => p.title === '새 노래')!;
    expect(song.themeId).toBe(RETREAT_LYRICS_THEME);
    expect(song.slides.map((s) => s.text)).toEqual(['새 노래', '아주 긴 첫 번째 가사 줄이 여기에 있습니다\n둘째 줄', '후렴']);
  });

  it('follows the church song template in size, weight and spacing, in Calibri, white on the night sky', () => {
    const tpl: Theme = { id: TEMPLATE_LYRICS_THEME, name: '주일 템플릿 (가사)', fontFamily: '"Arial", Arimo, sans-serif', fontSize: 82, fontWeight: 400,
      color: '#000000', align: 'center', vAlign: 'middle', lineHeight: 1.44, padding: 260, shadow: false, uppercase: false };
    const t = retreatLyricsTheme(tpl);
    expect(t).toMatchObject({ id: RETREAT_LYRICS_THEME, fontFamily: NIGHT_SKY_FONT, fontSize: 82, fontWeight: 400, lineHeight: 1.44, color: '#ffffff', shadow: true, noWrap: true });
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

  it('puts every text of a 수련회 meeting on the night sky in Calibri', () => {
    const d = defaultRetreat('2027-01-15');
    const m = d.meetings[0];
    for (const b of m.blocks) {
      if (b.kind === 'worship') b.songs = [{ title: '새 노래', text: '가사' }];
      if (b.kind === 'scripture') b.refs = '마태복음 14:22-33';
      if (b.kind === 'sermonTitle') b.title = '설교 제목';
      if (b.kind === 'announcements') b.text = '1. 광고\n내용';
    }
    const scripture = m.blocks.find((b) => b.kind === 'scripture')!;
    const decks = buildMeeting(createSeedLibrary(), d, m, new Map([[scripture.id, [{ id: 'v', group: '마태복음 14:22', text: '22 예수께서 …' }]]])).presentations;
    const onSky = decks.flatMap((p) => p.slides.filter((s) => (s.background ?? p.background) === RETREAT_BACKGROUNDS.nightSky || (!s.background && p.retreatBg)).map((s) => ({ p, s })));
    expect(onSky.length).toBeGreaterThan(3);
    const fonts = ({ p, s }: { p: Presentation; s: Presentation['slides'][number] }) => [
      ...(s.text ? [s.style?.fontFamily ?? DEFAULT_THEMES.find((t) => t.id === p.themeId)!.fontFamily] : []),
      ...(s.elements ?? []).filter((e) => e.kind === 'text').map((e) => e.fontFamily),
    ];
    for (const x of onSky) expect(new Set(fonts(x))).toEqual(new Set([NIGHT_SKY_FONT]));
    // The 수련회 dividers on the photos are Calibri too, as in the church's deck.
    const ann = decks.find((p) => p.slides[0].background === RETREAT_BACKGROUNDS.announcements)!;
    expect(ann.slides.map((s) => s.style?.fontFamily)).toEqual([NIGHT_SKY_FONT, NIGHT_SKY_FONT]);
  });

  it('moves any deck on the night sky to Calibri, keeping a font chosen by hand', () => {
    const deck: Presentation = { id: 'p', title: 'x', themeId: 'theme_bold', background: BG_NIGHT_SKY, slides: [
      { id: 'a', group: 'Slide 1', text: 'a' },
      { id: 'b', group: 'Slide 2', text: 'b', style: { fontFamily: 'Georgia' } },
      { id: 'c', group: 'Slide 3', text: 'c', background: { kind: 'color', value: '#fff' } },
    ] };
    expect(withNightSkyFont(deck).slides.map((s) => s.style?.fontFamily)).toEqual([NIGHT_SKY_FONT, 'Georgia', undefined]);
    const plain = { ...deck, background: { kind: 'color' as const, value: '#000' } };
    expect(withNightSkyFont(plain)).toBe(plain);
    expect(withNightSkyFont({ ...deck, slidesEdited: true }).slides[0].style).toBeUndefined();
  });

  it('opens every 수련회 song on the same title slide', () => {
    const d = defaultRetreat('2027-01-15');
    const worship = d.meetings[0].blocks.find((b) => b.kind === 'worship')!;
    if (worship.kind === 'worship') worship.songs = [{ title: '첫 곡', text: '가사 1\n\n가사 2' }, { title: '둘째 곡', text: '가사' }, { title: '가사 없는 곡', text: '' }];
    const decks = buildMeeting({ ...createSeedLibrary(), presentations: [] }, d, d.meetings[0], new Map()).presentations.filter((p) => p.folder === 'Songs');
    expect(decks.map((p) => p.title)).toEqual(['첫 곡', '둘째 곡', '가사 없는 곡']);
    for (const p of decks) expect(p.slides[0]).toMatchObject({ group: 'Title', text: p.title, style: RETREAT_SONG_TITLE_STYLE });
    expect(decks.map((p) => p.slides.length)).toEqual([3, 2, 1]);
  });

  it('gives a 수련회 song made before its title slide, once', () => {
    const old: Presentation = { id: 'p1', title: '곡', folder: 'Songs', themeId: RETREAT_LYRICS_THEME, retreatBg: true, slides: [{ id: 'a', group: 'Slide 1', text: '가사' }] };
    const fixed = withRetreatLyricsTheme(old);
    expect(fixed.slides.map((s) => [s.id, s.group, s.text])).toEqual([['p1-title', 'Title', '곡'], ['a', 'Slide 1', '가사']]);
    expect(withRetreatLyricsTheme(fixed)).toBe(fixed);
    expect(withRetreatLyricsTheme({ ...old, slidesEdited: true }).slides).toHaveLength(1);
  });
});
