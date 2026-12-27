// What LightCast says when it cannot start or its window never opens (DeckCraft a1045b40 … 86089bd4: a start that
// never opens a window says why instead of quitting silently). Plain ESM, no Electron imports, so tests can load it.

export const START_FAILURE_TITLE = 'LightCast를 시작할 수 없습니다';

const GRAPHICS_HINT = '이 문제가 계속되면 그래픽 드라이버를 업데이트하면 대개 해결됩니다.';

/**
 * The dialog text for a failed start.
 * - `server`: the app's own start-up (the built-in server) failed — the graphics are not blamed.
 * - `window`: the main window's page could not load or its page stopped before it was shown.
 * - `gpu`: as `window`, after the graphics (GPU) process stopped — the driver is named as the likely fix.
 */
export function startFailureMessage(kind, detail = {}) {
  const why = String(detail.message ?? '').trim();
  if (kind === 'server') {
    if (detail.code === 'EADDRINUSE') {
      return `포트 ${detail.port}을(를) 다른 프로그램이 쓰고 있습니다. 그 프로그램(또는 이미 열려 있는 LightCast)을 닫은 뒤 다시 시작하세요.`;
    }
    return why ? `LightCast를 시작하지 못했습니다: ${why}` : 'LightCast를 시작하지 못했습니다.';
  }
  const head = `LightCast 창을 열지 못했거나 창이 오류로 멈췄습니다${why ? `: ${why}` : '.'}`;
  return kind === 'gpu' ? `${head}\n\n${GRAPHICS_HINT}` : head;
}

/** A readable reason for Electron's render-process-gone / child-process-gone `reason` values. */
export function goneReason(reason) {
  return ({
    crashed: '프로그램이 비정상적으로 종료되었습니다',
    oom: '메모리가 부족합니다',
    'launch-failed': '프로그램을 실행하지 못했습니다',
    'integrity-failure': '프로그램 파일이 손상되었습니다',
    killed: '다른 프로그램이 종료했습니다',
    abnormal: '프로그램이 비정상적으로 종료되었습니다',
  })[reason] ?? '프로그램이 예기치 않게 종료되었습니다';
}
