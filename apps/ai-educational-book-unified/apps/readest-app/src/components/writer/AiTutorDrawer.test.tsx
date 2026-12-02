import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

import AiTutorDrawer, { type TutorProfile } from './AiTutorDrawer';

const tutor: TutorProfile = {
  id: 'tutor-1',
  name: '파인만',
  subject: '물리학',
  avatar: '🧑‍🏫',
  youtube_url: 'https://www.youtube.com/watch?v=lesson-1',
  youtube_title: '경사 하강법 강의',
  transcript:
    '강의 개요입니다.\n\n경사 하강법은 가중치를 조금씩 조정해 손실을 줄입니다.\n\n관계없는 다른 주제입니다.',
  persona_prompt: '친절한 물리학 선생님으로 답합니다.',
  selected_model: 'router/test-model',
  created_unix: 1,
  last_accessed_unix: 1,
  messages: [{ role: 'assistant', content: '강의 내용을 불러왔습니다.', created_unix: 1 }],
};

describe('AiTutorDrawer', () => {
  const routerFetch = vi.fn();

  beforeEach(() => {
    invoke.mockReset();
    invoke.mockImplementation(
      async (command: string, args?: { role?: string; content?: string }) => {
        if (command === 'studio_list_tutor_profiles') return [tutor];
        if (command === 'studio_get_parity_report') {
          return {
            current_os: 'windows',
            current_arch: 'x64',
            parity_status: 'ready',
            engine_version: '1',
            features: [],
          };
        }
        if (command === 'studio_append_tutor_message') {
          const message = {
            role: args?.role ?? 'user',
            content: args?.content ?? '',
            created_unix: 2,
          };
          return { ...tutor, messages: [...tutor.messages, message] };
        }
        if (command === 'studio_export_tutor_book') {
          return '# 파인만 — 물리학 노트북\n\n## 1장 · 경사 하강법\n\n### 학생 질문\n\n왜 손실이 줄어드나요?\n\n### 파인만 선생님 답변\n\n가중치를 갱신하기 때문입니다.';
        }
        throw new Error(`Unexpected command: ${command}`);
      },
    );
    routerFetch.mockReset();
    routerFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '기울기를 따라 가중치를 갱신해 손실을 줄입니다.' } }],
      }),
    });
    vi.stubGlobal('fetch', routerFetch);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('asks the selected local Router model with retrieved transcript context and saves its answer', async () => {
    render(<AiTutorDrawer isOpen onClose={vi.fn()} onExportAsBook={vi.fn()} />);

    expect(await screen.findByText('파인만 · 물리학')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('파인만 선생님에게 질문하기...'), {
      target: { value: '경사 하강법은 손실을 어떻게 줄이나요?' },
    });
    fireEvent.click(screen.getByRole('button', { name: '전송' }));

    expect(await screen.findByText('기울기를 따라 가중치를 갱신해 손실을 줄입니다.')).toBeTruthy();
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('studio_append_tutor_message', {
        tutorId: 'tutor-1',
        role: 'assistant',
        content: '기울기를 따라 가중치를 갱신해 손실을 줄입니다.',
      });
    });

    expect(routerFetch).toHaveBeenCalledWith(
      'http://127.0.0.1:18880/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        body: expect.any(String),
      }),
    );
    const request = JSON.parse(routerFetch.mock.calls[0]![1]!.body as string);
    expect(request.model).toBe('router/test-model');
    expect(request.messages[request.messages.length - 1]!).toEqual({
      role: 'user',
      content: '경사 하강법은 손실을 어떻게 줄이나요?',
    });
    expect(request.messages[0].content).toContain(
      '경사 하강법은 가중치를 조금씩 조정해 손실을 줄입니다.',
    );
    expect(request.messages[0].content).toContain(tutor.youtube_url);
    expect(request.messages).toContainEqual({
      role: 'assistant',
      content: '강의 내용을 불러왔습니다.',
    });
  });

  it('exports the saved tutor conversation into a new book document', async () => {
    const onClose = vi.fn();
    const onExportAsBook = vi.fn();
    render(<AiTutorDrawer isOpen onClose={onClose} onExportAsBook={onExportAsBook} />);

    expect(await screen.findByText('파인만 · 물리학')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: '📖 책으로 내보내기' }));

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('studio_export_tutor_book', { tutorId: 'tutor-1' });
      expect(onExportAsBook).toHaveBeenCalledWith(
        '파인만 — 물리학 노트북',
        expect.stringContaining('## 1장 · 경사 하강법'),
      );
      expect(onClose).toHaveBeenCalled();
    });
  });
});
