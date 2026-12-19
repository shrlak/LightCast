// Play / pause an audio or video object from outside its player: Action › Play Media in a slide
// show and the 재생 tab's preview. A video listens for its id; audio goes to the operator's player.
import { useEffect, useSyncExternalStore, type Dispatch } from 'react';
import type { Action } from '../../domain/reducer';
import type { SlideElement } from '../../domain/types';
import { editorPlace, judgeEditorClips, type EditorPlace } from '../../domain/editorMediaStop';

export function playMedia(el: SlideElement, dispatch: Dispatch<Action>, action: 'toggle' | 'play' | 'pause' = 'toggle') {
  if (el.kind === 'audio' && el.mediaId) dispatch({ type: 'audio/play', mediaId: action === 'pause' ? null : el.mediaId, playback: el.playback });
  else if (el.kind === 'video') window.dispatchEvent(new CustomEvent('lightcast-media', { detail: { id: el.id, action } }));
}

// The clips the editor itself is playing (the 재생 tab's preview), each with the slide and
// selection it is judged against (DeckCraft a6fe958d: recorded the moment it is started).
const editorClips = new Map<string, EditorPlace>();
// The sound each editor audio clip plays, so it can be stopped after the object is deleted.
const editorSounds = new Map<string, string>();
// Editor videos playing now, for the 재생 tab's Play / Pause button.
const playingVideos = new Set<string>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());

/** Start or pause an editor clip from the editor at `slideId` with `selection` selected. */
export function playEditorMedia(el: SlideElement, dispatch: Dispatch<Action>, action: 'play' | 'pause', slideId: string | null | undefined, selection: readonly string[]) {
  // A paused clip resumed is the same playback: it keeps the place it started at.
  if (action === 'play' && !editorClips.has(el.id)) editorClips.set(el.id, editorPlace(slideId, selection));
  if (action === 'play' && el.kind === 'audio' && el.mediaId) editorSounds.set(el.id, el.mediaId);
  // Pausing audio stops the operator's player outright: that playback is over.
  if (action === 'pause' && el.kind === 'audio') { editorClips.delete(el.id); editorSounds.delete(el.id); }
  playMedia(el, dispatch, action);
}

/** A video on the editing canvas started or paused (SlideCanvas reports it). */
export function noteEditorVideo(id: string, playing: boolean) {
  if (playing === playingVideos.has(id)) return;
  if (playing) playingVideos.add(id); else playingVideos.delete(id);
  changed();
}

/** Whether the editor's video `id` is playing, kept up to date. */
export function useEditorVideoPlaying(id: string | undefined): boolean {
  return useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => !!id && playingVideos.has(id));
}

/** Forget every editor clip (tests). */
export function resetEditorMedia() { editorClips.clear(); editorSounds.clear(); playingVideos.clear(); changed(); }

/**
 * Stop the editor's clips that the current slide or selection no longer allows (DeckCraft
 * 9010ac38 … f18dab52): a slide change stops them all, a selection change those it leaves out.
 * A stopped clip keeps no position: Play starts it over. Slide-show playback is not touched.
 */
export function useEditorMediaStop(slideId: string | null | undefined, selection: readonly string[], elements: readonly SlideElement[], audioMediaId: string | null, dispatch: Dispatch<Action>) {
  const selKey = [...selection].sort().join('\n');
  const elKey = elements.map((e) => e.id).join('\n');
  useEffect(() => {
    if (!editorClips.size) return;
    const byId = new Map(elements.map((e) => [e.id, e]));
    const { stop, keep } = judgeEditorClips(editorClips, editorPlace(slideId, selection), (id) => byId.has(id));
    editorClips.clear();
    keep.forEach((place, id) => editorClips.set(id, place));
    for (const id of stop) {
      window.dispatchEvent(new CustomEvent('lightcast-media', { detail: { id, action: 'stop' } }));
      // An audio clip plays in the operator's player: stop it there only if it is still this clip.
      const sound = editorSounds.get(id);
      editorSounds.delete(id);
      if (sound && sound === audioMediaId) dispatch({ type: 'audio/play', mediaId: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slideId, selKey, elKey]);
}
