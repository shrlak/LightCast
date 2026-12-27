// DeckCraft 2bbfa3e2, 7fdbcd48, 015a4201, 7ec78df6, 41880036, 98d1dfb7, 0f9c1747, 0b7bf195, 3189fd66,
// c24490d0, 8a000370: the Outline view keeps each paragraph's formatting when its text is edited,
// lines are inserted, reindented, moved or removed; empty lines keep their style; explicit margins
// shift with levels.
import { describe, expect, it } from 'vitest';
import type { ElementParagraph, SlideElement } from '../src/domain/types';
import { editLineRuns, outlineElementPatch, outlineIndent, outlineSlideTextPatch, outlineText } from '../src/domain/outlineEdit';
import { INDENT_PX } from '../src/domain/textFormat';

const box = (more: Partial<SlideElement>): SlideElement => ({ id: 'b', kind: 'text', x: 0, y: 0, w: 100, h: 50, ...more });
const paraBox = (paragraphs: ElementParagraph[]) => box({ text: paragraphs.map((p) => p.text).join('\n'), paragraphs });
const apply = (el: SlideElement, value: string) => ({ ...el, ...outlineElementPatch(el, value) });

describe('outline text with levels', () => {
  it('shows one leading tab per level for boxes with paragraphs, plain text otherwise', () => {
    expect(outlineText(paraBox([{ text: 'A' }, { text: 'B', level: 2 }]))).toBe('A\n\t\tB');
    expect(outlineText(box({ text: 'A\nB' }))).toBe('A\nB');
  });

  it('Tab / Shift+Tab indent the touched lines and keep the selection on the text', () => {
    expect(outlineIndent('A\nB\nC', 2, 5, false)).toEqual({ value: 'A\n\tB\n\tC', start: 3, end: 7 });
    expect(outlineIndent('A\n\tB', 4, 4, true)).toEqual({ value: 'A\nB', start: 3, end: 3 });
    expect(outlineIndent('A', 0, 0, true)).toBeNull();
  });
});

describe('editing keeps each paragraph (2bbfa3e2, 7fdbcd48)', () => {
  const styled = () => paraBox([
    { text: 'One', bold: true, runs: [{ text: 'One', bold: true }] },
    { text: 'Two', level: 1, color: '#f00', runs: [{ text: 'T' }, { text: 'wo', italic: true }] },
    { text: 'Three', marginLeft: 9 },
    { text: 'Four', align: 'center' },
  ]);

  it('removing a line keeps the others exactly', () => {
    const el = styled();
    const out = apply(el, '\tTwo\nThree\nFour');
    expect(out.paragraphs).toEqual(el.paragraphs!.slice(1));
    expect(out.text).toBe('Two\nThree\nFour');
    expect(out.runs).toBeUndefined();
  });

  it('identical lines match at their own levels', () => {
    const el = paraBox([{ text: 'Task', bold: true }, { text: 'Task', level: 1, italic: true }]);
    expect(apply(el, '\tTask').paragraphs).toEqual([el.paragraphs![1]]);
  });

  it('an edited line keeps its paragraph and runs; typed text takes the format at the edit point', () => {
    const out = apply(styled(), 'One\n\tTwos!\nThree\nFour');
    expect(out.paragraphs![1]).toEqual({ text: 'Twos!', level: 1, color: '#f00', runs: [{ text: 'T' }, { text: 'wos!', italic: true }] });
    expect(editLineRuns([{ text: 'ab', bold: true }, { text: 'cd' }], 'abcd', 'Xabcd')).toEqual([{ text: 'Xab', bold: true }, { text: 'cd' }]);
    expect(editLineRuns([{ text: 'ab', bold: true }, { text: 'cd' }], 'abcd', 'zz')).toEqual([{ text: 'zz', bold: true }]);
  });

  it('a line inserted after another takes its paragraph and its end format, at the start the first line\'s', () => {
    const el = paraBox([{ text: 'Head', fontSize: 40, startAt: 3, list: 'number', runs: [{ text: 'He' }, { text: 'ad', color: '#0f0' }] }]);
    const after = apply(el, 'Head\nNew');
    expect(after.paragraphs![0]).toBe(el.paragraphs![0]);
    expect(after.paragraphs![1]).toEqual({ text: 'New', fontSize: 40, list: 'number', runs: [{ text: 'New', color: '#0f0' }] });
    const before = apply(el, 'New\nHead');
    expect(before.paragraphs![0]).toEqual({ text: 'New', fontSize: 40, list: 'number' });
    expect(before.paragraphs![1]).toBe(el.paragraphs![0]);
  });

  it('a line split by Enter keeps its format on both halves', () => {
    const el = box({ text: 'Hello world', runs: [[{ text: 'Hello world', bold: true }]] });
    const out = apply(el, 'Hello\n world');
    expect(out.runs).toEqual([[{ text: 'Hello', bold: true }], [{ text: ' world', bold: true }]]);
    expect(out.paragraphs).toBeUndefined();
  });

  it('boxes without paragraphs keep their line runs across insertions and removals', () => {
    const el = box({ text: 'A\nB\nC', runs: [[{ text: 'A', bold: true }], [{ text: 'B', italic: true }], [{ text: 'C', underline: true }]] });
    expect(apply(el, 'A\nC').runs).toEqual([[{ text: 'A', bold: true }], [{ text: 'C', underline: true }]]);
    expect(apply(el, 'X\nA\nB\nC').runs![1]).toEqual([{ text: 'A', bold: true }]);
  });

  it('the slide\'s own text keeps its runs per line', () => {
    const slide = { text: 'A\nB', textRuns: [[{ text: 'A', bold: true }], [{ text: 'B', italic: true }]] };
    expect(outlineSlideTextPatch(slide, 'B')).toEqual({ text: 'B', textRuns: [[{ text: 'B', italic: true }]] });
    expect(outlineSlideTextPatch(slide, 'A\nB!')).toEqual({ text: 'A\nB!', textRuns: [[{ text: 'A', bold: true }], [{ text: 'B!', italic: true }]] });
  });
});

