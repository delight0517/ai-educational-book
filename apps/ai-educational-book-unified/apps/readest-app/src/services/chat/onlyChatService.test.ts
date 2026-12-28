import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke, isTauriAppPlatform } = vi.hoisted(() => ({
  invoke: vi.fn(),
  isTauriAppPlatform: vi.fn(() => true),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@/services/environment', () => ({ isTauriAppPlatform }));

import {
  type AccountChainResponse,
  callAiRouterWithFallback,
  findPublishRecordForDoc,
  loadBrunchPublishRecords,
  openUrlIn3F,
  publishCurrentNoteTo3F,
  resetAccountChainFallbackStateForTest,
  selectAccountChainCandidates,
} from './onlyChatService';

describe('onlyChatService 3F publishing', () => {
  beforeEach(() => {
    window.localStorage.clear();
    invoke.mockReset();
    isTauriAppPlatform.mockReturnValue(true);
  });

  it('publishes only the active note with overwrite and autoLogin enabled, then reuses tabId and url on subsequent updates', async () => {
    invoke.mockResolvedValueOnce({
      success: true,
      injected: true,
      needsLogin: false,
      waitingForLogin: false,
      autoLoginAttempted: true,
      tabId: 'tab-brunch-1',
      imageCount: 1,
      url: 'https://brunch.co.kr/write?draft=12345',
      note: '완료',
    });

    const first = await publishCurrentNoteTo3F('brunch', {
      id: 'note-1',
      title: '첫 번째 글',
      body: '# 제목\n\n![img](data:image/png;base64,AAA)',
    });

    expect(first.isUpdate).toBe(false);
    expect(invoke).toHaveBeenCalledWith('publish_to_brunch_via_3f', {
      platform: 'brunch',
      title: '첫 번째 글',
      subtitle: '',
      body: '# 제목\n\n![img](data:image/png;base64,AAA)',
      noteId: 'note-1',
      overwrite: true,
      autoLogin: true,
    });
    expect(first.record.tabId).toBe('tab-brunch-1');
    expect(first.record.url).toBe('https://brunch.co.kr/write?draft=12345');

    invoke.mockResolvedValueOnce({
      success: true,
      injected: true,
      needsLogin: false,
      waitingForLogin: false,
      autoLoginAttempted: false,
      tabId: 'tab-brunch-1',
      imageCount: 2,
      url: 'https://brunch.co.kr/write?draft=12345',
      note: '덮어쓰기 완료',
    });

    const second = await publishCurrentNoteTo3F('brunch', {
      id: 'note-1',
      title: '첫 번째 글 (수정)',
      body: '수정된 본문\n\n![img2](https://example.com/2.png)',
    });

    expect(second.isUpdate).toBe(true);
    expect(invoke).toHaveBeenLastCalledWith('publish_to_brunch_via_3f', {
      platform: 'brunch',
      title: '첫 번째 글 (수정)',
      subtitle: '',
      body: '수정된 본문\n\n![img2](https://example.com/2.png)',
      targetUrl: 'https://brunch.co.kr/write?draft=12345',
      tabId: 'tab-brunch-1',
      noteId: 'note-1',
      overwrite: true,
      autoLogin: true,
    });
  });

  it('keeps separate publish records for Brunch, Naver, and custom platforms on the same note', async () => {
    invoke
      .mockResolvedValueOnce({
        success: true,
        injected: true,
        needsLogin: false,
        tabId: 'tab-brunch',
        url: 'https://brunch.co.kr/write?draft=10',
        note: 'brunch ok',
      })
      .mockResolvedValueOnce({
        success: true,
        injected: true,
        needsLogin: false,
        tabId: 'tab-naver',
        url: 'https://blog.naver.com/PostWriteForm.naver?blogId=me',
        note: 'naver ok',
      });

    await publishCurrentNoteTo3F('brunch', { id: 'doc-99', title: '공유 노트', body: '본문' });
    await publishCurrentNoteTo3F('naver', { id: 'doc-99', title: '공유 노트', body: '본문' });

    const all = loadBrunchPublishRecords();
    const brunchRec = findPublishRecordForDoc(all, 'doc-99', 'brunch');
    const naverRec = findPublishRecordForDoc(all, 'doc-99', 'naver');

    expect(brunchRec?.tabId).toBe('tab-brunch');
    expect(brunchRec?.url).toBe('https://brunch.co.kr/write?draft=10');
    expect(naverRec?.tabId).toBe('tab-naver');
    expect(naverRec?.url).toBe('https://blog.naver.com/PostWriteForm.naver?blogId=me');
  });

  it('forwards tabId when opening a shortcut in 3F.Browser', async () => {
    invoke.mockResolvedValueOnce('https://brunch.co.kr/write?draft=10');

    const res = await openUrlIn3F('https://brunch.co.kr/write?draft=10', 'tab-brunch');

    expect(res.ok).toBe(true);
    expect(invoke).toHaveBeenCalledWith('open_url_in_3f', {
      url: 'https://brunch.co.kr/write?draft=10',
      tabId: 'tab-brunch',
    });
  });
});

describe('onlyChatService account-chain fallback & recovery', () => {
  beforeEach(() => {
    invoke.mockReset();
    isTauriAppPlatform.mockReturnValue(true);
    resetAccountChainFallbackStateForTest();
  });

  it('skips authentication_required ranks and uses available lower-rank model even when quota is null', async () => {
    const chain: AccountChainResponse = {
      revision: 97,
      enabled: true,
      thresholdPercent: 10,
      accounts: [
        {
          id: 'acc-1',
          rank: 1,
          enabled: true,
          provider: 'codex-app-server',
          model: 'gpt-6-luna',
          remainingPercent: null,
          availability: 'authentication_required',
        },
        {
          id: 'acc-2',
          rank: 2,
          enabled: true,
          provider: 'codex-app-server',
          model: 'gpt-6-luna',
          remainingPercent: null,
          availability: 'authentication_required',
        },
        {
          id: 'acc-3',
          rank: 3,
          enabled: true,
          provider: 'antigravity-cli',
          model: 'gemini-4-hydrogen-medium',
          remainingPercent: null,
          usageState: 'unreported',
          availability: 'available',
        },
        {
          id: 'acc-4',
          rank: 4,
          enabled: true,
          provider: 'ollama',
          model: 'qwen2.5:3b',
          remainingPercent: null,
          availability: 'available',
        },
      ],
    };

    const candidates = selectAccountChainCandidates(chain);
    expect(candidates.map((c) => c.id)).toEqual(['acc-3', 'acc-4']);

    invoke
      .mockResolvedValueOnce(chain)
      .mockResolvedValueOnce({ choices: [{ message: { content: 'Hydrogen OK' } }] });

    const res = await callAiRouterWithFallback([{ role: 'user', content: 'hello' }]);
    expect(res).toEqual({
      content: 'Hydrogen OK',
      modelUsed: 'antigravity-cli/gemini-4-hydrogen-medium',
      accountId: 'acc-3',
    });
  });

  it('falls back to rank 4 on runtime error and recovers to rank 1 when revision updates and auth is restored', async () => {
    const chainRev97: AccountChainResponse = {
      revision: 97,
      enabled: true,
      thresholdPercent: 10,
      accounts: [
        {
          id: 'acc-1',
          rank: 1,
          enabled: true,
          provider: 'codex-app-server',
          model: 'gpt-6-luna',
          remainingPercent: null,
          availability: 'authentication_required',
        },
        {
          id: 'acc-3',
          rank: 3,
          enabled: true,
          provider: 'antigravity-cli',
          model: 'gemini-4-hydrogen-medium',
          remainingPercent: null,
          availability: 'available',
        },
        {
          id: 'acc-4',
          rank: 4,
          enabled: true,
          provider: 'ollama',
          model: 'qwen2.5:3b',
          remainingPercent: null,
          availability: 'available',
        },
      ],
    };

    invoke
      .mockResolvedValueOnce(chainRev97)
      .mockRejectedValueOnce(new Error('AI Router HTTP 503'))
      .mockResolvedValueOnce({ choices: [{ message: { content: 'Qwen fallback OK' } }] });

    const fallbackRes = await callAiRouterWithFallback([{ role: 'user', content: 'test' }]);
    expect(fallbackRes).toEqual({
      content: 'Qwen fallback OK',
      modelUsed: 'ollama/qwen2.5:3b',
      accountId: 'acc-4',
    });

    const chainRev98: AccountChainResponse = {
      revision: 98,
      enabled: true,
      thresholdPercent: 10,
      accounts: [
        {
          id: 'acc-1',
          rank: 1,
          enabled: true,
          provider: 'codex-app-server',
          model: 'gpt-6-luna',
          remainingPercent: 95,
          availability: 'available',
        },
        ...chainRev97.accounts.slice(1),
      ],
    };

    invoke
      .mockResolvedValueOnce(chainRev98)
      .mockResolvedValueOnce({ choices: [{ message: { content: 'Luna recovered' } }] });

    const recoveredRes = await callAiRouterWithFallback([{ role: 'user', content: 'test2' }]);
    expect(recoveredRes).toEqual({
      content: 'Luna recovered',
      modelUsed: 'codex-app-server/gpt-6-luna',
      accountId: 'acc-1',
    });
  });
});
