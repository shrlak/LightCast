import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM module shared with the Electron main process
import { goneReason, START_FAILURE_TITLE, startFailureMessage } from '../electron/startFailure.mjs';
import { EQUATION_PLAIN_TEXT_NOTE } from '../src/ui/ppt/dialogsInsert';
// @ts-expect-error plain ESM build script
import { darkCss } from '../scripts/darkCss.mjs';

const root = new URL('../', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, root), 'utf8');

describe('DeckCraft 880dd6b7: the Notes Page keeps its light paper colours in Dark Mode', () => {
  const dark = darkCss(read('src/styles.css') + '\n' + read('src/ui/ppt/backgroundRemoval.css'));

  it('the page, its header, slide frame and notes box are not recoloured; the grey around the page is', () => {
    expect(dark).toContain('html[data-appearance="dark"] .notes-page-view {');
    expect(dark).not.toMatch(/\.notes-page(?!-view)/);
  });

  it('the notes box is white with dark text even under the editor’s dark field colours', () => {
    expect(read('src/styles.css')).toMatch(/\.app-ppt \.notes-page textarea\.notes-page-text \{ background: #fff; color: #222;/);
  });
});

describe('DeckCraft e33678e0: Design › 테마 tiles are wide enough for their captions', () => {
  it('a theme tile leaves room for a name such as “주일 성경 (수채화)” (about 95 px at 10.5 px)', () => {
    const css = read('src/styles.css');
    const width = Number(/\.ribbon\.pp \.rb-gallery-themes \.rb-theme \{ width: (\d+)px; \}/.exec(css)?.[1]);
    // 2 px border and 4 px caption padding on each side.
    expect(width - 2 * 2 - 2 * 4).toBeGreaterThanOrEqual(96);
    // The slide picture keeps its old height so the tile still fits the ribbon.
    const frame = Number(/\.ribbon\.pp \.rb-gallery-themes \.rb-theme > \.canvas-frame \{ width: (\d+)px;/.exec(css)?.[1]);
    expect(frame).toBeLessThanOrEqual(92);
  });
});

describe('DeckCraft 79c682d8: Insert › 수식 says it inserts plain text', () => {
  it('has a plain Korean note, without developer words', () => {
    expect(EQUATION_PLAIN_TEXT_NOTE).toContain('일반 텍스트');
    expect(EQUATION_PLAIN_TEXT_NOTE).not.toMatch(/[A-Za-z]/);
  });
});

describe('DeckCraft a1045b40 … 86089bd4: a start that never opens a window says why', () => {
  it('a busy port names the port and what to close', () => {
    const text = startFailureMessage('server', { code: 'EADDRINUSE', port: 4317 });
    expect(text).toContain('4317');
    expect(text).toContain('닫은 뒤 다시 시작');
  });

  it('an app start-up error does not blame the graphics', () => {
    const text = startFailureMessage('server', { message: 'cannot write settings' });
    expect(text.startsWith('LightCast를 시작하지 못했습니다')).toBe(true);
    expect(text).toContain('cannot write settings');
    expect(text).not.toContain('그래픽');
  });

  it('a window that could not load says so, without driver advice', () => {
    const text = startFailureMessage('window', { message: '화면을 불러오지 못했습니다' });
    expect(text.startsWith('LightCast 창을 열지 못했거나 창이 오류로 멈췄습니다')).toBe(true);
    expect(text).not.toContain('그래픽');
  });

  it('after the graphics process stopped, the driver is named as the likely fix', () => {
    const text = startFailureMessage('gpu', { message: goneReason('crashed') });
    expect(text).toContain('비정상적으로 종료');
    expect(text).toContain('그래픽 드라이버');
  });

  it('reasons and the title are plain Korean', () => {
    expect(START_FAILURE_TITLE).toBe('LightCast를 시작할 수 없습니다');
    for (const r of ['crashed', 'oom', 'launch-failed', 'integrity-failure', 'killed', 'abnormal', 'something-new']) expect(goneReason(r)).not.toMatch(/[A-Za-z]/);
  });

  it('the main process reports a page that fails to load or stops before the window shows', () => {
    const main = read('electron/main.mjs');
    expect(main).toContain("'did-fail-load'");
    expect(main).toContain("'render-process-gone'");
    expect(main).toContain("'child-process-gone'");
    expect(main).not.toContain('LightCast could not start');
  });
});

// efb17108: one slide that fails to draw does not take down the remote's slide list.
describe('remote slide list isolates a bad thumbnail (efb17108)', () => {
  it('wraps each remote tile in ThumbBoundary, which turns a draw error into a placeholder', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../src/views/RemoteView.tsx', import.meta.url), 'utf8');
    expect(src).toContain('<ThumbBoundary><SlideCanvas slide={u.slide}');
    const { ThumbBoundary } = await import('../src/ui/ThumbBoundary');
    expect(ThumbBoundary.getDerivedStateFromError()).toEqual({ failed: true });
  });
});
