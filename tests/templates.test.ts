import { describe, expect, it } from 'vitest';
import type { Library, Presentation, Slide, SlideElement } from '../src/domain/types';
import type { RenderedSlide } from '../src/domain/io/pptxRender';
import { fillTokens, frameFor, patchElement, slideFromRendered, withElementText } from '../src/domain/templates/convert';
import { announcementSlides, fillFront, scriptureSlides, sermonTitleSlide, songInTemplate, songStyleUpdates, templateLyricsTheme, TEMPLATE_LYRICS_THEME } from '../src/domain/templates/fill';
import type { ServiceTemplates } from '../src/domain/templates/serviceTemplates';
import { createLiveService, ensureServiceSection, insertIntoSection, SECTION, sectionPresentations } from '../src/domain/sunday/liveDeck';
import { createSeedLibrary, LYRIC_THEME_IDS } from '../src/domain/defaults';
import { parseRefs } from '../src/domain/bible/refs';

const text = (id: string, t: string, y = 100, extra: Partial<SlideElement> = {}): SlideElement => ({
  id, kind: 'text', x: 300, y, w: 1300, h: 200, text: t, paragraphs: t.split('\n').map((line, i) => ({ text: line, fontSize: i ? 40 : 60, bold: i === 0 || undefined })), ...extra,
});
const slide = (group: string, elements: SlideElement[]): Slide => ({ id: `s_${group}`, group, text: '', elements, background: { kind: 'media', mediaId: `bg_${group}`, mediaType: 'image', fit: 'cover' } });

const TPL: ServiceTemplates = {
  front: [
    slide('Front', [text('t1', '지금은 기도로 예배를 준비하는\n시간입니다.'), text('t2', '기도제목 1\n기도제목 2', 300)]),
    slide('Front', [text('d', '빛주사랑\n대학청년부\n07/12/2026', 800)]),
    slide('Front', [text('c', '신앙고백\nApostles’ Creed')]),
  ],
  prayer: slide('기도', [text('p', '기도\nPrayer')]),
  announceTitle: slide('광고', [text('a', '광고\nAnnouncement')]),
  announceItem: slide('광고', [text('h', '광고\nAnnouncements', 60), text('it', '1. <새가족 환영>', 230), text('b', '오늘 처음 오신 분들을 환영합니다!', 330)]),
  songTitle: slide('Title', [text('st', '주님의 사랑', 460)]),
  songLyrics: slide('찬양', [text('ly', '눈부신 햇살\n저 하늘 너머', 211, { x: 254, w: 1412, h: 640 }), text('sm', '주님의 사랑', 24, { w: 590, h: 73 })]),
  bibleTitle: slide('성경 말씀', [text('bt', '{{RANGE_KO}}\n{{RANGE_EN}}', 560), text('bl', '성경 말씀\nBible verse', 250)]),
  bibleVerse: slide('성경 말씀', [
    text('vh', '{{RANGE_KO}}\n{{RANGE_EN}}', 33),
    text('vb', '{{TITLE}} {{CHAP}}장 {{PARA}}절\n{{BODY}}', 250),
    text('v2', '{{ETITLE}} {{CHAP}}:{{PARA}}\n{{BODY2}}', 736),
  ]),
  sermon: slide('설교', [text('sh', '설교\nSermon', 186), text('sp', '방태준 목사님', 822), text('stt', '{{SERMON_TITLE}}\n{{RANGE_KO}}', 482)]),
  keys: { front: 'f1', song: 's1' },
};
const els = (s: Slide) => (s.elements ?? []).map((e) => e.text);

describe('PPTX slide conversion', () => {
  it('fills the 4:3 canvas with a 4:3 slide and maps text boxes to canvas pixels', () => {
    const f = frameFor(9144000, 6858000);
    expect(f.x).toBe(0);
    expect(f.y).toBe(0);
    const wide = frameFor(12192000, 6858000); // 16:9 sermon deck: bars above and below
    expect(wide.x).toBe(0);
    expect(wide.y).toBeGreaterThan(0);
    const rs: RenderedSlide = {
      index: 0, widthEmu: 9144000, heightEmu: 6858000, shapes: [
        { kind: 'text', xEmu: 0, yEmu: 0, wEmu: 9144000, hEmu: 1000000, anchor: 'ctr', paragraphs: [{ align: 'ctr', runs: [{ text: '기도', sizePt: 40, bold: true, color: '#000000', fontFamily: 'Arial' }] }, { runs: [{ text: 'Prayer', sizePt: 30 }] }] },
        { kind: 'text', xEmu: 0, yEmu: 0, wEmu: 100, hEmu: 100, paragraphs: [{ runs: [{ text: '  ' }] }] },
        { kind: 'picture', xEmu: 0, yEmu: 0, wEmu: 100, hEmu: 100, imageUrl: 'blob:x' },
      ],
    };
    const s = slideFromRendered(rs, 'bg', 'Front');
    expect(s.text).toBe('');
    expect(s.background).toEqual({ kind: 'media', mediaId: 'bg', mediaType: 'image', fit: 'cover' });
    expect(s.elements).toHaveLength(1);
    const [el] = s.elements!;
    expect(el.text).toBe('기도\nPrayer');
    expect(el.x).toBe(14); // 0.1" inset
    expect(el.paragraphs![0]).toMatchObject({ fontSize: 80, bold: true, align: 'center' });
    expect(el.paragraphs![1].fontSize).toBe(60);
    expect(el.vAlign).toBe('middle');
    expect(el.fontFamily).toContain('Arimo');
  });

  it('keeps per-line formatting when text or size changes', () => {
    const el = text('x', '제목\n본문');
    const next = withElementText(el, '새 제목\n줄 1\n줄 2');
    expect(next.paragraphs!.map((p) => [p.text, p.fontSize])).toEqual([['새 제목', 60], ['줄 1', 40], ['줄 2', 40]]);
    const bigger = patchElement({ ...el, fontSize: 60 }, { fontSize: 120 });
    expect(bigger.paragraphs!.map((p) => p.fontSize)).toEqual([120, 120]);
    expect(patchElement(el, { color: '#ff0000' }).paragraphs!.every((p) => p.color === undefined)).toBe(true);
    // The box stays as it is when the font gets bigger (and stops fitting itself to the text).
    expect(patchElement({ ...el, fontSize: 60 }, { fontSize: 120 })).toMatchObject({ x: el.x, y: el.y, w: el.w, h: el.h, autoFit: false });
  });

  it('fills tokens and drops lines whose value is missing', () => {
    expect(fillTokens('{{TITLE}} {{CHAP}}장 {{PARA}}절\n{{BODY}}', { TITLE: '창세기', CHAP: '1', PARA: '1-3', BODY: '1 태초에' })).toBe('창세기 1장 1-3절\n1 태초에');
    expect(fillTokens('{{SERMON_TITLE}}\n{{RANGE_KO}}', { RANGE_KO: '요한복음 3:16' })).toBe('요한복음 3:16');
    expect(fillTokens('plain', {})).toBe('plain');
  });
});

