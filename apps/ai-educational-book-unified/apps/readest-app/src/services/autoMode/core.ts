// AIEB auto mode: pick one learning feature without asking the user to choose.
// Everything here is a fixed rule or on-device arithmetic. The optional AI pick only
// receives numbers and feature ids (see buildAiPickPrompt), never note text.

export type AutoFeatureId = 'review' | 'root' | 'explain' | 'quiz' | 'mood';
export type DecidedBy = 'ai' | 'rules';
export type AutoEventType = 'auto' | 'started' | 'helpful' | 'unhelpful' | 'skipped';

export type AutoEvent = {
  ts: number;
  feature: AutoFeatureId;
  type: AutoEventType;
  noteId?: string;
};

export type AutoState = { v: 1; enabled: boolean; events: AutoEvent[] };

export type AutoRecord = {
  noteId: string;
  noteTitle: string;
  sectionTitle: string;
  prompt: string;
  userProse: string;
  confidence: number;
  createdAt: number;
  nextReviewAt: number;
};

export type AutoNote = { id: string; title: string; body: string; updatedAt: string };

export type AutoSignals = {
  dueCount: number;
  weakCount: number;
  activeNoteChars: number;
  usableNotes: number;
  daysSinceWrite: number | null;
  hour: number;
  aiConnected: boolean;
  /** Active minutes on the recall and quiz screens over 14 days. */
  recallMinutes: number;
  quizMinutes: number;
};

export type FeatureStat = {
  feature: AutoFeatureId;
  mean: number;
  trials: number;
  resting: boolean;
  score: number;
  eligible: boolean;
  coolingDown: boolean;
};

export const FEATURE_LABELS: Record<AutoFeatureId, string> = {
  review: '복기',
  root: '막힌 뿌리 찾기',
  explain: '1분 설명',
  quiz: '올 오토 퀴즈',
  mood: '기분 글쓰기',
};

