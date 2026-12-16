import type { Library, Playlist, PlaylistItem, Presentation, RetreatLook, Slide } from './types';
import { defaultRetreatLook, retreatBackground, withTheme } from './motion';
import { uid } from './lyrics';
import { isNightSky, NIGHT_SKY_FONT, RETREAT_BACKGROUNDS, RETREAT_LYRICS_THEME } from './defaults';
import { findSong } from './sunday/songs';
import { retreatLabelSlide, retreatPassage, retreatPassageSlide, retreatSermonSlide, retreatVerseSlide } from './retreatSlides';
import { announcementPages, parseAnnouncements } from './sunday/announcements';
import { qrElements } from './qrElements';
import { mmdd } from './sunday/notice';

export interface RetreatSong {
  title: string;
  /** Lyrics: blank line = next slide. Empty when a library song is linked. */
  text: string;
  presentationId?: string;
}

export type RetreatBlock =
  | { id: string; kind: 'title' }
  | { id: string; kind: 'worship'; heading: string; songs: RetreatSong[] }
  | { id: string; kind: 'scripture'; refs: string }
  | { id: string; kind: 'sermonTitle'; title: string; preacher: string }
  | { id: string; kind: 'blank' }
  | { id: string; kind: 'prayer'; title: string }
  | { id: string; kind: 'benediction' }
  | { id: string; kind: 'announcements'; heading: string; text: string };

export type BlockKind = RetreatBlock['kind'];

export interface Meeting {
  id: string;
  name: string;
  /** YYYY-MM-DD */
  date: string;
  posterMediaId?: string;
  blocks: RetreatBlock[];
  /** 'sunday': built as the usual 주일예배 (church templates, Front … Back) instead of the retreat design. */
  style?: 'sunday';
}

export interface RetreatDraft {
  name: string;
  subtitle: string;
  theme: string;
  linesPerSlide: number;
  translations: string[];
  meetings: Meeting[];
  /** Moving background; follows `theme` while 자동 is on. Drafts saved before it existed have none. */
  look?: RetreatLook;
  /** Set once the draft has been moved onto the retreat-deck photos (its moving background switched off once). */
  pptBackgrounds?: boolean;
}

export const BLOCK_LABELS: Record<BlockKind, string> = {
  title: '수련회 제목', worship: '찬양', scripture: '설교말씀', sermonTitle: '설교 제목',
  blank: '빈 화면', prayer: '기도', benediction: '축도', announcements: '광고',
};

export function newBlock(kind: BlockKind): RetreatBlock {
  const id = uid('blk');
  switch (kind) {
    case 'worship': return { id, kind, heading: '찬양', songs: [] };
    case 'scripture': return { id, kind, refs: '' };
    case 'sermonTitle': return { id, kind, title: '', preacher: '' };
    case 'prayer': return { id, kind, title: '기도' };
    case 'announcements': return { id, kind, heading: '광고', text: '' };
    default: return { id, kind } as RetreatBlock;
  }
}

const blocks = (...spec: (BlockKind | [BlockKind, Partial<RetreatBlock>])[]): RetreatBlock[] =>
  spec.map((x) => (Array.isArray(x) ? ({ ...newBlock(x[0]), ...x[1] } as RetreatBlock) : newBlock(x)));

/** The three meetings of the usual retreat order (Friday evening, Saturday lecture, Saturday evening). */
export function defaultRetreat(friday: string): RetreatDraft {
  const sat = new Date(`${friday}T12:00:00`);
  sat.setDate(sat.getDate() + 1);
  const saturday = `${sat.getFullYear()}-${String(sat.getMonth() + 1).padStart(2, '0')}-${String(sat.getDate()).padStart(2, '0')}`;
  return {
    name: '수련회', subtitle: '', theme: '', linesPerSlide: 4, translations: ['nkrv', 'esv'], look: defaultRetreatLook(''), pptBackgrounds: true,
    meetings: [
      { id: uid('mt'), name: '금요일 저녁예배', date: friday, blocks: blocks('title', 'worship', 'scripture', 'sermonTitle', 'blank', ['prayer', { title: '기도회' }], 'prayer', 'benediction', ['announcements', { heading: 'OT | 광고' }]) },
      { id: uid('mt'), name: '토요일 오전 특강', date: saturday, blocks: blocks('title', 'worship', 'announcements') },
      { id: uid('mt'), name: '토요일 저녁예배', date: saturday, blocks: blocks('title', 'worship', 'scripture', 'sermonTitle', ['prayer', { title: '기도회' }], ['worship', { heading: '찬양집회' }], 'prayer', 'benediction', 'announcements') },
    ],
  };
}

