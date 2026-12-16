// Where a 수련회 song's lines break. The words come from the 콘티 (the 악보 the AI read), the library
// or, failing both, the internet; the line breaks come from the internet when a page prints the same
// words, and otherwise from the library song of that title, taken as it is. One paragraph is one
// slide (lyricSlides), so a page's paragraphs split the slides too.
import type { Presentation } from './types';
import type { RetreatDraft, RetreatSong } from './retreat';
import { findSong } from './sunday/songs';

/** Lyrics a web page printed: its paragraphs, in the order it gives them. */
export interface OnlineLyrics {
  title: string;
  host?: string;
  paragraphs: string[][];
}

/** Letters and digits only, lower case: the same words however they are spaced or punctuated. */
const keyOf = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Re-broken text, and how much of the words the source's lines covered (0–1). */
export interface Aligned { text: string; coverage: number }

/**
 * `text` with its lines broken where `source` breaks them. Each of the text's paragraphs is read as one
 * run of words and cut at the source's lines (longest first); a paragraph also ends where the source
 * moves to another paragraph. Words the source does not have stay together on their own line, and a
 * paragraph the source hardly covers keeps its own lines.
 */
export function alignLines(text: string, source: string[][]): Aligned {
  const lines: { key: string; para: number }[] = [];
  const seen = new Set<string>();
  source.forEach((para, i) => para.forEach((l) => {
    const key = keyOf(l);
    if (key.length >= 2 && !seen.has(key)) { seen.add(key); lines.push({ key, para: i }); }
  }));
  lines.sort((a, b) => b.key.length - a.key.length);
  let covered = 0;
  let total = 0;
  const out: string[] = [];
  for (const stanza of text.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    const own = stanza.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!own.length) continue;
    const joined = own.join(' ');
    // Where each letter of the key stands in the joined text.
    const at: number[] = [];
    let key = '';
    for (let i = 0; i < joined.length; i++) {
      const k = keyOf(joined[i]);
      if (k) { key += k; for (let j = 0; j < k.length; j++) at.push(i); }
    }
    total += key.length;
    const cuts: { from: number; para: number }[] = [];
    let i = 0;
    let hit = 0;
    let loose = -1;
    while (i < key.length) {
      const m = lines.find((l) => key.startsWith(l.key, i));
      if (m) {
        cuts.push({ from: i, para: m.para });
        hit += m.key.length;
        i += m.key.length;
        loose = -1;
      } else {
        if (loose < 0) { cuts.push({ from: i, para: -1 }); loose = i; }
        i++;
      }
    }
    if (!key.length || hit / key.length < 0.8) {
      out.push(own.join('\n'));
      continue;
    }
    covered += hit;
    const pieces: string[][] = [[]];
    let para = cuts[0].para;
    cuts.forEach((c, n) => {
      const start = at[c.from];
      const end = n + 1 < cuts.length ? at[cuts[n + 1].from] : joined.length;
      const line = joined.slice(start, end).trim();
      if (c.para >= 0 && para >= 0 && c.para !== para && pieces[pieces.length - 1].length) pieces.push([]);
      if (c.para >= 0) para = c.para;
      if (line) pieces[pieces.length - 1].push(line);
    });
    for (const p of pieces) if (p.length) out.push(p.join('\n'));
  }
  return { text: out.join('\n\n'), coverage: total ? covered / total : 0 };
}

/** A library song's lyrics as they are: each of its lyric slides a paragraph (title and empty slides left out). */
export function libraryLyrics(p: Presentation): string {
  return p.slides
    .filter((s) => !/^title$/i.test(s.group))
    .map((s) => (s.text.trim() ? s.text : (s.elements ?? []).filter((e) => e.kind === 'text' && e.role === 'lyrics').map((e) => e.text ?? '').join('\n')).trim())
    .filter(Boolean)
    .join('\n\n');
}

const titleKey = (t: string) => keyOf(t.replace(/\([^)]*\)/g, ''));
/** A page about this song by its title (the page may add the artist or "가사"). */
const sameTitle = (song: string, page: string) => {
  const a = titleKey(song);
  const b = titleKey(page);
  return a.length >= 2 && (b.includes(a) || (b.length >= 2 && a.includes(b)));
};

