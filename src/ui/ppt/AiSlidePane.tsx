// ✨ AI로 고치기 (task pane): rewrite the current slide from a one-line request, or make a new slide to go
// after it, in a short conversation ("더 짧게", "아까처럼"). The answer is shown first; 적용 puts only its
// words on the slide (one undo step). Below: ✨ 발표자 노트 채우기 for the whole presentation.
// After GYEOL's ✨ AI fix and speaker scripts (lsszz2100/gyeol, MIT).
import { useEffect, useMemo, useRef, useState } from 'react';
import { ai } from '../../domain/ai';
import {
  aiInsertSlide, aiSlideBlocked, applyAiSlide, buildSlideRequest, fillNotes, notesRequest, NOTES_LENGTH_LABEL, QUICK_PROMPTS, slidesNeedingNotes,
  type AiSlideMode, type AiSlideResult, type AiTurn, type NotesLength,
} from '../../domain/aiSlide';
import { resolveBackground } from '../../domain/autoBackground';
import { withMaster } from '../../domain/master';
import { SlideCanvas } from '../SlideCanvas';
import { AutoTextarea } from '../AutoTextarea';
import type { Ed } from './editor';

const LOCK_MSG = '🔒 화면에 표시 중이라 슬라이드 추가가 잠겨 있습니다 — 상태 표시줄의 🔒를 눌러 해제하세요';

export function AiSlidePane({ ed }: { ed: Ed }) {
  const { p, slide, theme } = ed;
  const [mode, setMode] = useState<AiSlideMode>('edit');
  const [prompt, setPrompt] = useState('');
  const [history, setHistory] = useState<AiTurn[]>([]);
  const [result, setResult] = useState<{ mode: AiSlideMode; res: AiSlideResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const asked = useRef(0);

  // A new conversation for every slide.
  useEffect(() => {
    asked.current++;
    setHistory([]);
    setResult(null);
    setError(null);
    setNotice(null);
    setBusy(false);
  }, [slide?.id, p?.id]);

  const blocked = ed.master?.mode ? '마스터 보기에서는 쓸 수 없습니다.' : aiSlideBlocked(p, slide);
  const preview = useMemo(() => {
    if (!result || !slide) return null;
    return result.mode === 'edit' ? { ...slide, ...applyAiSlide(slide, result.res.slide).patch } : aiInsertSlide(slide, result.res.slide);
  }, [result, slide]);
  const index = p && slide ? p.slides.findIndex((s) => s.id === slide.id) : -1;

  const send = async (text: string) => {
    if (!p || !slide || blocked || busy) return;
    if (mode === 'insert' && !text.trim()) return setError('새 슬라이드에 넣을 내용을 적어 주세요.');
    const ticket = ++asked.current;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await ai.slide(buildSlideRequest(p, slide, mode, text, history));
      if (ticket !== asked.current) return;
      setResult({ mode, res });
      setHistory((h) => [...h, { role: 'user' as const, text: text.trim() || '(기본: 읽기 쉽게 다듬기)' }, { role: 'ai' as const, text: res.reply || '고친 슬라이드를 보여 드립니다.' }]);
      setPrompt('');
    } catch (e) {
      if (ticket === asked.current) setError((e as Error).message);
    } finally {
      if (ticket === asked.current) setBusy(false);
    }
  };

  const apply = () => {
    if (!p || !slide || !result) return;
    if (result.mode === 'edit') {
      const r = applyAiSlide(slide, result.res.slide);
      if (r.changed) ed.updateSlide(r.patch);
      setNotice([r.changed ? '적용했습니다. 되돌리려면 실행 취소(Ctrl+Z)를 누르세요.' : '바뀐 내용이 없습니다.', ...r.warnings].join(' '));
    } else {
      if (ed.cmd.locked && ed.state.live.slide) return setNotice(LOCK_MSG);
      const made = aiInsertSlide(slide, result.res.slide);
      const n = !made.elements?.length && p.master?.elements.length ? withMaster(made, p.master.elements) : made;
      const slides = [...p.slides];
      slides.splice(index + 1, 0, n);
      ed.updatePres({ slides });
      ed.cmd.setSlideId(n.id);
      setNotice('새 슬라이드를 넣었습니다.');
    }
    setResult(null);
  };

  return (
    <div className="task-pane ai-pane">
      <div className="task-head"><span>✨ AI로 고치기{index >= 0 ? ` · 슬라이드 ${index + 1}` : ''}</span><button type="button" className="task-x" title="닫기" onClick={() => ed.setPane(null)}>✕</button></div>
      {blocked ? <p className="task-empty">{blocked}</p> : (
        <div className="ai-pane-body">
          <div className="ai-mode" role="radiogroup" aria-label="무엇을 할까요">
            <label><input type="radio" checked={mode === 'edit'} onChange={() => { setMode('edit'); setResult(null); }} /> 이 슬라이드 고치기</label>
            <label><input type="radio" checked={mode === 'insert'} onChange={() => { setMode('insert'); setResult(null); }} /> 뒤에 새 슬라이드</label>
          </div>
          {mode === 'edit' && (
            <div className="ai-quick">
              {QUICK_PROMPTS.map((q) => <button key={q} type="button" disabled={busy} onClick={() => void send(q)}>{q}</button>)}
            </div>
          )}
          {!!history.length && (
            <ol className="ai-chat" aria-label="대화">
              {history.map((t, i) => <li key={i} className={`ai-turn ${t.role}`}><b>{t.role === 'user' ? '나' : 'AI'}</b> {t.text}</li>)}
            </ol>
          )}
          <AutoTextarea className="ai-prompt" rows={3} disabled={busy}
            placeholder={mode === 'edit' ? '어떻게 고칠까요? 예: 시간과 장소를 크게, 문장은 두 줄로 (비워 두면 읽기 쉽게 다듬습니다)' : '새 슬라이드에 넣을 내용. 예: 준비물 안내 — 도시락, 돗자리, 물'}
            value={prompt} onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void send(prompt); } }} />
          <div className="ai-actions">
            <button type="button" className="primary" disabled={busy || (mode === 'insert' && !prompt.trim())} onClick={() => void send(prompt)}>{busy ? '생각하는 중…' : mode === 'edit' ? (history.length ? '이어서 고치기' : '고치기') : '새 슬라이드 만들기'}</button>
            {busy && <button type="button" onClick={() => { asked.current++; setBusy(false); }}>그만</button>}
            {!!history.length && !busy && <button type="button" onClick={() => { setHistory([]); setResult(null); }}>대화 지우기</button>}
          </div>
          {error && <div className="warn">{error}</div>}
          {preview && result && theme && (
            <div className="ai-result">
              <span className="muted small">{result.mode === 'edit' ? '고친 모습 (아직 적용 안 됨)' : '새 슬라이드 (아직 넣지 않음)'}</span>
              <div className="ai-preview"><SlideCanvas slide={preview} theme={theme} background={p ? resolveBackground(preview, p) : null} /></div>
              {preview.notes && <p className="ai-notes muted small">노트: {preview.notes}</p>}
              <div className="ai-actions">
                <button type="button" className="primary" disabled={!ed.canEdit} onClick={apply}>{result.mode === 'edit' ? '적용' : '뒤에 넣기'}</button>
                <button type="button" onClick={() => setResult(null)}>버리기</button>
              </div>
            </div>
          )}
          {notice && <p className="muted small" role="status">{notice}</p>}
          <p className="muted small">AI는 슬라이드의 글만 고칩니다. 그림 · 도형 · 배경 · 애니메이션은 그대로이고, 사실 · 숫자 · 성경 구절은 바꾸지 말라고 요청합니다. 그래도 적용하기 전에 확인하세요.</p>
        </div>
      )}
      {p && <NotesFill ed={ed} />}
    </div>
  );
}