/** Split a song's lyrics into slides: blank line = new slide; long stanzas split evenly at `maxLines`. */
/**
 * A 수련회 song deck made before the lyrics had one font everywhere (the plain sans theme), moved onto
 * the 수련회 lyrics theme: the 주일예배 font, every line kept on one line. Anything else is returned as is.
 */
export function withRetreatLyricsTheme(p: Presentation): Presentation {
  const retreatSong = p.retreatBg && p.folder === 'Songs' && !p.protected && !p.slidesEdited && (p.themeId === 'theme_classic' || p.themeId === RETREAT_LYRICS_THEME)
    && p.slides.length > 0 && p.slides.every((s) => /^Slide \d+$/.test(s.group) || s.group === 'Title');
  if (!retreatSong) return p;
  // A song made before every song opened on its title gets that slide (an id from the song, so every
  // computer adds the same one).
  const titled = p.slides.some((s) => s.group === 'Title') ? p.slides : [{ ...songTitleSlide(p.title), id: `${p.id}-title` }, ...p.slides];
  return titled === p.slides && p.themeId === RETREAT_LYRICS_THEME ? p : { ...p, themeId: RETREAT_LYRICS_THEME, slides: titled };
}

/** The 수련회 song title, as in the church's retreat deck: the same slide before every song's lyrics, bold and centred. */
export const RETREAT_SONG_TITLE_STYLE = { fontSize: 108, fontWeight: 700 } as const;
export const songTitleSlide = (title: string): Slide => ({ id: uid('s'), group: 'Title', text: title, style: { ...RETREAT_SONG_TITLE_STYLE } });

/**
 * Text on the night sky is Calibri: every slide of a night-sky deck (a 수련회 찬양 · 말씀 deck, which
 * follows the moving background too, or any deck on the night sky) that has no picture of its own gets
 * Calibri, unless a font was chosen for it. Lyrics have it from their theme. Returns `p` when nothing changes.
 */
export function withNightSkyFont(p: Presentation): Presentation {
  if (p.protected || p.slidesEdited || p.themeId === RETREAT_LYRICS_THEME || !(p.retreatBg || isNightSky(p.background))) return p;
  let changed = false;
  const slides = p.slides.map((s) => {
    if ((s.background && !isNightSky(s.background)) || s.style?.fontFamily || s.elements?.some((e) => e.kind === 'text')) return s;
    changed = true;
    return { ...s, style: { ...s.style, fontFamily: NIGHT_SKY_FONT } };
  });
  return changed ? { ...p, slides } : p;
}

export interface MeetingSermon { refs: string; title: string; preacher: string }

/** A meeting's sermon: its first 설교 본문 and 설교 제목 (empty when it has none). */
export function meetingSermon(m: Meeting): MeetingSermon {
  const scripture = m.blocks.find((b) => b.kind === 'scripture');
  const sermon = m.blocks.find((b) => b.kind === 'sermonTitle');
  return {
    refs: scripture?.kind === 'scripture' ? scripture.refs : '',
    title: sermon?.kind === 'sermonTitle' ? sermon.title : '',
    preacher: sermon?.kind === 'sermonTitle' ? sermon.preacher : '',
  };
}

/**
 * The meeting with this sermon: its 설교 본문 / 설교 제목 are filled in, and a meeting without them (a
 * 기도회, 특강, 찬양집회) gets them where they go in a 예배 — after the first 찬양, 설교말씀 then 설교.
 */
