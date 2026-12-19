import { describe, expect, it } from 'vitest';
import type { Presentation, Slide, SlideElement } from '../src/domain/types';
import type { LibrarySong } from '../src/domain/online';
import type { ServiceTemplates } from '../src/domain/templates/serviceTemplates';
import { shareLibrarySongs, shareMessage, songEntry, songsToShare } from '../src/domain/sunday/librarySync';
import { buildService } from '../src/domain/sunday/service';
import { createSeedLibrary } from '../src/domain/defaults';

const deck = (id: string, title: string, slides: [string, string][], extra: Partial<Presentation> = {}): Presentation => ({
  id, title, themeId: 'theme_sunday', folder: 'Songs', slides: slides.map(([group, text], i) => ({ id: `${id}_${i}`, group, text })), ...extra,
});
const shared = (title: string, lines: string[], updatedAt?: string): LibrarySong => ({ title, sections: [{ label: 'V', lines }], updatedAt });

describe('a local song as the shared 찬양 라이브러리 stores it', () => {
  it('reads its parts off the slides: no title slide, slides of a part split by a blank line, a repeated part played again', () => {
    const p = deck('a', '주님의 사랑', [['Title', '주님의 사랑'], ['Verse 1', '하나\n둘'], ['Verse 1', '셋'], ['Chorus', '후렴'], ['Verse 2', '넷'], ['Chorus', '후렴']], { meta: { key: 'G' } });
    expect(songEntry(p)).toEqual({
      title: '주님의 사랑', key: 'G',
      sections: [{ label: 'Verse 1', lines: ['하나', '둘', '', '셋'] }, { label: 'Chorus', lines: ['후렴'] }, { label: 'Verse 2', lines: ['넷'] }],
      order: ['Verse 1', 'Chorus', 'Verse 2', 'Chorus'],
    });
  });

  it('keeps the song’s own parts when it has them, and reads 수련회 numbered slides as one part', () => {
    const own = deck('b', 'X', [['Verse', 'slide text']], { songSource: { sections: [{ label: 'V1', lines: ['가', '나'] }], order: ['V1', 'V1'] } });
    expect(songEntry(own)).toMatchObject({ sections: [{ label: 'V1', lines: ['가', '나'] }], order: ['V1', 'V1'] });
    const retreat = deck('c', 'Y', [['Title', 'Y'], ['Slide 1', '하나'], ['Slide 2', '둘']]);
    expect(songEntry(retreat)).toMatchObject({ sections: [{ label: 'V', lines: ['하나', '', '둘'] }], order: [] });
    expect(songEntry(deck('d', 'Z', [['Title', 'Z']]))).toBeNull();
  });
});

describe('which songs go into the shared library', () => {
  const local = [
    deck('new', '새 노래', [['V', '새 가사']]),
    deck('same', '같은 노래', [['V', '같은  가사']]),
    deck('edited', '고친 노래', [['V', '고친 가사']], { updatedAt: Date.parse('2026-12-10T00:00:00Z') }),
    deck('older', '옛 노래', [['V', '옛 가사']], { updatedAt: Date.parse('2026-01-01T00:00:00Z') }),
    deck('nostamp', '도장 없는 노래', [['V', '다른 가사']]),
    deck('gone', '지운 노래', [['V', '가사']]),
    deck('p_grace', 'Amazing Grace', [['Verse 1', 'Amazing grace']]),
    deck('notsong', '0712 Front', [['Front', '기도']], { folder: '0712 주일예배' }),
    { ...deck('online', '온라인 노래', [['V', '온라인']]), online: true },
  ];
  const server = {
    entries: [
      shared('같은 노래', ['같은 가사']),
      shared('고친 노래', ['처음 가사'], '2026-12-01T00:00:00Z'),
      shared('옛 노래', ['새 가사'], '2026-06-01T00:00:00Z'),
      shared('도장 없는 노래', ['원래 가사'], '2026-06-01T00:00:00Z'),
    ],
    deletedTitles: ['지운 노래'],
  };

  it('sends what the church library lacks and what was edited here after its copy, nothing else', () => {
    expect(songsToShare(local, server).map((s) => s.title)).toEqual(['새 노래', '고친 노래']);
  });

  it('sends the newer of two local copies of one title', () => {
    const two = [deck('x1', '두 노래', [['V', '먼저']], { updatedAt: 2 }), deck('x2', '두노래!', [['V', '나중']], { updatedAt: 1 })];
    expect(songsToShare(two, { entries: [], deletedTitles: [] }).map((s) => s.sections[0].lines)).toEqual([['먼저']]);
  });

  it('registers each song, reports the ones that failed and an unreachable library', async () => {
    const sent: string[] = [];
    const r = await shareLibrarySongs(local, {
      fetchSharedSongs: async () => server,
      registerSharedSong: async (s) => { if (s.title === '고친 노래') throw new Error('x'); sent.push(s.title); },
    });
    expect(r).toEqual({ saved: ['새 노래'], failed: ['고친 노래'] });
    expect(sent).toEqual(['새 노래']);
    expect(shareMessage(r)).toMatch(/1곡을 교회 찬양 라이브러리에 저장/);
    const off = await shareLibrarySongs(local, { fetchSharedSongs: async () => null, registerSharedSong: async () => undefined });
    expect(off.offline).toBe(true);
    expect(shareMessage({ saved: [], failed: [] })).toBeNull();
  });
});

const text = (id: string, t: string, y = 100): SlideElement => ({ id, kind: 'text', x: 300, y, w: 1300, h: 200, text: t, paragraphs: t.split('\n').map((line) => ({ text: line, fontSize: 40 })) });
const slide = (group: string, elements: SlideElement[]): Slide => ({ id: `s_${group}`, group, text: '', elements, background: { kind: 'media', mediaId: `bg_${group}`, mediaType: 'image', fit: 'cover' } });
const TPL: ServiceTemplates = {
  front: [slide('Front', [text('t1', '기도제목 1')])],
  prayer: slide('기도', [text('p', '기도\nPrayer')]),
  announceTitle: slide('광고', [text('a', '광고')]),
  announceItem: slide('광고', [text('h', '광고', 60), text('it', '1. <x>', 230), text('b', 'y', 330)]),
  songTitle: slide('Title', [text('st', '주님의 사랑', 460)]),
  songLyrics: slide('찬양', [text('ly', '눈부신 햇살', 211), text('sm', '주님의 사랑', 24)]),
  bibleTitle: slide('성경 말씀', [text('bt', '{{RANGE_KO}}', 560)]),
  bibleVerse: slide('성경 말씀', [text('vb', '{{BODY}}', 250)]),
  sermon: slide('설교', [text('sh', '설교', 186)]),
  keys: { front: 'f1', song: 's1' },
};

describe('a 예배 built with the church templates', () => {
  it('keeps a song read for it in the 찬양 라이브러리 when the library lacks it', () => {
    const lib = createSeedLibrary();
    const { presentations } = buildService(lib, {
      date: new Date(2026, 6, 12), templates: TPL,
      songs: [{ title: '새 노래', sections: [{ label: 'V', lines: ['라라'] }] }, { title: 'Doxology', sections: [{ label: 'V', lines: ['Praise God'] }] }],
      scriptureSlides: [], sermonSlides: [], prayerTopics: [], announcements: [], extraSlides: [],
    });
    const songs = presentations.filter((p) => p.folder === 'Songs');
    expect(songs.map((p) => p.title)).toEqual(['새 노래']);
    expect(presentations.some((p) => p.folder === '0712 주일예배' && p.title === '새 노래')).toBe(true);
  });
});
