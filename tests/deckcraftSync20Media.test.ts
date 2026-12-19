// DeckCraft sync 20, editor media playback (9010ac38, b826466e, c4833ed5, a6fe958d, 3f9dca6c, f18dab52; #2328,
// #2329): a clip played in the editor stops when the current slide changes — even onto a slide whose clip has the
// same object id — and when the selection changes and leaves it out. It is judged against the slide and selection
// recorded when it started; while it plays on, the saved selection advances to the latest one; selections compare
// as sets.
import { describe, expect, it } from 'vitest';
import { editorPlace, judgeEditorClip, judgeEditorClips, sameSelection, type EditorPlace } from '../src/domain/editorMediaStop';

const at = (slide: string | null, ...sel: string[]) => editorPlace(slide, sel);

describe('editor media stop rules (DeckCraft 9010ac38)', () => {
  it('a slide change stops the clip, even when the new slide has a clip with the same id (#2329)', () => {
    expect(judgeEditorClip('v', at('s1', 'v'), at('s2', 'v')).stop).toBe(true);
    expect(judgeEditorClip('v', at('s1', 'v'), at(null, 'v')).stop).toBe(true);
  });
  it('deselecting the clip stops it; selecting it with other objects does not (#2328)', () => {
    expect(judgeEditorClip('v', at('s1', 'v'), at('s1')).stop).toBe(true);
    expect(judgeEditorClip('v', at('s1', 'v'), at('s1', 'box')).stop).toBe(true);
    expect(judgeEditorClip('v', at('s1', 'v'), at('s1', 'v', 'box')).stop).toBe(false);
  });
  it('a clip started without being selected plays until the selection changes', () => {
    expect(judgeEditorClip('v', at('s1'), at('s1')).stop).toBe(false);
    expect(judgeEditorClip('v', at('s1', 'box'), at('s1', 'box')).stop).toBe(false);
    expect(judgeEditorClip('v', at('s1', 'box'), at('s1', 'other')).stop).toBe(true);
  });
  it('a clip no longer on the slide (deleted) stops', () => {
    expect(judgeEditorClip('v', at('s1', 'v'), at('s1', 'v'), false).stop).toBe(true);
  });
});

describe('judged against where it started (DeckCraft b826466e, a6fe958d, 3f9dca6c, f18dab52)', () => {
  it('a clip started right after a slide and selection change keeps playing', () => {
    // Slide 2 opened, the clip selected and started before any judgement: its start place is slide 2.
    const started = at('s2', 'v');
    expect(judgeEditorClip('v', started, at('s2', 'v')).stop).toBe(false);
  });
  it('the start place, not the previous judgement, decides a later slide change', () => {
    const r = judgeEditorClip('v', at('s1', 'v'), at('s1', 'v'));
    expect(r.keep.slideId).toBe('s1');
    expect(judgeEditorClip('v', r.keep, at('s2', 'v')).stop).toBe(true);
  });
});

describe('the saved selection advances while a clip plays on (DeckCraft c4833ed5)', () => {
  it('started with nothing selected, then selected and deselected, the clip stops', () => {
    let saved: EditorPlace = at('s1');
    const r1 = judgeEditorClip('v', saved, at('s1', 'v'));
    expect(r1.stop).toBe(false);
    saved = r1.keep;
    expect(saved.selection).toEqual(['v']);
    expect(judgeEditorClip('v', saved, at('s1')).stop).toBe(true);
  });
});

describe('selections compare as sets (DeckCraft f18dab52)', () => {
  it('the same objects in another order (or repeated) are the same selection', () => {
    expect(sameSelection(['a', 'b'], ['b', 'a', 'b'])).toBe(true);
    expect(sameSelection(['a'], ['a', 'b'])).toBe(false);
    expect(editorPlace('s', ['b', 'a', 'b']).selection).toEqual(['a', 'b']);
    // A clip started unselected with a and b selected plays on when they are reselected in another order.
    expect(judgeEditorClip('v', at('s1', 'a', 'b'), at('s1', 'b', 'a')).stop).toBe(false);
  });
});

describe('judging every editor clip at once', () => {
  it('stops those the change leaves out and keeps the rest with the latest selection', () => {
    const clips = new Map<string, EditorPlace>([['v', at('s1', 'v', 'a')], ['a', at('s1', 'v', 'a')], ['gone', at('s1', 'v', 'a')]]);
    const { stop, keep } = judgeEditorClips(clips, at('s1', 'a'), (id) => id !== 'gone');
    expect(stop.sort()).toEqual(['gone', 'v']);
    expect([...keep.keys()]).toEqual(['a']);
    expect(keep.get('a')).toEqual({ slideId: 's1', selection: ['a'] });
  });
  it('a slide change stops them all', () => {
    const clips = new Map<string, EditorPlace>([['v', at('s1', 'v')], ['a', at('s1')]]);
    expect(judgeEditorClips(clips, at('s2', 'v')).stop.sort()).toEqual(['a', 'v']);
  });
});
