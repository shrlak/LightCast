// How tall a layout gallery inside a ribbon menu may be (DeckCraft fc0af2c6, e48e0349). A deck with many slide-master
// layouts would otherwise make the whole menu scroll and push the commands under the gallery (선택한 슬라이드 복제,
// 개요에서 슬라이드…, 슬라이드 다시 사용…) out of sight: the gallery scrolls on its own instead, sized to whole rows of
// the room the menu has, at most seven rows.

/** One row of layout tiles: a 72 px thumbnail, its name, padding and the grid gap. */
export const LAYOUT_ROW = 104;
/** Rows a gallery shows before it scrolls, however much room there is. */
export const LAYOUT_MAX_ROWS = 7;
/** Height of the 새 슬라이드 menu's separator and three commands under its gallery. */
export const NEW_SLIDE_ACTIONS_HEIGHT = 96;
const PADDING = 20;

/** Height the menu has: below its button, or above it when that is larger (where Menu then opens it). */
export const menuRoom = (anchor: { top: number; bottom: number }, viewport: number): number =>
  Math.max(viewport - anchor.bottom - 8, anchor.top - 8) - 10;

/**
 * Max height for a gallery that has `below` px of menu items under it in a menu with `room` px: whole rows, at most
 * seven. Undefined when fewer than two rows fit: the gallery then keeps its natural height and the menu scrolls.
 */
export function galleryMaxHeight(room: number, below: number): number | undefined {
  const rows = Math.min(LAYOUT_MAX_ROWS, Math.floor((room - below - PADDING) / LAYOUT_ROW));
  return rows >= 2 ? rows * LAYOUT_ROW : undefined;
}
