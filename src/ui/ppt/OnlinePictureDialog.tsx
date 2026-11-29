// 삽입 › 온라인 그림: free photos (CC0 / public domain, no credit line needed) from Openverse and Wikimedia
// Commons, searched by this computer's LightCast server (server/photos.mjs). A picture is downloaded only
// when chosen, kept like any inserted picture, and put on the slide or behind it as its background.
// After GYEOL's free stock-photo search (lsszz2100/gyeol, MIT).
import { useRef, useState } from 'react';
import { putMedia } from '../../domain/media';
import { uid } from '../../domain/lyrics';
import { CANVAS_H, CANVAS_W } from '../../domain/canvas';
import { Dialog } from './dialogs';
import type { Ed } from './editor';

export interface OnlinePhoto { thumb: string; url: string; w: number; h: number; title: string; source: string; license: string; page: string }

const SUGGESTIONS = ['십자가', '해돋이', '하늘', '산', '바다', '꽃', '촛불', '성경', '숲', '들판'];

/** A box for a picture of w×h on the 4:3 slide: as large as fits in 5/6 of it, centred. */
export function pictureBox(w: number, h: number): { x: number; y: number; w: number; h: number } {
  const maxW = (CANVAS_W * 5) / 6, maxH = (CANVAS_H * 5) / 6;
  const ratio = w > 0 && h > 0 ? w / h : 4 / 3;
  let bw = maxW, bh = maxW / ratio;
  if (bh > maxH) { bh = maxH; bw = maxH * ratio; }
  return { x: Math.round((CANVAS_W - bw) / 2), y: Math.round((CANVAS_H - bh) / 2), w: Math.round(bw), h: Math.round(bh) };
}

export function OnlinePictureDialog({ ed, onClose }: { ed: Ed; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ query: string; english: string; photos: OnlinePhoto[] } | null>(null);
  const [picked, setPicked] = useState<OnlinePhoto | null>(null);
  const [taking, setTaking] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const search = async (text = q) => {
    const query = text.trim();
    if (!query) return;
    setQ(query);
    setBusy(true);
    setError(null);
    setPicked(null);
    try {
      const res = await fetch(`/api/photos/search?q=${encodeURIComponent(query)}`).catch(() => null);
      if (!res) throw new Error('LightCast 서버에 연결할 수 없습니다. 데스크톱 앱(또는 npm start)에서 쓸 수 있습니다.');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `사진을 찾지 못했습니다 (${res.status})`);
      if (data.error) setError(data.error);
      setResult(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  };

  const take = async (as: 'picture' | 'background', photo = picked) => {
    if (!photo) return;
    if (!ed.canEdit) return setError('이 슬라이드는 고칠 수 없습니다 (보호된 자료이거나 PDF 페이지입니다).');
    setTaking(true);
    setError(null);
    try {
      const res = await fetch(`/api/photos/file?url=${encodeURIComponent(photo.url)}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `그림을 받지 못했습니다 (${res.status})`);
      const blob = await res.blob();
      const id = uid('m');
      const name = `${photo.title || result?.english || '온라인 그림'} (${photo.license})`.slice(0, 120);
      await putMedia(id, blob);
      ed.dispatch({ type: 'media/add', media: { id, name, type: 'image' } });
      if (as === 'background') ed.updateSlide({ background: { kind: 'media', mediaId: id, mediaType: 'image', fit: 'cover' } });
      else ed.addElement({ id: uid('el'), kind: 'image', mediaId: id, fit: 'contain', name: '그림', ...pictureBox(photo.w, photo.h) });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTaking(false);
    }
  };

  return (
    <Dialog title="온라인 그림" wide onClose={onClose}>
      <div className="online-pic">
        <form className="online-pic-search" onSubmit={(e) => { e.preventDefault(); void search(); }}>
          <input ref={input} autoFocus placeholder="찾을 그림 (한글 · 영어, 예: 해돋이, cross)" value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="submit" className="primary" disabled={busy || !q.trim()}>{busy ? '찾는 중…' : '찾기'}</button>
        </form>
        {!result && !busy && (
          <div className="online-pic-suggest">
            {SUGGESTIONS.map((s) => <button key={s} type="button" onClick={() => void search(s)}>{s}</button>)}
          </div>
        )}
        {result && <p className="muted small">{result.english && result.english !== result.query ? `“${result.english}”(으)로 찾았습니다 · ` : ''}사진 {result.photos.length}장 · 저작자 표시 없이 쓸 수 있는 CC0 · 퍼블릭 도메인 사진만 보여 줍니다.</p>}
        {error && <div className="warn">{error}</div>}
        {result && !result.photos.length && !error && <p className="task-empty">맞는 사진이 없습니다. 다른 낱말(영어도 됩니다)로 찾아 보세요.</p>}
        <div className="online-pic-grid">
          {result?.photos.map((ph) => (
            <button key={ph.url} type="button" className={`online-pic-cell ${picked?.url === ph.url ? 'on' : ''}`} title={`${ph.title} · ${ph.source} · ${ph.license} (두 번 클릭: 삽입)`} onClick={() => setPicked(ph)} onDoubleClick={() => { setPicked(ph); void take('picture', ph); }}>
              <img src={`/api/photos/file?url=${encodeURIComponent(ph.thumb)}`} alt={ph.title} loading="lazy" />
            </button>
          ))}
        </div>
        {picked && (
          <div className="online-pic-pick">
            <span className="muted small">{picked.title || '(제목 없음)'} · {picked.source} · {picked.license}{picked.w ? ` · ${picked.w}×${picked.h}` : ''}</span>
            <div className="ai-actions">
              <button type="button" className="primary" disabled={taking} onClick={() => void take('picture')}>{taking ? '받는 중…' : '삽입'}</button>
              <button type="button" disabled={taking} onClick={() => void take('background')}>배경으로</button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
