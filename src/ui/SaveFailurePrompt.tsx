import { useEffect, useRef } from 'react';
import { SAVE_FAILURE_ANSWERS, SAVE_FAILURE_TITLE, saveFailureKey, type SaveFailureAnswer } from '../domain/saveFailure';

/** "파일을 저장하지 못했습니다." — the edits could not be written to this computer (src/domain/saveFailure.ts). */
export function SaveFailurePrompt({ reason, busy, onAnswer }: { reason: string; busy?: boolean; onAnswer: (a: SaveFailureAnswer) => void }) {
  const first = useRef<HTMLButtonElement>(null);
  const answer = useRef(onAnswer);
  answer.current = onAnswer;
  useEffect(() => { first.current?.focus(); }, []);
  // Escape dismisses the warning wherever focus is (capture: before the editor's own Escape handling).
  useEffect(() => {
    const key = (e: KeyboardEvent) => { const a = saveFailureKey(e.key); if (a) { e.stopPropagation(); e.preventDefault(); answer.current(a); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
  return (
    <div className="modal-backdrop">
      <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="save-failure-title" aria-describedby="save-failure-text">
        <header className="modal-head">
          <h2 id="save-failure-title">⚠️ {SAVE_FAILURE_TITLE}</h2>
        </header>
        <div className="wizard-body stack">
          <p id="save-failure-text">{reason}</p>
          <div className="row gap-s">
            {SAVE_FAILURE_ANSWERS.map((a, i) => (
              <button key={a.id} ref={i === 0 ? first : undefined} className={i === 0 ? 'primary' : undefined}
                disabled={busy && a.id !== 'cancel'} onClick={() => onAnswer(a.id)}>{a.label}</button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
