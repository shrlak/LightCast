// Reads 수련회 콘티 PDFs into a plan plus every song's lyrics (see retreatConti.ts for the rules).
// Every page goes to the AI small for the plan; then only the sheet pages, full size, a few at a time.
import type { AiPage } from './ai';
import type { PdfPage } from './io/pdf';
import type { Presentation } from './types';
import type { RetreatSong } from './retreat';
import { findSong } from './sunday/songs';
import { cleanSongTitle, lyricBatches, lyricsFor, matchSheets, meetingSongs, readableText, type ContiLyrics, type ContiPlan, type SheetGroup } from './retreatConti';

export interface ContiReaderDeps {
  render: (file: Blob, opts: { scale: number; quality: number; maxPages?: number; pages?: number[] }) => Promise<PdfPage[]>;
  toBase64: (blob: Blob) => Promise<string>;
  plan: (pages: AiPage[]) => Promise<ContiPlan>;
  lyrics: (pages: AiPage[], titles: string[]) => Promise<ContiLyrics>;
}

export interface ContiRead {
  plan: ContiPlan;
  /** The song for meeting `m`'s `k`-th sung song: lyrics from its sheet, else the library's song, else the title alone. */
  song: (m: number, k: number, title: string) => RetreatSong;
  /** Songs whose lyrics came from the sheets / from the library / that have neither. */
  fromSheets: number;
  fromLibrary: number;
  missing: string[];
  /** Sheet batches the AI could not read (their songs fall back to the library). */
  failed: string[];
}

/** Pages sent for the plan: small enough that a 40–80 page conti fits one request. */
export const PLAN_RENDER = { scale: 1.3, quality: 0.6 };
/** Sheet pages for the lyrics: large enough to read the small words under the staves. */
export const SHEET_RENDER = { scale: 2, quality: 0.8 };
export const MAX_CONTI_PAGES = 80;

export async function readConti(files: Blob[], library: Presentation[], deps: ContiReaderDeps, step: (message: string) => void = () => {}): Promise<ContiRead> {
  // Pages are numbered across the files, in upload order.
  const where: { file: Blob; page: number }[] = [];
  const small: AiPage[] = [];
  step('콘티 페이지를 그리는 중…');
  for (const file of files) {
    const left = MAX_CONTI_PAGES - small.length;
    if (left <= 0) break;
    for (const p of await deps.render(file, { ...PLAN_RENDER, maxPages: left })) {
      where.push({ file, page: p.page });
      const text = readableText(p.text);
      small.push({ page: small.length + 1, data: await deps.toBase64(p.blob), ...(text ? { text } : {}) });
    }
  }
  if (!small.length) throw new Error('콘티 PDF에 페이지가 없습니다');

  step(`AI가 콘티 ${small.length}쪽을 읽는 중… (집회 · 곡 · 악보)`);
  const plan = await deps.plan(small);
  if (!plan.meetings.length) throw new Error('콘티에서 집회와 곡 목록을 찾지 못했습니다');

  const matched = matchSheets(plan);
  const batches = lyricBatches(matched, 4);
  const read = new Map<SheetGroup, string>();
  const failed: string[] = [];
  let done = 0;
  const readBatch = async (batch: SheetGroup[]) => {
    try {
      const pages: AiPage[] = [];
      for (const g of batch) {
        for (const n of g.pages) {
          const at = where[n - 1];
          if (!at) continue;
          const [p] = await deps.render(at.file, { ...SHEET_RENDER, pages: [at.page] });
          if (p) pages.push({ page: n, data: await deps.toBase64(p.blob) });
        }
      }
      if (pages.length) for (const [g, lyrics] of lyricsFor(batch, await deps.lyrics(pages, batch.map((g) => g.title)))) read.set(g, lyrics);
    } catch {
      failed.push(batch.map((g) => g.title).join(', '));
    }
    done++;
    step(`악보에서 가사를 읽는 중… ${done}/${batches.length}`);
  };
  step(`악보에서 가사를 읽는 중… 0/${batches.length}`);
  // Two requests at a time: quicker, and gentle on the church's AI pool.
  for (let i = 0; i < batches.length; i += 2) await Promise.all(batches.slice(i, i + 2).map(readBatch));

  // A song read once (its first sheet) gives its lyrics to every meeting that sings it.
  const byTitle = new Map<string, string>();
  matched.forEach((row, m) => row.forEach((g, k) => {
    const lyrics = g ? read.get(g) : undefined;
    if (!lyrics) return;
    for (const t of [g!.title, meetingSongs(plan.meetings[m])[k]?.title ?? '']) if (t && !byTitle.has(norm(t))) byTitle.set(norm(t), lyrics);
  }));

  let fromSheets = 0;
  let fromLibrary = 0;
  const missing: string[] = [];
  const songs = plan.meetings.map((pm, m) => meetingSongs(pm).map((s, k) => {
    const g = matched[m][k];
    const lyrics = (g && read.get(g)) || byTitle.get(norm(s.title)) || (g ? byTitle.get(norm(g.title)) : undefined);
    if (lyrics) { fromSheets++; return { title: s.title, text: lyrics }; }
    const linked = findSong(library, s.title) ?? (g ? findSong(library, g.title) : undefined);
    if (linked) { fromLibrary++; return { title: s.title, text: '', presentationId: linked.id }; }
    missing.push(s.title);
    return { title: s.title, text: '' };
  }));
  return {
    plan,
    song: (m, k, title) => songs[m]?.[k] ?? { title, text: '' },
    fromSheets,
    fromLibrary,
    missing,
    failed,
  };
}

const norm = (t: string) => cleanSongTitle(t).toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^\p{L}\p{N}]/gu, '').replace(/편$/, '');
