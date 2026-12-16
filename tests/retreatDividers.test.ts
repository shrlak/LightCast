import { describe, expect, it } from 'vitest';
import { createSeedLibrary, NIGHT_SKY_FONT, RETREAT_BACKGROUNDS } from '../src/domain/defaults';
import { buildMeeting, defaultRetreat, meetingSermon, newBlock, withMeetingSermon, type Meeting } from '../src/domain/retreat';
import { RETREAT_FRAME, RETREAT_SUBTITLE, retreatPassage, retreatVerseSlide } from '../src/domain/retreatSlides';
import type { Presentation, Slide } from '../src/domain/types';

const texts = (s: Slide) => (s.elements ?? []).filter((e) => e.kind === 'text').map((e) => e.text);
const framed = (s: Slide) => (s.elements ?? []).some((e) => e.kind === 'shape' && e.x === RETREAT_FRAME.x && e.w === RETREAT_FRAME.w && e.stroke === '#ffffff' && e.fill === 'transparent');

describe('수련회 dividers, as in the church\'s retreat deck', () => {
  const d = defaultRetreat('2027-01-15');
  const m: Meeting = { ...d.meetings[0], blocks: [newBlock('title'), { ...newBlock('worship'), heading: '찬양' } as Meeting['blocks'][number],
    { ...newBlock('scripture'), refs: '마태복음 14:13-21' } as Meeting['blocks'][number], { ...newBlock('sermonTitle'), title: 'Go Beyond Your Limits' } as Meeting['blocks'][number],
    { ...newBlock('worship'), heading: '기도회' } as Meeting['blocks'][number], newBlock('prayer'), newBlock('benediction'), newBlock('announcements')] };
  const scriptureId = m.blocks[2].id;
  const verse: Slide = { id: 'v', group: '마태복음 14:13', text: '13 예수께서 들으시고 배를 타고 떠나사', subtext: '13 Now when Jesus heard this, he withdrew' };
  const decks = buildMeeting(createSeedLibrary(), d, m, new Map([[scriptureId, [verse]]])).presentations;
  const by = (title: string): Presentation => decks.find((p) => p.title === title)!;

  it('frames the 찬양, 기도회, 기도, 축도 and 광고 labels', () => {
    for (const [title, label] of [['찬양', '찬양'], ['기도회', '기도회'], ['기도', '기도'], ['축도', '축도'], ['광고', '광고']]) {
      const s = by(title).slides[0];
      expect(s.text).toBe(label);
      expect(framed(s)).toBe(true);
      expect(s.style).toMatchObject({ fontFamily: NIGHT_SKY_FONT, fontSize: 120, fontWeight: 700, uppercase: false });
    }
  });

  it('opens the 설교 본문 on 설교말씀 · passage on the open Bible, and lays the verses out like the deck', () => {
    const [divider, v] = by('설교말씀').slides;
    expect(divider.background).toEqual(RETREAT_BACKGROUNDS.bible);
    expect(framed(divider)).toBe(true);
    expect(texts(divider)).toEqual(['설교말씀', '마태복음 14장 13-21절']);
    expect(texts(v)).toEqual(['마태복음 14장 13-21절\nMatthew 14:13-21', verse.text, verse.subtext]);
    expect(v.text).toBe('');
    const [, ko, en] = v.elements!;
    expect(ko).toMatchObject({ fontSize: 63, bold: true, color: '#ffffff', align: 'left', fontFamily: NIGHT_SKY_FONT });
    expect(en).toMatchObject({ fontSize: 61, color: '#D9D9D9' });
  });

  it('shows 설교 and the title in quotes on the open Bible', () => {
    const s = by('설교 제목').slides[0];
    expect(by('설교 제목').background).toEqual(RETREAT_BACKGROUNDS.bible);
    expect(framed(s)).toBe(true);
    expect(texts(s)).toEqual(['설교', '“Go Beyond Your Limits”']);
  });

  it('puts the Korean verse on top whichever translation came first', () => {
    const swapped = retreatVerseSlide({ id: 'x', group: 'g', text: '13 Now when Jesus heard', subtext: '13 예수께서 들으시고' }, retreatPassage('마 14:13'));
    expect(texts(swapped).slice(1)).toEqual(['13 예수께서 들으시고', '13 Now when Jesus heard']);
    expect(retreatPassage('요한복음 3:16')).toEqual({ ko: '요한복음 3장 16절', en: 'John 3:16' });
  });

  it('shows the 설교말씀 divider even before the verses are loaded', () => {
    const noVerses = buildMeeting(createSeedLibrary(), d, m, new Map()).presentations.find((p) => p.title === '설교말씀')!;
    expect(noVerses.slides).toHaveLength(1);
  });
});