describe('church template filling', () => {
  it('puts the 기도제목 in the Front prayer box and the date on the welcome slide, in the template fonts', () => {
    const out = fillFront(TPL, new Date(2026, 9, 18), [{ title: '예배', points: ['은혜'] }]);
    expect(out).toHaveLength(TPL.front.length);
    expect(els(out[1])[0]).toBe('빛주사랑\n대학청년부\n10/18/2026');
    expect(els(out[0])).toEqual([els(TPL.front[0])[0], '1. 예배\n● 은혜']);
    expect(out[0].elements![0]).toEqual({ ...TPL.front[0].elements![0], id: out[0].elements![0].id, autoFit: false, maximizeFont: false, preferredFontSize: undefined });
    expect(out[0].elements![1]).toMatchObject({ x: 300, y: 300, w: 1300, h: 200, role: 'prayer' });
    expect(out[0].elements![1].paragraphs!.map((p) => [p.fontSize, p.bold])).toEqual([[60, true], [60, undefined]]);
    expect(out.every((s) => s.preserveTextLayout && s.style?.autoFit === false)).toBe(true);
    expect(out.flatMap((s) => s.elements!).filter((e) => e.kind === 'text').every((e) => e.autoFit === false)).toBe(true);
    expect(out[0].id).not.toBe(TPL.front[0].id);
  });

  it('makes a 광고 title slide and one slide per announcement', () => {
    const slides = announcementSlides(TPL, [{ title: '수련회', body: ['등록 마감', '이번 주'], links: ['https://x.y'] }, { title: '식사', body: ['점심'], links: [] }]);
    expect(slides).toHaveLength(3);
    expect(els(slides[1])).toEqual(['광고\nAnnouncements', '1. <수련회>', '등록 마감\n이번 주', undefined]);
    // The link is a QR code object on the slide (movable, resizable, deletable), in the bottom-right corner.
    expect(slides[1].qr).toBeUndefined();
    expect(slides[1].elements![3]).toMatchObject({ kind: 'qr', link: 'https://x.y', x: 1140, y: 780, w: 240, h: 240 });
    expect(els(slides[2])[1]).toBe('2. <식사>');
    expect(announcementSlides(TPL, [])).toEqual([]);
  });

  it('puts a song in the template design without touching its lyrics', () => {
    const song: Presentation = {
      id: 'p_song', title: '은혜', themeId: 'theme_sunday', online: true, folder: 'Songs',
      slides: [{ id: 'a', group: 'Verse 1', text: '내가 누려왔던', caption: 'x' }, { id: 'b', group: 'Chorus', text: '모든 것이 은혜' }],
      arrangements: [{ id: 'ar', name: 'Default', groups: ['Title', 'Verse 1', 'Chorus'] }],
    };
    const out = songInTemplate(song, TPL, '1018 주일예배');
    expect(out.id).not.toBe(song.id);
    expect(out.online).toBeUndefined();
    expect(out.themeId).toBe(TEMPLATE_LYRICS_THEME);
    expect(out.background).toEqual(TPL.songLyrics.background);
    expect(out.slides.map((s) => s.group)).toEqual(['Title', 'Verse 1', 'Chorus']);
    expect(els(out.slides[0])).toEqual(['은혜']);
    expect(out.slides[1].text).toBe('내가 누려왔던');
    expect(out.slides[1].caption).toBeUndefined();
    expect(els(out.slides[1])).toEqual(['은혜']); // small title in the corner
    expect(out.arrangements![0].groups).toEqual(['Title', 'Verse 1', 'Chorus']); // the title slide opens it
  });

  it('preserves individual song edits on automatic template refresh and service copies', () => {
    const song: Presentation = {
      id: 'edited', title: '편집한 찬양', themeId: TEMPLATE_LYRICS_THEME, folder: 'Songs', slidesEdited: true,
      slides: [{ id: 'kept', group: 'Verse 1', text: '수정한 가사', style: { fontSize: 99 }, background: { kind: 'color', value: '#112233' } }],
    };
    expect(songStyleUpdates([song], TPL, 2)).toEqual([]);
    const copy = songInTemplate(song, TPL, '1025 주일예배');
    expect(copy.slides).toHaveLength(1);
    expect(copy.slides[0]).toMatchObject({ text: '수정한 가사', style: { fontSize: 99 }, background: { kind: 'color', value: '#112233' } });
    expect(copy.slides[0].id).not.toBe('kept');
    expect(copy.folder).toBe('1025 주일예배');
  });

  it('derives the lyrics theme from the template’s lyric box', () => {
    const t = templateLyricsTheme(TPL);
    expect(t.id).toBe(TEMPLATE_LYRICS_THEME);
    expect(t.fontSize).toBe(60);
    expect(t.padding).toBe(254);
  });

  it('fills the Bible and sermon templates', () => {
    const { refs } = parseRefs('요한복음 3:16-17');
    const chunk = { ref: refs[0], label: '요한복음 3:16-17', nameKo: '요한복음', nameEn: 'John', chapter: 3, verses: '16-17', lines: ['16 하나님이', '17 하나님이'], lines2: [], texts: ['하나님이 세상을', '하나님이 그 아들을'], texts2: [], langs: ['ko'] as ['ko'] };
    const slides = scriptureSlides(TPL, { refs, chunks: [chunk] });
    expect(slides).toHaveLength(2);
    expect(els(slides[0])[0]).toBe('요한복음 3:16-17\nJohn 3:16-17');
    expect(els(slides[1])).toEqual(['요한복음 3:16-17\nJohn 3:16-17', '요한복음 3장 16-17절\n하나님이 세상을 하나님이 그 아들을']);
    // English picked first: the Korean verse still goes under the Korean name, the English one below.
    const enFirst = { ...chunk, texts: ['For God so loved'], texts2: chunk.texts, langs: ['en', 'ko'] as ['en', 'ko'] };
    const [, verse] = scriptureSlides(TPL, { refs, chunks: [enFirst] });
    expect(els(verse).slice(1)).toEqual(['요한복음 3장 16-17절\n하나님이 세상을 하나님이 그 아들을', 'John 3:16-17\nFor God so loved']);
    const sermon = sermonTitleSlide(TPL, { refs, sermonTitle: '사랑', preacher: '김목사' });
    expect(els(sermon)).toEqual(['설교\nSermon', '김목사', '사랑\n요한복음 3:16-17']);
  });
});

