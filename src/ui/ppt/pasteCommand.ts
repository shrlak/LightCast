// Home › 붙여넣기 and its options, from the ribbon, the slide's right-click menu, the command search and the Quick
// Access Toolbar: each reads the system clipboard as Ctrl+V does (DeckCraft f3632f7c, c07b37d0), into the text being
// typed or onto the slide.
import { uid } from '../../domain/lyrics';
import { putMedia } from '../../domain/media';
import { PROTECTED_MESSAGE } from '../../domain/materialProtection';
import { isPdfSlide } from '../../domain/importedSlides';
import { typedPaste, type PasteMode } from '../../domain/pasteRequest';
import { activeTextEditor, lastTypedCopy } from '../RichTextEditor';
import { objectClipboard } from './CanvasEditor';
import { clipboardToElements, readSystemClipboard, type ClipSource } from './pasteObjects';
import { svgPictureBox } from './svgInsert';
import type { Ed } from './editor';

const blocked = (ed: Ed) => {
  if (!ed.p || !ed.slide) return ed.cmd.notify('먼저 슬라이드를 선택하세요'), true;
  if (ed.p.protected) return ed.cmd.notify(PROTECTED_MESSAGE), true;
  if (isPdfSlide(ed.slide)) return ed.cmd.notify('PDF 페이지에는 개체를 넣을 수 없습니다'), true;
  return false;
};

/** This window's last copy, for when the system clipboard cannot be read (the web app without permission). */
function localClipboard(typing: boolean): ClipSource | null {
  const objs = objectClipboard();
  const text = lastTypedCopy();
  if (typing && text) return { text, images: [] };
  if (objs.length) return { custom: JSON.stringify({ v: 1, elements: objs }), images: [] };
  return text ? { text, images: [] } : null;
}

/** 붙여넣기 (원본 서식 유지 / 대상 테마 사용 / 텍스트만 유지): the system clipboard, into the text being typed or onto the slide. */
export async function runPaste(ed: Ed, mode: PasteMode = 'source'): Promise<void> {
  if (blocked(ed)) return;
  const typing = activeTextEditor();
  // Slides copied in PowerPoint / LibreOffice (or slide files) come in as slides, after the current one.
  if (!typing && mode === 'source' && await ed.pasteSlides?.({ preferShapes: true, browserRead: true })) return;
  const src = (await readSystemClipboard()) ?? localClipboard(!!typing);
  if (typing && src) {
    const put = typedPaste(src, mode);
    if (put.kind === 'none') return ed.cmd.notify('클립보드에 붙여넣을 텍스트가 없습니다');
    if (put.kind !== 'objects') return void typing.paste(put.kind === 'text' ? { text: put.text } : { lines: put.lines });
  }
  const r = src ? await clipboardToElements(src, ed.elements, mode) : null;
  if (!r) return ed.cmd.notify('클립보드에 붙여넣을 내용이 없습니다');
  r.media.forEach((m) => ed.dispatch({ type: 'media/add', media: m }));
  ed.setElements((els) => [...els, ...r.elements]);
  ed.setSel(r.elements.map((c) => c.id));
}

/** 붙여넣기 옵션 › 그림: the clipboard's picture as a picture object. */
export async function pastePicture(ed: Ed): Promise<void> {
  if (blocked(ed)) return;
  const src = await readSystemClipboard();
  const blob = src?.images[0];
  if (!blob) return ed.cmd.notify('클립보드에 그림이 없습니다');
  const id = uid('m');
  await putMedia(id, blob);
  const svg = blob.type.includes('svg');
  ed.dispatch({ type: 'media/add', media: { id, name: svg ? '붙여넣은 그림.svg' : '붙여넣은 그림.png', type: 'image' } });
  ed.addElement({ id: uid('el'), kind: 'image', mediaId: id, fit: 'contain', ...((await svgPictureBox(blob)) ?? { x: 320, y: 240, w: 800, h: 600 }), name: '그림' });
}

/** The 붙여넣기 옵션 every paste menu shows, in PowerPoint's order. */
export const PASTE_OPTIONS: { label: string; mode: PasteMode | 'picture'; hint?: string }[] = [
  { label: '대상 테마 사용', mode: 'dest' },
  { label: '원본 서식 유지', mode: 'source', hint: 'Ctrl+V' },
  { label: '그림', mode: 'picture' },
  { label: '텍스트만 유지', mode: 'text', hint: 'Ctrl+Shift+V' },
];

/** Run one of PASTE_OPTIONS. */
export const runPasteOption = (ed: Ed, mode: PasteMode | 'picture') => void (mode === 'picture' ? pastePicture(ed) : runPaste(ed, mode));
