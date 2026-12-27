import { Component, type ReactNode } from 'react';

/**
 * Keeps one slide thumbnail that fails to draw from taking down the list around it (DeckCraft
 * efb17108, "isolate bad thumbs"): the tile shows a plain placeholder instead.
 */
export class ThumbBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { /* drawn as a placeholder; nothing else to do */ }
  render() {
    if (this.state.failed) return this.props.fallback ?? <div className="thumb-failed" role="img" aria-label="슬라이드를 표시할 수 없습니다">슬라이드를 표시할 수 없습니다</div>;
    return this.props.children;
  }
}