describe('live 주일예배 playlist', () => {
  const lib: Library = createSeedLibrary();
  const date = new Date(2026, 9, 18);
  const live = createLiveService(lib, TPL, date);
  const title = (id: string) => live.presentations.find((p) => p.id === id)?.title ?? lib.presentations.find((p) => p.id === id)?.title ?? id;
  const outline = (items = live.playlist.items) => items.map((i) => (i.kind === 'header' ? `# ${i.title}` : title(i.presentationId)));

  it('lays out the service like the ppt program', () => {
    expect(live.playlist.name).toBe('1018 주일예배');
    expect(outline()).toEqual(['# Front', '1018 Front', '# 찬양', '1018 기도', '# 성경 말씀', '# 설교', '1018 설교', '1018 기도', '# 설교 후 찬양', '# 광고', '# Back / End', '주일예배 Back']);
  });

  it('inserts songs before the section’s 기도 and replaces them on a new 콘티', () => {
    let pl = insertIntoSection(live.playlist, SECTION.songs, ['song1', 'song2']);
    expect(outline(pl.items).slice(2, 6)).toEqual(['# 찬양', 'song1', 'song2', '1018 기도']);
    pl = insertIntoSection(pl, SECTION.songs, ['song3'], { replace: true });
    expect(sectionPresentations(pl, SECTION.songs)).toEqual(['song3']);
    expect(outline(pl.items).slice(2, 5)).toEqual(['# 찬양', 'song3', '1018 기도']);
  });

  it('gives 설교 후 찬양 its own 기도, and removes it when emptied', () => {
    let pl = insertIntoSection(live.playlist, SECTION.after, ['late']);
    const i = outline(pl.items).indexOf('# 설교 후 찬양');
    expect(outline(pl.items).slice(i, i + 3)).toEqual(['# 설교 후 찬양', 'late', '1018 기도']);
    pl = insertIntoSection(pl, SECTION.after, [], { replace: true });
    expect(outline(pl.items).slice(i, i + 2)).toEqual(['# 설교 후 찬양', '# 광고']);
  });

  it('creates a missing song section before the Bible and retains registration order without a prayer', () => {
    let pl = { ...live.playlist, items: live.playlist.items.filter((i) => i.kind !== 'header' && title(i.presentationId).endsWith('기도') ? false : !(i.kind === 'header' && i.title === SECTION.songs)) };
    pl = insertIntoSection(pl, SECTION.songs, ['z-song']);
    pl = insertIntoSection(pl, SECTION.songs, ['a-song']);
    pl = insertIntoSection(pl, SECTION.songs, ['m-song']);
    const list = outline(pl.items);
    expect(list.indexOf('# 찬양')).toBeGreaterThan(list.indexOf('# Front'));
    expect(list.indexOf('# 찬양')).toBeLessThan(list.indexOf('# 성경 말씀'));
    expect(sectionPresentations(pl, SECTION.songs)).toEqual(['z-song', 'a-song', 'm-song']);
    pl = insertIntoSection(pl, SECTION.songs, ['new-song'], { replace: true });
    expect(sectionPresentations(pl, SECTION.songs)).toEqual(['new-song']);
    expect(outline(pl.items)).not.toContain('m-song');
  });

  it('repairs misplaced songs without sorting them and recognizes FRONT/Bible header variants', () => {
    const items = live.playlist.items.filter((i) => i.kind !== 'header' || i.title !== SECTION.songs).map((i) => i.kind === 'header' && i.title === SECTION.front ? { ...i, title: 'FRONT' } : i.kind === 'header' && i.title === SECTION.bible ? { ...i, title: '성경말씀' } : i);
    const pl = ensureServiceSection({ ...live.playlist, items: [...items, { id: 'late-h', kind: 'header', title: SECTION.songs }, { id: 'z', presentationId: 'z-song' }, { id: 'a', presentationId: 'a-song' }] }, SECTION.songs, [...lib.presentations, ...live.presentations]);
    expect(outline(pl.items).indexOf('# 찬양')).toBeLessThan(outline(pl.items).indexOf('# 성경말씀'));
    expect(sectionPresentations(pl, SECTION.songs, [...lib.presentations, ...live.presentations])).toEqual(['z-song', 'a-song']);
    expect(ensureServiceSection(pl, SECTION.songs)).toBe(pl);
  });

  it('recognizes a closing prayer used only once without mistaking the last song for it', () => {
    const prayer = live.presentations.find((p) => p.title.endsWith('기도'))!;
    const pl = { ...live.playlist, items: [
      { id: 'h', kind: 'header' as const, title: SECTION.songs },
      { id: 'p', presentationId: prayer.id },
      { id: 'b', kind: 'header' as const, title: SECTION.bible },
    ] };
    const opts = { presentations: [...lib.presentations, ...live.presentations] };
    const first = insertIntoSection(pl, SECTION.songs, ['first'], opts);
    const second = insertIntoSection(first, SECTION.songs, ['second'], opts);
    expect(second.items.slice(1, 4).map((i) => i.kind === 'header' ? i.title : i.presentationId)).toEqual(['first', 'second', prayer.id]);
    expect(sectionPresentations(second, SECTION.songs, opts.presentations)).toEqual(['first', 'second']);
  });
});

