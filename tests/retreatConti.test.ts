import { describe, expect, it } from 'vitest';
import plan2027 from './fixtures/retreat/conti-2027-plan.json';
import {
  cleanSongTitle, draftFromConti, joinedName, sundayBlocks, lyricBatches, lyricsFor, matchSheets, meetingDate, meetingKind, readableText, sheetGroups,
  type ContiPlan,
} from '../src/domain/retreatConti';
import { buildMeeting, defaultRetreat, meetingFileName, meetingTag } from '../src/domain/retreat';
import { readConti, type ContiReaderDeps } from '../src/domain/retreatContiRead';
import { isEmptyPlaylist, playlistsToAutoDelete } from '../src/domain/playlistCleanup';
import { createSeedLibrary } from '../src/domain/defaults';
import { buildSundayMeeting, sundaySong } from '../src/domain/retreatSunday';
import { finishedServices } from '../src/domain/sunday/cleanup';
import type { Presentation } from '../src/domain/types';

// The 2027 겨울수련회 콘티 as the AI's plan pass read it: 46 pages, a cover page per meeting, sheets after each.
const plan = plan2027 as ContiPlan;

describe('titles', () => {
  it('drops numbers, keys, marks and sheet words', () => {
    expect(cleanSongTitle('4. 마음이 상한 자를 (F) ●')).toBe('마음이 상한 자를');
    expect(cleanSongTitle('93. 하나님의 사랑이')).toBe('하나님의 사랑이');
    expect(cleanSongTitle('풀은 마르고 Lead Sheet')).toBe('풀은 마르고');
    expect(cleanSongTitle('*주 안에서 기뻐해')).toBe('주 안에서 기뻐해');
    expect(cleanSongTitle('Celebrate the light (앵콜?)')).toBe('Celebrate the light');
    expect(cleanSongTitle('시편 139편(Psalm 139)')).toBe('시편 139편(Psalm 139)');
  });
});

describe('matching songs to their sheets (2027 콘티)', () => {
  const matched = matchSheets(plan);
  const pages = (i: number) => matched[i].map((g) => g?.pages[0] ?? null);

  it('gives every song of every meeting its own sheet, in the meeting\'s pages', () => {
    expect(plan.meetings.map((m) => m.name)).toEqual(['금 오후 예배', '금 오후 기도회', '토 오전 특강 전', '토 오후 예배', '토 오후 기도회', '토 찬양집회', '주일 예배']);
    expect(pages(0)).toEqual([3, 4, 5, 6]);
    expect(pages(1)).toEqual([8, 9, 10, 11]);
    expect(pages(3)).toEqual([17, 18, 19]);
    expect(pages(5)).toEqual([26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39]);
    expect(pages(6)).toEqual([41, 42, 43, 44, 45]);
  });
  it('pairs a song with a sheet titled differently by its place', () => {
    expect(pages(2)).toEqual([13, 14, 15]); // Sing sing sing → 모두 찬양해
    expect(matched[2][2]?.title).toBe('모두 찬양해');
    expect(matched[4][3]?.title).toBe('Love Never Fails'); // 여호와께 돌아가자
    expect(matched[5][9]?.title).toBe('성령님이 임하시면'); // 성령의 불타는 교회
  });
  it('matches by title alone when the meetings have no cover pages', () => {
    const flat = { ...plan, meetings: plan.meetings.map((m) => ({ ...m, coverPage: 0 })) };
    const m = matchSheets(flat);
    expect(m[0].map((g) => g?.pages[0] ?? null)).toEqual([3, 4, 5, 6]);
    expect(m[2][2]).toBeNull();
  });
  it('reads each song once, a few pages per request', () => {
    const batches = lyricBatches(matched, 4);
    const read = batches.flat();
    const titles = read.map((g) => g.title);
    expect(new Set(titles).size).toBe(titles.length);
    expect(titles).toContain('Take It All');
    // 37 songs are sung, 31 of them different (6 come back at the 찬양집회 or 주일).
    expect(matched.flat().filter(Boolean)).toHaveLength(37);
    expect(read.length).toBe(31);
    expect(batches.every((b) => b.reduce((n, g) => n + g.pages.length, 0) <= 4)).toBe(true);
  });
});

