// The paint server for an imported path gradient with a tile rectangle or a rect path (see
// domain/gradientTile): a radial gradient ending on the circle around the tile, or, for a rect path or a
// tile that repeats, a pattern of the gradient (mirrored along a flipped axis).
import type { ReactElement } from 'react';
import type { SlideElement } from '../domain/types';
import { circleGradient, focusInsets, rectWedges, tileBox, tilePattern } from '../domain/gradientTile';

export interface PaintStop { pos: number; color: string; transparency?: number }

/** Defs for paint `url(#id)` of `el`'s path gradient over its w × h box; `transform` maps the box onto a custom path's own units. */
export function PathGradientPaint({ id, el, stops, transform }: { id: string; el: SlideElement; stops: PaintStop[]; transform?: string }) {
  const w = Math.max(0.01, el.w), h = Math.max(0.01, el.h);
  const tile = tileBox(w, h, el.gradientTile);
  const focus = focusInsets(el);
  const stopEls = stops.map((st, i) => <stop key={i} offset={st.pos / 100} stopColor={st.color} stopOpacity={1 - (st.transparency ?? 0)} />);
  const first = stops[0], last = stops[stops.length - 1];
  const rect = el.gradientPath === 'rect';
  const pat = tilePattern(w, h, tile, el.gradientFlip);
  const circle = circleGradient(w, h, focus, tile);
  if (!rect && !pat) {
    return <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={circle.cx} cy={circle.cy} r={circle.r} fx={circle.fx} fy={circle.fy} gradientTransform={transform}>{stopEls}</radialGradient>;
  }
  const pad = Math.max(w, h) * 4;
  const area = pat?.area ?? { x0: -pad, y0: -pad, x1: w + pad, y1: h + pad };
  const box = pat ?? { x: area.x0, y: area.y0, width: area.x1 - area.x0, height: area.y1 - area.y0, copies: ['translate(0 0)'] };
  const solid = (s: PaintStop | undefined) => ({ fill: s?.color ?? '#ffffff', fillOpacity: 1 - (s?.transparency ?? 0) });
  let defs: ReactElement[] = [];
  let content: ReactElement;
  if (rect) {
    const reach = 2 * Math.hypot(area.x1 - area.x0, area.y1 - area.y0) + Math.hypot(w, h);
    const { focus: f, wedges } = rectWedges(w, h, focus, tile, reach);
    defs = wedges.flatMap((wd, i) => (wd.ramp ? [<linearGradient key={i} id={`${id}-w${i}`} gradientUnits="userSpaceOnUse" x1={wd.ramp.x1} y1={wd.ramp.y1} x2={wd.ramp.x2} y2={wd.ramp.y2}>{stopEls}</linearGradient>] : []));
    // A hairline of the same paint over each wedge hides the seams where they meet.
    content = (
      <>
        {wedges.map((wd, i) => {
          const paint = wd.ramp ? { fill: `url(#${id}-w${i})`, stroke: `url(#${id}-w${i})` } : { ...solid(last), stroke: last?.color };
          return <polygon key={i} points={wd.points.map((p) => `${+p[0].toFixed(3)},${+p[1].toFixed(3)}`).join(' ')} {...paint} strokeWidth={0.5} strokeLinejoin="round" />;
        })}
        {f.x1 - f.x0 > 0 && f.y1 - f.y0 > 0 && <rect x={f.x0} y={f.y0} width={f.x1 - f.x0} height={f.y1 - f.y0} {...solid(first)} />}
      </>
    );
  } else {
    defs = [<radialGradient key="c" id={`${id}-c`} gradientUnits="userSpaceOnUse" cx={circle.cx} cy={circle.cy} r={circle.r} fx={circle.fx} fy={circle.fy}>{stopEls}</radialGradient>];
    content = <rect x={area.x0} y={area.y0} width={area.x1 - area.x0} height={area.y1 - area.y0} fill={`url(#${id}-c)`} />;
  }
  return (
    <>
      {defs}
      <clipPath id={`${id}-a`}><rect x={area.x0} y={area.y0} width={area.x1 - area.x0} height={area.y1 - area.y0} /></clipPath>
      <pattern id={id} patternUnits="userSpaceOnUse" x={box.x} y={box.y} width={box.width} height={box.height} patternTransform={transform}>
        <g transform={`translate(${-box.x} ${-box.y})`}>
          {box.copies.map((t, i) => <g key={i} transform={t}><g clipPath={`url(#${id}-a)`}>{content}</g></g>)}
        </g>
      </pattern>
    </>
  );
}
