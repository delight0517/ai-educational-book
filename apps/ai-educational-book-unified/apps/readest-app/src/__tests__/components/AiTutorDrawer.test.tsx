import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TutorProfile } from '@/components/writer/AiTutorDrawer';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@/context/EnvContext', () => ({
  useEnv: () => ({ appService: null }),
}));

import AiTutorDrawer from '@/components/writer/AiTutorDrawer';

const initialProfile: TutorProfile = {
  id: 'tutor-1',
  name: '물리 선생님',
  subject: '물리',
  avatar: '🧑‍🏫',
  youtube_url: 'https://www.youtube.com/watch?v=abc123',
  youtube_title: '관성의 기초',
  transcript: '물체는 외부 힘이 작용하지 않으면 운동 상태를 유지한다. 이 원리를 관성이라고 한다.',
  persona_prompt: '친절한 물리 선생님',
  selected_model: 'gemini-3.5-flash-lite',
  created_unix: 1,
  last_accessed_unix: 1,
  messages: [
    { role: 'user', content: '관성이 뭔가요?', created_unix: 2 },
    { role: 'assistant', content: '힘이 없으면 운동 상태를 유지하는 성질입니다.', created_unix: 3 },
  ],
};

describe('AiTutorDrawer', () => {
  let currentProfile: TutorProfile;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    currentProfile = structuredClone(initialProfile);
    invoke.mockReset();
    invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'studio_list_tutor_profiles') return [currentProfile];
      if (command === 'studio_get_parity_report') {
        return {
          current_os: 'windows',
          current_arch: 'x64',
          parity_status: 'ready',
          engine_version: 'test',
          features: [],
        };
      }
      if (command === 'studio_append_tutor_message') {
        const message = {
          role: args?.['role'] as string,
          content: args?.['content'] as string,
          created_unix: Date.now(),
        };
        currentProfile = { ...currentProfile, messages: [...currentProfile.messages, message] };
        return currentProfile;
      }
      throw new Error(`Unexpected command: ${command}`);
    });
    fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '질문에 대한 답입니다.' } }] }),
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('switches to a minimal chat view and sends previous turns with relevant tutor context', async () => {
    render(<AiTutorDrawer isOpen onClose={vi.fn()} onExportAsBook={vi.fn()} />);

    expect(await screen.findByText('관성이 뭔가요?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '대화 몰입 보기' }));
    expect(screen.getByRole('heading', { name: /물리 선생님과의 대화/ })).toBeTruthy();
    expect(screen.queryByText(/등록된 AI 선생님/)).toBeNull();
    expect(screen.getByRole('button', { name: '기본 보기' })).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('물리 선생님에게 질문하기...'), {
      target: { value: '관성 원리를 설명해 줘' },
    });
    fireEvent.click(screen.getByRole('button', { name: '전송' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const payload = JSON.parse(String(request.body)) as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(payload.messages).toContainEqual({
      role: 'user',
      content: '관성이 뭔가요?',
    });
    expect(payload.messages).toContainEqual({
      role: 'assistant',
      content: '힘이 없으면 운동 상태를 유지하는 성질입니다.',
    });
    expect(payload.messages.at(-1)).toEqual({
      role: 'user',
      content: '관성 원리를 설명해 줘',
    });
    expect(payload.messages[0]?.content).toContain('Video source: 관성의 기초');
    expect(payload.messages[0]?.content).toContain('관성이라고 한다');
  });
});