export function withMeetingSermon(m: Meeting, patch: Partial<MeetingSermon>): Meeting {
  const blocks = [...m.blocks];
  const at = () => {
    const scripture = blocks.findIndex((b) => b.kind === 'scripture');
    if (scripture >= 0) return scripture + 1;
    const worship = blocks.findIndex((b) => b.kind === 'worship');
    if (worship >= 0) return worship + 1;
    const title = blocks.findIndex((b) => b.kind === 'title');
    return title + 1;
  };
  if (patch.refs !== undefined) {
    if (!blocks.some((b) => b.kind === 'scripture')) {
      const sermon = blocks.findIndex((b) => b.kind === 'sermonTitle');
      blocks.splice(sermon >= 0 ? sermon : at(), 0, newBlock('scripture'));
    }
    const i = blocks.findIndex((b) => b.kind === 'scripture');
    blocks[i] = { ...blocks[i], refs: patch.refs } as RetreatBlock;
  }
  if (patch.title !== undefined || patch.preacher !== undefined) {
    if (!blocks.some((b) => b.kind === 'sermonTitle')) blocks.splice(at(), 0, newBlock('sermonTitle'));
    const i = blocks.findIndex((b) => b.kind === 'sermonTitle');
    const b = blocks[i] as Extract<RetreatBlock, { kind: 'sermonTitle' }>;
    blocks[i] = { ...b, ...(patch.title !== undefined ? { title: patch.title } : {}), ...(patch.preacher !== undefined ? { preacher: patch.preacher } : {}) };
  }
  return { ...m, blocks };
}

export function lyricSlides(text: string, maxLines: number): string[] {
  const out: string[] = [];
  for (const stanza of text.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    const lines = stanza.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const parts = Math.ceil(lines.length / maxLines);
    const size = Math.ceil(lines.length / parts);
    for (let i = 0; i < lines.length; i += size) out.push(lines.slice(i, i + size).join('\n'));
  }
  return out;
}

/** "토요일 저녁예배" → "Evening" for the file name (0117_Retreat_Evening.pptx). */
export function meetingTag(name: string): string {
  if (/특강|lecture/i.test(name)) return 'Lecture';
  // "금 오후 예배 + 기도회" is named for its 예배 (Afternoon), a 기도회 on its own for prayer.
  if (/기도/.test(name) && !/예배/.test(name)) return 'Prayer';
  if (/저녁|evening/i.test(name)) return 'Evening';
  if (/오전|아침|morning/i.test(name)) return 'Morning';
  if (/오후|afternoon/i.test(name)) return 'Afternoon';
  if (/찬양/.test(name)) return 'Praise';
  if (/주일|일요일|sunday/i.test(name)) return 'Sunday';
  return 'Meeting';
}

export const meetingFileName = (m: Meeting) => `${mmdd(new Date(`${m.date}T12:00:00`))}_Retreat_${meetingTag(m.name)}`;

/** The playlist a meeting becomes ("0115 수련회 · 금 오후 예배"). */
export const meetingPlaylistName = (m: Pick<Meeting, 'date' | 'name'>) => `${mmdd(new Date(`${m.date}T12:00:00`))} 수련회 · ${m.name}`;

/** Two meetings with the same file name (two 오후 meetings on one day) get _2, _3 … */
export function uniqueFileNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const k = (seen.get(n) ?? 0) + 1;
    seen.set(n, k);
    return k === 1 ? n : `${n}_${k}`;
  });
}

/**
 * Build one meeting's presentation + playlist. `scripture` holds prebuilt verse slides
 * per scripture block id (loading Bible text is async, so the caller does it).
 */
