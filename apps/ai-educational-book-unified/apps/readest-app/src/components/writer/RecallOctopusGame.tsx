'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface RecallOctopusCue {
  cueId: string;
  noteId: string;
  noteTitle: string;
  sectionTitle: string;
  question: string;
  expectedAnswer?: string;
  hint: string;
  sourceExcerpt: string;
  keyConcepts: string[];
  qualityRating?: string | null;
}

export interface RecallOctopusRecord {
  noteId: string;
  sectionTitle: string;
  prompt: string;
  confidence: number;
  nextReviewAt: number;
  createdAt: number;
}

export interface RecallOctopusGrade {
  matchPercent: number;
  feedback: string;
  matchedConcepts: string[];
  missedConcepts: string[];
  expectedAnswer?: string;
}

interface RecallOctopusGameProps {
  cues: RecallOctopusCue[];
  records: RecallOctopusRecord[];
  onGrade: (cue: RecallOctopusCue, answer: string) => Promise<RecallOctopusGrade>;
  onSaveAttempt: (
    cue: RecallOctopusCue,
    answer: string,
    confidence: number,
    grade: RecallOctopusGrade,
  ) => Promise<void>;
  onClose: () => void;
}

const ROUND_SECONDS = 30;
const ROUND_SIZE = 5;

function historyForCue(cue: RecallOctopusCue, records: RecallOctopusRecord[]) {
  return records
    .filter(
      (record) =>
        record.noteId === cue.noteId &&
        record.sectionTitle === cue.sectionTitle &&
        record.prompt.trim() === cue.question.trim(),
    )
    .sort((a, b) => b.createdAt - a.createdAt);
}

function cuePriority(cue: RecallOctopusCue, records: RecallOctopusRecord[], now: number) {
  const latest = historyForCue(cue, records)[0];
  if (!latest) return 50;
  if (latest.nextReviewAt <= now) return latest.confidence * 3;
  const daysUntilDue = (latest.nextReviewAt - now) / 86_400_000;
  return 100 + latest.confidence * 8 + Math.min(daysUntilDue, 30);
}

function OctopusBoss({ hp }: { hp: number }) {
  return (
    <div className='relative mx-auto w-44 h-40 recall-octopus-float' aria-label={`문어 보스 체력 ${hp}%`}>
      <svg viewBox='0 0 180 160' className='h-full w-full' role='img' aria-label='문어 보스'>
        <g fill='none' stroke='#f0a868' strokeWidth='12' strokeLinecap='round'>
          <path d='M55 97 C27 108 31 132 50 131 C61 130 57 118 49 121' />
          <path d='M72 105 C50 127 63 148 78 141 C87 137 79 128 72 134' />
          <path d='M91 108 C81 135 99 151 111 139 C118 132 106 127 101 135' />
          <path d='M109 102 C119 125 142 129 147 115 C151 105 137 104 135 114' />
          <path d='M124 91 C148 102 163 86 154 75 C147 67 138 77 147 82' />
        </g>
        <path d='M42 68 C42 31 68 16 94 16 C121 16 142 36 142 67 C142 94 122 111 92 111 C62 111 42 94 42 68Z' fill='#d4884e' stroke='#f4c28e' strokeWidth='3' />
        <path d='M58 49 C65 35 77 29 91 29' fill='none' stroke='#f7d4ad' strokeWidth='5' strokeLinecap='round' opacity='.75' />
        <ellipse cx='76' cy='67' rx='7' ry='10' fill='#181512' />
        <ellipse cx='111' cy='67' rx='7' ry='10' fill='#181512' />
        <circle cx='78' cy='64' r='2' fill='white' />
        <circle cx='113' cy='64' r='2' fill='white' />
        <path d='M81 84 Q93 94 106 83' fill='none' stroke='#512e22' strokeWidth='3.5' strokeLinecap='round' />
        <circle cx='62' cy='80' r='5' fill='#f6a3a3' opacity='.7' />
        <circle cx='125' cy='80' r='5' fill='#f6a3a3' opacity='.7' />
      </svg>
      <div className='absolute -top-2 inset-x-4 rounded-full border border-[#4a3e32] bg-[#14110e] p-1' aria-hidden='true'>
        <div className='h-2 rounded-full bg-[#d4884e] transition-[width] duration-500' style={{ width: `${hp}%` }} />
      </div>
    </div>
  );
}

