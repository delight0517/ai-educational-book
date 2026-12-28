'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  checkOnlyChatServiceStatus,
  requestManuscriptFeedbackStream,
} from '@/services/chat/onlyChatService';
import { isTauriAppPlatform } from '@/services/environment';

export interface AllAutoNoteInput {
  id: string;
  title: string;
  body: string;
}

export interface SecomStudentProfile {
  available: boolean;
  university: string;
  department: string;
  grade: string;
  completedSemesters: number;
  visionSummary: string;
  careerGoals: string;
  schoolPortalUrl: string;
  updatedAt: string;
}

export type MinigameKind = 'choice' | 'ox' | 'apply';

export interface AllAutoMinigameQuestion {
  id: string;
  kind: MinigameKind;
  tag: string;
  noteId: string;
  noteTitle: string;
  prompt: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
}

interface GrowthSkillSnapshot {
  id: string;
  name: string;
  logged_hours?: number;
  quiz_correct?: number;
  quiz_total?: number;
  reading_sessions?: number;
  writing_sessions?: number;
}

interface ExpeditionProgressSummary {
  totalMinutes: number;
  totalCorrect: number;
  totalQuizzes: number;
  rankTitle: '수련생' | '견습' | '숙련자' | '검성';
  unlockLabel: string;
  eyesOfWisdomUnlocked: boolean;
}

const EYES_OF_WISDOM_GOAL_MINUTES = 270;

function computeExpeditionProgress(
  skills: GrowthSkillSnapshot[],
  sessionCorrectBonus = 0,
): ExpeditionProgressSummary {
  const totalHours = skills.reduce((acc, s) => acc + (Number(s.logged_hours) || 0), 0);
  const totalMinutes = Math.round(totalHours * 60);
  const totalCorrect =
    skills.reduce((acc, s) => acc + (Number(s.quiz_correct) || 0), 0) + sessionCorrectBonus;
  const totalQuizzes =
    skills.reduce((acc, s) => acc + (Number(s.quiz_total) || 0), 0) + sessionCorrectBonus;

  let rankTitle: ExpeditionProgressSummary['rankTitle'] = '수련생';
  let unlockLabel = '기본 베기와 회피';
  if (totalCorrect >= 25 || totalMinutes >= 420) {
    rankTitle = '검성';
    unlockLabel = '궁극기 연출 · 팀 콤보 지휘';
  } else if (totalCorrect >= 10 || totalMinutes >= 180) {
    rankTitle = '숙련자';
    unlockLabel = '패링 후 반격 · 약점 표시';
  } else if (totalCorrect >= 3 || totalMinutes >= 60) {
    rankTitle = '견습';
    unlockLabel = '2타 콤보 · 정확한 타이밍 표시';
  }

  return {
    totalMinutes,
    totalCorrect,
    totalQuizzes,
    rankTitle,
    unlockLabel,
    eyesOfWisdomUnlocked: totalMinutes >= EYES_OF_WISDOM_GOAL_MINUTES,
  };
}

interface DailyQuotaState {
  dateKey: string;
  activityCount: number;
  modeCounts: Record<MinigameKind, number>;
}

export const DAILY_ACTIVITY_LIMIT = 10;
export const DAILY_MODE_LIMIT = 4;
const CONSENT_STORAGE_KEY = 'aieb.allAutoModeConsent.v1';
const QUOTA_STORAGE_KEY = 'aieb.allAutoQuota.v1';
const CANCEL_WINDOW_SECONDS = 20;

const todayKey = () => new Date().toISOString().slice(0, 10);

