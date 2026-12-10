// DeckCraft sync: the File view (파일, backstage). Reopening the active presentation from 최근 항목 closes the File view
// (a965802d, 987c7933 — already so in LightCast) and Ctrl+= / Ctrl+Shift+= format nothing behind it (cb4851ae).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInitialState, reducer } from '../src/domain/reducer';
import { createSeedLibrary } from '../src/domain/defaults';
import { scriptShortcut } from '../src/domain/textFormat';
import { FILE_VIEW, fileViewOpen } from '../src/ui/ppt/canvasFocus';

const src = (f: string) => readFileSync(join(__dirname, '../src', f), 'utf8');

describe('a965802d, 987c7933: Recent reopening the active presentation closes the File view (already in LightCast)', () => {
  it('every 최근 항목 entry selects its presentation and closes the File view, the active one included', () => {
    const views = src('ui/ppt/views.tsx');
    // `run` closes the File view after its action, whatever the action changed.
    expect(views).toMatch(/const run = \(fn: \(\) => void\) => \{ fn\(\); onClose\(\); \};/);
    const recent = views.slice(views.indexOf('<h2>최근 항목</h2>'), views.indexOf('</ul>', views.indexOf('<h2>최근 항목</h2>')));
    expect(recent).toContain("onClick={() => run(() => ed.dispatch({ type: 'select', id: x.id }))}");
  });
  it('selecting the presentation that is already active keeps the library and the selection', () => {
    const s = createInitialState(createSeedLibrary());
    const id = s.library.presentations[0].id;
    const active = reducer(s, { type: 'select', id });
    const again = reducer(active, { type: 'select', id });
    expect(again.selectedId).toBe(id);
    expect(again.library).toBe(active.library);
  });
});

describe('cb4851ae: Ctrl+= is not subscript while the File view is open', () => {
  const doc = (open: boolean) => ({ querySelector: (sel: string) => (open && sel === FILE_VIEW ? {} : null) });
  it('the File view is the backstage element the layout shows', () => {
    expect(src('ui/ppt/views.tsx')).toContain('<div className="backstage" role="dialog" aria-label="파일">');
    expect(fileViewOpen(doc(true))).toBe(true);
    expect(fileViewOpen(doc(false))).toBe(false);
    expect(fileViewOpen(undefined)).toBe(false);
  });
  it("the text editor's formatting keys stop before Ctrl+= / Ctrl+Shift+= while it is open", () => {
    const rte = src('ui/RichTextEditor.tsx');
    const guard = rte.indexOf('if (fileViewOpen(document)) return;');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(rte.indexOf('scriptShortcut(k, e.shiftKey)'));
    expect(guard).toBeGreaterThan(rte.indexOf('if (!mod || e.altKey || plain) return;'));
    // With the File view closed the keys still are 아래 첨자 / 위 첨자.
    expect(scriptShortcut('=', false)).toBe('sub');
    expect(scriptShortcut('+', true)).toBe('super');
  });
  it('only the focused text editor applies the script keys: no window-level remap formats selected shapes', () => {
    const users = ['ui/ppt/PptLayout.tsx', 'ui/ppt/CanvasEditor.tsx', 'ui/ppt/Ribbon.tsx', 'ui/ppt/Qat.tsx'].filter((f) => src(f).includes('scriptShortcut'));
    expect(users).toEqual([]);
  });
});
