// When the editor's own playback of a clip stops, after DeckCraft (9010ac38, b826466e, c4833ed5,
// a6fe958d, 3f9dca6c, f18dab52; #2328, #2329). As in PowerPoint, a clip (video or audio) played on
// the editing canvas stops when the current slide changes — another slide's clip can have the same
// object id — and when the selection changes and leaves the clip out. A clip is judged against the
// slide and selection recorded when it was started; while it plays on, its saved selection advances
// to the latest one, so a later deselect is seen. Selections compare as sets. Slide-show playback
// is not judged here.

/** Where the editor is: its slide (null away from the slides) and its selected objects as a sorted set. */
export interface EditorPlace { slideId: string | null; selection: string[] }

/** The editor's place, with the selection sorted and deduplicated so selections compare as sets. */
export function editorPlace(slideId: string | null | undefined, selection: readonly string[]): EditorPlace {
  return { slideId: slideId ?? null, selection: [...new Set(selection)].sort() };
}

/** Two selections hold the same objects, in any order. */
export function sameSelection(a: readonly string[], b: readonly string[]): boolean {
  const x = new Set(a), y = new Set(b);
  return x.size === y.size && [...x].every((id) => y.has(id));
}

/**
 * Judge an editor clip `id` that was started (or last judged) at `saved`, with the editor now at
 * `now`. `onSlide` is false when the clip is no longer on the current slide (deleted). Returns
 * whether to stop it, and the place to keep for the next judgement when it plays on.
 */
export function judgeEditorClip(id: string, saved: EditorPlace, now: EditorPlace, onSlide = true): { stop: boolean; keep: EditorPlace } {
  const left = saved.slideId !== now.slideId;
  const deselected = !sameSelection(saved.selection, now.selection) && !now.selection.includes(id);
  if (left || !onSlide || deselected) return { stop: true, keep: saved };
  // Plays on: measure the next change from the latest selection (c4833ed5), on the slide it started on.
  return { stop: false, keep: { slideId: saved.slideId, selection: now.selection } };
}

/** Judge every clip the editor is playing; the ids to stop and the places kept for the rest. */
export function judgeEditorClips(
  clips: ReadonlyMap<string, EditorPlace>, now: EditorPlace, onSlide: (id: string) => boolean = () => true,
): { stop: string[]; keep: Map<string, EditorPlace> } {
  const stop: string[] = [];
  const keep = new Map<string, EditorPlace>();
  for (const [id, saved] of clips) {
    const r = judgeEditorClip(id, saved, now, onSlide(id));
    if (r.stop) stop.push(id); else keep.set(id, r.keep);
  }
  return { stop, keep };
}
