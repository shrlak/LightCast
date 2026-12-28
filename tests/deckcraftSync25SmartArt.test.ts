import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { focusAfterOutline, outlineLine, textPaneOutlineKey } from '../src/ui/ppt/tabSmartArt';

const root = new URL('../', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, root), 'utf8');

const key = (k: string, mods: Partial<{ shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }> = {}) =>
  ({ key: k, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...mods });

describe('DeckCraft d65eca65: Tab moves focus out of the SmartArt 텍스트 창', () => {
  it('Tab and Shift+Tab are never taken by a line, on any system, so focus moves on', () => {
    for (const mac of [false, true]) {
      expect(textPaneOutlineKey(key('Tab'), mac)).toBeNull();
      expect(textPaneOutlineKey(key('Tab', { shiftKey: true }), mac)).toBeNull();
      expect(textPaneOutlineKey(key('Tab', { altKey: true, shiftKey: true }), mac)).toBeNull();
    }
  });

  it('Alt+Shift+← promotes and Alt+Shift+→ demotes outside the Mac', () => {
    expect(textPaneOutlineKey(key('ArrowLeft', { altKey: true, shiftKey: true }), false)).toBe('promote');
    expect(textPaneOutlineKey(key('ArrowRight', { altKey: true, shiftKey: true }), false)).toBe('demote');
  });

  it('Option+Shift+← / → stays word selection on a Mac; Ctrl or Cmd chords and plain arrows go to the field', () => {
    expect(textPaneOutlineKey(key('ArrowLeft', { altKey: true, shiftKey: true }), true)).toBeNull();
    expect(textPaneOutlineKey(key('ArrowRight', { altKey: true, shiftKey: true }), true)).toBeNull();
    expect(textPaneOutlineKey(key('ArrowRight', { ctrlKey: true, shiftKey: true }), false)).toBeNull();
    expect(textPaneOutlineKey(key('ArrowRight', { altKey: true, shiftKey: true, ctrlKey: true }), false)).toBeNull();
    expect(textPaneOutlineKey(key('ArrowRight', { altKey: true, shiftKey: true, metaKey: true }), false)).toBeNull();
    expect(textPaneOutlineKey(key('ArrowRight', { altKey: true }), false)).toBeNull();
    expect(textPaneOutlineKey(key('ArrowUp', { altKey: true, shiftKey: true }), false)).toBeNull();
  });

  it('the outline commands move a line with its sub-points, and refuse what the ribbon refuses', () => {
    const nodes = [{ text: 'A', level: 0 }, { text: 'B', level: 0 }, { text: 'C', level: 1 }];
    expect(outlineLine(nodes, 1, 'demote')?.map((n) => n.level)).toEqual([0, 1, 2]);
    expect(outlineLine(nodes, 2, 'promote')?.map((n) => n.level)).toEqual([0, 0, 0]);
    expect(outlineLine(nodes, 0, 'promote')).toBeNull();
    expect(outlineLine(nodes, 0, 'demote')).toBeNull();
    expect(outlineLine(nodes, 2, 'demote')).toBeNull();
  });

  it('a 수준 button that disables itself hands focus to the other one', () => {
    const two = [{ text: 'Plan', level: 0 }, { text: 'Build', level: 0 }];
    // Demote leaves Build under Plan, deeper than which it cannot go: focus goes to 수준 올리기.
    expect(focusAfterOutline(two, 1, 'demote')).toBe('promote');
    // Promote brings it back to the top level: focus goes to 수준 내리기.
    expect(focusAfterOutline([two[0], { ...two[1], level: 1 }], 1, 'promote')).toBe('demote');
    // A button that can still act keeps focus; a command that changes nothing moves none.
    expect(focusAfterOutline([{ text: 'A', level: 0 }, { text: 'B', level: 2 }, { text: 'C', level: 2 }], 2, 'promote')).toBeNull();
    expect(focusAfterOutline(two, 0, 'demote')).toBeNull();
  });

  it('the pane no longer catches Tab, and says which keys change the level', () => {
    const src = read('src/ui/ppt/tabSmartArt.tsx');
    expect(src).not.toMatch(/e\.key === 'Tab'\)\s*\{\s*e\.preventDefault\(\)/);
    expect(src).toMatch(/const op = textPaneOutlineKey\(e\);\r?\n\s*\/\/ Tab \/ Shift\+Tab are not handled here/);
    expect(src).toContain('Alt+Shift+← / →: 수준 올리기 / 내리기');
    expect(src).toContain('Tab: 다음 컨트롤');
    expect(src).not.toContain('Tab / Shift+Tab: 수준 내리기 / 올리기');
    expect(src).toMatch(/⇦ 수준 올리기<\/button>\r?\n\s*<button[^>]*ref=\{\(el\) => \{ outlineButtons\.current\.demote = el; \}\}/);
  });
});
