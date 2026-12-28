import { beforeEach, describe, expect, it } from 'vitest';
import {
  BEGINNER_STENO_CHECKPOINTS,
  STENO_PRACTICE_TARGETS,
  createDefaultCourseProgress,
  evaluateStenoPracticeInput,
  getCourseCompletionPercent,
  loadStenoCourseProgress,
  resetStenoCourseProgress,
  saveStenoCourseProgress,
  toggleCheckpointCompleted,
} from './stenoCourse';

describe('stenoCourse', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('starts with 0% completion and persists checkpoint toggles', () => {
    const initial = createDefaultCourseProgress();
    expect(getCourseCompletionPercent(initial)).toBe(0);

    const afterOne = toggleCheckpointCompleted(initial, 'device-setup', true);
    expect(afterOne.completedIds).toEqual(['device-setup']);
    expect(getCourseCompletionPercent(afterOne)).toBe(
      Math.round((1 / BEGINNER_STENO_CHECKPOINTS.length) * 100),
    );

    const reloaded = loadStenoCourseProgress();
    expect(reloaded.completedIds).toEqual(['device-setup']);
  });

  it('evaluates both translated word and steno chord inputs', () => {
    const bookTarget = STENO_PRACTICE_TARGETS.find((t) => t.word === 'book')!;
    expect(evaluateStenoPracticeInput('book', bookTarget)).toEqual({
      matched: true,
      mode: 'word',
    });
    expect(evaluateStenoPracticeInput(' pwaobg ', bookTarget)).toEqual({
      matched: true,
      mode: 'chord',
    });
    expect(evaluateStenoPracticeInput('wrong', bookTarget)).toEqual({
      matched: false,
      mode: 'none',
    });
  });

  it('resets course progress cleanly', () => {
    const saved = saveStenoCourseProgress({
      deviceMode: 'qwerty-practice',
      completedIds: ['device-setup', 'home-position'],
      completedPracticeWords: ['book'],
      updatedAt: new Date().toISOString(),
    });
    expect(saved.completedIds).toHaveLength(2);

    const reset = resetStenoCourseProgress();
    expect(reset.completedIds).toEqual([]);
    expect(reset.completedPracticeWords).toEqual([]);
    expect(reset.deviceMode).toBe('plover-nkro');
  });
});
