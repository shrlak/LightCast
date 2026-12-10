// Home › 붙여넣기 (the ribbon, its menu, the slide's right-click menu and the Quick Access Toolbar) reads the
// system clipboard like Ctrl+V (DeckCraft f3632f7c). The pure parts: what a paste puts into the text being typed,
// a clipboard read that ends when the system never answers (DeckCraft ab466cda), and the objects a dialog
// opened for keep being its target (DeckCraft abf5990c).
import type { SlideElement, TextRun } from './types';
import { decodePayload, objectsText, pastedLines, pastesAsObjects, payloadFromHtml } from './clipboard';

/** Paste Options: 원본 서식 유지 / 대상 테마 사용 / 텍스트만 유지. */
export type PasteMode = 'source' | 'dest' | 'text';

/** What a clipboard read found (the system clipboard, or this window's last copy). */
export interface ClipText { custom?: string; html?: string; text?: string; images?: unknown[] }

/** How long a menu paste waits for the clipboard: the desktop app reads at once; a browser may first ask for permission. */
export const CLIPBOARD_READ_MS = { desktop: 3500, browser: 15000 } as const;

/** The value, or null once `ms` pass without an answer (a clipboard read the system never answers ends). */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise<T | null>((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(null); });
  });
}

/** What a paste puts into the text being typed. */
export type TypedPaste =
  | { kind: 'text'; text: string }
  | { kind: 'lines'; lines: TextRun[][] }
  /** LightCast objects (or a picture with no text): they paste onto the slide as objects (DeckCraft 93caf4d2). */
  | { kind: 'objects' }
  /** Nothing to paste: the selected characters stay as they are (DeckCraft 9f03e908). */
  | { kind: 'none' };

const stripTheme = (lines: TextRun[][]) => lines.map((l) => l.map(({ color: _c, fontFamily: _f, highlight: _h, ...r }) => r));

/**
 * The clipboard pasted into the text being typed. 텍스트만 유지 (Paste and Match Formatting) takes the text only:
 * never a picture, and for copied objects their text (DeckCraft a4f70678); a copy with no text pastes nothing.
 * 원본 서식 유지 keeps the formatting, 대상 테마 사용 drops the source's colours and fonts.
 */
export function typedPaste(src: ClipText, mode: PasteMode, plainBox = false): TypedPaste {
  const text = src.text?.replace(/\r\n?/g, '\n');
  const own = decodePayload(src.custom) ?? payloadFromHtml(src.html);
  if (mode === 'text') {
    const t = text || (own ? objectsText(own.elements) : '');
    return t ? { kind: 'text', text: t } : { kind: 'none' };
  }
  if (pastesAsObjects(src.html, src.custom)) return { kind: 'objects' };
  if (!text && src.images?.length) return { kind: 'objects' };
  const lines = plainBox ? null : pastedLines(src.html, src.custom);
  if (lines && lines.some((l) => l.some((r) => r.text))) return { kind: 'lines', lines: mode === 'dest' ? stripTheme(lines) : lines };
  return text ? { kind: 'text', text } : { kind: 'none' };
}

/** A clipboard read from the desktop app's format scan (when the browser's Clipboard API cannot be read). */
export function clipFromEntries(entries: { name: string; bytes?: Uint8Array }[]): { html?: string; text?: string; images: Blob[] } {
  const dec = new TextDecoder();
  const out: { html?: string; text?: string; images: Blob[] } = { images: [] };
  for (const e of entries) {
    if (!e.bytes?.length) continue;
    if (e.name === 'text/html' && out.html === undefined) out.html = dec.decode(e.bytes);
    else if (e.name === 'text/plain' && out.text === undefined) out.text = dec.decode(e.bytes);
    else if (e.name === 'image/png' && !out.images.length) out.images.push(new Blob([e.bytes as BlobPart], { type: 'image/png' }));
  }
  return out;
}

/** What a file dialog acts on: the presentation, slide and objects selected when it opened (DeckCraft abf5990c). */
export interface DialogTarget { presentationId: string; slideId: string; ids: string[] }

/** 그림 바꾸기: the pictures chosen when the dialog opened take the new file; others (selected since) stay. */
export function changePictures(els: SlideElement[], ids: string[], mediaId: string): SlideElement[] {
  return els.map((e) => (ids.includes(e.id) && e.kind === 'image' ? { ...e, mediaId, picture: undefined, crop: undefined } : e));
}
