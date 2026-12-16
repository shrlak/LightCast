import { describe, expect, it } from 'vitest';
import { RETREAT_BACKGROUNDS } from '../src/domain/defaults';
import { retreatPreviewParts } from '../src/domain/retreatPreview';

describe('the 수련회 배경 preview', () => {
  const parts = retreatPreviewParts('2027 겨울 수련회', '학개로 나 자신을 점검학개');
  it('shows each kind of slide on its retreat PPT photo', () => {
    expect(parts.map((p) => p.label)).toEqual(['제목', '찬양 · 가사', '설교말씀', '기도', '축도', '광고']);
    expect(parts.map((p) => p.background)).toEqual([
      RETREAT_BACKGROUNDS.title, RETREAT_BACKGROUNDS.nightSky, RETREAT_BACKGROUNDS.bible,
      RETREAT_BACKGROUNDS.prayer, RETREAT_BACKGROUNDS.benediction, RETREAT_BACKGROUNDS.announcements,
    ]);
  });
  it('lets only the night sky follow the moving background', () => {
    expect(parts.filter((p) => p.follows).map((p) => p.id)).toEqual(['worship']);
  });
  it('puts the retreat name and theme on the title', () => {
    expect(parts[0].slide).toMatchObject({ text: '2027 겨울 수련회', subtext: '학개로 나 자신을 점검학개' });
    expect(retreatPreviewParts('', '')[0].slide).toMatchObject({ text: '수련회', subtext: undefined });
  });
});
