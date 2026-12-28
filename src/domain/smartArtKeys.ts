// Keys of the SmartArt 텍스트 창 rows (DeckCraft d65eca65, #3272: Tab must not trap the keyboard in the
// Text Pane). LightCast keeps PowerPoint's keys: Tab demotes and Shift+Tab promotes a line. Where the
// level cannot change (the first line, a line already one deeper than the line above, a top-level
// line on Shift+Tab), Tab / Shift+Tab move the focus on, as everywhere else. Alt+Shift+→ / ← demote
// and promote too (not on macOS, where Option+Shift+Arrow selects by word, as in DeckCraft).

export type TextPaneLevelKey = 'demote' | 'promote';

/** The deepest level line `i` may take: one below the line above; the first line stays at 0. */
export function textPaneMaxLevel(levels: number[], i: number): number {
  return i <= 0 ? 0 : (levels[i - 1] ?? 0) + 1;
}

/**
 * What a key does on text-pane line `i`: demote, promote, or null (the key is not the pane's, so a
 * Tab moves the focus on).
 */
export function textPaneLevelKey(
  e: { key: string; shiftKey: boolean; altKey: boolean; ctrlKey?: boolean; metaKey?: boolean },
  levels: number[],
  i: number,
  mac = false,
): TextPaneLevelKey | null {
  const level = levels[i] ?? 0;
  if (e.ctrlKey || e.metaKey) return null;
  if (e.key === 'Tab' && !e.altKey) {
    if (e.shiftKey) return level > 0 ? 'promote' : null;
    return level < textPaneMaxLevel(levels, i) ? 'demote' : null;
  }
  if (!mac && e.altKey && e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    if (e.key === 'ArrowLeft') return level > 0 ? 'promote' : null;
    return level < textPaneMaxLevel(levels, i) ? 'demote' : null;
  }
  return null;
}