describe('church Back deck', () => {
  const back = [slide('Back', [text('k', '공동체 고백송\n“Celebrate the Light”')]), slide('Back', [text('o', '헌금\nOffering')])];
  const tpl = { ...TPL, back };
  const date = new Date(2026, 9, 18);

  it('replaces the placeholder Back deck in a new service', () => {
    const lib = createSeedLibrary();
    const live = createLiveService(lib, tpl, date);
    const backPres = live.presentations.find((p) => p.title === '1018 Back')!;
    expect(backPres.slides.map((s) => s.elements![0].text)).toEqual(['공동체 고백송\n“Celebrate the Light”', '헌금\nOffering']);
    expect(live.playlist.items.at(-1)).toMatchObject({ presentationId: backPres.id });
  });

  it('keeps a Back deck the church has already registered or customised', () => {
    const lib = createSeedLibrary();
    const custom = { ...lib, presentations: lib.presentations.map((p) => (p.id === lib.sunday.backId ? { ...p, slides: [{ id: 'mine', group: 'Back', text: '축도' }] } : p)) };
    const live = createLiveService(custom, tpl, date);
    expect(live.presentations.some((p) => p.title === '1018 Back')).toBe(false);
    expect(live.playlist.items.at(-1)).toMatchObject({ presentationId: lib.sunday.backId });
  });
});