/** Where a song's line breaks came from. */
export type LyricsSource = 'online' | 'library' | 'kept' | 'none';

/**
 * One song's lyrics with the church's line breaks:
 * 1. a web page printing the same words (or, with no words yet, a page of that title) — its lines;
 * 2. else the library song of that title, taken as it is;
 * 3. else the words as they were.
 */
export function fitSong(song: RetreatSong, online: OnlineLyrics[], library: Presentation[]): { song: RetreatSong; source: LyricsSource } {
  const linked = (song.presentationId && library.find((p) => p.id === song.presentationId)) || findSong(library, song.title);
  const libText = linked ? libraryLyrics(linked) : '';
  const words = song.text.trim() || libText;
  if (words) {
    let best: Aligned | null = null;
    for (const page of online) {
      const a = alignLines(words, page.paragraphs);
      if (a.coverage >= 0.6 && (!best || a.coverage > best.coverage)) best = a;
    }
    if (best) return { song: { title: song.title, text: best.text }, source: 'online' };
    if (libText) return { song: { title: song.title, text: libText }, source: 'library' };
    return { song: { title: song.title, text: song.text }, source: 'kept' };
  }
  const page = online.find((p) => sameTitle(song.title, p.title) && p.paragraphs.some((x) => x.length));
  if (page) return { song: { title: song.title, text: page.paragraphs.map((x) => x.join('\n')).filter(Boolean).join('\n\n') }, source: 'online' };
  return { song, source: 'none' };
}

/**
 * Every song of the draft through `fitSong`, each title looked up online once (`search`, a few at a
 * time). The 주일 예배 (built as the usual Sunday service) is left alone.
 */
export async function fitRetreatLyrics(
  draft: RetreatDraft,
  library: Presentation[],
  search: (title: string) => Promise<OnlineLyrics[]>,
  progress?: (done: number, total: number) => void,
): Promise<{ draft: RetreatDraft; online: number; library: number }> {
  const titles = [...new Set(draft.meetings.filter((m) => m.style !== 'sunday').flatMap((m) => m.blocks.flatMap((b) => (b.kind === 'worship' ? b.songs.map((s) => s.title.trim()) : []))).filter(Boolean))];
  const found = new Map<string, OnlineLyrics[]>();
  let done = 0;
  progress?.(0, titles.length);
  for (let i = 0; i < titles.length; i += 3) {
    await Promise.all(titles.slice(i, i + 3).map(async (t) => {
      found.set(t, await search(t).catch(() => []));
      progress?.(++done, titles.length);
    }));
  }
  const fitted = new Map<string, { song: RetreatSong; source: LyricsSource }>();
  const fit = (s: RetreatSong) => {
    const key = `${s.title.trim()}\u0000${s.text}\u0000${s.presentationId ?? ''}`;
    if (!fitted.has(key)) fitted.set(key, fitSong(s, found.get(s.title.trim()) ?? [], library));
    return fitted.get(key)!;
  };
  const meetings = draft.meetings.map((m) => (m.style === 'sunday' ? m : {
    ...m,
    blocks: m.blocks.map((b) => (b.kind === 'worship' ? { ...b, songs: b.songs.map((s) => fit(s).song) } : b)),
  }));
  const sources = [...fitted.values()].map((f) => f.source);
  return { draft: { ...draft, meetings }, online: sources.filter((s) => s === 'online').length, library: sources.filter((s) => s === 'library').length };
}

/** A page's parts as paragraphs, in its play order when it gives one (each part once otherwise). */
export function onlineParagraphs(sections: { label: string; lines: string[] }[], order: string[] = []): string[][] {
  const byLabel = new Map(sections.map((s) => [s.label, s.lines]));
  const ordered = order.map((l) => byLabel.get(l)).filter((x): x is string[] => !!x);
  return (ordered.length ? ordered : sections.map((s) => s.lines)).map((lines) => lines.map((l) => l.trim()).filter(Boolean)).filter((p) => p.length);
}
