// 파일 › 인쇄: the preview shows a whole page, fitted both ways (DeckCraft 791f87ca fits it vertically).

/** Room the Backstage keeps above and below the preview box: its padding, the 인쇄 heading and the 미리 보기 line. */
export const PRINT_PREVIEW_RESERVE = 200;
/** The preview box's height for a window `viewportH` tall: what is left after the reserve, at least 160 and at most 560 px. */
export const printPreviewHeight = (viewportH: number) => Math.round(Math.min(560, Math.max(160, viewportH - PRINT_PREVIEW_RESERVE)));

/**
 * The scale that fits a page (`page`, its unscaled size) inside the preview box (`box`) with `pad` pixels on each
 * side: the smaller of the two fits, never above 1. Null when either size is unknown (nothing laid out yet).
 */
export function printPreviewScale(box: { w: number; h: number }, page: { w: number; h: number }, pad = 10): number | null {
  if (!(box.w > 0 && box.h > 0 && page.w > 0 && page.h > 0)) return null;
  const s = Math.min((box.w - 2 * pad) / page.w, (box.h - 2 * pad) / page.h, 1);
  return s > 0 ? Math.floor(s * 1000) / 1000 : null;
}
