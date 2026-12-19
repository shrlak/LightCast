import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject } from 'react';
import type { HAlign, ListStyle, TextDirection, VAlign } from '../../domain/types';
import { LINE_SPACINGS, SINGLE_SPACING, TEXT_DIRECTIONS, directionId, directionPatch, listMarker, stepFontSize, type CaseKind } from '../../domain/textFormat';
import { FontSize } from './FontSize';
import { FontPicker } from './FontPicker';
import { FontWeightPicker } from './FontWeightPicker';
import { Icon } from './pptIcons';
import { ColorGrid } from './ribbonParts';
import { colorPalette } from '../../engine';
import { fontColorButton, getLastFontColor, rememberFontColor, setLastFontColor, subscribeLastFontColor } from '../../domain/fontColor';
import { bulletPictureFromFile } from './pictureBulletFile';

/** The text formatting PowerPoint's 홈 → 글꼴 / 단락 groups set, for slide text or a text box. */
export interface TextFormatValue {
  fontFamily?: string;
  /** Canvas pixels (shown in points, as PowerPoint does). */
  fontSize: number;
  bold: boolean;
  /** CSS font-weight 100–900 when the text has one beyond Regular / Bold (Light … Black). */
  weight?: number;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  shadow: boolean;
  letterSpacing: number;
  color: string;
  highlight?: string;
  align: HAlign;
  vAlign: VAlign;
  /** CSS line-height multiple. */
  lineHeight: number;
  list?: ListStyle;
  bulletPicture?: string;
  indent: number;
  columns: number;
  vertical: boolean;
  direction?: TextDirection;
  autoFit: boolean;
  /** The selection mixes sizes / fonts: the size box and the font name show blank (PowerPoint, format.state). */
  sizeMixed?: boolean;
  fontMixed?: boolean;
  /** 위 첨자 / 아래 첨자 of the characters being typed (character formatting only, as in the Font dialog). */
  baseline?: 'super' | 'sub';
  /** Characters are being typed or selected, so character-only formatting (위 첨자 / 아래 첨자) applies. */
  charSel?: boolean;
}

const HIGHLIGHTS = ['#FFFF00', '#00FF00', '#00FFFF', '#FF00FF', '#0000FF', '#FF0000', '#000080', '#008080', '#008000', '#800080', '#800000', '#808000', '#808080', '#C0C0C0', '#000000'];
/** 문자 간격, as DeckCraft's format.spacing (−3, −1.5, 0, 3, 6 pt) with PowerPoint's labels. */
const SPACINGS: [string, number][] = [['매우 좁게', -6], ['좁게', -3], ['표준으로', 0], ['넓게', 6], ['매우 넓게', 12]];
const CASES: [CaseKind, string][] = [['sentence', '문장의 첫 글자를 대문자로.'], ['lower', '모두 소문자로'], ['upper', '모두 대문자로'], ['title', '각 단어를 대문자로'], ['toggle', '대/소문자 전환']];
const BULLETS: ListStyle[] = ['bullet', 'circle', 'square', 'box', 'diamond', 'arrow', 'check', 'dash', 'star'];
const NUMBERS: ListStyle[] = ['number', 'number-paren', 'roman', 'roman-lower', 'alpha', 'alpha-lower-paren', 'alpha-lower', 'hangul'];

/** Places an open menu under its button, kept inside the window (the format pane is narrow). */
export function useMenuPlacement(open: boolean, anchor: RefObject<HTMLElement | null>, menu: RefObject<HTMLElement | null>): CSSProperties {
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    if (!open || !anchor.current || !menu.current) return setPos({ visibility: 'hidden' });
    const a = anchor.current.getBoundingClientRect();
    const m = menu.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(a.left, window.innerWidth - m.width - 8));
    const below = a.bottom + 2 + m.height <= window.innerHeight - 8;
    setPos({ position: 'fixed', left, top: below ? a.bottom + 2 : Math.max(8, a.top - 2 - m.height) });
  }, [open, anchor, menu]);
  return pos;
}

