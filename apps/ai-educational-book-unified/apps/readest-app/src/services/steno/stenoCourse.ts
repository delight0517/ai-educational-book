export type StenoDeviceMode = 'plover-nkro' | 'qwerty-practice';

export type StenoCheckpointId =
  | 'device-setup'
  | 'home-position'
  | 'first-chord'
  | 'first-word-complete';

export interface StenoCheckpoint {
  id: StenoCheckpointId;
  stepNumber: number;
  title: string;
  subtitle: string;
  goal: string;
  checklist: string[];
  verifyHint: string;
}

export interface StenoPracticeTarget {
  id: string;
  word: string;
  chord: string;
  qwertyHint: string;
  meaningKo: string;
}

export interface StenoCourseProgress {
  deviceMode: StenoDeviceMode;
  completedIds: StenoCheckpointId[];
  completedPracticeWords: string[];
  updatedAt: string;
}

const STENO_COURSE_STORAGE_KEY = 'aieb_steno_course_progress_v1';

export const STENO_PRACTICE_TARGETS: StenoPracticeTarget[] = [
  {
    id: 'book',
    word: 'book',
    chord: 'PWAOBG',
    qwertyHint: 'E(P) + D(W) + C(A) + V(O) + K(-B) + L(-G)',
    meaningKo: '책 (가장 대표적인 교육용 첫 속기 단어)',
  },
  {
    id: 'read',
    word: 'read',
    chord: 'R-D',
    qwertyHint: 'F(R-) + [(-D)',
    meaningKo: '읽다 (2키만으로 한 번에 입력)',
  },
  {
    id: 'write',
    word: 'write',
    chord: 'WRAOEUT',
    qwertyHint: 'D(W) + F(R) + C(A) + V(O) + N(-E) + M(-U) + P(-T)',
    meaningKo: '쓰다 / 집필하다',
  },
  {
    id: 'the',
    word: 'the',
    chord: '-T',
    qwertyHint: 'P(-T) 단독 타건',
    meaningKo: '정관사 the (가장 자주 쓰는 1키 브리프)',
  },
];

export const BEGINNER_STENO_CHECKPOINTS: StenoCheckpoint[] = [
  {
    id: 'device-setup',
    stepNumber: 1,
    title: '디바이스 & Plover 셋업',
    subtitle: '속기 키보드 또는 일반 키보드(NKRO) 연결 확인',
    goal: 'Plover 엔진을 켜거나 일반 키보드 연습 모드를 선택해 입력 준비를 마칩니다.',
    checklist: [
      '속기 전용 키보드(NKRO) 또는 일반 QWERTY 키보드 준비',
      'Plover Steno 실행 여부 확인 (미설치 시 연습 모드로 진행 가능)',
      '기본 영어/속기 사전(main.json) 로드 상태 확인',
    ],
    verifyHint: 'Plover 연결 또는 연습 모드 선택 후 체크포인트를 완료하세요.',
  },
  {
    id: 'home-position',
    stepNumber: 2,
    title: '홈 포지션 & 3영역 키맵 이해',
    subtitle: '초성(왼손) · 모음(엄지) · 종성(오른손) 구조 익히기',
    goal: '피아노 화음처럼 여러 키를 동시에 누르는 속기 자판의 손가락 배치를 익힙니다.',
    checklist: [
      '왼손(Q~R / A~F): 초성 영역 (S, T, P, H, K, W, R)',
      '양손 엄지(C, V / N, M): 모음 영역 (A, O, E, U)',
      '오른손(U~[ / J~\'): 종성 영역 (-F, -P, -L, -T, -D, -R, -B, -G, -S, -Z)',
      '중앙 별표(*): 직전 단어 삭제(Undo)',
    ],
    verifyHint: '아래 자판 맵에서 초성·모음·종성 키를 한 번씩 눌러 확인하세요.',
  },
  {
    id: 'first-chord',
    stepNumber: 3,
    title: '첫 화음(Chord) 동시 타건 연습',
    subtitle: '한 글자씩 치지 않고 한 박자에 단어 코드 누르기',
    goal: '간단한 1~2키 코드(-T = the, R-D = read)를 한 번에 입력해 감각을 익힙니다.',
    checklist: [
      '오른손 새끼손가락 근처 P(-T) 키를 눌러 "the" 감각 익히기',
      '왼손 검지 F(R-) + 오른손 [(-D) 동시 타건으로 "read" 이해하기',
    ],
    verifyHint: '실전 연습 칸에 "the" 또는 "read"(또는 코드 -T / R-D)를 입력하세요.',
  },
  {
    id: 'first-word-complete',
    stepNumber: 4,
    title: '첫 속기 단어 실전 입력 완주',
    subtitle: '디바이스에서 첫 단어(book / write) 완성하기',
    goal: '실제 속기 입력 또는 코드 입력으로 첫 번째 핵심 단어를 완주합니다.',
    checklist: [
      '목표 단어 "book" (코드: PWAOBG) 또는 "write" (코드: WRAOEUT) 입력',
      '성공 시 본문에 첫 속기 단어를 바로 삽입해 확인',
    ],
    verifyHint: '연습 입력창에 "book" 또는 "PWAOBG"를 입력하면 코스가 완주됩니다.',
  },
];

