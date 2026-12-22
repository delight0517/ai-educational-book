import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const { mockStream, mockCheckStatus, mockExtractPdf } = vi.hoisted(() => ({
  mockStream: vi.fn(),
  mockCheckStatus: vi.fn(),
  mockExtractPdf: vi.fn(),
}));

vi.mock('@/services/chat/onlyChatService', () => ({
  checkOnlyChatServiceStatus: mockCheckStatus,
  extractAiActionBlocks: () => [],
  extractSuggestedManuscript: () => ({ suggestedText: null }),
  publishManuscriptTo3F: vi.fn(),
  requestManuscriptFeedbackStream: mockStream,
}));

vi.mock('@/services/chat/chatContextService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/chat/chatContextService')>();
  return {
    ...actual,
    extractTextFromPdfFile: mockExtractPdf,
  };
});

vi.mock('@/components/chat/AiRouterModal', () => ({
  default: () => null,
}));

vi.mock('@/components/icons/CustomWriterIcons', () => ({
  AiSparkleIcon: () => <span data-testid='ai-sparkle-icon' />,
}));

import OnlyChatMiniPanel from './OnlyChatMiniPanel';
import { upsertChatSession } from '@/services/chat/chatContextService';

describe('OnlyChatMiniPanel immersive chat, history, and PDF context', () => {
  beforeEach(() => {
    cleanup();
    window.localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
    mockCheckStatus.mockResolvedValue({
      connected: true,
      serviceName: 'Only Chat',
      url: 'http://127.0.0.1:43123',
    });
    mockStream.mockReset();
    mockExtractPdf.mockReset();
  });

  it('toggles immersive Zen mode via button and exits on Escape', async () => {
    const onImmersiveChange = vi.fn();
    render(
      <OnlyChatMiniPanel
        manuscriptTitle='테스트 책'
        manuscriptBody='본문 내용'
        onApplyRevision={vi.fn()}
        onImmersiveChange={onImmersiveChange}
      />,
    );

    const panel = screen.getByTestId('onlychat-panel');
    expect(panel.getAttribute('data-immersive')).toBe('false');
    expect(onImmersiveChange).toHaveBeenLastCalledWith(false);

    fireEvent.click(screen.getByRole('button', { name: /몰입 모드/ }));
    expect(panel.getAttribute('data-immersive')).toBe('true');
    expect(onImmersiveChange).toHaveBeenLastCalledWith(true);
    expect(document.activeElement).toBe(
      screen.getByPlaceholderText(/지금까지의 대화나 첨부한 PDF/),
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(panel.getAttribute('data-immersive')).toBe('false');
    expect(onImmersiveChange).toHaveBeenLastCalledWith(false);
  });

  it('injects relevant past conversations and attached PDF text when sending a message', async () => {
    upsertChatSession([], {
      id: 'past-1',
      title: '과거 에세이 대화',
      updatedAt: Date.now() - 10000,
      messages: [
        {
          id: 'u-past',
          role: 'user',
          content: '에세이 도입부에서 집중력을 높이는 비유가 뭐였지?',
          timestamp: Date.now() - 10000,
        },
        {
          id: 'a-past',
          role: 'assistant',
          content: '등대 불빛 비유를 제안드렸습니다.',
          timestamp: Date.now() - 9000,
        },
      ],
    });

    mockExtractPdf.mockResolvedValueOnce({
      id: 'pdf-1',
      name: 'reference.pdf',
      pageCount: 3,
      charCount: 120,
      content: '[p.1] 집중력 연구 PDF 본문입니다.',
    });

    mockStream.mockImplementationOnce(async ({ onDelta }) => {
      onDelta('과거 등대 비유와 PDF 내용을 연결한 답변입니다.');
      return '과거 등대 비유와 PDF 내용을 연결한 답변입니다.';
    });

    render(
      <OnlyChatMiniPanel
        manuscriptTitle='집중의 기술'
        manuscriptBody='초안 본문'
        onApplyRevision={vi.fn()}
      />,
    );

    // Start a new chat so past-1 becomes a separate past session
    fireEvent.click(screen.getByRole('button', { name: /\+ 새 대화/ }));

    // Attach a PDF
    const fileInput = screen.getByTestId('pdf-file-input');
    const pdfFile = new File(['%PDF'], 'reference.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    await waitFor(() => {
      expect(screen.getByText(/reference\.pdf/)).toBeTruthy();
    });

    const textarea = screen.getByPlaceholderText(/지금까지의 대화나 첨부한 PDF/);
    fireEvent.change(textarea, { target: { value: '등대 비유랑 이 PDF 내용을 연결해줘' } });
    fireEvent.click(screen.getByRole('button', { name: /전송/ }));

    await waitFor(() => {
      expect(mockStream).toHaveBeenCalledTimes(1);
    });

    const callArg = mockStream.mock.calls[0]![0];
    expect(callArg.pastContextSnippets.length).toBeGreaterThan(0);
    expect(callArg.pastContextSnippets[0]).toContain('등대 불빛');
    expect(callArg.attachedDocuments).toEqual([
      {
        name: 'reference.pdf',
        content: '[p.1] 집중력 연구 PDF 본문입니다.',
        pageCount: 3,
      },
    ]);
  });

  it('filters past sessions in the history drawer, shows truncated PDF badge, and starts new chat on Ctrl+Shift+N', async () => {
    upsertChatSession([], {
      id: 'past-a',
      title: '양자컴퓨터 메모',
      updatedAt: Date.now() - 20000,
      messages: [
        { id: 'ua', role: 'user', content: '큐비트 원리 요약해줘', timestamp: Date.now() - 20000 },
      ],
    });
    upsertChatSession(
      [
        {
          id: 'past-a',
          title: '양자컴퓨터 메모',
          updatedAt: Date.now() - 20000,
          messages: [
            {
              id: 'ua',
              role: 'user',
              content: '큐비트 원리 요약해줘',
              timestamp: Date.now() - 20000,
            },
          ],
        },
      ],
      {
        id: 'past-b',
        title: '고전 문학 노트',
        updatedAt: Date.now() - 10000,
        messages: [
          { id: 'ub', role: 'user', content: '햄릿 독백 분석', timestamp: Date.now() - 10000 },
        ],
      },
    );

    mockExtractPdf.mockResolvedValueOnce({
      id: 'pdf-trunc',
      name: 'long-paper.pdf',
      pageCount: 40,
      charCount: 12000,
      content: '[p.1] 긴 논문 내용',
      truncated: true,
    });

    render(
      <OnlyChatMiniPanel
        manuscriptTitle='테스트 원고'
        manuscriptBody='본문'
        onApplyRevision={vi.fn()}
      />,
    );

    // Open history drawer and search
    fireEvent.click(screen.getByTitle(/과거 대화 목록 열기/));
    const searchInput = screen.getByLabelText('과거 대화 검색');
    fireEvent.change(searchInput, { target: { value: '큐비트' } });

    expect(screen.getByText('양자컴퓨터 메모')).toBeTruthy();
    expect(screen.queryByText('고전 문학 노트')).toBeNull();

    // Attach truncated PDF and verify indicator
    const fileInput = screen.getByTestId('pdf-file-input');
    const pdfFile = new File(['%PDF'], 'long-paper.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    await waitFor(() => {
      expect(screen.getByText(/일부 발췌/)).toBeTruthy();
    });

    // Ctrl+Shift+N starts a new chat and closes history drawer
    fireEvent.keyDown(window, { key: 'N', ctrlKey: true, shiftKey: true });
    expect(screen.queryByTestId('chat-history-drawer')).toBeNull();
  });

  it('auto-hides sidebar in immersive mode, toggles via Ctrl+B, and supports Aa typography & ArrowUp recall', async () => {
    mockStream.mockImplementationOnce(async ({ onDelta }) => {
      onDelta('스트리밍 중 응답');
      await new Promise((r) => setTimeout(r, 30));
      return '스트리밍 중 응답';
    });

    render(
      <OnlyChatMiniPanel
        manuscriptTitle='몰입 테스트'
        manuscriptBody='본문'
        onApplyRevision={vi.fn()}
      />,
    );

    const panel = screen.getByTestId('onlychat-panel');

    // Open history drawer first, then enter immersive mode -> drawer auto-hides
    fireEvent.click(screen.getByTitle(/과거 대화 목록 열기/));
    expect(screen.getByTestId('chat-history-drawer')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Z', ctrlKey: true, shiftKey: true });
    expect(panel.getAttribute('data-immersive')).toBe('true');
    expect(screen.queryByTestId('chat-history-drawer')).toBeNull();
    expect(screen.getByTestId('sidebar-edge-trigger')).toBeTruthy();

    // Ctrl+B toggles sidebar open, Escape closes sidebar first while staying in immersive mode
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    expect(screen.getByTestId('chat-history-drawer')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('chat-history-drawer')).toBeNull();
    expect(panel.getAttribute('data-immersive')).toBe('true');

    // Reading comfort Aa toggle works in immersive mode
    const aaBtn = screen.getByTestId('reading-comfort-toggle');
    fireEvent.click(aaBtn);
    expect(aaBtn.className).toContain('btn-primary');

    // Send message and verify streaming cursor + ArrowUp recall
    const textarea = screen.getByPlaceholderText(
      /지금까지의 대화나 첨부한 PDF/,
    ) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '첫 번째 질문' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    await waitFor(() => {
      expect(screen.getByTestId('streaming-cursor')).toBeTruthy();
    });

    await waitFor(() => {
      expect(screen.queryByTestId('streaming-cursor')).toBeNull();
    });

    // ArrowUp when input is empty recalls last user prompt
    expect(textarea.value).toBe('');
    fireEvent.keyDown(textarea, { key: 'ArrowUp' });
    expect(textarea.value).toBe('첫 번째 질문');
  });

  it('supports 1-click starter prompts, slash command menu (/zen), and stop-generation while streaming', async () => {
    let resolveStream!: (value: string) => void;
    mockStream.mockImplementationOnce(
      ({ onDelta }) =>
        new Promise<string>((resolve) => {
          onDelta('부분적으로 생성된 응답입니다');
          resolveStream = resolve;
        }),
    );

    render(
      <OnlyChatMiniPanel
        manuscriptTitle='스타터 테스트'
        manuscriptBody='원고 본문입니다.'
        onApplyRevision={vi.fn()}
      />,
    );

    const panel = screen.getByTestId('onlychat-panel');
    const textarea = screen.getByPlaceholderText(
      /지금까지의 대화나 첨부한 PDF/,
    ) as HTMLTextAreaElement;

    // Slash command menu opens on '/' and '/zen' toggles immersive mode
    fireEvent.change(textarea, { target: { value: '/zen' } });
    expect(screen.getByTestId('slash-command-menu')).toBeTruthy();
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    expect(panel.getAttribute('data-immersive')).toBe('true');
    expect(textarea.value).toBe('');

    // Starter prompts are visible on fresh session; clicking one triggers streaming
    const starterContainer = screen.getByTestId('starter-prompts');
    expect(starterContainer).toBeTruthy();
    fireEvent.click(screen.getByText('원고 핵심 요약'));

    await waitFor(() => {
      expect(screen.getByTestId('stop-generation-btn')).toBeTruthy();
      expect(screen.getByText(/생성 중 ·/)).toBeTruthy();
    });

    // Stop generation preserves partial streamed text
    fireEvent.click(screen.getByTestId('stop-generation-btn'));
    expect(screen.queryByTestId('stop-generation-btn')).toBeNull();
    expect(screen.getByText(/부분적으로 생성된 응답입니다/)).toBeTruthy();
    expect(screen.getByText(/응답 생성이 중지되었습니다/)).toBeTruthy();

    // Resolve underlying promise cleanly; ignored because generationIdRef incremented
    resolveStream('부분적으로 생성된 응답입니다 — 뒤늦은 완료');
  });

  it('stops streaming on Escape without exiting Zen mode, copies code blocks, edits user messages, and persists Aa typography', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    let resolveStream!: (value: string) => void;
    mockStream
      .mockImplementationOnce(
        ({ onDelta }) =>
          new Promise<string>((resolve) => {
            onDelta('```ts\nconst x = 1;\n```');
            resolveStream = resolve;
          }),
      )
      .mockImplementationOnce(async ({ onDelta }) => {
        const reply = '```js\nconsole.log("hi");\n```';
        onDelta(reply);
        return reply;
      });

    const { unmount } = render(
      <OnlyChatMiniPanel
        manuscriptTitle='몰입 테스트'
        manuscriptBody='본문'
        onApplyRevision={vi.fn()}
      />,
    );

    const panel = screen.getByTestId('onlychat-panel');
    fireEvent.click(screen.getByRole('button', { name: /몰입 모드/ }));
    expect(panel.getAttribute('data-immersive')).toBe('true');

    // Toggle Aa and verify localStorage persistence
    fireEvent.click(screen.getByTestId('reading-comfort-toggle'));
    expect(window.localStorage.getItem('onlychat_zen_large_text')).toBe('true');

    const textarea = screen.getByPlaceholderText(
      /지금까지의 대화나 첨부한 PDF/,
    ) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '코드 예시 보여줘' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    await waitFor(() => {
      expect(screen.getByTestId('streaming-cursor')).toBeTruthy();
      expect(screen.getByText(/Esc 중지/)).toBeTruthy();
    });

    // First Escape stops streaming while staying in Zen mode
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('streaming-cursor')).toBeNull();
    expect(panel.getAttribute('data-immersive')).toBe('true');
    resolveStream('ignored');

    // Second Escape exits Zen mode
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(panel.getAttribute('data-immersive')).toBe('false');

    // Code block copy button works
    const copyBtn = screen.getByTestId('code-copy-btn');
    fireEvent.click(copyBtn);
    expect(writeTextMock).toHaveBeenCalledWith('const x = 1;');

    // User message edit/resend button populates input
    fireEvent.click(screen.getByTestId('user-edit-resend-btn'));
    expect(textarea.value).toBe('코드 예시 보여줘');

    // Remount preserves Aa setting
    unmount();
    render(
      <OnlyChatMiniPanel
        manuscriptTitle='몰입 테스트'
        manuscriptBody='본문'
        onApplyRevision={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /몰입 모드/ }));
    expect(screen.getByTestId('reading-comfort-toggle').className).toContain('btn-primary');
  });

  it('supports draft input while streaming, Ctrl+Shift+Y focus, overlay history drawer, and Escape focus restore', async () => {
    let resolveFirstStream!: (value: string) => void;
    mockStream
      .mockImplementationOnce(
        ({ onDelta }) =>
          new Promise<string>((resolve) => {
            onDelta('첫 번째 응답 생성 중...');
            resolveFirstStream = resolve;
          }),
      )
      .mockImplementationOnce(async ({ onDelta }) => {
        onDelta('두 번째 응답 완료');
        return '두 번째 응답 완료';
      });

    render(
      <OnlyChatMiniPanel
        manuscriptTitle='초안 입력 테스트'
        manuscriptBody='본문'
        onApplyRevision={vi.fn()}
      />,
    );

    const zenBtn = screen.getByRole('button', { name: /몰입 모드/ });
    expect(zenBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(zenBtn);
    expect(screen.getByRole('button', { name: /집중 해제/ }).getAttribute('aria-pressed')).toBe(
      'true',
    );

    // History drawer overlays in immersive mode and Escape restores focus to history toggle button
    const historyBtn = screen.getByTitle(/과거 대화 목록 열기/);
    expect(historyBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(historyBtn);
    expect(historyBtn.getAttribute('aria-expanded')).toBe('true');
    const drawer = screen.getByTestId('chat-history-drawer');
    expect(drawer.className).toContain('absolute');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('chat-history-drawer')).toBeNull();
    expect(historyBtn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(historyBtn);

    // Ctrl+Shift+Y focuses the composer textarea
    fireEvent.keyDown(window, { key: 'Y', ctrlKey: true, shiftKey: true });
    const textarea = screen.getByPlaceholderText(
      /지금까지의 대화나 첨부한 PDF/,
    ) as HTMLTextAreaElement;
    expect(document.activeElement).toBe(textarea);

    // Start first request
    fireEvent.change(textarea, { target: { value: '첫 질문' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    await waitFor(() => {
      expect(screen.getByTestId('stop-generation-btn')).toBeTruthy();
    });

    // While streaming, textarea remains enabled so user can type a follow-up draft
    expect(textarea.disabled).toBe(false);
    fireEvent.change(textarea, { target: { value: '다음 질문 초안' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    // Draft is preserved and no concurrent second stream call was made
    expect(textarea.value).toBe('다음 질문 초안');
    expect(mockStream).toHaveBeenCalledTimes(1);

    // Finish first stream, then submit the composed draft
    resolveFirstStream('첫 번째 응답 완료');
    await waitFor(() => {
      expect(screen.queryByTestId('stop-generation-btn')).toBeNull();
    });

    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    await waitFor(() => {
      expect(mockStream).toHaveBeenCalledTimes(2);
    });
    expect(mockStream.mock.calls[1]![0].prompt).toBe('다음 질문 초안');
  });

  it('auto-focuses composer on entering immersive mode and copies latest response via Ctrl+Shift+C', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });
    mockStream.mockImplementationOnce(async ({ onDelta }) => {
      onDelta('최신 AI 답변 본문입니다.');
      return '최신 AI 답변 본문입니다.';
    });

    render(
      <OnlyChatMiniPanel
        manuscriptTitle='몰입 포커스 및 단축키 복사 테스트'
        manuscriptBody='본문'
        onApplyRevision={vi.fn()}
      />,
    );

    const textarea = screen.getByPlaceholderText(
      /지금까지의 대화나 첨부한 PDF/,
    ) as HTMLTextAreaElement;

    // Entering immersive mode auto-focuses the composer
    fireEvent.click(screen.getByRole('button', { name: /몰입 모드/ }));
    expect(document.activeElement).toBe(textarea);

    // Send a prompt to get an assistant response
    fireEvent.change(textarea, { target: { value: '질문입니다' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    await waitFor(() => {
      expect(screen.getByText('최신 AI 답변 본문입니다.')).toBeTruthy();
      expect(screen.queryByTestId('streaming-cursor')).toBeNull();
      expect(screen.getByText('📋 복사')).toBeTruthy();
    });

    // Ctrl+Shift+C copies the latest assistant response
    fireEvent.keyDown(window, { key: 'C', ctrlKey: true, shiftKey: true });
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith('최신 AI 답변 본문입니다.');
      expect(screen.getByText('✓ 복사됨')).toBeTruthy();
    });
  });

  it('keeps account controls out of the immersive reading area until tools are opened', () => {
    render(
      <OnlyChatMiniPanel
        manuscriptTitle='몰입 대화'
        manuscriptBody='본문'
        onApplyRevision={vi.fn()}
      />,
    );

    const accountTitle = '클릭하여 AI Router 로그인 및 계정 연동 상태 관리';
    expect(screen.getByTitle(accountTitle)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /몰입 모드/ }));
    expect(screen.queryByTitle(accountTitle)).toBeNull();
    expect(screen.getByRole('button', { name: '과거 대화 목록 열기' })).toBeTruthy();
    fireEvent.click(screen.getByTitle('원고 연동 및 빠른 도구 표시'));
    expect(screen.getByTitle(accountTitle)).toBeTruthy();
    fireEvent.click(screen.getByTitle('원고 연동 및 빠른 도구 표시'));
    expect(screen.queryByTitle(accountTitle)).toBeNull();
  });
});