/** A ribbon button with a menu (PowerPoint's split / drop-down buttons). */
function Drop({ icon, title, active, onMain, children }: { icon: ReactNode; title: string; active?: boolean; onMain?: () => void; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const place = useMenuPlacement(open, ref, menu);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', off);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', off);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <span ref={ref} className={`ppt-drop ${onMain ? 'split' : ''}`}>
      <button type="button" className={`ppt-btn ${active ? 'on' : ''}`} title={title} aria-label={title} onClick={() => (onMain ? onMain() : setOpen(!open))}>
        {icon}{!onMain && Icon.caret}
      </button>
      {onMain && <button type="button" className="ppt-btn ppt-caret-btn" title={`${title} 옵션`} aria-label={`${title} 옵션`} onClick={() => setOpen(!open)}>{Icon.caret}</button>}
      {open && <div ref={menu} className="ppt-menu" role="menu" style={place}>{children(() => setOpen(false))}</div>}
    </span>
  );
}

function Tog({ icon, title, on, onClick, disabled }: { icon: ReactNode; title: string; on?: boolean; onClick: () => void; disabled?: boolean }) {
  return <button type="button" className={`ppt-btn ${on ? 'on' : ''}`} title={title} aria-label={title} aria-pressed={on} disabled={disabled} onClick={onClick}>{icon}</button>;
}

function Palette({ colors, value, onPick }: { colors: string[]; value?: string; onPick: (c: string) => void }) {
  return (
    <div className="ppt-palette">
      {colors.map((c) => <button key={c} type="button" className={`ppt-chip ${value?.toUpperCase() === c ? 'on' : ''}`} style={{ background: c }} title={c} onClick={() => onPick(c)} />)}
    </div>
  );
}

/**
 * PowerPoint's 홈 → 글꼴 and 단락 groups, same buttons in the same order: font and size, 글꼴 크기
 * 크게 / 작게, 모든 서식 지우기; 굵게, 기울임꼴, 밑줄, 텍스트 그림자, 취소선, 문자 간격, 대/소문자
 * 바꾸기, 텍스트 강조 색, 글꼴 색; 글머리 기호, 번호 매기기, 목록 수준 줄임 / 늘림, 줄 간격, 단;
 * 왼쪽 / 가운데 / 오른쪽 / 양쪽 맞춤, 텍스트 방향, 텍스트 맞춤 — plus 자동 맞춤.
 */
