// 수련회 콘티 → 수련회 draft. The AI reads the conti in two passes (server/aiRetreat.mjs): a plan of the
// whole PDF (meetings, dates, songs, sermons, which page shows which song's sheet), then the lyrics of
// the sheet pages. This file does everything around those answers that can be checked by tests:
// tidying titles, matching each song to its sheet, batching the sheet pages, and turning the plan into
// the meetings and blocks the builder makes decks from.
import { newBlock, type Meeting, type RetreatBlock, type RetreatDraft, type RetreatSong } from './retreat';
import { titleKey } from './sunday/songs';
import { uid } from './lyrics';

export interface ContiPlanSong { title: string; key: string; struck: boolean; medleyWithNext: boolean }
export interface ContiPlanMeeting { name: string; coverPage: number; date: string; sermon: number; songs: ContiPlanSong[] }
export interface ContiPlan {
  title: string;
  theme: string;
  themeVerse: string;
  sermons: { title: string; passage: string }[];
  meetings: ContiPlanMeeting[];
  sheets: { page: number; title: string; continued: boolean }[];
}
export interface ContiLyrics { songs: { title: string; lyrics: string }[] }

/** One song's sheet: its pages (a song can run over several) and the title printed on the first. */
export interface SheetGroup { title: string; pages: number[] }

