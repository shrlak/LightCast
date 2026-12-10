// DeckCraft sync: Paste from the ribbon, menus and context menu reads the system clipboard (f3632f7c, c07b37d0,
// 78fe988a, a4f21ce2); Paste and Match Formatting (텍스트만 유지) takes text only (a4f70678, 9f03e908); a clipboard
// read the system never answers ends (ab466cda); a file dialog keeps the slide and pictures selected when it opened
// (705dc8c1, abf5990c, 0c9ef536, 7b34bc33).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLIPBOARD_READ_MS, changePictures, clipFromEntries, typedPaste, withTimeout } from '../src/domain/pasteRequest';
import { objectsHtml, runsHtml, CLIP_TYPE } from '../src/domain/clipboard';
import { addAtTarget, dialogTarget, editAtTarget, noteEditor } from '../src/ui/ppt/dialogTarget';
import type { Ed } from '../src/ui/ppt/editor';
import type { Presentation, Slide, SlideElement } from '../src/domain/types';

const src = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');
const box = (id: string, text?: string): SlideElement => ({ id, kind: 'text', text, x: 10, y: 10, w: 100, h: 50, color: '#ff0000', fontFamily: 'Batang' });
const pic = (id: string, mediaId = 'm-old'): SlideElement => ({ id, kind: 'image', mediaId, x: 0, y: 0, w: 10, h: 10, crop: [0.1, 0, 0, 0] });

describe('텍스트만 유지 (Paste and Match Formatting) into the text being typed takes text only', () => {
  it('plain text pastes as text; a picture-only clipboard pastes nothing (no picture, no empty text)', () => {
    expect(typedPaste({ text: '주 하나님\r\n찬양' }, 'text')).toEqual({ kind: 'text', text: '주 하나님\n찬양' });
    expect(typedPaste({ images: [new Blob(['x'], { type: 'image/png' })] }, 'text')).toEqual({ kind: 'none' });
    expect(typedPaste({}, 'text')).toEqual({ kind: 'none' });
  });
  it('objects copied in LightCast paste their text; a textless copy leaves the selection alone', () => {
    const html = objectsHtml([box('a', '할렐루야')]);
    expect(typedPaste({ html, custom: JSON.stringify([box('a', '할렐루야')]) }, 'text')).toEqual({ kind: 'text', text: '할렐루야' });
    const shape: SlideElement = { id: 's', kind: 'shape', shape: 'rect', x: 0, y: 0, w: 5, h: 5 };
    expect(typedPaste({ custom: JSON.stringify([shape]), html: objectsHtml([shape]) }, 'text')).toEqual({ kind: 'none' });
  });
  it('the formatted text is not taken for 텍스트만 유지', () => {
    const html = runsHtml([[{ text: '굵게', bold: true, color: '#00ff00' }]]);
    expect(typedPaste({ html, text: '굵게' }, 'text')).toEqual({ kind: 'text', text: '굵게' });
  });
});

describe('원본 서식 유지 / 대상 테마 사용 into the text being typed', () => {
  const html = runsHtml([[{ text: '굵게', bold: true, color: '#00ff00', fontFamily: 'Gulim' }]]);
  it('원본 서식 유지 keeps the copied formatting', () => {
    const r = typedPaste({ html, text: '굵게' }, 'source');
    expect(r.kind).toBe('lines');
    expect(r.kind === 'lines' && r.lines[0][0]).toMatchObject({ text: '굵게', bold: true, color: '#00ff00', fontFamily: 'Gulim' });
  });
  it('대상 테마 사용 drops the source colour and font but keeps emphasis', () => {
    const r = typedPaste({ html, text: '굵게' }, 'dest');
    expect(r.kind === 'lines' && r.lines[0][0]).toEqual({ text: '굵게', bold: true });
  });
  it('a plain box takes plain text; LightCast objects and pictures paste as objects', () => {
    expect(typedPaste({ html, text: '굵게' }, 'source', true)).toEqual({ kind: 'text', text: '굵게' });
    expect(typedPaste({ custom: JSON.stringify([box('a', 'x')]) }, 'source')).toEqual({ kind: 'objects' });
    expect(typedPaste({ images: [new Blob(['x'])] }, 'source')).toEqual({ kind: 'objects' });
    expect(typedPaste({}, 'source')).toEqual({ kind: 'none' });
  });
});

