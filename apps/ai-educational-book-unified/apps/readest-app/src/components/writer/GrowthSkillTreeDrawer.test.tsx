import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const notionHarness = vi.hoisted(() => ({
  settings: { notion: null as null | { enabled: boolean; accessToken: string; databaseId: string } },
  fetchRecentRecallPages: vi.fn(),
}));
const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/store/settingsStore', () => ({
  useSettingsStore: (selector: (state: typeof notionHarness) => unknown) => selector(notionHarness),
}));
vi.mock('@/services/notion/NotionClient', () => ({
  NotionClient: vi.fn(class MockNotionClient {
    fetchRecentRecallPages = notionHarness.fetchRecentRecallPages;
  }),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
import GrowthSkillTreeDrawer, { type GrowthDatabase } from './GrowthSkillTreeDrawer';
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
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  beforeEach(() => {
    notionHarness.settings.notion = null;
    notionHarness.fetchRecentRecallPages.mockReset().mockResolvedValue([]);
    invoke.mockReset();
    invoke.mockImplementation(async (command: string) => {
      if (command === 'growth_get_state') return initialDatabase;
      if (command === 'growth_set_manual_timer') return undefined;
      if (command === 'growth_detect_and_log_activity') {
        return {
          message: '독서 시간이 반영되었습니다.',
          db: {
            ...initialDatabase,
            skills: [{ ...initialDatabase.skills[0], logged_hours: 2.08, reading_sessions: 2 }],
          },
        };
      }
      if (command === 'growth_record_learning_feedback') {
        return {
          ...initialDatabase,
          active_modality: 'visual_diagram',
          researchers: [
            {
              id: 'res_visual',
              name: '닥터 비주얼',
              modality: 'visual_diagram',
              modality_label: '이미지로 보여주기 · 상황 도식화',
              passion_score: 0.84,
              speakable_accuracy: 0.82,
              trials: 4,
              negative_hits: 1,
            },
          ],
          council_logs: [
            {
              timestamp_unix: 1_800_000_000,
              trigger_reason: '글만 읽으니 지루해',
              previous_modality: 'real_life_roleplay',
              chosen_modality: 'visual_diagram',
              summary: 'AI Router 연구원 추천을 저장했습니다: 이미지로 보여주기 · 상황 도식화',
              votes: [
                {
                  researcher_id: 'res_visual',
                  researcher_name: '닥터 비주얼',
                  modality: 'visual_diagram',
                  score: 0.95,
                  rationale: '시각 자료: 이미지 표현 1개(이미지)를 반영했습니다.',
                },
              ],
            },
          ],
        };
      }
      if (command === 'recall_submit_attempt') {
        return { intervalDays: 3, nextReviewAt: Date.UTC(2026, 11, 5, 0, 0, 0) };
      }
      if (command === 'recall_plan_quiz_from_chat') {
        return {
          intent: 'topic_review',
          coachReply: '최근 노트로 복습 퀴즈 1문제를 구성했습니다.',
          isQuizRequest: true,
          cues: [
            {
              cueId: 'quiz-recent',
              noteId: 'recent',
              noteTitle: '최근 노트',
              sectionTitle: '최근 노트',
              question: '최근 내용에서 핵심 개념은 무엇인가요?',
              expectedAnswer: '최근 내용',
              hint: '최근 노트를 떠올려 보세요.',
            },
          ],
        };
      }
      throw new Error(`Unexpected command: ${command}`);
    });
  });
  it('adds AIEB and Millie foreground time to the same growth skill without double-counting', async () => {
    invoke.mockImplementation(async (command: string) => {
      if (command === 'growth_get_state') return initialDatabase;
      if (command === 'growth_get_activity_time') {
        return {
          totals: { aiebSeconds: 3600, millieSeconds: 1800 },
          bySkill: { 'skill-reading': { aiebSeconds: 3600, millieSeconds: 1800 } },
          lastUpdatedUnix: 1_796_000_000,
          supported: true,
        };
      }
      throw new Error(`Unexpected command: ${command}`);
    });
    render(
      <GrowthSkillTreeDrawer
        isOpen
        onClose={vi.fn()}
        currentText=''
        documents={[]}
        onJumpToDocument={vi.fn()}
        onOpen3DForest={vi.fn()}
      />,
    );

    expect(await screen.findByText('AIEB · 밀리 자동 학습시간')).toBeTruthy();
    expect(screen.getByText('AIEB 1시간')).toBeTruthy();
    expect(screen.getByText('밀리의 서재 30분')).toBeTruthy();
    expect(screen.getByText('합계 1시간 30분')).toBeTruthy();
    expect(screen.getByText('3.5h / 10000h')).toBeTruthy();
    expect(invoke).toHaveBeenCalledWith('growth_get_activity_time');
  });

  it('keeps foreground tracking active during the timer and avoids saving the same time twice', async () => {
    const baseTime = new Date('2026-12-05T00:00:00.000Z').getTime();
    const now = vi.spyOn(Date, 'now').mockReturnValue(baseTime);
    invoke.mockImplementation(async (command: string) => {
      if (command === 'growth_get_state') return initialDatabase;
      if (command === 'growth_get_activity_time') {
        return {
          totals: { aiebSeconds: 60, millieSeconds: 30 },
          bySkill: { 'skill-reading': { aiebSeconds: 60, millieSeconds: 30 } },
          lastUpdatedUnix: 1_796_000_000,
          supported: true,
        };
      }
      throw new Error(`Unexpected command: ${command}`);
    });
    render(
      <GrowthSkillTreeDrawer
        isOpen
        onClose={vi.fn()}
        currentText='책 읽기'
        documents={[]}
        onJumpToDocument={vi.fn()}
        onOpen3DForest={vi.fn()}
      />,
    );

    expect(await screen.findByText('AIEB 1분')).toBeTruthy();
    const startButton = await screen.findByRole('button', { name: '📖 독서 타이머 시작' });
    fireEvent.click(startButton);
    const stopButton = await screen.findByRole('button', { name: /독서 저장/ });
    now.mockReturnValue(baseTime + 5 * 60_000);
    fireEvent.click(stopButton);

    expect(
      await screen.findByText(/AIEB와 밀리의 전경 시간이 앱별로 자동 누적되었습니다/),
    ).toBeTruthy();
    expect(invoke).not.toHaveBeenCalledWith(
      'growth_detect_and_log_activity',
      expect.objectContaining({ isReadingMillie: true }),
    );
    now.mockRestore();
  });

  it('stores measured elapsed hours when the user ends a reading session', async () => {
    const baseTime = new Date('2026-12-02T00:00:00.000Z').getTime();
    const now = vi.spyOn(Date, 'now').mockReturnValue(baseTime);
    render(
      <GrowthSkillTreeDrawer
        isOpen
        onClose={vi.fn()}
        currentText='책 읽기'
        documents={[]}
        onJumpToDocument={vi.fn()}
        onOpen3DForest={vi.fn()}
      />,
    );
    const startButton = await screen.findByRole('button', { name: '📖 독서 타이머 시작' });
    fireEvent.click(startButton);
    const stopButton = await screen.findByRole('button', { name: /독서 저장/ });
    now.mockReturnValue(baseTime + 5 * 60_000);
    fireEvent.click(stopButton);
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
        currentText=''
        documents={[
          {
            id: 'recent',
            title: '최근 노트',
            body: '최근 내용',
            updatedAt: new Date(now - 2 * 86_400_000).toISOString(),
          },
          {
            id: 'older-recent',
            title: '조금 오래된 최근 노트',
            body: '보조 최근 내용',
            updatedAt: new Date(now - 20 * 86_400_000).toISOString(),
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
    expect(
      document.body.textContent?.includes('최근 45일 이내 로컬 글 2건 / Notion 글 0건'),
    ).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: '회상 퀴즈' })[0]!);
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('recall_plan_quiz_from_chat', {
        userMessage: '이 노트 복습 퀴즈 만들어줘',
        notes: [
          {
            id: 'recent',
            title: '최근 노트',
            body: '최근 내용',
            updatedAtUnixMs: expect.any(Number),
          },
        ],
      });
    });
    expect(await screen.findByText('최근 내용에서 핵심 개념은 무엇인가요?')).toBeTruthy();

    invoke.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '최근 노트로 회상 퀴즈 만들기' }));
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('recall_plan_quiz_from_chat', {
        userMessage: '이 노트 복습 퀴즈 만들어줘',
        notes: [
          {
            id: 'recent',
            title: '최근 노트',
            body: '최근 내용',
            updatedAtUnixMs: Date.parse(new Date(now - 2 * 86_400_000).toISOString()),
          },
          {
            id: 'older-recent',
            title: '조금 오래된 최근 노트',
            body: '보조 최근 내용',
            updatedAtUnixMs: Date.parse(new Date(now - 20 * 86_400_000).toISOString()),
          },
        ],
      });
    });
  });
  it('records a recall answer and shows the persisted SM-2 schedule', async () => {
    const now = Date.now();
    render(
      <GrowthSkillTreeDrawer
        isOpen
        onClose={vi.fn()}
        currentText=''
        documents={[
          {
            id: 'recent',
            title: '최근 노트',
            body: '최근 내용',
            updatedAt: new Date(now - 2 * 86_400_000).toISOString(),
          },
        ]}
        onJumpToDocument={vi.fn()}
        onOpen3DForest={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: '📓 노션 · 본문 바로가기' }));
    fireEvent.click(screen.getByRole('button', { name: '회상 퀴즈' }));
    const question = await screen.findByText('최근 내용에서 핵심 개념은 무엇인가요?');
    fireEvent.click(question);
    fireEvent.change(screen.getByRole('textbox', { name: '회상 답안: 최근 노트' }), {
      target: { value: '최근 내용' },
    });
    fireEvent.click(screen.getByRole('button', { name: '좋음 · 3' }));
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('recall_submit_attempt', {
        noteId: 'recent',
        noteTitle: '최근 노트',
        sectionTitle: '최근 노트',
        prompt: '최근 내용에서 핵심 개념은 무엇인가요?',
        userProse: '최근 내용',
        sketchSvg: '',
        aiFeedback: '',
        confidence: 3,
      });
    });
    expect(await screen.findByText(/3일 간격/)).toBeTruthy();
    expect(screen.getByText('정답: 최근 내용')).toBeTruthy();
  });
  it('creates recall questions from a stored Selah sermon transcript', async () => {
    invoke.mockImplementation(
      async (
        command: string,
        args?: { notes?: Array<{ id: string; title: string; body: string }> },
      ) => {
        if (command === 'growth_get_state') {
          return {
            ...initialDatabase,
            sermons: [
              {
                id: 'sermon-1',
                title: '사랑과 인내',
                source_path: 'Selah/음성변환_노트',
                transcript: '사랑은 오래 참고 온유합니다. 서로를 돌보고 용서해야 합니다.',
                recorded_unix: 1_800_000_000,
                last_quizzed_unix: 0,
                key_takeaways: ['사랑은 오래 참고 온유합니다'],
              },
            ],
          };
        }
        if (command === 'recall_submit_attempt') {
          return { intervalDays: 3, nextReviewAt: Date.UTC(2026, 11, 5, 0, 0, 0) };
        }
        if (command === 'recall_plan_quiz_from_chat') {
          return {
            intent: 'topic_review',
            coachReply: '설교에서 퀴즈를 만들었습니다.',
            isQuizRequest: true,
            cues: [
              {
                cueId: 'selah-q1',
                noteId: 'sermon-1',
                noteTitle: args?.notes?.[0]?.title ?? '',
                sectionTitle: '사랑과 인내',
                question: '설교의 핵심 덕목은 무엇인가요?',
                expectedAnswer: '사랑과 인내',
                hint: '제목을 떠올려 보세요.',
              },
            ],
          };
        }
        throw new Error(`Unexpected command: ${command}`);
      },
    );
    render(
      <GrowthSkillTreeDrawer
        isOpen
        onClose={vi.fn()}
        currentText=''
        documents={[]}
        onJumpToDocument={vi.fn()}
        onOpen3DForest={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: '🎙 Selah 설교 주중퀴즈' }));
    fireEvent.click(await screen.findByRole('button', { name: '이 설교로 회상 퀴즈 만들기' }));
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('recall_plan_quiz_from_chat', {
        userMessage: '이 노트 복습 퀴즈 만들어줘',
        notes: [
          {
            id: 'sermon-1',
            title: '사랑과 인내',
            body: '사랑은 오래 참고 온유합니다. 서로를 돌보고 용서해야 합니다.',
            updatedAtUnixMs: 1_800_000_000_000,
          },
        ],
      });
    });
    expect(await screen.findByText('설교의 핵심 덕목은 무엇인가요?')).toBeTruthy();
  });
  it('saves a pasted Selah transcript through the persisted growth command', async () => {
    const savedDatabase: GrowthDatabase = {
      ...initialDatabase,
      sermons: [
        {
          id: 'sermon-saved',
          title: '사랑과 인내',
          source_path: 'Selah/음성변환_노트',
          transcript: '사랑은 오래 참고 온유합니다.',
          recorded_unix: 1_800_000_000,
          last_quizzed_unix: 0,
          key_takeaways: ['사랑은 오래 참고 온유합니다'],
        },
      ],
    };
    invoke.mockImplementation(async (command: string) => {
      if (command === 'growth_get_state') return initialDatabase;
      if (command === 'growth_ingest_selah_sermon') return savedDatabase;
      throw new Error(`Unexpected command: ${command}`);
    });
    render(
      <GrowthSkillTreeDrawer
        isOpen
        onClose={vi.fn()}
        currentText=''
        documents={[]}
        onJumpToDocument={vi.fn()}
        onOpen3DForest={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: '🎙 Selah 설교 주중퀴즈' }));
    fireEvent.change(screen.getByPlaceholderText('설교 제목 (예: 사랑은 오래 참고 온유하며)'), {
      target: { value: '  사랑과 인내  ' },
    });
    fireEvent.change(screen.getByPlaceholderText('Selah에서 녹음/텍스트 변환된 설교 노트 붙여넣기...'), {
      target: { value: '  사랑은 오래 참고 온유합니다.  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: '주중 리마인더 & 퀴즈 등록' }));
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('growth_ingest_selah_sermon', {
        title: '사랑과 인내',
        sourcePath: 'Selah/음성변환_노트',
        transcript: '사랑은 오래 참고 온유합니다.',
      });
    });
    expect(await screen.findByText('Selah 설교 대본이 등록되어 주중 리마인더 & 퀴즈가 준비되었습니다.')).toBeTruthy();
    expect(screen.getByText('사랑과 인내')).toBeTruthy();

  });

  it('automatically loads recent Notion pages and includes their source URL and text in recall quizzes', async () => {
    const updatedAt = new Date(Date.now() - 2 * 86_400_000).toISOString();
    notionHarness.settings.notion = {
      enabled: true,
      accessToken: 'notion-secret',
      databaseId: 'shared-database',
    };
    notionHarness.fetchRecentRecallPages.mockResolvedValue([
      {
        id: 'page-42',
        title: '경청 노트',
        body: '상대의 말을 끝까지 듣는다.',
        updatedAt,
        url: 'https://www.notion.so/page-42',
      },
    ]);
    render(
      <GrowthSkillTreeDrawer
        isOpen
        onClose={vi.fn()}
        currentText=''
        documents={[]}
        onJumpToDocument={vi.fn()}
        onOpen3DForest={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: '📓 노션 · 본문 바로가기' }));

    expect(await screen.findByRole('link', { name: '경청 노트' })).toHaveProperty(
      'href',
      'https://www.notion.so/page-42',
    );
    fireEvent.click(screen.getByRole('button', { name: '최근 노트로 회상 퀴즈 만들기' }));
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('recall_plan_quiz_from_chat', {
        userMessage: '이 노트 복습 퀴즈 만들어줘',
        notes: [
          {
            id: 'notion:page-42',
            title: '경청 노트',
            body: '상대의 말을 끝까지 듣는다.',
            updatedAtUnixMs: Date.parse(updatedAt),
          },
        ],
      });
    });
  });

  it('routes negative feedback to the researcher council and shows its selected modality', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content:
                  '{"recommended_modality":"visual_diagram","rationale":"피드백에 시각 자료가 필요하다고 명시됨"}',
              },
            },
          ],
        }),
      })),
    );
    render(
      <GrowthSkillTreeDrawer
        isOpen
        onClose={vi.fn()}
        currentText=''
        documents={[]}
        onJumpToDocument={vi.fn()}
        onOpen3DForest={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: '🧪 개인 연구원 회의' }));
    fireEvent.change(
      screen.getByPlaceholderText('피드백 입력 (예: 글만 읽으니 지루해, 이미지나 롤플레이로 해줘)'),
      { target: { value: '글만 읽으니 지루해' } },
    );
    fireEvent.click(
      screen.getByRole('button', { name: '👎 변곡점/부정 피드백 (연구원 회의 소집)' }),
    );
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('growth_record_learning_feedback', {
        triggerReason: '글만 읽으니 지루해',
        isNegative: true,
        passionRating: 0.2,
        speakableOk: false,
        preferredModality: 'visual_diagram',
        routerRationale: '피드백에 시각 자료가 필요하다고 명시됨',
      });
      expect(screen.getAllByText('이미지로 보여주기 · 상황 도식화')).toHaveLength(2);
      expect(
        screen.getAllByText(
          'AI Router 연구원 추천을 저장했습니다: 이미지로 보여주기 · 상황 도식화',
        ),
      ).toHaveLength(2);
      expect(screen.getByText('역할별 모의 투표 결과 1건')).toBeTruthy();
      expect(screen.getByText('시각 자료: 이미지 표현 1개(이미지)를 반영했습니다.')).toBeTruthy();
    });
  });
  it('imports Selah portable backup reflections locally and skips duplicates on reimport', async () => {
    let savedDatabase: GrowthDatabase = initialDatabase;
    invoke.mockImplementation(
      async (
        command: string,
        args?: { title?: string; sourcePath?: string; transcript?: string; recordedUnix?: number },
      ) => {
        if (command === 'growth_get_state') return savedDatabase;
        if (command === 'growth_ingest_selah_sermon') {
          const entry = {
            id: 'selah-imported-1',
            title: args?.title ?? '',
            source_path: args?.sourcePath ?? '',
            transcript: args?.transcript ?? '',
            recorded_unix: args?.recordedUnix ?? 1_796_000_000,
            last_quizzed_unix: 0,
            key_takeaways: [],
          };
          savedDatabase = { ...savedDatabase, sermons: [...savedDatabase.sermons, entry] };
          return savedDatabase;
        }
        throw new Error(`Unexpected command: ${command}`);
      },
    );
    render(
      <GrowthSkillTreeDrawer
        isOpen
        onClose={vi.fn()}
        currentText=''
        documents={[]}
        onJumpToDocument={vi.fn()}
        onOpen3DForest={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: '🎙 Selah 설교 주중퀴즈' }));
    const backup = {
      appId: 'selah',
      backupVersion: 1,
      state: {
        reflections: [
          {
            id: 'reflection-1',
            ref: '사랑과 인내',
            date: '2026-11-30',
            updatedAt: '2026-11-30T10:00:00.000Z',
            text: '사랑은 오래 참고 온유합니다.',
            prayer: '서로를 돌보게 해 주세요.',
          },
          {
            id: 'undated-reflection',
            ref: '날짜 없는 기록',
            updatedAt: 'not-a-date',
            text: '날짜를 확인할 수 없는 기록은 복습에서 제외해야 합니다.',
          },
        ],
      },
    };
    const file = new File([JSON.stringify(backup)], 'selah-backup.json', {
      type: 'application/json',
    });
    const input = screen.getByLabelText('Selah 백업 JSON 가져오기') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('growth_ingest_selah_sermon', {
        title: '사랑과 인내',
        sourcePath: 'Selah/백업/reflection-1/2026-11-30T10:00:00.000Z',
        transcript: '사랑은 오래 참고 온유합니다.\n\n기도: 서로를 돌보게 해 주세요.',
        recordedUnix: Math.floor(Date.parse('2026-11-30T10:00:00.000Z') / 1000),
      });
    });
    expect(
      await screen.findByText(
        'Selah 백업에서 새 기록 1건을 가져왔습니다. 중복 1건은 건너뛰었습니다.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('사랑과 인내')).toBeTruthy();
    expect(savedDatabase.sermons[0]?.recorded_unix).toBe(
      Math.floor(Date.parse('2026-11-30T10:00:00.000Z') / 1000),
    );

    fireEvent.change(input, { target: { files: [file] } });
    expect(
      await screen.findByText(
        'Selah 백업에서 새 기록 0건을 가져왔습니다. 중복 2건은 건너뛰었습니다.',
      ),
    ).toBeTruthy();
    expect(
      invoke.mock.calls.filter(([command]) => command === 'growth_ingest_selah_sermon'),
    ).toHaveLength(1);
  });
});
