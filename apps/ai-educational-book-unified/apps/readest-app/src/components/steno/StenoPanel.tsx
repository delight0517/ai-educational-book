'use client';

import ViaPresetManager from './ViaPresetManager';

import { useState, useEffect, useMemo } from 'react';
import {
  checkPloverRunning,
  launchPloverApp,
  lookupStenoChords,
  getPloverConfigInfo,
  STENO_KEYBOARD_LAYOUT,
  CORE_STENO_DICTIONARY,
  type StenoChordEntry,
  type StenoKeyMap,
} from '@/services/steno/ploverService';
import {
  BEGINNER_STENO_CHECKPOINTS,
  STENO_PRACTICE_TARGETS,
  evaluateStenoPracticeInput,
  getCourseCompletionPercent,
  loadStenoCourseProgress,
  resetStenoCourseProgress,
  saveStenoCourseProgress,
  toggleCheckpointCompleted,
  type StenoCheckpointId,
  type StenoCourseProgress,
  type StenoDeviceMode,
} from '@/services/steno/stenoCourse';
import {
  STENO_TUTOR_STARTER_QUESTIONS,
  askStenoTutor,
  getStenoTutorConnectionStatus,
  type StenoTutorConnectionStatus,
  type StenoTutorMessage,
} from '@/services/steno/stenoTutorService';

interface StenoPanelProps {
  wordCount: number;
  charCountWithSpaces: number;
  onInsertText?: (text: string) => void;
}