describe('sheet pages', () => {
  it('keeps a song that runs over two pages together', () => {
    const g = sheetGroups({ sheets: [{ page: 3, title: 'A', continued: false }, { page: 4, title: 'A', continued: true }, { page: 5, title: 'B', continued: false }] });
    expect(g).toEqual([{ title: 'A', pages: [3, 4] }, { title: 'B', pages: [5] }]);
  });
  it('takes the lyrics by title, or in order when the titles differ', () => {
    const a = { title: '모두 찬양해', pages: [15] };
    const b = { title: 'Take It All', pages: [37] };
    expect(lyricsFor([a, b], { songs: [{ title: 'Take it all', lyrics: 'take' }, { title: '모두 찬양해', lyrics: 'sing' }] })).toEqual(new Map([[a, 'sing'], [b, 'take']]));
    expect(lyricsFor([a, b], { songs: [{ title: 'Sing Sing Sing', lyrics: 'sing' }, { title: '?', lyrics: 'take' }] })).toEqual(new Map([[a, 'sing'], [b, 'take']]));
    expect(lyricsFor([a, b], { songs: [{ title: 'x', lyrics: 'only one' }] }).size).toBe(0);
  });
});

describe('the draft the 2027 콘티 makes', () => {
  const base = defaultRetreat('2026-12-18');
  const d = draftFromConti({ ...base, subtitle: '피츠버그 한인 중앙교회 대학청년부' }, plan, (_m, _k, title) => ({ title, text: `${title} 가사` }), '2026-12-18');

  it('has the retreat\'s name and theme and keeps the other settings', () => {
    expect(d.name).toBe('2027 겨울수련회');
    expect(d.theme).toBe('학개를 통해 나를 점검 학개');
    expect(d.subtitle).toBe('피츠버그 한인 중앙교회 대학청년부');
    expect(d.translations).toEqual(base.translations);
  });
  it('makes five PPTs: each 기도회 joins the 예배 before it', () => {
    expect(d.meetings.map((m) => [m.name, m.date])).toEqual([
      ['금 오후 예배 + 기도회', '2027-01-15'], ['토 오전 특강 전', '2027-01-16'], ['토 오후 예배 + 기도회', '2027-01-16'],
      ['토 찬양집회', '2027-01-16'], ['주일 예배', '2027-01-17'],
    ]);
    expect(d.meetings.map(meetingFileName)).toEqual(['0115_Retreat_Afternoon', '0116_Retreat_Lecture', '0116_Retreat_Afternoon', '0116_Retreat_Praise', '0117_Retreat_Sunday']);
  });
  it('lays each meeting out by its kind, with its songs', () => {
    const kinds = d.meetings.map((m) => m.blocks.map((b) => b.kind).join(' '));
    expect(kinds[0]).toBe('title worship scripture sermonTitle blank worship prayer benediction announcements');
    expect(kinds[1]).toBe('title worship announcements');
    expect(kinds[2]).toBe('title worship scripture sermonTitle worship prayer benediction announcements');
    expect(kinds[3]).toBe('title worship prayer');
    expect(kinds[4]).toBe('worship scripture sermonTitle announcements');
    expect(d.meetings.map((m) => m.style ?? '')).toEqual(['', '', '', '', 'sunday']);
    const worship = (i: number) => d.meetings[i].blocks.flatMap((b) => (b.kind === 'worship' ? [[b.heading, ...b.songs.map((s) => s.title)]] : []));
    expect(worship(0)).toEqual([
      ['찬양', '내 안에 부어주소서', '주 안에서 기뻐해', 'another one', '마음이 상한 자를'],
      ['기도회', '비 준비하시니', '모든 상황 속에서', '주 은혜임을', '십자가를 참으신'],
    ]);
    expect(worship(2)).toEqual([
      ['찬양', '교회여 일어나라', '깊어진 삶을 주께', '나의 맘 받으소서'],
      ['기도회', '그가 오신 이유', '믿음이 없이는', '내 삶은 주의 것', '여호와께 돌아가자'],
    ]);
    expect(worship(1)).toEqual([['찬양', '주의 자비가 내려와', '천국은 마치', 'Sing sing sing']]);
    expect(worship(3)[0]).toHaveLength(15);
    expect(worship(4)).toEqual([['찬양', '시편 139편', '교회여 일어나라', '마음이 상한 자를', '임재', '우리는 주의 움직이는 교회']]);
  });
  it('keeps a 기도회 on another day, or after something other than a 예배, on its own', () => {
    const own: ContiPlan = { ...plan, meetings: [plan.meetings[0], { ...plan.meetings[1], date: '2027-01-16' }, plan.meetings[2], { ...plan.meetings[4] }] };
    expect(draftFromConti(base, own, (_m, _k, title) => ({ title, text: '' }), '2026-12-18').meetings.map((m) => m.name)).toEqual(['금 오후 예배', '금 오후 기도회', '토 오전 특강 전', '토 오후 기도회']);
  });
  it('puts each sermon at the first 예배 under it', () => {
    const of = (i: number) => d.meetings[i].blocks.flatMap((b) => (b.kind === 'scripture' ? [b.refs] : b.kind === 'sermonTitle' ? [b.title] : []));
    expect(of(0)).toEqual(['학개 1장 1-13절', '마음이 움직여 지지 않을 때']);
    expect(of(2)).toEqual(['학개 2장 10-19절', '마음이 움직인 그 이후..']);
    expect(of(4)).toEqual(['', '']);
    expect(d.meetings[0].blocks.at(-1)).toMatchObject({ kind: 'announcements', heading: 'OT | 광고' });
    expect(d.meetings[2].blocks.at(-1)).toMatchObject({ kind: 'announcements', heading: '광고' });
  });
  it('leaves struck songs out', () => {
    const struck: ContiPlan = { ...plan, meetings: [{ ...plan.meetings[0], songs: [...plan.meetings[0].songs, { title: 'Celebrate the light', key: '', struck: true, medleyWithNext: false }] }] };
    const one = draftFromConti(base, struck, (_m, _k, title) => ({ title, text: '' }), '2026-12-18');
    const titles = one.meetings[0].blocks.flatMap((b) => (b.kind === 'worship' ? b.songs.map((s) => s.title) : []));
    expect(titles).not.toContain('Celebrate the light');
    expect(titles).toHaveLength(4);
  });
});

