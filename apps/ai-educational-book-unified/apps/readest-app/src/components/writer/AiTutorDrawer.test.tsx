import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  invoke,
  saveFile,
  routeModality,
  routeYoutubeSearchEnabled,
  routeYoutubeApiKey,
  secureGet,
  secureSet,
  secureClear,
} = vi.hoisted(() => ({
  invoke: vi.fn(),
  saveFile: vi.fn(),
  routeModality: { value: 'visual_diagram' },
  routeYoutubeSearchEnabled: { value: false },
  routeYoutubeApiKey: { value: null as string | null },
  secureGet: vi.fn(),
  secureSet: vi.fn(),
  secureClear: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@/context/EnvContext', () => ({ useEnv: () => ({ appService: { saveFile } }) }));
vi.mock('@/utils/bridge', () => ({
  getSecureItem: secureGet,
  setSecureItem: secureSet,
  clearSecureItem: secureClear,
}));

import AiTutorDrawer, { type TutorProfile } from './AiTutorDrawer';

const tutor: TutorProfile = {
  id: 'tutor-1',
  name: '파인만',
  subject: '물리학',
  avatar: '🧑',
  youtube_url: 'https://www.youtube.com/watch?v=lesson-1',
  youtube_title: '경사 하강법 강의',
  transcript:
    '강의 개요입니다.\n\n경사 하강법은 가중치를 조금씩 조정해 손실을 줄입니다.\n\n관계없는 다른 주제입니다.',
  transcript_index: [],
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
    routeYoutubeSearchEnabled.value = false;
    routeYoutubeApiKey.value = null;
    secureGet.mockReset().mockImplementation(async ({ key }: { key: string }) => {
      if (key === 'aieb.youtube-search-enabled.v1') {
        return { value: routeYoutubeSearchEnabled.value ? 'enabled' : 'disabled' };
      }
      if (key === 'aieb.youtube-data-api-key.v1')
        return { value: routeYoutubeApiKey.value ?? undefined };
      return { value: undefined };
    });
    secureSet
      .mockReset()
      .mockImplementation(async ({ key, value }: { key: string; value: string }) => {
        if (key === 'aieb.youtube-search-enabled.v1') {
          routeYoutubeSearchEnabled.value = value === 'enabled';
        }
        if (key === 'aieb.youtube-data-api-key.v1') routeYoutubeApiKey.value = value;
        return { success: true };
      });
    secureClear.mockReset().mockImplementation(async ({ key }: { key: string }) => {
      if (key === 'aieb.youtube-data-api-key.v1') routeYoutubeApiKey.value = null;
      return { success: true };
    });
    tutor.transcript =
      '강의 개요입니다.\n\n경사 하강법은 가중치를 조금씩 조정해 손실을 줄입니다.\n\n관계없는 다른 주제입니다.';
    tutor.messages = [{ role: 'assistant', content: '강의 내용을 불러왔습니다.', created_unix: 1 }];
    tutor.transcript_index = [];
    tutor.youtube_url = 'https://www.youtube.com/watch?v=lesson-1';
    saveFile.mockReset();
    saveFile.mockResolvedValue(true);
    routeModality.value = 'visual_diagram';
    invoke.mockImplementation(
      async (command: string, args?: { role?: string; content?: string }) => {
        if (command === 'studio_list_tutor_profiles') return [tutor];
        if (command === 'growth_get_state') return { active_modality: routeModality.value };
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

  it('uses the persisted transcript index with Auto Router priority routing', async () => {
    const indexEntry = (text: string) => {
      const offset = tutor.transcript.indexOf(text);
      const startChar = Array.from(tutor.transcript.slice(0, offset)).length;
      const terms = Array.from(
        new Set(
          text
            .toLowerCase()
            .split(/[^a-z0-9가-힣]+/i)
            .filter((term) => Array.from(term).length >= 2),
        ),
      );
      return {
        start_char: startChar,
        end_char: startChar + Array.from(text).length,
        terms,
      };
    };
    tutor.transcript_index = [
      indexEntry('강의 개요입니다.'),
      indexEntry('경사 하강법은 가중치를 조금씩 조정해 손실을 줄입니다.'),
      indexEntry('관계없는 다른 주제입니다.'),
    ];
    render(<AiTutorDrawer isOpen onClose={vi.fn()} onExportAsBook={vi.fn()} />);

    expect(await screen.findByText('파인만 · 물리학')).toBeTruthy();
    expect(screen.getByRole('link', { name: '원문 영상 열기' })).toHaveProperty(
      'href',
      tutor.youtube_url,
    );
    fireEvent.change(screen.getByPlaceholderText('파인만에게 질문하기...'), {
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
    const routerCall = routerFetch.mock.calls.find(([url]) =>
      String(url).startsWith('http://127.0.0.1:18880/v1/chat/completions'),
    );
    expect(routerCall).toBeDefined();
    const request = JSON.parse(routerCall?.[1]?.body as string);
    expect(request.model).toBe('auto');
    expect(request.messages[request.messages.length - 1]!).toEqual({
      role: 'user',
      content: '경사 하강법은 손실을 어떻게 줄이나요?',
    });
    expect(request.messages[0].content).toContain(
      '경사 하강법은 가중치를 조금씩 조정해 손실을 줄입니다.',
    );
    expect(request.messages[0].content).not.toContain('관계없는 다른 주제입니다.');
    expect(request.messages[0].content).toContain(tutor.youtube_url);
    expect(request.messages[0].content).toContain('Mermaid flowchart');
    expect(request.messages[0].content).toContain('never invent image or source links');
    expect(request.messages).toContainEqual({
      role: 'assistant',
      content: '강의 내용을 불러왔습니다.',
    });
  });

  it('renders a safe flowchart from the visual tutor response', async () => {
    routeModality.value = 'visual_diagram';
    const reply = [
      '핵심 개념부터 예제와 연습으로 이어집니다.',
      '```mermaid',
      'flowchart TD',
      'A[개념 이해] --> B[예제 확인]',
      'B --> C[직접 연습]',
      '```',
    ].join('\n');
    routerFetch.mockImplementation(async (input: string) => {
      if (input.startsWith('https://commons.wikimedia.org/w/api.php?')) {
        return { ok: true, status: 200, json: async () => ({ query: { pages: {} } }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: reply } }] }),
      };
    });
    render(<AiTutorDrawer isOpen onClose={vi.fn()} onExportAsBook={vi.fn()} />);

    fireEvent.change(await screen.findByPlaceholderText('파인만에게 질문하기...'), {
      target: { value: '그림으로 경사 하강법을 설명해 주세요.' },
    });
    fireEvent.click(screen.getByRole('button', { name: '전송' }));

    expect(await screen.findByRole('img', { name: 'AI 학습 흐름도' })).toBeTruthy();
    expect(screen.getByText('개념 이해')).toBeTruthy();
    expect(screen.getByText('직접 연습')).toBeTruthy();
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        'studio_append_tutor_message',
        expect.objectContaining({ role: 'assistant', content: reply }),
      ),
    );
  });

  it('retrieves attributed Wikimedia images for a visual tutor question without sending the transcript', async () => {
    routerFetch.mockImplementation(async (input: string) => {
      if (input.startsWith('https://commons.wikimedia.org/w/api.php?')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            query: {
              pages: {
                '42': {
                  pageid: 42,
                  title: 'File:Gradient descent diagram.png',
                  imageinfo: [
                    {
                      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/example.png',
                      url: 'https://upload.wikimedia.org/wikipedia/commons/example.png',
                      extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' } },
                    },
                  ],
                },
              },
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: '기울기를 따라 가중치를 갱신합니다.' } }],
        }),
      };
    });
    routeModality.value = 'visual_diagram';
    render(<AiTutorDrawer isOpen onClose={vi.fn()} onExportAsBook={vi.fn()} />);

    expect(await screen.findByText('파인만 · 물리학')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('파인만에게 질문하기...'), {
      target: { value: '경사 하강법을 그림으로 설명해 주세요.' },
    });
    fireEvent.click(screen.getByRole('button', { name: '전송' }));

    expect(
      await screen.findByRole('img', { name: 'File:Gradient descent diagram.png' }),
    ).toHaveProperty('src', 'https://upload.wikimedia.org/wikipedia/commons/thumb/example.png');
    expect(
      screen.getByRole('link', { name: '원본 이미지: File:Gradient descent diagram.png' }),
    ).toHaveProperty(
      'href',
      'https://commons.wikimedia.org/wiki/File:Gradient_descent_diagram.png',
    );
    const imageSearchCall = routerFetch.mock.calls.find(([url]) =>
      String(url).startsWith('https://commons.wikimedia.org/w/api.php?'),
    );
    expect(imageSearchCall).toBeDefined();
    const searchUrl = new URL(String(imageSearchCall?.[0]));
    expect(searchUrl.searchParams.get('gsrnamespace')).toBe('6');
    expect(searchUrl.searchParams.get('gsrsearch')).toContain(
      '경사 하강법을 그림으로 설명해 주세요.',
    );
    expect(searchUrl.searchParams.get('gsrsearch')).toContain('물리학');
    expect(searchUrl.searchParams.get('gsrsearch')).not.toContain('관계없는 다른 주제');
    expect(searchUrl.searchParams.get('gsrsearch')).not.toContain(
      '가중치를 조금씩 조정해 손실을 줄입니다.',
    );

    const routerCall = routerFetch.mock.calls.find(([url]) =>
      String(url).startsWith('http://127.0.0.1:18880/v1/chat/completions'),
    );
    expect(routerCall).toBeDefined();
    const request = JSON.parse(routerCall?.[1]?.body as string);
    expect(request.messages[0].content).toContain('CC BY-SA 4.0');
    expect(request.messages[0].content).toContain(
      'https://commons.wikimedia.org/wiki/File:Gradient_descent_diagram.png',
    );
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        'studio_append_tutor_message',
        expect.objectContaining({
          role: 'assistant',
          content: expect.stringContaining(
            'https://commons.wikimedia.org/wiki/File:Gradient_descent_diagram.png',
          ),
        }),
      ),
    );
  });

  it('rejects image thumbnails hosted outside Wikimedia Commons', async () => {
    routerFetch.mockImplementation(async (input: string) => {
      if (input.startsWith('https://commons.wikimedia.org/w/api.php?')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            query: {
              pages: {
                '43': {
                  title: 'File:Untrusted tracking image.png',
                  imageinfo: [
                    {
                      thumburl: 'https://evil.example/track.png',
                      extmetadata: { LicenseShortName: { value: 'CC0' } },
                    },
                  ],
                },
              },
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: '기울기 설명입니다.' } }],
        }),
      };
    });
    routeModality.value = 'visual_diagram';
    render(<AiTutorDrawer isOpen onClose={vi.fn()} onExportAsBook={vi.fn()} />);

    expect(await screen.findByText('파인만 · 물리학')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('파인만에게 질문하기...'), {
      target: { value: '경사 하강법 설명' },
    });
    fireEvent.click(screen.getByRole('button', { name: '전송' }));

    expect(await screen.findByText('기울기 설명입니다.')).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'File:Untrusted tracking image.png' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Untrusted tracking image/ })).toBeNull();
    const routerCall = routerFetch.mock.calls.find(([url]) =>
      String(url).startsWith('http://127.0.0.1:18880/v1/chat/completions'),
    );
    expect(routerCall?.[1]?.body).not.toContain('evil.example');
  });

  it.each([
    ['real_life_roleplay', 'real-life roleplay'],
    ['socratic_dialogue', 'Teach Socratically'],
    ['story_metaphor', 'analogy or story'],
  ])('routes the %s researcher mode into the Tutor prompt', async (modality, expectedGuidance) => {
    routeModality.value = modality;
    render(<AiTutorDrawer isOpen onClose={vi.fn()} onExportAsBook={vi.fn()} />);

    expect(await screen.findByText('파인만 · 물리학')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('파인만에게 질문하기...'), {
      target: { value: '경사 하강법의 핵심을 설명해 주세요.' },
    });
    fireEvent.click(screen.getByRole('button', { name: '전송' }));

    await waitFor(() => expect(routerFetch).toHaveBeenCalled());
    const request = JSON.parse(routerFetch.mock.calls[0]![1]!.body as string);
    expect(request.messages[0].content).toContain(expectedGuidance);
  });

  it('imports SRT captions after removing cue numbers, timestamps, tags, and entities', async () => {
    render(<AiTutorDrawer isOpen onClose={vi.fn()} onExportAsBook={vi.fn()} />);
    const captions = new File(
      [
        [
          '1',
          '00:00:01,000 --> 00:00:02,000',
          '오늘은 <i>경사 하강법</i>을 봅니다.',
          '',
          '2',
          '00:00:02,000 --> 00:00:03,000',
          '기울기 &amp; 손실을 살핍니다.',
        ].join('\n'),
      ],
      'lesson.srt',
      { type: 'application/x-subrip' },
    );
    fireEvent.change(await screen.findByLabelText('YouTube 자막 파일 가져오기'), {
      target: { files: [captions] },
    });
    const transcriptInput = screen.getByPlaceholderText(
      '유튜브 대본 / 인터뷰 텍스트 (1년 TTL 자동 관리)',
    ) as HTMLTextAreaElement;
    await waitFor(() => {
      expect(transcriptInput.value).toBe(
        ['오늘은 경사 하강법을 봅니다.', '기울기 & 손실을 살핍니다.'].join('\n'),
      );
    });
  });

  it('rejects unsupported transcript file types without changing the existing text', async () => {
    render(<AiTutorDrawer isOpen onClose={vi.fn()} onExportAsBook={vi.fn()} />);
    const captions = new File(['do not import'], 'captions.json', {
      type: 'application/json',
    });
    fireEvent.change(await screen.findByLabelText('YouTube 자막 파일 가져오기'), {
      target: { files: [captions] },
    });
    expect(await screen.findByText('VTT, SRT 또는 TXT 자막 파일을 선택해 주세요.')).toBeTruthy();
    expect(
      (
        screen.getByPlaceholderText(
          '유튜브 대본 / 인터뷰 텍스트 (1년 TTL 자동 관리)',
        ) as HTMLTextAreaElement
      ).value,
    ).toBe('');
    expect(invoke).not.toHaveBeenCalledWith('studio_save_tutor_profile', expect.anything());
  });

  it('does not render a source link for non-YouTube or insecure URLs', async () => {
    tutor.youtube_url = 'javascript:alert(1)';
    render(<AiTutorDrawer isOpen onClose={vi.fn()} onExportAsBook={vi.fn()} />);
    expect(await screen.findByText('파인만 · 물리학')).toBeTruthy();
    expect(screen.queryByRole('link', { name: '원문 영상 열기' })).toBeNull();
  });

  it('saves the chapter-formatted tutor conversation as an EPUB file', async () => {
    render(<AiTutorDrawer isOpen onClose={vi.fn()} onExportAsBook={vi.fn()} />);

    expect(await screen.findByText('파인만 · 물리학')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'EPUB 저장' }));

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('studio_export_tutor_book', { tutorId: 'tutor-1' });
      expect(saveFile).toHaveBeenCalledWith(
        '파인만 — 물리학 노트북.epub',
        expect.any(ArrayBuffer),
        { mimeType: 'application/epub+zip' },
      );
    });
    expect(await screen.findByText('대화 챕터를 EPUB 파일로 저장했습니다.')).toBeTruthy();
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
  it('imports a WebVTT caption file into the YouTube tutor transcript before indexing it', async () => {
    invoke.mockImplementation(
      async (
        command: string,
        args?: {
          role?: string;
          content?: string;
          profile?: Partial<TutorProfile>;
        },
      ) => {
        if (command === 'studio_select_best_tutor_model') {
          return { model_id: 'auto', reason: 'Auto Router priority route' };
        }
        if (command === 'studio_save_tutor_profile') return args?.profile;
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
        throw new Error(`Unexpected command: ${command}`);
      },
    );
    render(<AiTutorDrawer isOpen onClose={vi.fn()} onExportAsBook={vi.fn()} />);

    const captions = new File(
      [
        'WEBVTT\n\n00:00:00.000 --> 00:00:01.500\n<c.green>오늘은 경사 하강법</c>을 봅니다.\n\ncue-2\n00:00:02.000 --> 00:00:03.000 align:start\n기울기를 따라 손실을 줄입니다.',
      ],
      'lesson.vtt',
      { type: 'text/vtt' },
    );
    fireEvent.change(await screen.findByLabelText('YouTube 자막 파일 가져오기'), {
      target: { files: [captions] },
    });

    const transcriptInput = screen.getByPlaceholderText(
      '유튜브 대본 / 인터뷰 텍스트 (1년 TTL 자동 관리)',
    ) as HTMLTextAreaElement;
    await waitFor(() => {
      expect(transcriptInput.value).toBe(
        '오늘은 경사 하강법을 봅니다.\n기울기를 따라 손실을 줄입니다.',
      );
    });

    fireEvent.change(screen.getByPlaceholderText('선생님 이름 (예: 파인만)'), {
      target: { value: '영상 선생님' },
    });
    fireEvent.change(screen.getByPlaceholderText('YouTube URL (선택)'), {
      target: { value: 'https://www.youtube.com/watch?v=lesson-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: '선생님 저장 (AI Router)' }));

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith(
        'studio_save_tutor_profile',
        expect.objectContaining({
          profile: expect.objectContaining({
            name: '영상 선생님',
            youtube_url: 'https://www.youtube.com/watch?v=lesson-1',
            transcript: '오늘은 경사 하강법을 봅니다.\n기울기를 따라 손실을 줄입니다.',
            selected_model: 'auto',
          }),
        }),
      );
    });
  });

  it('saves a YouTube API key through the OS secure store without echoing it', async () => {
    const key = 'AIzaSyExampleRestrictedPublicApiKey123';
    render(<AiTutorDrawer isOpen onClose={vi.fn()} onExportAsBook={vi.fn()} />);
    await screen.findByText('파인만 · 물리학');

    fireEvent.click(screen.getByRole('button', { name: 'YouTube 검색 설정' }));
    const input = await screen.findByLabelText('YouTube Data API key');
    fireEvent.change(input, { target: { value: key } });
    fireEvent.click(screen.getByRole('button', { name: '기기에 안전하게 저장' }));

    await waitFor(() => {
      expect(secureSet).toHaveBeenCalledWith({
        key: 'aieb.youtube-data-api-key.v1',
        value: key,
      });
    });
    expect((input as HTMLInputElement).value).toBe('');
    expect(screen.queryByText(key)).toBeNull();
  });

  it('uses opt-in YouTube search when a tutor has no transcript and cites the results', async () => {
    routeYoutubeSearchEnabled.value = true;
    routeYoutubeApiKey.value = 'AIzaSyExampleRestrictedPublicApiKey123';
    routeModality.value = 'socratic_dialogue';
    tutor.transcript = '';
    tutor.messages = [{ role: 'assistant', content: 'PRIVATE_CHAT_MARKER', created_unix: 1 }];
    routerFetch.mockImplementation(async (input: string | URL) => {
      if (String(input).startsWith('https://www.googleapis.com/youtube/v3/search')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: { videoId: 'abcdefghijk' },
                snippet: {
                  title: '인터뷰 핵심',
                  description: '기울기를 설명하는 인터뷰',
                  channelTitle: '교육 채널',
                  publishedAt: '2026-12-02T00:00:00Z',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: '기울기의 의미를 확인해 봅시다.' } }],
        }),
      } as Response;
    });

    render(<AiTutorDrawer isOpen onClose={vi.fn()} onExportAsBook={vi.fn()} />);
    await screen.findByText('파인만 · 물리학');
    await waitFor(() => expect(secureGet).toHaveBeenCalled());
    fireEvent.change(screen.getByPlaceholderText('파인만에게 질문하기...'), {
      target: { value: '경사 하강법 설명' },
    });
    fireEvent.click(screen.getByRole('button', { name: '전송' }));

    expect(await screen.findByRole('link', { name: '관련 영상: 인터뷰 핵심' })).toBeTruthy();
    const searchCall = routerFetch.mock.calls.find(([input]) =>
      String(input).startsWith('https://www.googleapis.com/youtube/v3/search'),
    );
    expect(searchCall).toBeTruthy();
    const searchUrl = new URL(String(searchCall?.[0]));
    expect(searchUrl.searchParams.get('q')).toBe('물리학 인터뷰 경사 하강법 설명');
    expect(searchUrl.searchParams.has('key')).toBe(false);
    expect(new Headers(searchCall?.[1]?.headers).get('X-Goog-Api-Key')).toBe(
      'AIzaSyExampleRestrictedPublicApiKey123',
    );
    expect(searchUrl.searchParams.get('q')).not.toContain('PRIVATE_CHAT_MARKER');
    const routerCall = routerFetch.mock.calls.find(([input]) =>
      String(input).startsWith('http://127.0.0.1:18880/v1/chat/completions'),
    );
    const routerBody = JSON.parse(String(routerCall?.[1]?.body)) as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(routerBody.messages[0]?.content).toContain(
      'https://www.youtube.com/watch?v=abcdefghijk',
    );
  });
});