/** "4. 마음이 상한 자를 (F) ●" → "마음이 상한 자를"; "93. 하나님의 사랑이" → "하나님의 사랑이"; "풀은 마르고 Lead Sheet" → "풀은 마르고". */
export function cleanSongTitle(raw: string): string {
  return raw
    .replace(/[●○◎★☆*]+/g, ' ')
    .replace(/^\s*\d{1,3}\s*[.)]\s*/, '')
    .replace(/\(\s*(?:[A-G](?:#|b|♭|♯)?m?|앵콜\??|encore\??)\s*\)/gi, ' ')
    .replace(/\blead\s*sheet\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "시편 139편(Psalm 139)" and "시편 139 편" are the same song; so are "Another One" and "another one". */
const songKey = (title: string) => titleKey(cleanSongTitle(title)).replace(/편$/, '');

function sameSong(a: string, b: string): boolean {
  const x = songKey(a);
  const y = songKey(b);
  if (!x || !y) return false;
  if (x === y) return true;
  // A sheet titled with more than the cover page ("우리는 주의 움직이는 교회 G키") or less.
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 3 && long.includes(short);
}

/** The sheet pages grouped by song: a page marked `continued` belongs to the song before it. */
export function sheetGroups(plan: Pick<ContiPlan, 'sheets'>): SheetGroup[] {
  const groups: SheetGroup[] = [];
  for (const s of [...plan.sheets].sort((a, b) => a.page - b.page)) {
    const last = groups[groups.length - 1];
    if (last && (s.continued || !cleanSongTitle(s.title)) && s.page === last.pages[last.pages.length - 1] + 1) last.pages.push(s.page);
    else groups.push({ title: cleanSongTitle(s.title), pages: [s.page] });
  }
  return groups;
}

/** The songs a meeting really sings: struck ones out, titles tidied. */
export const meetingSongs = (m: ContiPlanMeeting) => m.songs.filter((s) => !s.struck).map((s) => ({ ...s, title: cleanSongTitle(s.title) })).filter((s) => s.title);

/**
 * For each meeting, each song's sheet (or null). A meeting's sheets are the pages after its cover page
 * and before the next meeting's: first a song takes a sheet with the same title, then the songs left
 * take the sheets left in order — the conti's sheets follow the cover's list, and a sheet is often
 * titled differently ("Sing sing sing" → 모두 찬양해, 여호와께 돌아가자 → Love Never Fails). Without
 * cover pages only titles are matched, against every sheet.
 */
export function matchSheets(plan: ContiPlan): (SheetGroup | null)[][] {
  const groups = sheetGroups(plan);
  const covers = plan.meetings.map((m) => (m.coverPage > 0 ? m.coverPage : 0));
  const useCovers = covers.filter(Boolean).length === plan.meetings.length && covers.every((c, i) => i === 0 || c > covers[i - 1]);
  return plan.meetings.map((m, i) => {
    const songs = meetingSongs(m);
    const own = useCovers ? groups.filter((g) => g.pages[0] > covers[i] && (i + 1 >= covers.length || g.pages[0] < covers[i + 1])) : groups;
    const out: (SheetGroup | null)[] = songs.map(() => null);
    const taken = new Set<SheetGroup>();
    songs.forEach((s, k) => {
      const g = own.find((x) => !taken.has(x) && sameSong(x.title, s.title));
      if (g) { out[k] = g; taken.add(g); }
    });
    if (useCovers) {
      const left = own.filter((g) => !taken.has(g));
      let j = 0;
      songs.forEach((_, k) => {
        if (out[k] || j >= left.length) return;
        // In order: never pair a song with a sheet that comes before the sheet of an earlier song.
        const before = out.slice(0, k).reduce((page, g) => Math.max(page, g?.pages[0] ?? 0), 0);
        while (j < left.length && left[j].pages[0] < before) j++;
        if (j < left.length) out[k] = left[j++];
      });
    }
    return out;
  });
}

/**
 * The sheets to read, each once (a song sung at two meetings is read from its first sheet), packed into
 * requests of at most `maxPages` pages; a song's pages stay together.
 */
export function lyricBatches(matched: (SheetGroup | null)[][], maxPages = 4): SheetGroup[][] {
  const seen = new Set<string>();
  const wanted: SheetGroup[] = [];
  for (const g of matched.flat()) {
    if (!g) continue;
    const k = songKey(g.title) || `p${g.pages[0]}`;
    if (seen.has(k) || wanted.includes(g)) continue;
    seen.add(k);
    wanted.push(g);
  }
  const batches: SheetGroup[][] = [];
  for (const g of wanted) {
    const last = batches[batches.length - 1];
    const size = last ? last.reduce((n, x) => n + x.pages.length, 0) : Infinity;
    if (last && size + g.pages.length <= maxPages) last.push(g);
    else batches.push([g]);
  }
  return batches;
}

/** The lyrics the AI read for one batch, by sheet: by title, else in order when the counts agree. */
export function lyricsFor(batch: SheetGroup[], read: ContiLyrics): Map<SheetGroup, string> {
  const out = new Map<SheetGroup, string>();
  const songs = read.songs.filter((s) => s.lyrics.trim());
  const used = new Set<number>();
  for (const g of batch) {
    const i = songs.findIndex((s, n) => !used.has(n) && sameSong(s.title, g.title));
    if (i >= 0) { out.set(g, songs[i].lyrics.trim()); used.add(i); }
  }
  if (out.size < batch.length && songs.length === batch.length) {
    batch.forEach((g, i) => { if (!out.has(g) && !used.has(i)) out.set(g, songs[i].lyrics.trim()); });
  }
  return out;
}

const DAY_OFFSET: [RegExp, number][] = [[/^\s*(금|금요일|fri)/i, 0], [/^\s*(토|토요일|sat)/i, 1], [/^\s*(주일|일요일|일|sun)/i, 2]];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** A meeting's date: as printed, else from its day word (금 / 토 / 주일) counted from the retreat's Friday. */
export function meetingDate(m: Pick<ContiPlanMeeting, 'name' | 'date'>, friday: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(m.date)) return m.date;
  const offset = DAY_OFFSET.find(([re]) => re.test(m.name))?.[1] ?? 0;
  const d = new Date(`${friday}T12:00:00`);
  d.setDate(d.getDate() + offset);
  return ymd(d);
}

/** The Friday the retreat starts: the earliest printed date moved back to its Friday, else `fallback`. */
function retreatFriday(plan: ContiPlan, fallback: string): string {
  const dated = plan.meetings.filter((m) => /^\d{4}-\d{2}-\d{2}$/.test(m.date));
  if (!dated.length) return fallback;
  const first = dated[0];
  const offset = DAY_OFFSET.find(([re]) => re.test(first.name))?.[1] ?? 0;
  const d = new Date(`${first.date}T12:00:00`);
  d.setDate(d.getDate() - offset);
  return ymd(d);
}

export type MeetingKind = 'service' | 'prayer' | 'lecture' | 'praise' | 'other';
export function meetingKind(name: string): MeetingKind {
  if (/찬양\s*집회|praise/i.test(name)) return 'praise';
  if (/기도회|prayer/i.test(name)) return 'prayer';
  if (/특강|lecture/i.test(name)) return 'lecture';
  if (/예배|worship|service/i.test(name)) return 'service';
  return 'other';
}

const SUNDAY = /^\s*(주일|일요일|sunday)/i;

/** A 주일 예배 laid out for the Sunday builder: 찬양, 설교 본문 and 제목, 광고 (Front, 기도 and Back come from the templates). */
export function sundayBlocks(songs: RetreatSong[], sermon?: { title: string; passage: string }): RetreatBlock[] {
  return [
    block('worship', { heading: '찬양', songs }),
    block('scripture', { refs: sermon?.passage ?? '' }), block('sermonTitle', { title: sermon?.title ?? '' }),
    block('announcements', { heading: '광고' }),
  ];
}

/** "금 오후 예배" + "금 오후 기도회" → "금 오후 예배 + 기도회" (the words they share are said once). */
export function joinedName(first: string, second: string): string {
  const a = first.split(/\s+/);
  const b = second.split(/\s+/);
  let n = 0;
  while (n < a.length - 1 && n < b.length - 1 && a[n] === b[n]) n++;
  return `${first} + ${b.slice(n).join(' ')}`;
}

const block = <K extends RetreatBlock['kind']>(kind: K, patch: Partial<Extract<RetreatBlock, { kind: K }>> = {}) => ({ ...newBlock(kind), ...patch }) as RetreatBlock;

/** The order of a meeting of each kind, as the retreat decks are usually shown. */
export function meetingBlocks(kind: MeetingKind, songs: RetreatSong[], sermon?: { title: string; passage: string }, first = false, prayerSongs?: RetreatSong[]): RetreatBlock[] {
  switch (kind) {
    case 'service':
      // A 기도회 right after the 예배 is part of it: its songs after the sermon, then 기도 and 축도.
      if (prayerSongs) return [
        block('title'), block('worship', { heading: '찬양', songs }),
        block('scripture', { refs: sermon?.passage ?? '' }), block('sermonTitle', { title: sermon?.title ?? '' }),
        block('blank'), block('worship', { heading: '기도회', songs: prayerSongs }), block('prayer', { title: '기도' }), block('benediction'),
        block('announcements', { heading: first ? 'OT | 광고' : '광고' }),
      ];
      return [
        block('title'), block('worship', { heading: '찬양', songs }),
        block('scripture', { refs: sermon?.passage ?? '' }), block('sermonTitle', { title: sermon?.title ?? '' }),
        block('blank'), block('prayer', { title: '기도' }), block('benediction'),
        block('announcements', { heading: first ? 'OT | 광고' : '광고' }),
      ];
    case 'prayer':
      return [block('worship', { heading: '기도회', songs }), block('prayer', { title: '기도' })];
    case 'lecture':
      return [block('title'), block('worship', { heading: '찬양', songs })];
    case 'praise':
      return [block('title'), block('worship', { heading: '찬양집회', songs }), block('prayer', { title: '기도' })];
    default:
      return [block('title'), block('worship', { heading: '찬양', songs })];
  }
}

/**
 * The draft the conti describes: its name and theme, and a meeting per column with that meeting's
 * songs (lyrics read from the sheets, or a library song when there is no sheet), its sermon and date.
 * Settings the conti does not have (부제, 번역본, 배경, 줄 수, posters) stay as they were.
 */
export function draftFromConti(
  base: RetreatDraft,
  plan: ContiPlan,
  song: (meeting: number, index: number, title: string) => RetreatSong,
  fallbackFriday: string,
): RetreatDraft {
  const friday = retreatFriday(plan, fallbackFriday);
  const read = plan.meetings.map((m, i) => ({
    name: m.name.trim() || `집회 ${i + 1}`,
    kind: meetingKind(m.name),
    date: meetingDate(m, friday),
    sermon: m.sermon,
    songs: meetingSongs(m).map((s, k) => song(i, k, s.title)),
  }));
  let firstService = true;
  // A sermon header spans several columns (예배, 기도회, 특강 …): it is preached at the first 예배 under it.
  const preached = new Set<number>();
  const meetings: Meeting[] = [];
  for (let i = 0; i < read.length; i++) {
    const m = read[i];
    // 금 오후 예배 + 금 오후 기도회 are one PPT: a 기도회 straight after a 예배 on the same day joins it.
    const next = read[i + 1];
    const prayer = m.kind === 'service' && next?.kind === 'prayer' && next.date === m.date ? next : undefined;
    const sermon = m.kind === 'service' && m.sermon > 0 && !preached.has(m.sermon) ? plan.sermons[m.sermon - 1] : undefined;
    if (sermon) preached.add(m.sermon);
    // The 주일 예배 keeps the usual Sunday service (retreatSunday.ts): its songs, sermon and 광고 only.
    if (m.kind === 'service' && !prayer && SUNDAY.test(m.name)) {
      meetings.push({ id: uid('mt'), name: m.name, date: m.date, style: 'sunday', blocks: sundayBlocks(m.songs, sermon) });
      continue;
    }
    const blocks = meetingBlocks(m.kind, m.songs, sermon, m.kind === 'service' && firstService, prayer?.songs);
    if (m.kind === 'service') firstService = false;
    meetings.push({ id: uid('mt'), name: prayer ? joinedName(m.name, prayer.name) : m.name, date: m.date, blocks });
    if (prayer) i++;
  }
  const name = plan.title.replace(/\s*찬양\s*$/, '').trim();
  return {
    ...base,
    name: name || base.name,
    theme: plan.theme.trim() || base.theme,
    meetings: meetings.length ? meetings : base.meetings,
  };
}

/**
 * A page's text layer is worth sending only when it reads as words. Contis exported from a phone often
 * map their Korean glyphs to the wrong characters ("필지라”지(지17 )지(지부 마지(지음이지움음직"): one
 * syllable standing in for every space, and Latin letters or digits wedged inside Korean words.
 */
export function readableText(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  const hangul = t.match(/[가-힣]/g) ?? [];
  if (hangul.length < 12) return t;
  const counts = new Map<string, number>();
  for (const c of hangul) counts.set(c, (counts.get(c) ?? 0) + 1);
  const top = Math.max(...counts.values());
  const wedged = (t.match(/[가-힣][A-Za-z0-9][가-힣]/g) ?? []).length;
  const spaces = (t.match(/ /g) ?? []).length / t.length;
  if (top / hangul.length > 0.1 && (wedged >= 2 || spaces < 0.08)) return '';
  return t;
}
