// Swaps the 공동체 고백송 printed in the church Back deck for another song, the way the
// shrlak/ppt program rewrites back-slides.pptx (confessionSlides.ts there):
//
// The block is found by content: the first slide that says "공동체 고백" is the marker and
// prints the song's name in quotes; the lyric slides right after it are the ones that still
// carry that name (in their corner title). The marker gets the new name, and the new song's
// lyric slides are copies of the block's own first lyric slide, so the design stays exactly.
import type { Presentation, Slide, SlideElement } from '../types';
import { stripChords } from '../lyrics';
import { splitEvenly, titleKey } from '../sunday/songs';
import { DEFAULT_LINES_PER_SLIDE } from '../sunday/slidePlanner';
import { fillSlide } from './convert';
import { LYRIC_LINE_HEIGHT } from '../defaults';

const MARKER = '공동체고백';
const QUOTED = /[“"'‘«「]([^"”'’»」\n]+)[”"'’»」]/;

const norm = (t: string) => t.replace(/\s+/g, '').toLowerCase();
const slideText = (s: Slide) => (s.elements ?? []).map((e) => e.text ?? '').join('\n');
const textEls = (s: Slide) => (s.elements ?? []).filter((e) => e.kind === 'text' && (e.text ?? '').trim());

export interface ConfessionBlock {
  marker: number;
  /** Indexes of the block's lyric slides. */
  lyrics: number[];
  /** The song name the deck prints now. */
  title: string;
}

export function findConfessionBlock(slides: Slide[]): ConfessionBlock | null {
  const marker = slides.findIndex((s) => norm(slideText(s)).includes(MARKER));
  if (marker < 0) return null;
  const title = QUOTED.exec(slideText(slides[marker]))?.[1]?.trim();
  if (!title) return null;
  const key = norm(title);
  const lyrics: number[] = [];
  for (let i = marker + 1; i < slides.length && norm(slideText(slides[i])).includes(key); i++) lyrics.push(i);
  return { marker, lyrics, title };
}

/**
 * The song's lyrics as sections of lines: every part, in slide order (chords, hidden slides and the
 * Title slide left out). The whole song is printed whatever 진행 the copy has selected — a 콘티's
 * order can name only some of its parts.
 */
export function songSections(song: Presentation): string[][] {
  const sections: { group: string; lines: string[] }[] = [];
  for (const slide of song.slides) {
    if (slide.group === 'Title' || slide.disabled) continue;
    const lines = stripChords(slide.text).split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const last = sections[sections.length - 1];
    if (last && last.group === slide.group) last.lines.push(...lines);
    else sections.push({ group: slide.group, lines });
  }
  return sections.map((s) => s.lines);
}

/**
 * The song to print as the 공동체 고백송: the 찬양 라이브러리's own copy when there is one, else the
 * copy with the most lyrics — not whichever comes first, which can be a past service's copy.
 */
export function findConfessionSong(presentations: Presentation[], title: string): Presentation | undefined {
  const k = titleKey(title);
  if (!k) return undefined;
  const lineCount = (p: Presentation) => songSections(p).flat().length;
  const all = presentations.filter((p) => titleKey(p.title) === k && lineCount(p) > 0);
  return all.find((p) => p.online) ?? [...all].sort((a, b) => lineCount(b) - lineCount(a))[0];
}

/**
 * Lyric slides the church fixed by hand, keyed by `titleKey`: the 공동체 고백송 always prints exactly these,
 * whatever way the library's copy of the song happens to be split.
 */
const FIXED_CHUNKS: Record<string, string[][]> = {
  [titleKey('우리는 주의 움직이는 교회')]: [
    ['우리는 주의 움직이는 교회', '이곳은 주님을 위한 자리', '내가 기도하는 모든 땅 위에서', '하나님 예배 받을 그날을 고대하네'],
    ['나의 노래로 주님의 성전을 지으리', '높임을 받으소서', '이스라엘의 찬송 중 거하신 주님은', '거룩하십니다'],
    ['두 손들어 주님의 보좌를 만들고', '온 맘 다해 경배하리', '그룹 날개 사이에 임하신 것처럼', '내 위에 임하소서'],
    ['하나님 우리가 이곳에 섰으니', '이 땅을 치유하소서', '하나님 우리가 어디에 있든지', '주를 높이리다'],
    ['열방들아 주님을 송축할지어다', '그 발아래 입 맞추라', '영원한 통치자 주 예수 그리스도', '그는 위대하신 왕'],
  ],
};

