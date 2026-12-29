export const FLASHCARD_FILE = 'study-cards.json';
const DAY = 86_400_000;

export type Rating = 'again' | 'hard' | 'good' | 'easy';
export interface StudyCard {
  id: string;
  front: string;
  back: string;
  deck: string;
  source?: string;
  createdAt: number;
  dueAt: number;
  intervalDays: number;
  reviews: number;
  lastReviewedAt?: number;
}
export interface StudyFile {
  version: 1;
  cards: StudyCard[];
}

export function makeCard(front: string, back: string, deck: string, source?: string): StudyCard {
  const question = front.trim();
  const answer = back.trim();
  if (!question || !answer) throw new Error('질문과 답을 입력하세요.');
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    front: question,
    back: answer,
    deck: deck.trim() || '기본',
    ...(source ? { source } : {}),
    createdAt: now,
    dueAt: now,
    intervalDays: 0,
    reviews: 0,
  };
}

// Short retries stay in today's queue after a minute. Other ratings use elapsed days.
export function rateCard(card: StudyCard, rating: Rating, now: number): StudyCard {
  const intervalDays =
    rating === 'again'
      ? 0
      : rating === 'hard'
        ? Math.max(1, Math.round(card.intervalDays * 1.2))
        : rating === 'good'
          ? Math.max(3, Math.round(card.intervalDays * 2))
          : Math.max(7, Math.round(card.intervalDays * 3));
  return {
    ...card,
    intervalDays,
    reviews: card.reviews + 1,
    lastReviewedAt: now,
    dueAt: now + (intervalDays ? intervalDays * DAY : 60_000),
  };
}

export function dueCards(cards: StudyCard[], now: number, deck = ''): StudyCard[] {
  return cards
    .filter((card) => (!deck || card.deck === deck) && card.dueAt <= now)
    .sort((a, b) => a.dueAt - b.dueAt || a.createdAt - b.createdAt);
}

export function parseStudyFile(text: string): StudyFile {
  const value: unknown = JSON.parse(text);
  if (
    !value ||
    typeof value !== 'object' ||
    !('version' in value) ||
    value.version !== 1 ||
    !('cards' in value) ||
    !Array.isArray(value.cards)
  )
    throw new Error('카드 파일 형식이 올바르지 않습니다.');
  const ids = new Set<string>();
  for (const card of value.cards) {
    if (
      !card ||
      typeof card !== 'object' ||
      typeof card.id !== 'string' ||
      !card.id ||
      ids.has(card.id) ||
      typeof card.front !== 'string' ||
      !card.front.trim() ||
      typeof card.back !== 'string' ||
      !card.back.trim() ||
      typeof card.deck !== 'string' ||
      !card.deck.trim() ||
      !Number.isFinite(card.createdAt) ||
      !Number.isFinite(card.dueAt) ||
      !Number.isInteger(card.intervalDays) ||
      card.intervalDays < 0 ||
      !Number.isInteger(card.reviews) ||
      card.reviews < 0 ||
      (card.source !== undefined && typeof card.source !== 'string') ||
      (card.lastReviewedAt !== undefined && !Number.isFinite(card.lastReviewedAt))
    ) {
      throw new Error('유효하지 않거나 중복된 카드가 있습니다.');
    }
    ids.add(card.id);
  }
  return value as StudyFile;
}

export function mergeStudyCards(existing: StudyCard[], incoming: StudyCard[]): StudyCard[] {
  const ids = new Set(existing.map((card) => card.id));
  return [
    ...existing,
    ...incoming.filter((card) => {
      if (ids.has(card.id)) return false;
      ids.add(card.id);
      return true;
    }),
  ];
}

export function quizOptions(card: StudyCard, cards: StudyCard[]): string[] {
  const wrong = [
    ...new Set(cards.map((item) => item.back).filter((back) => back !== card.back)),
  ].slice(0, 3);
  // Stable placement while the question is displayed.
  const index =
    [...card.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % (wrong.length + 1);
  wrong.splice(index, 0, card.back);
  return wrong;
}

/** One tab-separated question and answer per line. Reject incomplete rows together. */
export function parseCardRows(text: string, deck: string): StudyCard[] {
  const rows = text.split(/\r?\n/).filter((line) => line.trim());
  if (!rows.length) throw new Error('가져올 질문과 답을 입력하세요.');
  const pairs = rows.map((line, index) => {
    const parts = line.split('\t');
    if (parts.length !== 2 || !parts[0]?.trim() || !parts[1]?.trim()) {
      throw new Error(`${index + 1}번째 줄에 질문과 답을 탭으로 구분하세요.`);
    }
    return [parts[0], parts[1]] as const;
  });
  return pairs.map(([front, back]) => makeCard(front, back, deck));
}