describe('공동체 고백송 and template deck sync', async () => {
  const { applyConfessionSong, findConfessionBlock, findConfessionSong, songSections } = await import('../src/domain/templates/confession');
  const { templateDeckUpdates } = await import('../src/domain/templates/register');
  const bg = (id: string) => ({ kind: 'media', mediaId: `tpl-abc-${id}`, mediaType: 'image', fit: 'cover' }) as const;
  const back: Slide[] = [
    { ...slide('Back', [text('m', '공동체 고백송\n“Celebrate the Light”')]), background: bg('0') },
    { ...slide('Back', [text('hid', '우리 모일 때', 7, { w: 380, h: 58 }), text('ly', '줄 1\n줄 2\n줄 3\n줄 4', 324, { w: 1411, h: 485 }), text('ct', 'Celebrate the Light', 31, { w: 562, h: 58 })]), background: bg('1') },
    { ...slide('Back', [text('ly2', '줄 5\n줄 6', 324, { w: 1411, h: 485 }), text('ct2', 'Celebrate the Light', 31, { w: 562, h: 58 })]), background: bg('2') },
    { ...slide('Back', [text('hl', 'Happy Lord’s Day')]), background: bg('3') },
  ];
  const song: Presentation = {
    id: 'online:x', title: '샘플 고백송', themeId: 't', online: true,
    slides: [{ id: 'a', group: 'Verse 1', text: 'A1\nA2' }, { id: 'b', group: 'Verse 1', text: 'A3\nA4\nA5' }, { id: 'c', group: 'Chorus', text: 'C1\nC2' }],
  };

  it('prints this season’s 고백송 in a new service’s Back, not the template’s own song', () => {
    const lib = createSeedLibrary();
    lib.presentations.push(song);
    lib.sunday.confessionSong = song.title;
    const live = createLiveService(lib, { ...TPL, back }, new Date(2026, 9, 18));
    const backPres = live.presentations.find((p) => p.title === '1018 Back')!;
    expect(backPres.slides[0].elements![0].text).toBe('공동체 고백송\n“샘플 고백송”');
  });

  it('finds the block by its marker and the song name', () => {
    expect(findConfessionBlock(back)).toEqual({ marker: 0, lyrics: [1, 2], title: 'Celebrate the Light' });
  });

  it('replaces the song name and lyrics, keeping the design and the rest of the deck', () => {
    const out = applyConfessionSong(back, song)!;
    const texts = (s: Slide) => s.elements!.map((e) => e.text);
    expect(texts(out[0])).toEqual(['공동체 고백송\n“샘플 고백송”']);
    // Slide for slide as the song is laid out (its blank-line breaks kept), then Chorus
    expect(out.slice(1, -1).map((s) => texts(s))).toEqual([
      ['우리 모일 때', 'A1\nA2', '샘플 고백송'],
      ['우리 모일 때', 'A3\nA4\nA5', '샘플 고백송'],
      ['우리 모일 때', 'C1\nC2', '샘플 고백송'],
    ]);
    expect(out[1].background).toEqual(back[1].background);
    // The lyrics box (the largest) at the lyrics' 1.20 spacing.
    expect(out[1].elements!.find((e) => e.text === 'A1\nA2')!.lineHeight).toBe(1.44);
    expect(texts(out.at(-1)!)).toEqual(['Happy Lord’s Day']);
    expect(applyConfessionSong(out, song)).toBe(out);
  });

  it('prints every part of the song, whatever 진행 a service copy of it plays', () => {
    // A copy placed in a past service by a 콘티 plays only “Verse 1”, and sits before the online song.
    const copy: Presentation = {
      ...song, id: 'p_copy', online: undefined, folder: '1018 주일예배',
      slides: [{ id: 't', group: 'Title', text: '샘플 고백송' }, ...song.slides],
      arrangements: [{ id: 'all', name: 'all', groups: ['Title', 'Verse 1', 'Chorus'] }, { id: 'v1', name: 'V1', groups: ['Title', 'Verse 1'] }],
      arrangementId: 'v1',
    };
    expect(songSections(copy)).toEqual([['A1', 'A2', 'A3', 'A4', 'A5'], ['C1', 'C2']]);
    expect(findConfessionSong([copy, song], song.title)).toBe(song);
    const lib = createSeedLibrary();
    lib.presentations.push(copy, song);
    lib.sunday.confessionSong = song.title;
    const tpl = { ...TPL, back, keys: { front: 'f1', back: 'b1', song: 's1' } };
    const backPatch = templateDeckUpdates(lib, tpl).find((u) => u.id === lib.sunday.backId)!.patch;
    const lyrics = backPatch.slides!.slice(1, -1).map((s) => s.elements!.find((e) => e.w === 1411)!.text);
    expect(lyrics).toEqual(['A1\nA2', 'A3\nA4\nA5', 'C1\nC2']);
  });

  it('rewrites a block that already names the song but holds only part of it', () => {
    const partial = applyConfessionSong(back, { ...song, slides: song.slides.slice(0, 1) })!;
    expect(partial).toHaveLength(3);
    const out = applyConfessionSong(partial, song)!;
    expect(out.slice(1, -1).map((s) => s.elements![1].text)).toEqual(['A1\nA2', 'A3\nA4\nA5', 'C1\nC2']);
  });

  it('keeps lyrics and corner title apart when the first line is the song’s name', () => {
    const named: Presentation = { ...song, slides: [{ id: 'a', group: 'Verse 1', text: '샘플 고백송\nA2' }, { id: 'c', group: 'Chorus', text: 'C1\nC2' }] };
    const once = applyConfessionSong(back, named)!;
    const again = applyConfessionSong(once, named, 1)!;
    expect(again.slice(1, -1).map((s) => s.elements!.map((e) => e.text))).toEqual([
      ['우리 모일 때', '샘플 고백송', '샘플 고백송'],
      ['우리 모일 때', 'A2', '샘플 고백송'],
      ['우리 모일 때', 'C1', '샘플 고백송'],
      ['우리 모일 때', 'C2', '샘플 고백송'],
    ]);
  });

  it('keeps the song’s blank-line slide breaks', () => {
    // 찬양 가사 with a blank line inside a part: two slides of 4, never one slide of 8.
    const broken: Presentation = { ...song, slides: [{ id: 'a', group: 'Chorus 1', text: 'C1\nC2\nC3\nC4' }, { id: 'b', group: 'Chorus 1', text: 'C5\nC6\nC7\nC8' }] };
    expect(applyConfessionSong(back, broken, 8)!.slice(1, -1).map((s) => s.elements![1].text)).toEqual(['C1\nC2\nC3\nC4', 'C5\nC6\nC7\nC8']);
  });

  it('splits parts at the given lines per slide', () => {
    const out = applyConfessionSong(back, song, 2)!;
    expect(out.slice(1, -1).map((s) => s.elements![1].text)).toEqual(['A1\nA2', 'A3\nA4', 'A5', 'C1\nC2']);
  });

  it('brings the library Front/Back decks in line with the templates and the 고백송', () => {
    const lib = createSeedLibrary();
    lib.presentations.push(song);
    lib.sunday.confessionSong = song.title;
    const tpl = { ...TPL, back, keys: { front: 'f1', back: 'b1', song: 's1' } };
    const updates = templateDeckUpdates(lib, tpl);
    expect(updates.map((u) => u.id)).toEqual([lib.sunday.frontId, lib.sunday.backId]);
    const backPatch = updates[1].patch;
    expect(backPatch.slides![0].elements![0].text).toContain('샘플 고백송');
    // Applied once, nothing more to do — until the template changes.
    const synced = { ...lib, presentations: lib.presentations.map((p) => updates.find((u) => u.id === p.id) ? { ...p, ...updates.find((u) => u.id === p.id)!.patch } : p) };
    expect(templateDeckUpdates(synced, tpl)).toEqual([]);
    expect(templateDeckUpdates(synced, { ...tpl, keys: { front: 'f2', back: 'b1', song: 's1' } }).map((u) => u.id)).toEqual([lib.sunday.frontId]);
    // A deck the church edited by hand (not on template backgrounds) is left alone.
    const custom = { ...synced, presentations: synced.presentations.map((p) => (p.id === lib.sunday.backId ? { ...p, templateKey: undefined, slides: [{ id: 'mine', group: 'Back', text: '축도' }] } : p)) };
    expect(templateDeckUpdates(custom, { ...tpl, keys: { front: 'f1', back: 'b2', song: 's1' } })).toEqual([]);
  });
});

