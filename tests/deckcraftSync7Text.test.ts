// DeckCraft 74591ab..7c5bbed, text: Tab at a paragraph start changes the list level (402fcc09 / 0f6e8546), the
// Ctrl word and paragraph keys (already LightCast's, textEditing.ts), Delete Repeated Word refuses changed text
// (12604caa), Alt+digit leaves text being typed in alone (8974f3b9), the Tabs dialog's unit is the ruler's
// (b9185dec), an armed format painter can be turned off without a source (ribbon-w3), and the `?` placeholders'
// spaces in chart zero labels (64903b70; the engine's own test is in the vendored numfmt.rs / chart.rs).
import { describe, expect, it } from 'vitest';
import { deleteWord, paraDown, paraUp, tabLevelParas, toOffset, wordMove } from '../src/domain/textEditing';
import { INDENT_PX, MAX_LEVEL, shiftLevel } from '../src/domain/textFormat';
import { changeWord, repeatedWords, type SpellWord } from '../src/domain/spelling';
import { qatShortcut } from '../src/domain/qat';
import { DEFAULT_TAB, PX_PER_CM, pxToCm, rulerTicks } from '../src/domain/tabStops';
import { painterButtonEnabled } from '../src/domain/formatPainter';
import type { Slide, SlideElement } from '../src/domain/types';

describe('Tab at a paragraph start changes the list level (402fcc09, 0f6e8546)', () => {
  const paras = ['one', 'two', '', 'four'];
  it('the caret at a paragraph start, or a range, covers paragraphs; elsewhere Tab types a tab', () => {
    expect(tabLevelParas(paras, 0, 0)).toEqual([0, 0]);
    expect(tabLevelParas(paras, toOffset(paras, [1, 0]), toOffset(paras, [1, 0]))).toEqual([1, 1]);
    // An empty paragraph: its start is its end.
    expect(tabLevelParas(paras, toOffset(paras, [2, 0]), toOffset(paras, [2, 0]))).toEqual([2, 2]);
    // Inside a word: a tab character.
    expect(tabLevelParas(paras, 2, 2)).toBeNull();
    // A range inside one paragraph changes its level, as in PowerPoint.
    expect(tabLevelParas(paras, 1, 2)).toEqual([0, 0]);
    // A range over paragraphs, either way round.
    expect(tabLevelParas(paras, toOffset(paras, [3, 2]), 1)).toEqual([0, 3]);
    // A triple-clicked paragraph (with its mark) ends at the next one's start, which stays out.
    expect(tabLevelParas(paras, 0, toOffset(paras, [1, 0]))).toEqual([0, 0]);
  });

  const box = (more: Partial<SlideElement>): SlideElement => ({ id: 'b', kind: 'text', x: 0, y: 0, w: 600, h: 300, ...more }) as SlideElement;
  it('paragraphs go one level deeper or shallower, within 0-8', () => {
    const el = box({ text: 'a\nb\nc', paragraphs: [{ text: 'a' }, { text: 'b', level: 1 }, { text: 'c' }] });
    expect(shiftLevel(el, 0, 1, false)?.paragraphs).toEqual([{ text: 'a', level: 1 }, { text: 'b', level: 2 }, { text: 'c' }]);
    expect(shiftLevel(el, 1, 1, true)?.paragraphs).toEqual([{ text: 'a' }, { text: 'b' }, { text: 'c' }]);
    // Shift+Tab at the top level changes nothing (and types no tab).
    expect(shiftLevel(el, 0, 0, true)).toBeNull();
    const deep = box({ paragraphs: [{ text: 'x', level: MAX_LEVEL }] });
    expect(shiftLevel(deep, 0, 0, false)).toBeNull();
  });
  it('a paragraph with its own left margin moves it by one indent', () => {
    const el = box({ paragraphs: [{ text: 'a', marginLeft: 54, firstIndent: -54 }] });
    expect(shiftLevel(el, 0, 0, false)?.paragraphs).toEqual([{ text: 'a', level: 1, marginLeft: 54 + INDENT_PX, firstIndent: -54 }]);
  });
  it('a box without its own paragraphs keeps one level: its indent', () => {
    expect(shiftLevel(box({ text: 'a\nb' }), 1, 1, false)).toEqual({ indent: 1 });
    expect(shiftLevel(box({ text: 'a', indent: 1 }), 0, 0, true)).toEqual({ indent: undefined });
    expect(shiftLevel(box({ text: 'a' }), 0, 0, true)).toBeNull();
  });
});

describe('Ctrl word and paragraph keys (402fcc09: already in LightCast)', () => {
  it('Ctrl+arrows move by PowerPoint word stops and paragraphs; Ctrl+Backspace deletes a word', () => {
    const paras = ['Hello big world', 'next'];
    expect(wordMove(paras, [0, 0], true)).toEqual([0, 6]);
    expect(wordMove(paras, [0, 15], true)).toEqual([1, 0]);
    expect(paraDown(paras, [0, 3])).toEqual([1, 0]);
    expect(paraUp(paras, [1, 2])).toEqual([1, 0]);
    expect(deleteWord(paras, [0, 10], false).edits).toEqual([{ from: [0, 6], to: [0, 10], text: '' }]);
  });
});

describe('Delete Repeated Word takes only the word it was found on (12604caa: already in LightCast)', () => {
  const slide = (text: string) => ({ id: 's', group: 'g', text }) as Slide;
  const hit = (text: string): SpellWord => {
    const r = repeatedWords(text)[0];
    return { slideId: 's', field: 'text', word: r.word, start: r.start, shown: r.shown, kind: 'repeat' };
  };
  it('deletes the repeat while it is there', () => {
    const h = hit('we go go now');
    expect(changeWord([slide('we go go now')], h, '')[0].text).toBe('we go now');
  });
  it('leaves text that changed since ("go go" became "go up")', () => {
    const h = hit('we go go now');
    expect(changeWord([slide('we go up now')], h, '')[0].text).toBe('we go up now');
  });
});

describe('Alt+digit while typing goes to the text (8974f3b9)', () => {
  const key = { altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, code: 'Digit2' };
  it('runs the toolbar button only when no text is being typed in', () => {
    expect(qatShortcut(key, false)).toBe(1);
    expect(qatShortcut(key, false, true)).toBeNull();
  });
});

describe('the Tabs dialog counts in the ruler\'s unit (b9185dec: already in LightCast)', () => {
  it('both show centimetres: the default tab is 2.54 cm, the ruler labels whole centimetres', () => {
    expect(pxToCm(DEFAULT_TAB)).toBeCloseTo(2.54, 5);
    const labelled = rulerTicks(0, 1440, 0).filter((t) => t.label);
    expect(labelled[0].px).toBeCloseTo(PX_PER_CM, 5);
  });
});

describe('an armed format painter can be turned off without a source (ribbon-w3)', () => {
  it('the 서식 복사 button needs a source to pick up, not to turn off', () => {
    expect(painterButtonEnabled(false, false)).toBe(false);
    expect(painterButtonEnabled(true, false)).toBe(true);
    expect(painterButtonEnabled(false, true)).toBe(true);
  });
});
