// Insert › Icons search in Korean and English (after GYEOL's Korean icon search, MIT): an icon matches
// when every word of the query is in its name, English label, category (or the category's Korean name)
// or its Korean words. Closer matches come first.
import type { IconDef } from '../engine';

export const ICON_CATEGORY_KO: Record<string, string> = {
  Worship: '예배 교회 신앙',
  Arrows: '화살표 방향',
  Marks: '표시 기호',
  People: '사람 인물',
  Time: '시간 날짜',
  Communication: '소통 연락',
  Charts: '차트 그래프 통계',
  Files: '파일 문서',
  Places: '장소 건물',
  Media: '미디어 영상 음악',
  Objects: '사물 도구',
  Transport: '교통 이동',
  Nature: '자연 날씨',
  Food: '음식 식사',
  Money: '돈 재정 쇼핑',
  Health: '건강 의료 과학',
  Tech: '기술 컴퓨터 IT',
};

const words = (s: string) => s.toLowerCase().split(/[\s,·]+/).filter(Boolean);

/** 0: a whole word matches, 1: a word starts with it, 2: it appears inside, -1: no match. */
function wordScore(hay: string[], w: string): number {
  if (hay.includes(w)) return 0;
  if (hay.some((h) => h.startsWith(w))) return 1;
  return hay.some((h) => h.includes(w)) ? 2 : -1;
}

/** How well `icon` matches `query`: lower is better; -1 when it does not match. Its own words count before its category's. */
export function iconScore(icon: IconDef, query: string): number {
  const q = words(query);
  if (!q.length) return 0;
  const own = [...words(icon.name.replace(/-/g, ' ')), icon.name, ...words(icon.label), ...words(icon.ko ?? '')];
  const category = [...words(icon.category), ...words(ICON_CATEGORY_KO[icon.category] ?? '')];
  let total = 0;
  for (const w of q) {
    const s = wordScore(own, w);
    const c = s < 0 ? wordScore(category, w) : -1;
    if (s < 0 && c < 0) return -1;
    total += s >= 0 ? s : 3 + c;
  }
  return total;
}

/** The icons matching `query`, best first (catalog order among equals); every icon for an empty query. */
export function searchIcons(icons: IconDef[], query: string): IconDef[] {
  if (!query.trim()) return icons;
  return icons
    .map((icon, i) => ({ icon, i, s: iconScore(icon, query) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.icon);
}
