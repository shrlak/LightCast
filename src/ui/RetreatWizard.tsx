import { useEffect, useRef, useState, type Dispatch } from 'react';
import type { Action, AppState } from '../domain/reducer';
import type { Presentation, Slide } from '../domain/types';
import {
  BLOCK_LABELS, buildMeeting, defaultRetreat, lyricSlides, meetingFileName, meetingPlaylistName, meetingSermon, newBlock, uniqueFileNames, withMeetingSermon,
  type BlockKind, type Meeting, type RetreatBlock, type RetreatDraft,
} from '../domain/retreat';
import { findSong, titleKey } from '../domain/sunday/songs';
import { draftFromConti } from '../domain/retreatConti';
import { fitRetreatLyrics, onlineParagraphs, type OnlineLyrics } from '../domain/retreatLyricsFit';
import { searchSongLyrics } from '../domain/sunday/songLookup';
import { buildSundayMeeting, isSundayStyle } from '../domain/retreatSunday';
import { loadServiceTemplates } from '../domain/templates/serviceTemplates';
import { withSharedSongs } from '../domain/online';
import { shareLibrarySongs, shareMessage } from '../domain/sunday/librarySync';
import { DEFAULT_CONFESSION_SONG } from '../domain/defaults';
import { readConti as readContiFiles } from '../domain/retreatContiRead';
import { parseRefs, formatRef } from '../domain/bible/refs';
import { buildScripture, loadScriptureChunks } from '../domain/bible/slides';
import { renderPdf, blobToBase64 } from '../domain/io/pdf';
import { exportPptx } from '../domain/io/pptxExport';
import { putMedia } from '../domain/media';
import { uid } from '../domain/lyrics';
import { ai } from '../domain/ai';
import { defaultRetreatLook, withTheme } from '../domain/motion';
import { RetreatLookEditor } from './RetreatLookEditor';
import { koreanPassage, RETREAT_SUBTITLE } from '../domain/retreatSlides';
import { loadTranslations } from './BibleModal';
import { AutoTextarea } from './AutoTextarea';

interface Props {
  state: AppState;
  dispatch: Dispatch<Action>;
  onClose: () => void;
  notify: (msg: string) => void;
  /** Songs went into the shared 찬양 라이브러리 (it is read again). */
  onSongsShared?: () => void;
}

const KEY = 'freecast.retreatDraft';
const STEPS = ['수련회 정보·콘티', '집회 순서', '생성'] as const;

function nextFriday(): string {
  const d = new Date();
  d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function load(): RetreatDraft {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (saved?.meetings) return saved;
  } catch {
    // fall through
  }
  return defaultRetreat(nextFriday());
}