describe('meeting names and dates', () => {
  it('knows the kind of each meeting', () => {
    expect(['금 오후 예배', '금 오후 기도회', '토 오전 특강 전', '토 찬양집회', '주일 예배', 'OT'].map(meetingKind)).toEqual(['service', 'prayer', 'lecture', 'praise', 'service', 'other']);
  });
  it('dates a meeting by its day word when no date is printed', () => {
    expect(meetingDate({ name: '토 찬양집회', date: '' }, '2027-01-15')).toBe('2027-01-16');
    expect(meetingDate({ name: '주일 예배', date: '' }, '2027-01-15')).toBe('2027-01-17');
    expect(meetingDate({ name: '주일 예배', date: '2027-01-18' }, '2027-01-15')).toBe('2027-01-18');
  });
});

describe('text layers', () => {
  it('drops a text layer whose Korean glyphs map to the wrong characters', () => {
    // From the 2027 콘티's 금 오후 예배 cover page as pdf.js reads it.
    const broken = '4기6토기전특 필지라”지(지17 )지(지부 마지(지음이지움음직지(지않 을때 –3지·지2인지그후09직 13지0지2인직지수련회 찬3지양표세트별콘티지세표콘 다3지.굵은지시●지있곡지문서에지원 음이준지움음직지(지않 을때';
    expect(readableText(broken)).toBe('');
    const praise = 'B 지 템포 지(지않7 )지(지–7 마지(지음이지r4상지(지한F때 –3지04지있명국지·들진지G지리쳐교지.온 13지·지2인지그후09직 찬3지돌땅지–찬사 땅 부3지D교지.랑백';
    expect(readableText(praise)).toBe('');
  });
  it('keeps a text layer that reads', () => {
    const good = '금 오후 기도회 금 오후 · 60분 · 4곡 1. 비 준비하시니 2. 모든 상황 속에서 3. 주 은혜임을 4. 십자가를 참으신';
    expect(readableText(good)).toBe(good);
    const table = '2027 겨울수련회 찬양 주제: 학개를 통해 나를 점검 학개 “만군의 여호와가 말하노니 너희는 자기의 행위를 살필지니라” (학개 1:7) 1. 마음이 움직여 지지 않을 때 (학개 1장 1-13절) 2. 마음이 움직인 그 이후.. (학개 2장 10-19절)';
    expect(readableText(table)).toBe(table);
  });
});