export function createDefaultCourseProgress(): StenoCourseProgress {
  return {
    deviceMode: 'plover-nkro',
    completedIds: [],
    completedPracticeWords: [],
    updatedAt: new Date().toISOString(),
  };
}

export function loadStenoCourseProgress(): StenoCourseProgress {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultCourseProgress();
  }
  try {
    const raw = window.localStorage.getItem(STENO_COURSE_STORAGE_KEY);
    if (!raw) return createDefaultCourseProgress();
    const parsed = JSON.parse(raw) as Partial<StenoCourseProgress>;
    return {
      deviceMode: parsed.deviceMode === 'qwerty-practice' ? 'qwerty-practice' : 'plover-nkro',
      completedIds: Array.isArray(parsed.completedIds) ? parsed.completedIds : [],
      completedPracticeWords: Array.isArray(parsed.completedPracticeWords)
        ? parsed.completedPracticeWords
        : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createDefaultCourseProgress();
  }
}

export function saveStenoCourseProgress(progress: StenoCourseProgress): StenoCourseProgress {
  const next: StenoCourseProgress = {
    ...progress,
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STENO_COURSE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota/storage errors
    }
  }
  return next;
}

export function resetStenoCourseProgress(): StenoCourseProgress {
  const fresh = createDefaultCourseProgress();
  return saveStenoCourseProgress(fresh);
}

export function toggleCheckpointCompleted(
  progress: StenoCourseProgress,
  checkpointId: StenoCheckpointId,
  forceValue?: boolean,
): StenoCourseProgress {
  const exists = progress.completedIds.includes(checkpointId);
  const shouldAdd = forceValue !== undefined ? forceValue : !exists;
  const completedIds = shouldAdd
    ? Array.from(new Set([...progress.completedIds, checkpointId]))
    : progress.completedIds.filter((id) => id !== checkpointId);
  return saveStenoCourseProgress({
    ...progress,
    completedIds,
  });
}

export function evaluateStenoPracticeInput(
  rawInput: string,
  target: StenoPracticeTarget,
): { matched: boolean; mode: 'word' | 'chord' | 'none' } {
  const normalized = rawInput.trim().toLowerCase();
  if (!normalized) return { matched: false, mode: 'none' };
  if (normalized === target.word.toLowerCase()) {
    return { matched: true, mode: 'word' };
  }
  if (normalized === target.chord.toLowerCase()) {
    return { matched: true, mode: 'chord' };
  }
  return { matched: false, mode: 'none' };
}

export function getCourseCompletionPercent(progress: StenoCourseProgress): number {
  if (BEGINNER_STENO_CHECKPOINTS.length === 0) return 0;
  return Math.round((progress.completedIds.length / BEGINNER_STENO_CHECKPOINTS.length) * 100);
}