describe('reindenting and moving sections (7fdbcd48, 015a4201, 7ec78df6, 41880036, 98d1dfb7, 0f9c1747, 0b7bf195, 3189fd66, c24490d0)', () => {
  it('a reindented line keeps its formatting', () => {
    const el = paraBox([{ text: 'A' }, { text: 'Child', italic: true, runs: [{ text: 'Ch', bold: true }, { text: 'ild' }] }]);
    expect(apply(el, 'A\n\tChild').paragraphs![1]).toEqual({ ...el.paragraphs![1], level: 1 });
  });

  it('moving a section keeps duplicate lines\' styles under their own headings', () => {
    const el = paraBox([
      { text: 'A' }, { text: 'Task', level: 1, bold: true },
      { text: 'B' }, { text: 'Section', level: 1 }, { text: 'Task', level: 1, italic: true },
    ]);
    const p = el.paragraphs!;
    expect(apply(el, 'B\n\tSection\n\tTask\nA\n\tTask').paragraphs).toEqual([p[2], p[3], p[4], p[0], p[1]]);
  });

  it('an exact moved line wins over a similar edit, and the edit keeps the line it came from', () => {
    const el = paraBox([{ text: 'A' }, { text: 'Apple', level: 1, bold: true }, { text: 'B' }, { text: 'Zebra', level: 1, italic: true }]);
    const out = apply(el, 'B\n\tApple\nA\n\tZebras').paragraphs!;
    expect(out[1]).toBe(el.paragraphs![1]);
    expect(out[3]).toEqual({ text: 'Zebras', level: 1, italic: true });
  });

  it('a section edited after a move keeps its children', () => {
    const el = paraBox([{ text: 'A', color: '#111' }, { text: 'a1', level: 1, bold: true }, { text: 'B', color: '#222' }, { text: 'b1', level: 1, italic: true }]);
    const out = apply(el, 'B!\n\tb1\nA\n\ta1').paragraphs!;
    expect(out[0]).toEqual({ text: 'B!', color: '#222' });
    expect(out.slice(1)).toEqual([el.paragraphs![3], el.paragraphs![0], el.paragraphs![1]]);
  });
});

describe('margins and empty lines (8a000370, 98d1dfb7)', () => {
  it('an explicit margin shifts with the level, stopping at zero', () => {
    const el = paraBox([{ text: 'Title', marginLeft: 8 }]);
    const child = apply(el, 'Title\n\tChild');
    expect(child.paragraphs![1]).toEqual({ text: 'Child', marginLeft: 8 + INDENT_PX, level: 1 });
    const promoted = apply(paraBox([{ text: 'Title' }, { text: 'Child', level: 1, marginLeft: 8 }]), 'Title\nChild');
    expect(promoted.paragraphs![1]).toEqual({ text: 'Child', marginLeft: 0 });
  });

  it('an inherited margin (no marginLeft) is left to the level', () => {
    const out = apply(paraBox([{ text: 'Title' }]), 'Title\n\tChild');
    expect(out.paragraphs![1]).toEqual({ text: 'Child', level: 1 });
  });

  it('a line left empty keeps its format, and text typed again gets it back', () => {
    for (const v of ['', '\t']) {
      const el = paraBox([{ text: 'Title', fontSize: 40, runs: [{ text: 'Title', bold: true }] }]);
      const empty = apply(el, v);
      expect(empty.paragraphs![0].text).toBe('');
      expect(empty.paragraphs![0].fontSize).toBe(40);
      expect(empty.paragraphs![0].runs).toEqual([{ text: '', bold: true }]);
      expect(apply(empty, 'Again').paragraphs![0].runs).toEqual([{ text: 'Again', bold: true }]);
    }
    const plain = box({ text: 'A\nB', runs: [[{ text: 'A', bold: true }], [{ text: 'B' }]] });
    const emptied = apply(plain, '\nB');
    expect(emptied.runs![0]).toEqual([{ text: '', bold: true }]);
    expect(apply(emptied, 'Z\nB').runs![0]).toEqual([{ text: 'Z', bold: true }]);
  });

  it('nothing changes when the outline text is the same', () => {
    const el = paraBox([{ text: 'A', level: 1 }]);
    expect(outlineElementPatch(el, '\tA')).toEqual({});
  });
});
