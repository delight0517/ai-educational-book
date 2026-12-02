import { normalizeWordKey } from './entry';
import { getRankCutoff, canTokenizeSource } from '@/services/wordlens/difficulty';
import { planGlosses } from '@/services/wordlens/planner';
import type { GlossSource, WordLensSourceLang } from '@/services/wordlens/types';

export type VocabularyDifficulty = 'low' | 'medium' | 'high';

export interface ExtractedVocabularyWord {
  word: string;
  key: string;
  rank: number;
  difficulty: VocabularyDifficulty;
  hint: string;
  occurrences: string[];
}

export interface PdfVocabularyOptions {
  sourceLang: WordLensSourceLang;
  /** Chinese text requires the same Jieba segmenter used by Word Lens. */
  cutZh?: (text: string) => string[];
  maxOccurrencesPerWord?: number;
}

const sentenceAt = (text: string, start: number, end: number): string => {
  const left = Math.max(
    text.lastIndexOf('.', start - 1),
    text.lastIndexOf('!', start - 1),
    text.lastIndexOf('?', start - 1),
    text.lastIndexOf('。', start - 1),
    text.lastIndexOf('！', start - 1),
    text.lastIndexOf('？', start - 1),
    text.lastIndexOf('\n', start - 1),
  );
  const stops = ['.', '!', '?', '。', '！', '？', '\n']
    .map((mark) => text.indexOf(mark, end))
    .filter((at) => at >= 0);
  const right = stops.length ? Math.min(...stops) : text.length;
  return text
    .slice(left + 1, right + 1)
    .replace(/\s+/gu, ' ')
    .trim();
};

/**
 * Extracts only words represented in a local Word Lens rank pack. The three
 * bands are approximated from the same frequency cutoffs used by inline hints:
 * A1+ words are low, B1+ words medium, and C1+ words high difficulty.
 */
export const extractPdfVocabulary = (
  text: string,
  source: GlossSource,
  { sourceLang, cutZh, maxOccurrencesPerWord = 8 }: PdfVocabularyOptions,
): ExtractedVocabularyWord[] => {
  if (!text.trim() || !canTokenizeSource(sourceLang)) return [];

  const lowCutoff = getRankCutoff(sourceLang, 1);
  const mediumCutoff = getRankCutoff(sourceLang, 3);
  const highCutoff = getRankCutoff(sourceLang, 5);
  const occurrences = planGlosses(text, source, {
    sourceLang,
    rankCutoff: lowCutoff,
    cutZh,
    maxOccurrences: 20_000,
  });
  const words = new Map<string, ExtractedVocabularyWord>();

  for (const occurrence of occurrences) {
    const key = normalizeWordKey(source.lemma?.(occurrence.word) ?? occurrence.word);
    if (!key) continue;
    const entry = source.lookup(occurrence.word);
    if (!entry || !Number.isFinite(entry.rank) || entry.rank >= Number.MAX_SAFE_INTEGER) continue;

    const difficulty: VocabularyDifficulty =
      entry.rank >= highCutoff ? 'high' : entry.rank >= mediumCutoff ? 'medium' : 'low';
    const current = words.get(key);
    const sentence = sentenceAt(text, occurrence.start, occurrence.end);
    if (current) {
      if (
        current.occurrences.length < maxOccurrencesPerWord &&
        sentence &&
        !current.occurrences.includes(sentence)
      ) {
        current.occurrences.push(sentence);
      }
      if (entry.rank > current.rank) current.rank = entry.rank;
      if (difficulty === 'high' || (difficulty === 'medium' && current.difficulty === 'low')) {
        current.difficulty = difficulty;
      }
      continue;
    }

    words.set(key, {
      word: source.lemma?.(occurrence.word) ?? occurrence.word,
      key,
      rank: entry.rank,
      difficulty,
      hint: occurrence.gloss,
      occurrences: sentence ? [sentence] : [],
    });
  }

  return [...words.values()].sort((a, b) => b.rank - a.rank || a.word.localeCompare(b.word));
};
