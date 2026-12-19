// Every time a 예배 is made, the songs kept on this computer go into the church's shared 찬양 라이브러리,
// so a song saved on any computer is in the library every computer (and the 주일예배 생성기) reads.
import type { Presentation, Slide } from '../types';
import { fetchSharedSongs, registerSharedSong, type LibrarySong } from '../online';
import { isLibrarySong } from './dedupe';
import { titleKey } from './songs';

/** The starter decks every new library comes with: not the church's songs. */
const SEED_IDS = new Set(['p_welcome', 'p_grace', 'p_doxology']);

/** Slide groups that only number the slides (수련회 lyrics: "Slide 1", "Slide 2" …) read as one part. */
const NUMBERED = /^(slide|슬라이드)\s*\d+$/i;

const textLines = (s: Slide) => (s.text ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd());

/**
 * A local song as the shared library stores it: its own parts when it keeps them (songSource), else
 * read off its slides — the title slide left out, slides of a part one after another with a blank
 * line between them (a blank line is the next slide), each part once and the 진행 as it plays.
 */
export function songEntry(p: Presentation): LibrarySong | null {
  const title = p.title.trim();
  if (!title) return null;
  const key = p.meta?.key || undefined;
  if (p.songSource?.sections.some((s) => s.lines.some((l) => l.trim()))) {
    return { title, key, sections: p.songSource.sections.map((s) => ({ label: s.label, lines: [...s.lines] })), order: p.songSource.order ?? p.meta?.order ?? [] };
  }
  const sections: { label: string; lines: string[] }[] = [];
  const played: string[] = [];
  let last: string | null = null;
  for (const s of p.slides) {
    if (s.disabled || /^title$/i.test(s.group?.trim() ?? '')) continue;
    const lines = textLines(s);
    if (!lines.some((l) => l.trim())) continue;
    const group = s.group?.trim() || 'V';
    const label = NUMBERED.test(group) ? 'V' : group;
    const known = sections.find((x) => x.label === label);
    if (label === last && known) {
      known.lines.push('', ...lines);
      continue;
    }
    last = label;
    if (known) {
      // The part again (a repeated chorus written out): played, not stored twice.
      played.push(label);
      continue;
    }
    sections.push({ label, lines });
    played.push(label);
  }
  if (!sections.length) return null;
  const order = p.meta?.order?.length ? p.meta.order : played.length > sections.length ? played : [];
  return { title, key, sections, order };
}

/** The words alone, so a copy that only differs in spacing or slide breaks is the same song. */
const lyricsKey = (s: LibrarySong) => s.sections.flatMap((x) => x.lines).join('').replace(/[^\p{L}\p{N}]/gu, '');

/**
 * The songs on this computer the shared library should get: every local song it does not have yet,
 * and the ones whose lyrics were edited here after the shared copy was saved. A title deleted from
 * the shared library stays deleted; a shared copy with the same words, or a newer one, is left alone.
 */
export function songsToShare(presentations: Presentation[], shared: { entries: LibrarySong[]; deletedTitles: string[] }): LibrarySong[] {
  const deleted = new Set(shared.deletedTitles.map(titleKey));
  const byTitle = new Map<string, LibrarySong>();
  for (const s of shared.entries) if (s?.title) byTitle.set(titleKey(s.title), s);
  const out = new Map<string, { entry: LibrarySong; at: number }>();
  for (const p of presentations) {
    if (p.online || !isLibrarySong(p) || SEED_IDS.has(p.id)) continue;
    const k = titleKey(p.title);
    if (!k || deleted.has(k)) continue;
    const entry = songEntry(p);
    if (!entry || !lyricsKey(entry)) continue;
    const at = p.updatedAt ?? 0;
    const there = byTitle.get(k);
    if (there) {
      if (lyricsKey(there) === lyricsKey(entry)) continue;
      const sharedAt = there.updatedAt ? Date.parse(there.updatedAt) : NaN;
      // Changed here after the church's copy was saved; an unstamped copy cannot be told newer.
      if (!at || (Number.isFinite(sharedAt) && at <= sharedAt)) continue;
    }
    // Two copies of a title on this computer: the newer one goes.
    const seen = out.get(k);
    if (!seen || at > seen.at) out.set(k, { entry, at });
  }
  return [...out.values()].map((x) => x.entry);
}

export interface ShareResult {
  saved: string[];
  failed: string[];
  /** The shared library could not be reached at all. */
  offline?: boolean;
}

/** Put this computer's songs into the shared 찬양 라이브러리 (a few at a time); never throws. */
export async function shareLibrarySongs(presentations: Presentation[], deps = { fetchSharedSongs, registerSharedSong }): Promise<ShareResult> {
  const shared = await deps.fetchSharedSongs();
  if (!shared) return { saved: [], failed: [], offline: true };
  const queue = songsToShare(presentations, shared);
  const saved: string[] = [];
  const failed: string[] = [];
  const worker = async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      try {
        await deps.registerSharedSong(s);
        saved.push(s.title);
      } catch {
        failed.push(s.title);
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return { saved, failed };
}

/** What to tell the operator, or null when there was nothing to save. */
export function shareMessage(r: ShareResult): string | null {
  if (r.offline) return '교회 찬양 라이브러리에 연결하지 못해 이 컴퓨터의 찬양을 저장하지 못했습니다 — 다음에 예배를 만들 때 다시 저장합니다';
  if (!r.saved.length && !r.failed.length) return null;
  const parts: string[] = [];
  if (r.saved.length) parts.push(`이 컴퓨터의 찬양 ${r.saved.length}곡을 교회 찬양 라이브러리에 저장했습니다`);
  if (r.failed.length) parts.push(`${r.failed.length}곡은 저장하지 못했습니다 (${r.failed.slice(0, 5).join(', ')}${r.failed.length > 5 ? ' …' : ''}) — 다음에 예배를 만들 때 다시 저장합니다`);
  return parts.join(' · ');
}
