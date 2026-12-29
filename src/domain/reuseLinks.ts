// 슬라이드 다시 사용 (Home › New Slide › Reuse Slides): the links on the reused slides (DeckCraft 875e0899).
//
// A reused slide's link to another slide of the source deck names a slide id of that deck. When that slide is
// reused too, the link follows its copy; when it is not, the link is removed — it would lead nowhere in this
// presentation — and a zoom's "return to zoom" after such a slide is cleared. Links that name no slide (next,
// previous, first, last, web addresses, end show…) stay as they are.
import type { ElementAction, Slide, SlideElement } from './types';

/** An action, relinked through `map` (source slide id → its copy's id); null when it led to a slide left behind. */
function relinkAction(a: ElementAction, map: ReadonlyMap<string, string>): ElementAction | null {
  if (a.kind !== 'slide' || !a.slideId) return a;
  const to = map.get(a.slideId);
  return to ? { ...a, slideId: to } : null;
}

/** One object's links, relinked; `lost` counts the links removed and the zoom returns cleared. */
function relinkElement(e: SlideElement, map: ReadonlyMap<string, string>, lost: { n: number }): SlideElement {
  let out = e;
  const put = (patch: Partial<SlideElement>, drop: (keyof SlideElement)[] = []) => {
    const next = { ...out, ...patch } as SlideElement;
    for (const k of drop) delete next[k];
    out = next;
  };
  for (const key of ['action', 'hoverAction'] as const) {
    const a = out[key];
    if (!a) continue;
    const r = relinkAction(a, map);
    if (r === a) continue;
    if (r) put({ [key]: r });
    else { put({}, [key]); lost.n++; }
  }
  if (out.kind === 'zoom' && out.targetSlideId) {
    const to = map.get(out.targetSlideId);
    if (!to) {
      // The zoom stays as a picture of the slide; it no longer jumps anywhere.
      put({}, ['targetSlideId', 'zoomReturn']);
      lost.n++;
    } else {
      put({ targetSlideId: to });
      if (out.zoomReturn) {
        const back = map.get(out.zoomReturn);
        if (back) put({ zoomReturn: back });
        else { put({}, ['zoomReturn']); lost.n++; }
      }
    }
  }
  return out;
}

/**
 * The copies of reused slides with their slide links relinked: `map` is source slide id → copy id, for every slide
 * reused in this one insert. Returns the slides and how many links were removed (or zoom returns cleared).
 */
export function relinkReusedSlides(copies: readonly Slide[], map: ReadonlyMap<string, string>): { slides: Slide[]; lost: number } {
  const lost = { n: 0 };
  const slides = copies.map((s) => (s.elements?.length ? { ...s, elements: s.elements.map((e) => relinkElement(e, map, lost)) } : s));
  return { slides, lost: lost.n };
}

/** The status message after a reuse: the slides put in, and the links removed when there were any. */
export function reuseMessage(slides: number, lost: number): string {
  const put = `슬라이드 ${slides}장을 넣었습니다`;
  return lost > 0 ? `${put} · 다시 사용하지 않은 슬라이드로 연결된 링크 ${lost}개를 제거했습니다` : put;
}
