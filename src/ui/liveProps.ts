import type { LiveState, Screen } from '../domain/types';
import type { CanvasProps } from './SlideCanvas';

/** Canvas props for showing the live state, optionally through a screen's layer/theme config. */
export function liveCanvasProps(live: LiveState, screen?: Screen): CanvasProps {
  const theme = (screen?.themeId && live.themes.find((t) => t.id === screen.themeId)) || live.theme;
  return {
    slide: live.slide,
    theme,
    background: live.background,
    black: live.black,
    white: !!live.white,
    ended: !!live.ended,
    ink: live.inkKey ? live.ink?.[live.inkKey] : undefined,
    zoom: live.zoom ?? null,
    message: live.message,
    props: live.props.filter((p) => live.activeProps.includes(p.id)),
    timers: live.timers,
    outputTimerId: live.outputTimerId,
    copyright: live.copyright,
    transition: live.transition,
    transitionFinished: !!live.transitionFinished,
    transitionEnds: live.transitionEnds ?? null,
    screen,
    video: live.video,
    logo: live.logo,
    logoMediaId: live.logoMediaId,
    announcement: live.announcement,
    messageScroll: live.messageScroll,
    bgEffect: live.bgEffect,
    build: live.build ?? null,
    number: live.number,
    animate: true,
    mediaControls: live.mediaControls !== false,
  };
}
