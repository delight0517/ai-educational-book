import { describe, expect, it } from 'vitest';
import { extractPdfVocabulary } from '@/services/vocabulary/pdfExtraction';
import type { GlossEntry, GlossSource } from '@/services/wordlens/types';

const entries: Record<string, GlossEntry> = {
  common: { rank: 400, gloss: 'common' },
  learner: { rank: 2500, gloss: 'learner hint' },
  analysis: { rank: 7000, gloss: 'analysis hint' },
  epistemology: { rank: 17000, gloss: 'advanced hint' },
};

const source: GlossSource = {
  lookup: (word) => {
    const key = word.toLowerCase();
    return entries[key] ?? entries[key.replace(/s$/u, '')] ?? null;
  },
  lemma: (word) => (word.toLowerCase() === 'learners' ? 'learner' : word.toLowerCase()),
};

describe('extractPdfVocabulary', () => {
  it('ranks known difficult words into three bands and keeps their source sentences', () => {
    const result = extractPdfVocabulary(
      'A common term. The learner studies analysis. Epistemology explains knowledge.',
      source,
      { sourceLang: 'en' },
    );

    expect(result.map(({ word, difficulty }) => [word, difficulty])).toEqual([
      ['epistemology', 'high'],
      ['analysis', 'medium'],
      ['learner', 'low'],
    ]);
    expect(result[0]?.hint).toBe('advanced hint');
    expect(result[1]?.occurrences).toEqual(['The learner studies analysis.']);
  });

  it('merges inflected forms by their lemma and limits saved context sentences', () => {
    const result = extractPdfVocabulary(
      'The learner studies. Several learners practice. Learners review again.',
      source,
      { sourceLang: 'en', maxOccurrencesPerWord: 2 },
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.word).toBe('learner');
    expect(result[0]?.occurrences).toHaveLength(2);
  });

  it('requires a segmenter for Chinese and rejects unsupported source scripts', () => {
    expect(extractPdfVocabulary('知识学习', source, { sourceLang: 'zh' })).toEqual([]);
    expect(extractPdfVocabulary('어휘 학습', source, { sourceLang: 'ko' })).toEqual([]);
  });
});