/** ✨ 발표자 노트 채우기: notes for the slides that have none (or all, when asked), as one undo step. */
function NotesFill({ ed }: { ed: Ed }) {
  const p = ed.p!;
  // The presentation as it is when the answer comes back (it may have been edited meanwhile).
  const latest = useRef(p);
  latest.current = p;
  const [length, setLength] = useState<NotesLength>('normal');
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const targets = slidesNeedingNotes(p, overwrite);
  const run = async () => {
    if (p.protected) return setMsg('보호된 자료입니다. 자료 보호를 해제한 뒤 쓸 수 있습니다.');
    if (!targets.length) return;
    setBusy(true);
    setMsg(null);
    try {
      const { notes } = await ai.notes(notesRequest(p, targets, length));
      const cur = latest.current;
      if (cur.id !== p.id) return;
      const { slides, filled } = fillNotes(cur.slides, notes, overwrite);
      if (filled) ed.dispatch({ type: 'presentation/update', id: cur.id, patch: { slides } });
      setMsg(filled ? `노트 ${filled}장을 채웠습니다. 되돌리려면 실행 취소(Ctrl+Z)를 누르세요.` : 'AI가 노트를 쓰지 못했습니다. 다시 해 보세요.');
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="ai-notes-fill">
      <h3>✨ 발표자 노트 채우기</h3>
      <p className="muted small">슬라이드마다 발표할 때 할 말을 노트에 써 줍니다. 찬양(가사) 자료는 건너뜁니다.</p>
      <label className="bs-opt"><span>길이</span>
        <select value={length} onChange={(e) => setLength(e.target.value as NotesLength)}>
          {(Object.keys(NOTES_LENGTH_LABEL) as NotesLength[]).map((k) => <option key={k} value={k}>{NOTES_LENGTH_LABEL[k]}</option>)}
        </select>
      </label>
      <label className="ai-check"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} /> 이미 쓴 노트도 다시 쓰기</label>
      <button type="button" disabled={busy || !targets.length} onClick={() => void run()}>{busy ? '쓰는 중…' : targets.length ? `노트 채우기 (${targets.length}장)` : '채울 슬라이드가 없습니다'}</button>
      {msg && <p className="muted small" role="status">{msg}</p>}
    </section>
  );
}