describe('the sermon of each 수련회 PPT', () => {
  const blocks = (m: Meeting) => m.blocks.map((b) => b.kind).join(' ');
  it('fills the 설교 본문 and 설교 제목 a 예배 already has', () => {
    const m = defaultRetreat('2027-01-15').meetings[0];
    const next = withMeetingSermon(withMeetingSermon(m, { refs: '마 14:13-21' }), { title: '제목', preacher: '목사님' });
    expect(blocks(next)).toBe(blocks(m));
    expect(meetingSermon(next)).toEqual({ refs: '마 14:13-21', title: '제목', preacher: '목사님' });
  });
  it('adds them after 찬양 to a meeting that has none', () => {
    const m: Meeting = { id: 'm', name: '기도회', date: '2027-01-15', blocks: [newBlock('worship'), newBlock('prayer')] };
    expect(meetingSermon(m)).toEqual({ refs: '', title: '', preacher: '' });
    const withTitle = withMeetingSermon(m, { title: '제목' });
    expect(blocks(withTitle)).toBe('worship sermonTitle prayer');
    expect(blocks(withMeetingSermon(withTitle, { refs: '시 23' }))).toBe('worship scripture sermonTitle prayer');
    expect(blocks(withMeetingSermon(m, { refs: '시 23' }))).toBe('worship scripture prayer');
    expect(m.blocks).toHaveLength(2);
  });
});

describe('수련회 PPT keeps the church deck, changing only its words', () => {
  const d = { ...defaultRetreat('2027-01-15'), name: '2027 빛주사랑 겨울 수련회', subtitle: '', theme: '주제 문구' };
  const m: Meeting = { ...d.meetings[0], blocks: [newBlock('title'), { ...newBlock('announcements'), heading: 'OT | 광고', text: '1. <환영합니다>\n수련회에 오신 것을 환영합니다\n신청: https://forms.gle/x' } as Meeting['blocks'][number]] };
  const decks = buildMeeting({ ...createSeedLibrary(), presentations: [] }, d, m, new Map()).presentations;

  it('draws the title slide with the dark band, the name in quotes and the church subtitle', () => {
    const title = decks.find((p) => p.title === '수련회 제목')!;
    expect(title.background).toEqual(RETREAT_BACKGROUNDS.title);
    const s = title.slides[0];
    expect(s.elements!.find((e) => e.kind === 'shape')).toMatchObject({ x: 0, y: 275, w: 1440, h: 533, fill: 'rgba(0, 0, 0, 0.49)' });
    expect(texts(s)).toEqual(['“2027 빛주사랑 겨울 수련회”', RETREAT_SUBTITLE]);
  });

  it('puts each 광고 on the white page with its title, bullets, QR and the name and theme in the footer', () => {
    const ann = decks.find((p) => p.title === 'OT | 광고')!;
    const item = ann.slides[1];
    expect(item.background).toEqual({ kind: 'color', value: '#ffffff' });
    expect(texts(item)).toEqual(['1. <환영합니다>', '수련회에 오신 것을 환영합니다', '2027 빛주사랑 겨울 수련회', '주제 문구']);
    expect(item.elements!.find((e) => e.text === '수련회에 오신 것을 환영합니다')).toMatchObject({ list: 'bullet', color: '#000000' });
    expect(item.elements!.find((e) => e.kind === 'shape')).toMatchObject({ y: 937, fill: '#FFF2CC' });
    const qr = item.elements!.find((e) => e.kind === 'qr')!;
    expect(qr.link).toBe('https://forms.gle/x');
    expect(qr.y + qr.h).toBeLessThanOrEqual(937);
  });

  it('lays the meetings out in the deck\'s order: the blank screen only on the first night, 광고 after the 특강', () => {
    const kinds = d.meetings.map((x) => x.blocks.map((b) => (b.kind === 'worship' ? b.heading : b.kind)).join(' '));
    expect(kinds).toEqual([
      'title 찬양 scripture sermonTitle blank 기도회 prayer benediction announcements',
      'title 찬양 announcements',
      'title 찬양 scripture sermonTitle 기도회 찬양집회 prayer benediction announcements',
    ]);
  });
});
