import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({
  invoke: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke }));

import GrowthSkillTreeDrawer, {
  type GrowthDatabase,
} from './GrowthSkillTreeDrawer';

const initialDatabase: GrowthDatabase = {
  skills: [
    {
      id: 'skill-reading',
      name: '독서',
      category: '학습',
      folder_tag: '서재/독서',
      keywords: ['독서', '책'],
      target_hours: 10_000,
      logged_hours: 2,
      reading_sessions: 1,
      writing_sessions: 0,
      quiz_correct: 0,
      quiz_total: 0,
      tree_stage: 2,
      problem_goal: '꾸준히 읽기',
      checklist: [],
    },
  ],
  active_skill_id: 'skill-reading',
  sermons: [],
  researchers: [],
  active_modality: '읽기',
  council_logs: [],
  recall_exclude_older_than_days: 45,
  forest_quests_completed: 0,
};

describe('GrowthSkillTreeDrawer', () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    invoke.mockReset();
    invoke.mockImplementation(async (command: string) => {
      if (command === 'growth_get_state') return initialDatabase;
      if (command === 'growth_detect_and_log_activity') {
        return {
          message: '독서 시간이 반영되었습니다.',
          db: {
            ...initialDatabase,
            skills: [
              {
                ...initialDatabase.skills[0],
                logged_hours: 2.08,
                reading_sessions: 2,
              },
            ],
          },
        };
      }
      throw new Error(`Unexpected command: ${command}`);
    });
  });

  it('stores measured elapsed hours when the user ends a reading session', async () => {
    const baseTime = new Date('2026-12-02T00:00:00.000Z').getTime();
    const now = vi.spyOn(Date, 'now').mockReturnValue(baseTime);

    render(
      <GrowthSkillTreeDrawer
        isOpen
        onClose={vi.fn()}
        currentText="책 읽기"
        documents={[]}
        onJumpToDocument={vi.fn()}
        onOpen3DForest={vi.fn()}
      />,
    );

    const startButton = await screen.findByRole('button', { name: '📖 독서 타이머 시작' });
    fireEvent.click(startButton);

    now.mockReturnValue(baseTime + 5 * 60_000);
    fireEvent.click(screen.getByRole('button', { name: /독서 저장/ }));

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('growth_detect_and_log_activity', {
        text: '책 읽기',
        folderHint: '서재/독서',
        isReadingMillie: true,
        hoursDelta: 0.08,
      });
    });
    expect(await screen.findByText(/실제 독서 경과 5.0분/)).toBeTruthy();
    expect(await screen.findByText('2.1h / 10000h')).toBeTruthy();
    expect(screen.getByText('독서 2 · 집필 0')).toBeTruthy();

    now.mockRestore();
  });

  it('excludes old and undated Notion documents from recent recall notes', async () => {
    const now = Date.now();
    render(
      <GrowthSkillTreeDrawer
        isOpen
        onClose={vi.fn()}
        currentText=""
        documents={[
          {
            id: 'recent',
            title: '최근 노트',
            body: '최근 내용',
            updatedAt: new Date(now - 2 * 86_400_000).toISOString(),
          },
          {
            id: 'old',
            title: '오래된 노트',
            body: '오래된 내용',
            updatedAt: '2020-01-01T00:00:00.000Z',
          },
          {
            id: 'undated',
            title: '날짜 없는 노트',
            body: '날짜 확인 불가',
            updatedAt: 'not-a-date',
          },
        ]}
        onJumpToDocument={vi.fn()}
        onOpen3DForest={vi.fn()}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: '📓 노션 · 본문 바로가기' }));

    expect(await screen.findByText('최근 노트')).toBeTruthy();
    expect(screen.queryByText('오래된 노트')).toBeNull();
    expect(screen.queryByText('날짜 없는 노트')).toBeNull();
    expect(screen.getByText('최근 45일 이내 활성 글 1건 / 전체 3건 (클릭 시 본문으로 바로 이동)')).toBeTruthy();
  });
});
