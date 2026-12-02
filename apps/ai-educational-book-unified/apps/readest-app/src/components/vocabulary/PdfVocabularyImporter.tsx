import React, { useMemo, useRef, useState } from 'react';
import Dialog from '@/components/Dialog';
import { useTranslation } from '@/hooks/useTranslation';
import { DocumentLoader, type BookDoc } from '@/libs/document';
import {
  extractPdfVocabulary,
  type ExtractedVocabularyWord,
  type VocabularyDifficulty,
} from '@/services/vocabulary/pdfExtraction';
import { loadGlossIndex } from '@/services/wordlens/glossPacks';
import { canTokenizeSource } from '@/services/wordlens/difficulty';
import { initJieba, cutZh } from '@/utils/jieba';
import { getLocale } from '@/utils/misc';
import { useVocabularyStore } from '@/store/vocabularyStore';
import type { AppService } from '@/types/system';

const SOURCE_LANGUAGES = [
  ['en', 'English'],
  ['zh', '中文'],
  ['es', 'Español'],
  ['fr', 'Français'],
  ['de', 'Deutsch'],
  ['it', 'Italiano'],
  ['pt', 'Português'],
  ['ru', 'Русский'],
] as const;

const DIFFICULTY_LABELS: Record<VocabularyDifficulty, string> = {
  low: '하',
  medium: '중',
  high: '상',
};

interface PdfVocabularyImporterProps {
  appService: AppService | null;
}

const readPdfText = async (
  file: File,
): Promise<{ text: string; pageCount: number; book: BookDoc }> => {
  const { book, format } = await new DocumentLoader(file).open();
  if (format !== 'PDF') {
    await book.destroy?.();
    throw new Error('PDF 파일을 선택해 주세요.');
  }

  try {
    const pages: string[] = [];
    for (const section of book.sections) {
      const page = await section.createDocument();
      pages.push(page.querySelector('.textLayer')?.textContent ?? page.body.textContent ?? '');
    }
    return { text: pages.join('\n'), pageCount: pages.length, book };
  } catch (error) {
    await book.destroy?.();
    throw error;
  }
};

