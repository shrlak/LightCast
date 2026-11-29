// ✨ AI로 고치기 and ✨ 발표자 노트 채우기 (after GYEOL's AI fix and speaker scripts, MIT): what the app sends
// the AI about a slide, and how the answer goes back onto the slide. Only words change — the slide's
// objects, pictures, background, animations and master objects stay exactly where they were.
import type { Presentation, Slide, SlideElement, TextRun } from './types';
import { elementLines, runHasFormat, slideLineRuns, withRichLines, type RunFormat } from './richText';
import { isSong } from './templates/fill';
import { uid } from './lyrics';

export type AiSlideMode = 'edit' | 'insert';
export interface AiTurn { role: 'user' | 'ai'; text: string }
export interface AiSlideContent { title: string; text: string; subtext: string; notes: string; boxes: { id: string; text: string }[] }
export interface AiSlideRequest {
  mode: AiSlideMode;
  deckTitle: string;
  flow: string[];
  current: AiSlideContent;
  before: string;
  after: string;
  instruction: string;
  history: AiTurn[];
}
export interface AiSlideResult { reply: string; slide: AiSlideContent }

/** Earlier turns sent with a request ("더 짧게", "아까처럼" refer to them). */
export const MAX_TURNS = 8;
export const QUICK_PROMPTS = ['더 짧게', '멀리서도 잘 읽히게', '영어 줄 추가 (아래 작은 글)', '쉬운 말로', '제목을 결론 문장으로'];

