import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUTO_PREVIEW_TRANSITIONS_LABEL, loadAutoPreviewTransitions, setAutoPreviewTransitions, shouldAutoPreviewTransition } from '../src/domain/transitionPreview';

const root = new URL('../', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, root), 'utf8');

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
};

describe('DeckCraft f9e2910c: picking a transition or an effect option previews it', () => {
  it('previews every transition but 없음, and only while the preference is on', () => {
    expect(shouldAutoPreviewTransition('fade', true)).toBe(true);
    expect(shouldAutoPreviewTransition('morph', true)).toBe(true);
    expect(shouldAutoPreviewTransition('none', true)).toBe(false);
    expect(shouldAutoPreviewTransition('fade', false)).toBe(false);
  });

  it('the preference is on by default and is kept when switched off and on', () => {
    const s = memory();
    expect(loadAutoPreviewTransitions(s)).toBe(true);
    setAutoPreviewTransitions(false, s);
    expect(loadAutoPreviewTransitions(s)).toBe(false);
    setAutoPreviewTransitions(true, s);
    expect(loadAutoPreviewTransitions(s)).toBe(true);
    expect(loadAutoPreviewTransitions(undefined)).toBe(true);
    expect(loadAutoPreviewTransitions({ getItem: () => { throw new Error('blocked'); } })).toBe(true);
  });

  it('the gallery, its ▾ menu and 효과 옵션 all play the preview after changing the transition', () => {
    const src = read('src/ui/ppt/tabsShow.tsx');
    expect(src).toMatch(/const autoPreview = \(id: string\) => \{ if \(ed\.slide && ed\.canEdit && shouldAutoPreviewTransition\(id, loadAutoPreviewTransitions\(\)\)\) onPreview\(\); \};/);
    // pick() serves both the gallery and the ▾ menu; 없음 returns before the preview.
    expect(src).toMatch(/if \(id === 'none'\) return set\(\{[^}]*\}\);\r?\n[^\n]*\r?\n\s*set\(\{ kind: `fx:\$\{id\}`[^\n]*\r?\n\s*autoPreview\(id\);/);
    expect(src).toContain('set({ option: o.id }); close(); autoPreview(cur);');
  });

  it('the preview only plays over the edited slide: it never changes the selection or advances', () => {
    const views = read('src/ui/ppt/views.tsx');
    const body = views.slice(views.indexOf('export function PlayPreview'), views.indexOf('// ── File (backstage)'));
    expect(body).toContain('setTimeout(onDone');
    expect(body).not.toMatch(/select|goTo|setSlide|advance/i);
  });

  it('설정 → 일반 has the Korean switch', () => {
    expect(AUTO_PREVIEW_TRANSITIONS_LABEL).toBe('전환 선택 시 자동으로 미리 보기');
    const settings = read('src/ui/SettingsModal.tsx');
    expect(settings).toContain('<b>{AUTO_PREVIEW_TRANSITIONS_LABEL}</b>');
    expect(settings).toMatch(/onChange=\{\(e\) => \{ setAutoPreviewTransitions\(e\.target\.checked\);/);
  });
});

describe('a transition picked while a preview plays starts it over', () => {
  it('PlayPreview is keyed by a counter bumped on every preview request', () => {
    const layout = read('src/ui/ppt/PptLayout.tsx');
    expect(layout).toMatch(/setPreview\(w\); setPreviewRun\(\(n\) => n \+ 1\)/);
    expect(layout).toContain('<PlayPreview key={previewRun} ');
  });
});
