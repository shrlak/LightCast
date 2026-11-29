// 모든 슬라이드 보기 during a show played from a playlist: every slide of the whole playlist, not only the live
// presentation's, and a click on any of them (from the presenter view or the audience screen) shows it.
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Library, Playlist, Presentation } from '../src/domain/types';
import { createSeedLibrary } from '../src/domain/defaults';
import { createInitialState, reducer } from '../src/domain/reducer';
import { showPages, showPlace } from '../src/domain/live';
import { liveActionFor } from '../src/domain/showActions';
import { AllSlidesGrid } from '../src/ui/ppt/showScreen';

const pres = (id: string, title: string, slides: string[], extra: Partial<Presentation> = {}): Presentation => ({
  id, title, themeId: 't', slides: slides.map((sid) => ({ id: sid, group: 'Slide', text: sid })), ...extra,
});

const front = pres('front', '주일예배 Front', ['f1', 'f2']);
const song = pres('song', 'Born again', ['v', 'c'], { slides: [{ id: 'v', group: 'Verse', text: 'v' }, { id: 'c', group: 'Chorus', text: 'c', disabled: true }] });
const prayer = pres('prayer', '기도', ['p1']);
const empty = pres('empty', '빈 자료', []);
const other = pres('other', 'Welcome', ['w1', 'w2']);
const playlist: Playlist = {
  id: 'pl', name: '1129 주일예배',
  items: [
    { id: 'h1', kind: 'header', title: 'FRONT' }, { id: 'i1', presentationId: 'front' },
    { id: 'h2', kind: 'header', title: '찬양' }, { id: 'i2', presentationId: 'song' }, { id: 'i3', presentationId: 'empty' },
    { id: 'h3', kind: 'header', title: 'BACK' }, { id: 'i4', presentationId: 'prayer' }, { id: 'i5', presentationId: 'song' },
    { id: 'h4', kind: 'header', title: '끝' },
  ],
};
const lib: Library = { ...createSeedLibrary(), presentations: [front, song, prayer, empty, other], playlists: [playlist] };
const outline = (groups: ReturnType<typeof showPages>) => groups.flatMap((g) => [
  ...g.sections.map((t) => `# ${t}`), ...(g.playlistIndex !== null ? [`## ${g.presentation.title} @${g.playlistIndex}`] : []),
  ...g.pages.map((p) => `${p.number}:${p.slide.id}`),
]);

describe('모든 슬라이드 보기 of a playlist', () => {
  const start = createInitialState(lib);

  it('lists every slide of the playlist, under its sections and item titles, numbered through', () => {
    const s = reducer(start, { type: 'live/go', presentationId: 'song', seq: 0, playlistIndex: 3 });
    expect(s.live.showPlace).toEqual({ playlistId: 'pl', index: 3 });
    expect(outline(showPages(s.library, 'song', s.live.showPlace))).toEqual([
      '# FRONT', '## 주일예배 Front @1', '1:f1', '2:f2',
      '# 찬양', '## Born again @3', '3:v', '4:c',
      '# BACK', '## 기도 @6', '5:p1', '## Born again @7', '6:v', '7:c',
    ]);
    // Hidden slides are listed too (dimmed), as in PowerPoint.
    expect(showPages(s.library, 'song', s.live.showPlace)[1].pages[1].slide.disabled).toBe(true);
  });

  it('a presentation played on its own lists only its slides', () => {
    const s = reducer(start, { type: 'live/go', presentationId: 'other', seq: 1 });
    expect(showPlace(s, s.cursor!)).toBeNull();
    expect(s.live.showPlace).toBeNull();
    expect(outline(showPages(s.library, 'other', s.live.showPlace))).toEqual(['1:w1', '2:w2']);
    // A stale place (the item is gone or holds another presentation) also falls back to the presentation.
    expect(outline(showPages(s.library, 'other', { playlistId: 'pl', index: 3 }))).toEqual(['1:w1', '2:w2']);
    expect(showPages(s.library, 'gone', null)).toEqual([]);
  });

  it('a click from the audience screen shows that slide of another playlist item', () => {
    const s = reducer(start, { type: 'live/go', presentationId: 'front', seq: 0, playlistIndex: 1 });
    const act = liveActionFor(s, { kind: 'page', presentationId: 'prayer', seq: 0, playlistIndex: 6 });
    expect(act).toMatchObject({ type: 'live/go', presentationId: 'prayer', seq: 0, playlistIndex: 6 });
    const after = reducer(s, act!);
    expect(after.cursor).toMatchObject({ presentationId: 'prayer', seq: 0, playlistIndex: 6 });
    expect(after.playlistIndex).toBe(6);
    expect(after.live.slide?.id).toBe('p1');
    expect(after.live.showPlace).toEqual({ playlistId: 'pl', index: 6 });
    // The second play of the same song is told apart from the first.
    const second = reducer(after, liveActionFor(after, { kind: 'page', presentationId: 'song', seq: 1, playlistIndex: 7 })!);
    expect(second.cursor).toMatchObject({ presentationId: 'song', seq: 1, playlistIndex: 7 });
    expect(liveActionFor(s, { kind: 'page', presentationId: 'gone', seq: 0, playlistIndex: null })).toBeNull();
  });

  it('draws the whole playlist with the live slide marked and the count through the playlist', () => {
    const s = reducer(start, { type: 'live/go', presentationId: 'song', seq: 1, playlistIndex: 7 });
    const groups = showPages(s.library, 'song', s.live.showPlace);
    // The thumbnails are drawn as they scroll into view; here they stay unseen boxes (no browser to draw slides in).
    const g = globalThis as { IntersectionObserver?: unknown };
    g.IntersectionObserver = class {};
    let html: string;
    try {
      html = renderToStaticMarkup(createElement(AllSlidesGrid, {
        groups, themeOf: () => s.live.theme, current: s.cursor, onPick: () => undefined, onClose: () => undefined,
      }));
    } finally { delete g.IntersectionObserver; }
    expect(html).toContain('슬라이드 7/7');
    for (const t of ['FRONT', '찬양', 'BACK', '주일예배 Front', '기도']) expect(html).toContain(t);
    expect(html).not.toContain('빈 자료');
    expect(html).not.toContain('>끝<');
    expect(html.match(/class="show-all-thumb /g)).toHaveLength(7);
    // Only the second play of the song is the live one.
    expect(html.match(/show-all-thumb on/g)).toHaveLength(1);
    expect(html).toMatch(/show-all-thumb on [^"]*" aria-label="슬라이드 7 \(Born again\)"/);
  });
});
