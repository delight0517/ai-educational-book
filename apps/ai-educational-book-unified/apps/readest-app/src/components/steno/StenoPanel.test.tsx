import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StenoPanel from './StenoPanel';

vi.mock('./ViaPresetManager', () => ({
  default: () => <div data-testid='via-preset-manager' />,
}));

vi.mock('@/services/steno/ploverService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/steno/ploverService')>();
  return {
    ...actual,
    checkPloverRunning: vi.fn(async () => false),
    launchPloverApp: vi.fn(async () => true),
    getPloverConfigInfo: vi.fn(async () => ({ has_config: false })),
    lookupStenoChords: vi.fn(async (q: string) =>
      actual.CORE_STENO_DICTIONARY.filter((d) =>
        d.translation.toLowerCase().includes(q.toLowerCase()) ||
        d.chord.toLowerCase().includes(q.toLowerCase()),
      ),
    ),
  };
});

vi.mock('@/services/steno/stenoTutorService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/steno/stenoTutorService')>();
  return {
    ...actual,
    getStenoTutorConnectionStatus: vi.fn(async () => ({
      connected: true,
      backend: 'ai-router' as const,
      selectedModel: 'gemini-2.5-flash-lite',
      modelTier: 'cost-effective' as const,
      statusLabel: 'AI Router 자동 연결 · 가성비 기본 (gemini-2.5-flash-lite)',
      readyAccountsCount: 1,
    })),
    askStenoTutor: vi.fn(async ({ question }: { question: string }) => ({
      answer: `튜터 답변: ${question} -> PWAOBG`,
      modelUsed: 'gemini-2.5-flash-lite',
      source: 'ai-router' as const,
    })),
  };
});

describe('StenoPanel', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders beginner checkpoint course and auto-completes first word on "book"', async () => {
    render(<StenoPanel wordCount={10} charCountWithSpaces={50} />);

    expect(screen.getByText(/초보자 체크포인트 맵/)).toBeTruthy();

    const practiceInput = screen.getByPlaceholderText(/"book" 또는 "PWAOBG" 입력/i);
    fireEvent.change(practiceInput, { target: { value: 'book' } });

    await waitFor(() => {
      expect(screen.getByText(/실전 입력 성공/)).toBeTruthy();
      expect(screen.getByText('50%')).toBeTruthy();
    });
  });

  it('switches to OnlyChat tutor tab and submits a question via AI Router', async () => {
    render(<StenoPanel wordCount={0} charCountWithSpaces={0} />);

    fireEvent.click(screen.getByRole('button', { name: /OnlyChat 튜터/ }));

    await waitFor(() => {
      expect(screen.getByText(/gemini-2\.5-flash-lite/)).toBeTruthy();
    });

    const input = screen.getByPlaceholderText(/속기 키보드나 앱 사용법 질문하기/i);
    fireEvent.change(input, { target: { value: 'book 어떻게 쳐요?' } });
    fireEvent.click(screen.getByRole('button', { name: '질문' }));

    await waitFor(() => {
      expect(screen.getByText(/튜터 답변: book 어떻게 쳐요\? -> PWAOBG/)).toBeTruthy();
    });
  });
});