const FEATURES = Object.keys(FEATURE_LABELS) as AutoFeatureId[];
// Cold start: [successes, failures] before this person has any record.
const PRIORS: Record<AutoFeatureId, [number, number]> = {
  review: [4, 2],
  root: [3, 2],
  explain: [2.5, 2],
  quiz: [2, 2],
  mood: [1.5, 2],
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const MAX_EVENTS = 500;

export const emptyState = (): AutoState => ({ v: 1, enabled: false, events: [] });

export function loadState(raw: string | null): AutoState {
  try {
    const parsed = JSON.parse(raw ?? '') as AutoState;
    if (parsed?.v === 1 && Array.isArray(parsed.events)) {
      return { v: 1, enabled: parsed.enabled === true, events: parsed.events };
    }
  } catch {
    // Fall through to a fresh state.
  }
  return emptyState();
}

export function addEvent(state: AutoState, event: AutoEvent): AutoState {
  return { ...state, events: [...state.events, event].slice(-MAX_EVENTS) };
}

/** At most one automatic screen switch every four hours. */
export const mayAutoOpen = (state: AutoState, now: number) =>
  !state.events.some((e) => e.type === 'auto' && now - e.ts < 4 * HOUR);

const itemKey = (r: AutoRecord) => `${r.noteId}\u0000${r.sectionTitle}`;

function latestPerItem(records: AutoRecord[]): AutoRecord[] {
  const latest = new Map<string, AutoRecord>();
  for (const record of records) {
    const prev = latest.get(itemKey(record));
    if (!prev || record.createdAt >= prev.createdAt) latest.set(itemKey(record), record);
  }
  return [...latest.values()];
}

export function buildSignals(
  notes: AutoNote[],
  activeId: string,
  records: AutoRecord[],
  aiConnected: boolean,
  now: number,
  minutes: { recall: number; quiz: number } = { recall: 0, quiz: 0 },
): { signals: AutoSignals; weak: AutoRecord | null } {
  const items = latestPerItem(records);
  const weakItems = items
    .filter((r) => r.confidence <= 2 && now - r.createdAt <= 7 * DAY)
    .sort((a, b) => b.createdAt - a.createdAt);
  const usable = notes.filter((n) => n.body.trim().length > 20);
  const written = usable.map((n) => Date.parse(n.updatedAt)).filter((t) => Number.isFinite(t));
  const active = notes.find((n) => n.id === activeId);
  return {
    signals: {
      dueCount: items.filter((r) => r.nextReviewAt <= now).length,
      weakCount: weakItems.length,
      activeNoteChars: active?.body.trim().length ?? 0,
      usableNotes: usable.length,
      daysSinceWrite: written.length
        ? Math.max(0, Math.floor((now - Math.max(...written)) / DAY))
        : null,
      hour: new Date(now).getHours(),
      aiConnected,
      recallMinutes: minutes.recall,
      quizMinutes: minutes.quiz,
    },
    weak: weakItems[0] ?? null,
  };
}

/** Fixed rules: a feature is only offered when there is something for it to work on. */
export function isEligible(feature: AutoFeatureId, s: AutoSignals): boolean {
  switch (feature) {
    case 'review':
      return s.dueCount > 0;
    case 'root':
      return s.weakCount > 0 && s.aiConnected;
    case 'explain':
      return s.activeNoteChars >= 120;
    case 'quiz':
      return s.usableNotes > 0;
    case 'mood':
      return s.usableNotes === 0 || (s.daysSinceWrite ?? 0) >= 2;
  }
}

/**
 * Did the things practised around this use stick? Looks at the first answer on the same note
 * 12 hours to 7 days later. This is a hint, not proof that the feature caused it.
 */
export function laterRecall(event: AutoEvent, records: AutoRecord[]): boolean | null {
  const noteIds = new Set(
    records
      .filter((r) => r.createdAt >= event.ts && r.createdAt <= event.ts + HOUR)
      .filter((r) => !event.noteId || r.noteId === event.noteId)
      .map((r) => r.noteId),
  );
  // Explaining and the root finder create no recall record, so the note is what was practised.
  if (event.type === 'started' && event.noteId && ['explain', 'root'].includes(event.feature)) {
    noteIds.add(event.noteId);
  }
  const follow = records
    .filter((r) => noteIds.has(r.noteId))
    .filter((r) => r.createdAt >= event.ts + 12 * HOUR && r.createdAt <= event.ts + 7 * DAY)
    .sort((a, b) => a.createdAt - b.createdAt)[0];
  return follow ? follow.confidence >= 3 : null;
}

export function featureStats(
  state: AutoState,
  signals: AutoSignals,
  records: AutoRecord[],
  now: number,
): FeatureStat[] {
  return FEATURES.map((feature) => {
    let [good, bad] = PRIORS[feature];
    let trials = 0;
    let lastTs = 0;
    let coolingDown = false;
    for (const event of state.events) {
      if (event.feature !== feature) continue;
      lastTs = Math.max(lastTs, event.ts);
      const age = now - event.ts;
      if (event.type === 'skipped' && age < 12 * HOUR) coolingDown = true;
      if ((event.type === 'started' || event.type === 'auto') && age < 4 * HOUR) coolingDown = true;
      if (event.type === 'helpful') {
        good += 1;
        trials += 1;
      } else if (event.type === 'unhelpful') {
        bad += 1;
        trials += 1;
      } else if (event.type === 'skipped') {
        bad += 0.5;
        trials += 0.5;
      } else if (feature !== 'mood') {
        const stuck = laterRecall(event, records);
        if (stuck !== null) {
          if (stuck) good += 1;
          else bad += 1;
          trials += 1;
        }
      }
    }
    const mean = good / (good + bad);
    const total = signals.recallMinutes + signals.quizMinutes;
    const minutes =
      feature === 'review' ? signals.recallMinutes : feature === 'quiz' ? signals.quizMinutes : 0;
    // Lean toward what this person gets absorbed in.
    const absorbed = total >= 10 ? (0.3 * minutes) / total : 0;
    const urgency =
      feature === 'review'
        ? Math.min(signals.dueCount, 10) / 20
        : feature === 'root' && signals.weakCount > 0
          ? 0.15
          : 0;
    return {
      feature,
      mean,
      trials,
      // Drop what does not help: rest it for two weeks, then try again.
      resting: trials >= 5 && mean < 0.35 && now - lastTs < 14 * DAY,
      score: mean + 0.35 / Math.sqrt(trials + 1) + urgency + absorbed,
      eligible: isEligible(feature, signals),
      coolingDown,
    };
  });
}

export function rankCandidates(stats: FeatureStat[]): AutoFeatureId[] {
  return stats
    .filter((s) => s.eligible && !s.resting && !s.coolingDown)
    .sort((a, b) => b.score - a.score)
    .map((s) => s.feature);
}

export function reasonFor(feature: AutoFeatureId, s: AutoSignals): string {
  switch (feature) {
    case 'review':
      return `다시 볼 때가 된 항목이 ${s.dueCount}개 있어요.`;
    case 'root':
      return '최근에 막힌 문제가 있어요. 그 밑에 깔린 개념부터 짚어 봐요.';
    case 'explain':
      return '지금 노트를 안 보고 말해 보면 빈 곳이 드러나요.';
    case 'quiz':
      return '써 둔 노트로 짧게 확인해 볼 수 있어요.';
    case 'mood':
      return s.usableNotes === 0
        ? '아직 노트가 적어요. 한 줄부터 써 봐요.'
        : `${s.daysSinceWrite}일 동안 새로 쓴 글이 없어요.`;
  }
}

export function buildAiPickPrompt(
  candidates: AutoFeatureId[],
  signals: AutoSignals,
  stats: FeatureStat[],
): string {
  const options = stats
    .filter((s) => candidates.includes(s.feature))
    .map((s) => ({
      id: s.feature,
      successRate: Number(s.mean.toFixed(2)),
      observations: s.trials,
    }));
  return [
    '너는 학습 앱의 자동 모드다. 아래 숫자만 보고 이 사람이 몰입하면서 배움이 남을 기능 하나를 고른다.',
    'JSON만 답한다: {"feature":"후보 id","reason":"한국어 한 문장, 60자 이내"}',
    '원고를 고치거나 출간하거나 설정을 바꾸는 행동 블록은 출력하지 않는다.',
    `신호: ${JSON.stringify(signals)}`,
    `후보: ${JSON.stringify(options)}`,
  ].join('\n');
}

export function parseAiPick(
  raw: string,
  candidates: AutoFeatureId[],
): { feature: AutoFeatureId; reason: string } | null {
  try {
    const json = raw.match(/\{[\s\S]*?\}/)?.[0];
    if (!json) return null;
    const parsed = JSON.parse(json) as { feature?: unknown; reason?: unknown };
    const feature = candidates.find((c) => c === parsed.feature);
    if (!feature) return null;
    const reason = typeof parsed.reason === 'string' ? parsed.reason.trim().slice(0, 80) : '';
    return { feature, reason };
  } catch {
    return null;
  }
}
