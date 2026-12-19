// DeckCraft sync 20, files: a failed save stays actionable with the standard prompt (dc461cc6, d4bdc901, 56420f7c,
// be4ca312, 4867a110, e6541fcc, 4658cf94, 24b73690); Escape dismisses it (a5085bd2); a failure another prompt
// already reports gets no second alert (6184b917). The open-flow commits (02c92eb4, 38d5d372, aa3b3d02, 2682662b,
// 98fa6668, 0f853845) have no counterpart: LightCast opens a file by importing it into the one library, with no
// background opens or deferred document activation.
import { describe, expect, it } from 'vitest';
import { SAVE_FAILURE_ANSWERS, SAVE_FAILURE_REASON, SAVE_FAILURE_TITLE, nextSaveFailure, saveFailureKey, type SaveFailure } from '../src/domain/saveFailure';

describe('the save-failure prompt (DeckCraft dc461cc6, be4ca312)', () => {
  it('uses PowerPoint\'s Korean wording and offers retry, another place and cancel', () => {
    expect(SAVE_FAILURE_TITLE).toBe('파일을 저장하지 못했습니다.');
    expect(SAVE_FAILURE_ANSWERS.map((a) => a.label)).toEqual(['다시 시도', '다른 이름으로 저장…', '취소']);
  });

  it('opens on a failed save and clears when a save lands', () => {
    const f = nextSaveFailure(null, { type: 'failed' });
    expect(f).toEqual({ reason: SAVE_FAILURE_REASON, open: true, attempts: 1 });
    expect(nextSaveFailure(f, { type: 'saved' })).toBeNull();
    expect(nextSaveFailure(null, { type: 'saved' })).toBeNull();
  });

  it('stays open after a failed retry, with the new reason (d4bdc901, 56420f7c)', () => {
    const f = nextSaveFailure(null, { type: 'failed' });
    const again = nextSaveFailure(f, { type: 'failed', retry: true, reason: 'QuotaExceededError' });
    expect(again).toEqual({ reason: 'QuotaExceededError', open: true, attempts: 2 });
  });

  it('a dismissed prompt is not reopened by the next automatic save failing, only by retry or a new failure run', () => {
    let f: SaveFailure | null = nextSaveFailure(null, { type: 'failed' });
    f = nextSaveFailure(f, { type: 'dismiss' });
    expect(f?.open).toBe(false);
    expect(nextSaveFailure(f, { type: 'failed' })?.open).toBe(false);
    expect(nextSaveFailure(f, { type: 'failed', retry: true })?.open).toBe(true);
    // Saved again, then a new failure: a fresh prompt.
    expect(nextSaveFailure(nextSaveFailure(f, { type: 'saved' }), { type: 'failed' })?.open).toBe(true);
  });

  it('saving a copy elsewhere closes the prompt but keeps the failure known', () => {
    const f = nextSaveFailure(nextSaveFailure(null, { type: 'failed' }), { type: 'savedElsewhere' });
    expect(f).toMatchObject({ open: false, attempts: 1 });
  });
});

describe('Escape and duplicate alerts (DeckCraft a5085bd2, 6184b917)', () => {
  it('Escape cancels the warning; other keys do nothing', () => {
    expect(saveFailureKey('Escape')).toBe('cancel');
    expect(saveFailureKey('Enter')).toBeNull();
  });

  it('a failure another prompt already shows is not alerted a second time', () => {
    const f = nextSaveFailure(nextSaveFailure(null, { type: 'failed' }), { type: 'reportedElsewhere' });
    expect(f?.open).toBe(false);
    expect(nextSaveFailure(f, { type: 'failed' })?.open).toBe(false);
    expect(nextSaveFailure(null, { type: 'reportedElsewhere' })).toBeNull();
  });
});
