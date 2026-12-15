// A file dialog (Insert Picture, Change Picture) acts on the slide and objects selected when it opened, even when the
// selection or the slide changed while it was up (DeckCraft 705dc8c1, abf5990c, 7b34bc33). The browser's file picker
// never blocks the window, so the answer can come after the user moved on.
import type { SlideElement } from '../../domain/types';
import { isPdfSlide } from '../../domain/importedSlides';
import { routeConnectors } from '../../domain/editOps';
import type { DialogTarget } from '../../domain/pasteRequest';
import type { Ed } from './editor';

/** The editor as last drawn (PptLayout notes it every render), for answers that arrive later. */
let current: Ed | null = null;
export const noteEditor = (ed: Ed) => { current = ed; };

/** The slide (and objects) a dialog opened now will act on. */
export function dialogTarget(ed: Ed, ids: string[] = []): DialogTarget | null {
  return ed.p && ed.slide ? { presentationId: ed.p.id, slideId: ed.slide.id, ids } : null;
}

/**
 * Change the objects of the slide the dialog opened on, as they are now: through the editor when it still shows that
 * slide, else on the slide itself. False when that slide is gone or can no longer be edited.
 */
export function editAtTarget(t: DialogTarget, fn: (els: SlideElement[]) => SlideElement[]): boolean {
  const ed = current;
  if (!ed?.p || ed.p.id !== t.presentationId || ed.p.protected) return false;
  if (ed.slide?.id === t.slideId && !ed.master?.mode) { if (!ed.canEdit) return false; ed.setElements(fn); return true; }
  const slide = ed.p.slides.find((s) => s.id === t.slideId);
  if (!slide || isPdfSlide(slide)) return false;
  // The slide is not on screen: its glued connectors still follow what changed (DeckCraft e330d6e5).
  const next = routeConnectors(fn(slide.elements ?? []));
  ed.dispatch({ type: 'slide/update', presentationId: t.presentationId, slideId: t.slideId, patch: { elements: next.length ? next : undefined } });
  return true;
}

/** Insert › 그림: the new object goes on the slide the dialog opened on (selected when that slide is still shown). */
export function addAtTarget(t: DialogTarget, el: SlideElement): boolean {
  if (!editAtTarget(t, (els) => [...els, el])) return false;
  if (current?.slide?.id === t.slideId) current.setSel([el.id]);
  return true;
}

/** A file chosen in the browser's picker (null when cancelled); the input is not part of any panel, so it outlives it. */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.onchange = () => resolve(inp.files?.[0] ?? null);
    inp.addEventListener('cancel', () => resolve(null));
    inp.click();
  });
}
