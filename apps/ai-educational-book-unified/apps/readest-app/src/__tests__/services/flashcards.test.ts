import { describe, expect, it } from 'vitest';
import {
  dueCards,
  makeCard,
  mergeStudyCards,
  parseCardRows,
  parseStudyFile,
  quizOptions,
  rateCard,
} from '@/services/flashcards';

describe('study cards', () => {
  it('trims inputs and rejects empty cards', () => {
    const card = makeCard('  질문 ', ' 답  ', ' 한국어 ');
    expect([card.front, card.back, card.deck]).toEqual(['질문', '답', '한국어']);
    expect(() => makeCard(' ', '답', '')).toThrow();
  });

  it('schedules retries and longer reviews without mutating the original', () => {
    const card = makeCard('Q', 'A', 'deck');
    const now = 1_000_000;
    const again = rateCard(card, 'again', now);
    const good = rateCard(card, 'good', now);
    expect(again.dueAt).toBe(now + 60_000);
    expect(good.dueAt).toBe(now + 3 * 86_400_000);
    expect(good.reviews).toBe(1);
    expect(card.reviews).toBe(0);
    expect(dueCards([again, good], now + 60_000)).toEqual([again]);
    expect(dueCards([again], now + 60_000, 'other')).toEqual([]);
  });

  it('validates backup files and preserves existing IDs on import', () => {
    const card = makeCard('Q', 'A', 'deck');
    const file = JSON.stringify({ version: 1, cards: [card] });
    expect(parseStudyFile(file).cards).toEqual([card]);
    expect(() => parseStudyFile(JSON.stringify({ version: 1, cards: [card, card] }))).toThrow();
    expect(() =>
      parseStudyFile(JSON.stringify({ version: 1, cards: [{ ...card, dueAt: null }] })),
    ).toThrow();
    expect(mergeStudyCards([card], [{ ...card, back: 'changed' }])).toEqual([card]);
  });

  it('imports tab-separated rows and rejects incomplete batches', () => {
    expect(parseCardRows('Q\tA\nQ2\tA2', 'deck')).toHaveLength(2);
    expect(() => parseCardRows('Q\tA\nbroken', 'deck')).toThrow();
  });

  it('offers distinct answers and includes the correct one once', () => {
    const card = makeCard('Q', 'A', 'deck');
    const options = quizOptions(card, [
      card,
      makeCard('Q2', 'B', 'deck'),
      makeCard('Q3', 'B', 'deck'),
    ]);
    expect(options.sort()).toEqual(['A', 'B']);
  });
});
