// DeckCraft sync 27 (28d8cb9..4771b48) — 발표자 보기: 일시 중지 and 다시 설정 of the timer, 검정 / 흰색 화면 and 모든 슬라이드
// itself keep working while 모든 슬라이드 보기 is open; 이전, 다음 and 확대 need the slide, so they are disabled there and
// their keys wait for the grid to close (f4be76ff, #3360).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gridKey, showKey, worksOverGrid, type ShowKey } from '../src/domain/showScreen';

const src = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');

describe('worksOverGrid (DeckCraft works_over_grid)', () => {
  const k = (key: string): ShowKey => showKey(key, '', { count: 9 })!;

  it('the grid, Esc and 검정 / 흰색 화면 work over the presenter’s grid; moving, numbers, zoom and E do not', () => {
    for (const key of ['g', 'G', '-', 'Escape', 'b', 'B', '.', 'w', 'W', ',']) expect(worksOverGrid(k(key), 'presenter'), key).toBe(true);
    for (const key of ['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp', ' ', 'Enter', 'n', 'p', 'Backspace', 'Home', 'End', '3', '+', 'e'])
      expect(worksOverGrid(k(key), 'presenter'), key).toBe(false);
  });

  it('the audience screen’s grid covers what it shows, so 검정 / 흰색 화면 wait there too', () => {
    for (const key of ['b', 'w']) expect(worksOverGrid(k(key), 'audience'), key).toBe(false);
    expect(worksOverGrid(k('Escape'), 'audience')).toBe(true);
  });
});

describe('gridKey', () => {
  it('G / − again closes the grid, as in DeckCraft', () => {
    expect(gridKey({ key: 'g' }, 'presenter')).toBe('close');
    expect(gridKey({ key: '-' }, 'audience')).toBe('close');
  });

  it('PageDown and the other moves are held: the show behind the grid stays where it is', () => {
    for (const key of ['PageDown', 'ArrowRight', ' ', 'Enter', 'Home', '5', '+'])
      expect(gridKey({ key }, 'presenter'), key).toBe('hold');
  });

  it('Enter or Space on a slide in the grid presses that slide only', () => {
    expect(gridKey({ key: 'Enter', onButton: true }, 'presenter')).toBe('press');
    expect(gridKey({ key: ' ', onButton: true }, 'audience')).toBe('press');
  });

  it('pointer keys (Ctrl+P, Ctrl+L …), F1, Esc and keys the show does not use pass', () => {
    expect(gridKey({ key: 'p', ctrlKey: true }, 'presenter')).toBe('pass');
    expect(gridKey({ key: 'F1' }, 'presenter')).toBe('pass');
    expect(gridKey({ key: 'Escape' }, 'presenter')).toBe('pass');
    expect(gridKey({ key: 'x' }, 'presenter')).toBe('pass');
    expect(gridKey({ key: 'b' }, 'presenter')).toBe('pass');
    expect(gridKey({ key: 'b' }, 'audience')).toBe('hold');
  });
});

describe('발표자 보기 buttons over 모든 슬라이드 (f4be76ff)', () => {
  const pv = src('src/ui/ppt/PresenterView.tsx');

  it('◀ 이전, 다음 ▶, 확대 and the next-slide preview are disabled while the grid is open', () => {
    expect(pv).toMatch(/const overGrid = mode === 'all' && !!p;/);
    expect(pv).toMatch(/disabled=\{overGrid\} onClick=\{c\.prev\}>◀ 이전</);
    expect(pv).toMatch(/disabled=\{overGrid\} onClick=\{c\.next\}>다음 ▶</);
    expect(pv).toMatch(/aria-pressed=\{ps\.zoomArm \|\| !!live\.zoom\} title=\{needsSlide\} disabled=\{overGrid\}/);
    expect(pv).toMatch(/className="pv-next-btn" onClick=\{c\.next\} disabled=\{overGrid\}/);
  });

  it('already present: 일시 중지 / 다시 설정, 검정 / 흰색 화면 and 모든 슬라이드 are never disabled — the grid covers only the slide pane', () => {
    const row = pv.slice(pv.indexOf('className="pv-row pv-row2"'), pv.indexOf('<span className="pv-sep" />'));
    expect(row).toMatch(/'일시 중지'/);
    expect(row).toMatch(/>다시 설정</);
    expect(row).toMatch(/검정 화면/);
    expect(row).toMatch(/흰색 화면/);
    expect(row).toMatch(/모든 슬라이드/);
    const lines = row.split(/\r?\n/).filter((l) => /일시 중지|다시 설정|검정 화면|흰색 화면|모든 슬라이드/.test(l));
    expect(lines.length).toBeGreaterThanOrEqual(5);
    for (const line of lines) expect(line).not.toMatch(/disabled=/);
    // The grid replaces the left pane only; the two button rows stay above it.
    expect(pv.indexOf('className="pv-row pv-row2"')).toBeLessThan(pv.indexOf('<AllSlidesGrid'));
  });

  it('the presenter grid holds keys in the capture phase, ahead of the console’s show keys', () => {
    expect(pv).toMatch(/gridKey\(\{ key: e\.key, ctrlKey: e\.ctrlKey, metaKey: e\.metaKey, altKey: e\.altKey, onButton \}, 'presenter'\)/);
    expect(pv).toMatch(/window\.addEventListener\('keydown', key, true\);\r?\n\s*return \(\) => window\.removeEventListener\('keydown', key, true\);\r?\n\s*\}, \[mode\]\);/);
  });

  it('the audience screen’s grid keeps its held keys from the console', () => {
    const out = src('src/views/OutputView.tsx');
    expect(out).toMatch(/if \(allRef\.current\) \{\r?\n\s*const what = gridKey\(/);
    expect(out.indexOf("gridKey(")).toBeLessThan(out.indexOf("ch.post({ type: 'key'"));
  });
});

describe('typing beside the grid', () => {
  it('the presenter grid leaves keys typed in 슬라이드 편집 alone', () => {
    const pv = src('src/ui/ppt/PresenterView.tsx');
    const at = pv.indexOf('gridKey({ key: e.key');
    const before = pv.slice(pv.indexOf("if (mode !== 'all') return;"), at);
    expect(before).toMatch(/\['INPUT', 'TEXTAREA', 'SELECT'\]\.includes\(t\.tagName\)/);
  });
});