describe('4:3 Front deck with this Sunday’s date and 기도제목', async () => {
  const { templateDeckUpdates } = await import('../src/domain/templates/register');
  const { toFourThree, normalizeLibrary } = await import('../src/domain/persistence');
  const frontTpl = { ...TPL, front: [TPL.front[0], slide('Front', [text('d', '빛주사랑\n대학청년부\nmm/dd/202y', 800)]), TPL.front[2]], keys: { front: 'f1', song: 's1' } };

  it('fills a date placeholder like mm/dd/202y', () => {
    const out = fillFront(frontTpl, new Date(2026, 9, 25), []);
    expect(out[1].elements![0].text).toBe('빛주사랑\n대학청년부\n10/25/2026');
  });

  it('puts the 기도제목 setting into the library Front, one page per topic, and follows its changes', () => {
    const lib = createSeedLibrary(); lib.sunday.prayerText = '1. 예배\n- 은혜\n2. 선교';
    const [front] = templateDeckUpdates(lib, frontTpl, new Date(2026, 9, 21));
    expect(front.id).toBe(lib.sunday.frontId);
    expect(front.patch.slides).toHaveLength(frontTpl.front.length + 1);
    expect(front.patch.slides!.slice(0, 2).map((s) => s.elements![1].text)).toEqual(['1. 예배\n● 은혜', '2. 선교']);
    expect(front.patch.slides![2].elements![0].text).toContain('10/25/2026');
    const synced = { ...lib, presentations: lib.presentations.map((p) => p.id === front.id ? { ...p, ...front.patch } : p) };
    expect(templateDeckUpdates(synced, frontTpl, new Date(2026, 9, 22))).toEqual([]);
    const nextWeek = templateDeckUpdates(synced, frontTpl, new Date(2026, 9, 26));
    expect(nextWeek[0].patch.slides![2].elements![0].text).toContain('11/01/2026');
    const changed = templateDeckUpdates({ ...synced, sunday: { ...synced.sunday, prayerText: '감사' } }, frontTpl, new Date(2026, 9, 22));
    expect(changed[0].patch.slides).toHaveLength(frontTpl.front.length);
    expect(changed[0].patch.slides![0].elements![1].text).toBe('● 감사');
    // The welcome page keeps its id when the number of prayer pages changes.
    expect(changed[0].patch.slides![1].id).toBe(front.patch.slides![2].id);
    // Cleared, the page shows the template's own text again.
    const cleared = templateDeckUpdates({ ...synced, sunday: { ...synced.sunday, prayerText: '' } }, frontTpl, new Date(2026, 9, 22));
    expect(cleared[0].patch.slides![0].elements![1].text).toBe('기도제목 1\n기도제목 2');
  });

  it('keeps edits made on the 기도 slides until the 기도제목 change', () => {
    const lib = createSeedLibrary(); lib.sunday.prayerText = '1. 예배\n- 은혜\n2. 선교';
    const [front] = templateDeckUpdates(lib, frontTpl, new Date(2026, 9, 21));
    const synced = { ...lib, presentations: lib.presentations.map((p) => p.id === front.id ? { ...p, ...front.patch } : p) };
    // Edit the first 기도 page: new wording, a bigger font, an extra note.
    const edited = structuredClone(synced);
    const deck = edited.presentations.find((p) => p.id === front.id)!;
    const box = deck.slides[0].elements![1];
    deck.slides[0].elements![1] = { ...box, text: '1. 예배와 말씀\n● 은혜를 사모하며', paragraphs: box.paragraphs!.map((p, i) => ({ ...p, text: i ? '● 은혜를 사모하며' : '1. 예배와 말씀', fontSize: 70 })) };
    deck.slides[0].elements!.push(text('note', '함께 기도합시다', 900));
    // The edits stay (the added box only gets Front's fixed layout, once).
    const [kept] = templateDeckUpdates(edited, frontTpl, new Date(2026, 9, 22));
    expect(kept.patch.slides![0].elements!.map((e) => e.text)).toEqual(['지금은 기도로 예배를 준비하는\n시간입니다.', '1. 예배와 말씀\n● 은혜를 사모하며', '함께 기도합시다']);
    expect(kept.patch.slides![0].elements![1].paragraphs!.map((p) => p.fontSize)).toEqual([70, 70]);
    deck.slides = kept.patch.slides!;
    expect(templateDeckUpdates(edited, frontTpl, new Date(2026, 9, 22))).toEqual([]);
    // The welcome page still follows the template.
    deck.slides[2] = { ...deck.slides[2], elements: [{ ...deck.slides[2].elements![0], fontSize: 7 }] };
    const [repair] = templateDeckUpdates(edited, frontTpl, new Date(2026, 9, 22));
    expect(repair.patch.slides![0]).toEqual(deck.slides[0]);
    expect(repair.patch.slides![2].elements![0].fontSize).not.toBe(7);
    // New 기도제목 replace the edited pages.
    const [changed] = templateDeckUpdates({ ...edited, sunday: { ...edited.sunday, prayerText: '감사' } }, frontTpl, new Date(2026, 9, 22));
    expect(changed.patch.slides![0].elements!.map((e) => e.text)).toEqual(['지금은 기도로 예배를 준비하는\n시간입니다.', '● 감사']);
  });

  it('continues a topic too long for the prayer box on another page', () => {
    const points = Array.from({ length: 12 }, (_, i) => `세부 기도 ${i + 1}`);
    const out = fillFront(frontTpl, new Date(2026, 9, 25), [{ title: '예배', points }]);
    const pages = out.filter((s) => s.elements?.some((e) => e.role === 'prayer'));
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.every((s) => s.elements![1].text!.startsWith('1. 예배\n'))).toBe(true);
    expect(pages.flatMap((s) => s.elements![1].text!.split('\n').slice(1))).toEqual(points.map((p) => `● ${p}`));
  });

  it('moves 16:9 objects onto the 4:3 canvas once, keeping them centred', () => {
    const p: Presentation = { id: 'p', title: 't', themeId: 't', slides: [{ id: 's', group: 'g', text: '', elements: [text('a', 'A', 100, { x: 660, w: 600 }), text('b', 'B', 100, { x: 1800, w: 100 })] }] };
    const [moved] = toFourThree([p]);
    expect(moved.slides[0].elements!.map((e) => e.x)).toEqual([420, 1400]);
    const lib = normalizeLibrary({ ...createSeedLibrary(), aspect: undefined, presentations: [p] })!;
    expect(lib.aspect).toBe('4:3');
    expect(lib.presentations[0].slides[0].elements![0].x).toBe(420);
    expect(normalizeLibrary(lib)!.presentations[0].slides[0].elements![0].x).toBe(420); // not moved twice
  });
});

