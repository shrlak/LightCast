import { describe, expect, it } from 'vitest';
import { alignLines, fitRetreatLyrics, fitSong, libraryLyrics, onlineParagraphs, type OnlineLyrics } from '../src/domain/retreatLyricsFit';
import { defaultRetreat, lyricSlides, newBlock, type Meeting } from '../src/domain/retreat';
import type { Presentation } from '../src/domain/types';

// Made-up lyrics: the repository is public.
const page: OnlineLyrics = { title: '빛 가운데 걷는 노래 가사', host: 'example.org', paragraphs: [
  ['빛 가운데 우리 걸어가네', '손 잡고 함께 걸어가네', '주님 앞에 노래하네'],
  ['아침이 오면 일어나', '새 노래로 찬양해'],
] };
const libSong: Presentation = { id: 'lib1', title: '빛 가운데 걷는 노래', themeId: 'theme_classic', folder: 'Songs', slides: [
  { id: 't', group: 'Title', text: '빛 가운데 걷는 노래' },
  { id: 'a', group: 'Verse 1', text: '빛 가운데\n우리 걸어가네' },
  { id: 'b', group: 'Chorus', text: '아침이 오면\n일어나' },
] };

describe('수련회 lyrics: one paragraph, one slide', () => {
  it('keeps a paragraph of any length on one slide', () => {
    expect(lyricSlides('1\n2\n3\n4\n5\n\n6\n7\n8\n\n9')).toEqual(['1\n2\n3\n4\n5', '6\n7\n8', '9']);
  });
});

describe('line breaks from a page printing the same words', () => {
  it('re-breaks the 악보 words at the page\'s lines, and splits where the page starts a new paragraph', () => {
    const sheet = '빛 가운데 우리\n걸어가네 손 잡고 함께\n걸어가네 주님 앞에 노래하네\n아침이 오면 일어나 새 노래로\n찬양해';
    const a = alignLines(sheet, page.paragraphs);
    expect(a.coverage).toBe(1);
    expect(a.text).toBe('빛 가운데 우리 걸어가네\n손 잡고 함께 걸어가네\n주님 앞에 노래하네\n\n아침이 오면 일어나\n새 노래로 찬양해');
  });
  it('keeps the 악보\'s own paragraphs (a repeat stays a slide of its own)', () => {
    const a = alignLines('아침이 오면 일어나 새 노래로 찬양해\n\n아침이 오면 일어나 새 노래로 찬양해', page.paragraphs);
    expect(lyricSlides(a.text)).toEqual(['아침이 오면 일어나\n새 노래로 찬양해', '아침이 오면 일어나\n새 노래로 찬양해']);
  });
  it('leaves a paragraph the page does not have as it was', () => {
    const a = alignLines('전혀 다른 노래의\n가사 한 줄', page.paragraphs);
    expect(a).toEqual({ text: '전혀 다른 노래의\n가사 한 줄', coverage: 0 });
  });
});

describe('fitSong', () => {
  it('takes the page\'s lines first', () => {
    const r = fitSong({ title: '빛 가운데 걷는 노래', text: '아침이 오면 일어나 새 노래로 찬양해' }, [page], [libSong]);
    expect(r).toEqual({ source: 'online', song: { title: '빛 가운데 걷는 노래', text: '아침이 오면 일어나\n새 노래로 찬양해' } });
  });
  it('without a matching page, takes the library song of that title as it is', () => {
    const r = fitSong({ title: '빛 가운데 걷는 노래', text: '아무 가사' }, [], [libSong]);
    expect(r).toEqual({ source: 'library', song: { title: '빛 가운데 걷는 노래', text: '빛 가운데\n우리 걸어가네\n\n아침이 오면\n일어나' } });
    expect(libraryLyrics(libSong)).toBe('빛 가운데\n우리 걸어가네\n\n아침이 오면\n일어나');
  });
  it('with no words at all, takes a page of that title', () => {
    const r = fitSong({ title: '빛 가운데 걷는 노래', text: '' }, [page], []);
    expect(r.source).toBe('online');
    expect(lyricSlides(r.song.text)).toHaveLength(2);
    expect(fitSong({ title: '다른 노래', text: '' }, [page], []).source).toBe('none');
  });
  it('keeps the words when nothing else has the song', () => {
    expect(fitSong({ title: '모르는 노래', text: 'a\nb' }, [], [])).toEqual({ source: 'kept', song: { title: '모르는 노래', text: 'a\nb' } });
  });
});

describe('fitRetreatLyrics', () => {
  it('looks each title up once and leaves the 주일 예배 alone', async () => {
    const d = defaultRetreat('2027-01-15');
    const worship = (title: string, text: string) => ({ ...newBlock('worship'), songs: [{ title, text }] }) as Meeting['blocks'][number];
    d.meetings = [
      { ...d.meetings[0], blocks: [worship('빛 가운데 걷는 노래', '아침이 오면 일어나 새 노래로 찬양해')] },
      { ...d.meetings[1], blocks: [worship('빛 가운데 걷는 노래', '아침이 오면 일어나 새 노래로 찬양해')] },
      { ...d.meetings[2], style: 'sunday', blocks: [worship('주일 찬양', 'x')] },
    ];
    const asked: string[] = [];
    const r = await fitRetreatLyrics(d, [], async (t) => { asked.push(t); return [page]; });
    expect(asked).toEqual(['빛 가운데 걷는 노래']);
    const texts = r.draft.meetings.map((m) => m.blocks.flatMap((b) => (b.kind === 'worship' ? b.songs.map((s) => s.text) : [])));
    expect(texts).toEqual([['아침이 오면 일어나\n새 노래로 찬양해'], ['아침이 오면 일어나\n새 노래로 찬양해'], ['x']]);
    expect(r.online).toBe(1);
  });
  it('reads a page\'s parts in its play order', () => {
    expect(onlineParagraphs([{ label: 'V', lines: ['a', ' b '] }, { label: 'C', lines: ['c'] }], ['V', 'C', 'C'])).toEqual([['a', 'b'], ['c'], ['c']]);
    expect(onlineParagraphs([{ label: 'V', lines: ['a'] }])).toEqual([['a']]);
  });
});
