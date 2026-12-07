import type { SlideAnimation } from './types';

// ── Easing (DeckCraft 886ba4b7: animation.add / animation.timing set smoothStart, smoothEnd, bounceEnd) ──
export type EasingKey = 'smoothStart' | 'smoothEnd' | 'bounceEnd';
const fraction = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** An animation's easing as the engine takes it: only the set ones, each 0–1, smooth start + end ≤ 1. */
export function easingOf(a: Pick<SlideAnimation, EasingKey>): Partial<Record<EasingKey, number>> {
  const s = fraction(a.smoothStart), e = Math.min(fraction(a.smoothEnd), 1 - s), b = fraction(a.bounceEnd);
  return { ...(s ? { smoothStart: s } : {}), ...(e ? { smoothEnd: e } : {}), ...(b ? { bounceEnd: b } : {}) };
}

/**
 * The patch that sets one easing value (a fraction of the duration) on an animation, leaving the others
 * as they are (DeckCraft: an omitted value is not reset). A value outside 0–1 or not a number is refused
 * (null). When 부드럽게 시작 and 부드럽게 종료 would add up past the whole duration the other one gives way,
 * as in PowerPoint's Effect Options. 0 clears the value.
 */
export function easingPatch(a: Pick<SlideAnimation, EasingKey>, key: EasingKey, value: number): Partial<SlideAnimation> | null {
  if (!Number.isFinite(value) || value < 0 || value > 1) return null;
  const patch: Partial<SlideAnimation> = { [key]: value || undefined };
  const other: EasingKey | null = key === 'smoothStart' ? 'smoothEnd' : key === 'smoothEnd' ? 'smoothStart' : null;
  if (other && fraction(a[other]) + value > 1 + 1e-9) patch[other] = 1 - value || undefined;
  return patch;
}
