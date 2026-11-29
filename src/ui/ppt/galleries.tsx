// The Shapes and Icons menus: every preset shape (drawn by the engine) by category, Lucide icons.
import { useMemo, useRef, useState } from 'react';
import { iconCatalog, shapeCatalog, shapeGeometry, type ShapeCategory } from '../../engine';
import { searchIcons } from '../../domain/iconSearch';
import { SHAPE_CATEGORY, shapeLabel } from './ko';
import { MenuHead } from './ribbonParts';

/** A preset drawn small (gallery thumbnail). */
export function ShapeThumb({ name, size = 20 }: { name: string; size?: number }) {
  const line = /line|Connector|arc$|bracket|brace/i.test(name) && !/Arrow/.test(name);
  const g = shapeGeometry(name, size, size * (name === 'line' || name === 'straightConnector1' ? 0.0001 : 1));
  if (!g) return <span style={{ width: size, height: size, display: 'inline-block' }} />;
  return (
    <svg width={size} height={size} viewBox={`-1 -1 ${size + 2} ${size + 2}`} className="shape-thumb" aria-hidden>
      {g.paths.map((p, i) => <path key={i} d={name === 'line' ? `M0 ${size} L${size} 0` : p.d} fill={p.fill === 'none' || g.open || line ? 'none' : '#dbe7f6'} fillRule={p.evenOdd ? 'evenodd' : undefined} stroke="#3a5f8f" strokeWidth={1} />)}
    </svg>
  );
}

/** The Shapes gallery: `recent` first, then every category. */
/**
 * `keep`: the shape was double-clicked (lock drawing mode: the tool stays on until Esc). Freeform:
 * Shape / Scribble and Curve (Lines) go to `onFreeform`.
 */
export function ShapeGallery({ onPick, compact, onFreeform }: { onPick: (name: string, keep?: boolean) => void; compact?: boolean; onFreeform?: (scribble: boolean, curve?: boolean) => void }) {
  const cat = shapeCatalog();
  // A click waits a moment so a double-click (lock drawing mode) can still arrive before the menu closes.
  const pending = useRef<number | undefined>(undefined);
  const click = (name: string) => { window.clearTimeout(pending.current); pending.current = window.setTimeout(() => onPick(name), 220); };
  const dbl = (name: string) => { window.clearTimeout(pending.current); onPick(name, true); };
  const groups = useMemo(() => {
    const m = new Map<ShapeCategory, typeof cat>();
    for (const p of cat) {
      if (p.category === 'actionButtons' && compact) continue;
      if (!m.has(p.category)) m.set(p.category, []);
      m.get(p.category)!.push(p);
    }
    return [...m.entries()];
  }, [cat, compact]);
  return (
    <div className="shape-gallery">
      {groups.map(([c, list]) => (
        <div key={c}>
          <MenuHead>{SHAPE_CATEGORY[c]}</MenuHead>
          <div className="shape-grid">
            {c === 'lines' && onFreeform && <>
              <button type="button" className="shape-cell" title="곡선 (클릭으로 점 찍기, 두 번 클릭 또는 Enter로 끝)" onClick={() => onFreeform(false, true)}><svg width="20" height="20" viewBox="0 0 20 20"><path d="M2 16 C4 2 10 2 11 10 S16 18 18 4" fill="none" stroke="#3a5f8f" strokeWidth="1.5" /></svg></button>
              <button type="button" className="shape-cell" title="자유형: 도형 (클릭으로 점 찍기, 시작점을 누르면 닫힘, 두 번 클릭하면 끝)" onClick={() => onFreeform(false)}><svg width="20" height="20" viewBox="0 0 20 20"><path d="M2 16 L6 4 L11 12 L18 3 L16 17 Z" fill="#dbe7f6" stroke="#3a5f8f" /></svg></button>
              <button type="button" className="shape-cell" title="자유형: 자유 곡선 (끌어서 그리기)" onClick={() => onFreeform(true)}><svg width="20" height="20" viewBox="0 0 20 20"><path d="M2 14 C5 2 8 18 11 8 S17 4 18 12" fill="none" stroke="#3a5f8f" strokeWidth="1.5" /></svg></button>
            </>}
            {list.map((p) => (
              <button key={p.name} type="button" className="shape-cell" title={`${shapeLabel(p.name, p.label)} (두 번 클릭: 그리기 모드 잠금)`} onClick={() => click(p.name)} onDoubleClick={() => dbl(p.name)}><ShapeThumb name={p.name} /></button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The few shapes shown in Home › Drawing's own gallery. */
export const QUICK_SHAPES = ['textBox', 'line', 'straightConnector1', 'rect', 'ellipse', 'triangle', 'rtTriangle', 'roundRect', 'rightArrow', 'leftArrow', 'upArrow', 'downArrow', 'pentagon', 'hexagon', 'star5', 'heart', 'cloud', 'wedgeRoundRectCallout', 'chevron', 'homePlate', 'flowChartDecision'];

export function IconGallery({ onPick }: { onPick: (name: string) => void }) {
  const [q, setQ] = useState('');
  const icons = searchIcons(iconCatalog(), q);
  return (
    <div className="icon-gallery">
      <input className="icon-search" placeholder="아이콘 검색 (한글 · 영문, 예: 교회, 찬양, 성장)" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      {!icons.length && <p className="icon-none">“{q}”에 맞는 아이콘이 없습니다.</p>}
      <div className="icon-grid">
        {icons.map((i) => (
          <button key={i.name} type="button" className="icon-cell" title={i.ko ? `${i.ko.split(' ').slice(0, 3).join(' · ')} (${i.label})` : i.label} onClick={() => onPick(i.name)}>
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#333" strokeWidth={i.stroke} strokeLinecap="round" strokeLinejoin="round">{i.d.map((d, k) => <path key={k} d={d} />)}</svg>
          </button>
        ))}
      </div>
    </div>
  );
}
