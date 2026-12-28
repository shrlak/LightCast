/**
 * DeckCraft f9e2910c: picking a transition in 전환 › 이 슬라이드로 화면 전환 (gallery or its ▾ menu)
 * or changing 효과 옵션 plays 미리 보기 by itself, like PowerPoint. 없음 plays nothing. The preview
 * only plays over the slide being edited: it never moves to another slide and keeps the selection.
 * 설정 → 일반 → 편집 can turn it off; the choice is kept on this computer only.
 */
export const AUTO_PREVIEW_TRANSITIONS_LABEL = '전환 선택 시 자동으로 미리 보기';

const KEY = 'fc.autoPreviewTransitions';

/** On unless it was switched off. */
export function loadAutoPreviewTransitions(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): boolean {
  try { return storage?.getItem(KEY) !== '0'; } catch { return true; }
}

export function setAutoPreviewTransitions(on: boolean, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()): void {
  try { storage?.setItem(KEY, on ? '1' : '0'); } catch { /* storage blocked: stays on */ }
}

/** Whether picking `transitionId` (or an effect option of it) should play the preview. */
export const shouldAutoPreviewTransition = (transitionId: string, enabled: boolean): boolean => enabled && transitionId !== 'none';

function safeStorage(): Storage | undefined {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; }
}