describe('reading a conti end to end (fake PDF and AI)', () => {
  const pdf = (count: number) => ({ count }) as unknown as Blob;
  const deps = (opts: { failPage?: number } = {}) => {
    const calls = { plan: 0, lyrics: [] as number[][], rendered: [] as string[] };
    const d: ContiReaderDeps = {
      render: async (file, o) => {
        const n = (file as unknown as { count: number }).count;
        const pages = o.pages ?? Array.from({ length: Math.min(n, o.maxPages ?? n) }, (_, i) => i + 1);
        calls.rendered.push(`${o.scale}:${pages.join(',')}`);
        return pages.map((page) => ({ page, blob: new Blob([String(page)]), text: page === 2 ? '필지라”지(지17 )지(지부 마지(지음이지움음직지(지않 을때 –3지·지2인지그후09직 13지0지2인직지수련회' : '' }));
      },
      toBase64: async (b) => b.text(),
      plan: async (pages) => {
        calls.plan++;
        expect(pages).toHaveLength(46);
        expect(pages[1].text).toBeUndefined();
        return plan;
      },
      lyrics: async (pages, titles) => {
        calls.lyrics.push(pages.map((p) => p.page));
        if (opts.failPage && pages.some((p) => p.page === opts.failPage)) throw new Error('model busy');
        return { songs: titles.map((t) => ({ title: t, lyrics: `${t} 가사\n둘째 줄` })) };
      },
    };
    return { d, calls };
  };

  it('reads the plan once and every different sheet once, full size', async () => {
    const { d, calls } = deps();
    const r = await readConti([pdf(46)], [], d);
    expect(calls.plan).toBe(1);
    expect(calls.lyrics.flat()).toHaveLength(31);
    expect(calls.rendered[0]).toBe('1.3:' + Array.from({ length: 46 }, (_, i) => i + 1).join(','));
    expect(calls.rendered.slice(1).every((c) => c.startsWith('2:'))).toBe(true);
    expect(r.fromSheets).toBe(37);
    expect(r.missing).toEqual([]);
    // 여호와께 돌아가자 is sung from the sheet titled Love Never Fails.
    expect(r.song(4, 3, '여호와께 돌아가자')).toEqual({ title: '여호와께 돌아가자', text: 'Love Never Fails 가사\n둘째 줄' });
    // 시편 139편 at the 주일 예배 takes the lyrics read at the 찬양집회.
    expect(r.song(6, 0, '시편 139편').text).toContain('가사');
  });
  it('falls back to the library when a sheet cannot be read', async () => {
    const { d } = deps({ failPage: 15 });
    const library = [{ id: 'p_sing', title: 'Sing Sing Sing', slides: [], themeId: 't' }] as unknown as Presentation[];
    const r = await readConti([pdf(46)], library, d);
    expect(r.failed).toHaveLength(1);
    expect(r.song(2, 2, 'Sing sing sing')).toEqual({ title: 'Sing sing sing', text: '', presentationId: 'p_sing' });
  });
});

