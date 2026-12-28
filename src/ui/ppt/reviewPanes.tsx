// Review › Proofing › Spelling pane and Review › Language (DeckCraft review.spellingChange,
// review.replaceWord, format.language / languageAll).
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Presentation, Slide } from '../../domain/types';
import { acceptAllPatch, acceptPatch, compare, type Revision } from '../../domain/compare';
import { importPptx } from '../../domain/io/pptxImport';
import { parseOdp, odpSlideText as odpText } from '../../domain/io/odp';
import { importPpt } from '../../domain/io/pptImport';
import { LEGACY_POWERPOINT_FILE } from '../importFiles';
import { addToDictionary, changeWord, dictionaryReady, ensureDictionary, ignoreKey, isMisspelled, misspellings, suggestionsFor, userDictionary, type SpellWord } from '../../domain/spelling';
import { thesaurus } from '../../engine';
import { Check, Dialog, Field } from './dialogs';
import type { Ed } from './editor';

const keyOf = (h: SpellWord) => `${h.slideId}|${h.field}|${h.elementId ?? ''}|${h.cell?.join(',') ?? ''}|${h.start}`;

export function SpellingPane({ ed }: { ed: Ed }) {
  const p = ed.p;
  const [ignoreAll, setIgnoreAll] = useState<Set<string>>(() => userDictionary());
  const [ignoreOnce, setIgnoreOnce] = useState<Set<string>>(new Set());
  const [pick, setPick] = useState(0);
  // Review › Proofing's "반복되는 단어 표시" (PowerPoint's proofing option; DeckCraft always flags them).
  const [repeats, setRepeats] = useState(() => { try { return localStorage.getItem('fc.spellRepeats') !== '0'; } catch { return true; } });
  const toggleRepeats = (on: boolean) => { setRepeats(on); try { localStorage.setItem('fc.spellRepeats', on ? '1' : '0'); } catch { /* storage unavailable */ } };
  // The English dictionary loads once (fetched from public/dict into the engine); Korean rules need none.
  const [dict, setDict] = useState<'loading' | 'ok' | 'failed'>(() => (dictionaryReady() ? 'ok' : 'loading'));
  useEffect(() => {
    let live = true;
    if (dict === 'loading') void ensureDictionary().then((ok) => { if (live) setDict(ok ? 'ok' : 'failed'); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const hits = useMemo(() => (p && dict !== 'loading' ? misspellings(p, (w, lang) => isMisspelled(w, lang), ignoreAll, { repeated: repeats }).filter((h) => !ignoreOnce.has(keyOf(h))) : []), [p, dict, ignoreAll, ignoreOnce, repeats]);
  const cur = hits[0];
  const suggestions = useMemo(() => (cur ? suggestionsFor(cur).slice(0, 8) : []), [cur?.word, cur?.lang, cur?.kind]);
  useEffect(() => { setPick(0); }, [cur?.word, cur?.start, cur?.slideId]);
  // Show where the word is: its slide, and its text box selected.
  useEffect(() => {
    if (!cur) return;
    ed.cmd.setSlideId(cur.slideId);
    if (cur.elementId) setTimeout(() => ed.setSel([cur.elementId!]), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur?.slideId, cur?.elementId, cur?.start]);
  const repeat = cur?.kind === 'repeat';
  const to = repeat ? '' : suggestions[pick];
  const synonyms = useMemo(() => (to ? thesaurus(to).flatMap((g) => g.synonyms).slice(0, 6) : []), [to]);
  const change = (all: boolean) => { if (p && cur && (to || repeat)) ed.updatePres({ slides: changeWord(p.slides, cur, to ?? '', all) }); };
  return (
    <div className="spell-pane">
      <div className="task-head"><span>맞춤법 검사</span><button type="button" className="task-x" onClick={() => ed.setPane(null)}>✕</button></div>
      {dict === 'loading' ? (
        <p className="dlg-note spell-loading">맞춤법 사전을 불러오는 중…</p>
      ) : !cur ? (
        <p className="spell-done">✔ 맞춤법 검사를 마쳤습니다. 틀린 단어가 없습니다.</p>
      ) : (
        <>
          <div className="spell-word"><small>{repeat ? '반복되는 단어' : cur.kind === 'ko' ? '맞춤법이 틀린 말' : '사전에 없는 단어'}</small><b>{repeat ? `${cur.shown} ${cur.shown}` : cur.word}</b><small>{({ title: '제목', text: '본문', subtext: '둘째 줄', notes: '슬라이드 노트', el: '텍스트 상자', cell: '표' } as const)[cur.field]} · 슬라이드 {(p?.slides.findIndex((x) => x.id === cur.slideId) ?? 0) + 1}</small></div>
          <div className="spell-row">
            <button type="button" onClick={() => setIgnoreOnce(new Set([...ignoreOnce, keyOf(cur)]))}>건너뛰기</button>
            <button type="button" onClick={() => setIgnoreAll(new Set([...ignoreAll, ignoreKey(cur)]))}>모두 건너뛰기</button>
            {!repeat && <button type="button" onClick={() => { addToDictionary(cur.word); setIgnoreAll(new Set([...ignoreAll, cur.word.toLowerCase()])); }}>사전에 추가</button>}
          </div>
          {repeat ? (
            <div className="spell-row">
              <button type="button" className="primary" disabled={!ed.canEdit} onClick={() => change(false)}>삭제</button>
              <button type="button" disabled={!ed.canEdit} onClick={() => change(true)}>모두 삭제</button>
            </div>
          ) : <>
          <div className="dlg-list spell-suggestions">
            {suggestions.length ? suggestions.map((sg, i) => <button key={sg} type="button" className={pick === i ? 'on' : ''} onClick={() => setPick(i)} onDoubleClick={() => change(false)}>{sg}</button>) : <span className="dlg-note">추천 단어가 없습니다.</span>}
          </div>
          <div className="spell-row">
            <button type="button" className="primary" disabled={!to || !ed.canEdit} onClick={() => change(false)}>변경</button>
            <button type="button" disabled={!to || !ed.canEdit} onClick={() => change(true)}>모두 변경</button>
          </div>
          {synonyms.length > 0 && <div className="spell-syn"><small>“{to}”의 동의어</small>{synonyms.map((w) => <span key={w}>{w}</span>)}</div>}
          </>}
          <p className="dlg-note">남은 단어 {hits.length}개</p>
        </>
      )}
      <label className="rb-check spell-opt"><input type="checkbox" checked={repeats} onChange={(e) => toggleRepeats(e.target.checked)} /> 반복되는 단어 표시</label>
      {dict === 'failed' && <p className="dlg-note">영어 사전을 불러오지 못해 한국어만 검사했습니다.</p>}
    </div>
  );
}

export const LANGUAGES: [string, string][] = [['ko-KR', '한국어'], ['en-US', '영어(미국)'], ['en-GB', '영어(영국)'], ['ja-JP', '일본어'], ['zh-CN', '중국어(간체)'], ['zh-TW', '중국어(번체)'], ['es-ES', '스페인어'], ['fr-FR', '프랑스어'], ['de-DE', '독일어']];

/** The language Up / Down / Home / End moves to in the Language list (null: the key does not move it). */
export function languageStep(current: string, key: string, tags: string[] = LANGUAGES.map(([v]) => v)): string | null {
  const at = tags.indexOf(current);
  if (key === 'Home') return tags[0];
  if (key === 'End') return tags[tags.length - 1];
  if (key === 'ArrowDown') return tags[at < 0 ? 0 : Math.min(at + 1, tags.length - 1)];
  if (key === 'ArrowUp') return tags[at < 0 ? 0 : Math.max(at - 1, 0)];
  return null;
}

/** Review › Language › Set Proofing Language: for the selected text boxes, or for all text. */
export function LanguageDialog({ ed, onClose }: { ed: Ed; onClose: () => void }) {
  const texty = ed.selEls.filter((e) => e.kind === 'text' || e.kind === 'shape' || e.kind === 'table');
  const first = texty[0];
  const [lang, setLang] = useState(first?.lang ?? ed.slide?.lang ?? 'ko-KR');
  const [noProof, setNoProof] = useState(!!(first?.noProof ?? ed.slide?.noProof));
  const [all, setAll] = useState(!texty.length);
  // A language the list does not name (one from an imported file) is still shown, as its tag, so it stays visible and selected.
  const [extra] = useState(() => (LANGUAGES.some(([v]) => v === lang) ? null : lang));
  const rows: [string, string][] = extra ? [...LANGUAGES, [extra, extra]] : LANGUAGES;
  // The list shows the current language when the dialog opens (once: the wheel may then scroll it away).
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' }); }, []);
  const ok = () => {
    const p = ed.p;
    if (!p) return;
    const patch = { lang, noProof: noProof || undefined };
    if (all) ed.updatePres({ slides: p.slides.map((s) => ({ ...s, ...patch, elements: s.elements?.map((e) => (e.kind === 'text' || e.kind === 'shape' || e.kind === 'table' ? { ...e, ...patch } : e)) })) });
    else ed.setElements((els) => els.map((e) => (texty.some((t) => t.id === e.id) ? { ...e, ...patch } : e)));
    onClose();
  };
  return (
    <Dialog title="언어" onClose={onClose} onOk={ok} okDisabled={!ed.canEdit}>
      <div className="dlg-field">
        <span id="lang-list-label">선택한 텍스트를 다음 언어로 표시</span>
        {/* A list, as in PowerPoint (DeckCraft 689277e4): the chosen language is highlighted and announced as selected. */}
        <div ref={list} className="dlg-list lang-list" role="listbox" aria-labelledby="lang-list-label" tabIndex={0}
          aria-activedescendant={`lang-opt-${lang}`}
          onKeyDown={(e) => {
            const next = languageStep(lang, e.key, rows.map(([v]) => v));
            if (!next) return;
            e.preventDefault();
            setLang(next);
            e.currentTarget.querySelector(`#lang-opt-${next}`)?.scrollIntoView?.({ block: 'nearest' });
          }}>
          {rows.map(([v, l]) => (
            <button key={v} id={`lang-opt-${v}`} type="button" role="option" aria-selected={lang === v} tabIndex={-1}
              className={lang === v ? 'on' : ''} onClick={() => setLang(v)}>{l}</button>
          ))}
        </div>
      </div>
      <Check label="맞춤법 또는 문법 검사 안 함" checked={noProof} onChange={setNoProof} />
      <Check label="모든 텍스트에 적용 (프레젠테이션 전체)" checked={all} onChange={setAll} />
    </Dialog>
  );
}

// ── Review › Compare ────────────────────────────────────────────────────────────────────────────
// The file being compared and the revisions rejected so far: shared by the ribbon (모두 적용,
// 검토 끝내기 — as on DeckCraft's Review tab) and the Revisions pane.
let compareState: { target: Presentation; rejected: Set<string> } | null = null;
const compareListeners = new Set<() => void>();
const setCompare = (next: typeof compareState) => { compareState = next; compareListeners.forEach((f) => f()); };
export const useCompare = () => useSyncExternalStore((f) => { compareListeners.add(f); return () => { compareListeners.delete(f); }; }, () => compareState);

/** The revisions still waiting (not rejected). */
export function pendingRevisions(p: Presentation | null): Revision[] {
  return p && compareState ? compare(p, compareState.target).filter((r) => !compareState!.rejected.has(r.id)) : [];
}
/** Accept every waiting revision (DeckCraft review.accept {all}: the deck's last slide is never deleted). */
export function acceptAllRevisions(ed: Ed) {
  if (ed.p) ed.updatePres(acceptAllPatch(ed.p, pendingRevisions(ed.p)));
}
export function rejectRevisions(ids: string[]) {
  if (compareState) setCompare({ ...compareState, rejected: new Set([...compareState.rejected, ...ids]) });
}
export function endCompare(ed: Ed) {
  setCompare(null);
  if (ed.pane === 'revisions') ed.setPane(null);
}

/** Review › Compare: choose the other version (a presentation in the library, or a .pptx / .ppt file). */
export function CompareDialog({ ed, onClose }: { ed: Ed; onClose: () => void }) {
  const others = ed.state.library.presentations.filter((x) => x.id !== ed.p?.id);
  const [pick, setPick] = useState(others[0]?.id ?? '');
  const file = useRef<HTMLInputElement>(null);
  const start = (other: Presentation) => { setCompare({ target: other, rejected: new Set() }); ed.setPane('revisions'); onClose(); };
  const fromFile = async (f: File | undefined) => {
    if (!f || !ed.p) return;
    // .pptx (and its variants) through the PPTX reader; legacy .ppt through the native binary reader.
    const imported = /\.odp$/i.test(f.name)
      ? (await parseOdp(f, { storeImage: () => '' }).catch(() => ({ slides: [] as Slide[] }))).slides.map((s) => odpText(s))
      : LEGACY_POWERPOINT_FILE.test(f.name)
      ? (await importPpt(new Uint8Array(await f.arrayBuffer()), f.name, { group: 'Slide', newId: (k) => `${k}-cmp`, store: async () => '' }).catch(() => ({ slides: [] }))).slides.map((s) => ({ title: s.title ?? '', text: s.text ?? '', notes: s.notes ?? '' }))
      : await (async () => {
        // A password-protected .pptx asks for its password first.
        try { return await importPptx(new Blob([(await (await import('../unlockPowerPoint')).unlockPowerPoint(f, f.name)) as BlobPart])).catch(() => []); }
        catch (e) { ed.cmd.notify((e as Error).message); return null; }
      })();
    if (!imported) return;
    if (!imported.length) return ed.cmd.notify('이 파일에서 슬라이드를 읽지 못했습니다');
    // A file brings text only: compared slide by slide by position (title, body, notes).
    start({ ...ed.p, id: '__file', title: f.name, slides: imported.map((s, i) => ({ ...(ed.p!.slides[i] ?? { id: `file-${i}`, group: 'Slide' }), id: ed.p!.slides[i]?.id ?? `file-${i}`, title: s.title, text: s.text, notes: s.notes })) as Slide[] });
  };
  return (
    <Dialog title="비교 — 이 프레젠테이션과 비교할 파일" onClose={onClose} onOk={() => { const o = others.find((x) => x.id === pick); if (o) start(o); }} okLabel="비교" okDisabled={!pick}>
      <Field label="라이브러리의 프레젠테이션"><select value={pick} onChange={(e) => setPick(e.target.value)}>{others.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></Field>
      <div className="dlg-row"><button type="button" onClick={() => file.current?.click()}>PowerPoint · OpenDocument 파일(.pptx · .ppt · .odp)에서…</button><span className="dlg-note">파일은 텍스트(제목 · 본문 · 노트)를 비교합니다.</span></div>
      <input ref={file} type="file" accept=".pptx,.pptm,.ppsx,.potx,.ppt,.pps,.odp" hidden onChange={(e) => { void fromFile(e.target.files?.[0]); e.target.value = ''; }} />
    </Dialog>
  );
}

/** The Revisions pane: each change in the other version, to accept or reject. */
export function RevisionsPane({ ed }: { ed: Ed }) {
  const p = ed.p;
  const cmp = useCompare();
  const other = cmp?.target ?? null;
  const revs = useMemo(() => pendingRevisions(p), [p, cmp]);
  const go = (r: Revision) => { const id = 'slideId' in r ? r.slideId : r.after; if (id) ed.cmd.setSlideId(id); };
  return (
    <div className="spell-pane">
      <div className="task-head"><span>수정 내용{other ? ` — ${other.title}` : ''}</span><button type="button" className="task-x" onClick={() => endCompare(ed)}>✕</button></div>
      {!other ? <p className="dlg-note">검토 › 비교로 비교할 파일을 고르세요.</p> : !revs.length ? (
        <>
          <p className="spell-done">✔ 남은 수정 내용이 없습니다.</p>
          <div className="spell-row"><button type="button" onClick={() => endCompare(ed)}>검토 끝내기</button></div>
        </>
      ) : (
        <>
          <div className="spell-row">
            <button type="button" className="primary" disabled={!ed.canEdit} onClick={() => acceptAllRevisions(ed)}>모두 적용 ({revs.length})</button>
            <button type="button" onClick={() => rejectRevisions(revs.map((r) => r.id))}>모두 거부 ({revs.length})</button>
            <button type="button" onClick={() => endCompare(ed)}>검토 끝내기</button>
          </div>
          <div className="rev-list">
            {revs.map((r) => (
              <div key={r.id} className="rev-row" onClick={() => go(r)}>
                <span className="grow">{r.label}</span>
                <button type="button" title="적용" disabled={!ed.canEdit} onClick={(e) => { e.stopPropagation(); if (p) ed.updatePres(acceptPatch(p, r)); }}>✓</button>
                <button type="button" title="거부" onClick={(e) => { e.stopPropagation(); rejectRevisions([r.id]); }}>✕</button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