/** 수련회 builder: one playlist (and PPTX) per meeting, built from an ordered list of blocks. */
export function RetreatWizard({ state, dispatch, onClose, notify, onSongsShared }: Props) {
  const [step, setStep] = useState(0);
  const [d, setD] = useState<RetreatDraft>(() => {
    const saved = load();
    const look = saved.look ?? state.library.retreat ?? defaultRetreatLook(saved.theme);
    // Drafts from before the retreat-deck photos had the moving background on by default: start them on the photos.
    return saved.pptBackgrounds ? { ...saved, look } : { ...saved, look: { ...look, enabled: false }, pptBackgrounds: true };
  });
  const look = d.look ?? defaultRetreatLook(d.theme);
  const [busy, setBusy] = useState<string | null>(null);
  const [readSongs, setReadSongs] = useState<{ title: string; lyrics: string }[]>([]);
  const pdfRef = useRef<HTMLInputElement>(null);
  const translations = loadTranslations();
  const lib = state.library.presentations;
  const builtNames = new Set(state.library.playlists.filter((p) => p.retreat).map((p) => p.name));

  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(d)), 300);
    return () => clearTimeout(t);
  }, [d]);

  const set = (patch: Partial<RetreatDraft>) => setD((x) => ({ ...x, ...patch }));
  const setMeeting = (id: string, patch: Partial<Meeting>) => setD((x) => ({ ...x, meetings: x.meetings.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
  // 설교 말씀 · 설교 제목 of each 수련회 PPT, right on the meeting: a meeting without them gets them after 찬양.
  const setSermon = (id: string, patch: Parameters<typeof withMeetingSermon>[1]) =>
    setD((x) => ({ ...x, meetings: x.meetings.map((m) => (m.id === id ? withMeetingSermon(m, patch) : m)) }));
  const sermonFields = (m: Meeting) => {
    const s = meetingSermon(m);
    const read = parseRefs(s.refs).refs;
    return (
      <div className="retreat-sermon row gap-xs wrap" onClick={(e) => e.stopPropagation()}>
        <label className="stack small grow">설교 말씀
          <input placeholder="예: 마태복음 14:13-21" value={s.refs} onChange={(e) => setSermon(m.id, { refs: e.target.value })} />
        </label>
        <label className="stack small grow">설교 제목
          <input placeholder="예: Go Beyond Your Limits" value={s.title} onChange={(e) => setSermon(m.id, { title: e.target.value })} />
        </label>
        <label className="stack small">설교자
          <input value={s.preacher} onChange={(e) => setSermon(m.id, { preacher: e.target.value })} />
        </label>
        {s.refs.trim() && <span className="muted small full-row">{read.length ? read.map((r) => koreanPassage(r)).join(', ') : '본문을 읽지 못했습니다 — 예: 마태복음 14:13-21'}</span>}
      </div>
    );
  };
  const setBlock = (m: Meeting, id: string, patch: Partial<RetreatBlock>) =>
    setMeeting(m.id, { blocks: m.blocks.map((b) => (b.id === id ? ({ ...b, ...patch } as RetreatBlock) : b)) });
  const moveBlock = (m: Meeting, i: number, dir: number) => {
    const j = i + dir;
    if (j < 0 || j >= m.blocks.length) return;
    const next = [...m.blocks];
    [next[i], next[j]] = [next[j], next[i]];
    setMeeting(m.id, { blocks: next });
  };

  /** Lyrics for a title: songs read from the 콘티 first, then the library. */
  const songFor = (title: string) => {
    const read = readSongs.find((s) => titleKey(s.title) === titleKey(title));
    if (read) return { title, text: read.lyrics };
    const linked = findSong(lib, title);
    return linked ? { title, text: '', presentationId: linked.id } : { title, text: '' };
  };

  /** Online lyrics for a title, as paragraphs of lines (none when the search cannot help). */
  const searchLines = async (title: string): Promise<OnlineLyrics[]> =>
    (await searchSongLyrics(title)).map((o) => ({ title: o.title, host: o.host, paragraphs: onlineParagraphs(o.sections, o.order) }));

  /** Every song's line breaks: from the internet when a page prints the same words, else the library song as it is. */
  const fitLyrics = (draft: RetreatDraft) => fitRetreatLyrics(draft, lib, searchLines, (n, total) => setBusy(`가사 줄 맞춤을 인터넷에서 찾는 중… ${n}/${total}`));
  const fitSummary = (f: { online: number; library: number }) => `줄 맞춤: 인터넷 ${f.online}곡 · 라이브러리 ${f.library}곡`;

  /** 가사 줄 맞춤 다시: the same lookup for the songs as they are now. */
  const refit = async () => {
    try {
      const f = await fitLyrics(d);
      setD(f.draft);
      setReadSongs(f.draft.meetings.flatMap((m) => m.blocks.flatMap((b) => (b.kind === 'worship' ? b.songs.filter((s) => s.text).map((s) => ({ title: s.title, lyrics: s.text })) : []))));
      notify(`${fitSummary(f)} — 수련회 PPT 모두 만들기로 다시 만드세요`);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  /**
   * 콘티 PDF → the whole retreat: every meeting with its date, songs (lyrics from the sheets) and sermon,
   * then every meeting's PPT made at once.
   */
  const readConti = async (files: FileList | null) => {
    if (!files?.length) return;
    try {
      const r = await readContiFiles(Array.from(files), lib, { render: renderPdf, toBase64: blobToBase64, plan: ai.retreatPlan, lyrics: ai.retreatLyrics }, setBusy);
      const filled = d.meetings.some((m) => m.blocks.some((b) => b.kind === 'worship' && b.songs.length));
      if (filled && !confirm(`콘티에서 집회 ${r.plan.meetings.length}개를 읽었습니다. 지금 작성된 집회 순서를 콘티 내용으로 바꿀까요?`)) return;
      const fitted = await fitLyrics(draftFromConti(d, r.plan, r.song, nextFriday()));
      const next = fitted.draft;
      const read = { ...next, look: withTheme(look, next.theme) };
      setD(read);
      setReadSongs(read.meetings.flatMap((m) => m.blocks.flatMap((b) => (b.kind === 'worship' ? b.songs.filter((s) => s.text).map((s) => ({ title: s.title, lyrics: s.text })) : []))));
      const parts = [`콘티: 집회 ${read.meetings.length}개 · 악보에서 가사 ${r.fromSheets}곡`];
      if (r.fromLibrary) parts.push(`찬양 라이브러리 ${r.fromLibrary}곡`);
      parts.push(fitSummary(fitted));
      if (r.missing.length) parts.push(`가사 없음: ${r.missing.join(', ')}`);
      if (r.failed.length) parts.push(`못 읽은 악보: ${r.failed.join(' / ')}`);
      notify(parts.join(' · '));
      setStep(2);
      await buildAll(read, false);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(null);
      if (pdfRef.current) pdfRef.current.value = '';
    }
  };

  const setPoster = async (m: Meeting, file: File | undefined) => {
    if (!file) return;
    const id = uid('m');
    await putMedia(id, file);
    dispatch({ type: 'media/add', media: { id, name: file.name, type: 'image' } });
    setMeeting(m.id, { posterMediaId: id });
  };

  /** One meeting's playlist and decks (and its .pptx). Throws; `buildOne` / `buildAll` report. */
  const make = async (draft: RetreatDraft, m: Meeting, pptx: boolean, fileName = meetingFileName(m)) => {
    const picked = draft.translations.map((id) => translations.find((t) => t.id === id)).filter(Boolean) as typeof translations;
    const scripture = new Map<string, Slide[]>();
    for (const b of m.blocks) {
      if (b.kind !== 'scripture') continue;
      const { refs } = parseRefs(b.refs);
      if (refs.length && picked.length) scripture.set(b.id, await buildScripture(refs, { translations: picked, versesPerSlide: 1 }));
    }
    const built = isSundayStyle(m) ? await makeSunday(m, picked) : buildMeeting(state.library, { ...draft, look: draft.look ?? look }, m, scripture);
    dispatch({ type: 'presentation/createMany', presentations: built.presentations, playlist: built.playlist });
    if (pptx) {
      const merged = { ...state.library, presentations: [...state.library.presentations, ...built.presentations] };
      await exportPptx(merged, { playlist: built.playlist }, fileName);
    }
    return built;
  };

  /** The 주일 예배 as the usual Sunday service: the 주일예배 wizard's church templates and settings. */
  const makeSunday = async (m: Meeting, picked: typeof translations) => {
    const { sunday } = state.library;
    const scriptureBlock = m.blocks.find((b) => b.kind === 'scripture');
    const refs = scriptureBlock?.kind === 'scripture' ? parseRefs(scriptureBlock.refs).refs : [];
    const verses = { translations: picked, versesPerSlide: sunday.versesPerSlide };
    const [templates, chunks, scriptureSlides] = await Promise.all([
      loadServiceTemplates().catch(() => loadServiceTemplates(true)).catch(() => {
        throw new Error(`${m.name}: 교회 주일예배 PPT 템플릿을 불러오지 못했습니다 — 인터넷 연결을 확인하고 다시 만들어 주세요`);
      }),
      refs.length && picked.length ? loadScriptureChunks(refs, verses) : Promise.resolve([]),
      refs.length && picked.length ? buildScripture(refs, verses) : Promise.resolve([]),
    ]);
    const library = { ...state.library, presentations: await withSharedSongs(state.library.presentations, [sunday.confessionSong, DEFAULT_CONFESSION_SONG], sunday.linesPerSlide) };
    return buildSundayMeeting(library, m, { templates, refs, chunks, scriptureSlides });
  };

  /** Keep the retreat's look in the library, so 수련회 배경 can change it later for every deck. */
  const keepLook = (draft: RetreatDraft) => {
    const l = draft.look ?? look;
    if (JSON.stringify(state.library.retreat) !== JSON.stringify(l)) dispatch({ type: 'retreat/look', look: l });
  };

  /** Every song on this computer and the ones the PPTs just made into the church's 찬양 라이브러리, in the background. */
  const shareSongs = (made: Presentation[]) => {
    void shareLibrarySongs([...state.library.presentations, ...made]).then((r) => {
      const m = shareMessage(r);
      if (m) notify(m);
      if (r.saved.length) onSongsShared?.();
    });
  };

  const buildOne = async (m: Meeting, pptx: boolean) => {
    setBusy(`${m.name} 만드는 중…`);
    try {
      keepLook(d);
      const built = await make(d, m, pptx);
      notify(`“${built.playlist.name}” 만들었습니다${built.warnings.length ? ` — ${built.warnings.join('; ')}` : ''}`);
      shareSongs(built.presentations);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  /** Every meeting at once: a playlist each (and with `pptx`, a .pptx each). Nothing made earlier is removed. */
  const buildAll = async (draft: RetreatDraft, pptx: boolean) => {
    keepLook(draft);
    const names = uniqueFileNames(draft.meetings.map(meetingFileName));
    const made: string[] = [];
    const problems: string[] = [];
    const decks: Presentation[] = [];
    for (const [i, m] of draft.meetings.entries()) {
      setBusy(`수련회 PPT 만드는 중… ${i + 1}/${draft.meetings.length} · ${m.name}`);
      try {
        const built = await make(draft, m, pptx, names[i]);
        made.push(m.name);
        decks.push(...built.presentations);
        problems.push(...built.warnings.map((w) => `${m.name}: ${w}`));
      } catch (e) {
        problems.push(`${m.name}: ${(e as Error).message}`);
      }
    }
    setBusy(null);
    notify(`수련회 PPT ${made.length}개를 만들었습니다${pptx ? ' (.pptx 저장)' : ''}${problems.length ? ` — ${problems.join('; ')}` : ''}`);
    shareSongs(decks);
  };

  const blockEditor = (m: Meeting, b: RetreatBlock, i: number) => (
    <div key={b.id} className="card">
      <div className="row gap-xs">
        <strong className="grow">{i + 1}. {BLOCK_LABELS[b.kind]}</strong>
        <button className="mini-btn" onClick={() => moveBlock(m, i, -1)}>↑</button>
        <button className="mini-btn" onClick={() => moveBlock(m, i, 1)}>↓</button>
        <button className="mini-btn" onClick={() => setMeeting(m.id, { blocks: m.blocks.filter((x) => x.id !== b.id) })}>✕</button>
      </div>
      {b.kind === 'worship' && (
        <div className="stack">
          <input placeholder="구분 장 제목 (찬양, 찬양집회…)" value={b.heading} onChange={(e) => setBlock(m, b.id, { heading: e.target.value })} />
          {b.songs.map((song, k) => {
            const linked = song.presentationId ? lib.find((p) => p.id === song.presentationId) : undefined;
            const upd = (patch: Partial<typeof song>) => setBlock(m, b.id, { songs: b.songs.map((x, n) => (n === k ? { ...x, ...patch } : x)) });
            return (
              <div key={k} className="song-card stack">
                <div className="row gap-xs">
                  <span className="song-num">{k + 1}</span>
                  <input className="grow plain strong" value={song.title} onChange={(e) => upd({ title: e.target.value })} onBlur={(e) => !song.text && !song.presentationId && upd(songFor(e.target.value))} />
                  <button className="mini-btn" onClick={() => setBlock(m, b.id, { songs: b.songs.filter((_, n) => n !== k) })}>✕</button>
                </div>
                {linked ? (
                  <span className="ok small">📚 Library: {linked.title} <button className="mini-btn" onClick={() => upd({ presentationId: undefined })}>edit here</button></span>
                ) : (
                  <>
                    <AutoTextarea rows={4} placeholder="가사 (빈 줄 = 다음 슬라이드)" value={song.text} onChange={(e) => upd({ text: e.target.value })} />
                    <span className="muted small">{lyricSlides(song.text, d.linesPerSlide).length}장</span>
                  </>
                )}
              </div>
            );
          })}
          <button onClick={() => setBlock(m, b.id, { songs: [...b.songs, { title: '새 찬양', text: '' }] })}>＋ 곡</button>
        </div>
      )}
      {b.kind === 'scripture' && (
        <>
          <input placeholder="본문 (예: 요15:1-8, 로마서 8장 28-30절)" value={b.refs} onChange={(e) => setBlock(m, b.id, { refs: e.target.value })} />
          <span className="muted small">{parseRefs(b.refs).refs.map((r) => formatRef(r)).join(' · ') || '—'} · one verse per slide</span>
        </>
      )}
      {b.kind === 'sermonTitle' && (
        <div className="row gap-xs">
          <input className="grow" placeholder="설교 제목" value={b.title} onChange={(e) => setBlock(m, b.id, { title: e.target.value })} />
          <input placeholder="설교자" value={b.preacher} onChange={(e) => setBlock(m, b.id, { preacher: e.target.value })} />
        </div>
      )}
      {b.kind === 'prayer' && <input value={b.title} onChange={(e) => setBlock(m, b.id, { title: e.target.value })} />}
      {b.kind === 'announcements' && (
        <>
          <input value={b.heading} onChange={(e) => setBlock(m, b.id, { heading: e.target.value })} />
          <AutoTextarea rows={5} placeholder={'1. <제목>\n내용…\n- 신청: https://…'} value={b.text} onChange={(e) => setBlock(m, b.id, { text: e.target.value })} />
        </>
      )}
    </div>
  );

  return (
    <div className="modal-backdrop">
      <div className="modal wizard" role="dialog" aria-label="수련회 builder">
        <header className="modal-head">
          <h2>⛺ 수련회 · {d.name}</h2>
          <div className="steps-nav">
            {STEPS.map((s, i) => <button key={s} className={i === step ? 'tab active' : 'tab'} onClick={() => setStep(i)}>{i + 1}. {s}</button>)}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="닫기">✕</button>
        </header>
        <div className="wizard-body">
          {busy && <div className="card busy">⏳ {busy}</div>}
          {step === 0 && (
            <div className="stack narrow">
              <label className="stack">수련회 이름<input className="title-input" value={d.name} onChange={(e) => set({ name: e.target.value })} /></label>
              <div className="row gap-s">
                <label className="stack grow">부제<input value={d.subtitle} placeholder={RETREAT_SUBTITLE} onChange={(e) => set({ subtitle: e.target.value })} /></label>
                <label className="stack grow">주제 (theme)<input value={d.theme} placeholder="예: 빛으로 나아가라" onChange={(e) => set({ theme: e.target.value, look: withTheme(look, e.target.value) })} /></label>
              </div>
              <div className="card stack">
                <h3>배경</h3>
                <p className="hint">수련회 슬라이드는 교회 수련회 PPT의 배경 사진을 그대로 씁니다 — 제목은 예배당, 찬양 · 가사 · 말씀 본문은 밤하늘, 설교말씀 · 설교는 성경, 기도 · 축도 · 광고는 각자의 사진. <b>움직이는 배경 사용</b>을 켜면 밤하늘 대신 주제에 맞는 움직이는 배경이 나오고, 만든 뒤에도 <b>수련회 배경</b>에서 바꿀 수 있습니다.</p>
                <RetreatLookEditor look={look} themes={state.library.themes} name={d.name} subtitle={d.subtitle} showTheme={false}
                  onChange={(l) => set({ look: l, theme: l.theme })} />
              </div>
              <div className="card stack">
                <h3>찬양 콘티 (PDF, 여러 파일 가능)</h3>
                <p className="hint">AI가 콘티 전체(표 · 집회별 곡 목록 · 악보)를 읽어 집회마다 날짜 · 곡 · 설교 본문을 채우고, 악보에서 가사를 읽습니다. 줄 그어진 곡은 빠지고, 악보가 없는 곡은 찬양 라이브러리의 곡을 씁니다. 다 읽으면 수련회 PPT를 모두 바로 만듭니다.</p>
                <button className="primary" disabled={!!busy} onClick={() => pdfRef.current?.click()}>콘티 PDF 올리기</button>
                <input ref={pdfRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => readConti(e.target.files)} />
                {readSongs.length > 0 && <span className="muted small">악보에서 읽은 곡: {readSongs.map((s) => s.title).join(', ')}</span>}
              </div>
              <div className="row gap-s wrap">
                <label className="field-inline">한 장에 가사 줄
                  <select value={d.linesPerSlide} onChange={(e) => set({ linesPerSlide: Number(e.target.value) })}>{[2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}</select>
                </label>
                <span>설교말씀 번역본:</span>
                {translations.map((t) => (
                  <button key={t.id} className={d.translations.includes(t.id) ? 'active' : ''}
                    onClick={() => set({ translations: d.translations.includes(t.id) ? d.translations.filter((x) => x !== t.id) : [...d.translations, t.id].slice(-2) })}>{t.name}</button>
                ))}
              </div>
              <p className="hint">콘티의 주일 예배는 <b>주일예배 형태</b>(교회 주일예배 템플릿: Front · 찬양 · 기도 · 성경 말씀 · 설교 · 광고 · Back)로 만들어집니다. 수련회 재생목록은 주일 예배까지 자동 삭제되지 않고, 직접 지울 때만 삭제됩니다.</p>
              <button className="danger" onClick={() => confirm('Start a new retreat? This clears the current draft.') && setD(defaultRetreat(nextFriday()))}>새 수련회 시작</button>
            </div>
          )}
          {step === 1 && (
            <div className="stack">
              {d.meetings.map((m) => (
                <details key={m.id} className="card meeting" open>
                  <summary className="row gap-s">
                    <input className="plain strong" value={m.name} onChange={(e) => setMeeting(m.id, { name: e.target.value })} onClick={(e) => e.stopPropagation()} />
                    <input type="date" value={m.date} onChange={(e) => setMeeting(m.id, { date: e.target.value })} onClick={(e) => e.stopPropagation()} />
                    <label className="small" onClick={(e) => e.stopPropagation()}>설교 포스터 <input type="file" accept="image/*,.wmf,.emf,.svgz" onChange={(e) => setPoster(m, e.target.files?.[0])} /></label>
                    {m.posterMediaId && <span className="ok small">✓ poster</span>}
                    <label className="small" title="교회 주일예배 템플릿(Front · 찬양 · 기도 · 성경 말씀 · 설교 · 광고 · Back)으로 만듭니다" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={isSundayStyle(m)} onChange={(e) => setMeeting(m.id, { style: e.target.checked ? 'sunday' : undefined })} /> 주일예배 형태
                    </label>
                    <button className="mini-btn danger" onClick={(e) => { e.preventDefault(); setD((x) => ({ ...x, meetings: x.meetings.filter((y) => y.id !== m.id) })); }}>집회 삭제</button>
                  </summary>
                  <div className="stack">
                    {sermonFields(m)}
                    {m.blocks.map((b, i) => blockEditor(m, b, i))}
                    <select value="" onChange={(e) => e.target.value && setMeeting(m.id, { blocks: [...m.blocks, newBlock(e.target.value as BlockKind)] })}>
                      <option value="">＋ 순서 추가…</option>
                      {(Object.keys(BLOCK_LABELS) as BlockKind[]).map((k) => <option key={k} value={k}>{BLOCK_LABELS[k]}</option>)}
                    </select>
                  </div>
                </details>
              ))}
              <button onClick={() => setD((x) => ({ ...x, meetings: [...x.meetings, { id: uid('mt'), name: '새 집회', date: x.meetings[x.meetings.length - 1]?.date ?? nextFriday(), blocks: [newBlock('title'), newBlock('worship')] }] }))}>＋ 집회 추가</button>
            </div>
          )}
          {step === 2 && (
            <div className="stack narrow">
              <div className="card stack">
                <h3>수련회 PPT 한 번에 만들기</h3>
                <p className="hint">집회 {d.meetings.length}개의 재생목록과 슬라이드를 한 번에 만듭니다. 콘티를 올리면 자동으로 모두 만들어집니다. 만든 수련회 PPT는 자동으로 지워지지 않습니다 — 지울 때는 직접 삭제해 주세요. 다시 만들면 새로 하나 더 생기고, 예전 것은 그대로 남습니다.</p>
                <div className="row gap-s wrap">
                  <button className="primary" disabled={!!busy || !d.meetings.length} onClick={() => buildAll(d, false)}>수련회 PPT 모두 만들기 ({d.meetings.length}개)</button>
                  <button disabled={!!busy || !d.meetings.length} onClick={() => buildAll(d, true)}>모두 만들고 .pptx 파일도 저장</button>
                </div>
                <p className="hint">가사는 한 문단이 한 슬라이드입니다 (세 줄이든 다섯 줄이든 같은 문단은 같은 슬라이드). 줄 맞춤은 인터넷에서 같은 가사를 찾아 맞추고, 못 찾으면 찬양 라이브러리의 같은 찬양 가사를 그대로 씁니다.</p>
                <div className="row gap-s wrap">
                  <button disabled={!!busy || !d.meetings.length} onClick={refit}>가사 줄 맞춤 다시 찾기</button>
                </div>
              </div>
              {d.meetings.map((m) => (
                <div key={m.id} className="card row gap-s wrap">
                  <strong className="grow">{m.name} <span className="muted small">{m.date} · {isSundayStyle(m) ? '주일예배 형태 (Front → 찬양 → 성경 말씀 → 설교 → 광고 → Back)' : m.blocks.map((b) => BLOCK_LABELS[b.kind]).join(' → ')}</span></strong>
                  {builtNames.has(meetingPlaylistName(m)) && <span className="ok small">✓ 만듦</span>}
                  <div className="retreat-sermon-row">{sermonFields(m)}</div>
                  <button disabled={!!busy} onClick={() => buildOne(m, false)}>재생목록 만들기</button>
                  <button disabled={!!busy} onClick={() => buildOne(m, true)}>+ {meetingFileName(m)}.pptx</button>
                </div>
              ))}
            </div>
          )}
        </div>
        <footer className="modal-foot">
          <span className="muted small grow">작성 내용은 자동으로 저장됩니다</span>
          <button disabled={step === 0} onClick={() => setStep(step - 1)}>이전</button>
          <button className="primary" disabled={step === STEPS.length - 1} onClick={() => setStep(step + 1)}>다음</button>
        </footer>
      </div>
    </div>
  );
}