describe('editable slides that keep their edits', async () => {
  const { templateDeckUpdates } = await import('../src/domain/templates/register');
  const { refreshFront } = await import('../src/domain/templates/fill');
  const img = (id: string, x: number, y: number): SlideElement => ({ id, kind: 'image', x, y, w: 200, h: 100, mediaId: `m-${id}`, fit: 'fill' });

  it('turns pictures and filled boxes into their own objects, in order', () => {
    const rs: RenderedSlide = {
      index: 0, widthEmu: 9144000, heightEmu: 6858000, shapes: [
        { kind: 'picture', xEmu: 0, yEmu: 0, wEmu: 1000000, hEmu: 500000, imageUrl: 'blob:logo' },
        { kind: 'text', xEmu: 0, yEmu: 1000000, wEmu: 2000000, hEmu: 500000, fill: '#eeeeee', paragraphs: [{ runs: [{ text: '광고' }] }] },
      ],
    };
    const s = slideFromRendered(rs, 'bg', 'x', new Map([['blob:logo|', 'logo-media']]));
    expect(s.elements!.map((e) => e.kind)).toEqual(['image', 'shape', 'text']);
    expect(s.elements![0]).toMatchObject({ mediaId: 'logo-media', fit: 'fill', x: 0, w: 157 });
    expect(s.elements![1]).toMatchObject({ fill: '#eeeeee' });
  });

  const prayerSlide = slide('Front', [img('logo', 1200, 20), text('t1', '지금은 기도로 예배를 준비하는 시간입니다.'), text('t2', '기도제목 1\n기도제목 2', 300)]);
  const welcome = slide('Front', [img('w', 0, 300), text('d', '빛주사랑\n대학청년부\nmm/dd/202y', 800)]);
  const tpl = { ...TPL, front: [prayerSlide, welcome], keys: { front: 'f1', song: 's1' } };

  it('omits only the prayer page corner logo and preserves the welcome logo and prayer text', () => {
    const out = fillFront(tpl, new Date(2026, 9, 25), []);
    expect(out[0].elements!.some((e) => e.kind === 'image')).toBe(false);
    expect(out[0].elements!.find((e) => e.text?.includes('기도제목'))!.text).toBe('기도제목 1\n기도제목 2');
    expect(out[1].elements!.some((e) => e.kind === 'image')).toBe(true);
  });

  it('restores the original Front design with the new date and 기도제목', () => {
    const first = fillFront(tpl, new Date(2026, 9, 25));
    const edited = first.map((s) => ({ ...s, elements: [...s.elements!.map((e) => e.kind === 'text' ? { ...e, fontSize: 999, y: 40 } : e), text('note', '이전 편집', 100)] }));
    const next = refreshFront(edited, tpl, new Date(2026, 10, 1), [{ title: '선교', points: [] }]);
    expect(next).toHaveLength(tpl.front.length);
    expect(next[0].elements!.find((e) => e.text?.startsWith('지금은'))!.y).toBe(100);
    expect(next[0].elements!.find((e) => e.role === 'prayer')).toMatchObject({ text: '● 선교', y: 300 });
    // An earlier service's copy (no topics given) keeps the 기도제목 it prints.
    const kept = refreshFront(next, tpl, new Date(2026, 10, 1));
    expect(kept[0].elements!.find((e) => e.role === 'prayer')!.text).toBe('● 선교');
    expect(kept.map((s) => s.id)).toEqual(next.map((s) => s.id));
    expect(next[1].elements!.map((e) => e.text).filter(Boolean)).toEqual(['빛주사랑\n대학청년부\n11/01/2026']);
    expect(next.map((s) => s.id)).toEqual(first.map((s) => s.id));
  });

  it('uses the original Front again when the date or source file changes', () => {
    const lib = createSeedLibrary();
    const [front] = templateDeckUpdates(lib, tpl, new Date(2026, 9, 21));
    const editedSlides = front.patch.slides!.map((s, i) => (i === 1 ? { ...s, elements: [...s.elements!, text('mine', '내 메모', 50)] } : s));
    const synced = { ...lib, presentations: lib.presentations.map((p) => (p.id === front.id ? { ...p, ...front.patch, slides: editedSlides } : p)) };
    const [week2] = templateDeckUpdates(synced, tpl, new Date(2026, 9, 28));
    expect(week2.patch.slides![1].elements!.some((e) => e.text === '내 메모')).toBe(false);
    expect(week2.patch.slides![1].elements!.find((e) => e.text?.includes('대학청년부'))!.text).toContain('11/01/2026');
    // A new church file rebuilds from the template.
    const [newFile] = templateDeckUpdates(synced, { ...tpl, keys: { front: 'f2', song: 's1' } }, new Date(2026, 9, 21));
    expect(newFile.patch.slides![1].elements!.some((e) => e.text === '내 메모')).toBe(false);
  });
});

describe('church PPT style defaults', async () => {
  const { normalizeLibrary } = await import('../src/domain/persistence');
  it('switches an older library to one verse per slide once, then leaves the setting alone', () => {
    const old = { ...createSeedLibrary(), sunday: { ...createSeedLibrary().sunday, versesPerSlide: 2, styleVersion: undefined } };
    const lib = normalizeLibrary(old)!;
    expect(lib.sunday.versesPerSlide).toBe(1);
    expect(lib.sunday.linesPerSlide).toBe(0);
    expect(lib.sunday.styleVersion).toBe(3);
    const chosen = normalizeLibrary({ ...lib, sunday: { ...lib.sunday, versesPerSlide: 3 } })!;
    expect(chosen.sunday.versesPerSlide).toBe(3);
  });

  it('moves a library at 4 lines per slide to one paragraph per slide, every lyrics theme to 1.20 spacing', () => {
    const seed = createSeedLibrary();
    const themes = seed.themes.map((t) => ({ ...t, lineHeight: 1.35 }));
    const lib = normalizeLibrary({ ...seed, themes, sunday: { ...seed.sunday, linesPerSlide: 4, styleVersion: 2 } })!;
    expect(lib.sunday.linesPerSlide).toBe(0);
    for (const id of LYRIC_THEME_IDS.filter((x) => lib.themes.some((t) => t.id === x))) expect(lib.themes.find((t) => t.id === id)!.lineHeight).toBe(1.44);
    // Other themes (Scripture, Classic …) keep theirs.
    expect(lib.themes.find((t) => t.id === 'theme_scripture')!.lineHeight).toBe(1.35);
    // Done once: a later change stays.
    const changed = normalizeLibrary({ ...lib, themes: lib.themes.map((t) => (t.id === 'theme_sunday' ? { ...t, lineHeight: 2 } : t)) })!;
    expect(changed.themes.find((t) => t.id === 'theme_sunday')!.lineHeight).toBe(2);
  });
});

