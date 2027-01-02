import { describe, expect, it } from 'vitest';

import {
  addEvent,
  buildAiPickPrompt,
  buildSignals,
  emptyState,
  featureStats,
  laterRecall,
  loadState,
  mayAutoOpen,
  parseAiPick,
  rankCandidates,
  type AutoNote,
  type AutoRecord,
  type AutoState,
} from './core';
import { addSeconds, pickVisible } from './immersion';

const NOW = Date.parse('2027-01-02T12:00:00+09:00');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const note = (over: Partial<AutoNote> = {}): AutoNote => ({
  id: 'n1',
  title: '비밀 일기',
  body: '핵심 개념을 내 말로 설명한다. '.repeat(10),
  updatedAt: new Date(NOW - HOUR).toISOString(),
  ...over,
});

const record = (over: Partial<AutoRecord> = {}): AutoRecord => ({
  noteId: 'n1',
  noteTitle: '비밀 일기',
  sectionTitle: 's1',
  prompt: 'q',
  userProse: 'a',
  confidence: 3,
  createdAt: NOW - 3 * DAY,
  nextReviewAt: NOW - HOUR,
  ...over,
});

const pick = (state: AutoState, notes: AutoNote[], records: AutoRecord[], ai = false) => {
  const { signals } = buildSignals(notes, 'n1', records, ai, NOW);
  return rankCandidates(featureStats(state, signals, records, NOW));
};

describe('auto mode core', () => {
  it('is off until the user turns it on, also after bad storage', () => {
    expect(loadState(null).enabled).toBe(false);
    expect(loadState('{broken').enabled).toBe(false);
    expect(loadState(JSON.stringify({ v: 1, enabled: true, events: [] })).enabled).toBe(true);
  });

  it('puts due reviews first and never offers what has nothing to work on', () => {
    expect(pick(emptyState(), [note()], [record()])[0]).toBe('review');
    const fresh = pick(emptyState(), [note()], []);
    expect(fresh).toEqual(['explain', 'quiz']);
    expect(pick(emptyState(), [note({ body: '' })], [])).toEqual(['mood']);
  });

  it('offers the root finder only for a weak answer with AI connected', () => {
    const weak = [record({ confidence: 2, createdAt: NOW - HOUR, nextReviewAt: NOW + DAY })];
    expect(pick(emptyState(), [note()], weak, false)).not.toContain('root');
    expect(pick(emptyState(), [note()], weak, true)[0]).toBe('root');
  });

  it('uses only the latest answer of each item', () => {
    const records = [
      record({ createdAt: NOW - 2 * DAY, confidence: 1 }),
      record({ createdAt: NOW - DAY, confidence: 4, nextReviewAt: NOW + 3 * DAY }),
    ];
    const { signals, weak } = buildSignals([note()], 'n1', records, true, NOW);
    expect(signals.dueCount).toBe(0);
    expect(weak).toBeNull();
  });

  it('waits before offering a skipped feature again', () => {
    const state = addEvent(emptyState(), { ts: NOW - HOUR, feature: 'review', type: 'skipped' });
    expect(pick(state, [note()], [record()])).not.toContain('review');
    const old = addEvent(emptyState(), { ts: NOW - 13 * HOUR, feature: 'review', type: 'skipped' });
    expect(pick(old, [note()], [record()])).toContain('review');
  });

  it('rests a feature that keeps not helping, then tries it again', () => {
    let state = emptyState();
    for (let i = 0; i < 6; i++) {
      state = addEvent(state, { ts: NOW - DAY - i, feature: 'quiz', type: 'unhelpful' });
    }
    expect(pick(state, [note()], [])).not.toContain('quiz');
    const { signals } = buildSignals([note()], 'n1', [], false, NOW + 20 * DAY);
    expect(rankCandidates(featureStats(state, signals, [], NOW + 20 * DAY))).toContain('quiz');
  });

  it('scores a use by how the same note goes the next day', () => {
    const ts = NOW - 2 * DAY;
    const practised = record({ createdAt: ts + 60_000 });
    const remembered = record({ createdAt: ts + DAY, confidence: 4 });
    const forgot = record({ createdAt: ts + DAY, confidence: 1 });
    const event = { ts, feature: 'quiz', type: 'auto' } as const;
    expect(laterRecall(event, [practised, remembered])).toBe(true);
    expect(laterRecall(event, [practised, forgot])).toBe(false);
    // Auto-opened and closed without answering anything earns no credit.
    expect(laterRecall(event, [remembered])).toBeNull();
    expect(
      laterRecall({ ts, feature: 'explain', type: 'started', noteId: 'n1' }, [remembered]),
    ).toBe(true);
  });

  it('switches the screen by itself at most once in four hours', () => {
    const state = addEvent(emptyState(), { ts: NOW - HOUR, feature: 'quiz', type: 'auto' });
    expect(mayAutoOpen(state, NOW)).toBe(false);
    expect(mayAutoOpen(state, NOW + 4 * HOUR)).toBe(true);
  });

  it('leans toward the screen this person gets absorbed in', () => {
    const due = [record()];
    const quizFan = buildSignals([note()], 'n1', due, false, NOW, { recall: 0, quiz: 60 });
    const stats = featureStats(emptyState(), quizFan.signals, due, NOW);
    const plain = buildSignals([note()], 'n1', due, false, NOW);
    const before = featureStats(emptyState(), plain.signals, due, NOW);
    const score = (list: typeof stats) => list.find((s) => s.feature === 'quiz')!.score;
    expect(score(stats) > score(before)).toBe(true);
  });

  it('keeps starters until enough is known, then the two most used screens', () => {
    expect(pickVisible({}, NOW)).toEqual({ visible: ['recall', 'night'], learned: false });
    let data = addSeconds({}, 'book', 900, NOW);
    data = addSeconds(data, 'quiz', 1200, NOW);
    data = addSeconds(data, 'recall', 100, NOW);
    expect(pickVisible(data, NOW)).toEqual({ visible: ['quiz', 'book'], learned: true });
    expect(pickVisible(data, NOW + 20 * DAY).learned).toBe(false);
  });

  it('sends the AI numbers only and accepts only a listed feature', () => {
    const { signals } = buildSignals([note()], 'n1', [record()], true, NOW);
    const stats = featureStats(emptyState(), signals, [record()], NOW);
    const prompt = buildAiPickPrompt(['review', 'quiz'], signals, stats);
    expect(prompt).not.toContain('비밀 일기');
    expect(prompt).not.toContain('핵심 개념');
    expect(parseAiPick('답: {"feature":"quiz","reason":"짧게"}', ['review', 'quiz'])).toEqual({
      feature: 'quiz',
      reason: '짧게',
    });
    expect(parseAiPick('{"feature":"publish"}', ['review'])).toBeNull();
    expect(parseAiPick('no json', ['review'])).toBeNull();
  });
});