describe('a clipboard read the system never answers ends', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it('withTimeout: the answer, null on a rejection, null once the time passes', async () => {
    expect(await withTimeout(Promise.resolve(5), 10)).toBe(5);
    expect(await withTimeout(Promise.reject(new Error('denied')), 10)).toBeNull();
    vi.useFakeTimers();
    const pending = withTimeout(new Promise<number>(() => undefined), CLIPBOARD_READ_MS.desktop);
    vi.advanceTimersByTime(CLIPBOARD_READ_MS.desktop);
    expect(await pending).toBeNull();
  });
  it('readSystemClipboard gives up on a Clipboard API that never answers (the paste then uses this window\'s copy)', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { clipboard: { read: () => new Promise(() => undefined), readText: () => new Promise(() => undefined) } });
    const { readSystemClipboard } = await import('../src/ui/ppt/pasteObjects');
    const read = readSystemClipboard();
    await vi.advanceTimersByTimeAsync(CLIPBOARD_READ_MS.browser + CLIPBOARD_READ_MS.desktop);
    expect(await read).toBeNull();
  });
  it('readSystemClipboard reads every format the browser offers, LightCast objects included', async () => {
    const blob = (s: string, type: string) => new Blob([s], { type });
    vi.stubGlobal('navigator', { clipboard: { read: async () => [{ types: ['text/plain', 'text/html', `web ${CLIP_TYPE}`, 'image/png'], getType: async (t: string) => blob(t === 'image/png' ? 'png' : `v:${t}`, t) }] } });
    const { readSystemClipboard } = await import('../src/ui/ppt/pasteObjects');
    const r = await readSystemClipboard();
    expect(r).toMatchObject({ text: 'v:text/plain', html: 'v:text/html', custom: `v:web ${CLIP_TYPE}` });
    expect(r?.images).toHaveLength(1);
  });
  it('the desktop scan stands in for the Clipboard API: its text, HTML and picture', () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    const r = clipFromEntries([{ name: 'HTML Format', bytes: enc('x') }, { name: 'text/html', bytes: enc('<b>a</b>') }, { name: 'text/plain', bytes: enc('a') }, { name: 'image/png', bytes: new Uint8Array([1, 2]) }, { name: 'text/plain' }]);
    expect(r.html).toBe('<b>a</b>');
    expect(r.text).toBe('a');
    expect(r.images).toHaveLength(1);
  });
});