const PdfVocabularyImporter: React.FC<PdfVocabularyImporterProps> = ({ appService }) => {
  const _ = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [sourceLang, setSourceLang] = useState('en');
  const [candidates, setCandidates] = useState<ExtractedVocabularyWord[]>([]);
  const [pageCount, setPageCount] = useState(0);
  const [maximum, setMaximum] = useState(100);
  const [selectedTiers, setSelectedTiers] = useState<Record<VocabularyDifficulty, boolean>>({
    low: true,
    medium: true,
    high: true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const filtered = useMemo(
    () => candidates.filter((word) => selectedTiers[word.difficulty]).slice(0, maximum),
    [candidates, maximum, selectedTiers],
  );

  const analyze = async () => {
    if (!file || !appService) return;
    if (!canTokenizeSource(sourceLang)) {
      setError('이 언어는 아직 단어 분리 기능이 없습니다.');
      return;
    }
    setBusy(true);
    setError('');
    setCandidates([]);
    let parsed: Awaited<ReturnType<typeof readPdfText>> | null = null;
    try {
      parsed = await readPdfText(file);
      if (sourceLang === 'zh') await initJieba();
      const targetLang = getLocale().split('-')[0] || 'en';
      const index = await loadGlossIndex(appService, sourceLang, targetLang, {
        allowDownload: true,
      });
      if (!index) {
        throw new Error('이 언어 조합의 Word Lens 어휘 자료를 불러오지 못했습니다.');
      }
      const extracted = extractPdfVocabulary(parsed.text, index, {
        sourceLang,
        cutZh: sourceLang === 'zh' ? cutZh : undefined,
      });
      setPageCount(parsed.pageCount);
      setCandidates(extracted);
      if (extracted.length === 0)
        setError('PDF에서 어휘 자료에 포함된 학습 단어를 찾지 못했습니다.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      await parsed?.book.destroy?.();
      setBusy(false);
    }
  };

  const save = async () => {
    if (!file || !filtered.length) return;
    const store = useVocabularyStore.getState();
    const now = Date.now();
    for (const candidate of filtered) {
      const occurrences = candidate.occurrences.length ? candidate.occurrences : [''];
      for (const sentence of occurrences) {
        store.recordLookup({
          word: candidate.word,
          lang: sourceLang,
          occurrence: {
            sentence,
            bookTitle: file.name,
            at: now,
          },
        });
      }
      store.setState(store.ensureEntry(candidate.word, sourceLang), 'learning');
    }
    await store.flush();
    setIsOpen(false);
    setCandidates([]);
    setFile(null);
  };

  const open = () => {
    setIsOpen(true);
    setError('');
  };

  return (
    <>
      <button
        type='button'
        className='btn btn-ghost btn-sm eink-bordered'
        onClick={open}
        disabled={!appService}
      >
        {_('Extract words from PDF')}
      </button>
      <Dialog
        isOpen={isOpen}
        title={_('Extract vocabulary from PDF')}
        onClose={() => setIsOpen(false)}
        boxClassName='sm:w-[720px]! sm:max-w-[92vw]!'
        contentClassName='flex min-h-0 flex-col gap-3'
      >
        <label className='flex flex-col gap-1 text-sm'>
          {_('PDF file')}
          <input
            ref={inputRef}
            type='file'
            accept='.pdf,application/pdf'
            aria-label={_('PDF file')}
            onChange={(event) => {
              setFile(event.currentTarget.files?.[0] ?? null);
              setCandidates([]);
              setPageCount(0);
              setError('');
            }}
          />
        </label>
        <label className='flex items-center gap-3 text-sm'>
          {_('Source language')}
          <select
            aria-label={_('Source language')}
            value={sourceLang}
            onChange={(event) => setSourceLang(event.target.value)}
            className='select select-sm'
          >
            {SOURCE_LANGUAGES.map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className='flex flex-wrap items-center gap-3 text-sm'>
          <span>{_('Difficulty')}</span>
          {(['high', 'medium', 'low'] as const).map((tier) => (
            <label key={tier} className='flex items-center gap-1'>
              <input
                type='checkbox'
                checked={selectedTiers[tier]}
                onChange={(event) =>
                  setSelectedTiers((current) => ({
                    ...current,
                    [tier]: event.currentTarget.checked,
                  }))
                }
              />
              {DIFFICULTY_LABELS[tier]}
            </label>
          ))}
          <label className='ml-auto flex items-center gap-2'>
            {_('Maximum words')}
            <input
              type='number'
              min={1}
              max={500}
              value={maximum}
              onChange={(event) =>
                setMaximum(Math.min(500, Math.max(1, Number(event.target.value) || 1)))
              }
              className='input input-bordered input-sm w-20'
            />
          </label>
        </div>
        <div className='min-h-0 flex-1 overflow-auto'>
          {candidates.length > 0 && (
            <>
              <p className='mb-2 text-sm opacity-70'>
                {pageCount}쪽 PDF에서 {candidates.length}개 단어를 찾았습니다. 저장하면 Word Lens
                학습 표시가 적용됩니다.
              </p>
              <ul className='divide-y divide-base-300'>
                {filtered.map((word) => (
                  <li key={word.key} className='flex items-start gap-3 py-2 text-sm'>
                    <span className='badge badge-sm'>{DIFFICULTY_LABELS[word.difficulty]}</span>
                    <span className='min-w-0 flex-1'>
                      <strong>{word.word}</strong>
                      <span className='ml-2 opacity-70'>{word.hint}</span>
                    </span>
                    <span className='text-xs opacity-60'>#{word.rank}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {error && (
            <p role='alert' className='text-error text-sm'>
              {error}
            </p>
          )}
        </div>
        <div className='flex justify-end gap-2'>
          <button type='button' className='btn btn-ghost btn-sm' onClick={() => setIsOpen(false)}>
            {_('Cancel')}
          </button>
          {candidates.length === 0 ? (
            <button
              type='button'
              className='btn btn-primary btn-sm'
              disabled={!file || busy}
              onClick={() => void analyze()}
            >
              {busy ? _('Loading…') : _('Analyze PDF')}
            </button>
          ) : (
            <button
              type='button'
              className='btn btn-primary btn-sm'
              disabled={!filtered.length || busy}
              onClick={() => void save()}
            >
              {busy ? _('Saving…') : `학습 단어 ${filtered.length}개 저장`}
            </button>
          )}
        </div>
      </Dialog>
    </>
  );
};

export default PdfVocabularyImporter;
