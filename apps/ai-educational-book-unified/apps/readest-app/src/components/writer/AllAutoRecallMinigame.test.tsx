import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke, streamMock } = vi.hoisted(() => ({
  invoke: vi.fn(),
  streamMock: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@/services/environment', () => ({ isTauriAppPlatform: () => true }));
vi.mock('@/services/chat/onlyChatService', () => ({
  requestManuscriptFeedbackStream: streamMock,
  checkOnlyChatServiceStatus: vi.fn(async () => ({
    connected: true,
    serviceName: 'Auto Router',
    url: 'http://127.0.0.1:18880',
  })),
}));

import AllAutoRecallMinigame from './AllAutoRecallMinigame';

describe('AllAutoRecallMinigame', () => {
  beforeEach(() => {
    window.localStorage.clear();
    invoke.mockReset();
    streamMock.mockReset();
    invoke.mockImplementation(async (command: string) => {
      if (command === 'growth_read_secom_profile') {
        return {
          available: true,
          university: '홍익대학교',
          department: '게임그래픽디자인',
          grade: '3학년',
          completedSemesters: 5,
          visionSummary: 'AI 교육 앱 개발',
          careerGoals: '게임 기획 및 AI 강사',
          schoolPortalUrl: '',
          updatedAt: '1',
        };
      }
      if (command === 'growth_get_state') {
        return { active_skill_id: 's1', skills: [{ id: 's1', name: '관계와 말의 온도' }] };
      }
      return {};
    });
    streamMock.mockResolvedValue(
      JSON.stringify([
        {
          kind: 'choice',
          tag: '게임기획',
          prompt: '게임 루프에서 가장 먼저 검증해야 하는 것은?',
          options: ['핵심 재미', '메뉴 폰트', '로고 색상', '엔딩 크레딧'],
          correctAnswer: '핵심 재미',
          explanation: '코어 루프가 먼저 검증되어야 합니다.',
        },
        {
          kind: 'ox',
          tag: '게임기획',
          prompt: '프로토타입은 핵심 재미 검증에 집중한다.',
          options: ['O (일치함)', 'X (일치하지 않음)'],
          correctAnswer: 'O (일치함)',
          explanation: '맞습니다.',
        },
      ]),
    );
  });

  afterEach(() => {
    cleanup();
  });

  it('asks for 1-click consent, reads Secom profile & #tags, generates minigames, and refunds on <20s lobby return', async () => {
    render(
      <AllAutoRecallMinigame
        notes={[
          {
            id: 'n1',
            title: '코어 루프',
            body: '#게임기획 코어 루프는 반복 재미를 검증하는 핵심 구조입니다.',
          },
        ]}
      />,
    );

    expect(await screen.findByText(/홍익대학교/)).toBeTruthy();
    expect(screen.getByText(/동의하십니까\?/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '예 · 올 오토 시작' }));

    expect(await screen.findByText('게임 루프에서 가장 먼저 검증해야 하는 것은?')).toBeTruthy();
    expect(screen.getByText(/일일 활동 1\/10 · 모드 1\/4/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /로비 복귀 \(20s 환불\)/ }));
    expect(await screen.findByText(/일일 활동 0\/10 · 모드 0\/4/)).toBeTruthy();
  });
});
