import { useEffect, useRef, useState } from 'react';
import type { Presentation } from '../domain/types';
import { ai, DEFAULT_ASSIST_OPTIONS, type AiSlides, type AssistOptions } from '../domain/ai';
import { buildMaterial, readSourceFile, sourceImages, SOURCE_ACCEPT, SOURCE_FILE, type SourceText } from '../domain/io/sourceText';
import { uid } from '../domain/lyrics';
import { AutoTextarea } from './AutoTextarea';

interface Props {
  onClose: () => void;
  onCreate: (p: Presentation) => void;
}

const EXAMPLES = [
  '이번 주 광고: 다음 주 야외예배 (공원, 11시), 성경공부 신청 마감 금요일 — 광고 슬라이드로 만들어줘',
  'Make 4 slides introducing our church picnic on June 7 at Riverside Park, 1–4pm, bring a side dish',
  'Turn this sermon outline into slides: 1. 은혜란 무엇인가 2. 은혜를 받은 자의 삶 3. 은혜를 나누는 공동체',
  'Welcome slides for first-time visitors in Korean and English',
];

const TONES: [AssistOptions['tone'], string][] = [['', '알아서'], ['formal', '격식 (~합니다)'], ['friendly', '친근 (~해요)'], ['concise', '개조식']];
const DENSITIES: [AssistOptions['density'], string][] = [['light', '간결하게'], ['normal', '보통'], ['dense', '자세히']];
const LANGUAGES: [AssistOptions['language'], string][] = [['auto', '요청한 언어'], ['ko', '한국어'], ['en', 'English'], ['ko_en', '한국어 + 영어 줄']];
const NOTES: [AssistOptions['notes'], string][] = [['none', '없음'], ['short', '짧게'], ['normal', '보통']];

