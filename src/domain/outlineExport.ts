// File › Export › 개요 내보내기: slide titles and body text as a plain-text or RTF outline
// (PowerPoint's Outline/RTF export): a numbered title per slide, body text indented by level, notes optional.
// Also as Markdown with the notes as a speaker script (after GYEOL's script export, MIT).
import type { Presentation, Slide } from './types';
import { sequence } from './arrangement';

export interface OutlineLine { /** 1+ = body levels. */ level: number; text: string; note?: boolean }
export interface OutlineSlide { number: number; title: string; lines: OutlineLine[] }
export interface OutlineOptions { notes: boolean; includeHidden: boolean }

const lines = (t: string | undefined): string[] => (t ?? '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

/** The outline of one slide: title (or its first text line), then its text, subtext and text boxes. */
export function slideOutline(s: Slide, number: number, o: Pick<OutlineOptions, 'notes'>): OutlineSlide {
  const body: OutlineLine[] = [];
  const boxes = (s.elements ?? []).filter((e) => !e.master && e.kind === 'text' && e.text?.trim());
  let title = lines(s.title)[0];
  for (const t of lines(s.text)) body.push({ level: 1, text: t });
  for (const t of lines(s.subtext)) body.push({ level: 1, text: t });
  for (const e of boxes) {
    const ls = lines(e.text);
    if (e.placeholder === 'title' && !title) title = ls.shift() ?? '';
    for (const t of ls) body.push({ level: 1 + Math.max(0, Math.round(e.indent ?? 0)), text: t });
  }
  if (!title && body.length) title = body.shift()!.text;
  if (o.notes) for (const t of lines(s.notes)) body.push({ level: 1, text: t, note: true });
  return { number, title: title ?? '', lines: body };
}

export function buildOutline(p: Presentation, o: OutlineOptions): OutlineSlide[] {
  return sequence(p).map((x, i) => ({ slide: x.slide, number: i + 1 }))
    .filter((x) => o.includeHidden || !x.slide.disabled)
    .map((x) => slideOutline(x.slide, x.number, o));
}

const INDENT = '    ';
/**
 * A `.txt` line's text with CRLF line ends only (DeckCraft #2387: d2a4dd03, cc634de3): an existing CRLF is not
 * doubled, and a lone CR — an in-paragraph character, not a break — becomes a space instead of a stray line end.
 */
export const crlfText = (t: string): string => t.replace(/\r\n/g, '\n').replace(/\r/g, ' ').replace(/\n/g, '\r\n');
/** Plain-text outline: `1. 제목`, then body lines indented per level, notes marked `[메모]`; lines end CRLF. */
export function outlineToText(slides: OutlineSlide[]): string {
  const out: string[] = [];
  for (const s of slides) {
    out.push(`${s.number}. ${s.title}`.trimEnd());
    for (const l of s.lines) out.push(`${INDENT.repeat(l.level)}${l.note ? '[메모] ' : ''}${l.text}`);
  }
  return crlfText(out.join('\n') + (out.length ? '\n' : ''));
}

/** Markdown: characters that would turn into formatting are escaped, and so is a line start that would read as a heading, list or quote. */
export function mdEscape(text: string): string {
  return text
    .replace(/[\\`*_[\]<>|]/g, (c) => `\\${c}`)
    .replace(/^(\s*)([#>+-])/, '$1\\$2')
    .replace(/^(\s*\d+)([.)])/, '$1\\$2');
}

/**
 * Script and outline as Markdown (GYEOL's "대본 · 개요 (.md)"): `# 발표 제목`, then `## n. 제목` per slide, its text as a
 * bulleted list indented by level, and its notes as a quoted "대본" block a presenter can read from.
 */
export function outlineToMarkdown(slides: OutlineSlide[], deckTitle = ''): string {
  const out: string[] = [];
  if (deckTitle.trim()) out.push(`# ${mdEscape(deckTitle.trim())}`, '');
  for (const s of slides) {
    out.push(`## ${s.number}. ${mdEscape(s.title)}`.trimEnd(), '');
    const body = s.lines.filter((l) => !l.note);
    const notes = s.lines.filter((l) => l.note);
    for (const l of body) out.push(`${'  '.repeat(Math.max(0, l.level - 1))}- ${mdEscape(l.text)}`);
    if (body.length) out.push('');
    if (notes.length) {
      out.push('> **대본**', '>');
      notes.forEach((l, i) => out.push(`> ${mdEscape(l.text)}${i < notes.length - 1 ? '  ' : ''}`));
      out.push('');
    }
  }
  return out.join('\n').replace(/\n+$/, '') + (out.length ? '\n' : '');
}

/** Text as RTF: `\`, `{`, `}` escaped; everything past ASCII as `\uN?` (signed 16-bit UTF-16 units), so Korean survives. */
export function rtfEscape(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    const ch = text[i];
    if (ch === '\\' || ch === '{' || ch === '}') out += '\\' + ch;
    else if (ch === '\n') out += '\\line ';
    else if (ch === '\t') out += '\\tab ';
    else if (c < 0x20) continue;
    else if (c < 0x80) out += ch;
    else out += `\\u${c > 32767 ? c - 65536 : c}?`;
  }
  return out;
}

/** RTF outline: bold numbered titles, body paragraphs indented 360 twips per level, notes in italics. */
export function outlineToRtf(slides: OutlineSlide[], font = '맑은 고딕'): string {
  const out: string[] = [`{\\rtf1\\ansi\\ansicpg949\\deff0\\uc1{\\fonttbl{\\f0\\fnil\\fcharset129 ${rtfEscape(font)};}}\\f0\\fs24`];
  for (const s of slides) {
    out.push(`\\pard\\sb200\\sa60\\b\\fs28 ${rtfEscape(`${s.number}. ${s.title}`)}\\b0\\fs24\\par`);
    for (const l of s.lines) out.push(`\\pard\\li${l.level * 360}\\sa40 ${l.note ? '\\i ' : ''}${rtfEscape(l.text)}${l.note ? '\\i0' : ''}\\par`);
  }
  out.push('}');
  return out.join('\r\n');
}