describe('수련회 playlists are deleted only by hand', () => {
  it('never counts a 수련회 list as empty', () => {
    const lib = { presentations: [], playlists: [{ id: 'a', name: '0115 수련회 · 금 오후 예배', items: [], retreat: true }, { id: 'b', name: 'x', items: [] }, { id: 'c', name: 'y', items: [] }] };
    expect(isEmptyPlaylist(lib, lib.playlists[0])).toBe(false);
    expect(playlistsToAutoDelete(lib, 'c', new Map(), Date.now(), true).map((p) => p.id)).toEqual(['b']);
  });
  it('marks the lists the builder makes', () => {
    const d = defaultRetreat('2027-01-15');
    expect(buildMeeting(createSeedLibrary(), d, d.meetings[0], new Map()).playlist.retreat).toBe(true);
  });
  it('names the 주일 file apart from the others', () => {
    expect(meetingTag('주일 예배')).toBe('Sunday');
    expect(meetingTag('금 오후 기도회')).toBe('Prayer');
    expect(meetingTag('금 오후 예배 + 기도회')).toBe('Afternoon');
    expect(joinedName('금 오후 예배', '금 오후 기도회')).toBe('금 오후 예배 + 기도회');
    expect(joinedName('금요일 저녁예배', '기도회')).toBe('금요일 저녁예배 + 기도회');
  });
});

describe('the 주일 예배 keeps the usual Sunday service', () => {
  const lib = createSeedLibrary();
  const song = lib.presentations.find((p) => p.folder === 'Songs')!;
  const m = {
    id: 'mt', name: '주일 예배', date: '2027-01-17', style: 'sunday' as const,
    blocks: sundayBlocks([{ title: '새 노래', text: '첫 줄\n둘째 줄\n\n후렴' }, { title: song.title, text: '', presentationId: song.id }], { title: '설교 제목', passage: '' }),
  };
  const built = buildSundayMeeting(lib, m, { templates: null, refs: [], chunks: [], scriptureSlides: [] });

  it('is built like a 주일예배, with the Front and Back', () => {
    const headers = built.playlist.items.flatMap((i) => (i.kind === 'header' ? [i.title] : []));
    expect(headers[0]).toBe('Front');
    expect(headers).toContain('찬양');
    expect(headers.at(-1)).toBe('Back / End');
    const songDeck = built.presentations.find((p) => p.title === '새 노래')!;
    expect(songDeck.slides.map((s) => s.text)).toEqual(['첫 줄\n둘째 줄', '후렴']);
    expect(built.playlist.items.some((i) => i.kind !== 'header' && i.presentationId === song.id)).toBe(true);
  });
  it('stays a 수련회 PPT: named for the retreat, marked, never cleaned up', () => {
    expect(built.playlist).toMatchObject({ name: '0117 수련회 · 주일 예배', retreat: true });
    expect(built.presentations.some((p) => p.folder === '0117 주일예배')).toBe(false);
    expect(built.presentations.filter((p) => p.folder !== 'Songs').every((p) => p.folder === '0117 수련회')).toBe(true);
    const withIt = { ...lib, presentations: [...lib.presentations, ...built.presentations], playlists: [...lib.playlists, built.playlist] };
    expect(finishedServices(withIt, new Date('2027-01-18T12:00:00')).playlistIds).toEqual([]);
    // Even a list that happens to be named like a 주일예배 is left alone when it is a 수련회 list.
    const named = { ...withIt, playlists: [...lib.playlists, { ...built.playlist, name: '0117 주일예배' }] };
    expect(finishedServices(named, new Date('2027-01-18T12:00:00')).playlistIds).toEqual([]);
  });
  it('takes library songs as they are and lyrics as parts', () => {
    expect(sundaySong({ title: 'a', text: '', presentationId: 'p1' })).toEqual({ title: 'a', sections: [], presentationId: 'p1' });
    expect(sundaySong({ title: 'b', text: 'x\ny\n\nz' }).sections).toEqual([{ label: 'Verse 1', lines: ['x', 'y'] }, { label: 'Verse 2', lines: ['z'] }]);
  });
});