export default function RecallOctopusGame({
  cues,
  records,
  onGrade,
  onSaveAttempt,
  onClose,
}: RecallOctopusGameProps) {
  const deck = useMemo(() => {
    const seen = new Set<string>();
    const grounded = cues.filter((cue) => {
      const duplicateKey = cue.question.trim().toLocaleLowerCase();
      if (!cue.question.trim() || cue.sourceExcerpt.trim().length < 12 || cue.keyConcepts.length === 0) return false;
      if (cue.qualityRating === 'poor' || seen.has(duplicateKey)) return false;
      seen.add(duplicateKey);
      return true;
    });
    return grounded
      .map((cue) => ({ cue, priority: cuePriority(cue, records, Date.now()) }))
      .sort((a, b) => a.priority - b.priority)
      .slice(0, ROUND_SIZE)
      .map(({ cue }) => cue);
  }, [cues, records]);

  const [phase, setPhase] = useState<'intro' | 'round' | 'result'>('intro');
  const [index, setIndex] = useState(0);
  const [roundDeck, setRoundDeck] = useState<RecallOctopusCue[]>([]);
  const [answer, setAnswer] = useState('');
  const [grade, setGrade] = useState<RecallOctopusGrade | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(ROUND_SECONDS);
  const [confidence, setConfidence] = useState(2);
  const [bossHp, setBossHp] = useState(100);
  const [score, setScore] = useState(0);
  const [saving, setSaving] = useState(false);
  const [grading, setGrading] = useState(false);
  const [error, setError] = useState('');
  const [weakConcepts, setWeakConcepts] = useState<string[]>([]);
  const submittedRef = useRef(false);
  const autoSubmitAttemptedRef = useRef(false);

  const cue = roundDeck[index] ?? null;

  const startRound = useCallback(() => {
    setRoundDeck(deck);
    setIndex(0);
    setAnswer('');
    setGrade(null);
    setSecondsLeft(ROUND_SECONDS);
    setConfidence(2);
    setBossHp(100);
    setScore(0);
    setError('');
    setWeakConcepts([]);
    submittedRef.current = false;
    autoSubmitAttemptedRef.current = false;
    setPhase('round');
  }, [deck]);

  const submitAnswer = useCallback(async () => {
    if (!cue || submittedRef.current || grading) return;
    submittedRef.current = true;
    setGrading(true);
    setError('');
    try {
      const result = await onGrade(cue, answer.trim());
      setGrade(result);
      setConfidence(result.matchPercent >= 88 ? 4 : result.matchPercent >= 60 ? 3 : result.matchPercent >= 30 ? 2 : 1);
      setWeakConcepts((previous) => [...new Set([...previous, ...result.missedConcepts])]);
    } catch (cause) {
      submittedRef.current = false;
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setGrading(false);
    }
  }, [answer, cue, grading, onGrade]);

  useEffect(() => {
    if (phase !== 'round' || grade || grading) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((left) => Math.max(0, left - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, index, grade, grading]);

  useEffect(() => {
    if (phase !== 'round' || secondsLeft !== 0 || grade || grading || autoSubmitAttemptedRef.current) return;
    autoSubmitAttemptedRef.current = true;
    void submitAnswer();
  }, [phase, secondsLeft, grade, grading, submitAnswer]);

  const saveAndContinue = async () => {
    if (!cue || !grade || saving) return;
    setSaving(true);
    setError('');
    try {
      await onSaveAttempt(cue, answer.trim(), confidence, grade);
      const damage = Math.round((grade.matchPercent / 100) * (100 / roundDeck.length) * (0.8 + 0.2 * (secondsLeft / ROUND_SECONDS)));
      setBossHp((hp) => Math.max(0, hp - damage));
      setScore((points) => points + Math.round(grade.matchPercent + secondsLeft * 2));
      if (index + 1 >= roundDeck.length) {
        setPhase('result');
      } else {
        setIndex((current) => current + 1);
        setAnswer('');
        setGrade(null);
        setSecondsLeft(ROUND_SECONDS);
        setConfidence(2);
        submittedRef.current = false;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  const resultTitle = bossHp <= 0 ? '문어 보스 격퇴!' : '라운드 완료!';
  const resultCopy =
    bossHp <= 0
      ? '기억에서 꺼낸 지식으로 보스의 방어막을 무너뜨렸어요.'
      : '놓친 개념은 복습 기록에 저장됐어요. 다시 도전하면 약한 항목부터 나옵니다.';

  return (
    <div className='recall-octopus-overlay fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/75 p-3 md:p-6' role='dialog' aria-modal='true' aria-labelledby='recall-octopus-title'>
      <style>{`
        @keyframes recall-octopus-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-7px); } }
        .recall-octopus-float { animation: recall-octopus-float 3.6s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .recall-octopus-float { animation: none; } }
        [data-eink='true']  .recall-octopus-float { animation: none; }
        [data-eink='true'] .recall-octopus-game :not(.btn):not(svg):not(path):not(circle):not(ellipse) { color: var(--color-base-content) !important; }
        [data-eink='true'] .recall-octopus-overlay { background: var(--color-base-100) !important; }
      `}</style>
      <section className='recall-octopus-game relative my-auto flex max-h-[94vh] w-full max-w-3xl flex-col overflow-y-auto rounded-2xl border border-[#66513e] bg-[#181512] text-[#f5efe6] shadow-2xl eink-bordered'>
        <header className='flex items-center justify-between gap-3 border-b border-[#342d25] bg-[#211c18] px-4 py-3'>
          <div>
            <p className='text-[11px] font-semibold tracking-widest text-[#d4884e]'>ACTIVE RECALL · TIME ATTACK</p>
            <h2 id='recall-octopus-title' className='text-lg font-bold'>🐙 문어 보스 도전</h2>
          </div>
          <button type='button' onClick={onClose} className='btn btn-sm btn-ghost eink-bordered' aria-label='문어 보스 게임 닫기'>닫기</button>
        </header>

        {phase === 'intro' && (
          <div className='grid gap-5 p-5 md:grid-cols-[220px_1fr] md:items-center'>
            <OctopusBoss hp={100} />
            <div className='space-y-3'>
              <p className='text-sm text-[#e8ded2]'>노트의 근거가 있는 문제를 최대 {deck.length}개 풀어요. 한 문제에 30초, 답을 제출하면 정답 근거와 놓친 개념을 확인합니다.</p>
              <p className='text-xs text-[#bfaea0]'>복습 기한이 지난 문제와 자신감이 낮았던 문제부터 배치합니다. 답과 자신감은 기존 복기 기록에 저장됩니다.</p>
              {deck.length === 0 ? (
                <div className='rounded-xl border border-amber-700/60 bg-amber-950/30 p-3 text-sm text-amber-100 eink-bordered'>
                  출처 문장과 핵심 개념이 갖춰진 문제가 없어요. AI 뇌 자극 퀴즈를 생성한 뒤 다시 도전해 주세요.
                </div>
              ) : (
                <button type='button' onClick={startRound} className='btn btn-primary w-full md:w-auto focus-visible:ring-2 focus-visible:ring-base-content/15'>타임어택 시작</button>
              )}
            </div>
          </div>
        )}

        {phase === 'round' && cue && (
          <div className='grid gap-4 p-4 md:grid-cols-[190px_1fr] md:p-5'>
            <aside className='flex flex-col items-center gap-3 rounded-xl border border-[#342d25] bg-[#211c18] p-3 eink-bordered'>
              <OctopusBoss hp={bossHp} />
              <div className='w-full space-y-1 text-center'>
                <p className='text-sm font-bold'>문어 보스</p>
                <p className='text-xs text-[#bfaea0]'>남은 방어막 {bossHp}%</p>
                <div className='h-1.5 overflow-hidden rounded-full bg-[#383129]' role='progressbar' aria-label='보스 방어막' aria-valuemin={0} aria-valuemax={100} aria-valuenow={bossHp}>
                  <div className='h-full bg-[#d4884e] transition-[width] duration-500' style={{ width: `${bossHp}%` }} />
                </div>
              </div>
              <div className='text-center'>
                <p className='text-2xl font-black tabular-nums'>{secondsLeft}<span className='text-xs font-normal'>초</span></p>
                <p className='text-[11px] text-[#bfaea0]'>문제 {index + 1} / {roundDeck.length}</p>
              </div>
            </aside>

            <div className='space-y-3'>
              <article className='recall-octopus-float rounded-2xl border border-[#4a3e32] bg-[#221d19] p-4 md:p-5 eink-bordered'>
                <div className='mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#bfaea0]'>
                  <span>{cue.noteTitle} › {cue.sectionTitle}</span>
                  <span className='rounded-full border border-[#66513e] px-2 py-0.5 text-[#f0a868]'>기억 소환</span>
                </div>
                <h3 className='text-base font-bold leading-relaxed md:text-lg'>{cue.question}</h3>
                {cue.hint && <p className='mt-2 text-xs text-[#bfaea0]'>힌트: {cue.hint}</p>}
              </article>

              {!grade ? (
                <form onSubmit={(event) => { event.preventDefault(); void submitAnswer(); }} className='space-y-2'>
                  <label htmlFor='recall-octopus-answer' className='sr-only'>답변</label>
                  <textarea
                    id='recall-octopus-answer'
                    value={answer}
                    onChange={(event) => setAnswer(event.target.value)}
                    disabled={grading || secondsLeft === 0}
                    placeholder='기억나는 핵심을 적어 보세요…'
                    rows={4}
                    className='textarea textarea-bordered w-full resize-y border-[#4a3e32] bg-[#14110e] text-[#f5efe6] focus-visible:ring-2 focus-visible:ring-base-content/15 eink-bordered'
                  />
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <span className='text-xs text-[#bfaea0]'>핵심 개념 {cue.keyConcepts.length}개 · 출처를 확인한 뒤 채점해요</span>
                    <button type='submit' disabled={grading} className='btn btn-primary min-h-10'>답 제출</button>
                  </div>
                </form>
              ) : (
                <div className='space-y-3 rounded-xl border border-[#342d25] bg-[#211c18] p-4 eink-bordered'>
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <p className='text-lg font-bold'>{grade.matchPercent >= 80 ? '정답!' : grade.matchPercent >= 40 ? '거의 다 왔어요' : '다음 복습에서 다시 잡아요'}</p>
                    <span className='rounded-full bg-[#d4884e]/20 px-3 py-1 text-sm font-bold text-[#f0a868]'>{Math.round(grade.matchPercent)}%</span>
                  </div>
                  <p className='text-sm text-[#e8ded2]'>{grade.feedback}</p>
                  {grade.expectedAnswer && (
                    <div className='rounded-lg border border-[#4a3e32] bg-[#181512] p-3 text-sm eink-bordered'>
                      <p className='mb-1 text-[11px] font-bold text-[#f0a868]'>기준 답</p>
                      <p>{grade.expectedAnswer}</p>
                    </div>
                  )}
                  {grade.matchedConcepts.length > 0 && <p className='text-xs text-emerald-200'>떠올린 개념: {grade.matchedConcepts.join(' · ')}</p>}
                  {grade.missedConcepts.length > 0 && <p className='text-xs text-amber-200'>다음에 복습할 개념: {grade.missedConcepts.join(' · ')}</p>}
                  <details className='rounded-lg border border-[#4a3e32] bg-[#181512] p-3 text-sm eink-bordered'>
                    <summary className='cursor-pointer font-semibold text-[#f0a868]'>노트의 근거 보기</summary>
                    <p className='mt-2 whitespace-pre-wrap text-xs leading-relaxed text-[#e8ded2]'>{cue.sourceExcerpt}</p>
                  </details>
                  <fieldset className='space-y-2'>
                    <legend className='text-xs font-semibold'>내가 얼마나 알고 있었나요?</legend>
                    <div className='grid grid-cols-2 gap-2 sm:grid-cols-4'>
                      {[
                        { value: 1, label: '거의 몰랐음' },
                        { value: 2, label: '조금 떠오름' },
                        { value: 3, label: '대체로 앎' },
                        { value: 4, label: '확실히 앎' },
                      ].map((option) => (
                        <button key={option.value} type='button' aria-pressed={confidence === option.value} onClick={() => setConfidence(option.value)} className={`btn btn-sm eink-bordered ${confidence === option.value ? 'btn-contrast' : 'btn-ghost'}`}>
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  {error && <p role='alert' className='text-sm text-red-300'>{error}</p>}
                  <button type='button' onClick={() => void saveAndContinue()} disabled={saving} className='btn btn-primary w-full min-h-11'>
                    {saving ? '복기 기록 저장 중…' : index + 1 === roundDeck.length ? '기록하고 결과 보기' : '복기 기록하고 다음 문제'}
                  </button>
                </div>
              )}

              {error && !grade && <p role='alert' className='rounded-lg bg-red-950/50 p-2 text-sm text-red-200'>{error}</p>}
            </div>
          </div>
        )}

        {phase === 'result' && (
          <div className='grid gap-5 p-5 md:grid-cols-[220px_1fr] md:items-center'>
            <OctopusBoss hp={bossHp} />
            <div className='space-y-3'>
              <h3 className='text-2xl font-black'>{resultTitle}</h3>
              <p className='text-sm text-[#e8ded2]'>{resultCopy}</p>
              <p className='text-sm text-[#f0a868]'>점수 {score} · 처리한 문제 {roundDeck.length}개</p>
              {weakConcepts.length > 0 ? (
                <div className='rounded-xl border border-amber-700/50 bg-amber-950/20 p-3 eink-bordered'>
                  <p className='mb-1 text-xs font-bold text-amber-200'>다음 복습 추천</p>
                  <p className='text-sm'>{weakConcepts.join(' · ')}</p>
                </div>
              ) : (
                <p className='text-sm text-emerald-200'>놓친 핵심 개념이 없어요. 복기 기록에 결과를 남겼습니다.</p>
              )}
              <div className='flex flex-wrap gap-2'>
                <button type='button' onClick={startRound} className='btn btn-primary'>한 판 더</button>
                <button type='button' onClick={onClose} className='btn btn-ghost eink-bordered'>복기로 돌아가기</button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}


