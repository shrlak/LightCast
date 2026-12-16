import { RETREAT_BACKGROUNDS, RETREAT_LYRICS_THEME } from './defaults';
import type { Background, Slide } from './types';
import { retreatLabelSlide, retreatPassageSlide, retreatTitleSlide } from './retreatSlides';

/** One kind of slide in the 수련회 PPT, as the 배경 preview shows it. */
export interface RetreatPreviewPart {
  id: string;
  label: string;
  slide: Slide;
  themeId: string;
  background: Background;
  /** Takes the moving background instead of its photo while 움직이는 배경 is on. */
  follows: boolean;
}

/**
 * The slides of a 수련회 PPT, one of each kind, with the photo `buildMeeting` gives it:
 * 제목 on the chapel, 찬양 · 가사 on the night sky, 설교말씀 on the Bible, then 기도, 축도 and 광고.
 */
export function retreatPreviewParts(name: string, _theme: string, subtitle = ''): RetreatPreviewPart[] {
  const bg = RETREAT_BACKGROUNDS;
  const slide = (id: string, group: string, text: string): Slide => ({ id: `retreat-preview-${id}`, group, text });
  // The same slides buildMeeting makes, with ids that stay put between renders.
  const fixed = (id: string, s: Slide): Slide => ({ ...s, id: `retreat-preview-${id}`, background: undefined });
  return [
    { id: 'title', label: '제목', slide: fixed('title', retreatTitleSlide(name.trim() || '수련회', subtitle)), themeId: 'theme_bold', background: bg.title, follows: false },
    { id: 'worship', label: '찬양 · 가사', slide: slide('worship', 'Slide 1', '주님의 빛 가운데 우리 함께 걸어가며\n영원히 찬양하리'), themeId: RETREAT_LYRICS_THEME, background: bg.nightSky, follows: true },
    { id: 'scripture', label: '설교말씀', slide: fixed('scripture', retreatPassageSlide('마태복음 14:13-21')), themeId: 'theme_bold', background: bg.bible, follows: false },
    { id: 'prayer', label: '기도', slide: fixed('prayer', retreatLabelSlide('Prayer', '기도')), themeId: 'theme_bold', background: bg.prayer, follows: false },
    { id: 'benediction', label: '축도', slide: fixed('benediction', retreatLabelSlide('Benediction', '축도')), themeId: 'theme_bold', background: bg.benediction, follows: false },
    { id: 'announcements', label: '광고', slide: fixed('announcements', retreatLabelSlide('광고', '광고')), themeId: 'theme_info', background: bg.announcements, follows: false },
  ];
}
