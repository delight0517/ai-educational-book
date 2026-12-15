import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultCourseProgress } from './stenoCourse';

const mockAiRouterProxy = vi.fn();
const mockDiscoverEndpoint = vi.fn();

vi.mock('@/services/chat/onlyChatService', () => ({
  aiRouterProxy: (...args: unknown[]) => mockAiRouterProxy(...args),
  discoverEndpoint: (...args: unknown[]) => mockDiscoverEndpoint(...args),
}));

import {
  askStenoTutor,
  getStenoTutorConnectionStatus,
  selectCostEffectiveModel,
} from './stenoTutorService';

describe('stenoTutorService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('selects cost-effective models over expensive ones', () => {
    const picked = selectCostEffectiveModel([
      { id: '1', provider: 'anthropic', model: 'claude-opus-4-1', availability: 'ready' },
      { id: '2', provider: 'google', model: 'gemini-2.5-flash-lite', availability: 'ready' },
      { id: '3', provider: 'openai', model: 'gpt-4o-mini', availability: 'ready' },
    ]);
    expect(picked).toEqual({
      model: 'gemini-2.5-flash-lite',
      tier: 'cost-effective',
    });
  });

  it('auto-connects to AI Account Router with low-cost model default', async () => {
    mockAiRouterProxy
      .mockResolvedValueOnce({ service: 'AI Account Router' })
      .mockResolvedValueOnce({
        accounts: [{ id: 'acc-1', provider: 'deepseek', model: 'deepseek-chat', availability: 'ready' }],
      });

    const status = await getStenoTutorConnectionStatus();
    expect(status.connected).toBe(true);
    expect(status.backend).toBe('ai-router');
    expect(status.selectedModel).toBe('deepseek-chat');
    expect(status.modelTier).toBe('cost-effective');
  });

  it('sends tutor question via AI Router using selected cost-effective model', async () => {
    mockAiRouterProxy
      .mockResolvedValueOnce({ service: 'AI Account Router' })
      .mockResolvedValueOnce({
        accounts: [
          { id: 'acc-1', provider: 'google', model: 'gemini-2.5-flash-lite', availability: 'ready' },
        ],
      })
      .mockResolvedValueOnce({
        model: 'gemini-2.5-flash-lite',
        choices: [{ message: { content: 'book은 PWAOBG 코드를 동시에 눌러 입력합니다.' } }],
      });

    const res = await askStenoTutor({
      question: 'book 어떻게 쳐요?',
      ploverRunning: true,
      courseProgress: createDefaultCourseProgress(),
    });

    expect(res.source).toBe('ai-router');
    expect(res.modelUsed).toBe('gemini-2.5-flash-lite');
    expect(res.answer).toContain('PWAOBG');
  });

  it('falls back to offline steno guide when AI Router and OnlyChat are offline', async () => {
    mockAiRouterProxy.mockRejectedValue(new Error('Router offline'));
    mockDiscoverEndpoint.mockRejectedValue(new Error('OnlyChat offline'));

    const res = await askStenoTutor({
      question: 'book 단어 치는 법 알려줘',
      ploverRunning: false,
      courseProgress: createDefaultCourseProgress(),
    });

    expect(res.source).toBe('offline-guide');
    expect(res.answer).toContain('PWAOBG');
  });
});