export function extractNoteTags(notes: AllAutoNoteInput[]): string[] {
  const counts = new Map<string, number>();
  for (const note of notes) {
    const text = `${note.title}\n${note.body}`;
    const matches = text.match(/#[가-힣A-Za-z0-9_]{2,24}/g) ?? [];
    for (const raw of matches) {
      const tag = raw.slice(1);
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([tag]) => tag);
}

function loadDailyQuota(): DailyQuotaState {
  const key = todayKey();
  try {
    const raw = window.localStorage.getItem(QUOTA_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DailyQuotaState;
      if (parsed.dateKey === key) return parsed;
    }
  } catch {
    // ignore storage read error
  }
  return { dateKey: key, activityCount: 0, modeCounts: { choice: 0, ox: 0, apply: 0 } };
}

function saveDailyQuota(state: DailyQuotaState) {
  try {
    window.localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage write error
  }
}

function buildFallbackQuestions(
  notes: AllAutoNoteInput[],
  tags: string[],
  secom: SecomStudentProfile | null,
): AllAutoMinigameQuestion[] {
  const pool = notes.filter((n) => n.body.trim().length > 10);
  const primary = pool[0] ?? { id: 'default', title: '학습 노트', body: '핵심 개념을 내 말로 설명하고 실제 상황에 적용합니다.' };
  const sentences = primary.body
    .split(/[\n.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);
  const s1 = sentences[0] ?? primary.body.slice(0, 80);
  const s2 = sentences[1] ?? s1;
  const tag = tags[0] ?? (primary.title.slice(0, 12) || '핵심기억');
  const goalHint = secom?.careerGoals || secom?.visionSummary || '내 목표와 실전 적용';

  return [
    {
      id: `auto-choice-${Date.now()}`,
      kind: 'choice',
      tag,
      noteId: primary.id,
      noteTitle: primary.title,
      prompt: `[#${tag}] "${primary.title}"의 핵심 내용으로 가장 알맞은 것은?`,
      options: [
        s1.slice(0, 70),
        '관련 내용을 전혀 복기하지 않고 넘어간다',
        '출처나 맥락과 무관한 임의의 추측을 암기한다',
        '단기 암기 후 장기 복습 주기를 기록하지 않는다',
      ],
      correctAnswer: s1.slice(0, 70),
      explanation: `노트 "${primary.title}"의 핵심 문장을 장기 기억으로 인출했습니다.`,
    },
    {
      id: `auto-ox-${Date.now() + 1}`,
      kind: 'ox',
      tag,
      noteId: primary.id,
      noteTitle: primary.title,
      prompt: `[#${tag}] 다음 설명은 내 노트의 취지와 일치한다: "${s2.slice(0, 80)}"`,
      options: ['O (일치함)', 'X (일치하지 않음)'],
      correctAnswer: 'O (일치함)',
      explanation: '노트 본문에 근거한 진위 판별 복습입니다.',
    },
    {
      id: `auto-apply-${Date.now() + 2}`,
      kind: 'apply',
      tag,
      noteId: primary.id,
      noteTitle: primary.title,
      prompt: `[#${tag}] "${goalHint}" 목표에 오늘 배운 핵심을 한 줄로 적용해 보세요:`,
      correctAnswer: s1.slice(0, 60),
      explanation: `Secom 목표(${goalHint})와 연결해 능동 인출을 완료했습니다.`,
    },
  ];
}

interface AllAutoRecallMinigameProps {
  notes: AllAutoNoteInput[];
  onRefreshSummary?: () => Promise<void>;
}

export default function AllAutoRecallMinigame({
  notes,
  onRefreshSummary,
}: AllAutoRecallMinigameProps) {
  const [consented, setConsented] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(CONSENT_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [secomProfile, setSecomProfile] = useState<SecomStudentProfile | null>(null);
  const [activeSkillName, setActiveSkillName] = useState<string>('');
  const [growthSkills, setGrowthSkills] = useState<GrowthSkillSnapshot[]>([]);
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [questions, setQuestions] = useState<AllAutoMinigameQuestion[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [answerInput, setAnswerInput] = useState('');
  const [roundFeedback, setRoundFeedback] = useState<string>('');
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [quota, setQuota] = useState<DailyQuotaState>(() => loadDailyQuota());
  const [cancelSecondsLeft, setCancelSecondsLeft] = useState(0);
  const [sessionChargedKind, setSessionChargedKind] = useState<MinigameKind | null>(null);
  const [routerStatus, setRouterStatus] = useState<{
    checked: boolean;
    connected: boolean;
    serviceName: string;
  }>({ checked: false, connected: true, serviceName: '' });

  const refreshRouterStatus = useCallback(async () => {
    if (typeof checkOnlyChatServiceStatus !== 'function') return;
    try {
      const status = await checkOnlyChatServiceStatus();
      setRouterStatus({
        checked: true,
        connected: Boolean(status?.connected),
        serviceName: String(status?.serviceName || ''),
      });
    } catch {
      setRouterStatus({ checked: true, connected: false, serviceName: '연결 안 됨' });
    }
  }, []);

  useEffect(() => {
    void refreshRouterStatus();
  }, [refreshRouterStatus]);

  const tags = useMemo(() => extractNoteTags(notes), [notes]);
  const expedition = useMemo(
    () => computeExpeditionProgress(growthSkills, score.correct),
    [growthSkills, score.correct],
  );

  const loadGrowthSnapshot = useCallback(async () => {
    if (!isTauriAppPlatform()) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const [secom, growth] = await Promise.all([
        invoke<SecomStudentProfile>('growth_read_secom_profile').catch(() => null),
        invoke<{ skills?: GrowthSkillSnapshot[]; active_skill_id?: string }>(
          'growth_get_state',
        ).catch(() => null),
      ]);
      if (secom) setSecomProfile(secom);
      if (Array.isArray(growth?.skills)) {
        setGrowthSkills(growth.skills);
      }
      const activeSkill = growth?.skills?.find((s) => s.id === growth.active_skill_id);
      if (activeSkill) setActiveSkillName(activeSkill.name);
    } catch {
      // ignore outside tauri
    }
  }, []);

  useEffect(() => {
    void loadGrowthSnapshot();
  }, [loadGrowthSnapshot]);

  useEffect(() => {
    if (cancelSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setCancelSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cancelSecondsLeft]);

  const startAllAutoSession = useCallback(
    async (focusTag?: string) => {
      const currentQuota = loadDailyQuota();
      const targetKind: MinigameKind = 'choice';
      if (currentQuota.activityCount >= DAILY_ACTIVITY_LIMIT) {
        setRoundFeedback(`오늘의 일일 활동 한도(${DAILY_ACTIVITY_LIMIT}/${DAILY_ACTIVITY_LIMIT})에 도달했습니다.`);
        return;
      }
      if ((currentQuota.modeCounts[targetKind] ?? 0) >= DAILY_MODE_LIMIT) {
        setRoundFeedback(`오늘의 자동 미니게임 모드 한도(${DAILY_MODE_LIMIT}/${DAILY_MODE_LIMIT})에 도달했습니다.`);
        return;
      }

      const nextQuota: DailyQuotaState = {
        ...currentQuota,
        activityCount: currentQuota.activityCount + 1,
        modeCounts: {
          ...currentQuota.modeCounts,
          [targetKind]: (currentQuota.modeCounts[targetKind] ?? 0) + 1,
        },
      };
      saveDailyQuota(nextQuota);
      setQuota(nextQuota);
      setSessionChargedKind(targetKind);
      setCancelSecondsLeft(CANCEL_WINDOW_SECONDS);

      setLoading(true);
      setRoundFeedback('');
      setAnswerInput('');
      setQIndex(0);
      setScore({ correct: 0, total: 0 });

      const activeTag = focusTag ?? selectedTag ?? tags[0] ?? '';
      const filteredNotes = activeTag
        ? notes.filter((n) => `${n.title}\n${n.body}`.includes(`#${activeTag}`) || `${n.title}\n${n.body}`.includes(activeTag))
        : notes;
      const sourcePool = (filteredNotes.length ? filteredNotes : notes).slice(0, 4);
      const contextText = sourcePool.map((n) => `[${n.title}]\n${n.body.slice(0, 700)}`).join('\n\n');
      const secomSummary = secomProfile?.available
        ? `대학:${secomProfile.university} 전공:${secomProfile.department} 학년:${secomProfile.grade} 비전:${secomProfile.visionSummary} 진로목표:${secomProfile.careerGoals}`
        : 'Secom 프로필 미입력(노트·스킬트리 기반 추론)';

      try {
        let raw = '';
        const aiReply = await requestManuscriptFeedbackStream({
          manuscriptTitle: activeTag ? `#${activeTag} 올오토 미니게임` : '올오토 기억 미니게임',
          manuscriptBody: contextText || '학습 노트 내용 없음',
          prompt: [
            '당신은 AIEB 올 오토 기억·성장 AI 코치입니다. 아래 사용자 Secom 목표와 #태그 노트를 바탕으로 3가지 서로 다른 미니게임 문제(JSON 배열)를 만드세요.',
            `[Secom 목표] ${secomSummary}`,
            `[활성 스킬] ${activeSkillName || '자동 추론'}`,
            `[선택 태그] ${activeTag || '전체'}`,
            '반드시 JSON 배열만 출력: [{"kind":"choice"|"ox"|"apply","tag":"...","prompt":"...","options":["..."],"correctAnswer":"...","explanation":"..."}]',
            '1) choice: 4지선다, 2) ox: O/X 2지선다(["O (일치함)","X (일치하지 않음)"]), 3) apply: 사용자의 실제 목표에 적용하는 짧은 답안.',
          ].join('\n'),
          actionType: 'chat',
          onDelta: (d) => {
            raw += d;
          },
        });
        const full = (aiReply || raw).trim();
        const jsonMatch = full.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]) as Array<{
            kind?: string;
            tag?: string;
            prompt?: string;
            options?: string[];
            correctAnswer?: string;
            explanation?: string;
          }>;
          const valid = parsed
            .filter((item) => item?.prompt && item?.correctAnswer)
            .slice(0, 3)
            .map((item, idx) => ({
              id: `auto-ai-${Date.now()}-${idx}`,
              kind: (item.kind === 'ox' || item.kind === 'apply' ? item.kind : 'choice') as MinigameKind,
              tag: String(item.tag || activeTag || '기억'),
              noteId: sourcePool[0]?.id ?? 'auto',
              noteTitle: sourcePool[0]?.title ?? '자동 학습',
              prompt: String(item.prompt),
              options: Array.isArray(item.options) ? item.options.map(String) : undefined,
              correctAnswer: String(item.correctAnswer),
              explanation: String(item.explanation || 'AI가 사용자 목표와 태그를 연결해 생성한 문제입니다.'),
            }));
          if (valid.length >= 2) {
            setQuestions(valid);
            setLoading(false);
            return;
          }
        }
      } catch {
        // Fallback to grounded local generation when Router is unavailable
      }

      setQuestions(buildFallbackQuestions(sourcePool, activeTag ? [activeTag] : tags, secomProfile));
      setLoading(false);
    },
    [activeSkillName, notes, secomProfile, selectedTag, tags],
  );

  const handleConsentYes = () => {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, 'true');
    } catch {
      // ignore
    }
    setConsented(true);
    void startAllAutoSession();
  };

  const handleLobbyReturn = () => {
    if (cancelSecondsLeft > 0 && sessionChargedKind) {
      const current = loadDailyQuota();
      const refunded: DailyQuotaState = {
        ...current,
        activityCount: Math.max(0, current.activityCount - 1),
        modeCounts: {
          ...current.modeCounts,
          [sessionChargedKind]: Math.max(0, (current.modeCounts[sessionChargedKind] ?? 0) - 1),
        },
      };
      saveDailyQuota(refunded);
      setQuota(refunded);
      setRoundFeedback('20초 내 로비 복귀로 세션이 취소되고 일일 횟수가 환불되었습니다.');
    } else {
      setRoundFeedback('로비로 돌아왔습니다.');
    }
    setQuestions([]);
    setCancelSecondsLeft(0);
    setSessionChargedKind(null);
  };

  const currentQuestion = questions[qIndex] ?? null;

  const submitAnswer = async (submitted: string) => {
    if (!currentQuestion) return;
    const trimmed = submitted.trim();
    if (!trimmed) return;
    const isHit =
      currentQuestion.kind === 'apply'
        ? trimmed.length >= 4
        : trimmed === currentQuestion.correctAnswer;
    const nextScore = {
      correct: score.correct + (isHit ? 1 : 0),
      total: score.total + 1,
    };
    setScore(nextScore);
    setRoundFeedback(
      `${isHit ? '✅ 정답!' : `💡 정답: ${currentQuestion.correctAnswer}`} — ${currentQuestion.explanation}`,
    );

    if (isTauriAppPlatform()) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('recall_submit_attempt', {
          noteId: currentQuestion.noteId,
          noteTitle: currentQuestion.noteTitle,
          sectionTitle: `#${currentQuestion.tag} 올오토 미니게임`,
          prompt: currentQuestion.prompt,
          userProse: trimmed,
          sketchSvg: '',
          aiFeedback: currentQuestion.explanation,
          confidence: isHit ? 4 : 2,
        }).catch(() => {});
        await invoke('growth_detect_and_log_activity', {
          text: `${currentQuestion.tag} ${trimmed}`,
          folderHint: currentQuestion.tag,
          isReadingMillie: false,
          hoursDelta: 2 / 60,
        }).catch(() => {});
        await loadGrowthSnapshot();
        if (onRefreshSummary) await onRefreshSummary();
      } catch {
        // ignore
      }
    }

    setQIndex((prev) => prev + 1);
    setAnswerInput('');
  };

  return (
    <div className='rounded-2xl border border-[#3d3328] bg-[#211c17] p-4 space-y-3 text-xs'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex flex-wrap items-center gap-2'>
          <span className='font-bold text-[#f0a868] text-sm'>⚡ All-Auto AI 기억 미니게임</span>
          <span className='badge badge-xs bg-[#2c251d] border-[#4a3e32] text-[#8cf0d0]'>
            일일 활동 {quota.activityCount}/{DAILY_ACTIVITY_LIMIT} · 모드 {quota.modeCounts.choice}/{DAILY_MODE_LIMIT}
          </span>
          {secomProfile?.available && (secomProfile.university || secomProfile.careerGoals || secomProfile.visionSummary) ? (
            <span className='badge badge-xs bg-[#182924] border-[#264b3f] text-[#8cf0d0]'>
              🔗 Secom 연동: {secomProfile.university || secomProfile.careerGoals || secomProfile.visionSummary}
            </span>
          ) : (
            <span className='badge badge-xs bg-[#26211b] border-[#3c342b] text-[#bfaea0]'>
              🔗 Secom 프로필 연결됨 (목표 자동 추적)
            </span>
          )}
        </div>
        {consented && (
          <div className='flex items-center gap-1.5'>
            {questions.length > 0 && (
              <button
                type='button'
                onClick={handleLobbyReturn}
                className='btn btn-xs btn-ghost border border-[#4a3e32] text-[#f5efe6]'
              >
                {cancelSecondsLeft > 0 ? `로비 복귀 (${cancelSecondsLeft}s 환불)` : '로비 복귀'}
              </button>
            )}
            <button
              type='button'
              disabled={loading}
              onClick={() => void startAllAutoSession()}
              className='btn btn-xs bg-[#d4884e] text-[#181512] border-transparent font-bold'
            >
              {loading ? 'AI 분석·생성 중...' : '🎲 올 오토 미니게임 시작'}
            </button>
          </div>
        )}
      </div>

      {/* Desktop Expedition 교육 성장 HUD */}
      <div className='rounded-xl border border-[#383129] bg-[#181512] p-3 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]'>
        <div className='space-y-1'>
          <div className='text-[#a89b8d]'>🥷 닌자 검술 · 역할 성장</div>
          <div className='font-bold text-[#f5efe6]'>
            등급: <span className='text-[#f0a868]'>{expedition.rankTitle}</span>
          </div>
          <div className='text-[#bfaea0]'>해금 기술: {expedition.unlockLabel}</div>
        </div>
        <div className='space-y-1'>
          <div className='flex items-center justify-between text-[#a89b8d]'>
            <span>👁️ 지혜의 눈 (주간 270분)</span>
            <span className='font-semibold text-[#8cf0d0]'>
              {expedition.totalMinutes}/{EYES_OF_WISDOM_GOAL_MINUTES}분
            </span>
          </div>
          <progress
            className='progress progress-accent w-full h-1.5'
            value={Math.min(EYES_OF_WISDOM_GOAL_MINUTES, expedition.totalMinutes)}
            max={EYES_OF_WISDOM_GOAL_MINUTES}
          />
          <div className='text-[#bfaea0]'>
            {expedition.eyesOfWisdomUnlocked
              ? '✨ 해금됨 · 은신 몬스터 레이더 탐지 활성'
              : '목표 달성 시 은신 몬스터 위치 탐지 해금 (오답도 시간 보존)'}
          </div>
        </div>
        <div className='space-y-1'>
          <div className='text-[#a89b8d]'>🐙 문어 보스 전초전</div>
          <div className='font-bold text-[#f5efe6]'>
            {questions.length > 0
              ? `방어막 ${Math.max(0, questions.length - score.correct)}/${questions.length} 남음`
              : '대기 중 · 1클릭 전투 시작'}
          </div>
          <div className='text-[#bfaea0]'>
            이해 상태: {score.correct >= 2 ? '안정' : score.total > 0 ? '연습 중' : '미학습'}
          </div>
        </div>
      </div>

      {routerStatus.checked && !routerStatus.connected && (
        <div className='rounded-xl border border-[#7c4d2b] bg-[#2a1f18] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]'>
          <div className='space-y-0.5 text-[#f5efe6]'>
            <div className='font-semibold text-[#f0a868]'>
              🔌 Auto Router / OnlyChat 미연결 (현재 기본 오프라인 퀴즈로 동작)
            </div>
            <div className='text-[#bfaea0]'>
              AI 맞춤 문제 생성을 쓰려면 Auto Router(또는 OnlyChat)를 실행·로그인해 주세요. 별도 설치가 없어도 기본 퀴즈는 바로 사용할 수 있습니다.
            </div>
          </div>
          <div className='flex items-center gap-1.5'>
            <button
              type='button'
              onClick={() => {
                window.open('http://127.0.0.1:18880', '_blank', 'noopener,noreferrer');
                void refreshRouterStatus();
              }}
              className='btn btn-xs bg-[#d4884e] text-[#181512] border-transparent font-bold'
            >
              🔑 Auto Router 로그인/열기
            </button>
            <button
              type='button'
              onClick={() => void refreshRouterStatus()}
              className='btn btn-xs btn-ghost border border-[#4a3e32] text-[#f5efe6]'
            >
              🔄 다시 확인
            </button>
          </div>
        </div>
      )}

      {!consented ? (
        <div className='rounded-xl border border-[#d4884e]/40 bg-[#181512] p-3.5 flex flex-wrap items-center justify-between gap-3'>
          <div className='space-y-1 max-w-2xl'>
            <p className='font-bold text-[#f5efe6]'>
              따로 설정할 필요 없이 내 글의 <span className='text-[#8cf0d0]'>#태그</span>와{' '}
              <span className='text-[#d4884e]'>Secom 목표</span>를 AI가 자동 파악해 퀴즈·미니게임으로 장기 기억을 키워드립니다.
            </p>
            <p className='text-[#bfaea0]'>올 오토 AI 기억·성장 모드를 바로 켜는 것에 동의하십니까?</p>
          </div>
          <button
            type='button'
            onClick={handleConsentYes}
            className='btn btn-sm bg-[#d4884e] text-[#181512] border-transparent font-bold'
          >
            예 · 올 오토 시작
          </button>
        </div>
      ) : (
        <>
          {tags.length > 0 && (
            <div className='flex flex-wrap items-center gap-1.5'>
              <span className='text-[#a89b8d]'>감지된 #태그:</span>
              <button
                type='button'
                onClick={() => {
                  setSelectedTag('');
                  void startAllAutoSession('');
                }}
                className={`btn btn-xs ${!selectedTag ? 'bg-[#8cf0d0] text-[#0d1a16] border-transparent font-bold' : 'btn-ghost border border-[#383129]'}`}
              >
                전체 자동
              </button>
              {tags.map((tag) => (
                <button
                  key={tag}
                  type='button'
                  onClick={() => {
                    setSelectedTag(tag);
                    void startAllAutoSession(tag);
                  }}
                  className={`btn btn-xs ${selectedTag === tag ? 'bg-[#8cf0d0] text-[#0d1a16] border-transparent font-bold' : 'btn-ghost border border-[#383129] text-[#e8ded2]'}`}
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}

          {currentQuestion ? (
            <div className='rounded-xl border border-[#383129] bg-[#181512] p-4 space-y-3'>
              <div className='flex items-center justify-between text-[11px] text-[#bfaea0]'>
                <span>
                  라운드 {qIndex + 1}/{questions.length} ·{' '}
                  {currentQuestion.kind === 'choice'
                    ? '🎯 4지선다'
                    : currentQuestion.kind === 'ox'
                      ? '⭕❌ OX 판별'
                      : '✍️ 실전 적용'}
                </span>
                <span>점수: {score.correct}/{score.total}</span>
              </div>
              <p className='text-sm font-semibold text-[#f5efe6]'>{currentQuestion.prompt}</p>
              {currentQuestion.options && currentQuestion.options.length > 0 ? (
                <div className='grid grid-cols-1 md:grid-cols-2 gap-2'>
                  {currentQuestion.options.map((opt) => (
                    <button
                      key={opt}
                      type='button'
                      onClick={() => void submitAnswer(opt)}
                      className='btn btn-sm justify-start text-left h-auto py-2 bg-[#25201b] border-[#3f362c] text-[#f5efe6] hover:border-[#d4884e]'
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitAnswer(answerInput);
                  }}
                  className='flex gap-2'
                >
                  <input
                    type='text'
                    value={answerInput}
                    onChange={(e) => setAnswerInput(e.target.value)}
                    placeholder='오늘 목표에 적용할 한 줄을 입력하세요...'
                    className='input input-sm input-bordered flex-1 bg-[#14110e] border-[#383129] text-[#f5efe6]'
                  />
                  <button
                    type='submit'
                    className='btn btn-sm bg-[#8cf0d0] text-[#0d1a16] border-transparent font-bold'
                  >
                    제출
                  </button>
                </form>
              )}
            </div>
          ) : questions.length > 0 && qIndex >= questions.length ? (
            <div className='rounded-xl border border-[#2a4a3f] bg-[#181512] p-4 flex flex-wrap items-center justify-between gap-3'>
              <div className='space-y-1'>
                <div className='text-sm font-bold text-[#8cf0d0]'>
                  🎉 문어 보스 방어 돌파! 올 오토 라운드 완료 ({score.correct}/{score.total} 정답)
                </div>
                <p className='text-[11px] text-[#bfaea0]'>
                  학습 시간(+2분/문항, 오답 시에도 몰수 없음)과 복기 기록이 Desktop Expedition 성장 상태({expedition.rankTitle})에 반영되었습니다.
                </p>
              </div>
              <button
                type='button'
                disabled={loading}
                onClick={() => void startAllAutoSession()}
                className='btn btn-sm bg-[#d4884e] text-[#181512] border-transparent font-bold'
              >
                {loading ? '생성 중...' : '🎲 다음 라운드 시작'}
              </button>
            </div>
          ) : null}

          {roundFeedback && (
            <div className='rounded-lg border border-[#2a4a3f] bg-[#162822] px-3 py-2 text-[#8cf0d0]'>
              {roundFeedback}
            </div>
          )}
        </>
      )}
    </div>
  );
}
