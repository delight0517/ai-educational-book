import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('three', async (importOriginal) => {
  const three = await importOriginal<typeof import('three')>();
  return {
    ...three,
    Clock: class {
      getDelta() {
        return 0.05;
      }
    },
    WebGLRenderer: class {
      domElement = document.createElement('canvas');
      shadowMap = { enabled: false };
      setSize() {}
      setPixelRatio() {}
      render() {}
      dispose() {}
    },
  };
});

import ForestVillage3DModal from './ForestVillage3DModal';

describe('ForestVillage3DModal', () => {
  let frames: FrameRequestCallback[];

  beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    invoke.mockReset();
    invoke.mockImplementation(async (command: string) => {
      if (command === 'growth_get_village_state') {
        return {
          local_hour: 14,
          is_night: false,
          teacher_name: '마을 스승 아라키스',
          teacher_activity: '교실에서 다른 학생들을 가르치는 중',
          teacher_dialogue: '어서 오너라! 오늘 배운 문장을 하나 말해볼래?',
          students_in_classroom: 4,
        };
      }
      if (command === 'growth_complete_forest_quest') {
        return { forest_quests_completed: 1 };
      }
      throw new Error(`Unexpected command: ${command}`);
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('routes a collected quest through the growth save command and opens teacher dialogue on approach', async () => {
    const onQuestCompleted = vi.fn();
    render(
      <ForestVillage3DModal
        isOpen
        onClose={vi.fn()}
        onQuestCompleted={onQuestCompleted}
        skills={[
          {
            id: 'skill-reading',
            name: '독서',
            logged_hours: 2,
            target_hours: 10000,
            tree_stage: 2,
          },
        ]}
      />,
    );

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('growth_get_village_state', { localHour: expect.any(Number) });
    });
    expect(document.querySelector('canvas')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'd' });
    fireEvent.keyDown(window, { key: 'w' });
    await act(async () => {
      for (let index = 0; index < 40; index += 1) {
        const frame = frames.shift();
        if (frame) frame(0);
      }
    });

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('growth_complete_forest_quest', {
        skillId: 'skill-reading',
        hoursReward: 0.5,
      });
      expect(onQuestCompleted).toHaveBeenCalledWith('skill-reading');
      expect(screen.getByText(/마을 스승 아라키스/)).toBeTruthy();
      expect(screen.getByText(/오늘 배운 문장을 하나 말해볼래/)).toBeTruthy();
    });
  });

  it('switches the scene between day and night lighting modes', async () => {
    vi.spyOn(Date.prototype, 'getHours').mockReturnValue(14);
    render(<ForestVillage3DModal isOpen onClose={vi.fn()} skills={[]} />);
    expect(await screen.findByText('☀️ 낮 (수업 진행 중)')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '🌙 밤으로 보기' }));

    expect(await screen.findByText('🌙 밤 (휴식 시간)')).toBeTruthy();
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('growth_get_village_state', { localHour: 22 });
    });
    expect(document.querySelector('canvas')).toBeTruthy();
  });
});