describe('every song in the church template design', async () => {
  const { restyleSong, isSong, songStyleUpdates } = await import('../src/domain/templates/fill');
  const { splitEvenly } = await import('../src/domain/sunday/songs');
  const lines = (n: number, p = 'L') => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);

  it('splits a part evenly into slides of at most 4 lines', () => {
    expect(splitEvenly(lines(4), 4).map((c) => c.length)).toEqual([4]);
    expect(splitEvenly(lines(6), 4).map((c) => c.length)).toEqual([3, 3]);
    expect(splitEvenly(lines(9), 4).map((c) => c.length)).toEqual([3, 3, 3]);
    expect(splitEvenly(lines(5), 4).map((c) => c.length)).toEqual([3, 2]);
    expect(splitEvenly([], 4)).toEqual([]);
  });

  const song: Presentation = {
    id: 'p_song', title: '좋으신 하나님', themeId: 'theme_sunday', folder: 'Songs',
    slides: [
      { id: 'a', group: 'Verse 1', text: 'v1\nv2', style: { fontSize: 120 } },
      { id: 'b', group: 'Verse 1', text: 'v3\nv4' },
      { id: 'c', group: 'Verse 1', text: 'v5\nv6' },
      { id: 'd', group: 'Chorus', text: 'c1\nc2' },
      { id: 'e', group: 'Bridge', text: '한국어', subtext: 'English' },
    ],
    arrangements: [{ id: 'ar', name: 'A', groups: ['Verse 1', 'Chorus', 'Verse 1'] }],
  };

  it('makes a title slide, then each part in slides of up to 4 lines, in the template design', () => {
    const out = restyleSong(song, TPL, 4);
    expect(out.id).toBe('p_song');
    expect(out.folder).toBe('Songs');
    expect(out.themeId).toBe(TEMPLATE_LYRICS_THEME);
    expect(out.background).toEqual(TPL.songLyrics.background);
    expect(out.slides.map((s) => [s.group, s.text])).toEqual([
      ['Title', ''], ['Verse 1', 'v1\nv2\nv3'], ['Verse 1', 'v4\nv5\nv6'], ['Chorus', 'c1\nc2'], ['Bridge', '한국어'],
    ]);
    expect(out.slides[0].elements![0].text).toBe('좋으신 하나님');
    expect(out.slides[1].style).toEqual({ align: 'center', vAlign: 'middle', indent: 0 }); // centered lyrics, other overrides cleared
    expect(out.slides[1].elements!.map((e) => e.text)).toEqual(['좋으신 하나님']); // corner title (no lyrics box)
    expect(out.slides[4].subtext).toBe('English');
    expect(out.arrangements![0].groups).toEqual(['Title', 'Verse 1', 'Chorus', 'Verse 1']);
    // Restyling a restyled song gives the same slides (no doubled corner titles).
    const again = restyleSong(out, TPL, 4);
    expect(again.slides.map((s) => [s.group, s.text, s.elements?.length])).toEqual(out.slides.map((s) => [s.group, s.text, s.elements?.length]));
  });

  it('with no line limit, gives each paragraph of a song split at 4 lines its own whole slide again', async () => {
    const { songToPresentation } = await import('../src/domain/sunday/songs');
    const sections = [{ label: 'V1', lines: lines(6, 'v') }, { label: 'C', lines: [...lines(5, 'c'), '', 'c6', 'c7'] }];
    const atFour = { ...songToPresentation({ title: '은혜', sections, progression: ['V1', 'C', 'C'] }, { themeId: 'theme_sunday', linesPerSlide: 4 }), songSource: { sections, order: ['V1', 'C', 'C'] } };
    expect(atFour.slides.map((x) => x.text.split('\n').length)).toEqual([3, 3, 3, 2, 2]);
    const out = restyleSong(atFour, TPL, 0);
    expect(out.slides.map((x) => [x.group, x.text])).toEqual([
      ['Title', ''], ['Verse 1', 'v1\nv2\nv3\nv4\nv5\nv6'], ['Chorus', 'c1\nc2\nc3\nc4\nc5'], ['Chorus', 'c6\nc7'],
    ]);
    expect(out.arrangements![0].groups).toEqual(['Title', 'Verse 1', 'Chorus', 'Chorus']);
    expect(out.lyricsLayout).toEqual({ linesPerSlide: 0 });
    // A song without its lyrics as written keeps its slides as they are.
    expect(restyleSong(song, TPL, 0).slides.map((x) => x.text)).toEqual(['', 'v1\nv2', 'v3\nv4', 'v5\nv6', 'c1\nc2', '한국어']);
  });

  it('knows songs from other decks and restyles each song once', () => {
    expect(isSong(song)).toBe(true);
    expect(isSong({ ...song, folder: 'Imported', themeId: 'theme_classic' })).toBe(false);
    expect(isSong({ id: 'w', title: 'Welcome', themeId: 't', folder: 'Songs', slides: [{ id: 's', group: 'Slide', text: 'Welcome!' }] })).toBe(false);
    expect(isSong({ id: 'r', title: '수련회', themeId: 't', online: true, slides: [{ id: 's', group: 'Slide 1', text: '가사' }] })).toBe(false);
    const first = songStyleUpdates([song], TPL, 4);
    expect(first).toHaveLength(1);
    expect(songStyleUpdates(first, TPL, 4)).toEqual([]);
    expect(songStyleUpdates(first, TPL, 2)).toHaveLength(1); // a new lines-per-slide setting restyles again
  });
});

describe('the fixed 우리는 주의 움직이는 교회 lyric slides', async () => {
  const { songChunks } = await import('../src/domain/templates/confession');
  it('always prints the five hand-set slides, whatever the library copy looks like', () => {
    const copy: Presentation = {
      id: 'p', title: '우리는 주의 움직이는 교회', themeId: 't',
      slides: [{ id: 'a', group: 'Verse 1', text: '우리는 주의 움직이는 교회\n\n이곳은 주님을 위한 자리' }],
    };
    const chunks = songChunks(copy, 2);
    expect(chunks).toHaveLength(5);
    expect(chunks[0]).toEqual(['우리는 주의 움직이는 교회', '이곳은 주님을 위한 자리', '내가 기도하는 모든 땅 위에서', '하나님 예배 받을 그날을 고대하네']);
    expect(chunks[4].at(-1)).toBe('그는 위대하신 왕');
  });
});
