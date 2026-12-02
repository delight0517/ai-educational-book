import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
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
vi.mock('@/services/environment', () => ({ isTauriAppPlatform: () => true }));

import VocabularyReview from '@/components/vocabulary/VocabularyReview';
import type { VocabularyEntry } from '@/services/vocabulary/types';

const entry: VocabularyEntry = {
  id: 'en:epistemology',
  lang: 'en',
  key: 'epistemology',
  word: 'epistemology',
  state: 'learning',
  hint: 'the study of knowledge',
  occurrences: [],
  createdAt: 1,
  modifiedAt: 1,
};

describe('VocabularyReview', () => {
  beforeEach(() => {
    invoke.mockReset();
    invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'recall_get_records') return [];
      if (command === 'recall_submit_attempt') {
        return {
          noteId: args?.['noteId'],
          sectionTitle: args?.['sectionTitle'],
          nextReviewAt: Date.now() + 86_400_000,
        };
      }
      throw new Error(`Unexpected command: ${command}`);
    });
  });

  it('saves a self-rated vocabulary answer to the persisted SM-2 scheduler', async () => {
    render(<VocabularyReview entries={[entry]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Review due words (1)' }));

    expect(await screen.findByText('epistemology')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Recall the meaning'), {
      target: { value: 'the study of knowledge' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show hint and rate' }));
    expect(screen.getAllByText('the study of knowledge')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: '좋음' }));

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith(
        'recall_submit_attempt',
        expect.objectContaining({
          noteId: 'en:epistemology',
          sectionTitle: 'vocabulary-word',
          confidence: 3,
          userProse: 'the study of knowledge',
        }),
      );
    });
  });
});