export default function StenoPanel({
  wordCount,
  charCountWithSpaces,
  onInsertText,
}: StenoPanelProps) {
  const [ploverRunning, setPloverRunning] = useState<boolean | null>(null);
  const [isLaunching, setIsLaunching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<StenoChordEntry[]>(
    CORE_STENO_DICTIONARY.slice(0, 12)
  );
  const [selectedKey, setSelectedKey] = useState<StenoKeyMap | null>(null);
  const [showCheatSheet, setShowCheatSheet] = useState(false);
  const [activeTab, setActiveTab] = useState<'course' | 'tutor' | 'dictionary'>('course');

  // Beginner Checkpoint Course state
  const [courseProgress, setCourseProgress] = useState<StenoCourseProgress>(() =>
    loadStenoCourseProgress()
  );
  const [practiceTargetId, setPracticeTargetId] = useState<string>(STENO_PRACTICE_TARGETS[0]!.id);
  const [practiceInput, setPracticeInput] = useState('');
  const [practiceFeedback, setPracticeFeedback] = useState<string | null>(null);

  // OnlyChat Steno Tutor state
  const [tutorStatus, setTutorStatus] = useState<StenoTutorConnectionStatus | null>(null);
  const [tutorMessages, setTutorMessages] = useState<StenoTutorMessage[]>([]);
  const [tutorInput, setTutorInput] = useState('');
  const [isTutorLoading, setIsTutorLoading] = useState(false);

  // Check Plover status on mount
  const refreshStatus = async () => {
    try {
      const running = await checkPloverRunning();
      setPloverRunning(running);
      await getPloverConfigInfo();
    } catch {
      setPloverRunning(false);
    }
  };

  useEffect(() => {
    void refreshStatus();
    const interval = setInterval(() => {
      void refreshStatus();
    }, 8000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getStenoTutorConnectionStatus().then((status) => {
      if (!cancelled) {
        setTutorStatus(status);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Handle Search
  useEffect(() => {
    let cancelled = false;
    const runSearch = async () => {
      if (!searchQuery.trim()) {
        setSearchResults(CORE_STENO_DICTIONARY.slice(0, 12));
        return;
      }
      const results = await lookupStenoChords(searchQuery);
      if (!cancelled) {
        setSearchResults(results);
      }
    };

    const timer = setTimeout(() => {
      void runSearch();
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  // Handle Launch
  const handleLaunch = async () => {
    setIsLaunching(true);
    try {
      await launchPloverApp();
      // Wait for process to spawn
      setTimeout(async () => {
        await refreshStatus();
        setIsLaunching(false);
      }, 2000);
    } catch {
      setIsLaunching(false);
    }
  };

  // Keystroke / Finger movement comfort calculation
  const savedKeystrokes = useMemo(() => {
    if (charCountWithSpaces === 0 || wordCount === 0) return 0;
    const estimatedStenoStrokes = Math.ceil(wordCount * 1.25);
    return Math.max(0, charCountWithSpaces - estimatedStenoStrokes);
  }, [wordCount, charCountWithSpaces]);

  const savingsPercent = useMemo(() => {
    if (charCountWithSpaces === 0) return 0;
    return Math.min(85, Math.round((savedKeystrokes / charCountWithSpaces) * 100));
  }, [savedKeystrokes, charCountWithSpaces]);

  // Quick search keywords
  const quickWords = ['book', 'education', 'write', 'learn', 'think', 'chapter', 'however', 'because'];

  const completionPercent = useMemo(
    () => getCourseCompletionPercent(courseProgress),
    [courseProgress]
  );

  const activePracticeTarget = useMemo(
    () =>
      STENO_PRACTICE_TARGETS.find((t) => t.id === practiceTargetId) ?? STENO_PRACTICE_TARGETS[0]!,
    [practiceTargetId]
  );

  const handleDeviceModeChange = (mode: StenoDeviceMode) => {
    const next = saveStenoCourseProgress({
      ...courseProgress,
      deviceMode: mode,
    });
    setCourseProgress(next);
  };

  const handleToggleCheckpoint = (id: StenoCheckpointId) => {
    setCourseProgress((prev) => toggleCheckpointCompleted(prev, id));
  };

  const handleResetCourse = () => {
    setCourseProgress(resetStenoCourseProgress());
    setPracticeInput('');
    setPracticeFeedback(null);
  };

  const handlePracticeInputChange = (value: string) => {
    setPracticeInput(value);
    const result = evaluateStenoPracticeInput(value, activePracticeTarget);
    if (!result.matched) {
      setPracticeFeedback(null);
      return;
    }

    const updatedWords = Array.from(
      new Set([...courseProgress.completedPracticeWords, activePracticeTarget.word])
    );
    let nextProgress = saveStenoCourseProgress({
      ...courseProgress,
      completedPracticeWords: updatedWords,
    });

    if (activePracticeTarget.word === 'the' || activePracticeTarget.word === 'read') {
      nextProgress = toggleCheckpointCompleted(nextProgress, 'first-chord', true);
    }
    if (activePracticeTarget.word === 'book' || activePracticeTarget.word === 'write') {
      nextProgress = toggleCheckpointCompleted(nextProgress, 'first-chord', true);
      nextProgress = toggleCheckpointCompleted(nextProgress, 'first-word-complete', true);
    }

    setCourseProgress(nextProgress);
    setPracticeFeedback(
      result.mode === 'word'
        ? `🎉 "${activePracticeTarget.word}" 실전 입력 성공! 체크포인트가 자동 달성되었습니다.`
        : `🎉 "${activePracticeTarget.chord}" 코드 인식 성공! (${activePracticeTarget.word})`
    );
  };

  const handleAskTutor = async (questionOverride?: string) => {
    const question = (questionOverride ?? tutorInput).trim();
    if (!question || isTutorLoading) return;

    const userMsg: StenoTutorMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: question,
      createdAt: new Date().toISOString(),
    };

    setTutorMessages((prev) => [...prev, userMsg]);
    if (!questionOverride) setTutorInput('');
    setIsTutorLoading(true);

    try {
      const reply = await askStenoTutor({
        question,
        ploverRunning,
        courseProgress,
        history: tutorMessages,
      });
      const assistantMsg: StenoTutorMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: reply.answer,
        modelUsed: reply.modelUsed,
        source: reply.source,
        createdAt: new Date().toISOString(),
      };
      setTutorMessages((prev) => [...prev, assistantMsg]);
    } finally {
      setIsTutorLoading(false);
    }
  };

  return (
    <div className='flex flex-1 flex-col min-h-0 gap-4 overflow-y-auto py-3 pe-1 text-xs'>
      {/* 1. PLOVER ENGINE STATUS & LAUNCH CARD */}
      <div className='rounded-xl border border-base-300/40 bg-base-100/60 p-3.5 shadow-sm'>
        <div className='flex items-center justify-between mb-2'>
          <div className='flex items-center gap-2'>
            <span
              className={`inline-block h-3 w-3 rounded-full ${
                ploverRunning
                  ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)] animate-pulse'
                  : 'bg-zinc-400'
              }`}
            />
            <span className='font-bold text-sm tracking-tight'>
              {ploverRunning ? 'Plover 속기 엔진 연결됨' : 'Plover 속기 대기 중'}
            </span>
          </div>
          <button
            type='button'
            onClick={() => void refreshStatus()}
            className='btn btn-ghost btn-xs opacity-70 hover:opacity-100'
            title='상태 새로고침'
          >
            🔄
          </button>
        </div>

        <p className='text-[11px] opacity-70 leading-relaxed mb-3'>
          {ploverRunning
            ? '피아노 코드처럼 여러 키를 동시에 눌러(Chord) 단어를 한 번에 타이핑하세요. 손가락 이동이 최소화되어 타이핑 피로가 사라집니다.'
            : 'Plover Steno를 실행하면 키보드가 200WPM 이상의 초고속 무피로 속기 자판으로 동작합니다.'}
        </p>

        <div className='flex items-center gap-2'>
          {!ploverRunning ? (
            <button
              type='button'
              onClick={() => void handleLaunch()}
              disabled={isLaunching}
              className='btn btn-xs btn-primary gap-1 font-bold'
            >
              {isLaunching ? '실행 중…' : '⚡ Plover Steno 켜기'}
            </button>
          ) : (
            <div className='badge badge-xs badge-success gap-1 py-2 px-2.5 font-semibold text-[11px]'>
              ✓ 백그라운드 실시간 수신 중
            </div>
          )}

          <button
            type='button'
            onClick={() => setShowCheatSheet(!showCheatSheet)}
            className='btn btn-xs btn-outline gap-1'
          >
            {showCheatSheet ? '치트시트 닫기' : '📖 속기 치트시트'}
          </button>
        </div>
      </div>

      <ViaPresetManager />

      {/* PANEL MODE SWITCHER */}
      <div className='grid grid-cols-3 gap-1 rounded-xl border border-base-300/40 bg-base-200/40 p-1'>
        <button
          type='button'
          onClick={() => setActiveTab('course')}
          className={`btn btn-xs ${activeTab === 'course' ? 'btn-primary font-bold' : 'btn-ghost'}`}
        >
          🎓 초보자 코스 ({completionPercent}%)
        </button>
        <button
          type='button'
          onClick={() => setActiveTab('tutor')}
          className={`btn btn-xs ${activeTab === 'tutor' ? 'btn-primary font-bold' : 'btn-ghost'}`}
        >
          💬 OnlyChat 튜터
        </button>
        <button
          type='button'
          onClick={() => setActiveTab('dictionary')}
          className={`btn btn-xs ${activeTab === 'dictionary' ? 'btn-primary font-bold' : 'btn-ghost'}`}
        >
          🎹 사전·자판
        </button>
      </div>

      {/* TAB 1: BEGINNER STENO CHECKPOINT COURSE */}
      {activeTab === 'course' && (
        <div className='flex flex-col gap-3'>
          <div className='rounded-xl border border-primary/30 bg-base-100/70 p-3'>
            <div className='flex items-center justify-between mb-1.5'>
              <span className='font-bold text-primary'>🧭 초보자 체크포인트 맵</span>
              <div className='flex items-center gap-2'>
                <span className='badge badge-xs badge-primary font-mono'>{completionPercent}%</span>
                <button
                  type='button'
                  onClick={handleResetCourse}
                  className='btn btn-ghost btn-xs px-1 text-[10px] opacity-60 hover:opacity-100'
                >
                  초기화
                </button>
              </div>
            </div>
            <progress
              className='progress progress-primary w-full h-1.5 mb-2'
              value={completionPercent}
              max={100}
            />
            <div className='flex items-center gap-1.5 mb-2'>
              <span className='text-[10px] opacity-70 shrink-0'>디바이스 모드:</span>
              <button
                type='button'
                onClick={() => handleDeviceModeChange('plover-nkro')}
                className={`badge badge-xs cursor-pointer ${
                  courseProgress.deviceMode === 'plover-nkro' ? 'badge-primary' : 'badge-ghost'
                }`}
              >
                Plover + NKRO
              </button>
              <button
                type='button'
                onClick={() => handleDeviceModeChange('qwerty-practice')}
                className={`badge badge-xs cursor-pointer ${
                  courseProgress.deviceMode === 'qwerty-practice' ? 'badge-primary' : 'badge-ghost'
                }`}
              >
                일반 QWERTY 연습
              </button>
            </div>

            <div className='flex flex-col gap-2'>
              {BEGINNER_STENO_CHECKPOINTS.map((cp) => {
                const done = courseProgress.completedIds.includes(cp.id);
                return (
                  <div
                    key={cp.id}
                    className={`rounded-lg border p-2.5 transition-colors ${
                      done
                        ? 'border-emerald-500/40 bg-emerald-950/15'
                        : 'border-base-300/40 bg-base-200/30'
                    }`}
                  >
                    <div className='flex items-start justify-between gap-2'>
                      <div>
                        <div className='font-bold text-xs flex items-center gap-1.5'>
                          <span>{done ? '✅' : `${cp.stepNumber}.`}</span>
                          <span>{cp.title}</span>
                        </div>
                        <div className='text-[10px] opacity-70 mt-0.5'>{cp.subtitle}</div>
                      </div>
                      <button
                        type='button'
                        onClick={() => handleToggleCheckpoint(cp.id)}
                        className={`btn btn-xs ${done ? 'btn-success btn-outline' : 'btn-outline'}`}
                      >
                        {done ? '완료됨' : '완료 표시'}
                      </button>
                    </div>
                    <ul className='mt-1.5 space-y-0.5 text-[10px] opacity-80 list-disc list-inside'>
                      {cp.checklist.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                    <div className='mt-1 text-[10px] text-primary/90'>💡 {cp.verifyHint}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* INTERACTIVE FIRST STENO WORD PRACTICE */}
          <div className='rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-3'>
            <div className='flex items-center justify-between mb-2'>
              <span className='font-bold text-emerald-400'>🎯 첫 속기 단어 실전 연습</span>
              <span className='text-[10px] opacity-70'>
                달성: {courseProgress.completedPracticeWords.length}/{STENO_PRACTICE_TARGETS.length}
              </span>
            </div>

            <div className='flex flex-wrap gap-1 mb-2'>
              {STENO_PRACTICE_TARGETS.map((target) => {
                const cleared = courseProgress.completedPracticeWords.includes(target.word);
                return (
                  <button
                    key={target.id}
                    type='button'
                    onClick={() => {
                      setPracticeTargetId(target.id);
                      setPracticeInput('');
                      setPracticeFeedback(null);
                    }}
                    className={`badge badge-xs cursor-pointer gap-1 ${
                      practiceTargetId === target.id
                        ? 'badge-primary font-bold'
                        : cleared
                          ? 'badge-success'
                          : 'badge-ghost'
                    }`}
                  >
                    {cleared ? '✓' : ''} {target.word} ({target.chord})
                  </button>
                );
              })}
            </div>

            <div className='rounded-lg bg-base-100/50 p-2 mb-2 text-[11px]'>
              <div className='flex items-center justify-between'>
                <span>
                  목표 단어: <strong className='text-primary'>{activePracticeTarget.word}</strong>
                </span>
                <kbd className='kbd kbd-xs font-mono font-bold'>{activePracticeTarget.chord}</kbd>
              </div>
              <div className='text-[10px] opacity-70 mt-1'>
                QWERTY 조합: {activePracticeTarget.qwertyHint}
              </div>
              <div className='text-[10px] opacity-60'>{activePracticeTarget.meaningKo}</div>
            </div>

            <div className='flex items-center gap-1.5'>
              <input
                type='text'
                value={practiceInput}
                onChange={(e) => handlePracticeInputChange(e.target.value)}
                placeholder={`"${activePracticeTarget.word}" 또는 "${activePracticeTarget.chord}" 입력...`}
                className='input input-xs input-bordered flex-1 bg-base-200/60 text-xs'
              />
              {onInsertText && practiceFeedback && (
                <button
                  type='button'
                  onClick={() => onInsertText(activePracticeTarget.word)}
                  className='btn btn-xs btn-success'
                >
                  + 본문 삽입
                </button>
              )}
            </div>

            {practiceFeedback && (
              <div className='mt-2 rounded bg-emerald-500/20 px-2 py-1 text-[11px] text-emerald-300 font-semibold'>
                {practiceFeedback}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ONLYCHAT STENO TUTOR (AI ROUTER COST-EFFECTIVE AUTO-ROUTING) */}
      {activeTab === 'tutor' && (
        <div className='flex flex-col gap-2.5 rounded-xl border border-base-300/40 bg-base-100/60 p-3'>
          <div className='flex items-center justify-between gap-2'>
            <span className='font-bold text-sm'>💬 OnlyChat 속기 튜터</span>
            <span
              className={`badge badge-xs ${
                tutorStatus?.connected ? 'badge-success' : 'badge-warning'
              }`}
            >
              {tutorStatus?.statusLabel ?? 'AI Router 연결 확인 중...'}
            </span>
          </div>

          <div className='text-[10px] opacity-70'>
            AI Account Router(18880) 또는 OnlyChat에 자동 연결되며, 기본값으로 저가형 가성비 모델(
            <span className='font-mono'>{tutorStatus?.selectedModel ?? 'gemini-2.5-flash-lite'}</span>
            )을 우선 사용합니다.
          </div>

          <div className='flex flex-wrap gap-1'>
            {STENO_TUTOR_STARTER_QUESTIONS.map((q) => (
              <button
                key={q}
                type='button'
                disabled={isTutorLoading}
                onClick={() => void handleAskTutor(q)}
                className='badge badge-xs badge-outline cursor-pointer hover:badge-primary text-[10px] py-2'
              >
                {q}
              </button>
            ))}
          </div>

          <div className='flex flex-col gap-2 max-h-60 overflow-y-auto rounded-lg bg-base-200/40 p-2'>
            {tutorMessages.length === 0 ? (
              <div className='py-6 text-center text-[11px] opacity-60'>
                앱 사용법, Plover 디바이스 셋업, 속기 코드 질문 무엇이든 물어보며 시작하세요!
              </div>
            ) : (
              tutorMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg p-2 text-[11px] whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-primary/20 border border-primary/30 self-end max-w-[90%]'
                      : 'bg-base-100/80 border border-base-300/40 self-start max-w-[95%]'
                  }`}
                >
                  <div className='flex items-center justify-between gap-2 mb-0.5 text-[9px] opacity-60'>
                    <span>{msg.role === 'user' ? '나' : 'OnlyChat 튜터'}</span>
                    {msg.modelUsed && <span className='font-mono'>{msg.modelUsed}</span>}
                  </div>
                  <div>{msg.content}</div>
                </div>
              ))
            )}
          </div>

          <form
            className='flex items-center gap-1.5'
            onSubmit={(e) => {
              e.preventDefault();
              void handleAskTutor();
            }}
          >
            <input
              type='text'
              value={tutorInput}
              onChange={(e) => setTutorInput(e.target.value)}
              placeholder='속기 키보드나 앱 사용법 질문하기...'
              className='input input-xs input-bordered flex-1 bg-base-200/60 text-xs'
            />
            <button
              type='submit'
              disabled={isTutorLoading || !tutorInput.trim()}
              className='btn btn-xs btn-primary'
            >
              {isTutorLoading ? '답변 중…' : '질문'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: EXISTING STENO COMFORT, DICTIONARY & KEYMAP */}
      {activeTab === 'dictionary' && (
        <>

      {/* 2. STENO COMFORT & SAVED STROKES TRACKER */}
      <div className='rounded-xl border border-emerald-500/20 bg-emerald-950/15 p-3'>
        <div className='flex items-center justify-between'>
          <span className='font-bold text-emerald-400'>🌿 타이핑 피로 완화 지표</span>
          <span className='badge badge-xs badge-ghost text-emerald-300 font-mono'>
            Zen Comfort
          </span>
        </div>
        <div className='grid grid-cols-2 gap-2 mt-2'>
          <div className='rounded-lg bg-base-100/40 p-2'>
            <div className='text-[10px] opacity-60'>절감된 손가락 타건 수</div>
            <div className='text-base font-extrabold text-emerald-400 mt-0.5'>
              약 {savedKeystrokes.toLocaleString()} 회
            </div>
          </div>
          <div className='rounded-lg bg-base-100/40 p-2'>
            <div className='text-[10px] opacity-60'>손가락 관절 피로 절감률</div>
            <div className='text-base font-extrabold text-emerald-400 mt-0.5'>
              {savingsPercent > 0 ? `+${savingsPercent}% 절약` : '준비 완료'}
            </div>
          </div>
        </div>
        <div className='text-[10px] opacity-60 mt-1.5'>
          * 일반 타자(1글자당 1타건) 대비 속기 코드(단어당 1스트로크)로 절약된 손가락 운동량입니다.
        </div>
      </div>

      {/* 3. INTERACTIVE CHORD LOOKUP & DICTIONARY */}
      <div className='rounded-xl border border-base-300/40 bg-base-100/50 p-3'>
        <div className='flex items-center justify-between mb-2'>
          <span className='font-bold'>🔍 속기 코드 사전 검색 (Steno Lookup)</span>
          <span className='text-[10px] opacity-50'>147,000+ 어휘</span>
        </div>

        {/* Search Input */}
        <div className='relative mb-2'>
          <input
            type='text'
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder='속기 코드가 궁금한 단어 검색 (예: book, write, think)...'
            className='input input-xs input-bordered w-full pe-6 bg-base-200/50 text-xs'
          />
          {searchQuery && (
            <button
              type='button'
              onClick={() => setSearchQuery('')}
              className='absolute right-2 top-1/2 -translate-y-1/2 text-xs opacity-50 hover:opacity-100'
            >
              ✕
            </button>
          )}
        </div>

        {/* Quick Keyword Chips */}
        <div className='flex flex-wrap gap-1 mb-3'>
          {quickWords.map((word) => (
            <button
              key={word}
              type='button'
              onClick={() => setSearchQuery(word)}
              className={`badge badge-xs cursor-pointer transition-colors ${
                searchQuery.toLowerCase() === word
                  ? 'badge-primary font-bold'
                  : 'badge-ghost hover:badge-neutral'
              }`}
            >
              {word}
            </button>
          ))}
        </div>

        {/* Results List */}
        <div className='flex flex-col gap-1.5 max-h-56 overflow-y-auto pe-1'>
          {searchResults.length > 0 ? (
            searchResults.map((entry, idx) => (
              <div
                key={`${entry.chord}-${idx}`}
                className='flex items-center justify-between rounded-lg border border-base-300/30 bg-base-200/30 px-2.5 py-1.5 hover:bg-base-200/60 transition-colors'
              >
                <div className='flex items-center gap-2 min-w-0'>
                  <span className='font-bold text-primary tracking-wide text-xs'>
                    {entry.translation}
                  </span>
                  {entry.notes && (
                    <span className='text-[10px] opacity-50 truncate max-w-[120px]'>
                      {entry.notes}
                    </span>
                  )}
                </div>
                <div className='flex items-center gap-1.5 shrink-0'>
                  <kbd className='kbd kbd-xs font-mono font-bold bg-neutral text-neutral-content px-2'>
                    {entry.chord}
                  </kbd>
                  {onInsertText && (
                    <button
                      type='button'
                      onClick={() => onInsertText(entry.translation)}
                      className='btn btn-ghost btn-xs px-1 text-[10px] opacity-60 hover:opacity-100'
                      title='본문에 단어 삽입'
                    >
                      +입력
                    </button>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div className='py-4 text-center opacity-50 text-[11px]'>
              검색된 속기 코드가 없습니다.
            </div>
          )}
        </div>
      </div>

      {/* 4. VISUAL STENO KEYBOARD MAP */}
      <div className='rounded-xl border border-base-300/40 bg-base-100/50 p-3'>
        <div className='flex items-center justify-between mb-2'>
          <span className='font-bold'>🎹 속기 자판 레이아웃 (Stenotype Map)</span>
          <span className='text-[10px] opacity-50'>QWERTY 키 매핑</span>
        </div>

        <div className='flex flex-col gap-1 bg-base-300/30 p-2.5 rounded-lg'>
          {/* Top Row: S T P H * -F -P -L -T -D */}
          <div className='flex justify-center gap-1'>
            {STENO_KEYBOARD_LAYOUT.slice(0, 10).map((k, i) => (
              <button
                key={`top-${i}`}
                type='button'
                onClick={() => setSelectedKey(k)}
                className={`flex flex-col items-center justify-center rounded px-1.5 py-1 border transition-all ${
                  selectedKey?.stenoKey === k.stenoKey && selectedKey?.qwertyKey === k.qwertyKey
                    ? 'border-primary bg-primary text-primary-content font-bold scale-105'
                    : k.side === 'initial'
                      ? 'border-sky-500/30 bg-sky-950/20 text-sky-300'
                      : k.side === 'vowel'
                        ? 'border-amber-500/30 bg-amber-950/20 text-amber-300'
                        : 'border-purple-500/30 bg-purple-950/20 text-purple-300'
                }`}
                style={{ minWidth: '26px' }}
                title={`${k.stenoKey} (${k.description}) / QWERTY: ${k.qwertyKey}`}
              >
                <span className='font-mono font-extrabold text-[11px]'>{k.stenoKey}</span>
                <span className='text-[8px] opacity-60'>{k.qwertyKey}</span>
              </button>
            ))}
          </div>

          {/* Bottom Row: S K W R * -R -B -G -S -Z */}
          <div className='flex justify-center gap-1'>
            {STENO_KEYBOARD_LAYOUT.slice(10, 20).map((k, i) => (
              <button
                key={`bot-${i}`}
                type='button'
                onClick={() => setSelectedKey(k)}
                className={`flex flex-col items-center justify-center rounded px-1.5 py-1 border transition-all ${
                  selectedKey?.stenoKey === k.stenoKey && selectedKey?.qwertyKey === k.qwertyKey
                    ? 'border-primary bg-primary text-primary-content font-bold scale-105'
                    : k.side === 'initial'
                      ? 'border-sky-500/30 bg-sky-950/20 text-sky-300'
                      : k.side === 'vowel'
                        ? 'border-amber-500/30 bg-amber-950/20 text-amber-300'
                        : 'border-purple-500/30 bg-purple-950/20 text-purple-300'
                }`}
                style={{ minWidth: '26px' }}
                title={`${k.stenoKey} (${k.description}) / QWERTY: ${k.qwertyKey}`}
              >
                <span className='font-mono font-extrabold text-[11px]'>{k.stenoKey}</span>
                <span className='text-[8px] opacity-60'>{k.qwertyKey}</span>
              </button>
            ))}
          </div>

          {/* Thumbs Row (Vowels): A O -E -U */}
          <div className='flex justify-center gap-3 mt-1'>
            <div className='flex gap-1'>
              {STENO_KEYBOARD_LAYOUT.slice(20, 22).map((k, i) => (
                <button
                  key={`thumb-left-${i}`}
                  type='button'
                  onClick={() => setSelectedKey(k)}
                  className={`flex flex-col items-center justify-center rounded px-2.5 py-1 border transition-all ${
                    selectedKey?.stenoKey === k.stenoKey && selectedKey?.qwertyKey === k.qwertyKey
                      ? 'border-primary bg-primary text-primary-content font-bold scale-105'
                      : 'border-amber-500/40 bg-amber-950/30 text-amber-300'
                  }`}
                  title={`${k.stenoKey} (${k.description}) / 왼손 엄지: ${k.qwertyKey}`}
                >
                  <span className='font-mono font-extrabold text-[11px]'>{k.stenoKey}</span>
                  <span className='text-[8px] opacity-60'>{k.qwertyKey}</span>
                </button>
              ))}
            </div>

            <div className='flex gap-1'>
              {STENO_KEYBOARD_LAYOUT.slice(22, 24).map((k, i) => (
                <button
                  key={`thumb-right-${i}`}
                  type='button'
                  onClick={() => setSelectedKey(k)}
                  className={`flex flex-col items-center justify-center rounded px-2.5 py-1 border transition-all ${
                    selectedKey?.stenoKey === k.stenoKey && selectedKey?.qwertyKey === k.qwertyKey
                      ? 'border-primary bg-primary text-primary-content font-bold scale-105'
                      : 'border-amber-500/40 bg-amber-950/30 text-amber-300'
                  }`}
                  title={`${k.stenoKey} (${k.description}) / 오른손 엄지: ${k.qwertyKey}`}
                >
                  <span className='font-mono font-extrabold text-[11px]'>{k.stenoKey}</span>
                  <span className='text-[8px] opacity-60'>{k.qwertyKey}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Selected Key Description */}
        {selectedKey ? (
          <div className='mt-2 rounded bg-base-200/50 p-2 text-[11px] flex items-center justify-between'>
            <div>
              <span className='font-bold text-primary'>{selectedKey.stenoKey}</span>:{' '}
              <span>{selectedKey.description}</span>
              <span className='opacity-60 ms-2'>(손가락: {selectedKey.finger})</span>
            </div>
            <kbd className='kbd kbd-xs font-mono'>{selectedKey.qwertyKey}</kbd>
          </div>
        ) : (
          <div className='mt-1.5 text-center text-[10px] opacity-50'>
            * 자판 키를 누르면 해당 키의 속기 역할과 손가락 위치를 안내합니다.
          </div>
        )}
      </div>

      {/* 5. CHEAT SHEET (Toggled) */}
      {showCheatSheet && (
        <div className='rounded-xl border border-info/30 bg-base-100/60 p-3'>
          <div className='font-bold text-info mb-2'>📖 핵심 속기 단축키 & 부호</div>
          <div className='grid grid-cols-2 gap-1.5 text-[11px]'>
            <div className='flex justify-between p-1 rounded bg-base-200/40'>
              <span className='opacity-70'>마침표 (.)</span>
              <kbd className='kbd kbd-xs font-mono font-bold'>TP-PL</kbd>
            </div>
            <div className='flex justify-between p-1 rounded bg-base-200/40'>
              <span className='opacity-70'>쉼표 (,)</span>
              <kbd className='kbd kbd-xs font-mono font-bold'>KW-BG</kbd>
            </div>
            <div className='flex justify-between p-1 rounded bg-base-200/40'>
              <span className='opacity-70'>물음표 (?)</span>
              <kbd className='kbd kbd-xs font-mono font-bold'>H-F</kbd>
            </div>
            <div className='flex justify-between p-1 rounded bg-base-200/40'>
              <span className='opacity-70'>느낌표 (!)</span>
              <kbd className='kbd kbd-xs font-mono font-bold'>SKHR-APL</kbd>
            </div>
            <div className='flex justify-between p-1 rounded bg-base-200/40'>
              <span className='opacity-70'>직전 단어 취소</span>
              <kbd className='kbd kbd-xs font-mono font-bold'>* (별표)</kbd>
            </div>
            <div className='flex justify-between p-1 rounded bg-base-200/40'>
              <span className='opacity-70'>줄바꿈 (Enter)</span>
              <kbd className='kbd kbd-xs font-mono font-bold'>R-R</kbd>
            </div>
            <div className='flex justify-between p-1 rounded bg-base-200/40'>
              <span className='opacity-70'>첫글자 대문자</span>
              <kbd className='kbd kbd-xs font-mono font-bold'>KPA</kbd>
            </div>
            <div className='flex justify-between p-1 rounded bg-base-200/40'>
              <span className='opacity-70'>스페이스</span>
              <kbd className='kbd kbd-xs font-mono font-bold'>TK-LS</kbd>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
