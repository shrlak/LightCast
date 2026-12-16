// The retreat's last meeting, the 주일 예배, keeps the usual Sunday service: the same builder and church
// templates as the ⛪ 주일예배 wizard (Front, 찬양, 기도, 성경 말씀, 설교, 광고, Back). It is still a 수련회
// PPT: its playlist and folder are named for the retreat and marked `retreat`, so neither the 주일예배
// cleanup at 5 pm nor the empty-list cleanup ever removes it — only a person does.
import type { Library, Slide } from './types';
import type { BibleRef } from './bible/refs';
import type { ScriptureChunk } from './bible/slides';
import type { ServiceTemplates } from './templates/serviceTemplates';
import { buildService, type BuiltService } from './sunday/service';
import type { SongDraft } from './sunday/songs';
import { parseAnnouncements } from './sunday/announcements';
import { mmdd } from './sunday/notice';
import { meetingPlaylistName, type Meeting, type RetreatSong } from './retreat';

/** A meeting of this kind is built as the usual 주일예배. */
export const isSundayStyle = (m: Pick<Meeting, 'style'>) => m.style === 'sunday';

/** A retreat song as the Sunday builder takes it: a library deck, or lyrics with a blank line between parts. */
export function sundaySong(song: RetreatSong): SongDraft {
  if (song.presentationId) return { title: song.title, sections: [], presentationId: song.presentationId };
  const parts = song.text.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((p) => p.split('\n').map((l) => l.trim()).filter(Boolean)).filter((p) => p.length);
  return { title: song.title, sections: parts.map((lines, i) => ({ label: `Verse ${i + 1}`, lines })) };
}

export interface SundayParts {
  templates: ServiceTemplates | null;
  refs: BibleRef[];
  chunks: ScriptureChunk[];
  /** Verse slides for when the templates are missing. */
  scriptureSlides: Slide[];
}

export function buildSundayMeeting(lib: Library, m: Meeting, parts: SundayParts): BuiltService {
  const date = new Date(`${m.date}T12:00:00`);
  const songs = m.blocks.flatMap((b) => (b.kind === 'worship' ? b.songs.map(sundaySong) : []));
  const sermon = m.blocks.find((b) => b.kind === 'sermonTitle');
  const sermonTitle = sermon?.kind === 'sermonTitle' ? sermon.title.trim() : '';
  const preacher = sermon?.kind === 'sermonTitle' ? sermon.preacher.trim() : '';
  const announcements = m.blocks.flatMap((b) => (b.kind === 'announcements' ? parseAnnouncements(b.text) : []));
  const built = buildService(lib, {
    date, songs, scriptureSlides: parts.scriptureSlides, sermonSlides: [], prayerTopics: [], announcements, extraSlides: [],
    templates: parts.templates, scripture: { refs: parts.refs, chunks: parts.chunks, sermonTitle, preacher },
  });
  // Out of the "MMDD 주일예배" folder and name the Sunday cleanup and the 주일예배 wizard look for.
  const sundayFolder = `${mmdd(date)} 주일예배`;
  const folder = `${mmdd(date)} 수련회`;
  return {
    ...built,
    presentations: built.presentations.map((p) => (p.folder === sundayFolder ? { ...p, folder } : p)),
    playlist: { ...built.playlist, name: meetingPlaylistName(m), retreat: true },
  };
}
