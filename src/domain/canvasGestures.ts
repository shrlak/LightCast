// How a press, a tool and a pinch on the slide canvas end (DeckCraft 7c5bbed: cancel_drag, the eyedropper's
// document, Fit to Window then pinch).

import { ZOOM_MAX, ZOOM_MIN } from './viewOptions';

/**
 * A cancelled press (pointercancel, the pointer capture lost, Esc while the button is down) abandons its drag: a
 * half-drawn shape, line or table is not inserted and a move, resize, rotation or guide drag is put back (DeckCraft
 * cancel_drag). A freeform or curve being clicked out, or a custom motion path, spans several presses, so its press
 * ends as a release and the path goes on ('release').
 */
export function cancelledPress(mode: string, tool?: { kind: string; scribble?: boolean } | null): 'abandon' | 'release' {
  if (mode !== 'ink') return 'abandon';
  if (tool?.kind === 'motionPath') return 'release';
  if (tool?.kind === 'freeform' && !tool.scribble) return 'release';
  return 'abandon';
}

/**
 * A canvas tool armed in one presentation that ends when another one is shown: the eyedropper (투명한 색 설정)
 * applies its pick to the picture of the presentation it was armed in (DeckCraft 5f87b680).
 */
export const toolEndsOnDocumentSwitch = (tool: { kind: string } | null | undefined) => tool?.kind === 'eyedrop';

/**
 * The zoom after a Ctrl+wheel turn or a trackpad pinch (which browsers send as a Ctrl+wheel) from `cur`, the scale
 * shown (the fitted one in Fit to Window, so a pinch there zooms from where the slide is: DeckCraft f4761dc7).
 * `deltaY` in pixels; negative zooms in. Kept between 10 % and 400 %.
 */
export function wheelZoom(cur: number, deltaY: number): number {
  const step = Math.max(-100, Math.min(100, deltaY));
  const next = cur * Math.exp(-step * 0.0015);
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(next * 1000) / 1000));
}

/**
 * The scroll offset along one axis that keeps the point under the pointer still while the slide is zoomed (DeckCraft
 * 2d9061bb): `after` is where the slide's leading edge is on screen once the new zoom is laid out (at the old
 * scroll), `width` the slide's new size on screen, `frac` how far along the slide the pointer was before (0..1) and
 * `pointer` its screen position.
 */
export function anchoredScroll(scroll: number, after: number, width: number, frac: number, pointer: number): number {
  return Math.max(0, scroll + (after + frac * width - pointer));
}

/**
 * What a press with Shift, Ctrl or ⌘ on an object does to the selection (DeckCraft 24074e41). `selection` is the
 * selection before the press, `hit` the object pressed, `group` it with the rest of its group, `already` whether it
 * was selected. Ctrl / ⌘ toggle the object at once: one not selected joins the selection and the drag moves them all,
 * one already selected leaves it and nothing moves. A plain Shift press on a selected object that is not locked keeps the whole selection in the drag — Shift
 * also holds a move to one axis, so Shift-dragging selected pictures keeps them together — and takes the object out
 * (`onClick`) only when the press ends as a click.
 */
export function modifierPress(selection: string[], hit: string, group: string[], already: boolean, mods: { shift: boolean; ctrl: boolean; meta: boolean; alt: boolean }, locked: boolean):
  { selection: string[]; drag: boolean; onClick: string[] | null } {
  if (!already) return { selection: [...selection, hit], drag: true, onClick: null };
  const without = selection.filter((id) => !group.includes(id));
  if (mods.shift && !mods.ctrl && !mods.meta && !mods.alt && !locked) return { selection, drag: true, onClick: without };
  return { selection: without, drag: false, onClick: null };
}