const lines = (t: string | undefined) => (t ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
const FOOTER_PLACEHOLDERS = new Set(['date', 'footer', 'slideNumber']);

/** The text boxes the AI may rewrite: the slide's own (not master) text objects with words in them. */
export const wordBoxes = (slide: Slide): SlideElement[] =>
  (slide.elements ?? []).filter((e) => e.kind === 'text' && !e.master && !FOOTER_PLACEHOLDERS.has(e.placeholder ?? '') && !!e.text?.trim());

const formatOf = (r: TextRun): string => {
  const { text: _t, ...f } = r;
  return JSON.stringify(Object.keys(f).sort().map((k) => [k, (f as Record<string, unknown>)[k]]));
};
/** One character format shared by every run (null: the text is formatted in more than one way). */
function sharedFormat(runs: TextRun[]): RunFormat | null {
  const used = runs.filter((r) => r.text);
  if (!used.length) return {};
  const first = formatOf(used[0]);
  if (used.some((r) => formatOf(r) !== first)) return null;
  const { text: _t, ...f } = used[0];
  return f;
}
const boxFormat = (el: SlideElement) => sharedFormat(elementLines(el).flat());

/** A box keeps its look when it is one format throughout; mixed formatting would be lost, so it is not sent. */
export const boxIsRewritable = (el: SlideElement) => boxFormat(el) !== null;

/** One line describing a slide in the deck's flow: its title, else its first line of text. */
export function slideLabel(slide: Slide): string {
  const first = lines(slide.title)[0] ?? lines(slide.text)[0] ?? lines(wordBoxes(slide)[0]?.text)[0] ?? '';
  const plain = first.replace(/^\*\*(.+)\*\*$/, '$1');
  return plain ? (plain.length > 60 ? `${plain.slice(0, 59)}…` : plain) : '(빈 슬라이드)';
}

/** The deck's slides as numbered lines, the slide being changed (or the place of the new one) marked. */
export function slideFlow(p: Presentation, slideId: string, mode: AiSlideMode): string[] {
  const out: string[] = [];
  p.slides.slice(0, 200).forEach((s, i) => {
    out.push(`${i + 1}. ${slideLabel(s)}${mode === 'edit' && s.id === slideId ? '  ◀ 고칠 슬라이드' : ''}`);
    if (mode === 'insert' && s.id === slideId) out.push('   ▶ (여기에 새 슬라이드가 들어감)');
  });
  return out;
}

/** What the AI sees of a slide, and the boxes left out because their mixed formatting would be lost. */
export function slideForAi(slide: Slide): { content: AiSlideContent; skipped: string[] } {
  const boxes = wordBoxes(slide);
  return {
    content: {
      title: slide.title ?? '',
      text: slide.text ?? '',
      subtext: slide.subtext ?? '',
      notes: slide.notes ?? '',
      boxes: boxes.filter(boxIsRewritable).map((e) => ({ id: e.id, text: e.text ?? '' })),
    },
    skipped: boxes.filter((e) => !boxIsRewritable(e)).map((e) => e.id),
  };
}

/** A slide as plain text for the prompt (the neighbours of a new slide). */
export function slidePlain(slide: Slide | undefined): string {
  if (!slide) return '';
  const { content: c } = slideForAi(slide);
  return [c.title, c.text, c.subtext, ...c.boxes.map((b) => b.text)].filter((t) => t.trim()).join('\n').slice(0, 1500);
}

export const trimHistory = (h: AiTurn[]): AiTurn[] => h.filter((t) => t.text.trim()).slice(-MAX_TURNS).map((t) => ({ role: t.role, text: t.text.replace(/\s+/g, ' ').trim().slice(0, 300) }));

/** Why the AI may not change this slide (null: it may). */
export function aiSlideBlocked(p: Presentation | null, slide: Slide | null): string | null {
  if (!p || !slide) return '슬라이드를 먼저 고르세요.';
  if (p.protected) return '보호된 자료입니다. 자료 보호를 해제한 뒤 고칠 수 있습니다.';
  if (slide.importSource?.format === 'pdf') return 'PDF 페이지는 그림이라 글을 고칠 수 없습니다.';
  if (isSong(p)) return '찬양 가사는 찬양 편집에서 고치세요. (AI는 저작권이 있는 가사를 쓰지 않습니다.)';
  return null;
}

export function buildSlideRequest(p: Presentation, slide: Slide, mode: AiSlideMode, instruction: string, history: AiTurn[]): AiSlideRequest {
  const i = p.slides.findIndex((s) => s.id === slide.id);
  return {
    mode,
    deckTitle: p.title,
    flow: slideFlow(p, slide.id, mode),
    current: slideForAi(slide).content,
    before: mode === 'insert' ? slidePlain(slide) : '',
    after: mode === 'insert' ? slidePlain(p.slides[i + 1]) : '',
    instruction: instruction.trim(),
    history: mode === 'edit' ? trimHistory(history) : [],
  };
}

/** AI text as the app keeps it: \r\n → \n, spaces at line ends and blank space around the whole text removed. */
export const cleanAiText = (t: string | undefined): string => (t ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').trim();
const optional = (t: string) => cleanAiText(t) || undefined;

/** New text in the format the old text had throughout (or plain). */
const linesIn = (text: string, fmt: RunFormat | null): TextRun[][] => text.split('\n').map((t) => (t ? [{ ...(fmt ?? {}), text: t }] : []));

export interface AppliedAiSlide {
  patch: Partial<Slide>;
  /** Something on the slide actually changes. */
  changed: boolean;
  /** Notes for the person: formatting that could not be kept. */
  warnings: string[];
}

/** The AI's slide onto `slide`: its title, text, subtext, notes and box words; nothing else. */
export function applyAiSlide(slide: Slide, ai: AiSlideContent): AppliedAiSlide {
  const warnings: string[] = [];
  const patch: Partial<Slide> = {};
  const text = cleanAiText(ai.text);
  if (text !== (slide.text ?? '')) {
    patch.text = text;
    const runs = slideLineRuns(slide);
    const fmt = sharedFormat((slide.text ?? '').split('\n').flatMap((t, i) => runs[i] ?? (t ? [{ text: t }] : [])));
    if (fmt === null) warnings.push('본문의 글자 서식이 여러 가지라 새 글은 기본 서식으로 들어갑니다.');
    const next = linesIn(text, fmt);
    patch.textRuns = fmt && Object.keys(fmt).length && next.some((l) => l.some(runHasFormat)) ? next : undefined;
  }
  for (const k of ['title', 'subtext', 'notes'] as const) {
    const v = optional(ai[k]);
    if ((v ?? '') !== (slide[k] ?? '')) patch[k] = v;
  }
  const given = new Map(ai.boxes.map((b) => [b.id, cleanAiText(b.text)]));
  let boxesChanged = false;
  const elements = (slide.elements ?? []).map((e) => {
    const t = given.get(e.id);
    if (t === undefined || t === (e.text ?? '') || !wordBoxes(slide).includes(e)) return e;
    const fmt = boxFormat(e);
    if (fmt === null) return e;
    if (!t.trim()) return e;
    boxesChanged = true;
    return { ...e, ...withRichLines(e, linesIn(t, fmt)) };
  });
  if (boxesChanged) patch.elements = elements;
  const skipped = slideForAi(slide).skipped.length;
  if (skipped) warnings.push(`글자 서식이 섞인 텍스트 상자 ${skipped}개는 그대로 두었습니다.`);
  return { patch, changed: Object.keys(patch).length > 0, warnings };
}

/** The slide made for 뒤에 새 슬라이드: the AI's words in the look of the slide it follows (no objects copied). */
export function aiInsertSlide(after: Slide, ai: AiSlideContent): Slide {
  const s: Slide = {
    id: uid('s'),
    group: after.group,
    text: cleanAiText(ai.text),
    title: optional(ai.title),
    subtext: optional(ai.subtext),
    notes: optional(ai.notes),
    ...(after.background ? { background: after.background } : {}),
    ...(after.style ? { style: after.style } : {}),
    ...(after.layoutId ? { layoutId: after.layoutId } : {}),
  };
  const master = (after.elements ?? []).filter((e) => e.master);
  if (master.length) s.elements = master.map((e) => ({ ...e }));
  return s;
}

// ── ✨ 발표자 노트 채우기 ──────────────────────────────────────────────────────────────────────

export type NotesLength = 'short' | 'normal' | 'detailed';
export const NOTES_LENGTH_LABEL: Record<NotesLength, string> = { short: '짧게 (1~2문장)', normal: '보통 (2~4문장)', detailed: '자세히 (5~7문장)' };

/** The slides notes would be written for: shown slides with words, and (unless overwriting) no notes yet. */
export function slidesNeedingNotes(p: Presentation, overwrite: boolean): Slide[] {
  if (isSong(p)) return [];
  return p.slides.filter((s) => !s.disabled && !(s.importSource?.format === 'pdf') && (overwrite || !s.notes?.trim()) && slidePlain(s).trim());
}

export function notesRequest(p: Presentation, slides: Slide[], length: NotesLength) {
  return { deckTitle: p.title, length, slides: slides.map((s) => ({ id: s.id, title: s.title ?? '', text: slidePlain(s) })) };
}

/** The deck's slides with the AI's notes: only the requested slides, only non-empty notes, existing notes kept unless overwriting. */
export function fillNotes(slides: Slide[], notes: { id: string; notes: string }[], overwrite: boolean): { slides: Slide[]; filled: number } {
  const byId = new Map(notes.map((n) => [n.id, cleanAiText(n.notes)]));
  let filled = 0;
  const out = slides.map((s) => {
    const n = byId.get(s.id);
    if (!n || (!overwrite && s.notes?.trim()) || n === s.notes) return s;
    filled++;
    return { ...s, notes: n };
  });
  return { slides: out, filled };
}
