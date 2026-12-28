// DeckCraft abfafff..d65eca65: transition auto-preview, SmartArt text pane keys, sections of copied slides.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { autoPreviewsTransition } from '../src/domain/showTransition';
import { textPaneLevelKey, textPaneMaxLevel } from '../src/domain/smartArtKeys';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');
const k = (key: string, o: { shift?: boolean; alt?: boolean; ctrl?: boolean } = {}) => ({ key, shiftKey: !!o.shift, altKey: !!o.alt, ctrlKey: !!o.ctrl });

describe('picking a transition previews it (f9e2910c)', () => {
  it('previews every transition but 없음', () => {
    expect(autoPreviewsTransition({ kind: 'fx:fade' })).toBe(true);
    expect(autoPreviewsTransition({ kind: 'fx:morph' })).toBe(true);
    expect(autoPreviewsTransition({ kind: 'cut' })).toBe(false);
    expect(autoPreviewsTransition(undefined)).toBe(false);
  });
  it('the gallery and 효과 옵션 ask for the preview, and a new pick restarts one that plays', () => {
    const tab = read('src/ui/ppt/tabsShow.tsx');
    expect(tab).toContain("option: c?.options[0]?.id }, true)");
    expect(tab).toContain('set({ option: o.id }, true)');
    expect(tab).toContain('if (preview && autoPreviewsTransition(next)) onPreview()');
    expect(read('src/ui/ppt/PptLayout.tsx')).toContain('<PlayPreview key={previewRun}');
  });
});

describe('SmartArt 텍스트 창 keeps Tab from trapping the keyboard (d65eca65)', () => {
  it('Tab demotes up to one level below the line above, Shift+Tab promotes', () => {
    const levels = [0, 0, 1];
    expect(textPaneMaxLevel(levels, 0)).toBe(0);
    expect(textPaneLevelKey(k('Tab'), levels, 1)).toBe('demote');
    expect(textPaneLevelKey(k('Tab', { shift: true }), levels, 2)).toBe('promote');
  });
  it('where the level cannot change, Tab is left to the browser to move the focus on', () => {
    expect(textPaneLevelKey(k('Tab'), [0, 0], 0)).toBeNull(); // the first line stays at the top level
    expect(textPaneLevelKey(k('Tab'), [0, 1], 1)).toBeNull(); // already one below the line above
    expect(textPaneLevelKey(k('Tab', { shift: true }), [0, 0], 1)).toBeNull(); // top level
  });
  it('Alt+Shift+→ / ← demote and promote, except on macOS (word selection there)', () => {
    expect(textPaneLevelKey(k('ArrowRight', { alt: true, shift: true }), [0, 0], 1)).toBe('demote');
    expect(textPaneLevelKey(k('ArrowLeft', { alt: true, shift: true }), [0, 1], 1)).toBe('promote');
    expect(textPaneLevelKey(k('ArrowRight', { alt: true, shift: true }), [0, 0], 1, true)).toBeNull();
    expect(textPaneLevelKey(k('ArrowRight', { shift: true, ctrl: true }), [0, 0], 1)).toBeNull();
  });
  it('the pane uses it', () => {
    expect(read('src/ui/ppt/tabSmartArt.tsx')).toContain('textPaneLevelKey(e, nodes.map((x) => x.level), i');
  });
});

describe('copies of slides stay in the section they follow (dab6de98, aaca86fb, 284ff982, 7847c638) — already so', () => {
  it('복제 puts the one copy right after its slide, in that slide\'s section (group)', () => {
    const layout = read('src/ui/ppt/PptLayout.tsx');
    expect(layout).toContain("if (action === 'dup') slides.splice(i + 1, 0, { ...s, id: uid('s') });");
    expect(layout).toMatch(/const copy = \{ \.\.\.slide, id: uid\('s'\) \};\s+const slides = \[\.\.\.p\.slides\];\s+slides\.splice\(p\.slides\.indexOf\(slide\) \+ 1, 0, copy\);/);
  });
});
