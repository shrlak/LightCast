// The divider slides of the church's 수련회 deck (retreat-template.pptx in shrlak/ppt), drawn the same
// way: a white frame in the middle of the slide with the label in bold, a white rule between
// 설교말씀 / 설교 and the passage / sermon title, and the 설교 본문 verses laid out as in the deck
// (the passage in the corner, the Korean verse in white, the English one in grey below). Every
// text is Calibri, like all text on the night sky. Sizes are the deck's, at 2 px a point.
import type { Background, Slide, SlideElement, SlideStyle } from './types';
import { uid } from './lyrics';
import { LYRIC_FONT, NIGHT_SKY_FONT } from './defaults';
import { parseRefs, formatRefs, type BibleRef } from './bible/refs';

const WHITE = '#ffffff';
/** The frame: 5,425,800 × 3,663,900 EMU, centred, a 3.5 pt white line. */
export const RETREAT_FRAME = { x: 293, y: 251, w: 854, h: 577 } as const;
const LINE = 7;

/** The label of a divider slide (찬양, 기도회, 찬양집회, 기도, 축도, 광고): 60 pt bold, white, centred in the frame. */
export const RETREAT_LABEL_STYLE: SlideStyle = { fontFamily: NIGHT_SKY_FONT, fontSize: 120, fontWeight: 700, color: WHITE, uppercase: false, shadow: false, align: 'center', vAlign: 'middle' };

const frame = (): SlideElement => ({ id: uid('e'), kind: 'shape', shape: 'rect', ...RETREAT_FRAME, fill: 'transparent', stroke: WHITE, strokeWidth: LINE, name: '틀' });
/** The rule across the frame (3,525,300 EMU wide) at height `y`. */
const rule = (y: number): SlideElement => ({ id: uid('e'), kind: 'shape', shape: 'rect', x: 447, y: y - LINE / 2, w: 555, h: LINE, fill: WHITE, name: '선' });
const text = (value: string, box: { x: number; y: number; w: number; h: number }, size: number, extra: Partial<SlideElement> = {}): SlideElement => ({
  id: uid('e'), kind: 'text', ...box, text: value, fontSize: size, fontFamily: NIGHT_SKY_FONT, color: WHITE, bold: true,
  align: 'center', vAlign: 'middle', autoFit: 'shrink', ...extra,
});
const withBackground = (s: Slide, background?: Background): Slide => (background ? { ...s, background } : s);

/** A divider: the label in the frame. The label stays the slide's own text (search, stage display, moving background). */
export function retreatLabelSlide(group: string, label: string, background?: Background): Slide {
  return withBackground({ id: uid('s'), group, text: label, style: { ...RETREAT_LABEL_STYLE }, elements: [frame()] }, background);
}

/** "마태복음 14장 13-21절" — the passage the way the deck writes it in Korean. */
export function koreanPassage(r: BibleRef): string {
  const name = r.book.nameKo;
  if (r.startVerse === undefined) return r.endChapter !== r.startChapter ? `${name} ${r.startChapter}-${r.endChapter}장` : `${name} ${r.startChapter}장`;
  if (r.endChapter !== r.startChapter) return `${name} ${r.startChapter}장 ${r.startVerse}절-${r.endChapter}장 ${r.endVerse ?? r.startVerse}절`;
  const verses = r.endVerse !== undefined && r.endVerse !== r.startVerse ? `${r.startVerse}-${r.endVerse}` : `${r.startVerse}`;
  return `${name} ${r.startChapter}장 ${verses}절`;
}

/** The passage of a 설교 본문 as the deck prints it, in Korean and English ("" when it does not read as one). */
export function retreatPassage(refsText: string): { ko: string; en: string } {
  const { refs } = parseRefs(refsText);
  if (!refs.length) return { ko: refsText.trim(), en: '' };
  return { ko: refs.map(koreanPassage).join(', '), en: formatRefs(refs, 'en') };
}

/** 설교말씀, a rule, then the passage (52 pt / 59 pt bold) in the frame. */
export function retreatPassageSlide(refsText: string, background?: Background): Slide {
  const { ko } = retreatPassage(refsText);
  const inner = { x: RETREAT_FRAME.x + 20, w: RETREAT_FRAME.w - 40 };
  return withBackground({
    id: uid('s'), group: '설교말씀', text: '',
    elements: [frame(), text('설교말씀', { ...inner, y: 320, h: 200 }, 104), rule(540), ...(ko ? [text(ko, { ...inner, y: 560, h: 200 }, 118)] : [])],
  }, background);
}

