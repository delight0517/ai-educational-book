import { describe, expect, it } from 'vitest';
import { buildMeaningCards, shuffleCards } from '@/services/quiz/benjaminFranklin';

describe('Benjamin Franklin meaning cards', () => {
  it('turns source paragraphs into ordered cards and related color groups', () => {
    const cards = buildMeaningCards(
      'A seed rests in the earth.\n\nRain softens the soil.\n\nA root grows downward.\n\nA shoot reaches the light.',
    );

    expect(cards.map((card) => card.text)).toEqual([
      'A seed rests in the earth.',
      'Rain softens the soil.',
      'A root grows downward.',
      'A shoot reaches the light.',
    ]);
    expect(cards.map((card) => card.group)).toEqual([0, 0, 0, 1]);
  });

  it('splits long unformatted prose at sentence boundaries into usable cards', () => {
    const text = Array.from(
      { length: 8 },
      (_, i) => `Sentence number ${i + 1} explains a step in the process.`,
    ).join(' ');
    const cards = buildMeaningCards(text, 120);

    expect(cards.length).toBeGreaterThan(1);
    expect(cards.map((card) => card.text).join(' ')).toBe(text);
    expect(cards.every((card) => card.text.length <= 120)).toBe(true);
  });

  it('shuffles without mutating the source list', () => {
    const cards = buildMeaningCards('First step.\n\nSecond step.\n\nThird step.');
    const original = [...cards];
    let next = 0;
    const shuffled = shuffleCards(cards, () => [0.9, 0.1, 0.5][next++] ?? 0.5);

    expect(cards).toEqual(original);
    expect(shuffled).toHaveLength(cards.length);
    expect(shuffled.map((card) => card.id).sort()).toEqual(cards.map((card) => card.id).sort());
  });
});
