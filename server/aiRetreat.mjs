// 수련회 콘티 reading, in two passes so a whole conti (40+ pages of set lists and sheet music) fits:
//   plan   — every page at a modest size: the retreat's name, theme and sermons, each meeting with its
//            date and songs in order, and which page shows which song's sheet music;
//   lyrics — the sheet-music pages at full size, a few songs at a time, read word for word.
// The pages are pictures: a conti exported from a phone often carries a text layer that maps its
// glyphs to the wrong characters, so the app only sends text that reads as real words.
import { z } from 'zod';

export const RetreatPlan = z.object({
  title: z.string().describe('The retreat name as printed, e.g. 2027 겨울수련회; empty if none'),
  theme: z.string().describe('주제 as printed, without the word 주제; empty if none'),
  themeVerse: z.string().describe('The theme verse with its reference, e.g. “…” (학개 1:7); empty if none'),
  sermons: z.array(z.object({
    title: z.string().describe('Sermon title as printed, e.g. 마음이 움직여 지지 않을 때'),
    passage: z.string().describe('Its passage as printed, e.g. 학개 1장 1-13절; empty if none'),
  })).describe('Numbered sermons under the theme, in order'),
  meetings: z.array(z.object({
    name: z.string().describe('Meeting name as printed, e.g. 금 오후 예배, 토 찬양집회, 주일 예배'),
    coverPage: z.number().int().describe('Page number of this meeting\'s own cover page (its title over the numbered song list); 0 if it has none'),
    date: z.string().describe('YYYY-MM-DD when a date for this meeting is printed anywhere (e.g. a table row 1/15/2027); else empty'),
    sermon: z.number().int().describe('1-based number of the sermon (from sermons) the table shows over this meeting; 0 if none'),
    songs: z.array(z.object({
      title: z.string().describe('One song title exactly as printed, without number, key, ● or * marks'),
      key: z.string().describe('Key printed after the title, e.g. F or G; empty if none'),
      struck: z.boolean().describe('true when the song is crossed out / struck through or marked X anywhere in the conti'),
      medleyWithNext: z.boolean().describe('true when this song is joined to the next one with + (sung as one medley)'),
    })).describe('Songs in order. A line "A + B" gives two songs: A with medleyWithNext true, then B'),
  })).describe('Every meeting (column / cover page) in time order'),
  sheets: z.array(z.object({
    page: z.number().int().describe('Page number as given before each picture'),
    title: z.string().describe('The song this page shows sheet music or lyrics for, as printed on the page'),
    continued: z.boolean().describe('true when the page only continues the song of the page before (no new song title printed on it)'),
  })).describe('Every page that shows sheet music or lyrics; a song over several pages lists each page'),
});

export const RetreatLyrics = z.object({
  songs: z.array(z.object({
    title: z.string().describe('Song title as printed on the sheet'),
    lyrics: z.string().describe('All the sung words in singing order, line by line as printed; a blank line between parts (verse, chorus, bridge); every language printed; no chords, no section labels, no repeat marks'),
  })),
});

const PLAN_SYSTEM = 'You read Korean church retreat (수련회) worship 콘티 PDFs for a presentation app: a summary table, a cover page per meeting with its numbered song list, and the sheet music. Read the pictures; the text given beside a page, when there is any, is only a hint. Answer only with the requested JSON. Never invent songs, dates or sermons that are not printed.';
const PLAN_ASK = [
  'These are all the pages of one 수련회 찬양 콘티, in order.',
  'Return the retreat name, theme, theme verse and the numbered sermons under the theme.',
  'Return every meeting in time order (e.g. 금 오후 예배, 금 오후 기도회, 토 오전 특강 전, 토 오후 예배, 토 오후 기도회, 토 찬양집회, 주일 예배) with its songs in order.',
  'Take the songs from the meeting\'s cover page when there is one and check each against the summary table.',
  'Look closely at the table: a title with a line drawn through it (strikethrough), crossed out or marked X is struck — even when the cover page still lists it (often with a question mark such as (앵콜?)). Keep it in the list with struck true.',
  'A table row with dates (e.g. 금요일 오후 1/15/2027) gives the meetings\' dates; a sermon header spanning several columns tells which meetings that sermon is over.',
  'Then list every page that shows sheet music or lyrics with the song title printed on it.',
].join(' ');

const LYRICS_SYSTEM = 'You read Korean worship sheet music for a church presentation app that projects the lyrics. These are the church\'s own sheets; copy the words exactly as printed. Answer only with the requested JSON.';

const str = (v, max) => (typeof v === 'string' && v.length <= max ? v : null);

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

/** {page, data, text?}[] → model content: "Page n" (+ hint text) before each picture. */
export function pageParts(pages, maxPages) {
  if (!Array.isArray(pages) || !pages.length) throw httpError(400, 'pages[] required');
  if (pages.length > maxPages) throw httpError(413, `at most ${maxPages} pages`);
  const parts = [];
  for (const p of pages) {
    const data = str(p?.data, 8_000_000);
    if (!data || !Number.isInteger(p.page)) throw httpError(400, 'each page needs {page, data}');
    const hint = str(p.text, 20000)?.slice(0, 1500);
    parts.push({ type: 'text', text: `Page ${p.page}${hint ? ` (text layer: ${hint})` : ''}` });
    parts.push({ type: 'image', mime: 'image/jpeg', data });
  }
  return parts;
}

export const retreatHandlers = (askJson) => ({
  /** Pass 1: the whole conti, small. */
  async retreatPlan(body) {
    const parts = pageParts(body.pages, 80);
    return askJson(RetreatPlan, PLAN_SYSTEM, [...parts, { type: 'text', text: PLAN_ASK }]);
  },
  /** Pass 2: a few sheet-music pages, full size, with the titles the plan found on them. */
  async retreatLyrics(body) {
    const parts = pageParts(body.pages, 8);
    const titles = Array.isArray(body.titles) ? body.titles.map((t) => str(t, 200)).filter(Boolean).slice(0, 8) : [];
    const ask = `Read the lyrics of every song on these pages${titles.length ? ` (${titles.join(', ')})` : ''}. A song continued over several pages is one song. Give the words in singing order, the way the sheet's road map goes (verse, pre-chorus, chorus, bridge …), each part once.`;
    return askJson(RetreatLyrics, LYRICS_SYSTEM, [...parts, { type: 'text', text: ask }]);
  },
});