/** 설교, a rule, then the sermon title in quotes (and the preacher below it, when there is one). */
export function retreatSermonSlide(title: string, preacher = '', background?: Background): Slide {
  const inner = { x: RETREAT_FRAME.x + 20, w: RETREAT_FRAME.w - 40 };
  const t = title.trim();
  const quoted = /^[“"'‘].*[”"'’]$/.test(t) ? t : `“${t}”`;
  return withBackground({
    id: uid('s'), group: 'Sermon', text: '',
    elements: [
      frame(), text('설교', { ...inner, y: 300, h: 210 }, 104), rule(528),
      text(quoted, { ...inner, y: 552, h: preacher.trim() ? 170 : 240 }, 104),
      ...(preacher.trim() ? [text(preacher.trim(), { ...inner, y: 730, h: 80 }, 48, { bold: false })] : []),
    ],
  }, background);
}

const HANGUL = /[가-힣]/;

/**
 * One verse slide of the 설교 본문 the way the deck lays it out: the passage in Korean and English in
 * the top corner (25 pt), the Korean verse below it (31.5 pt bold, white) and the English one under
 * that (30.5 pt bold, light grey). A verse too long for its box is set smaller, never cut.
 */
export function retreatVerseSlide(verse: Slide, passage: { ko: string; en: string }): Slide {
  // The Korean verse goes on top whichever translation was picked first.
  const [ko, en] = verse.subtext && !HANGUL.test(verse.text) && HANGUL.test(verse.subtext) ? [verse.subtext, verse.text] : [verse.text, verse.subtext ?? ''];
  const corner = [passage.ko, passage.en].filter(Boolean).join('\n');
  const body = { x: 99, w: 1242 };
  return {
    ...verse, id: uid('s'), text: '', subtext: undefined, title: undefined, style: undefined,
    elements: [
      ...(corner ? [text(corner, { x: 50, y: 43, w: 900, h: 142 }, 50, { bold: false, align: 'left', vAlign: 'top' })] : []),
      text(ko, { ...body, y: 236, h: en ? 340 : 780 }, 63, { align: 'left', vAlign: 'top' }),
      ...(en ? [text(en, { ...body, y: 592, h: 440 }, 61, { align: 'left', vAlign: 'top', color: '#D9D9D9' })] : []),
    ],
  };
}

/** The subtitle of the church's 수련회 decks, used when a retreat has none of its own. */
export const RETREAT_SUBTITLE = '피츠버그 한인 중앙교회 대학청년부';

/**
 * The 수련회 title slide as the deck has it: a dark band (49 % black) across the chapel photo, the
 * retreat's name in quotes above its middle (56 pt bold) and the subtitle under it (22 pt).
 */
export function retreatTitleSlide(name: string, subtitle: string, background?: Background): Slide {
  const n = name.trim();
  const quoted = !n || /^[“"].*[”"]$/.test(n) ? n : `“${n}”`;
  const sub = subtitle.trim() || RETREAT_SUBTITLE;
  const first = /^(\S+)(\s.+)$/.exec(quoted);
  return withBackground({
    id: uid('s'), group: 'Title', text: '',
    elements: [
      { id: uid('e'), kind: 'shape', shape: 'rect', x: 0, y: 275, w: 1440, h: 533, fill: 'rgba(0, 0, 0, 0.49)', name: '띠' },
      // “2026 in 56 pt, the rest of the name in 50 pt, as the deck sets it.
      text(quoted, { x: 12, y: 188, w: 1428, h: 376 }, 100, { vAlign: 'bottom', ...(first ? { runs: [[{ text: first[1], fontSize: 112 }, { text: first[2], fontSize: 100 }]] } : {}) }),
      text(sub, { x: 177, y: 579, w: 1080, h: 261 }, 44, { bold: false, vAlign: 'top' }),
    ],
  }, background);
}

const BLACK = '#000000';
const FOOTER_GREEN = '#38761D';
/** Where a 광고 slide's QR codes stand: right-aligned with the text, just above the footer band. */
const ANN_QR = { size: 240, right: 1341, bottom: 937 - 24, gap: 24 };

/**
 * One 광고 item as the deck shows it: a white slide, “1. <제목>” in bold black (40 pt), the lines
 * under it with a ● each (29 pt), and the retreat's name and theme in green on the pale-yellow band
 * at the bottom. Links become QR codes above that band.
 */
export function retreatAnnouncementSlide(title: string, lines: string[], links: string[], footer: { name: string; theme: string }): Slide {
  const qr: SlideElement[] = links.map((link, i) => ({
    id: uid('el'), kind: 'qr', link,
    x: ANN_QR.right - ANN_QR.size, y: ANN_QR.bottom - ANN_QR.size - i * (ANN_QR.size + ANN_QR.gap), w: ANN_QR.size, h: ANN_QR.size,
  }));
  const bodyW = (qr.length ? ANN_QR.right - ANN_QR.size - ANN_QR.gap : 1341) - 159;
  const arial = { fontFamily: LYRIC_FONT, color: BLACK, align: 'left' as const };
  return {
    id: uid('s'), group: '광고', text: '', background: { kind: 'color', value: '#ffffff' },
    elements: [
      text(title, { x: 99, y: 94, w: 1242, h: 119 }, 80, { ...arial, role: 'announcementTitle' }),
      ...(lines.length ? [text(lines.join('\n'), { x: 159, y: 240, w: bodyW, h: 685 }, 58, { ...arial, bold: false, vAlign: 'top', list: 'bullet', lineHeight: 1.15 })] : []),
      { id: uid('e'), kind: 'shape', shape: 'rect', x: 0, y: 937, w: 1440, h: 90, fill: '#FFF2CC', name: '아래 띠' },
      ...(footer.name.trim() ? [text(footer.name.trim(), { x: 0, y: 939, w: 1440, h: 42 }, 30, { color: FOOTER_GREEN })] : []),
      ...(footer.theme.trim() ? [text(footer.theme.trim(), { x: 0, y: 979, w: 1440, h: 40 }, 26, { color: FOOTER_GREEN })] : []),
      ...qr,
    ],
  };
}
