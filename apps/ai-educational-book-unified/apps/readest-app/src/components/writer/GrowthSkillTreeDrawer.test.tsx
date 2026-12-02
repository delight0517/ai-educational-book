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

describe('GrowthSkillTreeDrawer reading timer', () => {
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
});