export function buildMeeting(lib: Library, draft: RetreatDraft, m: Meeting, scripture: Map<string, Slide[]>): { presentations: Presentation[]; playlist: Playlist; warnings: string[] } {
  const date = new Date(`${m.date}T12:00:00`);
  const folder = `${mmdd(date)} 수련회`;
  const bg = RETREAT_BACKGROUNDS;
  const look = draft.look ? withTheme(draft.look, draft.theme) : defaultRetreatLook(draft.theme);
  const moving = retreatBackground(look);
  const created: Presentation[] = [];
  const items: PlaylistItem[] = [];
  const warnings: string[] = [];
  const caption = [draft.name, draft.subtitle].filter(Boolean).join(' · ');
  const s = (group: string, text: string, extra: Partial<Slide> = {}): Slide => ({ id: uid('s'), group, text, ...extra });
  /**
   * Every deck has the background its slide has in the church's retreat deck. The night-sky decks
   * (`follow`: 찬양, 가사, 말씀 본문) take the moving background instead while it is switched on,
   * now and whenever it is changed later, and get the night sky back when it is switched off.
   */
  const add = (title: string, slides: Slide[], themeId: string, extra: Partial<Presentation> = {}, follow = false) => {
    if (!slides.length) return;
    const p: Presentation = { id: uid('p'), title, slides, themeId, folder, background: bg.nightSky, ...extra,
      ...(follow ? { retreatBg: true, ...(moving ? { background: moving, bgEffect: { dim: look.dim, blur: 0 } } : {}) } : {}) };
    created.push(withNightSkyFont(p));
    items.push({ id: uid('pli'), presentationId: p.id });
  };
  const header = (title: string) => items.push({ id: uid('pli'), kind: 'header', title });

  header(m.name);
  const opening: Slide[] = [];
  if (m.posterMediaId) opening.push(s('Poster', '', { background: { kind: 'media', mediaId: m.posterMediaId, mediaType: 'image', fit: 'contain' } }));
  add(`${mmdd(date)} ${m.name}`, opening, 'theme_classic');

  for (const b of m.blocks) {
    switch (b.kind) {
      case 'title':
        add(BLOCK_LABELS.title, [s('Title', draft.name, { subtext: [draft.subtitle, draft.theme].filter(Boolean).join('\n') || undefined })], 'theme_bold', { background: bg.title });
        break;
      case 'worship': {
        header(b.heading || '찬양');
        add(b.heading || '찬양', [retreatLabelSlide('Section', b.heading || '찬양')], 'theme_bold', {}, true);
        for (const song of b.songs) {
          const linked = (song.presentationId && lib.presentations.find((p) => p.id === song.presentationId)) || (!song.text.trim() ? findSong(lib.presentations, song.title) : undefined);
          if (linked) {
            items.push({ id: uid('pli'), presentationId: linked.id });
            continue;
          }
          const lyrics = lyricSlides(song.text, draft.linesPerSlide).map((t, i) => s(`Slide ${i + 1}`, t, { caption: song.title }));
          if (!lyrics.length) warnings.push(`“${song.title}”: no lyrics`);
          add(song.title, [songTitleSlide(song.title), ...lyrics], RETREAT_LYRICS_THEME, { folder: 'Songs' }, true);
        }
        break;
      }
      case 'scripture': {
        // 설교말씀 + 본문 범위 on the open Bible, then the verses on the night sky, as in the retreat deck.
        const passage = retreatPassage(b.refs);
        const verses = (scripture.get(b.id) ?? []).map((v) => retreatVerseSlide(v, passage));
        const divider = b.refs.trim() ? [retreatPassageSlide(b.refs, bg.bible)] : [];
        add(BLOCK_LABELS.scripture, [...divider, ...verses], 'theme_scripture', {}, true);
        break;
      }
      case 'sermonTitle':
        if (b.title.trim()) add(BLOCK_LABELS.sermonTitle, [retreatSermonSlide(b.title, b.preacher)], 'theme_bold', { background: bg.bible });
        break;
      case 'blank':
        add(BLOCK_LABELS.blank, [s('Blank', '')], 'theme_classic', { background: bg.blank });
        break;
      case 'prayer':
        add(b.title || '기도', [retreatLabelSlide('Prayer', b.title || '기도')], 'theme_bold', { background: bg.prayer });
        break;
      case 'benediction':
        add(BLOCK_LABELS.benediction, [retreatLabelSlide('Benediction', '축도')], 'theme_bold', { background: bg.benediction });
        break;
      case 'announcements': {
        const anns = parseAnnouncements(b.text);
        const slides = [retreatLabelSlide('광고', b.heading || '광고', bg.announcements), ...anns.flatMap((a, i) => announcementPages(a).map((pg) => s('광고', pg.body.join('\n'), { title: `${i + 1}. ${a.title}`, elements: pg.links.length ? qrElements(pg.links) : undefined, caption })))];
        add(b.heading || '광고', slides, 'theme_info');
        break;
      }
    }
  }
  return {
    presentations: created,
    playlist: { id: uid('pl'), name: meetingPlaylistName(m), items, retreat: true },
    warnings,
  };
}
