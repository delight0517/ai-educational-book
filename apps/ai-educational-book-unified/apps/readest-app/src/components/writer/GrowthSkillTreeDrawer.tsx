'use client';
import React, { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { NotionClient, type NotionRecallPage } from '@/services/notion/NotionClient';
import { useSettingsStore } from '@/store/settingsStore';
export interface GrowthChecklistItem {
  id: string;
  label: string;
  done: boolean;
}
export interface SkillNode {
  id: string;
  name: string;
  category: string;
  folder_tag: string;
  keywords: string[];
  target_hours: number;
  logged_hours: number;
  reading_sessions: number;
  writing_sessions: number;
  quiz_correct: number;
  quiz_total: number;
  tree_stage: number;
  problem_goal: string;
  checklist: GrowthChecklistItem[];
}
export interface SelahSermonEntry {
  id: string;
  title: string;
  source_path: string;
  transcript: string;
  recorded_unix: number;
  last_quizzed_unix: number;
  key_takeaways: string[];
}
export interface ResearcherProfile {
  id: string;
  name: string;
  modality: string;
  modality_label: string;
  passion_score: number;
  speakable_accuracy: number;
  trials: number;
  negative_hits: number;
}
export interface CouncilMeetingRecord {
  timestamp_unix: number;
  trigger_reason: string;
  previous_modality: string;
  chosen_modality: string;
  summary: string;
  votes?: Array<{
    researcher_id: string;
    researcher_name: string;
    modality: string;
    score: number;
    rationale: string;
  }>;
}
interface RecallQuizCue {
  cueId: string;
  noteId: string;
  noteTitle: string;
  sectionTitle: string;
  question: string;
  expectedAnswer: string;
  hint: string;
}
interface RecallQuizSubmission {
  intervalDays: number;
  nextReviewAt: number;
}
interface RecallQuizPlan {
  intent: string;
  coachReply: string;
  isQuizRequest: boolean;
  cues: RecallQuizCue[];
}
export interface StudyTimeTotals {
  aiebSeconds: number;
  millieSeconds: number;
}

export interface StudyTimeLedger {
  totals: StudyTimeTotals;
  bySkill: Record<string, StudyTimeTotals>;
  lastUpdatedUnix: number;
  supported: boolean;
}

function formatStudyDuration(seconds: number): string {
  const totalMinutes = Math.floor(Math.max(0, seconds) / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return minutes + '분';
  if (minutes === 0) return hours + '시간';
  return hours + '시간 ' + minutes + '분';
}

function treeStageForHours(hours: number): number {
  if (hours >= 100) return 5;
  if (hours >= 25) return 4;
  if (hours >= 8) return 3;
  if (hours >= 2) return 2;
  return 1;
}
export interface GrowthDatabase {
  skills: SkillNode[];
  active_skill_id: string | null;
  sermons: SelahSermonEntry[];
  researchers: ResearcherProfile[];
  active_modality: string;
  council_logs: CouncilMeetingRecord[];
  recall_exclude_older_than_days: number;
  forest_quests_completed: number;
}
interface GrowthSkillTreeDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentText: string;
  documents: Array<{ id: string; title: string; body: string; updatedAt: string }>;
  onJumpToDocument: (docId: string) => void;
  onOpen3DForest: (skills: SkillNode[]) => void;
}
export default function GrowthSkillTreeDrawer({
  isOpen,
  onClose,
  currentText,
  documents,
  onJumpToDocument,
  onOpen3DForest,
}: GrowthSkillTreeDrawerProps) {
  const [db, setDb] = useState<GrowthDatabase | null>(null);
  const [studyTime, setStudyTime] = useState<StudyTimeLedger | null>(null);
  const [tab, setTab] = useState<'skill' | 'selah' | 'researchers' | 'notion'>('skill');
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillGoal, setNewSkillGoal] = useState('');
  const [newSkillKeywords, setNewSkillKeywords] = useState('');
  const [sermonTitle, setSermonTitle] = useState('');
  const [sermonText, setSermonText] = useState('');
  const [selahImporting, setSelahImporting] = useState(false);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [staleDays, setStaleDays] = useState(45);
  const [recallQuiz, setRecallQuiz] = useState<RecallQuizPlan | null>(null);
  const [recallAnswers, setRecallAnswers] = useState<Record<string, string>>({});
  const [recallSubmissions, setRecallSubmissions] = useState<Record<string, RecallQuizSubmission>>(
    {},
  );
  const [recallSubmittingId, setRecallSubmittingId] = useState<string | null>(null);
  const [readingStartedAt, setReadingStartedAt] = useState<number | null>(null);
  const [readingClockNow, setReadingClockNow] = useState(() => Date.now());
  const [notionPages, setNotionPages] = useState<NotionRecallPage[]>([]);
  const [notionLoading, setNotionLoading] = useState(false);
  const [notionLoadMessage, setNotionLoadMessage] = useState('');
  const notionSettings = useSettingsStore((state) => state.settings.notion);
  useEffect(() => {
    if (readingStartedAt === null) return;
    const timer = window.setInterval(() => setReadingClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [readingStartedAt]);
  const loadState = async () => {
    try {
      const state = await invoke<GrowthDatabase>('growth_get_state');
      setDb(state);
      setStaleDays(state.recall_exclude_older_than_days);
      const activityTime = await invoke<StudyTimeLedger>('growth_get_activity_time').catch(() => null);
      setStudyTime(activityTime);
    } catch (e) {
      setStatusMsg(`Rust 성장 엔진 연결 대기: ${String(e)}`);
    }
  };
  useEffect(() => {
    if (!isOpen) return;
    void loadState();
    const timer = window.setInterval(() => {
      void invoke<StudyTimeLedger>('growth_get_activity_time').then(setStudyTime).catch(() => {});
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [isOpen]);
  useEffect(() => {
    if (!isOpen || tab !== 'notion') return;
    if (!notionSettings?.enabled || !notionSettings.accessToken || !notionSettings.databaseId) {
      setNotionPages([]);
      setNotionLoadMessage('설정 > Notion에서 연결하면 최근 노트를 자동으로 불러옵니다.');
      return;
    }
    let active = true;
    setNotionLoading(true);
    setNotionLoadMessage('');
    void new NotionClient(notionSettings)
      .fetchRecentRecallPages(staleDays)
      .then((pages) => {
        if (!active) return;
        setNotionPages(pages);
        setNotionLoadMessage(`Notion에서 최근 ${staleDays}일 글 ${pages.length}건을 불러왔습니다.`);
      })
      .catch(() => {
        if (active) {
          setNotionPages([]);
          setNotionLoadMessage('Notion 문서를 불러오지 못했습니다. 연결 및 공유 설정을 확인해 주세요.');
        }
      })
      .finally(() => {
        if (active) setNotionLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, tab, staleDays, notionSettings]);

  if (!isOpen) return null;
  const activeSkill = db?.skills.find((s) => s.id === db.active_skill_id) ?? db?.skills[0] ?? null;
  const activeResearcher = db?.researchers.find(
    (researcher) => researcher.modality === db.active_modality,
  );
  const handleDetectFromWriting = async (isMillie: boolean) => {
    try {
      const res = await invoke<{ message: string; db: GrowthDatabase }>(
        'growth_detect_and_log_activity',
        {
          text: currentText || activeSkill?.keywords.join(' ') || '관계 대화',
          folderHint: activeSkill?.folder_tag ?? null,
          isReadingMillie: isMillie,
          hoursDelta: 0.5,
        },
      );
      setDb(res.db);
      setStatusMsg(res.message);
    } catch (e) {
      setStatusMsg(String(e));
    }
  };
  const handleStartReading = () => {
    const now = Date.now();
    setReadingStartedAt(now);
    setReadingClockNow(now);
    setStatusMsg(
      studyTime?.supported
        ? '타이머를 시작했습니다. AIEB와 밀리 전경 시간이 각각 자동 누적되며, 종료 시 중복 저장하지 않습니다.'
        : '독서 시간 기록을 시작했습니다. 종료하면 실제 경과 시간이 저장됩니다.',
    );
  };
  const handleStopReading = async () => {
    if (readingStartedAt === null) return;
    const elapsedMs = Math.max(0, Date.now() - readingStartedAt);
    setReadingStartedAt(null);
    if (studyTime?.supported) {
      setStatusMsg(
        'AIEB와 밀리의 전경 시간이 앱별로 자동 누적되었습니다. 타이머 시간은 중복 저장하지 않았습니다.',
      );
      return;
    }
    if (elapsedMs < 180_000) {
      setStatusMsg('3분 미만의 독서 시간은 기록하지 않았습니다.');
      return;
    }
    const hoursDelta = Math.round((elapsedMs / 3_600_000) * 100) / 100;
    try {
      const res = await invoke<{ message: string; db: GrowthDatabase }>(
        'growth_detect_and_log_activity',
        {
          text: currentText || activeSkill?.keywords.join(' ') || '독서',
          folderHint: activeSkill?.folder_tag ?? null,
          isReadingMillie: true,
          hoursDelta,
        },
      );
      setDb(res.db);
      setStatusMsg(
        `실제 독서 경과 ${(elapsedMs / 60_000).toFixed(1)}분 (${hoursDelta.toFixed(2)}h)을 저장했습니다. ${res.message}`,
      );
    } catch (e) {
      setStatusMsg(String(e));
    }
  };
  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSkillName.trim()) return;
    try {
      const next = await invoke<GrowthDatabase>('growth_upsert_skill', {
        skill: {
          id: `skill_${Date.now()}`,
          name: newSkillName.trim(),
          category: '사용자 맞춤 성장',
          folder_tag: `서재/${newSkillName.trim()}`,
          keywords: newSkillKeywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
          target_hours: 10000,
          logged_hours: 0.5,
          reading_sessions: 0,
          writing_sessions: 1,
          quiz_correct: 0,
          quiz_total: 0,
          tree_stage: 1,
          problem_goal: newSkillGoal.trim() || '1만 시간 몰입으로 삶에 체화하기',
          checklist: [
            { id: `c_${Date.now()}_1`, label: '관련 도서 15분 읽기 & 생각 기록', done: false },
            { id: `c_${Date.now()}_2`, label: '실전 말하기/행동 퀴즈 통과', done: false },
          ],
        },
      });
      setDb(next);
      setNewSkillName('');
      setNewSkillGoal('');
      setNewSkillKeywords('');
      setStatusMsg('새 1만 시간 스킬 노드가 추가되었습니다.');
    } catch (e) {
      setStatusMsg(String(e));
    }
  };
  const handleIngestSelah = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sermonTitle.trim() || !sermonText.trim()) return;
    try {
      const next = await invoke<GrowthDatabase>('growth_ingest_selah_sermon', {
        title: sermonTitle.trim(),
        sourcePath: 'Selah/음성변환_노트',
        transcript: sermonText.trim(),
      });
      setDb(next);
      setSermonTitle('');
      setSermonText('');
      setStatusMsg('Selah 설교 대본이 등록되어 주중 리마인더 & 퀴즈가 준비되었습니다.');
    } catch (e) {
      setStatusMsg(String(e));
    }
  };
  const handleImportSelahBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setStatusMsg('Selah 백업은 10MB 이하 파일만 가져올 수 있습니다.');
      return;
    }
    setSelahImporting(true);
    try {
      const backup = JSON.parse(await file.text()) as {
        appId?: unknown;
        backupVersion?: unknown;
        state?: { reflections?: unknown };
      };
      if (
        backup.appId !== 'selah' ||
        backup.backupVersion !== 1 ||
        !Array.isArray(backup.state?.reflections)
      ) {
        throw new Error('Selah 휴대용 백업 v1 형식이 아닙니다.');
      }
      if (backup.state.reflections.length > 500) {
        throw new Error('한 번에 최대 500건의 Selah 기록만 가져올 수 있습니다.');
      }
      let nextDb = db;
      let imported = 0;
      let skipped = 0;
      for (const value of backup.state.reflections) {
        if (!value || typeof value !== 'object') {
          skipped += 1;
          continue;
        }
        const reflection = value as {
          id?: unknown;
          ref?: unknown;
          date?: unknown;
          updatedAt?: unknown;
          createdAt?: unknown;
          text?: unknown;
          prayer?: unknown;
        };
        if (
          typeof reflection.id !== 'string' ||
          !reflection.id.trim() ||
          reflection.id.length > 120 ||
          typeof reflection.text !== 'string' ||
          !reflection.text.trim() ||
          reflection.text.length > 100_000
        ) {
          skipped += 1;
          continue;
        }
        const updatedAt =
          typeof reflection.updatedAt === 'string'
            ? reflection.updatedAt
            : typeof reflection.createdAt === 'string'
              ? reflection.createdAt
              : typeof reflection.date === 'string'
                ? reflection.date
                : '';
        if (!updatedAt || updatedAt.length > 80) {
          skipped += 1;
          continue;
        }
        const recordedAtMs = Date.parse(updatedAt);
        if (!Number.isFinite(recordedAtMs) || recordedAtMs <= 0) {
          skipped += 1;
          continue;
        }
        const sourcePath = `Selah/백업/${reflection.id}/${updatedAt}`;
        if (nextDb?.sermons.some((sermon) => sermon.source_path === sourcePath)) {
          skipped += 1;
          continue;
        }
        const title =
          (typeof reflection.ref === 'string' && reflection.ref.trim()) ||
          (typeof reflection.date === 'string' && reflection.date.trim()) ||
          'Selah 묵상';
        const prayer =
          typeof reflection.prayer === 'string' && reflection.prayer.trim()
            ? `\n\n기도: ${reflection.prayer.trim()}`
            : '';
        nextDb = await invoke<GrowthDatabase>('growth_ingest_selah_sermon', {
          title: title.slice(0, 200),
          sourcePath,
          transcript: `${reflection.text.trim().slice(0, 100_000)}${prayer}`,
          recordedUnix: Math.floor(recordedAtMs / 1000),
        });
        setDb(nextDb);
        imported += 1;
      }
      setStatusMsg(
        `Selah 백업에서 새 기록 ${imported}건을 가져왔습니다. 중복 ${skipped}건은 건너뛰었습니다.`,
      );
    } catch (error) {
      setStatusMsg(
        error instanceof SyntaxError
          ? 'Selah 백업 JSON을 읽지 못했습니다.'
          : `Selah 백업 가져오기 실패: ${String(error)}`,
      );
    } finally {
      setSelahImporting(false);
    }
  };
  const handleCreateRecallQuiz = async (
    source:
      | { id: string; title: string; body: string; updatedAtUnixMs?: number }
      | Array<{ id: string; title: string; body: string; updatedAtUnixMs?: number }>,
  ) => {
    try {
      const notes = Array.isArray(source) ? source : [source];
      const plan = await invoke<RecallQuizPlan>('recall_plan_quiz_from_chat', {
        userMessage: '이 노트 복습 퀴즈 만들어줘',
        notes: notes.map((note) => ({
          id: note.id,
          title: note.title,
          body: note.body,
          updatedAtUnixMs: note.updatedAtUnixMs ?? null,
        })),
      });
      setRecallQuiz(plan);
      setRecallAnswers({});
      setRecallSubmissions({});
      setStatusMsg(plan.coachReply || '회상 퀴즈를 준비했습니다.');
    } catch (e) {
      setStatusMsg(String(e));
    }
  };
  const handleSubmitRecallAnswer = async (cue: RecallQuizCue, confidence: number) => {
    const userProse = recallAnswers[cue.cueId]?.trim() ?? '';
    if (!userProse) {
      setStatusMsg('먼저 회상 답안을 입력해 주세요.');
      return;
    }
    setRecallSubmittingId(cue.cueId);
    try {
      const saved = await invoke<RecallQuizSubmission>('recall_submit_attempt', {
        noteId: cue.noteId,
        noteTitle: cue.noteTitle,
        sectionTitle: cue.sectionTitle,
        prompt: cue.question,
        userProse,
        sketchSvg: '',
        aiFeedback: '',
        confidence,
      });
      setRecallSubmissions((current) => ({ ...current, [cue.cueId]: saved }));
      setStatusMsg('답안과 다음 복습 일정을 저장했습니다.');
    } catch (e) {
      setStatusMsg(String(e));
    } finally {
      setRecallSubmittingId(null);
    }
  };
  const handleNegativeFeedback = async (isNegative: boolean) => {
    const triggerReason =
      feedbackComment.trim() || (isNegative ? '교육 방식 변경 요청' : '열정적 학습 완료');
    let preferredModality: string | undefined;
    let routerRationale: string | undefined;
    let routerUnavailable = false;
    if (isNegative) {
      try {
        const response = await fetch('http://127.0.0.1:18880/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(15_000),
          body: JSON.stringify({
            model: 'codex-app-server/auto',
            messages: [
              {
                role: 'system',
                content:
                  'You are a learning-method council. Return only JSON with keys recommended_modality and rationale. recommended_modality must be one of visual_diagram, real_life_roleplay, socratic_dialogue, story_metaphor. Choose a modality different from the failed current one when justified. Base the choice on the learner feedback and profile scores. Keep rationale under 300 characters. Do not invent source URLs or claim to create images.',
              },
              {
                role: 'user',
                content: JSON.stringify({
                  learnerFeedback: triggerReason,
                  currentModality: db?.active_modality ?? '',
                  researchers: (db?.researchers ?? []).map((r) => ({
                    modality: r.modality,
                    passionScore: r.passion_score,
                    speakableAccuracy: r.speakable_accuracy,
                    trials: r.trials,
                    negativeHits: r.negative_hits,
                  })),
                }),
              },
            ],
            stream: false,
          }),
        });
        if (!response.ok) throw new Error('AI Router request failed (' + response.status + ')');
        const payload = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = payload.choices?.[0]?.message?.content?.trim() ?? '';
        const json = content.match(/\{[\s\S]*\}/)?.[0];
        if (!json) throw new Error('AI Router council returned no JSON recommendation');
        const result = JSON.parse(json) as { recommended_modality?: unknown; rationale?: unknown };
        const allowedModalities = [
          'visual_diagram',
          'real_life_roleplay',
          'socratic_dialogue',
          'story_metaphor',
        ];
        if (
          typeof result.recommended_modality !== 'string' ||
          !allowedModalities.includes(result.recommended_modality)
        ) {
          throw new Error('AI Router council returned an unsupported learning modality');
        }
        preferredModality = result.recommended_modality;
        if (typeof result.rationale === 'string') routerRationale = result.rationale.slice(0, 400);
      } catch {
        routerUnavailable = true;
      }
    }

    try {
      const next = await invoke<GrowthDatabase>('growth_record_learning_feedback', {
        triggerReason,
        isNegative,
        passionRating: isNegative ? 0.2 : 0.92,
        speakableOk: !isNegative,
        preferredModality,
        routerRationale,
      });
      setDb(next);
      setFeedbackComment('');
      if (isNegative && preferredModality && next.active_modality === preferredModality) {
        setStatusMsg(
          `AI Router 연구원 추천을 저장했습니다: ${next.researchers.find((r) => r.modality === next.active_modality)?.modality_label ?? next.active_modality}`,
        );
      } else if (isNegative && routerUnavailable) {
        setStatusMsg(
          'AI Router 연결이 없어 저장된 학습 반응 기반 연구원 모의 투표를 적용했습니다.',
        );
      } else {
        setStatusMsg(
          isNegative
            ? '연구원 회의에서 새로운 교육 방식을 선택했습니다.'
            : '학습 열정 및 말하기 정교화 지표가 상승했습니다!',
        );
      }
    } catch (e) {
      setStatusMsg(String(e));
    }
  };
  const cutoffMs = Date.now() - staleDays * 86400 * 1000;
  const recentDocs = documents.filter((d) => {
    const t = Date.parse(d.updatedAt);
    return !Number.isNaN(t) && t >= cutoffMs;
  });
  return (
    <div className='fixed inset-0 z-[110] flex justify-end bg-black/55 backdrop-blur-sm'>
      {' '}
      <div className='flex h-full w-full max-w-3xl flex-col border-l border-base-300 bg-base-100 shadow-2xl'>
        {' '}
        <div className='flex items-center justify-between border-b border-base-300 px-5 py-3'>
          {' '}
          <div>
            {' '}
            <h2 className='text-sm font-bold'>
              {' '}
              🌱 1만 시간 스킬트리 · AI 성장 가이드 & 진화 연구원{' '}
            </h2>{' '}
            <p className='text-[11px] opacity-60'>
              {' '}
              밀리의 서재 · Selah 설교 · 노션 배제 필터 · 3D 숲 & 마을 교실 연동 (Rust 엔진){' '}
            </p>{' '}
          </div>{' '}
          <div className='flex items-center gap-1.5'>
            {' '}
            <button
              type='button'
              className='btn btn-xs btn-success'
              onClick={() => onOpen3DForest(db?.skills ?? [])}
            >
              {' '}
              🌲 3D 숲 & 마을 열기{' '}
            </button>{' '}
            <button type='button' className='btn btn-xs btn-ghost' onClick={onClose}>
              {' '}
              ✕{' '}
            </button>{' '}
          </div>{' '}
        </div>{' '}
        <div className='flex gap-1 border-b border-base-300 px-5 py-2 text-xs'>
          {' '}
          {[
            ['skill', '🌳 스킬트리 & 밀리'],
            ['selah', '🎙 Selah 설교 주중퀴즈'],
            ['researchers', '🧪 개인 연구원 회의'],
            ['notion', '📓 노션 · 본문 바로가기'],
          ].map(([id, label]) => (
            <button
              key={id}
              type='button'
              onClick={() => setTab(id as typeof tab)}
              className={`btn btn-xs ${tab === id ? 'btn-primary' : 'btn-ghost'}`}
            >
              {' '}
              {label}{' '}
            </button>
          ))}{' '}
        </div>{' '}
        <div className='flex-1 overflow-y-auto p-5 space-y-4 text-xs'>
          {' '}
          {tab === 'skill' && db && (
            <>
              {' '}
              <div className='rounded-xl border border-base-300 bg-base-200/40 p-3 space-y-2' aria-label='자동 학습 시간'>
                <div className='font-semibold'>AIEB · 밀리 자동 학습시간</div>
                {studyTime?.supported ? (
                  <div className='flex flex-wrap gap-x-4 gap-y-1 opacity-80'>
                    <span>AIEB {formatStudyDuration(studyTime.totals.aiebSeconds)}</span>
                    <span>밀리의 서재 {formatStudyDuration(studyTime.totals.millieSeconds)}</span>
                    <span>합계 {formatStudyDuration(studyTime.totals.aiebSeconds + studyTime.totals.millieSeconds)}</span>
                  </div>
                ) : (
                  <div className='opacity-70'>Windows에서 AIEB 또는 밀리 창이 앞에 있을 때만 기록합니다.</div>
                )}
                <p className='opacity-60'>{studyTime?.supported ? '전경 앱 하나의 시간만 앱별로 누적하고, 선택된 성장 스킬 시간에 합산합니다. 수동 타이머를 켜도 자동 기록은 계속되며 중복 저장하지 않습니다.' : '전경 앱 감지가 지원되지 않는 환경에서는 수동 타이머 종료 시 밀리 학습 시간으로 기록합니다.'}</p>
              </div>
              <div className='grid grid-cols-1 md:grid-cols-2 gap-3'>
                {' '}
                {db.skills.map((s) => {
                  const appTime = studyTime?.bySkill[s.id];
                  const trackedHours = ((appTime?.aiebSeconds ?? 0) + (appTime?.millieSeconds ?? 0)) / 3600;
                  const loggedHours = s.logged_hours + trackedHours;
                  const treeStage = Math.max(s.tree_stage, treeStageForHours(loggedHours));
                  const pct = Math.min(100, (loggedHours / s.target_hours) * 100);
                  return (
                    <div
                      key={s.id}
                      className={`rounded-xl border p-3 space-y-2 ${s.id === activeSkill?.id ? 'border-primary bg-primary/5' : 'border-base-300'}`}
                    >
                      {' '}
                      <div className='flex items-center justify-between'>
                        {' '}
                        <span className='font-bold text-sm'>{s.name}</span>{' '}
                        <span className='badge badge-xs badge-success'>
                          나무 Lv.{treeStage}
                        </span>{' '}
                      </div>{' '}
                      <p className='opacity-70'>{s.problem_goal}</p>{' '}
                      <progress
                        className='progress progress-primary w-full'
                        value={pct}
                        max={100}
                      />{' '}
                      <div className='flex justify-between text-[11px] opacity-65'>
                        {' '}
                        <span>
                          {' '}
                          {loggedHours.toFixed(1)}h / {s.target_hours}h{' '}
                        </span>{' '}
                        <span>
                          {' '}
                          독서 {s.reading_sessions} · 집필 {s.writing_sessions}{' '}
                        </span>{' '}
                      </div>{' '}
                      <div className='space-y-1 pt-1'>
                        {' '}
                        {s.checklist.map((c) => (
                          <label key={c.id} className='flex items-center gap-2 cursor-pointer'>
                            {' '}
                            <input
                              type='checkbox'
                              checked={c.done}
                              onChange={() =>
                                void invoke<GrowthDatabase>('growth_toggle_checklist', {
                                  skillId: s.id,
                                  checklistId: c.id,
                                }).then(setDb)
                              }
                              className='checkbox checkbox-xs checkbox-primary'
                            />{' '}
                            <span className={c.done ? 'line-through opacity-50' : ''}>
                              {' '}
                              {c.label}{' '}
                            </span>{' '}
                          </label>
                        ))}{' '}
                      </div>{' '}
                    </div>
                  );
                })}{' '}
              </div>{' '}
              <div className='flex flex-wrap gap-2 rounded-xl border border-base-300 bg-base-200/40 p-3'>
                {' '}
                <button
                  type='button'
                  className='btn btn-xs btn-outline'
                  onClick={() => void invoke('launch_millie_app').catch(() => {})}
                >
                  {' '}
                  📱 밀리의 서재 실행{' '}
                </button>{' '}
                <button
                  type='button'
                  className={`btn btn-xs ${readingStartedAt === null ? 'btn-primary' : 'btn-error'}`}
                  onClick={() =>
                    void (readingStartedAt === null ? handleStartReading() : handleStopReading())
                  }
                  aria-pressed={readingStartedAt !== null}
                >
                  {' '}
                  {readingStartedAt === null
                    ? '📖 독서 타이머 시작'
                    : `⏹ 독서 저장 · ${String(Math.floor((readingClockNow - readingStartedAt) / 3_600_000)).padStart(2, '0')}:${String(Math.floor(((readingClockNow - readingStartedAt) % 3_600_000) / 60_000)).padStart(2, '0')}:${String(Math.floor(((readingClockNow - readingStartedAt) % 60_000) / 1000)).padStart(2, '0')}`}{' '}
                </button>{' '}
                <button
                  type='button'
                  className='btn btn-xs btn-secondary'
                  onClick={() => void handleDetectFromWriting(false)}
                >
                  {' '}
                  ✍ 현재 원고 주제 자동 연결 (+0.5h 수동 기록){' '}
                </button>{' '}
              </div>{' '}
              <form
                onSubmit={(e) => void handleAddSkill(e)}
                className='rounded-xl border border-base-300 p-3 space-y-2'
              >
                {' '}
                <div className='font-bold'>+ 새 성장 스킬트리 추가</div>{' '}
                <input
                  value={newSkillName}
                  onChange={(e) => setNewSkillName(e.target.value)}
                  className='input input-xs input-bordered w-full'
                  placeholder='스킬 이름 (예: 갈등 없는 말하기, 감정 경청)'
                />{' '}
                <input
                  value={newSkillGoal}
                  onChange={(e) => setNewSkillGoal(e.target.value)}
                  className='input input-xs input-bordered w-full'
                  placeholder='해결하고자 하는 문제 / 달성 목표'
                />{' '}
                <input
                  value={newSkillKeywords}
                  onChange={(e) => setNewSkillKeywords(e.target.value)}
                  className='input input-xs input-bordered w-full'
                  placeholder='자동 인식 키워드 (쉼표 구분: 관계, 말, 경청, 여자친구)'
                />{' '}
                <button type='submit' className='btn btn-xs btn-primary'>
                  {' '}
                  스킬트리 등록{' '}
                </button>{' '}
              </form>{' '}
            </>
          )}{' '}
          {tab === 'selah' && db && (
            <div className='space-y-3'>
              {' '}
              <div className='flex items-center justify-between rounded-xl border border-base-300 bg-base-200/40 p-3'>
                {' '}
                <span>Selah 설교 녹음·노트 텍스트 변환 및 주중(수/목) 리마인더 퀴즈</span>{' '}
                <button
                  type='button'
                  className='btn btn-xs btn-outline'
                  onClick={() => void invoke('launch_selah_app').catch(() => {})}
                >
                  {' '}
                  🎙 Selah 앱 열기{' '}
                </button>{' '}
              </div>{' '}
              <label className='flex items-center gap-2 rounded-xl border border-base-300 p-3 eink-bordered'>
                <span>Selah 휴대용 백업 v1 가져오기 (이 기기에 저장)</span>
                <input
                  aria-label='Selah 백업 JSON 가져오기'
                  type='file'
                  accept='.json,application/json'
                  disabled={selahImporting}
                  onChange={(e) => void handleImportSelahBackup(e)}
                  className='file-input file-input-xs file-input-bordered'
                />
              </label>{' '}
              <form
                onSubmit={(e) => void handleIngestSelah(e)}
                className='space-y-2 rounded-xl border border-base-300 p-3'
              >
                {' '}
                <input
                  value={sermonTitle}
                  onChange={(e) => setSermonTitle(e.target.value)}
                  className='input input-xs input-bordered w-full'
                  placeholder='설교 제목 (예: 사랑은 오래 참고 온유하며)'
                />{' '}
                <textarea
                  value={sermonText}
                  onChange={(e) => setSermonText(e.target.value)}
                  className='textarea textarea-xs textarea-bordered w-full h-24'
                  placeholder='Selah에서 녹음/텍스트 변환된 설교 노트 붙여넣기...'
                />{' '}
                <button type='submit' className='btn btn-xs btn-primary'>
                  {' '}
                  주중 리마인더 & 퀴즈 등록{' '}
                </button>{' '}
              </form>{' '}
              {db.sermons.map((s) => (
                <div key={s.id} className='rounded-xl border border-base-300 p-3 space-y-2'>
                  {' '}
                  <div className='font-bold'>{s.title}</div>{' '}
                  <div className='opacity-70'>핵심 요약: {s.key_takeaways.join(' / ')}</div>{' '}
                  <button
                    type='button'
                    className='btn btn-xs btn-primary'
                    onClick={() =>
                      void handleCreateRecallQuiz({
                        id: s.id,
                        title: s.title,
                        body: s.transcript,
                        updatedAtUnixMs: s.recorded_unix * 1000,
                      })
                    }
                  >
                    {' '}
                    이 설교로 회상 퀴즈 만들기{' '}
                  </button>{' '}
                </div>
              ))}{' '}
            </div>
          )}{' '}
          {tab === 'researchers' && db && (
            <div className='space-y-3'>
              {' '}
              <div className='rounded-xl border border-primary/30 bg-primary/5 p-3'>
                {' '}
                현재 선택된 최적 교육 방식:{' '}
                <strong className='text-primary'>
                  {' '}
                  {activeResearcher?.modality_label ?? db.active_modality}{' '}
                </strong>{' '}
              </div>{' '}
              <div className='grid grid-cols-1 sm:grid-cols-2 gap-2'>
                {' '}
                {db.researchers.map((r) => (
                  <div key={r.id} className='rounded-xl border border-base-300 p-3'>
                    {' '}
                    <div className='font-bold'>{r.name}</div>{' '}
                    <div className='opacity-70 mb-1'>{r.modality_label}</div>{' '}
                    <div className='text-[11px] opacity-80'>
                      {' '}
                      열정 지수 {(r.passion_score * 100).toFixed(0)}% · 말하기 실천 정교도{' '}
                      {(r.speakable_accuracy * 100).toFixed(0)}%{' '}
                    </div>{' '}
                  </div>
                ))}{' '}
              </div>{' '}
              <div className='rounded-xl border border-base-300 p-3 space-y-2'>
                {' '}
                <input
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                  className='input input-xs input-bordered w-full'
                  placeholder='피드백 입력 (예: 글만 읽으니 지루해, 이미지나 롤플레이로 해줘)'
                />{' '}
                <div className='flex gap-2'>
                  {' '}
                  <button
                    type='button'
                    className='btn btn-xs btn-success'
                    onClick={() => void handleNegativeFeedback(false)}
                  >
                    {' '}
                    👍 열정적으로 외워지고 입 밖으로 잘 나옴{' '}
                  </button>{' '}
                  <button
                    type='button'
                    className='btn btn-xs btn-warning'
                    onClick={() => void handleNegativeFeedback(true)}
                  >
                    {' '}
                    👎 변곡점/부정 피드백 (연구원 회의 소집){' '}
                  </button>{' '}
                </div>{' '}
              </div>{' '}
              {db.council_logs.map((log, i) => (
                <div
                  key={i}
                  className='rounded-xl border border-base-300 bg-base-200/40 p-2.5 text-[11px]'
                >
                  {' '}
                  <p>{log.summary}</p>{' '}
                  {log.votes && log.votes.length > 0 && (
                    <details className='mt-2'>
                      {' '}
                      <summary className='cursor-pointer font-medium'>
                        {' '}
                        역할별 모의 투표 결과 {log.votes.length}건{' '}
                      </summary>{' '}
                      <div className='mt-2 space-y-1'>
                        {' '}
                        {log.votes.map((vote) => (
                          <div
                            key={vote.researcher_id}
                            className='rounded border border-base-300 p-2'
                          >
                            {' '}
                            <div className='font-medium'>
                              {' '}
                              {vote.researcher_name} · {vote.modality} · 점수{' '}
                              {vote.score.toFixed(2)}{' '}
                            </div>{' '}
                            <div className='opacity-75'>{vote.rationale}</div>{' '}
                          </div>
                        ))}{' '}
                      </div>{' '}
                    </details>
                  )}{' '}
                </div>
              ))}{' '}
            </div>
          )}{' '}
          {tab === 'notion' && (
            <div className='space-y-3'>
              {' '}
              <div className='rounded-xl border border-base-300 p-3 flex items-center justify-between gap-3'>
                {' '}
                <span>Recall Quiz에서 제외할 오래된 노트 기준 (일):</span>{' '}
                <input
                  type='number'
                  min={1}
                  max={3650}
                  value={staleDays}
                  onChange={(e) => setStaleDays(Number(e.target.value) || 45)}
                  className='input input-xs input-bordered w-24'
                />{' '}
              </div>{' '}
              <div className='text-[11px] opacity-70'>
                {' '}
                최근 {staleDays}일 이내 로컬 글 {recentDocs.length}건 / Notion 글 {notionPages.length}건
                ${notionLoading ? '(불러오는 중…)' : ''}{' '}
              </div>{' '}
              {notionLoadMessage && <div role='status' className='text-[11px] opacity-70'>{notionLoadMessage}</div>}{' '}
              <button
                type='button'
                className='btn btn-sm btn-primary'
                disabled={notionLoading || recentDocs.length + notionPages.length === 0}
                onClick={() =>
                  void handleCreateRecallQuiz([
                    ...recentDocs.map((doc) => ({
                      id: doc.id,
                      title: doc.title,
                      body: doc.body,
                      updatedAtUnixMs: Date.parse(doc.updatedAt),
                    })),
                    ...notionPages.map((page) => ({
                      id: `notion:${page.id}`,
                      title: page.title,
                      body: page.body,
                      updatedAtUnixMs: Date.parse(page.updatedAt),
                    })),
                  ])
                }
              >
                최근 노트로 회상 퀴즈 만들기
              </button>{' '}
              <div className='space-y-2'>
                {' '}
                {recentDocs.map((d) => (
                  <div
                    key={d.id}
                    className='flex items-center justify-between rounded-xl border border-base-300 p-2.5'
                  >
                    {' '}
                    <div className='min-w-0 pr-2'>
                      {' '}
                      <div className='font-bold truncate'>{d.title || '제목 없는 글'}</div>{' '}
                      <div className='text-[11px] opacity-60 truncate'>
                        {' '}
                        {(d.body || '').slice(0, 80)}{' '}
                      </div>{' '}
                    </div>{' '}
                    <div className='flex shrink-0 gap-1'>
                      {' '}
                      <button
                        type='button'
                        className='btn btn-xs btn-outline'
                        onClick={() =>
                          void handleCreateRecallQuiz({
                            id: d.id,
                            title: d.title,
                            body: d.body,
                            updatedAtUnixMs: Date.parse(d.updatedAt),
                          })
                        }
                      >
                        {' '}
                        회상 퀴즈{' '}
                      </button>{' '}
                      <button
                        type='button'
                        className='btn btn-xs btn-primary'
                        onClick={() => {
                          onJumpToDocument(d.id);
                          onClose();
                        }}
                      >
                        {' '}
                        본문 열기 →{' '}
                      </button>{' '}
                    </div>{' '}
                  </div>
                ))}{' '}
              </div>{' '}
                {notionPages.map((page) => (
                  <div
                    key={page.id}
                    className='flex items-center justify-between rounded-xl border border-base-300 p-2.5'
                  >
                    <div className='min-w-0 pr-2'>
                      <a href={page.url} target='_blank' rel='noreferrer' className='font-bold truncate underline'>
                        {page.title}
                      </a>
                      <div className='text-[11px] opacity-60 truncate'>{page.body.slice(0, 80)}</div>
                    </div>
                    <button
                      type='button'
                      className='btn btn-xs btn-outline'
                      onClick={() =>
                        void handleCreateRecallQuiz({
                          id: `notion:${page.id}`,
                          title: page.title,
                          body: page.body,
                          updatedAtUnixMs: Date.parse(page.updatedAt),
                        })
                      }
                    >
                      회상 퀴즈
                    </button>
                  </div>
                ))}{' '}
            </div>
          )}{' '}
          {recallQuiz && recallQuiz.cues.length > 0 && (
            <section
              aria-label='생성된 회상 퀴즈'
              className='rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2'
            >
              {' '}
              <h3 className='font-bold'>회상 퀴즈 · {recallQuiz.cues.length}문제</h3>{' '}
              {recallQuiz.cues.map((cue) => {
                const submission = recallSubmissions[cue.cueId];
                return (
                  <details
                    key={cue.cueId}
                    open={Boolean(submission)}
                    className='rounded-lg border border-base-300 p-2'
                  >
                    {' '}
                    <summary className='cursor-pointer font-medium'>{cue.question}</summary>{' '}
                    {cue.hint && <p className='mt-2 opacity-70'>힌트: {cue.hint}</p>}{' '}
                    <label className='mt-2 block text-sm'>
                      {' '}
                      회상 답안{' '}
                      <textarea
                        aria-label={'회상 답안: ' + cue.noteTitle}
                        className='textarea textarea-bordered mt-1 w-full'
                        value={recallAnswers[cue.cueId] ?? ''}
                        onChange={(event) =>
                          setRecallAnswers((current) => ({
                            ...current,
                            [cue.cueId]: event.target.value,
                          }))
                        }
                        disabled={Boolean(submission) || recallSubmittingId === cue.cueId}
                        rows={3}
                      />{' '}
                    </label>{' '}
                    {!submission && (
                      <div className='mt-2 flex flex-wrap gap-2' aria-label='회상 답안 평가'>
                        {' '}
                        <button
                          type='button'
                          className='btn btn-xs btn-outline'
                          disabled={recallSubmittingId === cue.cueId}
                          onClick={() => void handleSubmitRecallAnswer(cue, 1)}
                        >
                          {' '}
                          다시 · 1{' '}
                        </button>{' '}
                        <button
                          type='button'
                          className='btn btn-xs btn-outline'
                          disabled={recallSubmittingId === cue.cueId}
                          onClick={() => void handleSubmitRecallAnswer(cue, 2)}
                        >
                          {' '}
                          어려움 · 2{' '}
                        </button>{' '}
                        <button
                          type='button'
                          className='btn btn-xs btn-outline'
                          disabled={recallSubmittingId === cue.cueId}
                          onClick={() => void handleSubmitRecallAnswer(cue, 3)}
                        >
                          {' '}
                          좋음 · 3{' '}
                        </button>{' '}
                        <button
                          type='button'
                          className='btn btn-xs btn-outline'
                          disabled={recallSubmittingId === cue.cueId}
                          onClick={() => void handleSubmitRecallAnswer(cue, 4)}
                        >
                          {' '}
                          쉬움 · 4{' '}
                        </button>{' '}
                      </div>
                    )}{' '}
                    {submission && (
                      <div role='status' className='mt-2 rounded-lg bg-success/10 p-2'>
                        {' '}
                        <p>
                          {' '}
                          다음 복습: {new Date(submission.nextReviewAt).toLocaleString()} ·{' '}
                          {submission.intervalDays}일 간격{' '}
                        </p>{' '}
                        <p>정답: {cue.expectedAnswer}</p>{' '}
                      </div>
                    )}{' '}
                  </details>
                );
              })}{' '}
            </section>
          )}{' '}
          {statusMsg && (
            <div className='rounded-lg bg-info/10 px-3 py-2 text-info'>{statusMsg}</div>
          )}{' '}
        </div>{' '}
      </div>{' '}
    </div>
  );
}