export function TextFormatPanel({ value: f, onChange, onChangeCase, onClear, onStep, onDialog, theme, scheme, shortcuts = true, part, autoFitOption = true }: {
  /** The presentation's colour scheme (디자인 › 색): 글꼴 색's 테마 색 and the theme colour it remembers resolve through it. */
  scheme?: string;
  /** The slide text's 넘치면 텍스트 상자 크기 조정 (a text box has Format Shape's three choices instead). */
  autoFitOption?: boolean;
  /** 글꼴 크기 크게 / 작게: every character from its own size (without it, the shown size steps). */
  onStep?: (dir: 1 | -1) => void;
  /** 기타 간격… / 줄 간격 옵션… / 기타 단… open the Font or Paragraph dialog. */
  onDialog?: (d: 'font' | 'paragraph') => void;
  /** The theme font (the font list's 제목 / 본문 entries). */
  theme?: string;
  /** Only the 글꼴 or the 단락 group (the ribbon shows them as two groups). */
  part?: 'font' | 'paragraph';
  value: TextFormatValue;
  onChange: (patch: Partial<TextFormatValue>) => void;
  onChangeCase: (kind: CaseKind) => void;
  onClear: () => void;
  /** PowerPoint's keyboard shortcuts (Ctrl+B/I/U, Ctrl+L/E/R/J, Ctrl+] / Ctrl+[) act on this text. */
  shortcuts?: boolean;
}) {
  const bulletFile = useRef<HTMLInputElement>(null);
  const step = (dir: 1 | -1) => (onStep ? onStep(dir) : onChange({ fontSize: stepFontSize(f.fontSize, dir) }));
  const latest = useRef({ f, onChange, step, onClear });
  latest.current = { f, onChange, step, onClear };
  // The main part of 글꼴 색 / 텍스트 강조 색 applies the colour last picked, as in PowerPoint. 글꼴 색 starts at
  // 진한 빨강 and remembers a 테마 색 as its slot, resolved through the current scheme (DeckCraft 7c1ea5ea, 84da6a25).
  const lastColor = useSyncExternalStore(subscribeLastFontColor, getLastFontColor, getLastFontColor);
  const fontColor = fontColorButton(lastColor, colorPalette(scheme));
  const [lastHighlight, setLastHighlight] = useState('#FFFF00');
  useEffect(() => {
    if (!shortcuts) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('.modal-backdrop')) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) && !t.closest('[data-ime-sink]')) return;
      const { f: cur, onChange: set, step: grow, onClear: clear } = latest.current;
      const k = e.key.toLowerCase();
      // Grow / Shrink Font: Ctrl+] / Ctrl+[ and Ctrl+Shift+> / Ctrl+Shift+< (DeckCraft's Cmd+Shift+. / ,).
      const up = k === ']' || (e.shiftKey && (k === '>' || k === '.')), down = k === '[' || (e.shiftKey && (k === '<' || k === ','));
      if (up || down) { e.preventDefault(); grow(up ? 1 : -1); return; }
      // Ctrl+Space: Clear All Formatting.
      if (k === ' ' && !e.shiftKey) { e.preventDefault(); clear(); return; }
      const patch: Partial<TextFormatValue> | null =
        k === 'b' ? { bold: !cur.bold } : k === 'i' ? { italic: !cur.italic } : k === 'u' ? { underline: !cur.underline }
          : k === 'l' ? { align: 'left' } : k === 'e' ? { align: 'center' } : k === 'r' ? { align: 'right' } : k === 'j' ? { align: 'justify' } : null;
      if (!patch || e.shiftKey) return;
      e.preventDefault();
      set(patch);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shortcuts]);
  const spacing = Math.round((f.lineHeight / SINGLE_SPACING) * 100) / 100;
  return (
    <div className={`ppt-text-format ${part ? `part-${part}` : ''}`}>
      {part !== 'paragraph' && <>
      {!part && <div className="ppt-group-label">글꼴</div>}
      <div className="ppt-row">
        <FontPicker value={f.fontFamily} mixed={f.fontMixed} theme={theme} onChange={(fontFamily) => onChange({ fontFamily })} />
        <FontSize value={f.fontSize} blank={f.sizeMixed} onChange={(n) => onChange({ fontSize: n })} />
        <FontWeightPicker family={f.fontFamily ?? theme} bold={f.bold} weight={f.weight} mixed={f.fontMixed} onChange={(patch) => onChange(patch)} />
        <Tog icon={Icon.growFont} title="글꼴 크기 크게 (Ctrl+Shift+>)" onClick={() => step(1)} />
        <Tog icon={Icon.shrinkFont} title="글꼴 크기 작게 (Ctrl+Shift+<)" onClick={() => step(-1)} />
        <Tog icon={Icon.clearFormat} title="모든 서식 지우기 (Ctrl+Space)" onClick={onClear} />
      </div>
      <div className="ppt-row">
        <Tog icon={Icon.bold} title="굵게 (Ctrl+B)" on={f.bold} onClick={() => onChange({ bold: !f.bold })} />
        <Tog icon={Icon.italic} title="기울임꼴 (Ctrl+I)" on={f.italic} onClick={() => onChange({ italic: !f.italic })} />
        <Tog icon={Icon.underline} title="밑줄 (Ctrl+U)" on={f.underline} onClick={() => onChange({ underline: !f.underline })} />
        <Tog icon={Icon.shadow} title="텍스트 그림자" on={f.shadow} onClick={() => onChange({ shadow: !f.shadow })} />
        <Tog icon={Icon.strike} title="취소선" on={f.strike} onClick={() => onChange({ strike: !f.strike })} />
        <Tog icon={<span className="ppt-script">x<sup>2</sup></span>} title="위 첨자 (Ctrl+Shift+=)" on={f.baseline === 'super'} disabled={!f.charSel} onClick={() => onChange({ baseline: f.baseline === 'super' ? undefined : 'super' })} />
        <Tog icon={<span className="ppt-script">x<sub>2</sub></span>} title="아래 첨자 (Ctrl+=)" on={f.baseline === 'sub'} disabled={!f.charSel} onClick={() => onChange({ baseline: f.baseline === 'sub' ? undefined : 'sub' })} />
        <Drop icon={Icon.spacing} title="문자 간격" active={!!f.letterSpacing}>
          {(close) => SPACINGS.map(([label, v]) => (
            <button key={label} type="button" className={`ppt-item ${f.letterSpacing === v ? 'on' : ''}`} onClick={() => { onChange({ letterSpacing: v }); close(); }}>
              <span style={{ letterSpacing: v / 2 }}>AV</span> {label}
            </button>
          )).concat(onDialog ? [<button key="more" type="button" className="ppt-item" onClick={() => { onDialog('font'); close(); }}>기타 간격…</button>] : [])}
        </Drop>
        <Drop icon={Icon.changeCase} title="대/소문자 바꾸기">
          {(close) => CASES.map(([k, label]) => <button key={k} type="button" className="ppt-item" onClick={() => { onChangeCase(k); close(); }}>{label}</button>)}
        </Drop>
        <Drop icon={Icon.highlight(lastHighlight)} title="텍스트 강조 색" onMain={() => onChange({ highlight: lastHighlight })}>
          {(close) => (
            <>
              <Palette colors={HIGHLIGHTS} value={f.highlight} onPick={(c) => { setLastHighlight(c); onChange({ highlight: c }); close(); }} />
              <button type="button" className="ppt-item" onClick={() => { onChange({ highlight: undefined }); close(); }}>강조 표시 없음</button>
            </>
          )}
        </Drop>
        <Drop icon={Icon.fontColor(fontColor)} title="글꼴 색" onMain={() => onChange({ color: fontColor })}>
          {(close) => <ColorGrid value={f.color} scheme={scheme} onPick={(c, ref) => { setLastFontColor(rememberFontColor(c, ref)); onChange({ color: c }); close(); }} />}
        </Drop>
      </div>
      </>}

      {part !== 'font' && <>
      {!part && <div className="ppt-group-label">단락</div>}
      <div className="ppt-row">
        <Drop icon={Icon.bullets} title="글머리 기호" active={!!f.list && (BULLETS.includes(f.list) || f.list === 'picture')} onMain={() => onChange({ list: f.list && (BULLETS.includes(f.list) || f.list === 'picture') ? undefined : 'bullet' })}>
          {(close) => (
            <div className="ppt-list-grid">
              <button type="button" className={`ppt-list-cell ${!f.list ? 'on' : ''}`} onClick={() => { onChange({ list: undefined }); close(); }}>없음</button>
              {BULLETS.map((b) => <button key={b} type="button" className={`ppt-list-cell ${f.list === b ? 'on' : ''}`} onClick={() => { onChange({ list: b }); close(); }}>{[1, 2, 3].map((n) => <span key={n}>{listMarker(b, n)} ―</span>)}</button>)}
              <button type="button" className={`ppt-list-cell wide ${f.list === 'picture' ? 'on' : ''}`} title="그림 파일을 글머리 기호로 사용합니다" onClick={() => { bulletFile.current?.click(); close(); }}>
                {f.list === 'picture' && f.bulletPicture ? <img className="list-picture-preview" src={f.bulletPicture} alt="" /> : null}그림 글머리 기호…
              </button>
            </div>
          )}
        </Drop>
        <input ref={bulletFile} type="file" accept="image/*" hidden aria-label="그림 글머리 기호" onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const picture = await bulletPictureFromFile(file);
          if (picture) onChange({ list: 'picture', bulletPicture: picture });
          else window.alert('그림 글머리 기호로 쓸 수 없는 파일입니다. PNG, JPG, GIF, WebP 그림을 고르세요.');
        }} />
        <Drop icon={Icon.numbering} title="번호 매기기" active={!!f.list && NUMBERS.includes(f.list)} onMain={() => onChange({ list: f.list && NUMBERS.includes(f.list) ? undefined : 'number' })}>
          {(close) => (
            <div className="ppt-list-grid">
              <button type="button" className={`ppt-list-cell ${!f.list ? 'on' : ''}`} onClick={() => { onChange({ list: undefined }); close(); }}>없음</button>
              {NUMBERS.map((b) => <button key={b} type="button" className={`ppt-list-cell ${f.list === b ? 'on' : ''}`} onClick={() => { onChange({ list: b }); close(); }}>{[1, 2, 3].map((n) => <span key={n}>{listMarker(b, n)} ―</span>)}</button>)}
            </div>
          )}
        </Drop>
        <Tog icon={Icon.indentLess} title="목록 수준 줄임" onClick={() => onChange({ indent: Math.max(0, f.indent - 1) })} />
        <Tog icon={Icon.indentMore} title="목록 수준 늘림" onClick={() => onChange({ indent: Math.min(8, f.indent + 1) })} />
        <Drop icon={Icon.lineSpacing} title="줄 간격">
          {(close) => (
            <>
              {LINE_SPACINGS.map((v) => (
                <button key={v} type="button" className={`ppt-item ${Math.abs(spacing - v) < 0.03 ? 'on' : ''}`} onClick={() => { onChange({ lineHeight: Math.round(v * SINGLE_SPACING * 100) / 100 }); close(); }}>{v.toFixed(1)}</button>
              ))}
              {onDialog && <button type="button" className="ppt-item" onClick={() => { onDialog('paragraph'); close(); }}>줄 간격 옵션…</button>}
              <label className="ppt-item ppt-slider">줄 간격 옵션 <span>{spacing.toFixed(2)}</span>
                <input type="range" min={0.7} max={3} step={0.05} value={spacing} onChange={(e) => onChange({ lineHeight: Math.round(Number(e.target.value) * SINGLE_SPACING * 100) / 100 })} />
              </label>
            </>
          )}
        </Drop>
        <Drop icon={Icon.columns} title="단" active={f.columns > 1}>
          {(close) => [1, 2, 3].map((n) => <button key={n} type="button" className={`ppt-item ${f.columns === n ? 'on' : ''}`} onClick={() => { onChange({ columns: n }); close(); }}>{['한 단', '두 단', '세 단'][n - 1]}</button>)
            .concat(onDialog ? [<button key="more" type="button" className="ppt-item" onClick={() => { onDialog('paragraph'); close(); }}>기타 단…</button>] : [])}
        </Drop>
      </div>
      <div className="ppt-row">
        <Tog icon={Icon.alignLeft} title="왼쪽 맞춤 (Ctrl+L)" on={f.align === 'left'} onClick={() => onChange({ align: 'left' })} />
        <Tog icon={Icon.alignCenter} title="가운데 맞춤 (Ctrl+E)" on={f.align === 'center'} onClick={() => onChange({ align: 'center' })} />
        <Tog icon={Icon.alignRight} title="오른쪽 맞춤 (Ctrl+R)" on={f.align === 'right'} onClick={() => onChange({ align: 'right' })} />
        <Tog icon={Icon.justify} title="양쪽 맞춤 (Ctrl+J)" on={f.align === 'justify' || f.align === 'justLow'} onClick={() => onChange({ align: 'justify' })} />
        <Tog icon={Icon.distribute} title="균등 분할" on={f.align === 'distributed'} onClick={() => onChange({ align: 'distributed' })} />
        <span className="ppt-sep" />
        <Drop icon={Icon.textDirection} title="텍스트 방향" active={directionId(f) !== 'horz'}>
          {(close) => TEXT_DIRECTIONS.map((d) => (
            <button key={d.id} type="button" className={`ppt-item ${directionId(f) === d.id ? 'on' : ''}`} onClick={() => { onChange(directionPatch(d.id)); close(); }}>{d.label}</button>
          ))}
        </Drop>
        <Drop icon={{ top: Icon.alignTop, middle: Icon.alignMiddle, bottom: Icon.alignBottom }[f.vAlign]} title="텍스트 맞춤">
          {(close) => ([['top', '위쪽', Icon.alignTop], ['middle', '중간', Icon.alignMiddle], ['bottom', '아래쪽', Icon.alignBottom]] as const).map(([v, label, icon]) => (
            <button key={v} type="button" className={`ppt-item ${f.vAlign === v ? 'on' : ''}`} onClick={() => { onChange({ vAlign: v }); close(); }}>{icon} {label}</button>
          ))}
        </Drop>
      </div>
      {!part && autoFitOption && <label className="check small ppt-autofit"><input type="checkbox" checked={f.autoFit} onChange={(e) => onChange({ autoFit: e.target.checked })} /> 넘치면 텍스트 상자 크기 조정</label>}
      </>}
    </div>
  );
}