/** AI assistant: describe what you need, paste text or attach your own files, and get a ready presentation. */
export function AiModal({ onClose, onCreate }: Props) {
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AiSlides | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<{ model: string; configured: boolean } | null | undefined>(undefined);
  const [options, setOptions] = useState<AssistOptions>(DEFAULT_ASSIST_OPTIONS);
  const [sources, setSources] = useState<SourceText[]>([]);
  const [reading, setReading] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ai.status().then(setStatus);
  }, []);

  const set = <K extends keyof AssistOptions>(k: K, v: AssistOptions[K]) => setOptions((o) => ({ ...o, [k]: v }));
  const { material, cut } = buildMaterial(sources);
  const images = sourceImages(sources);
  const canRun = !!prompt.trim() || !!material || !!images.length;

  const attach = async (files: File[]) => {
    setError(null);
    const wanted = files.filter((f) => SOURCE_FILE.test(f.name));
    if (wanted.length < files.length) setError('읽을 수 있는 파일: Word(.docx) · 한글(.hwpx) · PowerPoint(.pptx) · 엑셀(.xlsx) · PDF · 텍스트(.txt .md .csv) · 사진(.jpg .png .webp)');
    for (const f of wanted) {
      setReading((n) => n + 1);
      try {
        const s = await readSourceFile(f);
        setSources((list) => [...list.filter((x) => x.name !== s.name), s]);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setReading((n) => n - 1);
      }
    }
  };

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await ai.assist({ prompt, options, material: material || undefined, images: images.length ? images : undefined }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const create = () => {
    if (!result) return;
    onCreate({
      id: uid('p'),
      title: result.title || 'AI slides',
      folder: 'AI',
      themeId: result.slides.some((s) => s.title) ? 'theme_info' : 'theme_classic',
      slides: result.slides.map((s) => ({ id: uid('s'), group: s.group, text: s.text, title: s.title || undefined, subtext: s.subtext || undefined, notes: s.notes?.trim() || undefined })),
    });
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wide" role="dialog" aria-label="AI assistant"
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
        onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); void attach(Array.from(e.dataTransfer.files)); }}>
        <header className="modal-head">
          <h2>✨ AI assistant</h2>
          <span className="muted small">{status === null ? 'Server offline — run npm run dev / npm start' : status ? `Gemini · OpenRouter (${status.model} 외)` : ''}</span>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </header>
        <div className="editor-body">
          <div className="editor-col">
            <AutoTextarea className="lyrics-input" style={{ minHeight: '26vh' }} placeholder="Describe the slides you need, or paste text to turn into slides… (파일을 끌어다 놓아도 됩니다)" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
            <div className="ai-options">
              <label>장수<select value={options.count} onChange={(e) => set('count', Number(e.target.value))}>
                <option value={0}>알아서</option>
                {[3, 4, 5, 6, 8, 10, 12, 15, 20].map((n) => <option key={n} value={n}>{n}장</option>)}
              </select></label>
              <label>말투<select value={options.tone} onChange={(e) => set('tone', e.target.value as AssistOptions['tone'])}>{TONES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <label>글 양<select value={options.density} onChange={(e) => set('density', e.target.value as AssistOptions['density'])}>{DENSITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <label>언어<select value={options.language} onChange={(e) => set('language', e.target.value as AssistOptions['language'])}>{LANGUAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <label>발표자 노트<select value={options.notes} onChange={(e) => set('notes', e.target.value as AssistOptions['notes'])}>{NOTES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            </div>
            <div className="ai-sources">
              <button type="button" onClick={() => fileRef.current?.click()} title="설교 원고 · 광고 문서 · 옛 PPT · PDF · 사진의 글로 슬라이드를 만듭니다">📎 내 자료 넣기</button>
              <span className="muted small">한글(.hwpx) · Word · PowerPoint · 엑셀 · PDF · 텍스트 · 사진</span>
              <input ref={fileRef} type="file" hidden multiple accept={SOURCE_ACCEPT} onChange={(e) => { void attach(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
              {reading > 0 && <span className="muted small">읽는 중…</span>}
              {!!sources.length && (
                <ul className="ai-source-list">
                  {sources.map((s) => (
                    <li key={s.name}>
                      <span>{s.name}</span>
                      <span className="muted small">{s.text ? `${s.text.length.toLocaleString()}자` : ''}{s.images.length ? `${s.text ? ' · ' : ''}그림 ${s.images.length}장` : ''}{s.warnings.length ? ` · ${s.warnings.join(' ')}` : ''}</span>
                      <button type="button" className="icon-btn" aria-label={`${s.name} 빼기`} onClick={() => setSources((list) => list.filter((x) => x !== s))}>✕</button>
                    </li>
                  ))}
                </ul>
              )}
              {cut && <p className="hint">자료가 길어 앞의 5만 자만 AI에게 보냅니다.</p>}
              {sourceImages(sources).length < sources.reduce((n, s) => n + s.images.length, 0) && <p className="hint">그림은 8장까지만 AI에게 보냅니다.</p>}
              {!!sources.length && <p className="hint">파일은 저장되지 않고, 글만 AI에게 자료로 보냅니다. 슬라이드의 사실 · 숫자는 자료에 있는 것만 쓰라고 요청합니다.</p>}
            </div>
            <div className="stack">
              {EXAMPLES.map((ex) => <button key={ex} className="example" onClick={() => setPrompt(ex)}>{ex}</button>)}
            </div>
            <p className="hint">Also in LightCast: ✨ Translate on any presentation (adds English lines), ✨ AI로 고치기 on any slide (도구 탭 or right-click), and AI reading of 콘티 PDFs and 카톡 공지 in the 주일예배 builder.</p>
            {error && <div className="warn">{error}</div>}
          </div>
          <div className="editor-col preview-col">
            <strong>{result ? `${result.title} · ${result.slides.length} slides` : 'Preview'}</strong>
            <ol className="preview-list">
              {result?.slides.map((s, i) => (
                <li key={i}>
                  <span className="muted small">{s.group}{s.title ? ` · ${s.title}` : ''}</span>
                  <div className="pre">{s.text}</div>
                  {s.subtext && <div className="pre muted small">{s.subtext}</div>}
                  {s.notes?.trim() && <div className="pre muted small">📝 {s.notes}</div>}
                </li>
              ))}
            </ol>
          </div>
        </div>
        <footer className="modal-foot">
          <button onClick={onClose}>Close</button>
          <button disabled={!canRun || busy || reading > 0} onClick={run}>{busy ? 'Thinking…' : result ? 'Regenerate' : 'Generate'}</button>
          <button className="primary" disabled={!result} onClick={create}>Add to library</button>
        </footer>
      </div>
    </div>
  );
}
