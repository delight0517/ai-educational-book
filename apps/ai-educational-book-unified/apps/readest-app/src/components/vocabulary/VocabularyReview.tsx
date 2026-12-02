import React, { useMemo, useState } from 'react';
import Dialog from '@/components/Dialog';
import { useTranslation } from '@/hooks/useTranslation';
import { isTauriAppPlatform } from '@/services/environment';
import type { VocabularyEntry } from '@/services/vocabulary/types';

interface RecallRecord {
  noteId: string;
  sectionTitle: string;
  nextReviewAt: number;
}

interface VocabularyReviewProps {
  entries: VocabularyEntry[];
}

const SECTION_TITLE = 'vocabulary-word';
const RATINGS = [
  { confidence: 1, label: '다시' },
  { confidence: 2, label: '어려움' },
  { confidence: 3, label: '좋음' },
  { confidence: 4, label: '쉬움' },
] as const;

const VocabularyReview: React.FC<VocabularyReviewProps> = ({ entries }) => {
  const _ = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [records, setRecords] = useState<RecallRecord[]>([]);
  const [answer, setAnswer] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const learning = useMemo(
    () => entries.filter((entry) => entry.state === 'learning' && !entry.deletedAt),
    [entries],
  );
  const due = useMemo(() => {
    const latest = new Map<string, RecallRecord>();
    for (const record of records) {
      if (record.sectionTitle === SECTION_TITLE && !latest.has(record.noteId)) {
        latest.set(record.noteId, record);
      }
    }
    const now = Date.now();
    return learning
      .filter((entry) => {
        const last = latest.get(entry.id);
        return !last || last.nextReviewAt <= now;
      })
      .sort((a, b) => a.word.localeCompare(b.word));
  }, [learning, records]);
  const current = due[0];

  const open = async () => {
    setIsOpen(true);
    setError('');
    if (!isTauriAppPlatform()) {
      setError('간격 반복 복습은 데스크톱 앱에서 사용할 수 있습니다.');
      return;
    }
    setBusy(true);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      setRecords(await invoke<RecallRecord[]>('recall_get_records'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (confidence: number) => {
    if (!current || !isTauriAppPlatform()) return;
    setBusy(true);
    setError('');
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const saved = await invoke<RecallRecord>('recall_submit_attempt', {
        noteId: current.id,
        noteTitle: current.word,
        sectionTitle: SECTION_TITLE,
        prompt: '단어의 뜻을 떠올려 보세요.',
        userProse: answer.trim(),
        sketchSvg: '',
        aiFeedback: '',
        confidence,
      });
      setRecords((existing) => [saved, ...existing]);
      setAnswer('');
      setRevealed(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const hint =
    current?.hint || current?.occurrences.find((occurrence) => occurrence.sentence)?.sentence;

  return (
    <>
      <button
        type='button'
        className='btn btn-ghost btn-sm eink-bordered'
        onClick={() => void open()}
        disabled={!learning.length}
      >
        {_('Review due words')} ({due.length})
      </button>
      <Dialog
        isOpen={isOpen}
        title={_('Vocabulary spaced review')}
        onClose={() => setIsOpen(false)}
        boxClassName='sm:w-[560px]! sm:max-w-[92vw]!'
        contentClassName='flex min-h-0 flex-col gap-3'
      >
        {busy && <p role='status'>{_('Loading…')}</p>}
        {error && (
          <p role='alert' className='text-error text-sm'>
            {error}
          </p>
        )}
        {current ? (
          <>
            <p className='text-sm opacity-70'>
              {due.length} / {learning.length} · {current.word}
            </p>
            <h3 className='text-center text-3xl font-bold'>{current.word}</h3>
            <label className='flex flex-col gap-1 text-sm'>
              {_('Recall the meaning')}
              <textarea
                aria-label={_('Recall the meaning')}
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                disabled={revealed || busy}
                className='textarea textarea-bordered min-h-24'
              />
            </label>
            {revealed && (
              <div className='rounded-lg bg-base-200 p-3 text-sm'>
                <strong>{_('Hint')}</strong>
                <p>{hint || _('No hint saved')}</p>
              </div>
            )}
            <div className='flex flex-wrap justify-end gap-2'>
              {!revealed ? (
                <button
                  type='button'
                  className='btn btn-primary btn-sm'
                  disabled={!answer.trim() || busy}
                  onClick={() => setRevealed(true)}
                >
                  {_('Show hint and rate')}
                </button>
              ) : (
                RATINGS.map(({ confidence, label }) => (
                  <button
                    type='button'
                    key={confidence}
                    className='btn btn-primary btn-sm'
                    disabled={busy}
                    onClick={() => void submit(confidence)}
                  >
                    {label}
                  </button>
                ))
              )}
            </div>
          </>
        ) : (
          !busy && !error && <p role='status'>{_('No vocabulary words are due for review.')}</p>
        )}
      </Dialog>
    </>
  );
};

export default VocabularyReview;