/** The song's lyric slides as written (blank-line breaks kept), any slide over `maxLines` split evenly. */
export function songChunks(song: Presentation, maxLines: number): string[][] {
  const fixed = FIXED_CHUNKS[titleKey(song.title)];
  if (fixed) return fixed;
  return song.slides
    .filter((slide) => slide.group !== 'Title' && !slide.disabled)
    .map((slide) => stripChords(slide.text).split('\n').map((l) => l.trim()).filter(Boolean))
    .filter((lines) => lines.length)
    .flatMap((lines) => splitEvenly(lines, maxLines));
}

const lyricSpacing = (e: SlideElement): SlideElement => ({
  ...e, lineHeight: LYRIC_LINE_HEIGHT, lineExact: undefined,
  paragraphs: e.paragraphs?.map((p) => ({ ...p, lineHeight: undefined })),
});

const replaceTitle = (text: string, from: string, to: string) => (norm(text) === norm(from) ? to : text.split(from).join(to));

/**
 * The Back deck with its 공동체 고백송 replaced by all of `song`, slide for slide as the song is laid
 * out (its blank-line breaks kept), any slide over `maxLines` lines split evenly; null when the deck has no recognisable block or the song has no lyrics.
 * A deck that already prints exactly these lyrics comes back as is.
 */
export function applyConfessionSong(back: Slide[], song: Presentation, maxLines = DEFAULT_LINES_PER_SLIDE): Slide[] | null {
  const block = findConfessionBlock(back);
  if (!block || !block.lyrics.length) return null;
  const sections = songSections(song);
  if (!sections.length) return null;

  const design = back[block.lyrics[0]];
  const key = norm(block.title);
  // The lyrics are the largest box; the corner title is another box naming the song (the lyrics
  // can name it too — a song often opens with its own title).
  const lyricBox = [...textEls(design)].sort((a, b) => b.w * b.h - a.w * a.h)[0];
  if (!lyricBox) return null;
  const titleBox = textEls(design).find((e) => e !== lyricBox && norm(e.text ?? '').includes(key));
  const chunks = songChunks(song, maxLines);
  const boxOf = (s: Slide): SlideElement | undefined => [...textEls(s)].sort((a, b) => b.w * b.h - a.w * a.h)[0];
  const lyricsOf = (s: Slide) => (boxOf(s)?.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
  const same = norm(block.title) === norm(song.title) && block.lyrics.length === chunks.length
    && block.lyrics.every((i, n) => lyricsOf(back[i]) === chunks[n].join('\n') && boxOf(back[i])?.lineHeight === LYRIC_LINE_HEIGHT);
  if (same) return back;

  const marker = fillSlide(back[block.marker], (t) => replaceTitle(t, block.title, song.title));
  const lyrics = chunks.map((lines) => {
    const slide = fillSlide(design, (t, el) => (el.id === lyricBox.id ? lines.join('\n') : el.id === titleBox?.id ? replaceTitle(t, block.title, song.title) : t), { group: '공동체 고백송' });
    // The lyrics at every song's 1.20 line spacing (the largest box is still the lyrics).
    const box = [...textEls(slide)].sort((a, b) => b.w * b.h - a.w * a.h)[0];
    return { ...slide, elements: slide.elements?.map((e) => (e === box ? lyricSpacing(e) : e)) };
  });
  const end = block.lyrics[block.lyrics.length - 1] + 1;
  return [...back.slice(0, block.marker), { ...marker, group: '공동체 고백송' }, ...lyrics, ...back.slice(end)];
}

/**
 * The 공동체 고백송 for one service: the first of `titles` (this week's pick, then the setting, then
 * the default) that the library has. `missing` names a title that was asked for but is not there.
 */
export function pickConfessionSong(presentations: Presentation[], titles: (string | undefined)[]): { song?: Presentation; missing?: string } {
  const wanted = titles.map((t) => t?.trim()).filter((t): t is string => !!t);
  const song = wanted.map((t) => findConfessionSong(presentations, t)).find(Boolean);
  const first = wanted[0];
  return { song, missing: first && !findConfessionSong(presentations, first) ? first : undefined };
}
