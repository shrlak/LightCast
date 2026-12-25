// The save-failure prompt (DeckCraft dc461cc6, d4bdc901, be4ca312, a5085bd2, 6184b917). LightCast saves every edit
// to this computer at once; when that write fails (storage full or blocked) the operator is told with PowerPoint's
// own wording and the prompt stays actionable: 다시 시도 writes the same library to the same place again,
// 다른 이름으로 저장… keeps a copy somewhere else (a backup file), 취소 / Escape dismisses it. Pure decisions only;
// src/ui/SaveFailurePrompt.tsx draws it.

export const SAVE_FAILURE_TITLE = '파일을 저장하지 못했습니다.';
/** Why: localStorage refused the write (quota or blocked). */
export const SAVE_FAILURE_REASON = '이 컴퓨터의 저장 공간이 부족하거나 저장이 차단되어 변경 내용을 저장하지 못했습니다. 변경 내용은 LightCast를 닫기 전까지만 남아 있습니다. 다른 이름으로 저장해 사본을 보관하세요.';

export interface SaveFailure {
  reason: string;
  /** The prompt is on screen (false: dismissed or already reported elsewhere, until a save succeeds again). */
  open: boolean;
  /** How many tries have failed in this run of failures (the first save and every 다시 시도). */
  attempts: number;
}

export type SaveFailureEvent =
  | { type: 'saved' }
  | { type: 'failed'; reason?: string; retry?: boolean }
  /** 취소 or Escape. */
  | { type: 'dismiss' }
  /** 다른 이름으로 저장… made a copy elsewhere: the prompt closes, the failure stays known (this computer still has no copy). */
  | { type: 'savedElsewhere' }
  /** Another prompt already shows this failure's reason (the recovery notice at start-up): no second alert for it. */
  | { type: 'reportedElsewhere' };

/**
 * The prompt after a save result or an answer. A later automatic save that fails again does not reopen a prompt the
 * operator dismissed (every edit saves); only 다시 시도 does, with its new reason. A save that lands clears it.
 */
export function nextSaveFailure(prev: SaveFailure | null, ev: SaveFailureEvent): SaveFailure | null {
  switch (ev.type) {
    case 'saved':
      return null;
    case 'failed': {
      const reason = ev.reason ?? SAVE_FAILURE_REASON;
      if (!prev) return { reason, open: true, attempts: 1 };
      if (ev.retry) return { reason, open: true, attempts: prev.attempts + 1 };
      return prev.reason === reason ? prev : { ...prev, reason };
    }
    case 'dismiss':
    case 'savedElsewhere':
    case 'reportedElsewhere':
      return prev && prev.open ? { ...prev, open: false } : prev;
  }
}

/** The prompt's answers, in PowerPoint's order: retry the same place, choose another, cancel (Escape). */
export const SAVE_FAILURE_ANSWERS = [
  { id: 'retry', label: '다시 시도' },
  { id: 'saveAs', label: '다른 이름으로 저장…' },
  { id: 'cancel', label: '취소' },
] as const;
export type SaveFailureAnswer = (typeof SAVE_FAILURE_ANSWERS)[number]['id'];

/** The answer a key gives in the prompt (Escape cancels, as in every alert); null for other keys. */
export function saveFailureKey(key: string): SaveFailureAnswer | null {
  return key === 'Escape' ? 'cancel' : null;
}

/**
 * The text a failed save reports (DeckCraft 7ad4a424): the error's own message, whatever was thrown (an Error, a
 * plain string, an object with a message), never `undefined` or an empty message; `fallback` when it has none.
 */
export function saveErrorText(e: unknown, fallback = '알 수 없는 오류가 발생했습니다.'): string {
  const raw = typeof e === 'string' ? e : e && typeof e === 'object' && 'message' in e ? (e as { message?: unknown }).message : undefined;
  const text = typeof raw === 'string' ? raw.trim() : '';
  return text || fallback;
}

/** `<what> 저장 실패: <why>`: the notice a failed download or backup shows, with the reason kept. */
export const saveFailedNotice = (what: string, e: unknown): string => `${what} 저장 실패: ${saveErrorText(e)}`;
