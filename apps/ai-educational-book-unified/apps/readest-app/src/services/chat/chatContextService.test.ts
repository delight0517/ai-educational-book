import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetDocument = vi.fn();

vi.mock('@pdfjs/pdf.min.mjs', () => {
  (globalThis as unknown as { pdfjsLib: unknown }).pdfjsLib = {
    GlobalWorkerOptions: { workerSrc: '' },
    getDocument: mockGetDocument,
  };
  return {};
});

import {
  createNewChatSession,
  deleteChatSession,
  extractTextFromPdfFile,
  loadChatSessions,
  retrieveRelevantPastConversations,
  upsertChatSession,
} from './chatContextService';

describe('chatContextService', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockGetDocument.mockReset();
  });

  it('persists, updates, and deletes chat sessions in localStorage', () => {
    const s1 = createNewChatSession('테스트 원고');
    s1.messages.push({
      id: 'u1',
      role: 'user',
      content: '첫 번째 챕터의 핵심 주제를 정리해줘',
      timestamp: 1000,
    });

    const afterUpsert = upsertChatSession([], s1);
    expect(afterUpsert).toHaveLength(1);
    expect(afterUpsert[0]?.title).toContain('첫 번째 챕터의 핵심 주제');

    const loaded = loadChatSessions();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.messages).toHaveLength(1);

    const afterDelete = deleteChatSession(loaded, s1.id);
    expect(afterDelete).toHaveLength(0);
    expect(loadChatSessions()).toHaveLength(0);
  });

  it('retrieves relevant past conversation snippets matching query terms', () => {
    const s1 = {
      id: 's1',
      title: '양자역학 초안',
      updatedAt: 1000,
      messages: [
        { id: 'u1', role: 'user' as const, content: '양자 얽힘 개념을 쉽게 설명해줘', timestamp: 1000 },
        { id: 'a1', role: 'assistant' as const, content: '양자 얽힘은 두 입자가 거리에 무관하게 연결된 상태입니다.', timestamp: 1001 },
      ],
    };
    const s2 = {
      id: 's2',
      title: '요리 레시피',
      updatedAt: 2000,
      messages: [
        { id: 'u2', role: 'user' as const, content: '파스타 소스 추천해줘', timestamp: 2000 },
      ],
    };

    const snippets = retrieveRelevantPastConversations('양자 얽힘에 대해 더 알려줘', [s1, s2], 'current-id', 2);
    expect(snippets.length).toBeGreaterThan(0);
    expect(snippets[0]).toContain('양자 얽힘');
  });

  it('extracts text from a PDF file via pdfjsLib and rejects non-PDF files', async () => {
    const txtFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    await expect(extractTextFromPdfFile(txtFile)).rejects.toThrow('PDF 파일');

    const destroy = vi.fn().mockResolvedValue(undefined);
    mockGetDocument.mockReturnValueOnce({
      promise: Promise.resolve({
        numPages: 2,
        getPage: async (pageNum: number) => ({
          getTextContent: async () => ({
            items: [{ str: pageNum === 1 ? '첫 페이지 내용' : '둘째 페이지 내용' }],
          }),
        }),
        destroy,
      }),
    });

    const pdfFile = new File([new Uint8Array([37, 80, 68, 70])], 'sample.pdf', {
      type: 'application/pdf',
    });
    const doc = await extractTextFromPdfFile(pdfFile);
    expect(doc.name).toBe('sample.pdf');
    expect(doc.pageCount).toBe(2);
    expect(doc.content).toContain('[p.1] 첫 페이지 내용');
    expect(doc.content).toContain('[p.2] 둘째 페이지 내용');
    expect(destroy).toHaveBeenCalledTimes(1);
  });
});
