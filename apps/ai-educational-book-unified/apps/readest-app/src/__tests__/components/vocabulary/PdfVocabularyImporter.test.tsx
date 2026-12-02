import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { recordLookup, ensureEntry, setState, flush, destroy } = vi.hoisted(() => ({
  recordLookup: vi.fn(),
  ensureEntry: vi.fn(() => 'en:epistemology'),
  setState: vi.fn(),
  flush: vi.fn(),
  destroy: vi.fn(),
}));

vi.mock('@/components/Dialog', () => ({
  default: ({
    children,
    isOpen,
    title,
  }: {
    children: React.ReactNode;
    isOpen: boolean;
    title: string;
  }) =>
    isOpen ? (
      <section role='dialog' aria-label={title}>
        {children}
      </section>
    ) : null,
}));
vi.mock('@/hooks/useTranslation', () => ({ useTranslation: () => (value: string) => value }));
vi.mock('@/libs/document', () => ({
  DocumentLoader: class {
    async open() {
      return {
        format: 'PDF',
        book: {
          sections: [
            {
              createDocument: async () => ({
                querySelector: () => ({
                  textContent: 'The learner studies analysis. Epistemology explains knowledge.',
                }),
                body: { textContent: '' },
              }),
            },
          ],
          destroy,
        },
      };
    }
  },
}));
vi.mock('@/services/wordlens/glossPacks', () => ({
  loadGlossIndex: vi.fn(async () => ({
    lookup: (word: string) =>
      ({
        learner: { rank: 2500, gloss: 'learner hint' },
        analysis: { rank: 7000, gloss: 'analysis hint' },
        epistemology: { rank: 17000, gloss: 'advanced hint' },
      })[word.toLowerCase()] ?? null,
    lemma: (word: string) => word.toLowerCase(),
  })),
}));
vi.mock('@/utils/misc', () => ({ getLocale: () => 'ko-KR' }));
vi.mock('@/store/vocabularyStore', () => ({
  useVocabularyStore: {
    getState: () => ({ recordLookup, ensureEntry, setState, flush }),
  },
}));

import PdfVocabularyImporter from '@/components/vocabulary/PdfVocabularyImporter';

describe('PdfVocabularyImporter', () => {
  beforeEach(() => {
    recordLookup.mockReset();
    ensureEntry.mockReset().mockReturnValue('en:epistemology');
    setState.mockReset();
    flush.mockReset().mockResolvedValue(undefined);
    destroy.mockReset();
  });

  it('extracts ranked words from an uploaded PDF and saves them as learning vocabulary', async () => {
    render(<PdfVocabularyImporter appService={{} as never} />);
    fireEvent.click(screen.getByRole('button', { name: 'Extract words from PDF' }));
    fireEvent.change(screen.getByLabelText('PDF file'), {
      target: { files: [new File(['pdf'], 'lesson.pdf', { type: 'application/pdf' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Analyze PDF' }));

    expect(await screen.findByText('epistemology')).toBeTruthy();
    expect(screen.getByText('analysis')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '학습 단어 3개 저장' }));

    await waitFor(() => {
      expect(recordLookup).toHaveBeenCalledWith(
        expect.objectContaining({
          word: 'epistemology',
          lang: 'en',
          occurrence: expect.objectContaining({
            sentence: 'Epistemology explains knowledge.',
            bookTitle: 'lesson.pdf',
          }),
        }),
      );
      expect(setState).toHaveBeenCalledWith('en:epistemology', 'learning');
      expect(flush).toHaveBeenCalled();
    });
    expect(destroy).toHaveBeenCalled();
  });
});