describe('a file dialog acts on the slide and pictures selected when it opened', () => {
  const slideA: Slide = { id: 'A', group: 'g', text: '', elements: [pic('p1'), pic('p2'), box('t', '글')] };
  const slideB: Slide = { id: 'B', group: 'g', text: '', elements: [pic('q1')] };
  const pres = (over: Partial<Presentation> = {}) => ({ id: 'P', title: 't', slides: [slideA, slideB], ...over }) as unknown as Presentation;
  const fakeEd = (slide: Slide, p = pres()) => {
    const calls = { setElements: [] as SlideElement[][], dispatch: [] as unknown[], setSel: [] as string[][] };
    const ed = {
      p, slide, canEdit: true, elements: slide.elements ?? [],
      setElements: (fn: (els: SlideElement[]) => SlideElement[]) => calls.setElements.push(fn(slide.elements ?? [])),
      dispatch: (a: unknown) => calls.dispatch.push(a),
      setSel: (ids: string[]) => calls.setSel.push(ids),
    } as unknown as Ed;
    return { ed, calls };
  };

  it('그림 바꾸기 changes only the pictures chosen at open, resetting their crop', () => {
    const out = changePictures(slideA.elements!, ['p1', 't'], 'm-new');
    expect(out[0]).toMatchObject({ id: 'p1', mediaId: 'm-new', crop: undefined, picture: undefined });
    expect(out[1]).toEqual(slideA.elements![1]);
    expect(out[2]).toEqual(slideA.elements![2]);
  });
  it('a selection changed on the same slide does not redirect the change', () => {
    const at = dialogTarget(fakeEd(slideA).ed, ['p1'])!;
    const later = fakeEd({ ...slideA, elements: [...slideA.elements!, box('new', '추가')] });
    noteEditor(later.ed);
    expect(editAtTarget(at, (els) => changePictures(els, at.ids, 'm-new'))).toBe(true);
    const els = later.calls.setElements[0];
    expect(els.find((e) => e.id === 'p1')?.mediaId).toBe('m-new');
    expect(els.find((e) => e.id === 'p2')?.mediaId).toBe('m-old');
    expect(els.some((e) => e.id === 'new')).toBe(true); // nothing typed meanwhile is lost
  });
  it('a slide changed while the dialog was up: the picture still lands on the slide it opened on', () => {
    const at = dialogTarget(fakeEd(slideA).ed)!;
    const later = fakeEd(slideB);
    noteEditor(later.ed);
    expect(addAtTarget(at, pic('added', 'm-new'))).toBe(true);
    expect(later.calls.setElements).toHaveLength(0);
    expect(later.calls.setSel).toHaveLength(0);
    expect(later.calls.dispatch[0]).toMatchObject({ type: 'slide/update', presentationId: 'P', slideId: 'A' });
    const patch = (later.calls.dispatch[0] as { patch: { elements: SlideElement[] } }).patch;
    expect(patch.elements.map((e) => e.id)).toEqual(['p1', 'p2', 't', 'added']);
  });
  it('nothing happens once that slide is gone or the deck is protected', () => {
    const at = dialogTarget(fakeEd(slideA).ed)!;
    noteEditor(fakeEd(slideB, pres({ slides: [slideB] })).ed);
    expect(editAtTarget(at, (els) => els)).toBe(false);
    noteEditor(fakeEd(slideA, pres({ protected: true } as Partial<Presentation>)).ed);
    expect(editAtTarget(at, (els) => els)).toBe(false);
  });
});

describe('every paste menu reads the system clipboard through one path', () => {
  const cmd = src('src/ui/ppt/pasteCommand.ts');
  it('PowerPoint\'s Korean Paste Options, in its order', async () => {
    const { PASTE_OPTIONS } = await import('../src/ui/ppt/pasteCommand');
    expect(PASTE_OPTIONS.map((o) => o.label)).toEqual(['대상 테마 사용', '원본 서식 유지', '그림', '텍스트만 유지']);
  });
  it('the ribbon button, its drop-down and the slide\'s right-click menu all run runPaste / runPasteOption', () => {
    const tabs = src('src/ui/ppt/tabsMain.tsx');
    expect(tabs).toContain('void runPaste(ed, mode)');
    expect(tabs).toContain('PASTE_OPTIONS.map');
    expect(tabs).not.toContain('navigator.clipboard.read()');
    const layout = src('src/ui/ppt/PptLayout.tsx');
    expect(layout).toMatch(/PASTE_OPTIONS\.map\([^)]*\)[\s\S]{0,200}runPasteOption\(ed, o\.mode\)/);
    expect(layout).toContain('noteEditor(ed)');
  });
  it('a paste while typing goes into the text (RichTextApi.paste), with this window\'s copy when the clipboard cannot be read', () => {
    expect(cmd).toContain('typing.paste(');
    expect(cmd).toContain('readSystemClipboard()) ?? localClipboard(');
    expect(src('src/ui/RichTextEditor.tsx')).toMatch(/paste: \(p\) => \{/);
  });
  it('그림 바꾸기 and 그림 삽입 capture their target when the dialog opens', () => {
    expect(src('src/ui/ppt/tabsContext.tsx')).toMatch(/const at = dialogTarget\(ed, pics\.map/);
    expect(src('src/ui/ppt/tabsMain.tsx')).toMatch(/const at = dialogTarget\(ed\);[\s\S]{0,300}addAtTarget\(at,/);
  });
});
